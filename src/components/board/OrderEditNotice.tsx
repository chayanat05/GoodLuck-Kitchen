import { Check, Pencil } from "lucide-react";
import type { LineChange, OrderEdit } from "@/lib/orderEdits";

function ChangeRow({ change }: { change: LineChange }) {
  const { from, to } = change;
  const label = from && to ? "เปลี่ยน" : to ? "เพิ่ม" : "เอาออก";
  const labelColor = from && to ? "bg-amber-500" : to ? "bg-emerald-600" : "bg-rose-600";
  return (
    <li className="flex items-start gap-2">
      <span className={`shrink-0 mt-0.5 px-1.5 py-0.5 rounded-md text-xs font-black text-white ${labelColor}`}>{label}</span>
      <span className="min-w-0 wrap-break-word text-base font-bold leading-snug">
        {from && <span className="block text-rose-700 line-through">{from}</span>}
        {to && <span className="block text-emerald-800">{to}</span>}
      </span>
    </li>
  );
}

/** กล่องบนการ์ด: บอกว่าออเดอร์นี้ถูกแก้อะไรบ้าง ค้างไว้จนกว่าจะกดรับทราบ */
export default function OrderEditNotice({ edit, onAcknowledge }: { edit: OrderEdit; onAcknowledge: () => void }) {
  return (
    <div className="shrink-0 mb-2 p-2.5 rounded-2xl bg-amber-50 text-slate-900 border-2 border-amber-400 shadow-md">
      <div className="flex items-center gap-1.5 mb-2 text-base font-black text-amber-800">
        <Pencil size={16} strokeWidth={3} /> ออเดอร์นี้มีการแก้ไข
      </div>
      {edit.menuChanges.length > 0 && (
        <ul className="space-y-1.5">
          {edit.menuChanges.map((c, i) => <ChangeRow key={i} change={c} />)}
        </ul>
      )}
      {edit.detailChanges.length > 0 && (
        <>
          <div className="mt-2 mb-1 text-sm font-black text-slate-600">หมายเหตุ</div>
          <ul className="space-y-1.5">
            {edit.detailChanges.map((c, i) => <ChangeRow key={i} change={c} />)}
          </ul>
        </>
      )}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onAcknowledge(); }}
        className="mt-3 w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-900 text-sm font-black flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all"
      >
        <Check size={16} strokeWidth={3} /> รับทราบแล้ว
      </button>
    </div>
  );
}
