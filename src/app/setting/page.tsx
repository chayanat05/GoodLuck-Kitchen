"use client";
import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { 
  ArrowLeft, PaintBucket, Image as ImageIcon, Trash2, MoonStar, Settings, CheckCircle2, ChevronRight, AlertTriangle, Palette, ImagePlus, Maximize, Minimize, LayoutGrid, Clock, UserCheck, Fuel, Plus, RotateCcw, CupSoda, X
} from 'lucide-react';
import { DEFAULT_GAS_TIERS, normalizeGasTiers, type GasTier } from '@/lib/riderPay';
import { setLocalGasTiers } from '@/hooks/useGasTiers';
import { DEFAULT_DRINK_WORDS, normalizeDrinkWords, toDbDrinkWords, detectDrink, type DrinkWords } from '@/lib/drink';
import { setLocalDrinkWords } from '@/hooks/useDrinkWords';
import { User as SupabaseUser } from '@supabase/supabase-js';

const COLORS = [
  '#ffffff', '#f8fafc', '#f1f5f9', '#e2e8f0', '#cbd5e1', '#94a3b8', '#475569', '#1e293b',
  '#fff1f2', '#ffe4e6', '#fecdd3', '#fda4af', '#fb7185', '#f43f5e', '#be123c', '#881337',
  '#fff7ed', '#ffedd5', '#fed7aa', '#fdba74', '#fb923c', '#f59e0b', '#c2410c', '#7c2d12',
  '#f0fdf4', '#dcfce7', '#bbf7d0', '#86efac', '#4ade80', '#22c55e', '#15803d', '#14532d',
  '#f0f9ff', '#e0f2fe', '#bae6fd', '#7dd3fc', '#38bdf8', '#0ea5e9', '#1d4ed8', '#1e3a8a',
  '#faf5ff', '#f3e8ff', '#e9d5ff', '#d8b4fe', '#c084fc', '#a855f7', '#7e22ce', '#4c1d95',
  '#faf4ed', '#f5eae1', '#eaddcf', '#e4d4c8', '#d6d3d1', '#a8a29e', '#57534e', '#292524'
];

type SettingView = 'menu' | 'theme' | 'store' | 'cutoff' | 'gas' | 'drink';

/** แถวในฟอร์มขั้นค่าน้ำมัน (เก็บเป็นข้อความระหว่างพิมพ์ ให้ลบจนว่างได้) */
interface GasRow { key: number; min: string; amount: string }
let gasRowKey = 0;
const toGasRows = (tiers: readonly GasTier[]): GasRow[] =>
  [...tiers].sort((a, b) => a.min - b.min).map(t => ({ key: ++gasRowKey, min: String(t.min), amount: String(t.amount) }));
type BgOption = 'cover' | 'contain' | 'repeat';

interface Branch {
  id: string;
  name: string;
}

interface EmployeeProfile {
  id: string;
  username: string;
  role: string;
  custom_order_limit?: number | null;
}

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

interface TimeInput24Props {
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

const TimeInput24 = ({ value, onChange, className = '' }: TimeInput24Props) => {
  // ค่าจากฐานข้อมูลอาจมาเป็น "12:00:00" จึงตัดเอาแค่ HH:MM
  const [h, m] = (value || '00:00').slice(0, 5).split(':');
  const selectClass = 'flex-1 bg-transparent outline-none cursor-pointer text-center font-black';

  return (
    <div className={`flex items-center gap-1 ${className}`}>
      <select value={h} onChange={(e) => onChange(`${e.target.value}:${m}`)} className={selectClass}>
        {HOURS.map((x) => <option key={x} value={x}>{x}</option>)}
      </select>
      <span className="font-black">:</span>
      <select value={m} onChange={(e) => onChange(`${h}:${e.target.value}`)} className={selectClass}>
        {MINUTES.map((x) => <option key={x} value={x}>{x}</option>)}
      </select>
      <span className="text-xs font-bold opacity-60 shrink-0">น.</span>
    </div>
  );
};
/** กล่องรายการคำ: พิมพ์แล้วกด Enter/เพิ่ม · กด × เพื่อลบ (พิมพ์หลายคำทีเดียวคั่นด้วยเว้นวรรค/คอมมาได้) */
const WordChips = ({ words, onChange, tone }: { words: string[]; onChange: (w: string[]) => void; tone: 'sky' | 'rose' }) => {
  const [input, setInput] = useState('');
  const add = () => {
    const parts = input.split(/[\s,]+/).map(w => w.trim()).filter(Boolean);
    if (parts.length === 0) return;
    onChange([...words, ...parts.filter((w, i) => !words.includes(w) && parts.indexOf(w) === i)]);
    setInput('');
  };
  const chip = tone === 'sky' ? 'bg-sky-50 border-sky-200 text-sky-700' : 'bg-rose-50 border-rose-200 text-rose-700';
  const btn = tone === 'sky' ? 'bg-sky-500 hover:bg-sky-600' : 'bg-rose-500 hover:bg-rose-600';
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
          placeholder="พิมพ์คำแล้วกด Enter"
          className="flex-1 min-w-0 bg-slate-50 border border-slate-200 p-3 rounded-xl text-sm font-bold text-slate-700 outline-none focus:ring-4 focus:ring-sky-500/10 focus:border-sky-500"
        />
        <button type="button" onClick={add} className={`shrink-0 flex items-center gap-1 px-4 rounded-xl text-white font-black text-sm cursor-pointer active:scale-95 ${btn}`}>
          <Plus size={16} /> เพิ่ม
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {words.map(w => (
          <span key={w} className={`inline-flex items-center gap-1 pl-3 pr-1 py-1 rounded-full border text-sm font-bold ${chip}`}>
            {w}
            <button type="button" onClick={() => onChange(words.filter(x => x !== w))} title={`ลบ "${w}"`} className="w-6 h-6 flex items-center justify-center rounded-full hover:bg-white/80 cursor-pointer">
              <X size={14} />
            </button>
          </span>
        ))}
        {words.length === 0 && <span className="text-xs font-bold text-slate-400">ยังไม่มีคำ</span>}
      </div>
    </div>
  );
};

