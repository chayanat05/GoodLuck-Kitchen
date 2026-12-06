"use client";

import { useEffect } from "react";

// อนิเมชั่นหน้าไรเดอร์ — ใช้แค่ transform/opacity (การ์ดจอทำให้ เครื่องไม่หน่วง)
// เครื่องที่ตั้ง "ลดการเคลื่อนไหว" จะเห็นเป็นภาพนิ่ง

const CONFETTI = [
  { dx: -70, dy: -50, c: "#F59E0B", r: 0 },
  { dx: 70, dy: -55, c: "#10B981", r: 40 },
  { dx: -85, dy: 5, c: "#3B82F6", r: 80 },
  { dx: 88, dy: 0, c: "#EF4444", r: 20 },
  { dx: -50, dy: -80, c: "#EF4444", r: 60 },
  { dx: 45, dy: -85, c: "#3B82F6", r: 10 },
  { dx: -65, dy: 45, c: "#10B981", r: 70 },
  { dx: 62, dy: 48, c: "#F59E0B", r: 30 },
  { dx: 0, dy: -95, c: "#10B981", r: 50 },
  { dx: -100, dy: -30, c: "#F59E0B", r: 15 },
  { dx: 100, dy: -30, c: "#3B82F6", r: 65 },
];

/** ส่งของสำเร็จ: การ์ดเด้ง + พลุเล็ก ๆ + รถมอเตอร์ไซค์วิ่งผ่าน (~2 วินาที แล้วหายเอง) */
export function DeliverySuccess({ show, onDone }: { show: boolean; onDone: () => void }) {
  useEffect(() => {
    if (!show) return;
    const t = setTimeout(onDone, 2000);
    return () => clearTimeout(t);
  }, [show, onDone]);

  if (!show) return null;

  return (
    <div className="gl-overlay fixed inset-0 flex items-center justify-center pointer-events-none" style={{ zIndex: 150 }} role="status" aria-live="polite">
      <div className="gl-card relative w-72 bg-white rounded-3xl shadow-2xl px-6 pt-7 pb-4 flex flex-col items-center text-center">
        <div className="relative w-18 h-18 mb-3">
          {CONFETTI.map((p, i) => (
            <span
              key={i}
              className="gl-confetti absolute left-1/2 top-1/2 w-2.5 h-2.5 rounded-sm"
              style={{ background: p.c, ["--dx" as string]: `${p.dx}px`, ["--dy" as string]: `${p.dy}px`, ["--r" as string]: `${p.r * 6}deg` }}
            />
          ))}
          <div className="gl-check absolute inset-0 rounded-full bg-emerald-500 flex items-center justify-center">
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path className="gl-check-path" d="M20 6 9 17l-5-5" />
            </svg>
          </div>
        </div>
        <div className="text-2xl font-extrabold text-slate-900">ส่งสำเร็จ!</div>
        <div className="text-sm text-slate-600 mt-0.5">เก่งมาก ไปต่อกันเลย</div>

        <div className="relative w-full h-16 mt-3 overflow-hidden" aria-hidden="true">
          <div className="absolute bottom-1 left-0 right-0 h-0.5 rounded-full bg-slate-200" />
          <div className="gl-bike absolute bottom-1 left-0 w-24">
            <svg viewBox="0 0 120 70" width="96" height="56">
              <g className="gl-speed" stroke="#CBD5E1" strokeWidth="3" strokeLinecap="round">
                <line x1="-18" y1="28" x2="-4" y2="28" />
                <line x1="-24" y1="40" x2="-6" y2="40" />
              </g>
              <rect x="6" y="20" width="28" height="24" rx="4" fill="#F59E0B" />
              <rect x="6" y="29" width="28" height="4" fill="#D97706" />
              <path d="M18 46 L44 46 L52 34 L80 34 L98 48 L86 53 L38 53 Z" fill="#B91C1C" />
              <path d="M80 34 L88 22" stroke="#374151" strokeWidth="3.5" strokeLinecap="round" />
              <path d="M50 34 L57 15 L70 15 L74 34 Z" fill="#1D4ED8" />
              <path d="M70 18 L86 24" stroke="#1D4ED8" strokeWidth="5" strokeLinecap="round" />
              <circle cx="65" cy="8" r="7" fill="#F8D1B0" />
              <path d="M57 9 a8 8 0 0 1 16 0 Z" fill="#B91C1C" />
              <g className="gl-wheel">
                <circle cx="26" cy="56" r="12" fill="#1F2937" />
                <circle cx="26" cy="56" r="5" fill="#E5E7EB" />
                <line x1="26" y1="45" x2="26" y2="67" stroke="#6B7280" strokeWidth="2" />
              </g>
              <g className="gl-wheel">
                <circle cx="92" cy="56" r="12" fill="#1F2937" />
                <circle cx="92" cy="56" r="5" fill="#E5E7EB" />
                <line x1="92" y1="45" x2="92" y2="67" stroke="#6B7280" strokeWidth="2" />
              </g>
            </svg>
          </div>
        </div>
      </div>

      <style jsx global>{`
        .gl-overlay { animation: gl-overlay 2s ease both; }
        @keyframes gl-overlay { 0% { opacity: 0; } 8% { opacity: 1; } 85% { opacity: 1; } 100% { opacity: 0; } }
        .gl-card { animation: gl-pop 0.45s cubic-bezier(0.34, 1.56, 0.64, 1) both; }
        @keyframes gl-pop { from { transform: scale(0.8); opacity: 0; } to { transform: scale(1); opacity: 1; } }
        .gl-check { animation: gl-pop 0.4s 0.1s cubic-bezier(0.34, 1.56, 0.64, 1) both; }
        .gl-check-path { stroke-dasharray: 24; stroke-dashoffset: 24; animation: gl-draw 0.35s 0.3s ease-out forwards; }
        @keyframes gl-draw { to { stroke-dashoffset: 0; } }
        .gl-confetti { opacity: 0; animation: gl-burst 0.8s 0.25s cubic-bezier(0.2, 0.7, 0.3, 1) both; }
        @keyframes gl-burst {
          0% { transform: translate(-50%, -50%) scale(0.4); opacity: 1; }
          70% { opacity: 1; }
          100% { transform: translate(calc(-50% + var(--dx)), calc(-50% + var(--dy))) rotate(var(--r)) scale(1); opacity: 0; }
        }
        .gl-bike { animation: gl-ride 1.5s 0.15s cubic-bezier(0.45, 0, 0.55, 1) both; }
        @keyframes gl-ride {
          0% { transform: translateX(-110px); }
          100% { transform: translateX(270px); }
        }
        .gl-wheel { transform-box: fill-box; transform-origin: center; animation: gl-spin 0.35s linear infinite; }
        @keyframes gl-spin { to { transform: rotate(360deg); } }
        .gl-speed { animation: gl-blink 0.3s ease-in-out infinite alternate; }
        @keyframes gl-blink { from { opacity: 0.3; } to { opacity: 1; } }
        @media (prefers-reduced-motion: reduce) {
          .gl-card, .gl-check, .gl-wheel, .gl-speed, .gl-confetti { animation: none; }
          .gl-confetti { opacity: 0; }
          .gl-check-path { animation: none; stroke-dashoffset: 0; }
          .gl-bike { animation: none; transform: translateX(90px); }
        }
      `}</style>
    </div>
  );
}

