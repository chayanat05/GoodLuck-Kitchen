"use client";
import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Swal from "sweetalert2";
import {
  ChevronLeft, Trash2, X, Loader2, ImageIcon, ImagePlus, ClipboardPaste, FileSpreadsheet,
  ShoppingBasket, Package, Flame, Zap, House, Wrench, Fuel, Ellipsis,
  type LucideIcon,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { uploadMedia } from "@/lib/mediaUpload";
import { mediaUrl } from "@/lib/media";
import { useBusinessDayStart, splitBizTime } from "@/hooks/useBusinessDayStart";

// ---------- หมวดรายจ่าย (key ต้องตรงกับ constraint ใน migration 20261212_expenses) ----------
type CategoryKey = "ingredients" | "packaging" | "gas" | "utilities" | "rent" | "repair" | "transport" | "other";

const CATEGORIES: { key: CategoryKey; label: string; icon: LucideIcon; chip: string }[] = [
  { key: "ingredients", label: "วัตถุดิบ/ของสด", icon: ShoppingBasket, chip: "bg-rose-50 text-rose-600 border-rose-200" },
  { key: "packaging", label: "บรรจุภัณฑ์", icon: Package, chip: "bg-orange-50 text-orange-600 border-orange-200" },
  { key: "gas", label: "แก๊ส", icon: Flame, chip: "bg-amber-50 text-amber-600 border-amber-200" },
  { key: "utilities", label: "น้ำ/ไฟ/เน็ต", icon: Zap, chip: "bg-sky-50 text-sky-600 border-sky-200" },
  { key: "rent", label: "ค่าเช่า", icon: House, chip: "bg-violet-50 text-violet-600 border-violet-200" },
  { key: "repair", label: "ซ่อมบำรุง", icon: Wrench, chip: "bg-slate-100 text-slate-600 border-slate-300" },
  { key: "transport", label: "น้ำมันรถ/เดินทาง", icon: Fuel, chip: "bg-blue-50 text-blue-600 border-blue-200" },
  { key: "other", label: "อื่นๆ", icon: Ellipsis, chip: "bg-teal-50 text-teal-600 border-teal-200" },
];
const CAT = Object.fromEntries(CATEGORIES.map((c) => [c.key, c])) as Record<CategoryKey, (typeof CATEGORIES)[number]>;

type PayMethod = "เงินสด" | "โอน";

interface Expense {
  id: string;
  expense_date: string; // YYYY-MM-DD (วันทำการ)
  category: CategoryKey;
  amount: number;
  payment_method: PayMethod;
  vendor: string | null;
  note: string | null;
  receipt_key: string | null;
  created_at: string;
}

interface FormState {
  id: string | null;
  date: string | null; // null = วันนี้ (คิดตอนกดบันทึก)
  category: CategoryKey;
  amount: string;
  payment_method: PayMethod;
  vendor: string | null; // null = ไม่แสดงช่องร้านค้า (รายการใหม่ใช้ช่องรายละเอียดช่องเดียว)
  note: string;
}

/** key = null ระหว่างกำลังอัปโหลด */
interface Slip { key: string | null; preview: string }

const EMPTY_FORM: FormState = { id: null, date: null, category: "ingredients", amount: "", payment_method: "เงินสด", vendor: null, note: "" };
const FIELDS = "id, expense_date, category, amount, payment_method, vendor, note, receipt_key, created_at";
const INPUT = "w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-base font-bold text-slate-700 outline-none focus:border-rose-400";

// ---------- วันที่ ----------
const pad = (n: number) => String(n).padStart(2, "0");
const toYmd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** วันทำการปัจจุบัน — ก่อนเวลาตัดรอบ ถือเป็นวันก่อนหน้า */
function currentBizDate(bizStart: string) {
  const now = new Date();
  const { h, m } = splitBizTime(bizStart);
  if (now.getHours() < h || (now.getHours() === h && now.getMinutes() < m)) now.setDate(now.getDate() - 1);
  return toYmd(now);
}

function monthRange(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  return { from: `${ym}-01`, to: toYmd(new Date(y, m, 0)) }; // วันสุดท้ายของเดือน
}

const fmtShort = (ymd: string) =>
  new Date(`${ymd}T00:00:00`).toLocaleDateString("th-TH", { weekday: "short", day: "numeric", month: "short" });
const baht = (n: number) => `฿${n.toLocaleString("th-TH", { maximumFractionDigits: 2 })}`;

const sum = (list: Expense[]) => Math.round(list.reduce((s, e) => s + e.amount, 0) * 100) / 100;
const toExpense = (e: object) => ({ ...e, amount: Number((e as Expense).amount) }) as Expense;
const titleOf = (e: Expense) => e.vendor || e.note || (CAT[e.category] ?? CAT.other).label;
const newestFirst = (a: Expense, b: Expense) =>
  b.expense_date.localeCompare(a.expense_date) || b.created_at.localeCompare(a.created_at);

export default function ExpensesPage() {
  const router = useRouter();
  // กลับหน้าที่กดเข้ามา (บอร์ดสาขา/บัญชี/หน้าเลือกสาขา) — เปิดหน้านี้ตรงๆ ไม่มีหน้าก่อนหน้า ให้ไปหน้าเลือกสาขา
  const goBack = () => {
    if (window.history.length > 1) router.back();
    else router.push("/home");
  };

  const bizStart = useBusinessDayStart("07:00");
  const today = currentBizDate(bizStart);

  const [month, setMonth] = useState(() => today.slice(0, 7));
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [slip, setSlip] = useState<Slip | null>(null);
  const [saving, setSaving] = useState(false);
  const [dragging, setDragging] = useState(false);

  const savingRef = useRef(false);
  const uploadSeq = useRef(0);
  const uploadRef = useRef<Promise<string | null> | null>(null);
  const draftRef = useRef<{ form: FormState; slip: Slip | null } | null>(null); // รายการที่พิมพ์ค้างไว้ก่อนกดแก้ไขรายการเก่า
  const fileRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);

  // ---------- โหลดข้อมูลทั้งเดือน ----------
  const load = useCallback(async (isCurrent: () => boolean = () => true) => {
    const { from, to } = monthRange(month);
    const { data, error } = await supabase
      .from("expenses")
      .select(FIELDS)
      .gte("expense_date", from)
      .lte("expense_date", to)
      .order("expense_date", { ascending: false })
      .order("created_at", { ascending: false });
    if (!isCurrent()) return; // เปลี่ยนเดือนไปแล้วระหว่างโหลด
    if (error) toast.error("โหลดรายจ่ายไม่สำเร็จ");
    else setExpenses((data ?? []).map(toExpense));
    setLoading(false);
  }, [month]);

  useEffect(() => {
    let alive = true;
    load(() => alive);
    return () => { alive = false; };
  }, [load]);

  const changeMonth = (ym: string) => {
    if (!ym || ym === month) return;
    setLoading(true);
    setExpenses([]);
    setMonth(ym);
  };

  // ---------- ยอดรวม + จัดกลุ่มตามวัน ----------
  const total = useMemo(() => sum(expenses), [expenses]);
  const grouped = useMemo(() => {
    const map = new Map<string, Expense[]>();
    for (const e of expenses) map.set(e.expense_date, [...(map.get(e.expense_date) ?? []), e]);
    return [...map.entries()];
  }, [expenses]);
  const todayTotal = sum(expenses.filter((e) => e.expense_date === today));

  // ---------- สลิป: เลือกไฟล์ / ลากวาง / คัดลอกวาง ----------
  // แสดงรูปทันทีแล้วอัปโหลดเบื้องหลัง — กดบันทึกได้เลย ระบบรออัปโหลดให้เอง
  const attachSlip = useCallback((file: File) => {
    if (savingRef.current) return;
    if (!file.type.startsWith("image/")) { toast.error("ใช้ได้เฉพาะไฟล์รูปภาพ"); return; }
    const seq = ++uploadSeq.current;
    const preview = URL.createObjectURL(file);
    setSlip({ key: null, preview });
    uploadRef.current = uploadMedia(file, "expense-receipt").then(
      (key) => {
        if (seq === uploadSeq.current) setSlip({ key, preview });
        return key;
      },
      (err) => {
        if (seq === uploadSeq.current) {
          setSlip(null);
          toast.error(err instanceof Error ? err.message : "อัปโหลดสลิปไม่สำเร็จ");
        }
        return null;
      },
    );
  }, []);

  const removeSlip = () => {
    uploadSeq.current++; // ทิ้งผลอัปโหลดที่ยังค้างอยู่
    setSlip(null);
  };

  // วาง/ลากรูปได้จากทุกจุดในหน้า
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
      if (!file) return;
      // คัดลอกจาก Excel/Word จะได้ทั้งข้อความและรูป → ถ้ากำลังพิมพ์ในช่องอยู่ ให้วางเป็นข้อความตามปกติ
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if (typing && e.clipboardData?.getData("text/plain")) return;
      e.preventDefault();
      attachSlip(file);
    };
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files");
    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDragging(true);
    };
    const onDragLeave = (e: DragEvent) => { if (!e.relatedTarget) setDragging(false); };
    const onDrop = (e: DragEvent) => {
      setDragging(false);
      if (!hasFiles(e)) return;
      e.preventDefault(); // กันเบราว์เซอร์เปิดรูปแทนหน้าเว็บ
      const file = e.dataTransfer?.files[0];
      if (file) attachSlip(file);
    };
    window.addEventListener("paste", onPaste);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [attachSlip]);

  // ปุ่ม "วางรูป" สำหรับมือถือที่ไม่มี Ctrl+V
  const pasteFromClipboard = async () => {
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => t.startsWith("image/"));
        if (type) return attachSlip(new File([await item.getType(type)], "slip", { type }));
      }
      toast.error("ยังไม่ได้คัดลอกรูปไว้");
    } catch {
      toast.error("เบราว์เซอร์ไม่อนุญาตให้วางรูป ใช้ปุ่มเลือกรูปแทนได้เลย");
    }
  };

  // ---------- ฟอร์ม ----------
  const focusAmount = () => {
    // มือถือไม่โฟกัสเอง คีย์บอร์ดจะได้ไม่เด้งมาบังรายการ
    if (window.matchMedia("(pointer: fine)").matches) setTimeout(() => amountRef.current?.focus(), 0);
  };

  const startEdit = (e: Expense) => {
    if (savingRef.current) return;
    if (slip && !slip.key) { toast.error("รออัปโหลดสลิปให้เสร็จก่อน"); return; }
    if (!form.id) draftRef.current = { form, slip };
    setForm({
      id: e.id, date: e.expense_date, category: e.category, amount: String(e.amount),
      payment_method: e.payment_method, vendor: e.vendor, note: e.note ?? "",
    });
    setSlip(e.receipt_key ? { key: e.receipt_key, preview: mediaUrl(e.receipt_key) } : null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const endEdit = () => {
    uploadSeq.current++;
    setForm(draftRef.current?.form ?? EMPTY_FORM);
    setSlip(draftRef.current?.slip ?? null);
    draftRef.current = null;
  };

  /** ปิดแก้ไขโดยไม่บันทึก → กลับไปกรอกรายการใหม่ */
  const closeEdit = () => {
    if (!form.id || savingRef.current) return;
    endEdit();
    focusAmount();
  };

  const handleSave = async () => {
    if (savingRef.current) return;
    const amount = Math.round(Number(form.amount) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error("ใส่จำนวนเงินก่อน");
      amountRef.current?.focus();
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      const receipt_key = slip ? slip.key ?? (await uploadRef.current) : null;
      if (slip && !receipt_key) return; // อัปโหลดไม่สำเร็จ (แจ้งเตือนไปแล้ว) → ให้แนบใหม่หรือกดบันทึกแบบไม่มีสลิป

      const row = {
        expense_date: form.date ?? currentBizDate(bizStart),
        category: form.category,
        amount,
        payment_method: form.payment_method,
        vendor: form.vendor?.trim() || null,
        note: form.note.trim() || null,
        receipt_key,
      };
      const { data, error } = await (form.id
        ? supabase.from("expenses").update(row).eq("id", form.id)
        : supabase.from("expenses").insert(row)
      ).select(FIELDS).single();
      if (error) { toast.error("บันทึกไม่สำเร็จ: " + error.message); return; }

      toast.success(form.id ? "แก้ไขแล้ว" : `บันทึก ${baht(amount)} แล้ว`);
      if (form.id) endEdit();
      else {
        // คงหมวด/วิธีจ่าย/วันที่ไว้ ลงรายการต่อไปได้ไว
        setForm((f) => ({ ...f, amount: "", note: "" }));
        setSlip(null);
      }

      const saved = toExpense(data);
      if (saved.expense_date.slice(0, 7) !== month) changeMonth(saved.expense_date.slice(0, 7));
      else setExpenses((prev) => [...prev.filter((x) => x.id !== saved.id), saved].sort(newestFirst));
      focusAmount();
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleDelete = async (e: Expense) => {
    const res = await Swal.fire({
      title: "ลบรายจ่ายนี้?",
      text: `${titleOf(e)} ${baht(e.amount)}`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "ลบ",
      cancelButtonText: "ยกเลิก",
      confirmButtonColor: "#e11d48",
    });
    if (!res.isConfirmed) return;
    if (form.id === e.id) endEdit();
    setExpenses((prev) => prev.filter((x) => x.id !== e.id));
    const { error } = await supabase.from("expenses").delete().eq("id", e.id);
    if (error) { toast.error("ลบไม่สำเร็จ"); load(); }
    else toast.success("ลบแล้ว");
  };

  // ---------- ส่งออก Excel (CSV UTF-8 + BOM → Excel เปิดแล้วภาษาไทยไม่เพี้ยน) ----------
  const handleExport = () => {
    const cell = (v: string | number) => {
      // ข้อความที่ขึ้นต้นด้วย = + - @ จะถูก Excel อ่านเป็นสูตร → ใส่ ' นำหน้าให้เป็นข้อความธรรมดา
      const s = typeof v === "string" && /^[=+\-@]/.test(v) ? `'${v}` : String(v);
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = [
      ["วันที่", "หมวด", "ร้านค้า", "รายละเอียด", "วิธีจ่าย", "จำนวนเงิน (บาท)", "ใบเสร็จ"],
      ...[...expenses].reverse().map((e) => [
        e.expense_date, (CAT[e.category] ?? CAT.other).label, e.vendor ?? "", e.note ?? "", e.payment_method, e.amount, e.receipt_key ? "มี" : "",
      ]),
      ["", "", "", "", "รวม", total, ""],
    ].map((r) => r.map(cell).join(",")).join("\r\n");

    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `รายจ่าย-${month}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000); // Safari บน iPhone ต้องรอให้เริ่มดาวน์โหลดก่อน
  };

  const date = form.date ?? today;
  const backdated = !form.id && date !== today;

  return (
    <div className="min-h-screen bg-slate-50 font-sans pb-16" onKeyDown={(e) => { if (e.key === "Escape") closeEdit(); }}>
      <div className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-sm">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center gap-3">
          <button type="button" onClick={goBack} aria-label="ย้อนกลับ" className="p-2 hover:bg-slate-100 rounded-full text-slate-500 bg-white shadow-sm border border-slate-200 active:scale-95 cursor-pointer">
            <ChevronLeft size={20} />
          </button>
          <h1 className="text-xl font-black text-slate-800 tracking-tight">บันทึกรายจ่าย</h1>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-4 space-y-6">
        {/* ---------- ฟอร์ม ---------- */}
        <form
          onSubmit={(e) => { e.preventDefault(); handleSave(); }}
          className={`bg-white rounded-3xl p-4 sm:p-5 shadow-sm border-2 ${form.id ? "border-amber-400" : "border-slate-200"}`}
        >
          <fieldset disabled={saving} className="space-y-3 min-w-0">
            {form.id && (
              <div className="flex items-center justify-between">
                <span className="text-sm font-black text-amber-600">กำลังแก้ไขรายการเดิม</span>
                <button type="button" onClick={closeEdit} className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-black text-white active:scale-95 cursor-pointer">
                  <X size={16} /> ปิดแก้ไข
                </button>
              </div>
            )}

            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-black text-slate-400">฿</span>
              <input
                ref={amountRef}
                autoFocus
                inputMode="decimal"
                autoComplete="off"
                aria-label="จำนวนเงิน"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value.replace(/[^\d.]/g, "") })}
                placeholder="0"
                className="w-full pl-11 pr-4 py-3 bg-slate-50 border-2 border-slate-200 rounded-2xl text-3xl font-black text-slate-800 outline-none focus:bg-white focus:border-rose-400"
              />
            </div>

            <div className="grid grid-cols-4 gap-2">
              {CATEGORIES.map((c) => {
                const Icon = c.icon;
                const active = form.category === c.key;
                return (
                  <button
                    key={c.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setForm({ ...form, category: c.key })}
                    className={`flex flex-col items-center gap-1 px-1 py-2 rounded-2xl border-2 text-xs font-black leading-tight cursor-pointer ${active ? c.chip + " border-current" : "border-slate-100 text-slate-500 hover:border-slate-300"}`}
                  >
                    <Icon size={20} />
                    {c.label}
                  </button>
                );
              })}
            </div>

            {/* รายการเก่าที่เคยแยกช่อง "ร้านค้า" ไว้ — ยังแก้ได้ */}
            {form.vendor !== null && (
              <input
                value={form.vendor}
                onChange={(e) => setForm({ ...form, vendor: e.target.value })}
                placeholder="ร้านค้า"
                aria-label="ร้านค้า"
                className={INPUT}
              />
            )}
            <input
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              placeholder="ซื้ออะไร / ร้านไหน (ไม่บังคับ)"
              aria-label="รายละเอียด"
              className={INPUT}
            />

            <div className="grid grid-cols-2 gap-2">
              <div className="flex bg-slate-100 p-1 rounded-2xl">
                {(["เงินสด", "โอน"] as PayMethod[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={form.payment_method === m}
                    onClick={() => setForm({ ...form, payment_method: m })}
                    className={`flex-1 py-2 rounded-xl text-sm font-black cursor-pointer ${form.payment_method === m ? "bg-white text-slate-800 shadow-sm" : "text-slate-500"}`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <input
                type="date"
                aria-label="วันที่"
                value={date}
                // วันนี้ = null → เปิดหน้าค้างข้ามวันแล้ววันที่ยังขยับตาม
                onChange={(e) => setForm({ ...form, date: e.target.value && (form.id || e.target.value !== today) ? e.target.value : form.id ? form.date : null })}
                className={`min-w-0 w-full rounded-2xl border px-3 py-2 text-sm font-bold outline-none focus:border-rose-400 ${backdated ? "bg-amber-50 border-amber-400 text-amber-800" : "bg-slate-50 border-slate-200 text-slate-700"}`}
              />
            </div>

            {/* สลิป */}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) attachSlip(file);
              }}
            />
            {slip ? (
              <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={slip.preview} alt="สลิป" className="w-full max-h-48 object-contain" />
                {!slip.key && (
                  <span className="absolute bottom-2 left-2 flex items-center gap-1.5 rounded-full bg-slate-800/80 px-3 py-1 text-xs font-bold text-white">
                    <Loader2 size={12} className="animate-spin" /> กำลังอัปโหลด
                  </span>
                )}
                <button type="button" onClick={removeSlip} aria-label="เอาสลิปออก" className="absolute top-2 right-2 p-2 bg-white rounded-full text-rose-600 shadow cursor-pointer">
                  <X size={16} />
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="flex-1 flex items-center justify-center gap-2 py-3 border-2 border-dashed border-slate-300 rounded-2xl text-sm font-black text-slate-500 hover:border-teal-400 hover:text-teal-700 cursor-pointer"
                >
                  <ImagePlus size={18} />
                  <span className="pointer-coarse:hidden">แนบสลิป: คลิก ลากวาง หรือ Ctrl+V</span>
                  <span className="hidden pointer-coarse:inline">แนบสลิป</span>
                </button>
                <button
                  type="button"
                  onClick={pasteFromClipboard}
                  className="hidden pointer-coarse:flex items-center gap-2 px-4 border-2 border-dashed border-slate-300 rounded-2xl text-sm font-black text-slate-500"
                >
                  <ClipboardPaste size={18} /> วางรูป
                </button>
              </div>
            )}

            <button
              type="submit"
              className="w-full flex items-center justify-center gap-2 py-3.5 bg-rose-600 hover:bg-rose-700 disabled:bg-slate-400 text-white rounded-2xl text-lg font-black active:scale-[0.98] transition cursor-pointer"
            >
              {saving && <Loader2 size={18} className="animate-spin" />}
              {form.id ? "บันทึกการแก้ไข" : backdated ? `บันทึกของ ${fmtShort(date)}` : "บันทึก"}
            </button>
          </fieldset>
        </form>

        {/* ---------- รายการ ---------- */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <input
              type="month"
              aria-label="เดือน"
              value={month}
              onChange={(e) => changeMonth(e.target.value)}
              className="min-w-0 bg-white border border-slate-200 rounded-xl px-3 py-2 text-sm font-black text-slate-700 outline-none cursor-pointer"
            />
            <button
              type="button"
              onClick={handleExport}
              disabled={expenses.length === 0}
              aria-label="ส่งออก Excel"
              title="ส่งออก Excel"
              className="p-2.5 rounded-xl bg-white border border-slate-200 text-slate-500 hover:text-emerald-700 disabled:opacity-40 cursor-pointer"
            >
              <FileSpreadsheet size={18} />
            </button>
            <div className="ml-auto text-right">
              <p className="text-lg font-black text-slate-800 tabular-nums leading-tight">{baht(total)}</p>
              {month === today.slice(0, 7) && <p className="text-xs font-bold text-slate-500 tabular-nums">วันนี้ {baht(todayTotal)}</p>}
            </div>
          </div>

          {loading ? (
            <div className="flex justify-center py-12"><Loader2 className="animate-spin text-rose-500" size={32} /></div>
          ) : grouped.length === 0 ? (
            <p className="py-12 text-center font-bold text-slate-500">ยังไม่มีรายจ่ายในเดือนนี้</p>
          ) : (
            grouped.map(([day, items]) => (
              <div key={day} className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                <div className="flex justify-between px-4 py-2 bg-slate-50 border-b border-slate-100 text-sm font-black text-slate-600">
                  <span>{day === today ? "วันนี้" : fmtShort(day)}</span>
                  <span className="tabular-nums">{baht(sum(items))}</span>
                </div>
                <ul className="divide-y divide-slate-100">
                  {items.map((e) => {
                    const c = CAT[e.category] ?? CAT.other;
                    const Icon = c.icon;
                    return (
                      <li key={e.id} className={`flex items-center ${form.id === e.id ? "bg-amber-50" : "hover:bg-slate-50"}`}>
                        <button type="button" onClick={() => (form.id === e.id ? closeEdit() : startEdit(e))} className="flex-1 min-w-0 flex items-center gap-3 pl-4 py-3 text-left cursor-pointer">
                          <span className={`w-9 h-9 rounded-xl flex items-center justify-center border shrink-0 ${c.chip}`}><Icon size={18} /></span>
                          <span className="flex-1 min-w-0">
                            <span className="block font-black text-slate-800 truncate">{titleOf(e)}</span>
                            <span className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
                              <span className="truncate">{[c.label, e.payment_method, e.vendor && e.note].filter(Boolean).join(" · ")}</span>
                              {e.receipt_key && <ImageIcon size={12} className="text-teal-600 shrink-0" aria-label="มีสลิป" />}
                            </span>
                          </span>
                          <span className="font-black text-slate-800 tabular-nums">{baht(e.amount)}</span>
                        </button>
                        <button type="button" onClick={() => handleDelete(e)} aria-label={`ลบ ${titleOf(e)}`} className="p-3 mr-1 text-slate-400 hover:text-rose-600 cursor-pointer">
                          <Trash2 size={16} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          )}
        </section>
      </div>

      {dragging && (
        <div className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center bg-teal-700/80 p-6">
          <p className="flex items-center gap-3 rounded-3xl border-4 border-dashed border-white px-10 py-8 text-2xl font-black text-white">
            <ImagePlus size={32} /> วางสลิปที่นี่
          </p>
        </div>
      )}
    </div>
  );
}
