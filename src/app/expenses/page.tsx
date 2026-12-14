"use client";
import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Swal from "sweetalert2";
import {
  ChevronLeft, ReceiptText, Plus, Pencil, Trash2, Camera, X, Loader2, Search,
  Wallet, SmartphoneNfc, CalendarDays, ImageIcon, FileSpreadsheet,
  ShoppingBasket, Package, Flame, Zap, House, Wrench, Fuel, Ellipsis,
  type LucideIcon,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { uploadMedia } from "@/lib/mediaUpload";
import { mediaUrl } from "@/lib/media";
import { useBusinessDayStart, splitBizTime } from "@/hooks/useBusinessDayStart";

// ---------- หมวดรายจ่าย (key ต้องตรงกับ constraint ใน migration 20261212_expenses) ----------
type CategoryKey = "ingredients" | "packaging" | "gas" | "utilities" | "rent" | "repair" | "transport" | "other";

const CATEGORIES: { key: CategoryKey; label: string; icon: LucideIcon; bar: string; chip: string }[] = [
  { key: "ingredients", label: "วัตถุดิบ/ของสด", icon: ShoppingBasket, bar: "bg-rose-500", chip: "bg-rose-50 text-rose-600 border-rose-200" },
  { key: "packaging", label: "บรรจุภัณฑ์", icon: Package, bar: "bg-orange-500", chip: "bg-orange-50 text-orange-600 border-orange-200" },
  { key: "gas", label: "แก๊ส", icon: Flame, bar: "bg-amber-500", chip: "bg-amber-50 text-amber-600 border-amber-200" },
  { key: "utilities", label: "น้ำ/ไฟ/เน็ต", icon: Zap, bar: "bg-sky-500", chip: "bg-sky-50 text-sky-600 border-sky-200" },
  { key: "rent", label: "ค่าเช่า", icon: House, bar: "bg-violet-500", chip: "bg-violet-50 text-violet-600 border-violet-200" },
  { key: "repair", label: "ซ่อมบำรุง", icon: Wrench, bar: "bg-slate-500", chip: "bg-slate-100 text-slate-600 border-slate-300" },
  { key: "transport", label: "น้ำมันรถ/เดินทาง", icon: Fuel, bar: "bg-blue-500", chip: "bg-blue-50 text-blue-600 border-blue-200" },
  { key: "other", label: "อื่นๆ", icon: Ellipsis, bar: "bg-teal-500", chip: "bg-teal-50 text-teal-600 border-teal-200" },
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
  expense_date: string;
  category: CategoryKey;
  amount: string;
  payment_method: PayMethod;
  vendor: string;
  note: string;
  receipt_key: string | null;
}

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

const fmtDateHeading = (ymd: string) =>
  new Date(`${ymd}T00:00:00`).toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const baht = (n: number) => `฿${n.toLocaleString("th-TH", { maximumFractionDigits: 2 })}`;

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
  const [filterCat, setFilterCat] = useState<CategoryKey | "all">("all");
  const [search, setSearch] = useState("");

  const [form, setForm] = useState<FormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);

  // ---------- โหลดข้อมูลทั้งเดือน ----------
  const load = useCallback(async () => {
    const { from, to } = monthRange(month);
    const { data, error } = await supabase
      .from("expenses")
      .select("id, expense_date, category, amount, payment_method, vendor, note, receipt_key, created_at")
      .gte("expense_date", from)
      .lte("expense_date", to)
      .order("expense_date", { ascending: false })
      .order("created_at", { ascending: false });
    if (error) toast.error("โหลดรายจ่ายไม่สำเร็จ");
    else setExpenses((data ?? []).map((e) => ({ ...e, amount: Number(e.amount) })) as Expense[]);
    setLoading(false);
  }, [month]);

  useEffect(() => {
    load();
  }, [load]);

  // ---------- สรุปยอด ----------
  const summary = useMemo(() => {
    let total = 0, cash = 0, transfer = 0, todayTotal = 0;
    const byCat = {} as Record<CategoryKey, number>;
    for (const e of expenses) {
      total += e.amount;
      if (e.payment_method === "โอน") transfer += e.amount; else cash += e.amount;
      if (e.expense_date === today) todayTotal += e.amount;
      byCat[e.category] = (byCat[e.category] || 0) + e.amount;
    }
    const cats = CATEGORIES.filter((c) => byCat[c.key]).map((c) => ({ ...c, amount: byCat[c.key] }))
      .sort((a, b) => b.amount - a.amount);
    return { total, cash, transfer, todayTotal, cats };
  }, [expenses, today]);

  // ---------- กรอง + จัดกลุ่มตามวัน ----------
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter((e) =>
      (filterCat === "all" || e.category === filterCat) &&
      (!q || `${e.vendor ?? ""} ${e.note ?? ""}`.toLowerCase().includes(q)),
    );
  }, [expenses, filterCat, search]);

  const grouped = useMemo(() => {
    const map = new Map<string, Expense[]>();
    for (const e of filtered) map.set(e.expense_date, [...(map.get(e.expense_date) ?? []), e]);
    return [...map.entries()];
  }, [filtered]);

  // ---------- ส่งออก Excel (CSV UTF-8 + BOM → Excel เปิดแล้วภาษาไทยไม่เพี้ยน) ----------
  const handleExport = () => {
    if (filtered.length === 0) return toast.error("ไม่มีรายการให้ส่งออก");
    const cell = (v: string | number) => {
      // ข้อความที่ขึ้นต้นด้วย = + - @ จะถูก Excel อ่านเป็นสูตร → ใส่ ' นำหน้าให้เป็นข้อความธรรมดา
      const s = typeof v === "string" && /^[=+\-@]/.test(v) ? `'${v}` : String(v);
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = [...filtered]
      .sort((a, b) => a.expense_date.localeCompare(b.expense_date) || a.created_at.localeCompare(b.created_at))
      .map((e) => [e.expense_date, (CAT[e.category] ?? CAT.other).label, e.vendor ?? "", e.note ?? "", e.payment_method, e.amount, e.receipt_key ? "มี" : ""]);
    const total = filtered.reduce((s, e) => s + e.amount, 0);
    const csv = [
      ["วันที่", "หมวด", "ร้านค้า", "รายละเอียด", "วิธีจ่าย", "จำนวนเงิน (บาท)", "ใบเสร็จ"],
      ...rows,
      ["", "", "", "", "รวม", Math.round(total * 100) / 100, ""],
    ].map((r) => r.map(cell).join(",")).join("\r\n");

    const suffix = filterCat === "all" ? "" : `-${CAT[filterCat].label.replace(/\//g, "-")}`;
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `รายจ่าย-${month}${suffix}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000); // Safari บน iPhone ต้องรอให้เริ่มดาวน์โหลดก่อน
    toast.success(`ส่งออก ${filtered.length} รายการแล้ว`);
  };

  // ---------- ฟอร์ม ----------
  const openNew = () => {
    setForm({ id: null, expense_date: today, category: "ingredients", amount: "", payment_method: "เงินสด", vendor: "", note: "", receipt_key: null });
    setTimeout(() => amountRef.current?.focus(), 50);
  };
  const openEdit = (e: Expense) =>
    setForm({
      id: e.id, expense_date: e.expense_date, category: e.category, amount: String(e.amount),
      payment_method: e.payment_method, vendor: e.vendor ?? "", note: e.note ?? "", receipt_key: e.receipt_key,
    });

  const handleReceipt = async (file: File | undefined) => {
    if (!file || !form) return;
    setUploading(true);
    try {
      const key = await uploadMedia(file, "expense-receipt");
      setForm((f) => (f ? { ...f, receipt_key: key } : f));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "อัปโหลดรูปไม่สำเร็จ");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleSave = async () => {
    if (!form) return;
    const amount = Number(form.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error("กรุณาใส่จำนวนเงินมากกว่า 0");
      amountRef.current?.focus();
      return;
    }
    if (!form.expense_date) return toast.error("กรุณาเลือกวันที่");

    setSaving(true);
    const row = {
      expense_date: form.expense_date,
      category: form.category,
      amount: Math.round(amount * 100) / 100,
      payment_method: form.payment_method,
      vendor: form.vendor.trim() || null,
      note: form.note.trim() || null,
      receipt_key: form.receipt_key,
    };
    const { error } = form.id
      ? await supabase.from("expenses").update(row).eq("id", form.id)
      : await supabase.from("expenses").insert(row);
    setSaving(false);

    if (error) return toast.error("บันทึกไม่สำเร็จ: " + error.message);
    toast.success(form.id ? "แก้ไขรายจ่ายแล้ว" : `บันทึกรายจ่าย ${baht(row.amount)} แล้ว`);
    setForm(null);
    if (row.expense_date.slice(0, 7) !== month) setMonth(row.expense_date.slice(0, 7));
    else load();
  };

  const handleDelete = async (e: Expense) => {
    const res = await Swal.fire({
      title: "ลบรายจ่ายนี้?",
      html: `<b>${CAT[e.category].label}</b> ${baht(e.amount)}<br/><span style="color:#64748b">${e.vendor ?? e.note ?? ""}</span>`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "ลบ",
      cancelButtonText: "ยกเลิก",
      confirmButtonColor: "#e11d48",
    });
    if (!res.isConfirmed) return;
    setExpenses((prev) => prev.filter((x) => x.id !== e.id));
    const { error } = await supabase.from("expenses").delete().eq("id", e.id);
    if (error) { toast.error("ลบไม่สำเร็จ"); load(); }
    else toast.success("ลบรายจ่ายแล้ว");
  };

  const monthLabel = new Date(`${month}-01T00:00:00`).toLocaleDateString("th-TH", { month: "long", year: "numeric" });

  return (
    <div className="min-h-screen bg-slate-50 font-sans pb-28">
      {/* Header */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-sm">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button type="button" onClick={goBack} aria-label="ย้อนกลับ" className="p-2 hover:bg-slate-100 rounded-full text-slate-500 bg-white shadow-sm border border-slate-200 active:scale-95 cursor-pointer">
              <ChevronLeft size={20} />
            </button>
            <h1 className="text-xl font-black text-slate-800 tracking-tight flex items-center gap-2 truncate">
              <ReceiptText className="text-rose-500 shrink-0" size={24} /> บันทึกรายจ่าย
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1 bg-slate-100 px-3 py-2 rounded-2xl border border-slate-200">
              <CalendarDays size={16} className="text-slate-500" />
              <input
                type="month"
                value={month}
                onChange={(e) => { if (e.target.value) { setLoading(true); setMonth(e.target.value); } }}
                className="bg-transparent text-sm font-black text-slate-700 outline-none cursor-pointer"
              />
            </label>
            <button
              onClick={openNew}
              className="hidden sm:flex items-center gap-2 px-5 py-2.5 bg-rose-500 hover:bg-rose-600 text-white rounded-2xl font-black text-sm shadow-lg shadow-rose-500/30 active:scale-95 transition-all"
            >
              <Plus size={18} /> เพิ่มรายจ่าย
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* สรุปยอด */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="col-span-2 md:col-span-1 bg-slate-800 text-white rounded-3xl p-5 shadow-lg relative overflow-hidden">
            <ReceiptText className="absolute -right-3 -bottom-3 text-slate-700 opacity-60" size={84} />
            <p className="relative text-xs font-black text-slate-400 mb-1 tracking-wider">รายจ่ายรวม {monthLabel}</p>
            <h3 className="relative text-3xl font-black tracking-tighter">{baht(summary.total)}</h3>
            <p className="relative text-xs font-bold text-slate-400 mt-1">{expenses.length} รายการ</p>
          </div>
          <div className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200">
            <p className="text-xs font-black text-slate-500 mb-1">วันนี้</p>
            <h3 className="text-2xl md:text-3xl font-black text-rose-600 tracking-tighter">{baht(summary.todayTotal)}</h3>
          </div>
          <div className="bg-white rounded-3xl p-4 shadow-sm border border-slate-200 flex flex-col justify-center gap-2 md:col-span-2">
            <div className="flex justify-between items-center bg-amber-50 px-3 py-2 rounded-xl">
              <span className="text-xs font-black text-amber-600 flex items-center gap-1"><Wallet size={14} /> จ่ายเงินสด</span>
              <span className="font-black text-amber-700">{baht(summary.cash)}</span>
            </div>
            <div className="flex justify-between items-center bg-emerald-50 px-3 py-2 rounded-xl">
              <span className="text-xs font-black text-emerald-600 flex items-center gap-1"><SmartphoneNfc size={14} /> จ่ายโอน</span>
              <span className="font-black text-emerald-700">{baht(summary.transfer)}</span>
            </div>
          </div>
        </div>

        {/* สัดส่วนตามหมวด */}
        {summary.total > 0 && (
          <div className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200">
            <p className="text-sm font-black text-slate-700 mb-3">แยกตามหมวด</p>
            <div className="flex h-3 rounded-full overflow-hidden bg-slate-100 gap-0.5">
              {summary.cats.map((c) => (
                <div key={c.key} className={c.bar} style={{ width: `${(c.amount / summary.total) * 100}%` }} title={c.label} />
              ))}
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-2 mt-4">
              {summary.cats.map((c) => (
                <div key={c.key} className="flex items-center gap-2 text-sm min-w-0">
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${c.bar}`} />
                  <span className="font-bold text-slate-500 truncate">{c.label}</span>
                  <span className="ml-auto font-black text-slate-700 tabular-nums">{baht(c.amount)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ตัวกรอง */}
        <div className="flex flex-col md:flex-row gap-3">
          <div className="flex-1 flex items-center gap-2 bg-white border border-slate-200 rounded-2xl px-4 shadow-sm">
            <Search size={16} className="text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาร้านค้า / รายละเอียด"
              className="w-full py-3 bg-transparent outline-none text-sm font-bold text-slate-700"
            />
            <button
              onClick={handleExport}
              disabled={loading || filtered.length === 0}
              className="shrink-0 -mr-2 flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-black hover:bg-emerald-100 active:scale-95 transition-all disabled:opacity-40 disabled:pointer-events-none"
              title="ส่งออกรายการที่แสดงอยู่เป็นไฟล์ Excel (CSV)"
            >
              <FileSpreadsheet size={16} /> ส่งออก Excel
            </button>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1 -mx-4 px-4 md:mx-0 md:px-0">
            <button
              onClick={() => setFilterCat("all")}
              className={`shrink-0 px-4 py-2 rounded-2xl text-sm font-black border transition-all ${filterCat === "all" ? "bg-slate-800 text-white border-slate-800" : "bg-white text-slate-500 border-slate-200"}`}
            >
              ทั้งหมด
            </button>
            {CATEGORIES.map((c) => (
              <button
                key={c.key}
                onClick={() => setFilterCat(c.key)}
                className={`shrink-0 px-4 py-2 rounded-2xl text-sm font-black border transition-all ${filterCat === c.key ? c.chip : "bg-white text-slate-500 border-slate-200"}`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        {/* รายการ */}
        {loading ? (
          <div className="flex justify-center py-20"><Loader2 className="animate-spin text-rose-500" size={36} /></div>
        ) : grouped.length === 0 ? (
          <div className="text-center py-16 bg-white rounded-3xl border border-slate-200 shadow-sm">
            <ReceiptText size={48} className="mx-auto text-slate-300 mb-3" />
            <p className="text-slate-500 font-bold">
              {expenses.length === 0 ? `ยังไม่มีรายจ่ายใน${monthLabel}` : "ไม่พบรายการที่ตรงกับตัวกรอง"}
            </p>
            {expenses.length === 0 && (
              <button onClick={openNew} className="mt-4 px-5 py-2.5 bg-rose-500 text-white rounded-2xl font-black text-sm active:scale-95">
                + บันทึกรายจ่ายแรก
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-5">
            {grouped.map(([date, items]) => (
              <div key={date} className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="flex justify-between items-center px-5 py-3 bg-slate-50 border-b border-slate-100">
                  <span className="text-sm font-black text-slate-600">
                    {date === today && <span className="text-rose-500 mr-1">วันนี้ ·</span>}
                    {fmtDateHeading(date)}
                  </span>
                  <span className="text-sm font-black text-slate-800">{baht(items.reduce((s, e) => s + e.amount, 0))}</span>
                </div>
                <div className="divide-y divide-slate-100">
                  {items.map((e) => {
                    const c = CAT[e.category] ?? CAT.other;
                    const Icon = c.icon;
                    return (
                      <div key={e.id} className="flex items-center gap-3 px-5 py-3.5 hover:bg-slate-50 transition-colors group">
                        <div className={`w-11 h-11 rounded-2xl flex items-center justify-center border shrink-0 ${c.chip}`}>
                          <Icon size={20} />
                        </div>
                        <button onClick={() => openEdit(e)} className="flex-1 min-w-0 text-left">
                          <p className="font-black text-slate-800 truncate">{e.vendor || c.label}</p>
                          <p className="text-xs font-bold text-slate-400 truncate flex items-center gap-1.5">
                            {e.vendor && <span>{c.label}</span>}
                            {e.note && <span>· {e.note}</span>}
                            {e.receipt_key && <ImageIcon size={12} className="text-teal-500 shrink-0" />}
                          </p>
                        </button>
                        <div className="text-right shrink-0">
                          <p className="font-black text-slate-800 tabular-nums">{baht(e.amount)}</p>
                          <span className={`text-[0.7rem] font-black px-2 py-0.5 rounded-md ${e.payment_method === "โอน" ? "bg-emerald-50 text-emerald-600" : "bg-amber-50 text-amber-600"}`}>
                            {e.payment_method}
                          </span>
                        </div>
                        <div className="flex gap-1 shrink-0 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
                          <button onClick={() => openEdit(e)} className="p-2 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="แก้ไข">
                            <Pencil size={16} />
                          </button>
                          <button onClick={() => handleDelete(e)} className="p-2 rounded-xl text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="ลบ">
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ปุ่มลอย (มือถือ) */}
      <button
        onClick={openNew}
        className="sm:hidden fixed bottom-6 right-5 z-40 w-16 h-16 rounded-full bg-rose-500 text-white shadow-xl shadow-rose-500/40 flex items-center justify-center active:scale-95"
        aria-label="เพิ่มรายจ่าย"
      >
        <Plus size={30} />
      </button>

      {/* ฟอร์มเพิ่ม/แก้ไข */}
      {form && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-end sm:items-center justify-center" onClick={() => !saving && setForm(null)}>
          <div
            className="bg-white w-full sm:max-w-lg rounded-t-4xl sm:rounded-4xl shadow-2xl max-h-[92vh] overflow-y-auto animate-in slide-in-from-bottom-10 duration-300"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 pt-6 pb-2">
              <h2 className="text-lg font-black text-slate-800">{form.id ? "แก้ไขรายจ่าย" : "เพิ่มรายจ่าย"}</h2>
              <button onClick={() => setForm(null)} className="p-2 rounded-full hover:bg-slate-100 text-slate-400"><X size={20} /></button>
            </div>

            <div className="px-6 pb-6 space-y-5">
              {/* จำนวนเงิน */}
              <div className="relative">
                <span className="absolute left-5 top-1/2 -translate-y-1/2 text-2xl font-black text-slate-300">฿</span>
                <input
                  ref={amountRef}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  onKeyDown={(e) => e.key === "Enter" && handleSave()}
                  placeholder="0"
                  className="w-full pl-12 pr-5 py-4 bg-slate-50 border-2 border-slate-100 rounded-3xl text-3xl font-black text-slate-800 outline-none focus:bg-white focus:border-rose-400 focus:ring-4 focus:ring-rose-500/10 transition-all [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
              </div>

              {/* หมวด */}
              <div>
                <p className="text-xs font-black text-slate-500 mb-2">หมวดรายจ่าย</p>
                <div className="grid grid-cols-4 gap-2">
                  {CATEGORIES.map((c) => {
                    const Icon = c.icon;
                    const active = form.category === c.key;
                    return (
                      <button
                        key={c.key}
                        type="button"
                        onClick={() => setForm({ ...form, category: c.key })}
                        className={`flex flex-col items-center gap-1 p-2.5 rounded-2xl border-2 text-[0.7rem] font-black leading-tight transition-all ${active ? c.chip + " border-current" : "border-slate-100 text-slate-400 hover:border-slate-200"}`}
                      >
                        <Icon size={20} />
                        <span className="text-center">{c.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* วันที่ + วิธีจ่าย */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xs font-black text-slate-500 mb-2">วันที่</p>
                  <input
                    type="date"
                    value={form.expense_date}
                    onChange={(e) => setForm({ ...form, expense_date: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-3 py-3 text-sm font-bold text-slate-700 outline-none focus:border-rose-400"
                  />
                </div>
                <div>
                  <p className="text-xs font-black text-slate-500 mb-2">จ่ายด้วย</p>
                  <div className="flex bg-slate-100 p-1 rounded-2xl">
                    {(["เงินสด", "โอน"] as PayMethod[]).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setForm({ ...form, payment_method: m })}
                        className={`flex-1 py-2.5 rounded-xl text-sm font-black transition-all ${form.payment_method === m ? (m === "โอน" ? "bg-white text-emerald-600 shadow-sm" : "bg-white text-amber-600 shadow-sm") : "text-slate-400"}`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* ร้านค้า + รายละเอียด */}
              <input
                value={form.vendor}
                onChange={(e) => setForm({ ...form, vendor: e.target.value })}
                placeholder="ซื้อจากที่ไหน (เช่น แม็คโคร, ตลาดสด)"
                className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-sm font-bold text-slate-700 outline-none focus:border-rose-400"
              />
              <textarea
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
                placeholder="รายละเอียด (เช่น หมูสับ 5 กก., ไข่ 2 แผง)"
                rows={2}
                className="w-full bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 text-sm font-bold text-slate-700 outline-none focus:border-rose-400 resize-none"
              />

              {/* ใบเสร็จ */}
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => handleReceipt(e.target.files?.[0])} />
              {form.receipt_key ? (
                <div className="relative rounded-2xl overflow-hidden border border-slate-200">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={mediaUrl(form.receipt_key)} alt="ใบเสร็จ" className="w-full max-h-56 object-contain bg-slate-50" />
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, receipt_key: null })}
                    className="absolute top-2 right-2 p-1.5 bg-white/90 rounded-full text-rose-500 shadow"
                    aria-label="ลบรูปใบเสร็จ"
                  >
                    <X size={16} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                  className="w-full flex items-center justify-center gap-2 py-3.5 border-2 border-dashed border-slate-200 rounded-2xl text-sm font-black text-slate-400 hover:border-teal-300 hover:text-teal-600 transition-colors"
                >
                  {uploading ? <Loader2 size={18} className="animate-spin" /> : <Camera size={18} />}
                  {uploading ? "กำลังอัปโหลด..." : "แนบรูปใบเสร็จ (ไม่บังคับ)"}
                </button>
              )}

              <button
                onClick={handleSave}
                disabled={saving || uploading}
                className="w-full flex items-center justify-center gap-2 py-4 bg-rose-500 hover:bg-rose-600 disabled:bg-slate-300 text-white rounded-2xl font-black shadow-lg shadow-rose-500/30 active:scale-[0.98] transition-all"
              >
                {saving && <Loader2 size={18} className="animate-spin" />}
                {form.id ? "บันทึกการแก้ไข" : "บันทึกรายจ่าย"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
