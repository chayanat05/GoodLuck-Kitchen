"use client";
import { useMemo, useState } from "react";
import { Loader2, Plus, Trash2, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import Switch from "./Switch";
import type { AppMenuGroupLink, AppMenuOptionGroup, AppStoreMenu } from "@/types/appStore";

type OptRow = { id?: string; name: string; price: string; is_available: boolean };

/**
 * เพิ่ม/แก้กลุ่มตัวเลือกเมนู เช่น "ระดับความเผ็ด" (ต้องเลือก 1) หรือ "เพิ่มท็อปปิ้ง" (ไม่บังคับ เลือกได้หลายอย่าง)
 * แล้วติ๊กว่าใช้กับเมนูไหนของร้านนี้บ้าง
 */
export default function OptionGroupModal({
  storeId,
  group,
  menus,
  links,
  nextSort,
  onClose,
  onSaved,
}: {
  storeId: string;
  group: AppMenuOptionGroup | null; // null = เพิ่มใหม่
  menus: AppStoreMenu[];
  links: AppMenuGroupLink[];
  nextSort: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(group?.name ?? "");
  const [required, setRequired] = useState((group?.min_select ?? 0) > 0);
  const [maxSelect, setMaxSelect] = useState(String(group?.max_select ?? 1));
  const [rows, setRows] = useState<OptRow[]>(
    group?.menu_options.length
      ? [...group.menu_options].sort((a, b) => a.sort_index - b.sort_index).map((o) => ({ id: o.id, name: o.name, price: String(o.price), is_available: o.is_available }))
      : [{ name: "", price: "0", is_available: true }],
  );
  const [menuIds, setMenuIds] = useState<Set<string>>(
    () => new Set(group ? links.filter((l) => l.group_id === group.id).map((l) => l.menu_id) : []),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const byCategory = useMemo(() => {
    const map = new Map<string, AppStoreMenu[]>();
    menus.forEach((m) => {
      const k = m.category || "ไม่มีหมวด";
      map.set(k, [...(map.get(k) ?? []), m]);
    });
    return [...map.entries()];
  }, [menus]);

  const setRow = (i: number, patch: Partial<OptRow>) => setRows((p) => p.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const toggleMenu = (id: string) =>
    setMenuIds((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const toggleCategory = (items: AppStoreMenu[]) =>
    setMenuIds((p) => {
      const n = new Set(p);
      const all = items.every((m) => n.has(m.id));
      items.forEach((m) => (all ? n.delete(m.id) : n.add(m.id)));
      return n;
    });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const opts = rows.filter((r) => r.name.trim());
    const max = Math.trunc(Number(maxSelect));
    if (!name.trim()) return setError("กรุณาตั้งชื่อกลุ่ม เช่น ระดับความเผ็ด");
    if (!opts.length) return setError("ต้องมีตัวเลือกอย่างน้อย 1 อย่าง");
    if (opts.some((r) => !Number.isInteger(Number(r.price)) || Number(r.price) < 0)) return setError("ราคาตัวเลือกต้องเป็นจำนวนเต็มบาท (0 = ไม่บวกเพิ่ม)");
    if (!Number.isInteger(max) || max < 1) return setError("จำนวนที่เลือกได้สูงสุดต้องอย่างน้อย 1");
    if (required && max > opts.length) return setError("เลือกได้สูงสุดต้องไม่เกินจำนวนตัวเลือก");

    setSaving(true);
    setError("");
    const fail = (msg: string) => {
      setSaving(false);
      setError(msg);
    };

    // 1) กลุ่ม
    const payload = { name: name.trim(), min_select: required ? 1 : 0, max_select: max };
    let groupId = group?.id;
    if (groupId) {
      const { error } = await supabase.from("menu_option_groups").update(payload).eq("id", groupId);
      if (error) return fail(error.message);
    } else {
      const { data, error } = await supabase
        .from("menu_option_groups")
        .insert({ ...payload, store_id: storeId, sort_index: nextSort })
        .select("id")
        .single();
      if (error) return fail(error.message);
      groupId = data.id as string;
    }

    // 2) ตัวเลือก: ลบที่เอาออก / แก้ที่มีอยู่ / เพิ่มใหม่
    const keep = new Set(opts.filter((r) => r.id).map((r) => r.id!));
    const removed = (group?.menu_options ?? []).filter((o) => !keep.has(o.id)).map((o) => o.id);
    if (removed.length) {
      const { error } = await supabase.from("menu_options").delete().in("id", removed);
      if (error) return fail(error.message);
    }
    const toRow = (r: OptRow, i: number) => ({
      group_id: groupId!, name: r.name.trim(), price: Number(r.price), is_available: r.is_available, sort_index: i,
    });
    const existing = opts.map((r, i) => (r.id ? { id: r.id, ...toRow(r, i) } : null)).filter(Boolean);
    const fresh = opts.map((r, i) => (r.id ? null : toRow(r, i))).filter(Boolean);
    if (existing.length) {
      const { error } = await supabase.from("menu_options").upsert(existing);
      if (error) return fail(error.message);
    }
    if (fresh.length) {
      const { error } = await supabase.from("menu_options").insert(fresh);
      if (error) return fail(error.message);
    }

    // 3) เมนูที่ใช้กลุ่มนี้
    const { error: delErr } = await supabase.from("store_menu_option_groups").delete().eq("group_id", groupId);
    if (delErr) return fail(delErr.message);
    if (menuIds.size) {
      const { error } = await supabase
        .from("store_menu_option_groups")
        .insert([...menuIds].map((menu_id) => ({ menu_id, group_id: groupId!, sort_index: nextSort })));
      if (error) return fail(error.message);
    }

    setSaving(false);
    onSaved();
  };

  const input = "w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-bold text-slate-700 outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10";
  const lbl = "mb-1 block text-xs font-bold text-slate-500";

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-900/50 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <h2 className="text-lg font-black text-slate-800">{group ? "แก้ไขกลุ่มตัวเลือก" : "เพิ่มกลุ่มตัวเลือก"}</h2>
          <button type="button" onClick={onClose} className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100"><X size={20} /></button>
        </div>

        <div className="space-y-5 overflow-y-auto px-6 py-5">
          <label className="block">
            <span className={lbl}>ชื่อกลุ่ม * (ลูกค้าเห็นเป็นหัวข้อ)</span>
            <input className={input} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="ระดับความเผ็ด / เพิ่มท็อปปิ้ง / ขนาด" />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="text-sm font-bold text-slate-600">บังคับเลือก</span>
              <Switch checked={required} onChange={setRequired} label="บังคับเลือก" />
            </div>
            <label className="block">
              <span className={lbl}>เลือกได้สูงสุด (อย่าง)</span>
              <input type="number" min={1} step={1} className={input} value={maxSelect} onChange={(e) => setMaxSelect(e.target.value)} />
            </label>
          </div>
          <p className="-mt-3 text-xs font-bold text-slate-400">
            เช่น ระดับเผ็ด = บังคับเลือก, สูงสุด 1 · ท็อปปิ้ง = ไม่บังคับ, สูงสุด 3
          </p>

          <div>
            <span className={lbl}>ตัวเลือก * (ราคา 0 = ไม่บวกเพิ่ม)</span>
            <div className="space-y-2">
              {rows.map((r, i) => (
                <div key={r.id ?? `new-${i}`} className="flex items-center gap-2">
                  <input className={`${input} flex-1`} value={r.name} onChange={(e) => setRow(i, { name: e.target.value })} maxLength={60} placeholder={i === 0 ? "ไข่ดาว" : "ชื่อตัวเลือก"} />
                  <div className="relative w-24">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">+</span>
                    <input type="number" min={0} step={1} inputMode="numeric" className={`${input} pl-6`} value={r.price} onChange={(e) => setRow(i, { price: e.target.value })} />
                  </div>
                  <Switch checked={r.is_available} onChange={(v) => setRow(i, { is_available: v })} label={`มีขาย ${r.name}`} />
                  <button type="button" aria-label="ลบตัวเลือก" onClick={() => setRows((p) => p.filter((_, j) => j !== i))} className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-500">
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>
            <button type="button" onClick={() => setRows((p) => [...p, { name: "", price: "0", is_available: true }])} className="mt-2 flex items-center gap-1 rounded-xl bg-slate-100 px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-200">
              <Plus size={16} /> เพิ่มตัวเลือก
            </button>
          </div>

          <div>
            <span className={lbl}>ใช้กับเมนู ({menuIds.size} เมนู)</span>
            {menus.length === 0 ? (
              <p className="text-sm font-bold text-slate-400">ร้านนี้ยังไม่มีเมนู</p>
            ) : (
              <div className="space-y-3 rounded-2xl border border-slate-100 p-3">
                {byCategory.map(([cat, items]) => (
                  <div key={cat}>
                    <button type="button" onClick={() => toggleCategory(items)} className="mb-1 text-xs font-black text-blue-600 hover:underline">
                      {cat} — {items.every((m) => menuIds.has(m.id)) ? "เอาออกทั้งหมวด" : "เลือกทั้งหมวด"}
                    </button>
                    <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                      {items.map((m) => (
                        <label key={m.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-bold text-slate-700 hover:bg-slate-50">
                          <input type="checkbox" checked={menuIds.has(m.id)} onChange={() => toggleMenu(m.id)} className="h-4 w-4 accent-blue-600" />
                          <span className="truncate">{m.name}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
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