/** กดรับงานสำเร็จ: แถบแจ้งด้านบนเลื่อนลงมา ไอคอนเด้ง แล้วเลื่อนหายเอง (~2.6 วินาที) */
export function TakeJobToast({ orderNumber, onDone }: { orderNumber: string | null; onDone: () => void }) {
  useEffect(() => {
    if (!orderNumber) return;
    const t = setTimeout(onDone, 2700);
    return () => clearTimeout(t);
  }, [orderNumber, onDone]);

  if (!orderNumber) return null;

  return (
    <div
      key={orderNumber}
      role="status"
      aria-live="polite"
      className="gl-toast fixed top-3 left-1/2 w-[calc(100%-32px)] max-w-md bg-slate-900 text-white rounded-[18px] px-3.5 py-3 flex items-center gap-3 shadow-2xl pointer-events-none"
      style={{ zIndex: 150 }}
    >
      <span className="gl-toast-icon w-10 h-10 rounded-full bg-emerald-500 flex items-center justify-center shrink-0">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" /></svg>
      </span>
      <span className="flex flex-col">
        <span className="text-base font-bold">รับงาน #{orderNumber} แล้ว!</span>
        <span className="text-[0.8125rem] text-slate-300">ดูได้ที่ &quot;งานของฉัน&quot;</span>
      </span>
      <style jsx global>{`
        .gl-toast { animation: gl-toast 2.6s ease both; }
        @keyframes gl-toast {
          0% { transform: translate(-50%, -100px); }
          12% { transform: translate(-50%, 0); }
          85% { transform: translate(-50%, 0); }
          100% { transform: translate(-50%, -100px); }
        }
        .gl-toast-icon { animation: gl-icon-bounce 0.7s 0.15s cubic-bezier(0.34, 1.56, 0.64, 1) both; }
        @keyframes gl-icon-bounce {
          0% { transform: scale(0) rotate(-30deg); }
          60% { transform: scale(1.25) rotate(8deg); }
          100% { transform: scale(1) rotate(0); }
        }
        @media (prefers-reduced-motion: reduce) {
          .gl-toast { animation: none; transform: translateX(-50%); }
          .gl-toast-icon { animation: none; }
        }
      `}</style>
    </div>
  );
}

