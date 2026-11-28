-- =====================================================================
-- เปิด Realtime ให้ rider_attendance
-- หน้าไรเดอร์ฟังสถานะเข้างาน/ออกงานของตัวเอง (filter rider_id = ตัวเอง)
-- → แอดมินกดให้ออกงาน หรือเข้างานจากอีกเครื่อง หน้าไรเดอร์เปลี่ยนตามทันที
-- (สิทธิ์อ่านยังเป็นไปตาม RLS เดิม "Staff all rider_attendance")
-- =====================================================================
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'rider_attendance'
  ) then
    alter publication supabase_realtime add table public.rider_attendance;
  end if;
end $$;
