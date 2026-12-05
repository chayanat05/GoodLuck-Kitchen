-- =====================================================================
-- ขั้นค่าน้ำมัน (store_settings.gas_tiers) แก้ได้เฉพาะ superadmin
-- แอดมินทั่วไปยังแก้ค่าอื่นใน store_settings ได้ตามเดิม (policy "Admins update store_settings")
-- แต่ถ้าเปลี่ยน gas_tiers จะโดนปฏิเสธ
-- SQL Editor / service role (ไม่มี auth.uid()) แก้ได้เสมอ
-- =====================================================================
create or replace function public.protect_gas_tiers() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    return new;
  end if;

  if new.gas_tiers is distinct from old.gas_tiers
     and coalesce((select role from public.profiles where id = auth.uid()), '') <> 'superadmin' then
    raise exception 'only superadmin can change gas_tiers';
  end if;

  return new;
end;
$$;

drop trigger if exists protect_gas_tiers on public.store_settings;
create trigger protect_gas_tiers
  before update on public.store_settings
  for each row execute function public.protect_gas_tiers();
