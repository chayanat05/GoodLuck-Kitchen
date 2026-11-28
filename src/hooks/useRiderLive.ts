"use client";

import { useCallback, useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { supabase } from "@/lib/supabase";
import {
  BROADCAST_HEARTBEAT_MS,
  BROADCAST_MIN_MOVE_M,
  BROADCAST_MIN_MS,
  DB_BETTER_FIX_M,
  DB_BETTER_FIX_MIN_MS,
  DB_WRITE_MIN_MS,
  REPORT_MAX_ACCURACY_M,
  RIDER_LOC_EVENT,
  RIDER_LOC_TOPIC,
  RIDER_WATCH_EVENT,
  RIDER_WATCH_TOPIC,
  WATCH_PING_MS,
  WATCH_TTL_MS,
  distanceM,
  isRiderLocPayload,
  liveChannel,
  sendLive,
  type RiderLocPayload,
} from "@/lib/riderLive";

type LatLng = { lat: number; lng: number };

/**
 * ฝั่งไรเดอร์: เรียก report(lat, lng, accuracy) ทุกครั้งที่ได้พิกัดใหม่
 * - พิกัดที่คลาดเกิน REPORT_MAX_ACCURACY_M ไม่ส่ง/ไม่บันทึก
 * - ส่งพิกัดสด (ทุก ~3 วิ เมื่อขยับ) เฉพาะตอนมีคนเปิดแผนที่อยู่
 * - บันทึกลงฐานข้อมูลไม่เกิน 1 ครั้ง/นาที ยกเว้นได้พิกัดที่แม่นขึ้นมาก (บันทึกทับทันที)
 * - พับจอ/ปิดแอป → บันทึกพิกัดล่าสุดทันที หมุดออฟไลน์จะได้อยู่ตรงจุดจริง
 */
export function useRiderLiveSender(userId: string | undefined) {
  const watchedUntil = useRef(0);
  const lastPos = useRef<LatLng | null>(null);
  const lastSent = useRef<{ t: number; lat: number; lng: number } | null>(null);
  const lastDb = useRef(0);
  const lastDbAcc = useRef(Infinity);
  const lastDbPos = useRef<LatLng | null>(null);

  const saveToDb = useCallback(
    (p: LatLng, acc: number) => {
      if (!userId) return;
      const now = Date.now();
      const prev = { t: lastDb.current, acc: lastDbAcc.current, pos: lastDbPos.current };
      lastDb.current = now;
      lastDbAcc.current = acc;
      lastDbPos.current = p;
      void supabase
        .from("profiles")
        .update({ last_lat: p.lat, last_lng: p.lng, last_seen: new Date(now).toISOString() })
        .eq("id", userId)
        .then(({ error }) => {
          if (error) {
            console.error("[GPS] save location failed:", error.message);
            // ลองใหม่รอบหน้า
            lastDb.current = 0;
            lastDbAcc.current = prev.acc;
            lastDbPos.current = prev.pos;
          }
        });
    },
    [userId],
  );

  const sendNow = useCallback(
    (fromPing: boolean) => {
      const p = lastPos.current;
      if (!userId || !p) return;
      const now = Date.now();
      if (now > watchedUntil.current) return;
      const s = lastSent.current;
      if (s) {
        if (now - s.t < BROADCAST_MIN_MS) return;
        const stale = now - s.t >= BROADCAST_HEARTBEAT_MS;
        if (!fromPing && !stale && distanceM(s, p) < BROADCAST_MIN_MOVE_M) return;
      }
      lastSent.current = { t: now, ...p };
      void sendLive(RIDER_LOC_TOPIC, RIDER_LOC_EVENT, {
        id: userId,
        lat: p.lat,
        lng: p.lng,
        ts: new Date(now).toISOString(),
      });
    },
    [userId],
  );

  useEffect(() => {
    if (!userId) return;
    const ch = liveChannel(RIDER_WATCH_TOPIC)
      .on("broadcast", { event: RIDER_WATCH_EVENT }, () => {
        watchedUntil.current = Date.now() + WATCH_TTL_MS;
        sendNow(true);
      })
      .subscribe();
    // GPS อาจไม่ส่งพิกัดใหม่ตอนอยู่กับที่ → ส่ง heartbeat เองให้ยังขึ้นออนไลน์
    const hb = setInterval(() => sendNow(false), 10000);
    return () => {
      clearInterval(hb);
      supabase.removeChannel(ch);
    };
  }, [userId, sendNow]);

  // พับจอ/ปิดแอป → บันทึกพิกัดล่าสุดทันที (ถ้ายังไม่ได้บันทึกตำแหน่งนี้)
  const lastAcc = useRef(Infinity);
  useEffect(() => {
    if (!userId) return;
    const flush = () => {
      const p = lastPos.current;
      const saved = lastDbPos.current;
      if (!p) return;
      if (saved && saved.lat === p.lat && saved.lng === p.lng) return;
      saveToDb(p, lastAcc.current);
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
    };
  }, [userId, saveToDb]);

  return useCallback(
    (lat: number, lng: number, accuracy: number) => {
      if (!userId) return;
      // พิกัดหยาบ (เสาสัญญาณ/Wi-Fi เช่น อยู่ในอาคาร) ไม่ขยับหมุด
      // แต่ยังอัปเดตเวลาออนไลน์ล่าสุด จะได้ไม่ขึ้นออฟไลน์ทั้งที่เปิดแอปอยู่
      if (!(accuracy <= REPORT_MAX_ACCURACY_M)) {
        const now = Date.now();
        if (lastDbPos.current && now - lastDb.current >= DB_WRITE_MIN_MS) {
          lastDb.current = now;
          void supabase
            .from("profiles")
            .update({ last_seen: new Date(now).toISOString() })
            .eq("id", userId)
            .then(({ error }) => {
              if (error) lastDb.current = 0;
            });
        }
        return;
      }
      const p = { lat, lng };
      lastPos.current = p;
      lastAcc.current = accuracy;
      const now = Date.now();
      const sinceDb = now - lastDb.current;
      const muchBetter = lastDbAcc.current - accuracy >= DB_BETTER_FIX_M && sinceDb >= DB_BETTER_FIX_MIN_MS;
      if (sinceDb >= DB_WRITE_MIN_MS || muchBetter) saveToDb(p, accuracy);
      sendNow(false);
    },
    [userId, sendNow, saveToDb],
  );
}

type RiderLocShape = {
  id: string;
  last_lat: number | null;
  last_lng: number | null;
  last_seen: string | null;
};

/**
 * ฝั่งคนดูแผนที่: ขณะ active ฟังพิกัดสด และ ping ให้ไรเดอร์เริ่มส่ง
 * refetch = ดึงพิกัดจากฐานข้อมูล (เรียกตอนเริ่ม/ต่อเน็ตใหม่/เจอไรเดอร์ที่ยังไม่มีในรายการ)
 */
export function useRiderLiveMap<T extends RiderLocShape>({
  active,
  riders,
  refetch,
  setRiders,
  setSelected,
}: {
  active: boolean;
  riders: T[];
  refetch: () => unknown;
  setRiders: Dispatch<SetStateAction<T[]>>;
  setSelected: Dispatch<SetStateAction<T | null>>;
}) {
  const knownIds = useRef<Set<string>>(new Set());
  const unknownTried = useRef<Map<string, number>>(new Map());
  const refetchRef = useRef(refetch);

  useEffect(() => {
    knownIds.current = new Set(riders.map((r) => r.id));
  }, [riders]);

  useEffect(() => {
    refetchRef.current = refetch;
  }, [refetch]);

  useEffect(() => {
    if (!active) return;

    const apply = (p: RiderLocPayload) => {
      if (!knownIds.current.has(p.id)) {
        // ไรเดอร์ใหม่ที่ยังไม่มีในรายการ (หรือถูกกรองออก) → ดึงใหม่ ไม่เกินนาทีละครั้งต่อคน
        const last = unknownTried.current.get(p.id) ?? 0;
        if (Date.now() - last > 60000) {
          unknownTried.current.set(p.id, Date.now());
          void refetchRef.current();
        }
        return;
      }
      const patch = { last_lat: p.lat, last_lng: p.lng, last_seen: p.ts };
      setRiders((prev) => prev.map((r) => (r.id === p.id ? { ...r, ...patch } : r)));
      setSelected((prev) => (prev && prev.id === p.id ? { ...prev, ...patch } : prev));
    };

    const ping = () => {
      if (document.visibilityState === "visible") {
        void sendLive(RIDER_WATCH_TOPIC, RIDER_WATCH_EVENT, {});
      }
    };

    const ch = liveChannel(RIDER_LOC_TOPIC)
      .on("broadcast", { event: RIDER_LOC_EVENT }, ({ payload }) => {
        if (isRiderLocPayload(payload)) apply(payload);
      })
      .subscribe((status, err) => {
        if (status === "SUBSCRIBED") {
          void refetchRef.current(); // เริ่มต้น/ต่อเน็ตใหม่ → ซิงก์จากฐานข้อมูลครั้งเดียว
          ping();
        } else if (status === "CHANNEL_ERROR") {
          console.error("[rider-live] subscribe failed:", err?.message);
        }
      });

    const timer = setInterval(ping, WATCH_PING_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void refetchRef.current();
        ping();
      }
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      supabase.removeChannel(ch);
    };
  }, [active, setRiders, setSelected]);
}
