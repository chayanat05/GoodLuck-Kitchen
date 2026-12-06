import { Viewport} from 'next';
import { FontScale } from '@/components/fontScale/FontScale';


// 🌟 เพิ่มก้อนนี้เข้าไป เพื่อให้แถบด้านบนของร้านเป็นสีน้ำเงิน
export const viewport: Viewport = {
  themeColor: '#2563eb',
};

export default function BoardLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* ขนาดตัวอักษรยืดตามจอ + ขนาดที่ผู้ใช้เลือก (ถอดออกเมื่อออกจากหน้าบอร์ด) */}
      <FontScale app="board" />
      {children}
    </>
  );
}
