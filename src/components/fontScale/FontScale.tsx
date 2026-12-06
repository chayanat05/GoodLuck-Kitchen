"use client";

// ขนาดตัวอักษรของแอปไรเดอร์ / บอร์ดครัว
// - html.fluid-<app> → ขนาดพื้นฐานยืดตามความกว้างจอ (ดู globals.css)
// - --app-font-scale → ตัวคูณที่ผู้ใช้เลือกเอง จำไว้ใน localStorage ของเครื่อง (แยกต่อแอป)
// ทุกขนาดในหน้าเหล่านี้ใช้หน่วย rem จึงขยาย/ย่อตามค่านี้ทั้งหมด
// ออกจากหน้า (unmount) → ถอด class ออก หน้าอื่นกลับเป็นขนาดปกติ

import { useEffect, useState } from "react";
import Swal from "sweetalert2";
import {
  FONT_SCALE_APPS,
  FONT_SCALE_OPTIONS,
  FONT_SCALE_VALUES,
  FONT_SCALE_VAR,
  type FontScaleApp,
} from "./fontScaleShared";

function readScale(app: FontScaleApp): number {
  try {
    const v = Number(localStorage.getItem(FONT_SCALE_APPS[app].key));
    return FONT_SCALE_VALUES.includes(v) ? v : 1;
  } catch {
    return 1;
  }
}

function applyScale(scale: number) {
  document.documentElement.style.setProperty(FONT_SCALE_VAR, String(scale));
}

/** วางไว้ใน layout ของแอป: เปิด/ปิดโหมดตัวอักษรยืดหยุ่นตอนเข้า/ออกหน้า */
export function FontScale({ app }: { app: FontScaleApp }) {
  useEffect(() => {
    const html = document.documentElement;
    const cls = FONT_SCALE_APPS[app].className;
    html.classList.add(cls);
    applyScale(readScale(app));
    return () => {
      html.classList.remove(cls);
      html.style.removeProperty(FONT_SCALE_VAR);
    };
  }, [app]);
  return null;
}

/** ตัวเลือกขนาดตัวอักษร (ใช้ในเมนูด้านข้าง) */
export function FontScalePicker({ app }: { app: FontScaleApp }) {
  // แสดงเฉพาะตอนเปิดเมนู (ฝั่ง client เท่านั้น) จึงอ่าน localStorage ตอนเริ่มได้เลย
  const [scale, setScale] = useState(() => (typeof window === "undefined" ? 1 : readScale(app)));

  // ถามยืนยันก่อนเปลี่ยน กันกดสลับไปมาโดยไม่ตั้งใจ
  const choose = async (v: number) => {
    if (v === scale) return;
    const label = FONT_SCALE_OPTIONS.find((o) => o.value === v)?.label ?? "";
    const res = await Swal.fire({
      title: `เปลี่ยนขนาดตัวอักษรเป็น "${label}"?`,
      text: "ทั้งหน้าจะเปลี่ยนขนาดตาม (เปลี่ยนกลับได้ที่เมนูนี้)",
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#3b82f6",
      cancelButtonColor: "#f43f5e",
      confirmButtonText: "ยืนยัน",
      cancelButtonText: "ยกเลิก",
      reverseButtons: true,
    });
    if (!res.isConfirmed) return;
    setScale(v);
    applyScale(v);
    try {
      localStorage.setItem(FONT_SCALE_APPS[app].key, String(v));
    } catch {}
  };

  return (
    <div role="radiogroup" aria-label="ขนาดตัวอักษร" className="grid grid-cols-3 gap-1.5 p-1.5">
      {FONT_SCALE_OPTIONS.map((o, i) => {
        const active = scale === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => choose(o.value)}
            className={`h-14 rounded-[14px] flex flex-col items-center justify-center gap-0.5 font-bold transition active:scale-95 cursor-pointer ${
              active ? "bg-blue-700 text-white shadow-sm" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            {/* "ก" ใหญ่ขึ้นทีละขั้น ให้เห็นความต่างของแต่ละระดับ */}
            <span className="leading-none" style={{ fontSize: `${0.8 + i * 0.12}rem` }}>ก</span>
            <span className="text-[0.75rem] leading-none font-semibold opacity-80">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
