"use client";

// ขั้นค่าน้ำมันไรเดอร์ (store_settings.gas_tiers) — แหล่งเดียวของทั้งแอป
// - แอดมินแก้ที่หน้า /setting → ทุกหน้าที่เปิดอยู่ (payroll, แดชบอร์ดไรเดอร์) อัปเดตเอง (Realtime)
// - ยังโหลดไม่เสร็จ / ยังไม่เคยตั้ง / คอลัมน์ยังไม่มี → ใช้ DEFAULT_GAS_TIERS
import { useSyncExternalStore } from "react";
import { supabase } from "@/lib/supabase";
import { DEFAULT_GAS_TIERS, normalizeGasTiers, type GasTier } from "@/lib/riderPay";

let current: readonly GasTier[] = DEFAULT_GAS_TIERS;
const listeners = new Set<() => void>();
let started = false;

function set(v: unknown) {
  const tiers = normalizeGasTiers(v);
  if (!tiers || JSON.stringify(tiers) === JSON.stringify(current)) return;
  current = tiers;
  listeners.forEach((l) => l());
}

function load() {
  void supabase
    .from("store_settings")
    .select("gas_tiers")
    .eq("id", 1)
    .single()
    .then(({ data }) => set(data?.gas_tiers));
}

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  load();
  supabase
    .channel("store-settings-gas-tiers")
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "store_settings", filter: "id=eq.1" },
      (p) => set((p.new as { gas_tiers?: unknown }).gas_tiers),
    )
    .subscribe();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") load();
  });
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  start();
  return () => listeners.delete(cb);
}

/** ขั้นค่าน้ำมันปัจจุบัน (เรียงจากมากไปน้อย) */
export function useGasTiers(): readonly GasTier[] {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => DEFAULT_GAS_TIERS,
  );
}

/** ค่าปัจจุบันสำหรับโค้ดที่ไม่ใช่ React component (เช่น fetch ฟังก์ชัน) */
export function currentGasTiers(): readonly GasTier[] {
  start();
  return current;
}

/** หลังแอดมินบันทึกในหน้าตั้งค่า อัปเดตค่าในแท็บนี้ทันทีโดยไม่ต้องรอ Realtime */
export function setLocalGasTiers(v: unknown) {
  set(v);
}
