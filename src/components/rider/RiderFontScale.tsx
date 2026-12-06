"use client";

// ขนาดตัวอักษรของแอปไรเดอร์
// - html.rider-fluid → ขนาดพื้นฐานยืดตามความกว้างจอ (ดู globals.css)
// - --rider-font-scale → ตัวคูณที่ไรเดอร์เลือกเอง (เล็ก/กลาง/ใหญ่) จำไว้ใน localStorage ของเครื่อง
// ทุกขนาดในหน้าไรเดอร์ใช้หน่วย rem จึงขยาย/ย่อตามค่านี้ทั้งหมด
// ออกจากหน้าไรเดอร์ (unmount) → ถอด class ออก หน้าอื่นกลับเป็นขนาดปกติ

import { useEffect, useState } from "react";
import Swal from "sweetalert2";
import { RIDER_FONT_KEY, RIDER_FONT_OPTIONS, RIDER_FONT_VALUES as VALID } from "./riderFontScaleShared";

function readScale(): number {
  try {
    const v = Number(localStorage.getItem(RIDER_FONT_KEY));
    return VALID.includes(v) ? v : 1;
  } catch {
    return 1;
  }
}

function applyScale(scale: number) {
  document.documentElement.style.setProperty("--rider-font-scale", String(scale));
}

/** วางไว้ใน rider layout: เปิด/ปิดโหมดตัวอักษรยืดหยุ่นตอนเข้า/ออกหน้าไรเดอร์ */
export function RiderFontScale() {
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add("rider-fluid");
    applyScale(readScale());
    return () => {
      html.classList.remove("rider-fluid");
      html.style.removeProperty("--rider-font-scale");
    };
  }, []);
  return null;
}

/** ตัวเลือกขนาดตัวอักษร (ใช้ในเมนูด้านข้าง) */
export function RiderFontScalePicker() {
  // แสดงเฉพาะตอนเปิดเมนู (ฝั่ง client เท่านั้น) จึงอ่าน localStorage ตอนเริ่มได้เลย
  const [scale, setScale] = useState(() => (typeof window === "undefined" ? 1 : readScale()));

  // ถามยืนยันก่อนเปลี่ยน กันกดสลับไปมาโดยไม่ตั้งใจ
  const choose = async (v: number) => {
    if (v === scale) return;
    const label = RIDER_FONT_OPTIONS.find((o) => o.value === v)?.label ?? "";
    const res = await Swal.fire({
      title: `เปลี่ยนขนาดตัวอักษรเป็น "${label}"?`,
      text: "ทั้งแอปไรเดอร์จะเปลี่ยนขนาดตาม (เปลี่ยนกลับได้ที่เมนูนี้)",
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
      localStorage.setItem(RIDER_FONT_KEY, String(v));
    } catch {}
  };

  return (
    <div role="radiogroup" aria-label="ขนาดตัวอักษร" className="grid grid-cols-3 gap-1.5 p-1.5">
      {RIDER_FONT_OPTIONS.map((o, i) => {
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
