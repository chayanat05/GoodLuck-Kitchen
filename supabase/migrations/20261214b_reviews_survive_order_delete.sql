-- =====================================================================
-- รีวิวร้านไม่หายเมื่อร้านลบออเดอร์ทิ้งถาวร (ต้องรันหลัง 20261214_customer_order_history.sql)
--   เดิม: store_reviews.order_id → orders on delete cascade → ลบออเดอร์ = รีวิวหาย + คะแนนร้านเปลี่ยน
--   ใหม่: ผูกกับ customer_order_history แทน (หายเฉพาะตอนลูกค้าลบบัญชี)
--   rate_order อ่านจากประวัติ → ให้คะแนนได้แม้ออเดอร์ต้นฉบับถูกลบไปแล้ว
-- =====================================================================

alter table public.store_reviews drop constraint if exists store_reviews_order_id_fkey;
alter table public.store_reviews add constraint store_reviews_order_id_fkey
  foreign key (order_id) references public.customer_order_history(order_id) on delete cascade;

create or replace function public.rate_order(p_order_id uuid, p_rating int, p_comment text default null)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_order public.customer_order_history%rowtype;
begin
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'INVALID_RATING'; end if;
  select * into v_order from public.customer_order_history where order_id = p_order_id and customer_id = auth.uid();
  if not found or v_order.store_id is null then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.status <> 'ส่งแล้ว/เสร็จ' then raise exception 'ORDER_NOT_DELIVERED'; end if;

  insert into public.store_reviews (order_id, store_id, customer_id, rating, comment)
  values (v_order.order_id, v_order.store_id, v_order.customer_id, p_rating, nullif(btrim(left(p_comment, 500)), ''))
  on conflict (order_id) do update
    set rating = excluded.rating, comment = excluded.comment, updated_at = now();
end $$;
revoke execute on function public.rate_order(uuid, int, text) from public, anon;
grant  execute on function public.rate_order(uuid, int, text) to authenticated;
