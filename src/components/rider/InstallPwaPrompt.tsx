"use client";

// ป๊อปอัพชวนไรเดอร์ติดตั้งแอป (PWA) — เด้งวันละ 1 ครั้ง เฉพาะตอนเปิดผ่านเบราว์เซอร์
// - Android/Chrome: กด "ติดตั้ง" → เบราว์เซอร์ถามติดตั้งให้ทันที
// - iPhone/iPad: Apple ไม่ให้เว็บสั่งติดตั้งเอง → กด "ติดตั้ง" แล้วแสดงขั้นตอน (แชร์ → เพิ่มไปยังหน้าจอโฮม)
// - เปิดจาก LINE/Facebook: ติดตั้งไม่ได้ → ปุ่มเปิดในเบราว์เซอร์
// ไม่บังคับ แต่ต้องกดเอง: ไม่มีปุ่ม X / แตะพื้นหลังไม่ปิด — กด "ไว้ทีหลัง" แล้วใช้ต่อได้ พรุ่งนี้ค่อยเด้งใหม่

import { useEffect, useState } from "react";
import { Download, Share, SquarePlus, Smartphone, EllipsisVertical } from "lucide-react";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
type Platform = "android-prompt" | "android-manual" | "ios" | "inapp";

const LAST_SHOWN_KEY = "pwa-install-prompt-day";

declare global {
  interface Window {
    __glInstallEvent?: InstallEvent;
  }
}

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function detectPlatform(): Platform {
  const ua = navigator.userAgent;
  if (/Line\/|FBAN|FBAV|Instagram|TikTok/i.test(ua)) return "inapp";
  const ios = /iPhone|iPad|iPod/i.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
  if (ios) return "ios";
  return window.__glInstallEvent ? "android-prompt" : "android-manual";
}

// iPhone: ทุกเบราว์เซอร์ใช้ WebKit เหมือน Safari ติดตั้งได้เหมือนกัน (iOS 16.4+) แต่ปุ่มแชร์อยู่คนละที่
type IosBrowser = "safari" | "chrome" | "edge" | "firefox" | "other";

function iosInfo(): { browser: IosBrowser; canInstall: boolean } {
  const ua = navigator.userAgent;
  const browser: IosBrowser = /CriOS/i.test(ua)
    ? "chrome"
    : /EdgiOS/i.test(ua)
      ? "edge"
      : /FxiOS/i.test(ua)
        ? "firefox"
        : /Safari/i.test(ua) && !/GSA\//i.test(ua)
          ? "safari"
          : "other";
  // iOS ต่ำกว่า 16.4 → ติดตั้งได้เฉพาะจาก Safari (iPad โหมดเดสก์ท็อปไม่บอกเวอร์ชัน → ถือว่าใหม่พอ)
  const m = ua.match(/OS (\d+)_(\d+)/);
  const oldIos = m ? Number(m[1]) < 16 || (Number(m[1]) === 16 && Number(m[2]) < 4) : false;
  return { browser, canInstall: browser === "safari" || !oldIos };
}

const SHARE_WHERE: Record<IosBrowser, string> = {
  safari: "ที่แถบด้านล่าง (หรือด้านบน) ของ Safari",
  chrome: "ไอคอนมุมขวาในช่องที่อยู่เว็บด้านบนของ Chrome",
  edge: "ในเมนู ⋯ ด้านล่างของ Edge",
  firefox: "ในเมนู ☰ ด้านล่างของ Firefox",
  other: "ในเมนูของเบราว์เซอร์",
};

