"use client";
import { useCallback, useEffect, useState } from "react";
import { Copy, Loader2, Pencil, Plus, Ticket, Trash2, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import Switch from "./Switch";

type DiscountType = "fixed" | "percent" | "free_delivery";

export interface AppPromotion {
  id: string;
  code: string;
  title: string;
  description: string | null;
  discount_type: DiscountType;
  discount_value: number;
  max_discount: number | null;
  min_order: number;
  store_id: string | null;
  starts_at: string | null;
  ends_at: string | null;
  usage_limit: number | null;
  per_customer_limit: number | null;
  is_active: boolean;
  is_public: boolean;
  created_at: string;
}

type Stat = { used: number; total_discount: number };

const headline = (p: Pick<AppPromotion, "discount_type" | "discount_value" | "max_discount">) =>
  p.discount_type === "fixed"
    ? `ลด ${p.discount_value}฿`
    : p.discount_type === "percent"
      ? `ลด ${p.discount_value}%${p.max_discount ? ` (สูงสุด ${p.max_discount}฿)` : ""}`
      : p.discount_value > 0 ? `ลดค่าส่ง ${p.discount_value}฿` : "ส่งฟรี";

function status(p: AppPromotion) {
  const now = Date.now();
  if (!p.is_active) return { label: "ปิดอยู่", cls: "bg-slate-100 text-slate-500" };
  if (p.ends_at && new Date(p.ends_at).getTime() <= now) return { label: "หมดอายุ", cls: "bg-red-50 text-red-500" };
  if (p.starts_at && new Date(p.starts_at).getTime() > now) return { label: "ยังไม่เริ่ม", cls: "bg-amber-50 text-amber-600" };
  return { label: "● ใช้งานอยู่", cls: "bg-emerald-50 text-emerald-600" };
}

const fmt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";

export default function PromotionsPanel({ stores, notify }: { stores: { id: string; name: string }[]; notify: (msg: string, ok?: boolean) => void }) {
  const [promos, setPromos] = useState<AppPromotion[] | null>(null);
  const [stats, setStats] = useState<Record<string, Stat>>({});
  const [modal, setModal] = useState<{ promo: AppPromotion | null } | null>(null);

  const load = useCallback(async () => {
    const [p, s] = await Promise.all([
      supabase.from("promotions").select("*").order("created_at", { ascending: false }),
      supabase.rpc("promotion_stats"),
    ]);
    if (p.error) notify(p.error.message, false);
    setPromos((p.data as AppPromotion[]) ?? []);
    setStats(Object.fromEntries(((s.data as ({ promotion_id: string } & Stat)[]) ?? []).map((r) => [r.promotion_id, r])));
  }, [notify]);

  useEffect(() => {
    (async () => { await load(); })();
  }, [load]);

  const toggle = async (p: AppPromotion, v: boolean) => {
    setPromos((prev) => prev?.map((x) => (x.id === p.id ? { ...x, is_active: v } : x)) ?? prev);
    const { error } = await supabase.from("promotions").update({ is_active: v }).eq("id", p.id);
    if (error) {
      setPromos((prev) => prev?.map((x) => (x.id === p.id ? { ...x, is_active: !v } : x)) ?? prev);
      notify(error.message, false);
    }
  };

  const remove = async (p: AppPromotion) => {
    const used = stats[p.id]?.used ?? 0;
    if (!confirm(used ? `โค้ด ${p.code} ถูกใช้ไปแล้ว ${used} ครั้ง\nแนะนำให้ "ปิด" แทนการลบ เพื่อเก็บประวัติไว้\n\nยังต้องการลบไหม?` : `ลบโค้ด ${p.code}?`)) return;
    const { error } = await supabase.from("promotions").delete().eq("id", p.id);
    if (error) return notify(error.message, false);
    setPromos((prev) => prev?.filter((x) => x.id !== p.id) ?? prev);
    notify("ลบโค้ดแล้ว");
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-black text-slate-800"><Ticket size={20} className="text-emerald-600" /> โค้ดส่วนลด</h2>
          <p className="text-xs font-bold text-slate-400">ส่วนลดหักจากยอดเก็บเงิน · ค่ารอบไรเดอร์คิดจากค่าส่งเต็มเหมือนเดิม</p>
        </div>
        <button onClick={() => setModal({ promo: null })} className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-black text-white shadow-lg shadow-emerald-100 hover:bg-emerald-700">
          <Plus size={18} /> สร้างโค้ด
        </button>
      </div>

      {promos === null ? (
        <div className="flex justify-center py-16"><Loader2 className="animate-spin text-blue-500" /></div>
      ) : promos.length === 0 ? (
        <div className="rounded-3xl border border-slate-100 bg-white p-12 text-center shadow-sm">
          <Ticket size={44} className="mx-auto mb-3 text-slate-300" />
          <p className="font-black text-slate-700">ยังไม่มีโค้ดส่วนลด</p>
          <p className="text-sm text-slate-500">เช่น ลด 20฿ เมื่อสั่งครบ 100฿ หรือส่งฟรีสำหรับลูกค้าใหม่</p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {promos.map((p) => {
            const st = status(p);
            const used = stats[p.id]?.used ?? 0;
            return (
              <div key={p.id} className="rounded-3xl border border-slate-100 bg-white p-4 shadow-sm">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => { navigator.clipboard?.writeText(p.code); notify(`คัดลอก ${p.code} แล้ว`); }}
                        className="flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 font-mono text-sm font-black tracking-wider text-white"
                      >
                        {p.code} <Copy size={12} />
                      </button>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-black ${st.cls}`}>{st.label}</span>
                      {!p.is_public && <span className="rounded-full bg-violet-50 px-2 py-0.5 text-xs font-black text-violet-600">โค้ดลับ</span>}
                    </div>
                    <p className="mt-1.5 truncate font-black text-slate-800">{p.title}</p>
                    <p className="text-sm font-bold text-emerald-600">{headline(p)}</p>
                  </div>
                  <Switch checked={p.is_active} onChange={(v) => toggle(p, v)} label={`เปิดใช้ ${p.code}`} />
                </div>
                <div className="mt-2 space-y-0.5 text-xs font-bold text-slate-500">
                  <p>
                    {p.min_order > 0 ? `ขั้นต่ำ ${p.min_order}฿` : "ไม่มีขั้นต่ำ"} · {p.store_id ? `เฉพาะ ${stores.find((s) => s.id === p.store_id)?.name ?? "ร้านที่ถูกลบ"}` : "ทุกร้าน"}
                    {p.per_customer_limit ? ` · คนละ ${p.per_customer_limit} ครั้ง` : ""}
                  </p>
                  {(p.starts_at || p.ends_at) && <p>{p.starts_at ? `เริ่ม ${fmt(p.starts_at)}` : ""}{p.starts_at && p.ends_at ? " – " : ""}{p.ends_at ? `ถึง ${fmt(p.ends_at)}` : ""}</p>}
                </div>
                <div className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-3">
                  <p className="flex-1 text-sm font-black text-slate-700">
                    ใช้แล้ว {used}{p.usage_limit ? ` / ${p.usage_limit}` : ""} ครั้ง
                    <span className="ml-2 text-xs font-bold text-slate-400">ลดไป {(stats[p.id]?.total_discount ?? 0).toLocaleString("th-TH")}฿</span>
                  </p>
                  <button onClick={() => setModal({ promo: p })} aria-label="แก้ไข" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-blue-600"><Pencil size={16} /></button>
                  <button onClick={() => remove(p)} aria-label="ลบ" className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-500"><Trash2 size={16} /></button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modal && (
        <PromotionModal
          promo={modal.promo}
          stores={stores}
          onClose={() => setModal(null)}
          onSaved={async () => {
            setModal(null);
            await load();
            notify("บันทึกโค้ดแล้ว");
          }}
        />
      )}
    </div>
  );
}

// datetime-local ใช้เวลาท้องถิ่น (ไม่มี timezone)
const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);
const intOrNull = (v: string) => (v.trim() === "" ? null : Math.trunc(Number(v)));

function PromotionModal({
  promo,
  stores,
  onClose,
  onSaved,
}: {
  promo: AppPromotion | null;
  stores: { id: string; name: string }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [f, setF] = useState({
    code: promo?.code ?? "",
    title: promo?.title ?? "",
    description: promo?.description ?? "",
    discount_type: (promo?.discount_type ?? "fixed") as DiscountType,
    discount_value: promo ? String(promo.discount_value) : "",
    max_discount: promo?.max_discount ? String(promo.max_discount) : "",
    min_order: promo ? String(promo.min_order) : "0",
    store_id: promo?.store_id ?? "",
    starts_at: toLocalInput(promo?.starts_at ?? null),
    ends_at: toLocalInput(promo?.ends_at ?? null),
    usage_limit: promo?.usage_limit ? String(promo.usage_limit) : "",
    per_customer_limit: promo ? (promo.per_customer_limit ? String(promo.per_customer_limit) : "") : "1",
    is_public: promo?.is_public ?? true,
    is_active: promo?.is_active ?? true,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setF({ ...f, [k]: e.target.value });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = f.code.trim().toUpperCase();
    const value = f.discount_type === "free_delivery" && f.discount_value.trim() === "" ? 0 : Number(f.discount_value);
    if (!/^[A-Z0-9]{3,20}$/.test(code)) return setError("โค้ดต้องเป็นภาษาอังกฤษ/ตัวเลข 3–20 ตัว ไม่มีเว้นวรรค");
    if (!f.title.trim()) return setError("กรุณาตั้งชื่อโปร (ลูกค้าเห็น)");
    if (!Number.isInteger(value) || value < 0) return setError("มูลค่าส่วนลดต้องเป็นจำนวนเต็ม");
    if (f.discount_type === "fixed" && value <= 0) return setError("ส่วนลดเป็นบาทต้องมากกว่า 0");
    if (f.discount_type === "percent" && (value < 1 || value > 100)) return setError("เปอร์เซ็นต์ต้องอยู่ระหว่าง 1–100");
    if (f.starts_at && f.ends_at && new Date(f.ends_at) <= new Date(f.starts_at)) return setError("วันหมดอายุต้องหลังวันเริ่ม");

    const payload = {
      code,
      title: f.title.trim(),
      description: f.description.trim() || null,
      discount_type: f.discount_type,
      discount_value: value,
      max_discount: f.discount_type === "percent" ? intOrNull(f.max_discount) : null,
      min_order: Math.max(0, Math.trunc(Number(f.min_order) || 0)),
      store_id: f.store_id || null,
      starts_at: fromLocalInput(f.starts_at),
      ends_at: fromLocalInput(f.ends_at),
      usage_limit: intOrNull(f.usage_limit),
      per_customer_limit: intOrNull(f.per_customer_limit),
      is_public: f.is_public,
      is_active: f.is_active,
    };
    setSaving(true);
    setError("");
    const { error } = promo
      ? await supabase.from("promotions").update(payload).eq("id", promo.id)
      : await supabase.from("promotions").insert(payload);
    setSaving(false);
    if (error) return setError(error.code === "23505" ? `มีโค้ด ${code} อยู่แล้ว ตั้งชื่อโค้ดใหม่` : error.message);
    onSaved();
  };

  const input = "w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-bold text-slate-700 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10";
  const lbl = "mb-1 block text-xs font-bold text-slate-500";
  const TYPES: [DiscountType, string][] = [["fixed", "ลดเป็นบาท"], ["percent", "ลดเป็น %"], ["free_delivery", "ลดค่าส่ง"]];

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-900/50 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h2 className="text-lg font-black text-slate-800">{promo ? "แก้ไขโค้ดส่วนลด" : "สร้างโค้ดส่วนลด"}</h2>
          <button type="button" onClick={onClose} className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100"><X size={20} /></button>
        </div>

        <div className="space-y-4 overflow-y-auto px-6 py-5">
          <div className="grid grid-cols-[140px_1fr] gap-3">
            <label className="block">
              <span className={lbl}>โค้ด *</span>
              <input className={`${input} font-mono uppercase tracking-wider`} value={f.code} maxLength={20} placeholder="GOOD20"
                onChange={(e) => setF({ ...f, code: e.target.value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase() })} />
            </label>
            <label className="block">
              <span className={lbl}>ชื่อโปร * (ลูกค้าเห็น)</span>
              <input className={input} value={f.title} onChange={set("title")} maxLength={80} placeholder="ลด 20 บาท ทุกเมนู" />
            </label>
          </div>

          <div>
            <span className={lbl}>ประเภทส่วนลด</span>
            <div className="grid grid-cols-3 gap-2">
              {TYPES.map(([t, label]) => (
                <button key={t} type="button" onClick={() => setF({ ...f, discount_type: t })}
                  className={`rounded-xl border-2 py-2 text-sm font-black ${f.discount_type === t ? "border-emerald-500 bg-emerald-50 text-emerald-700" : "border-slate-200 text-slate-500"}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className={lbl}>
                {f.discount_type === "fixed" ? "ลดกี่บาท *" : f.discount_type === "percent" ? "ลดกี่ % *" : "ลดค่าส่งสูงสุด (บาท)"}
              </span>
              <input type="number" min={0} step={1} className={input} value={f.discount_value} onChange={set("discount_value")}
                placeholder={f.discount_type === "free_delivery" ? "ว่าง = ส่งฟรีทั้งหมด" : ""} />
            </label>
            {f.discount_type === "percent" ? (
              <label className="block">
                <span className={lbl}>ลดสูงสุด (บาท)</span>
                <input type="number" min={1} step={1} className={input} value={f.max_discount} onChange={set("max_discount")} placeholder="ว่าง = ไม่จำกัด" />
              </label>
            ) : <div />}
            <label className="block">
              <span className={lbl}>ยอดค่าอาหารขั้นต่ำ (บาท)</span>
              <input type="number" min={0} step={1} className={input} value={f.min_order} onChange={set("min_order")} />
            </label>
            <label className="block">
              <span className={lbl}>ใช้กับร้าน</span>
              <select className={input} value={f.store_id} onChange={set("store_id")}>
                <option value="">ทุกร้าน</option>
                {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <label className="block">
              <span className={lbl}>เริ่ม (ว่าง = ทันที)</span>
              <input type="datetime-local" className={input} value={f.starts_at} onChange={set("starts_at")} />
            </label>
            <label className="block">
              <span className={lbl}>หมดอายุ (ว่าง = ไม่หมด)</span>
              <input type="datetime-local" className={input} value={f.ends_at} onChange={set("ends_at")} />
            </label>
            <label className="block">
              <span className={lbl}>ใช้ได้ทั้งหมดกี่ครั้ง</span>
              <input type="number" min={1} step={1} className={input} value={f.usage_limit} onChange={set("usage_limit")} placeholder="ว่าง = ไม่จำกัด" />
            </label>
            <label className="block">
              <span className={lbl}>ต่อลูกค้า 1 คน กี่ครั้ง</span>
              <input type="number" min={1} step={1} className={input} value={f.per_customer_limit} onChange={set("per_customer_limit")} placeholder="ว่าง = ไม่จำกัด" />
            </label>
          </div>

          <label className="block">
            <span className={lbl}>รายละเอียดเพิ่มเติม</span>
            <textarea className={`${input} resize-none`} rows={2} maxLength={300} value={f.description} onChange={set("description")} />
          </label>

          <div className="space-y-2">
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="text-sm font-bold text-slate-600">
                โชว์ในหน้าโปรโมชันของแอป
                <span className="block text-xs text-slate-400">ปิด = โค้ดลับ ลูกค้าต้องรู้โค้ดเอง (เช่น แจกในกลุ่มไลน์)</span>
              </span>
              <Switch checked={f.is_public} onChange={(v) => setF({ ...f, is_public: v })} label="โชว์ในแอป" />
            </div>
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="text-sm font-bold text-slate-600">เปิดใช้งาน</span>
              <Switch checked={f.is_active} onChange={(v) => setF({ ...f, is_active: v })} label="เปิดใช้งาน" />
            </div>
          </div>
        </div>

        <div className="border-t border-slate-100 px-6 py-4">
          {error && <p className="mb-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-600">{error}</p>}
          <button disabled={saving} className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 font-black text-white shadow-lg shadow-blue-200 hover:bg-blue-700 disabled:bg-slate-300 disabled:shadow-none">
            {saving && <Loader2 size={18} className="animate-spin" />} บันทึก
          </button>
        </div>
      </form>
    </div>
  );
}
