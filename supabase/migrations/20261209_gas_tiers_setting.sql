-- =====================================================================
-- ขั้นค่าน้ำมันไรเดอร์ ย้ายจากโค้ดมาเก็บใน store_settings
-- แอดมินแก้ได้ที่หน้า /setting → "ตั้งค่าค่าน้ำมัน (ไรเดอร์)"
-- รูปแบบ: [{ "min": จำนวนออเดอร์ขั้นต่ำต่อวัน, "amount": บาท }, ...]
-- ค่าเริ่มต้น = ค่าเดิมที่เคยฝังในโค้ด (ไม่มีอะไรเปลี่ยนจนกว่าแอดมินจะแก้)
-- store_settings อยู่ใน realtime publication แล้ว (20261121d) → ทุกหน้าได้ค่าใหม่ทันที
-- =====================================================================
alter table public.store_settings
  add column if not exists gas_tiers jsonb not null default '[
    {"min": 71, "amount": 350},
    {"min": 65, "amount": 300},
    {"min": 55, "amount": 250},
    {"min": 41, "amount": 200},
    {"min": 31, "amount": 150},
    {"min": 21, "amount": 100},
    {"min": 0,  "amount": 50}
  ]'::jsonb;

alter table public.store_settings
  drop constraint if exists store_settings_gas_tiers_is_array;
alter table public.store_settings
  add constraint store_settings_gas_tiers_is_array check (jsonb_typeof(gas_tiers) = 'array');