export default function InstallPwaPrompt({ enabled }: { enabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [platform, setPlatform] = useState<Platform>("android-manual");
  const [showSteps, setShowSteps] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!enabled || isStandalone()) return;
    try {
      if (localStorage.getItem(LAST_SHOWN_KEY) === today()) return;
    } catch {}

    // รอสักครู่ให้ Chrome ส่ง event ติดตั้งมาก่อน แล้วค่อยเด้ง
    const timer = setTimeout(() => {
      setPlatform(detectPlatform());
      setOpen(true);
    }, 2500);

    const onReady = () => setPlatform((p) => (p === "android-manual" ? "android-prompt" : p));
    const onInstalled = () => setOpen(false);
    window.addEventListener("gl-install-ready", onReady);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("gl-install-ready", onReady);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [enabled]);

  if (!open) return null;

  const ios = platform === "ios" ? iosInfo() : { browser: "safari" as IosBrowser, canInstall: true };

  // จำว่าวันนี้ตอบแล้ว เฉพาะตอนไรเดอร์กดปุ่มเอง (ปิดแอป/รีเฟรชโดยไม่กด → เด้งใหม่)
  const close = () => {
    try {
      localStorage.setItem(LAST_SHOWN_KEY, today());
    } catch {}
    setOpen(false);
  };

  const install = async () => {
    const ev = window.__glInstallEvent;
    if (platform === "android-prompt" && ev) {
      await ev.prompt();
      const { outcome } = await ev.userChoice;
      window.__glInstallEvent = undefined; // ใช้ได้ครั้งเดียว
      if (outcome === "accepted") close();
      else setPlatform("android-manual");
      return;
    }
    if (platform === "inapp") {
      // LINE รองรับ openExternalBrowser=1 → เปิดใน Chrome/Safari
      const url = new URL(window.location.href);
      url.searchParams.set("openExternalBrowser", "1");
      window.location.href = url.toString();
      return;
    }
    setShowSteps(true);
  };

  return (
    <div className="fixed inset-0 flex items-end sm:items-center justify-center p-3 bg-slate-900/60 animate-in fade-in duration-200" style={{ zIndex: 300 }}>
      <div className="relative w-full max-w-sm bg-white rounded-3xl shadow-2xl overflow-hidden animate-in slide-in-from-bottom-10 duration-300">
        {!showSteps ? (
          <div className="p-6 pt-7 flex flex-col items-center text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/riderlogo_192x192.png" alt="" className="w-18 h-18 rounded-2xl shadow-md mb-4" />
            <h2 className="text-xl font-extrabold text-slate-900">ติดตั้งแอป GoodLuck ลงเครื่อง</h2>
            <p className="text-[0.9375rem] text-slate-600 mt-2 leading-relaxed">
              {platform === "inapp"
                ? "ตอนนี้เปิดอยู่ในแอปแชท ซึ่งติดตั้งไม่ได้ กดปุ่มด้านล่างเพื่อเปิดใน Chrome หรือ Safari ก่อน"
                : platform === "ios"
                  ? "เปิดจากไอคอนบนหน้าจอ เต็มจอ และ ได้รับแจ้งเตือนออเดอร์ใหม่ (iPhone ต้องติดตั้งก่อนถึงจะได้แจ้งเตือน)"
                  : "เปิดจากไอคอนบนหน้าจอ เต็มจอ ไม่มีแถบเว็บ และใช้งานลื่นกว่า"}
            </p>
            <p className="mt-3 px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 text-sm font-bold">
              ใช้พื้นที่ไม่ถึง 10 MB (เล็กกว่ารูปถ่าย 3 รูป)
            </p>
            <div className="w-full grid grid-cols-2 gap-2 mt-6">
              <button type="button" onClick={close} className="h-13 rounded-2xl bg-slate-100 text-slate-700 font-bold text-base active:scale-95 transition cursor-pointer">
                ไว้ทีหลัง
              </button>
              <button type="button" onClick={install} className="h-13 rounded-2xl bg-blue-700 text-white font-bold text-base flex items-center justify-center gap-2 active:scale-95 transition cursor-pointer">
                <Download size={18} /> {platform === "inapp" ? "เปิดในเบราว์เซอร์" : "ติดตั้ง"}
              </button>
            </div>
          </div>
        ) : (
          <div className="p-6 pt-7">
            <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2"><Smartphone size={22} /> วิธีติดตั้ง</h2>
            <ol className="mt-5 space-y-4">
              {platform === "ios" && !ios.canInstall ? (
                <>
                  <Step n={1}>
                    iPhone รุ่นนี้ติดตั้งได้จาก <b>Safari</b> เท่านั้น — คัดลอกลิงก์หน้านี้{" "}
                    <button
                      type="button"
                      onClick={() => { navigator.clipboard?.writeText(window.location.origin + "/rider").then(() => setCopied(true)).catch(() => {}); }}
                      className="mt-1.5 px-3 h-9 rounded-xl bg-blue-50 text-blue-700 font-bold text-sm active:scale-95 transition cursor-pointer"
                    >
                      {copied ? "คัดลอกแล้ว ✓" : "คัดลอกลิงก์"}
                    </button>
                  </Step>
                  <Step n={2}>เปิดแอป <b>Safari</b> แล้ววางลิงก์</Step>
                  <Step n={3}>กดปุ่ม <b>แชร์</b> <Share size={18} className="inline -mt-1 text-blue-600" /> → <b>เพิ่มไปยังหน้าจอโฮม</b></Step>
                </>
              ) : platform === "ios" ? (
                <>
                  <Step n={1}>กดปุ่ม <b>แชร์</b> <Share size={18} className="inline -mt-1 text-blue-600" /> {SHARE_WHERE[ios.browser]}</Step>
                  <Step n={2}>เลื่อนหาแล้วกด <b>เพิ่มไปยังหน้าจอโฮม</b> <SquarePlus size={18} className="inline -mt-1" /> (ถ้าไม่เห็น กด &quot;ดูเพิ่มเติม&quot;)</Step>
                  <Step n={3}>กด <b>เพิ่ม</b> มุมขวาบน แล้วเปิดแอปจากไอคอน GoodLuck บนหน้าจอ</Step>
                </>
              ) : (
                <>
                  <Step n={1}>กดปุ่ม <b>เมนู</b> <EllipsisVertical size={18} className="inline -mt-1" /> มุมขวาบนของ Chrome</Step>
                  <Step n={2}>กด <b>ติดตั้งแอป</b> หรือ <b>เพิ่มลงในหน้าจอหลัก</b></Step>
                  <Step n={3}>เปิดแอปจากไอคอน GoodLuck บนหน้าจอ (ถ้าเคยติดตั้งแล้ว เปิดจากไอคอนได้เลย)</Step>
                </>
              )}
            </ol>
            <button type="button" onClick={close} className="w-full h-13 mt-6 rounded-2xl bg-blue-700 text-white font-bold text-base active:scale-95 transition cursor-pointer">
              เข้าใจแล้ว
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3 items-start">
      <span className="shrink-0 w-8 h-8 rounded-full bg-blue-100 text-blue-700 font-extrabold flex items-center justify-center">{n}</span>
      <span className="text-[0.9375rem] text-slate-700 leading-relaxed pt-1">{children}</span>
    </li>
  );
}
