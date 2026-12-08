-- =====================================================================
-- ลูกค้ายกเลิกออเดอร์เองจากแอป Delivery
--   A. orders.cancelled_by / cancel_reason — ใครยกเลิก + เหตุผล
--   B. cancel_my_order() — ยกเลิกได้เฉพาะตอนยังเป็น 'ออเดอร์ใหม่' (ครัวยังไม่เริ่มทำ)
--      และยังไม่ได้แนบสลิปโอนเงิน (ถ้าจ่ายแล้วต้องคืนเงิน → ให้ติดต่อร้าน)
--      ใช้ is_deleted เหมือนการย้ายลงถังขยะบนบอร์ด → โควตาดีล/สิทธิ์โค้ดคืนอัตโนมัติ
-- =====================================================================

-- ---------- A. ข้อมูลการยกเลิก ----------
alter table public.orders add column if not exists cancelled_by  text;
alter table public.orders add column if not exists cancel_reason text;

alter table public.orders drop constraint if exists orders_cancelled_by_check;
alter table public.orders add constraint orders_cancelled_by_check
  check (cancelled_by is null or cancelled_by in ('customer', 'staff'));
alter table public.orders drop constraint if exists orders_cancel_reason_check;
alter table public.orders add constraint orders_cancel_reason_check
  check (cancel_reason is null or char_length(cancel_reason) <= 200);

-- ---------- B. ลูกค้ายกเลิกออเดอร์ของตัวเอง ----------
create or replace function public.cancel_my_order(p_order_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_order  public.orders%rowtype;
  v_name   text;
  v_reason text := nullif(btrim(left(p_reason, 200)), '');
begin
  -- for update: กันชนกับครัวที่กำลังลากการ์ดไป 'กำลังทำ' พร้อมกัน
  select * into v_order from public.orders
  where id = p_order_id and customer_id = auth.uid()
  for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.is_deleted then raise exception 'ORDER_CANCELLED'; end if;
  if v_order.status <> 'ออเดอร์ใหม่' then raise exception 'ORDER_IN_PROGRESS'; end if;
  if v_order.payment_method = 'โอน'
     and coalesce(v_order.slip_image, '') <> ''
     and v_order.slip_status is distinct from 'ไม่ผ่าน' then
    raise exception 'ORDER_ALREADY_PAID';
  end if;

  update public.orders
  set is_deleted    = true,
      deleted_at    = now(),
      cancelled_by  = 'customer',
      cancel_reason = v_reason
  where id = v_order.id;

  select display_name into v_name from public.customers where id = v_order.customer_id;
  insert into public.activity_logs (branch_id, user_name, action, details)
  values (
    v_order.branch_id,
    coalesce(nullif(btrim(v_name), ''), 'ลูกค้า') || ' (แอปลูกค้า)',
    'CUSTOMER_CANCEL_ORDER',
    'ลูกค้ายกเลิกออเดอร์ #' || coalesce(v_order.order_number, '-') || coalesce(' — ' || v_reason, '')
  );
end $$;
revoke execute on function public.cancel_my_order(uuid, text) from public, anon;
grant  execute on function public.cancel_my_order(uuid, text) to authenticated;
