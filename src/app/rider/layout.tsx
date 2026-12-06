// /rider/layout.tsx
import { Viewport } from 'next';
import { FontScale } from '@/components/fontScale/FontScale';

// 🌟 เพิ่มก้อนนี้เข้าไป เพื่อให้แถบด้านบนของไรเดอร์เป็นสีเขียว
export const viewport: Viewport = {
  themeColor: '#4ade80',
};

export default function RiderLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* ขนาดตัวอักษรยืดตามจอ + ขนาดที่ไรเดอร์เลือก (ถอดออกเมื่อออกจากหน้าไรเดอร์) */}
      <FontScale app="rider" />
      {children}
    </>
  );
}