/** หน้าว่าง: ไรเดอร์นั่งจิบกาแฟ ไอน้ำลอย ตัวขยับเบา ๆ กะพริบตา */
export function CoffeeRider({ size = 150 }: { size?: number }) {
  return (
    <>
      <svg width={size} height={size * 0.875} viewBox="0 0 160 140" aria-hidden="true">
        <ellipse cx="80" cy="129" rx="48" ry="6" fill="#E2E8F0" />
        <g className="gl-bob">
          <path d="M50 129 C50 98 61 84 80 84 C99 84 110 98 110 129 Z" fill="#1D4ED8" />
          <path d="M76 86 L84 86 L84 129 L76 129 Z" fill="#1E40AF" />
          <circle cx="80" cy="62" r="20" fill="#F8D1B0" />
          <path d="M59 61 C59 37 101 37 101 61 Z" fill="#B91C1C" />
          <rect x="58" y="57" width="44" height="6" rx="3" fill="#7F1D1D" />
          <g className="gl-eyes">
            <ellipse cx="73" cy="70" rx="2.2" ry="2.6" fill="#1F2937" />
            <ellipse cx="87" cy="70" rx="2.2" ry="2.6" fill="#1F2937" />
          </g>
          <circle cx="68" cy="75" r="3" fill="#FCA5A5" opacity="0.7" />
          <circle cx="92" cy="75" r="3" fill="#FCA5A5" opacity="0.7" />
          <path d="M76 76 Q80 79.5 84 76" stroke="#1F2937" strokeWidth="2" strokeLinecap="round" fill="none" />
          <path d="M100 102 Q115 97 106 88" stroke="#1D4ED8" strokeWidth="9" strokeLinecap="round" fill="none" />
          <rect x="100" y="76" width="15" height="16" rx="3" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.5" />
          <path d="M115 80 q6 0 6 4.5 q0 4.5 -6 4.5" stroke="#CBD5E1" strokeWidth="2.5" fill="none" />
          <ellipse cx="107.5" cy="77.5" rx="6" ry="1.6" fill="#92400E" />
          <circle cx="104" cy="88" r="4.5" fill="#F8D1B0" />
          <g stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" fill="none">
            <path className="gl-steam" d="M103 71 q-3 -5 0 -10 q3 -5 0 -10" />
            <path className="gl-steam gl-steam-2" d="M108 71 q-3 -5 0 -10 q3 -5 0 -10" />
            <path className="gl-steam gl-steam-3" d="M113 71 q-3 -5 0 -10 q3 -5 0 -10" />
          </g>
        </g>
      </svg>
      <style jsx global>{`
        .gl-bob { animation: gl-bob 3s ease-in-out infinite; }
        @keyframes gl-bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-2px); } }
        .gl-eyes { transform-box: fill-box; transform-origin: center; animation: gl-eye 4s infinite; }
        @keyframes gl-eye { 0%, 92%, 100% { transform: scaleY(1); } 95% { transform: scaleY(0.1); } }
        .gl-steam { opacity: 0; animation: gl-steam 2.4s ease-out infinite; }
        .gl-steam-2 { animation-delay: 0.8s; }
        .gl-steam-3 { animation-delay: 1.6s; }
        @keyframes gl-steam {
          0% { transform: translateY(0); opacity: 0; }
          30% { opacity: 0.8; }
          100% { transform: translateY(-10px); opacity: 0; }
        }
        @media (prefers-reduced-motion: reduce) {
          .gl-bob, .gl-eyes { animation: none; }
          .gl-steam { animation: none; opacity: 0.6; }
        }
      `}</style>
    </>
  );
}
