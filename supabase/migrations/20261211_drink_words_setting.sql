-- =====================================================================
-- คำตรวจจับเมนูน้ำ (ปุ่ม "มีน้ำ" บนบอร์ด) ย้ายจากโค้ดมาเก็บใน store_settings
-- แอดมินแก้ได้ที่หน้า /setting → "คำตรวจจับเมนูน้ำ"
-- รูปแบบ: { "drink": [คำที่แปลว่ามีน้ำ], "not_drink": [คำที่เป็นอาหาร ตัดทิ้งก่อนค้นหา] }
-- ค่าเริ่มต้น = ค่าเดิมที่เคยฝังในโค้ด (ไม่มีอะไรเปลี่ยนจนกว่าแอดมินจะแก้)
-- สิทธิ์แก้: ใช้ policy เดิม "Admins update store_settings" (admin + superadmin)
-- store_settings อยู่ใน realtime publication แล้ว (20261121d) → บอร์ดได้ค่าใหม่ทันที
-- =====================================================================
alter table public.store_settings
  add column if not exists drink_words jsonb not null default '{
    "drink": ["ชา","กาแฟ","โกโก้","โค้ก","โค๊ก","เป๊ปซี่","สไปรท์","แฟนต้า","นม","โอเลี้ยง","โซดา","ปั่น",
              "สมูทตี้","ชูก้า","ชูการ์","ฮาวาย","ไข่มุก","ลาเต้","มัทฉะ","อเมริกาโน่","เอสเพรสโซ่",
              "คาปูชิโน่","มอคค่า","น้ำ","นํ้า","แก้ว","เเก้ว","ขวด"],
    "not_drink": ["น้ำปลา","น้ำตก","น้ำมัน","น้ำซุป","น้ำจิ้ม","ผัดน้ำ","น้ำพริก","น้ำแกง","น้ำราด","น้ำยำ",
                  "น้ำเงี้ยว","น้ำใส","น้ำข้น","เตี๋ยวน้ำ","หมี่น้ำ","เส้นเล็กน้ำ","เส้นใหญ่น้ำ","ฉ่ำน้ำ",
                  "ขนมจีน","ขนมปัง","ชาม"]
  }'::jsonb;

alter table public.store_settings
  drop constraint if exists store_settings_drink_words_shape;
alter table public.store_settings
  add constraint store_settings_drink_words_shape check (
    jsonb_typeof(drink_words) = 'object'
    and jsonb_typeof(drink_words -> 'drink') = 'array'
    and jsonb_typeof(drink_words -> 'not_drink') = 'array'
  );