export default function SettingPage() {
  const router = useRouter();
  const [, setCurrentUser] = useState<SupabaseUser | null>(null);
  // ตั้งค่าค่าน้ำมันเห็น/แก้ได้เฉพาะ superadmin (DB บล็อกซ้ำด้วย trigger protect_gas_tiers)
  const [isSuperadmin, setIsSuperadmin] = useState(false);
  const [loading, setLoading] = useState(true);
  
  const [activeView, setActiveView] = useState<SettingView>('menu');
  const [isDragOver, setIsDragOver] = useState(false);
  
  const [branches, setBranches] = useState<Branch[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>('ALL');

  const [bgColor, setBgColor] = useState<string>('#f8fafc');
  const [bgImage, setBgImage] = useState<string | null>(null);
  const [bgOption, setBgOption] = useState<BgOption>('cover');

  const [riderOrderLimit, setRiderOrderLimit] = useState<number>(3);
  const [isSavingLimit, setIsSavingLimit] = useState(false);

  const [shift1Start, setShift1Start] = useState<string>('12:00');
  const [shift1End, setShift1End] = useState<string>('20:00');
  const [shift2Start, setShift2Start] = useState<string>('19:00');
  const [shift2End, setShift2End] = useState<string>('04:00');
  const [businessDayStart, setBusinessDayStart] = useState<string>('07:00');

  const [isSavingTime, setIsSavingTime] = useState(false);

  // ขั้นค่าน้ำมันไรเดอร์ (เรียงน้อย → มาก ในฟอร์ม)
  const [gasRows, setGasRows] = useState<GasRow[]>(() => toGasRows(DEFAULT_GAS_TIERS));
  const [isSavingGas, setIsSavingGas] = useState(false);

  // คำตรวจจับเมนูน้ำ (ปุ่ม "มีน้ำ" บนบอร์ด)
  const [drinkWords, setDrinkWords] = useState<DrinkWords>(DEFAULT_DRINK_WORDS);
  const [isSavingDrink, setIsSavingDrink] = useState(false);
  const [drinkTest, setDrinkTest] = useState('');
  const drinkSaveChainRef = useRef<Promise<void>>(Promise.resolve());

  // 🌟 State สำหรับระบบล้างบอร์ด
  const [isClearBoardOpen, setIsClearBoardOpen] = useState(false);
  const [clearTarget, setClearTarget] = useState("ALL");
  const [isClearing, setIsClearing] = useState(false);

  // รายชื่อไรเดอร์สำหรับตั้งค่าจำกัดงานรายบุคคล
  // (การเปิด/ปิดใช้งานและการเห็นสาขา ย้ายไปจัดการที่หน้า /users ที่เดียว)
  const [employees, setEmployees] = useState<EmployeeProfile[]>([]);
  
  // 🌟 State สำหรับ Confirm Dialog กลางจอ
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: (() => void) | null;
  }>({ isOpen: false, title: '', message: '', onConfirm: null });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [toast, setToast] = useState<{show: boolean, message: string, type: 'success'|'error'}>({ show: false, message: '', type: 'success' });

  const showToast = useCallback((msg: string, type: 'success'|'error' = 'success') => {
    setToast({ show: true, message: msg, type });
    setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3000);
  }, []);

  useEffect(() => {
    let isMounted = true;

    const checkAuthAndSettings = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { window.location.href = '/login'; return; }
      
      const { data: profile } = await supabase.from('profiles').select('role').eq('id', session.user.id).single();
      if (profile?.role !== 'admin' && profile?.role !== 'superadmin') { window.location.href = '/rider'; return; }
      
      if(isMounted) {
        setCurrentUser(session.user);
        setIsSuperadmin(profile?.role === 'superadmin');
      }

      const { data: branchData } = await supabase.from('branches').select('id, name').order('created_at', { ascending: true });
      if (branchData && isMounted) {
        setBranches(branchData);
        if (branchData.length > 0) {
          setSelectedBranchId(branchData[0].id);
        }
      }

      const { data: settings } = await supabase.from('store_settings').select('rider_order_limit, shift1_start, shift1_end, shift2_start, shift2_end, business_day_start').eq('id', 1).single();
      // แยก query: ถ้ายังไม่ได้รัน migration คอลัมน์ gas_tiers จะไม่มี แต่ค่าอื่นต้องโหลดได้ปกติ
      if (profile?.role === 'superadmin') {
      const { data: gasData } = await supabase.from('store_settings').select('gas_tiers').eq('id', 1).single();
      const loadedGas = normalizeGasTiers(gasData?.gas_tiers);
      if (loadedGas && isMounted) setGasRows(toGasRows(loadedGas));
      }
      const { data: drinkData } = await supabase.from('store_settings').select('drink_words').eq('id', 1).single();
      const loadedDrink = normalizeDrinkWords(drinkData?.drink_words);
      if (loadedDrink && isMounted) setDrinkWords(loadedDrink);
      if (settings && isMounted) {
        if (settings.rider_order_limit !== undefined) setRiderOrderLimit(settings.rider_order_limit);
        
        if (settings.shift1_start) setShift1Start(settings.shift1_start);
        if (settings.shift1_end) setShift1End(settings.shift1_end);
        if (settings.shift2_start) setShift2Start(settings.shift2_start);
        if (settings.shift2_end) setShift2End(settings.shift2_end);
        if (settings.business_day_start) setBusinessDayStart(settings.business_day_start);
      }

      if(isMounted) setLoading(false);
    };

    checkAuthAndSettings();
    return () => { isMounted = false; };
  }, []);

  useEffect(() => {
    let isMounted = true;
    const loadTheme = async () => {
      if (selectedBranchId === 'ALL') return;
      const { data } = await supabase.from('branches').select('theme_bg_color, theme_bg_image, theme_bg_option').eq('id', selectedBranchId).single();
      
      if (data && isMounted) {
        setBgColor(data.theme_bg_color || '#f8fafc');
        setBgImage(data.theme_bg_image || null);
        setBgOption((data.theme_bg_option as BgOption) || 'cover');
      }
    };
    loadTheme();
    return () => { isMounted = false; };
  }, [selectedBranchId]);

  // ดึงรายชื่อไรเดอร์เมื่อเข้าหน้าตั้งค่าไรเดอร์
  useEffect(() => {
    if (activeView === 'store') {
      const fetchEmployees = async () => {
        const { data } = await supabase
          .from('profiles')
          .select('id, username, role, custom_order_limit')
          .eq('role', 'rider')
          .order('username', { ascending: true });
        
        if (data) setEmployees(data);
      };
      fetchEmployees();
    }
  }, [activeView]);

  // คืนค่า true เมื่อบันทึกสำเร็จทุกสาขา (Supabase ไม่ throw เวลา error ต้องเช็คเอง)
  const saveThemeToDB = async (color: string, image: string | null, option: BgOption): Promise<boolean> => {
    const payload = { theme_bg_color: color, theme_bg_image: image, theme_bg_option: option };
    const targetIds = selectedBranchId === 'ALL' ? branches.map(b => b.id) : [selectedBranchId];
    const results = await Promise.all(
      targetIds.map(id => supabase.from('branches').update(payload).eq('id', id))
    );
    const failed = results.find(r => r.error);
    if (failed?.error) {
      console.error(failed.error);
      return false;
    }
    return true;
  };

  const processImageFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      showToast('กรุณาอัปโหลดไฟล์รูปภาพเท่านั้นครับ', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onloadend = async () => {
      const base64String = reader.result as string;
      const ok = await saveThemeToDB(bgColor, base64String, bgOption);
      if (ok) {
        setBgImage(base64String);
        showToast('อัปโหลดรูปพื้นหลังสำเร็จ!');
      } else {
        showToast('บันทึกรูปไม่สำเร็จ (รูปอาจใหญ่เกินไป) กรุณาลองรูปที่เล็กลงครับ', 'error');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processImageFile(file);
  };

  const handleDragOver = (e: React.DragEvent) => { e.preventDefault(); setIsDragOver(true); };
  const handleDragLeave = (e: React.DragEvent) => { e.preventDefault(); setIsDragOver(false); };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processImageFile(file);
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData.items;
    for (let i = 0; i < items.length; i++) {
      if (items[i].kind === 'file' && items[i].type.startsWith('image/')) {
        const file = items[i].getAsFile();
        if (file) {
          processImageFile(file);
          break;
        }
      }
    }
  };

  const handleColorSelect = async (color: string) => {
    setBgColor(color);
    setBgImage(null);
    const ok = await saveThemeToDB(color, null, bgOption);
    showToast(ok ? 'เปลี่ยนสีพื้นหลังสำเร็จ!' : 'บันทึกสีพื้นหลังไม่สำเร็จ', ok ? 'success' : 'error');
  };

  const handleRemoveImage = async () => {
    setBgImage(null);
    const ok = await saveThemeToDB(bgColor, null, bgOption);
    showToast(ok ? 'ลบรูปพื้นหลังสำเร็จ!' : 'ลบรูปพื้นหลังไม่สำเร็จ', ok ? 'success' : 'error');
  };

  const handleBgOptionSelect = async (option: BgOption) => {
    setBgOption(option);
    const ok = await saveThemeToDB(bgColor, bgImage, option);
    showToast(ok ? 'เปลี่ยนรูปแบบการจัดวางสำเร็จ!' : 'บันทึกรูปแบบการจัดวางไม่สำเร็จ', ok ? 'success' : 'error');
  };

  const handleSaveRiderLimit = async () => {
    // กันค่าว่าง/0/เกินช่วง ซึ่งจะทำให้ไรเดอร์รับงานไม่ได้
    if (!Number.isInteger(riderOrderLimit) || riderOrderLimit < 1 || riderOrderLimit > 20) {
      showToast('ค่าเริ่มต้นต้องเป็นตัวเลข 1 - 20 บิล', 'error');
      return;
    }

    setIsSavingLimit(true);
    // 1. เซฟค่าเริ่มต้นสำหรับทุกคน
    const { error: globalError } = await supabase.from('store_settings').update({ rider_order_limit: riderOrderLimit }).eq('id', 1);

    // 2. เซฟค่าจำกัดรายบุคคล (อัปเดตเฉพาะไรเดอร์)
    const riderResults = await Promise.all(
      employees
        .filter(emp => emp.role === 'rider')
        .map(emp => supabase.from('profiles').update({ custom_order_limit: emp.custom_order_limit }).eq('id', emp.id))
    );
    const riderError = riderResults.find(r => r.error)?.error;

    setIsSavingLimit(false);
    if (globalError || riderError) {
      console.error(globalError || riderError);
      showToast('เกิดข้อผิดพลาดในการบันทึกข้อมูล', 'error');
    } else {
      showToast('บันทึกจำกัดงานไรเดอร์สำเร็จ!');
    }
  };

  const handleSaveCutOffTime = async () => {
    setIsSavingTime(true);
    const { error } = await supabase.from('store_settings').update({ 
      shift1_start: shift1Start,
      shift1_end: shift1End,
      shift2_start: shift2Start,
      shift2_end: shift2End,
      business_day_start: businessDayStart,
      cut_off_hour: Number.isNaN(parseInt(businessDayStart.split(':')[0])) ? 4 : parseInt(businessDayStart.split(':')[0]) 
    }).eq('id', 1);
    
    setIsSavingTime(false);
    if (error) {
      console.error(error);
      showToast('เกิดข้อผิดพลาดในการบันทึกเวลา', 'error');
    } else {
      showToast('บันทึกเวลาทำการสำเร็จ!');
    }
  };

  const handleSaveGasTiers = async () => {
    const rows = gasRows.filter(r => r.min.trim() !== '' || r.amount.trim() !== '');
    const parsed = rows.map(r => ({ min: Number(r.min), amount: Number(r.amount) }));
    if (parsed.length === 0) {
      showToast('ต้องมีอย่างน้อย 1 ขั้น', 'error');
      return;
    }
    if (parsed.some(t => !Number.isInteger(t.min) || t.min < 0 || !Number.isFinite(t.amount) || t.amount < 0) || rows.some(r => r.min.trim() === '' || r.amount.trim() === '')) {
      showToast('กรอกจำนวนออเดอร์ (จำนวนเต็ม) และค่าน้ำมันให้ครบทุกแถว', 'error');
      return;
    }
    const mins = parsed.map(t => t.min);
    if (new Set(mins).size !== mins.length) {
      showToast('มีจำนวนออเดอร์ซ้ำกัน กรุณาแก้ให้ไม่ซ้ำ', 'error');
      return;
    }
    if (!mins.includes(0)) {
      showToast('ต้องมีขั้นเริ่มที่ 0 ออเดอร์ (ค่าน้ำมันขั้นต่ำ)', 'error');
      return;
    }
    const tiers = normalizeGasTiers(parsed)!;

    setIsSavingGas(true);
    const { error } = await supabase.from('store_settings').update({ gas_tiers: tiers }).eq('id', 1);
    setIsSavingGas(false);
    if (error) {
      console.error(error);
      showToast('บันทึกค่าน้ำมันไม่สำเร็จ', 'error');
      return;
    }
    setLocalGasTiers(tiers);
    setGasRows(toGasRows(tiers));
    showToast('บันทึกขั้นค่าน้ำมันสำเร็จ!');
  };

  // เพิ่ม/ลบคำ = บันทึกทันที (ไม่ต้องกดปุ่มบันทึก) · เข้าคิวทีละครั้ง กดเร็วๆ ค่าสุดท้ายก็ยังถูก
  const persistDrinkWords = (next: DrinkWords) => {
    const payload = toDbDrinkWords(next);
    if (payload.drink.length === 0) {
      showToast('ต้องมีคำที่แปลว่ามีน้ำอย่างน้อย 1 คำ', 'error');
      return;
    }
    const prev = drinkWords;
    setDrinkWords(next);
    setIsSavingDrink(true);
    drinkSaveChainRef.current = drinkSaveChainRef.current.then(async () => {
      const { data, error } = await supabase.from('store_settings').update({ drink_words: payload }).eq('id', 1).select('id');
      if (error || !data || data.length === 0) {
        // ไม่มีแถวถูกแก้ = ไม่มีสิทธิ์ (RLS) หรือคอลัมน์ยังไม่มี → ย้อนค่ากลับให้ตรงกับฐานข้อมูล
        console.error('save drink_words failed', error);
        setDrinkWords(prev);
        showToast('บันทึกคำตรวจจับไม่สำเร็จ', 'error');
        return;
      }
      setLocalDrinkWords(payload);
      showToast('บันทึกแล้ว ✓');
    }).finally(() => setIsSavingDrink(false));
  };

  const handleClearBoard = async (e: React.FormEvent) => {
    e.preventDefault();
    setConfirmDialog({
      isOpen: true,
      title: 'ยืนยันการปิดยอดจบวัน?',
      message: 'ออเดอร์ในสาขาที่เลือกจะถูกซ่อนออกจากกระดานทันที',
      onConfirm: async () => {
        setConfirmDialog({ isOpen: false, title: '', message: '', onConfirm: null });
        setIsClearing(true);
        try {
          let query = supabase.from("orders").update({ is_archived: true }).neq("is_archived", true);
          if (clearTarget !== "ALL") {
            query = query.eq("branch_id", clearTarget);
          }
          
          const { error } = await query;
          if (error) throw error;
          
          showToast("🌙 ปิดยอดจบวัน (ล้างกระดาน) เรียบร้อย!");
          setIsClearBoardOpen(false);
        } catch (error) {
          console.error(error);
          showToast("เกิดข้อผิดพลาดในการล้างบอร์ด", "error");
        } finally {
          setIsClearing(false);
        }
      }
    });
  };

  if (loading) return <div className="min-h-screen bg-gray-50 flex justify-center items-center font-bold text-gray-400 animate-pulse">กำลังโหลดข้อมูล...</div>;

  return (
    <div className="min-h-screen pb-12 transition-all duration-500 bg-slate-50 relative">
      
      <div className={`fixed top-4 left-1/2 transform -translate-x-1/2 transition-all duration-500 flex items-center bg-gray-900 text-white px-5 py-3 rounded-full shadow-2xl z-150 ${toast.show ? 'translate-y-0 opacity-100 scale-100' : '-translate-y-20 opacity-0 scale-95 pointer-events-none'}`}>
        {toast.type === 'error' ? <AlertTriangle size={18} className="text-red-400 mr-2" /> : <CheckCircle2 size={18} className="text-green-400 mr-2" />}
        <span className="font-bold text-sm tracking-wide">{toast.message}</span>
      </div>

      <div className="bg-white/90 backdrop-blur-md border-b border-gray-200 sticky top-0 z-30 shadow-sm">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button 
              onClick={() => {
                if (activeView === 'menu') router.push('/home');
                else setActiveView('menu');
              }} 
              className="p-2 hover:bg-gray-100 rounded-full transition-colors text-gray-500 bg-white shadow-sm border border-gray-100 cursor-pointer active:scale-95"
            >
              <ArrowLeft size={20} />
            </button>
            <h1 className="text-xl font-black text-slate-800 tracking-tight flex items-center">
              {activeView === 'menu' && <><Settings className="mr-2 text-slate-600" size={24} /> ตั้งค่าระบบรวม</>}
              {activeView === 'theme' && <><PaintBucket className="mr-2 text-blue-500" size={24} /> ตั้งค่าธีมสาขา</>}
              {activeView === 'store' && <><MoonStar className="mr-2 text-indigo-500" size={24} /> ตั้งค่าไรเดอร์</>}
              {activeView === 'cutoff' && <><Clock className="mr-2 text-emerald-500" size={24} /> ตั้งเวลาทำการ (Shift)</>}
              {activeView === 'gas' && <><Fuel className="mr-2 text-amber-500" size={24} /> ตั้งค่าค่าน้ำมัน (ไรเดอร์)</>}
              {activeView === 'drink' && <><CupSoda className="mr-2 text-sky-500" size={24} /> คำตรวจจับเมนูน้ำ</>}
            </h1>
          </div>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-white rounded-4xl p-6 md:p-8 shadow-sm border border-slate-200 min-h-[50vh] relative overflow-hidden">
          
          {/* เมนูหลัก */}
          {activeView === 'menu' && (
            <div className="animate-in fade-in slide-in-from-left-4 duration-300 space-y-3">
              <button 
                onClick={() => setActiveView('theme')}
                className="w-full flex items-center justify-between p-5 bg-white border border-slate-100 hover:border-blue-200 hover:bg-blue-50/50 hover:shadow-md rounded-2xl transition-all cursor-pointer group"
              >
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-blue-100 rounded-xl flex items-center justify-center text-blue-500 group-hover:scale-110 transition-transform">
                    <PaintBucket size={24} className="group-hover:animate-bounce" />
                  </div>
                  <div className="text-left">
                    <h3 className="font-black text-slate-800 text-lg">ตั้งค่าธีมประจำสาขา</h3>
                    <p className="text-xs font-medium text-slate-500 mt-0.5">เปลี่ยนสีพื้นหลังและรูปภาพของแต่ละสาขา</p>
                  </div>
                </div>
                <ChevronRight size={24} className="text-slate-300 group-hover:text-blue-500 transition-colors group-hover:translate-x-1" />
              </button>

              <button 
                onClick={() => setActiveView('store')}
                className="w-full flex items-center justify-between p-5 bg-white border border-slate-100 hover:border-indigo-200 hover:bg-indigo-50/50 hover:shadow-md rounded-2xl transition-all cursor-pointer group"
              >
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-indigo-100 rounded-xl flex items-center justify-center text-indigo-500 group-hover:scale-110 transition-transform">
                    <MoonStar size={24} className="group-hover:animate-pulse" />
                  </div>
                  <div className="text-left">
                    <h3 className="font-black text-slate-800 text-lg">ตั้งค่าการรับงาน (ไรเดอร์)</h3>
                    <p className="text-xs font-medium text-slate-500 mt-0.5">จำกัดจำนวนออเดอร์ที่ไรเดอร์รับได้พร้อมกัน</p>
                  </div>
                </div>
                <ChevronRight size={24} className="text-slate-300 group-hover:text-indigo-500 transition-colors group-hover:translate-x-1" />
              </button>

              <button 
                onClick={() => setActiveView('cutoff')}
                className="w-full flex items-center justify-between p-5 bg-white border border-slate-100 hover:border-emerald-200 hover:bg-emerald-50/50 hover:shadow-md rounded-2xl transition-all cursor-pointer group"
              >
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-emerald-100 rounded-xl flex items-center justify-center text-emerald-500 group-hover:scale-110 transition-transform">
                    <Clock size={24} className="group-hover:animate-spin-slow" />
                  </div>
                  <div className="text-left">
                    <h3 className="font-black text-slate-800 text-lg">ตั้งเวลาทำการ (Shift)</h3>
                    <p className="text-xs font-medium text-slate-500 mt-0.5">กำหนดกะเช้า, กะดึก และเวลาเริ่มวันใหม่</p>
                  </div>
                </div>
                <ChevronRight size={24} className="text-slate-300 group-hover:text-emerald-500 transition-colors group-hover:translate-x-1" />
              </button>

              {isSuperadmin && (
              <button
                onClick={() => setActiveView('gas')}
                className="w-full flex items-center justify-between p-5 bg-white border border-slate-100 hover:border-amber-200 hover:bg-amber-50/50 hover:shadow-md rounded-2xl transition-all cursor-pointer group"
              >
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-amber-100 rounded-xl flex items-center justify-center text-amber-500 group-hover:scale-110 transition-transform">
                    <Fuel size={24} />
                  </div>
                  <div className="text-left">
                    <h3 className="font-black text-slate-800 text-lg">ตั้งค่าค่าน้ำมัน (ไรเดอร์)</h3>
                    <p className="text-xs font-medium text-slate-500 mt-0.5">กำหนดค่าน้ำมันตามจำนวนออเดอร์ที่ส่งต่อวัน</p>
                  </div>
                </div>
                <ChevronRight size={24} className="text-slate-300 group-hover:text-amber-500 transition-colors group-hover:translate-x-1" />
              </button>
              )}

              <button
                onClick={() => setActiveView('drink')}
                className="w-full flex items-center justify-between p-5 bg-white border border-slate-100 hover:border-sky-200 hover:bg-sky-50/50 hover:shadow-md rounded-2xl transition-all cursor-pointer group"
              >
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-sky-100 rounded-xl flex items-center justify-center text-sky-500 group-hover:scale-110 transition-transform">
                    <CupSoda size={24} />
                  </div>
                  <div className="text-left">
                    <h3 className="font-black text-slate-800 text-lg">คำตรวจจับเมนูน้ำ</h3>
                    <p className="text-xs font-medium text-slate-500 mt-0.5">เพิ่ม/ลบคำที่ใช้เปิดปุ่ม &quot;มีน้ำ&quot; อัตโนมัติบนบอร์ด</p>
                  </div>
                </div>
                <ChevronRight size={24} className="text-slate-300 group-hover:text-sky-500 transition-colors group-hover:translate-x-1" />
              </button>

              {/* การอนุมัติ/ปิดใช้งาน และการเห็นสาขา ย้ายไปอยู่หน้าจัดการพนักงานที่เดียว */}
              <button
                onClick={() => router.push('/users')}
                className="w-full flex items-center justify-between p-5 bg-white border border-slate-100 hover:border-fuchsia-200 hover:bg-fuchsia-50/50 hover:shadow-md rounded-2xl transition-all cursor-pointer group"
              >
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-fuchsia-100 rounded-xl flex items-center justify-center text-fuchsia-500 group-hover:scale-110 transition-transform">
                    <UserCheck size={24} className="group-hover:animate-pulse" />
                  </div>
                  <div className="text-left">
                    <h3 className="font-black text-slate-800 text-lg">อนุมัติพนักงาน / สิทธิ์สาขา</h3>
                    <p className="text-xs font-medium text-slate-500 mt-0.5">ไปที่หน้าจัดการพนักงาน / สาขา</p>
                  </div>
                </div>
                <ChevronRight size={24} className="text-slate-300 group-hover:text-fuchsia-500 transition-colors group-hover:translate-x-1" />
              </button>

              <button 
                onClick={() => setIsClearBoardOpen(true)}
                className="w-full flex items-center justify-between p-5 bg-white border border-slate-100 hover:border-rose-200 hover:bg-rose-50/50 hover:shadow-md rounded-2xl transition-all cursor-pointer group"
              >
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-rose-100 rounded-xl flex items-center justify-center text-rose-500 group-hover:scale-110 transition-transform">
                    <Trash2 size={24} className="group-hover:animate-wiggle" />
                  </div>
                  <div className="text-left">
                    <h3 className="font-black text-slate-800 text-lg">ปิดยอดจบวัน (ล้างบอร์ด)</h3>
                    <p className="text-xs font-medium text-slate-500 mt-0.5">ซ่อนออเดอร์ทั้งหมดจากกระดาน (ดูย้อนหลังในสถิติ)</p>
                  </div>
                </div>
                <ChevronRight size={24} className="text-slate-300 group-hover:text-rose-500 transition-colors group-hover:translate-x-1" />
              </button>
            </div>
          )}

          {activeView === 'cutoff' && (
            <div className="animate-in fade-in slide-in-from-right-4 duration-300 space-y-6 py-4">
              <div className="bg-emerald-50/50 rounded-4xl p-6 md:p-8 border border-emerald-100 relative overflow-hidden">
                <div className="flex items-center gap-4 mb-6">
                  <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center shadow-sm text-emerald-500 shrink-0">
                    <Clock size={32} />
                  </div>
                  <div>
                    <h4 className="font-black text-slate-800 text-xl">ตั้งเวลา 2 กะ (Shift)</h4>
                    <p className="text-sm font-medium text-slate-500 mt-1">
                      ระบบจะใช้นับเวลาเข้างานและรวมยอดขายให้ถูกต้องแม้ทำงานข้ามคืน
                    </p>
                  </div>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-emerald-100 shadow-sm space-y-5">
                  <div className="bg-indigo-50/50 p-4 rounded-xl border border-indigo-100">
                    <label className="block text-xs font-black text-indigo-800 mb-2 uppercase tracking-wide">
                      🌅 เวลาเริ่มวันใหม่ของร้าน (Business Day Start)
                    </label>
                    <TimeInput24
  value={businessDayStart}
  onChange={setBusinessDayStart}
  className="w-full bg-white border border-indigo-200 p-3 rounded-xl text-lg text-indigo-700 shadow-sm"
/>
                    <p className="text-[10px] text-indigo-500 font-bold mt-2 leading-relaxed">
                      * สำคัญมาก: ยอดขายและการเข้างานหลังเที่ยงคืน จนถึงเวลานี้ จะถูกนับรวมเป็นสถิติของ &quot;เมื่อวาน&quot; อัตโนมัติ (เช่น ตั้ง 07:00 บิลตอนตี 3 จะอยู่ในยอดของเมื่อวาน)
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[10px] font-black text-slate-500 mb-1.5 uppercase tracking-wide">☀️ กะเช้า (เวลาเริ่ม)</label>
                      <TimeInput24
  value={shift1Start}
  onChange={setShift1Start}
  className="w-full bg-slate-50 border border-slate-200 p-3 rounded-xl text-sm text-slate-700"
/>
                    </div>
                    <div>
                      <label className="block text-[10px] font-black text-slate-500 mb-1.5 uppercase tracking-wide">กะเช้า (สิ้นสุด)</label>
                      <TimeInput24
  value={shift1End}
  onChange={setShift1End}
  className="w-full bg-slate-50 border border-slate-200 p-3 rounded-xl text-sm text-slate-700"
/>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4 border-t border-slate-100 pt-5">
                    <div>
                      <label className="block text-[10px] font-black text-slate-500 mb-1.5 uppercase tracking-wide">🌙 กะดึก (เวลาเริ่ม)</label>
                      <TimeInput24
  value={shift2Start}
  onChange={setShift2Start}
  className="w-full bg-slate-50 border border-slate-200 p-3 rounded-xl text-sm text-slate-700"
/>
                    </div>
                    <div>
                      <label className="block text-[10px] font-black text-slate-500 mb-1.5 uppercase tracking-wide">กะดึก (สิ้นสุดข้ามคืน)</label>
                      <TimeInput24
  value={shift2End}
  onChange={setShift2End}
  className="w-full bg-slate-50 border border-slate-200 p-3 rounded-xl text-sm text-slate-700"
/>
                    </div>
                  </div>
                </div>

                <button 
                  onClick={handleSaveCutOffTime}
                  disabled={isSavingTime}
                  className="mt-6 w-full flex items-center justify-center py-4 text-white bg-emerald-600 hover:bg-emerald-700 rounded-2xl transition-all font-black shadow-lg cursor-pointer active:scale-95 disabled:bg-slate-300 disabled:cursor-not-allowed text-base"
                >
                  {isSavingTime ? 'กำลังบันทึก...' : 'บันทึกเวลาทำการทั้งหมด'}
                </button>
              </div>
            </div>
          )}

          {activeView === 'gas' && isSuperadmin && (
            <div className="animate-in fade-in slide-in-from-right-4 duration-300 space-y-6 py-4">
              <div className="bg-amber-50/50 rounded-4xl p-6 md:p-8 border border-amber-100 relative overflow-hidden">
                <div className="flex items-center gap-4 mb-6">
                  <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center shadow-sm text-amber-500 shrink-0">
                    <Fuel size={32} />
                  </div>
                  <div>
                    <h4 className="font-black text-slate-800 text-xl">ขั้นค่าน้ำมันรายวัน</h4>
                    <p className="text-sm font-medium text-slate-500 mt-1">
                      ส่งครบกี่ออเดอร์ต่อวัน ได้ค่าน้ำมันเท่าไร (ใช้คิดเงินในหน้าจ่ายเงินและแดชบอร์ดไรเดอร์)
                    </p>
                  </div>
                </div>

                <div className="bg-white p-5 rounded-2xl border border-amber-100 shadow-sm space-y-3">
                  <div className="grid grid-cols-[1fr_1fr_auto] gap-3 px-1 text-[10px] font-black text-slate-500 uppercase tracking-wide">
                    <span>ส่งครบ (ออเดอร์/วัน)</span>
                    <span>ได้ค่าน้ำมัน (บาท)</span>
                    <span className="w-10" />
                  </div>
                  {gasRows.map((row) => (
                    <div key={row.key} className="grid grid-cols-[1fr_1fr_auto] gap-3 items-center">
                      <input
                        type="number" min="0" step="1" inputMode="numeric"
                        value={row.min}
                        onChange={(e) => setGasRows(prev => prev.map(r => r.key === row.key ? { ...r, min: e.target.value } : r))}
                        className="w-full bg-slate-50 border border-slate-200 p-3 rounded-xl text-base font-black text-slate-700 outline-none focus:ring-4 focus:ring-amber-500/10 focus:border-amber-500"
                      />
                      <input
                        type="number" min="0" step="1" inputMode="numeric"
                        value={row.amount}
                        onChange={(e) => setGasRows(prev => prev.map(r => r.key === row.key ? { ...r, amount: e.target.value } : r))}
                        className="w-full bg-slate-50 border border-slate-200 p-3 rounded-xl text-base font-black text-amber-600 outline-none focus:ring-4 focus:ring-amber-500/10 focus:border-amber-500"
                      />
                      <button
                        type="button"
                        onClick={() => setGasRows(prev => prev.filter(r => r.key !== row.key))}
                        disabled={gasRows.length <= 1}
                        title="ลบขั้นนี้"
                        className="w-10 h-10 flex items-center justify-center rounded-xl text-rose-500 hover:bg-rose-50 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                      >
                        <Trash2 size={18} />
                      </button>
                    </div>
                  ))}

                  <div className="flex gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setGasRows(prev => [...prev, { key: ++gasRowKey, min: '', amount: '' }])}
                      className="flex-1 flex items-center justify-center gap-1.5 py-3 rounded-xl border-2 border-dashed border-amber-200 text-amber-600 font-black text-sm hover:bg-amber-50 cursor-pointer"
                    >
                      <Plus size={16} /> เพิ่มขั้น
                    </button>
                    <button
                      type="button"
                      onClick={() => setGasRows(toGasRows(DEFAULT_GAS_TIERS))}
                      className="flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl border border-slate-200 text-slate-500 font-bold text-sm hover:bg-slate-50 cursor-pointer"
                    >
                      <RotateCcw size={16} /> ค่าเดิม
                    </button>
                  </div>

                  <p className="text-[10px] text-amber-600 font-bold leading-relaxed pt-1">
                    * ต้องมีขั้น 0 ออเดอร์ (ค่าน้ำมันขั้นต่ำ) · ระบบเรียงให้อัตโนมัติตอนบันทึก
                    <br />* มีผลกับกะที่ยังไม่ได้บันทึกยอด/ยังไม่จ่าย — กะที่จ่ายแล้วใช้ยอดเดิมที่บันทึกไว้ · กะควบไม่ได้ค่าน้ำมันซ้ำเหมือนเดิม
                  </p>
                </div>

                <button
                  onClick={handleSaveGasTiers}
                  disabled={isSavingGas}
                  className="mt-6 w-full flex items-center justify-center py-4 text-white bg-amber-500 hover:bg-amber-600 rounded-2xl transition-all font-black shadow-lg cursor-pointer active:scale-95 disabled:bg-slate-300 disabled:cursor-not-allowed text-base"
                >
                  {isSavingGas ? 'กำลังบันทึก...' : 'บันทึกขั้นค่าน้ำมัน'}
                </button>
              </div>
            </div>
          )}

          {activeView === 'drink' && (
            <div className="animate-in fade-in slide-in-from-right-4 duration-300 space-y-6 py-4">
              <div className="bg-sky-50/50 rounded-4xl p-6 md:p-8 border border-sky-100 relative overflow-hidden">
                <div className="flex items-center gap-4 mb-6">
                  <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center shadow-sm text-sky-500 shrink-0">
                    <CupSoda size={32} />
                  </div>
                  <div>
                    <h4 className="font-black text-slate-800 text-xl">คำตรวจจับเมนูน้ำ</h4>
                    <p className="text-sm font-medium text-slate-500 mt-1">
                      ถ้าเมนูมีคำเหล่านี้ บอร์ดจะเปิดปุ่ม &quot;มีน้ำ&quot; ให้เอง (พนักงานกดแก้เองได้เสมอ) แล้วไรเดอร์จะเห็นป้ายเตือนเอาน้ำ
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="bg-white p-5 rounded-2xl border border-sky-100 shadow-sm">
                    <label className="block text-xs font-black text-sky-700 mb-1 uppercase tracking-wide">🥤 คำที่แปลว่ามีน้ำ</label>
                    <p className="text-[11px] font-medium text-slate-400 mb-3">เช่น ชา, กาแฟ, โค้ก — เจอคำไหนก็ถือว่ามีน้ำ</p>
                    <WordChips tone="sky" words={drinkWords.drink} onChange={(w) => persistDrinkWords({ ...drinkWords, drink: w })} />
                  </div>

                  <div className="bg-white p-5 rounded-2xl border border-rose-100 shadow-sm">
                    <label className="block text-xs font-black text-rose-600 mb-1 uppercase tracking-wide">🍜 คำยกเว้น (เป็นอาหาร ไม่ใช่น้ำ)</label>
                    <p className="text-[11px] font-medium text-slate-400 mb-3">เช่น น้ำปลา, น้ำซุป, ชาม — ระบบตัดคำเหล่านี้ทิ้งก่อนค้นหา กัน &quot;น้ำ&quot;/&quot;ชา&quot; ในชื่ออาหารทำให้เข้าใจผิด</p>
                    <WordChips tone="rose" words={drinkWords.notDrink} onChange={(w) => persistDrinkWords({ ...drinkWords, notDrink: w })} />
                  </div>

                  <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
                    <label className="block text-xs font-black text-slate-600 mb-2 uppercase tracking-wide">🧪 ลองพิมพ์เมนูดู</label>
                    <input
                      value={drinkTest}
                      onChange={(e) => setDrinkTest(e.target.value)}
                      placeholder="เช่น ก๋วยเตี๋ยวน้ำตก + ชาเย็น"
                      className="w-full bg-slate-50 border border-slate-200 p-3 rounded-xl text-sm font-bold text-slate-700 outline-none focus:ring-4 focus:ring-sky-500/10 focus:border-sky-500"
                    />
                    {drinkTest.trim() !== '' && (() => {
                      const hit = detectDrink(drinkTest, drinkWords);
                      return hit
                        ? <p className="mt-2 text-sm font-black text-sky-600">🥤 มีน้ำ (เจอคำว่า &quot;{hit}&quot;)</p>
                        : <p className="mt-2 text-sm font-black text-slate-400">ไม่มีน้ำ</p>;
                    })()}
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setConfirmDialog({
                        isOpen: true,
                        title: 'กลับเป็นค่าเดิม?',
                        message: 'คำที่เพิ่ม/ลบเองทั้งหมดจะหายไป และใช้ชุดคำเริ่มต้นของระบบแทน',
                        onConfirm: () => {
                          setConfirmDialog({ isOpen: false, title: '', message: '', onConfirm: null });
                          persistDrinkWords(DEFAULT_DRINK_WORDS);
                        },
                      })}
                      className="flex items-center justify-center gap-1.5 px-4 py-3 rounded-xl border border-slate-200 bg-white text-slate-500 font-bold text-sm hover:bg-slate-50 cursor-pointer"
                    >
                      <RotateCcw size={16} /> กลับเป็นค่าเดิม
                    </button>
                    <span className={`text-xs font-black ${isSavingDrink ? 'text-sky-500 animate-pulse' : 'text-emerald-600'}`}>
                      {isSavingDrink ? 'กำลังบันทึก...' : '✓ เพิ่ม/ลบคำแล้วบันทึกอัตโนมัติ'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeView === 'store' && (
            <div className="animate-in fade-in slide-in-from-right-4 duration-300 space-y-6 py-4">
              <div className="bg-indigo-50/50 rounded-4xl p-6 md:p-8 border border-indigo-100 relative overflow-hidden">
                <div className="flex items-center gap-4 mb-6">
                  <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center shadow-sm text-indigo-500 shrink-0">
                    <MoonStar size={32} />
                  </div>
                  <div>
                    <h4 className="font-black text-slate-800 text-xl">จำกัดงานไรเดอร์</h4>
                    <p className="text-sm font-medium text-slate-500 mt-1">
                      ป้องกันไรเดอร์กดยึดออเดอร์ไว้คนเดียวเยอะเกินไป
                    </p>
                  </div>
                </div>

                <div className="space-y-4">
                  {/* 🌟 1. กล่องตั้งค่าเริ่มต้น (ทุกคน) */}
                  <div className="bg-white p-6 rounded-2xl border border-indigo-100 shadow-sm">
                    <label className="block text-sm font-black text-slate-700 mb-4">
                      ตั้งค่าเริ่มต้น (สำหรับไรเดอร์ทุกคน)
                    </label>
                    <div className="flex items-center gap-3">
                      <input 
                        type="number" 
                        min="1" max="20" step="1"
                        value={riderOrderLimit || ''}
                        onChange={(e) => setRiderOrderLimit(Number(e.target.value))}
                        className="w-24 text-center bg-slate-50 border border-slate-200 p-4 rounded-xl text-xl outline-none focus:ring-4 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all font-black text-indigo-600 shadow-inner"
                      />
                      <span className="text-lg font-black text-slate-500">บิล / คน</span>
                    </div>
                  </div>

                  {/* 🌟 2. กล่องตั้งค่ารายบุคคล */}
                  <div className="bg-white p-6 rounded-2xl border border-indigo-100 shadow-sm space-y-4">
                    <label className="block text-sm font-black text-slate-700">
                      จำกัดงานแยกรายบุคคล (ระบุเฉพาะคน)
                    </label>
                    <div className="space-y-2 max-h-80 overflow-y-auto thin-scrollbar pr-2">
                      {employees.filter(e => e.role === 'rider').map(rider => (
                        <div key={rider.id} className="flex flex-col sm:flex-row sm:items-center justify-between bg-slate-50 p-3 rounded-xl border border-slate-100 gap-3 hover:bg-slate-100 transition-colors">
                          <span className="font-bold text-slate-700 text-sm flex items-center gap-2">
                            <span className="w-8 h-8 bg-indigo-100 text-indigo-600 rounded-full flex items-center justify-center font-black">{rider.username.charAt(0)}</span>
                            {rider.username}
                          </span>
                          <select
                            value={rider.custom_order_limit === null || rider.custom_order_limit === undefined ? 'default' : rider.custom_order_limit}
                            onChange={(e) => {
                              const val = e.target.value === 'default' ? null : Number(e.target.value);
                              setEmployees(prev => prev.map(p => p.id === rider.id ? { ...p, custom_order_limit: val } : p));
                            }}
                            className={`p-2.5 border rounded-lg text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer shadow-sm transition-all
                              ${rider.custom_order_limit ? 'bg-indigo-50 text-indigo-700 border-indigo-200' : 'bg-white text-slate-500 border-slate-200'}
                            `}
                          >
                            <option value="default">ใช้ค่าเริ่มต้น ({riderOrderLimit} บิล)</option>
                            {[1,2,3,4,5,6,7,8,9,10].map(num => (
                              <option key={num} value={num}>จำกัดเฉพาะ {num} บิล</option>
                            ))}
                          </select>
                        </div>
                      ))}
                      {employees.filter(e => e.role === 'rider').length === 0 && (
                        <div className="text-center text-slate-400 text-sm font-bold py-4">ไม่พบรายชื่อไรเดอร์</div>
                      )}
                    </div>
                  </div>
                </div>

                <button 
                  onClick={handleSaveRiderLimit}
                  disabled={isSavingLimit}
                  className="mt-6 w-full flex items-center justify-center py-4 text-white bg-indigo-600 hover:bg-indigo-700 rounded-2xl transition-all font-black shadow-lg cursor-pointer active:scale-95 disabled:bg-slate-300 disabled:cursor-not-allowed text-base"
                >
                  {isSavingLimit ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่าทั้งหมด'}
                </button>
              </div>
            </div>
          )}

          {activeView === 'theme' && (
            <div className="animate-in fade-in slide-in-from-right-4 duration-300 space-y-8 pb-4">
              <div className="bg-blue-50 p-4 rounded-2xl border border-blue-100">
                <label className="block text-xs font-black text-blue-800 mb-2 uppercase tracking-wide">จัดการธีมของสาขา</label>
                <select 
                  value={selectedBranchId}
                  onChange={(e) => setSelectedBranchId(e.target.value)}
                  className="w-full p-3 bg-white border border-blue-200 rounded-xl text-sm font-bold text-blue-900 outline-none focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all cursor-pointer shadow-sm"
                >
                  <option value="ALL">🌟 เปลี่ยนทุกสาขาเป็นธีมเดียวกัน</option>
                  {branches.map(b => (
                    <option key={b.id} value={b.id}>เปลี่ยนเฉพาะสาขา: {b.name}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-4">
                <h4 className="font-black text-slate-800 text-base flex items-center bg-slate-50 p-3 rounded-xl border border-slate-100">
                  <PaintBucket size={20} className="mr-2 text-blue-500"/> เลือกสีจากพาเลท (56 เฉดสี)
                </h4>
                <div className="grid grid-cols-6 md:grid-cols-8 gap-2 px-2">
                  {COLORS.map(color => (
                    <button 
                      key={color} 
                      onClick={() => handleColorSelect(color)}
                      title={color}
                      className={`h-10 w-full rounded-xl border-2 transition-all cursor-pointer ${bgColor === color && !bgImage ? 'border-blue-500 scale-110 shadow-lg z-10' : 'border-slate-200 shadow-sm hover:scale-110 hover:z-10 hover:border-blue-300'}`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </div>

              <div className="p-4 bg-blue-50/50 rounded-2xl border border-blue-100 flex items-center justify-between shadow-sm mx-2">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-white rounded-full flex items-center justify-center text-blue-500 shadow-sm">
                    <Palette size={20} />
                  </div>
                  <div>
                    <h5 className="font-black text-slate-800">จานผสมสีตามใจชอบ</h5>
                    <p className="text-[11px] font-bold text-slate-500">จิ้มที่กล่องสีขวามือเพื่อปรับเฉดสีเอง</p>
                  </div>
                </div>
                <div className="relative w-12 h-12 rounded-xl overflow-hidden shadow-md border-2 border-white cursor-pointer hover:scale-105 transition-transform" style={{ backgroundColor: bgColor }}>
                  <input 
                    type="color" 
                    value={bgColor} 
                    onChange={(e) => handleColorSelect(e.target.value)}
                    className="absolute -top-4 -left-4 w-20 h-20 cursor-pointer opacity-0"
                    title="คลิกเพื่อผสมสี"
                  />
                </div>
              </div>

              <div className="space-y-4 pt-6 border-t border-slate-100">
                <h4 className="font-black text-slate-800 text-base flex items-center bg-slate-50 p-3 rounded-xl border border-slate-100">
                  <ImageIcon size={20} className="mr-2 text-purple-500"/> อัปโหลดรูปภาพพื้นหลัง
                </h4>
                
                {bgImage ? (
                  <div className="space-y-3">
                    <div className="relative h-48 md:h-64 rounded-2xl overflow-hidden border-4 border-purple-500 shadow-lg group mx-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img 
                        src={bgImage} 
                        alt="Background Preview" 
                        className="w-full h-full opacity-90"
                        style={{ objectFit: bgOption === 'contain' ? 'contain' : 'cover' }} 
                      />
                      <button onClick={handleRemoveImage} className="absolute top-3 right-3 p-3 bg-red-500 text-white rounded-xl opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-2 text-sm font-black shadow-xl hover:bg-red-600 cursor-pointer hover:scale-105">
                        <Trash2 size={18} /> ลบรูปภาพนี้
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2 mx-2">
                      <button onClick={() => handleBgOptionSelect('cover')} className={`flex flex-col items-center justify-center p-3 rounded-xl border-2 transition-all cursor-pointer ${bgOption === 'cover' ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'}`}>
                        <Maximize size={18} className="mb-1" />
                        <span className="text-[10px] font-bold uppercase tracking-wider">เต็มจอ (Cover)</span>
                      </button>
                      <button onClick={() => handleBgOptionSelect('contain')} className={`flex flex-col items-center justify-center p-3 rounded-xl border-2 transition-all cursor-pointer ${bgOption === 'contain' ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'}`}>
                        <Minimize size={18} className="mb-1" />
                        <span className="text-[10px] font-bold uppercase tracking-wider">พอดีจอ (Fit)</span>
                      </button>
                      <button onClick={() => handleBgOptionSelect('repeat')} className={`flex flex-col items-center justify-center p-3 rounded-xl border-2 transition-all cursor-pointer ${bgOption === 'repeat' ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'}`}>
                        <LayoutGrid size={18} className="mb-1" />
                        <span className="text-[10px] font-bold uppercase tracking-wider">ต่อลาย (Tile)</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div 
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    onPaste={handlePaste}
                    tabIndex={0}
                    className={`h-40 mx-2 border-2 border-dashed rounded-2xl flex flex-col items-center justify-center transition-all cursor-pointer shadow-sm outline-none
                      ${isDragOver ? 'border-blue-500 bg-blue-100 text-blue-600 scale-105' : 'border-slate-300 bg-slate-50/50 text-slate-400 hover:border-purple-500 hover:bg-purple-50 hover:text-purple-500'}
                    `}
                  >
                    <ImagePlus size={36} className={`mb-3 ${isDragOver ? 'animate-bounce' : ''}`} />
                    <span className="text-sm md:text-base font-bold text-center px-4">
                      {isDragOver ? 'ปล่อยรูปภาพที่นี่เลย!' : 'คลิก ลากไฟล์มาวาง หรือ กด Ctrl+V'}
                    </span>
                  </div>
                )}
                <input type="file" accept="image/*" ref={fileInputRef} onChange={handleImageUpload} className="hidden" />
              </div>
            </div>
          )}

        </div>
      </div>

      {/* 🌟 Modal: ล้างกระดานออเดอร์ (ย้ายมาใหม่และทำ Animation) */}
      {isClearBoardOpen && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-md flex items-center justify-center p-4 z-100 animate-in fade-in duration-300">
          <div className="bg-white rounded-4xl shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 slide-in-from-bottom-10 duration-500 flex flex-col p-8 text-center relative border border-white/20">
            <div className="w-24 h-24 bg-rose-100 text-rose-500 rounded-full flex items-center justify-center mx-auto mb-6 shadow-inner relative">
              <div className="absolute inset-0 bg-rose-200 rounded-full animate-ping opacity-20"></div>
              <Trash2 size={48} className="animate-wiggle drop-shadow-md" />
            </div>
            
            <h3 className="text-2xl font-black text-slate-800 tracking-tight mb-2">
              ล้างกระดานออเดอร์
            </h3>
            <p className="text-sm text-slate-500 font-medium mb-6 leading-relaxed px-2">
              เลือกล้างออเดอร์เพื่อปิดยอดจบวัน ออเดอร์จะถูกซ่อนจากกระดาน (ดูย้อนหลังได้ในหน้าสถิติ)
            </p>
            
            <form onSubmit={handleClearBoard} className="space-y-6">
              <select 
                value={clearTarget}
                onChange={e => setClearTarget(e.target.value)}
                className="w-full p-4 bg-slate-50 border-2 border-slate-200 rounded-2xl text-sm font-bold text-slate-800 outline-none focus:bg-white focus:ring-4 focus:ring-rose-500/10 focus:border-rose-500 transition-all cursor-pointer text-center shadow-sm"
              >
                <option value="ALL">⚠️ ล้างกระดานทุกสาขาพร้อมกัน</option>
                {branches.map(b => (
                  <option key={b.id} value={b.id}>เฉพาะ {b.name}</option>
                ))}
              </select>

              <div className="flex gap-3">
                <button 
                  type="button" onClick={() => setIsClearBoardOpen(false)}
                  className="flex-1 py-4 bg-slate-100 text-slate-600 font-black tracking-widest uppercase rounded-2xl hover:bg-slate-200 transition-all cursor-pointer active:scale-95 text-xs"
                >
                  ยกเลิก
                </button>
                <button 
                  type="submit" disabled={isClearing}
                  className="flex-[1.5] py-4 text-white font-black tracking-widest uppercase rounded-2xl transition-all cursor-pointer shadow-xl active:scale-95 text-xs bg-linear-to-r from-rose-500 to-red-600 hover:from-rose-600 hover:to-red-700 shadow-rose-500/40 disabled:from-slate-300 disabled:to-slate-400 disabled:shadow-none"
                >
                  {isClearing ? "กำลังล้าง..." : "ล้างกระดานเลย"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 🌟 Modal: ระบบยืนยัน (Confirm Dialog กลางจอ) */}
      {confirmDialog.isOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 z-200 animate-in fade-in duration-300">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 slide-in-from-bottom-5 duration-300 flex flex-col p-6 text-center border border-white/20">
            <div className="w-20 h-20 bg-amber-100 text-amber-500 rounded-full flex items-center justify-center mx-auto mb-5 shadow-inner relative">
              <div className="absolute inset-0 bg-amber-200 rounded-full animate-ping opacity-20"></div>
              <AlertTriangle size={40} className="animate-pulse drop-shadow-md" />
            </div>
            
            <h3 className="text-xl font-black text-slate-800 tracking-tight mb-2">
              {confirmDialog.title}
            </h3>
            <p className="text-sm text-slate-500 font-medium mb-6 leading-relaxed">
              {confirmDialog.message}
            </p>
            
            <div className="flex gap-3 mt-2">
              <button 
                type="button" 
                onClick={() => setConfirmDialog({ isOpen: false, title: '', message: '', onConfirm: null })}
                className="flex-1 py-3.5 bg-slate-100 text-slate-600 font-black tracking-widest uppercase rounded-2xl hover:bg-slate-200 transition-all cursor-pointer active:scale-95 text-xs"
              >
                ยกเลิก
              </button>
              <button 
                type="button" 
                onClick={() => {
                  if (confirmDialog.onConfirm) confirmDialog.onConfirm();
                }}
                className="flex-1 py-3.5 text-white font-black tracking-widest uppercase rounded-2xl transition-all cursor-pointer shadow-xl active:scale-95 text-xs bg-linear-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 shadow-amber-500/30"
              >
                ยืนยัน
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Animations CSS */}
      <style jsx global>{`
        @keyframes float {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-5px); }
        }
        @keyframes wiggle {
          0%, 100% { transform: rotate(-3deg); }
          50% { transform: rotate(3deg); }
        }
        @keyframes spin-slow {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        .animate-float { animation: float 3s ease-in-out infinite; }
        .animate-wiggle { animation: wiggle 2s ease-in-out infinite; }
        .animate-spin-slow { animation: spin-slow 8s linear infinite; }
      `}</style>
    </div>
  );
}