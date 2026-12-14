"use client";

// แถบล่างของบอร์ด: ใบสร้างออเดอร์ที่พับเก็บไว้ (สูง 6rem = h-24 ให้ตรงกับที่ว่างที่หน้าบอร์ดเว้นไว้)
import { Plus, X } from "lucide-react";
import { missingFields, type OrderDraft } from "@/lib/orderDrafts";

function ageText(savedAt: number, now: number) {
  const minutes = Math.floor(Math.max(0, now - savedAt) / 60000);
  if (minutes < 1) return "เมื่อกี้";
  if (minutes < 60) return `${minutes} นาที`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} ชม.` : `${Math.floor(hours / 24)} วัน`;
}

interface Props {
  drafts: OrderDraft[];
  now: number;
  /** ฟอร์มเปิดอยู่ → แถบต้องลอยเหนือฉากหลังของฟอร์ม เพื่อกดสลับใบได้ */
  aboveForm: boolean;
  disabled: boolean;
  onResume: (draft: OrderDraft) => void;
  onDiscard: (draft: OrderDraft) => void;
  onNew: () => void;
}

export default function OrderDraftTray({ drafts, now, aboveForm, disabled, onResume, onDiscard, onNew }: Props) {
  return (
    <div
      className={`fixed inset-x-0 bottom-0 h-24 ${aboveForm ? "z-60" : "z-30"} flex items-stretch gap-2 md:gap-3 p-2 md:px-4 bg-white/95 backdrop-blur-xl border-t border-slate-200 shadow-2xl`}
    >
      <div className="hidden sm:flex shrink-0 flex-col justify-center pr-1">
        <span className="text-base font-black text-slate-800">พับไว้ {drafts.length} ใบ</span>
        <span className="text-xs font-bold text-slate-500">กดเพื่อกรอกต่อ</span>
      </div>

      <div className="flex-1 min-w-0 flex gap-2 overflow-x-auto thin-scrollbar">
        {drafts.map((draft) => {
          const { formData } = draft;
          const missing = missingFields(formData);
          const title = formData.job_type === "shopee" ? "Shopee" : formData.contact_source || "ยังไม่เลือกเพจ";
          const menu = formData.menu.split("\n").map((l) => l.trim()).filter(Boolean).join(", ");
          return (
            <div
              key={draft.id}
              className="shrink-0 w-60 md:w-72 flex rounded-2xl bg-amber-50 border border-amber-300 overflow-hidden hover:bg-amber-100 transition-colors"
            >
              <button
                type="button"
                disabled={disabled}
                onClick={() => onResume(draft)}
                className="flex-1 min-w-0 pl-3 py-1 text-left flex flex-col justify-center cursor-pointer disabled:opacity-50"
              >
                <span className="flex items-baseline gap-2">
                  <span className="truncate text-sm font-black text-slate-800">{title}</span>
                  <span className="shrink-0 text-xs font-bold text-slate-500">{ageText(draft.savedAt, now)}</span>
                </span>
                <span className="truncate text-xs font-bold text-slate-600">
                  {menu || formData.location_name || "ยังไม่มีเมนู"}
                </span>
                <span className={`truncate text-xs font-black ${missing.length > 0 ? "text-rose-700" : "text-emerald-700"}`}>
                  {missing.length > 0 ? `ขาด ${missing.join(", ")}` : "กรอกครบแล้ว"}
                </span>
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onDiscard(draft)}
                aria-label="ทิ้งใบนี้"
                title="ทิ้งใบนี้"
                className="shrink-0 w-10 flex items-center justify-center text-slate-400 hover:text-rose-600 cursor-pointer disabled:opacity-50"
              >
                <X size={16} strokeWidth={3} />
              </button>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        disabled={disabled}
        onClick={onNew}
        className="shrink-0 px-3 md:px-5 flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-black rounded-2xl shadow-md transition-all active:scale-95 cursor-pointer disabled:opacity-50"
      >
        <Plus size={16} strokeWidth={3} /> ลูกค้าใหม่
      </button>
    </div>
  );
}
