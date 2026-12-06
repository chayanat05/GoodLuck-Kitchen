// ค่าที่ใช้ร่วมกันระหว่าง server (root layout) และ client (RiderFontScale.tsx)
// แยกไฟล์ไว้เพราะค่าจากไฟล์ "use client" import มาใช้เป็น string ใน server component ไม่ได้

export const RIDER_FONT_KEY = "rider-font-scale";

export const RIDER_FONT_OPTIONS = [
  { value: 0.85, label: "เล็กมาก" },
  { value: 0.92, label: "เล็ก" },
  { value: 1, label: "กลาง" },
  { value: 1.1, label: "ใหญ่" },
  { value: 1.22, label: "ใหญ่มาก" },
  { value: 1.35, label: "ใหญ่พิเศษ" },
] as const;

export const RIDER_FONT_VALUES: number[] = RIDER_FONT_OPTIONS.map((o) => o.value);

// รันก่อนหน้าเว็บแสดงผล (เปิด /rider ครั้งแรก/รีเฟรช) กันตัวหนังสือกระโดดเปลี่ยนขนาด
// เปลี่ยนหน้าภายในแอป → RiderFontScale (useEffect) จัดการแทน
export const RIDER_FONT_INIT_SCRIPT = `(function(){try{if(location.pathname.indexOf('/rider')!==0)return;var d=document.documentElement;d.classList.add('rider-fluid');var v=Number(localStorage.getItem('${RIDER_FONT_KEY}'));if([${RIDER_FONT_VALUES.join(",")}].indexOf(v)>-1)d.style.setProperty('--rider-font-scale',String(v));}catch(e){}})();`;
