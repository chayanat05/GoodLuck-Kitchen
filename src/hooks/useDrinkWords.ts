"use client";

// คำตรวจจับเมนูน้ำ (store_settings.drink_words) — แหล่งเดียวของทั้งแอป
// - แอดมินแก้ที่หน้า /setting → บอร์ดที่เปิดอยู่อัปเดตเอง (Realtime)
// - ยังโหลดไม่เสร็จ / ยังไม่เคยตั้ง / คอลัมน์ยังไม่มี → ใช้ DEFAULT_DRINK_WORDS
import { useSyncExternalStore } from "react";
import { supabase } from "@/lib/supabase";
import { DEFAULT_DRINK_WORDS, normalizeDrinkWords, type DrinkWords } from "@/lib/drink";

let current: DrinkWords = DEFAULT_DRINK_WORDS;
const listeners = new Set<() => void>();
let started = false;

function set(v: unknown) {
  const words = normalizeDrinkWords(v);
  if (!words || JSON.stringify(words) === JSON.stringify(current)) return;
  current = words;
  listeners.forEach((l) => l());
}

function load() {
  void supabase
    .from("store_settings")
    .select("drink_words")
    .eq("id", 1)
    .single()
    .then(({ data }) => set(data?.drink_words));
}

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  load();
  supabase
    .channel("store-settings-drink-words")
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "store_settings", filter: "id=eq.1" },
      (p) => set((p.new as { drink_words?: unknown }).drink_words),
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

/** รายการคำตรวจจับเมนูน้ำปัจจุบัน */
export function useDrinkWords(): DrinkWords {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => DEFAULT_DRINK_WORDS,
  );
}

/** หลังแอดมินบันทึกในหน้าตั้งค่า อัปเดตค่าในแท็บนี้ทันทีโดยไม่ต้องรอ Realtime */
export function setLocalDrinkWords(v: unknown) {
  set(v);
}
