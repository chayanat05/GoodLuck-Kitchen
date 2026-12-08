-- =====================================================================
-- ประวัติคำสั่งซื้อฝั่งลูกค้า (แยกจากตาราง orders ของบอร์ดครัว)
--   orders ถูกลบถาวรได้ (ถังขยะล้างทุก 7 วัน / ลบถาวรเอง) และ order_items ถูกลบตาม (cascade)
--   → เก็บสำเนาออเดอร์ของลูกค้า + รายการอาหารไว้ที่ customer_order_history
--   - trigger อัปเดตสำเนาทุกครั้งที่ orders / order_items เปลี่ยน
--   - ลบออเดอร์ต้นฉบับแล้ว สำเนายังอยู่ (บันทึก source_deleted_at ไว้)
--   - ลบบัญชีลูกค้า → ประวัติถูกลบตาม (customers on delete cascade)
--   - ลูกค้าอ่านได้เฉพาะของตัวเอง / แอดมินอ่านได้ทั้งหมด / เขียนผ่าน trigger เท่านั้น
-- =====================================================================

create table if not exists public.customer_order_history (
  order_id          uuid primary key,  -- ไม่ผูก FK กับ orders ตั้งใจ: ต้องอยู่ได้หลังออเดอร์ถูกลบ
  customer_id       uuid not null references public.customers(id) on delete cascade,
  store_id          uuid references public.stores(id) on delete set null,
  store_name        text,
  branch_id         uuid,
  order_number      text,
  status            text not null,
  is_deleted        boolean not null default false,
  cancelled_by      text,
  cancel_reason     text,
  menu              text,
  items             jsonb not null default '[]'::jsonb,
  total_price       numeric,
  delivery_fee      integer,
  discount          integer,
  promo_code        text,
  payment_method    text,
  has_slip          boolean not null default false,
  slip_status       text,
  rider_name        text,
  address           text,
  lat               numeric,
  lng               numeric,
  ordered_at        timestamptz not null,
  delivered_at      timestamptz,
  updated_at        timestamptz not null default now(),
  source_deleted_at timestamptz
);
create index if not exists customer_order_history_customer_idx
  on public.customer_order_history (customer_id, ordered_at desc);
create index if not exists customer_order_history_store_idx
  on public.customer_order_history (store_id);

alter table public.customer_order_history enable row level security;
drop policy if exists "Customer read own history" on public.customer_order_history;
create policy "Customer read own history" on public.customer_order_history for select to authenticated
  using (customer_id = (select auth.uid()) or (select public.is_admin()));

-- ---------- สร้าง/อัปเดตสำเนาจากออเดอร์ปัจจุบัน ----------
create or replace function public._sync_customer_order_history(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  o public.orders%rowtype;
begin
  select * into o from public.orders where id = p_order_id;
  if not found or o.customer_id is null then return; end if;

  insert into public.customer_order_history as h (
    order_id, customer_id, store_id, store_name, branch_id, order_number, status, is_deleted,
    cancelled_by, cancel_reason, menu, items, total_price, delivery_fee, discount, promo_code,
    payment_method, has_slip, slip_status, rider_name, address, lat, lng, ordered_at, delivered_at,
    updated_at
  )
  select
    o.id, o.customer_id, o.store_id, s.name, o.branch_id, o.order_number, o.status, coalesce(o.is_deleted, false),
    o.cancelled_by, o.cancel_reason, o.menu,
    coalesce((
      select jsonb_agg(jsonb_build_object(
               'store_menu_id', oi.store_menu_id,
               'name',          oi.name,
               'quantity',      oi.quantity,
               'unit_price',    oi.unit_price,
               'note',          oi.note,
               'options',       oi.options,
               'is_deal',       oi.is_deal,
               'image_url',     m.image_url
             ) order by oi.created_at, oi.id)
      from public.order_items oi
      left join public.store_menus m on m.id = oi.store_menu_id
      where oi.order_id = o.id
    ), '[]'::jsonb),
    o.total_price, o.delivery_fee, o.discount, o.promo_code,
    o.payment_method, coalesce(o.slip_image, '') <> '', o.slip_status, o.rider_name,
    o.address, o.lat, o.lng, o.created_at, o.end_time, now()
  from (select 1) _
  left join public.stores s on s.id = o.store_id
  on conflict (order_id) do update set
    store_id       = excluded.store_id,
    store_name     = coalesce(excluded.store_name, h.store_name),
    branch_id      = excluded.branch_id,
    order_number   = excluded.order_number,
    status         = excluded.status,
    is_deleted     = excluded.is_deleted,
    cancelled_by   = excluded.cancelled_by,
    cancel_reason  = excluded.cancel_reason,
    menu           = excluded.menu,
    -- อย่าเขียนทับรายการเดิมด้วยค่าว่าง (กันกรณีรายการถูกลบไปก่อน)
    items          = case when excluded.items = '[]'::jsonb then h.items else excluded.items end,
    total_price    = excluded.total_price,
    delivery_fee   = excluded.delivery_fee,
    discount       = excluded.discount,
    promo_code     = excluded.promo_code,
    payment_method = excluded.payment_method,
    has_slip       = excluded.has_slip,
    slip_status    = excluded.slip_status,
    rider_name     = excluded.rider_name,
    address        = excluded.address,
    lat            = excluded.lat,
    lng            = excluded.lng,
    delivered_at   = excluded.delivered_at,
    updated_at     = now();
end $$;
revoke execute on function public._sync_customer_order_history(uuid) from public, anon, authenticated;

-- ---------- trigger ----------
create or replace function public._trg_orders_customer_history()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if tg_op = 'DELETE' then
    update public.customer_order_history set source_deleted_at = now() where order_id = old.id;
    return old;
  end if;
  perform public._sync_customer_order_history(new.id);
  return new;
end $$;
revoke execute on function public._trg_orders_customer_history() from public, anon, authenticated;

drop trigger if exists orders_customer_history on public.orders;
create trigger orders_customer_history
after insert or update on public.orders
for each row when (new.customer_id is not null)
execute function public._trg_orders_customer_history();

drop trigger if exists orders_customer_history_delete on public.orders;
create trigger orders_customer_history_delete
after delete on public.orders
for each row when (old.customer_id is not null)
execute function public._trg_orders_customer_history();

-- รายการอาหารถูกเพิ่มหลังสร้างออเดอร์ (place_order) → อัปเดตสำเนาอีกครั้ง
-- ไม่ดัก DELETE: ตอนลบออเดอร์ order_items ถูกลบตาม ไม่ต้องการให้สำเนารายการหาย
create or replace function public._trg_order_items_customer_history()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  perform public._sync_customer_order_history(new.order_id);
  return new;
end $$;
revoke execute on function public._trg_order_items_customer_history() from public, anon, authenticated;

drop trigger if exists order_items_customer_history on public.order_items;
create trigger order_items_customer_history
after insert or update on public.order_items
for each row execute function public._trg_order_items_customer_history();

-- ---------- ย้อนเก็บออเดอร์ลูกค้าที่มีอยู่แล้ว ----------
select public._sync_customer_order_history(id) from public.orders where customer_id is not null;
