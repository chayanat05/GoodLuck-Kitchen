// ขนาดตัวอักษรแบบยืดหยุ่น (ใช้ร่วมกัน server + client)
// แยกจาก FontScale.tsx เพราะค่าจากไฟล์ "use client" import มาใช้เป็น string ใน server component (root layout) ไม่ได้
//
// แต่ละแอปมี class บน <html> + key ใน localStorage ของตัวเอง (เครื่องเดียวอาจใช้ทั้งบอร์ดและไรเดอร์)
// ขนาดพื้นฐานของแต่ละแอปกำหนดใน globals.css (html.fluid-<app>)

export const FONT_SCALE_APPS = {
  rider: { path: "/rider", key: "rider-font-scale", className: "fluid-rider" },
  board: { path: "/board", key: "board-font-scale", className: "fluid-board" },
} as const;

export type FontScaleApp = keyof typeof FONT_SCALE_APPS;

export const FONT_SCALE_VAR = "--app-font-scale";

export const FONT_SCALE_OPTIONS = [
  { value: 0.85, label: "เล็กมาก" },
  { value: 0.92, label: "เล็ก" },
  { value: 1, label: "กลาง" },
  { value: 1.1, label: "ใหญ่" },
  { value: 1.22, label: "ใหญ่มาก" },
  { value: 1.35, label: "ใหญ่พิเศษ" },
] as const;

export const FONT_SCALE_VALUES: number[] = FONT_SCALE_OPTIONS.map((o) => o.value);

// รันก่อนหน้าเว็บแสดงผล (เปิดหน้า/รีเฟรช) กันตัวหนังสือกระโดดเปลี่ยนขนาด — วางใน root layout
// เปลี่ยนหน้าภายในแอป → <FontScale app=...> (useEffect) จัดการแทน
export const FONT_SCALE_INIT_SCRIPT = `(function(){try{var a=${JSON.stringify(
  Object.values(FONT_SCALE_APPS)
)},p=location.pathname,d=document.documentElement;for(var i=0;i<a.length;i++){if(p.indexOf(a[i].path)===0){d.classList.add(a[i].className);var v=Number(localStorage.getItem(a[i].key));if([${FONT_SCALE_VALUES.join(
  ","
)}].indexOf(v)>-1)d.style.setProperty('${FONT_SCALE_VAR}',String(v));return;}}}catch(e){}})();`;
