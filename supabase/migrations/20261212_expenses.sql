-- =====================================================================
-- บันทึกรายจ่ายร้าน (หน้า /expenses)
-- - expense_date = "วันทำการ" (ตัดรอบตาม store_settings.business_day_start) ไม่ใช่เวลาจริง
-- - category เป็น key ภาษาอังกฤษ (ชื่อไทยอยู่ในโค้ดหน้าเว็บ) เพื่อเปลี่ยนชื่อแสดงผลได้โดยไม่ต้องแก้ข้อมูล
-- - receipt_key = ตำแหน่งรูปใบเสร็จใน R2 (private/expense-receipts/...)
-- - สิทธิ์: แอดมิน + superadmin เท่านั้น (อ่าน/เพิ่ม/แก้/ลบ)
-- =====================================================================
create table if not exists public.expenses (
  id             uuid primary key default gen_random_uuid(),
  expense_date   date not null default current_date,
  category       text not null,
  amount         numeric(12,2) not null,
  payment_method text not null default 'เงินสด',
  vendor         text,
  note           text,
  receipt_key    text,
  branch_id      uuid references public.branches(id) on delete set null,
  created_by     uuid default auth.uid() references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint expenses_amount_positive check (amount > 0),
  constraint expenses_category_valid check (
    category in ('ingredients','packaging','gas','utilities','rent','repair','transport','other')
  ),
  constraint expenses_payment_valid check (payment_method in ('เงินสด','โอน'))
);

create index if not exists expenses_date_idx on public.expenses (expense_date desc);

create or replace function public.touch_expenses_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists expenses_touch_updated_at on public.expenses;
create trigger expenses_touch_updated_at before update on public.expenses
  for each row execute function public.touch_expenses_updated_at();

alter table public.expenses enable row level security;

drop policy if exists "Admins manage expenses" on public.expenses;
create policy "Admins manage expenses" on public.expenses
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));
