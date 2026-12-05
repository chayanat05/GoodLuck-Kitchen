-- ออเดอร์มีเครื่องดื่มหรือไม่ — พนักงานติ๊กตอนเปิดออเดอร์ (ระบบช่วยเดาจากชื่อเมนู)
-- ใช้ขึ้นแถบ "มีน้ำ อย่าลืมหยิบ!" บนการ์ดงานของไรเดอร์
alter table public.orders
  add column if not exists has_drink boolean not null default false;
