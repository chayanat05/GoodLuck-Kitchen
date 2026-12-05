-- ออเดอร์จากแอปลูกค้า: ตั้ง has_drink อัตโนมัติ ถ้าสั่งเมนูในหมวดที่มีคำว่า "น้ำ" หรือ "เครื่องดื่ม" (เช่น "น้ำ/ขนม")
-- → ไรเดอร์เห็นแถบ "มีน้ำ อย่าลืมหยิบ!" เหมือนออเดอร์ที่พนักงานเปิดเอง
-- (เนื้อฟังก์ชันเหมือนเดิมทุกอย่าง เพิ่มแค่ v_has_drink)

create or replace function public.place_order(
  p_store_id uuid, p_items jsonb, p_address text, p_lat double precision, p_lng double precision,
  p_payment_method text default 'เงินสด', p_note text default null, p_phone text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid       uuid := auth.uid();
  v_customer  public.customers%rowtype;
  v_store     public.stores%rowtype;
  v_branch    public.branches%rowtype;
  v_item      jsonb;
  v_menu      public.store_menus%rowtype;
  v_qty       int;
  v_subtotal  int := 0;
  v_fee       int;
  v_dist      numeric;
  v_menu_text text := '';
  v_details   text;
  v_order     public.orders%rowtype;
  v_active    int;
  v_has_drink boolean := false;
begin
  -- ผู้เรียกต้องเป็นลูกค้า
  select * into v_customer from public.customers where id = v_uid;
  if not found then raise exception 'NOT_CUSTOMER'; end if;

  -- กันสแปม: ออเดอร์ที่ยังไม่เสร็จได้ไม่เกิน 3 ใบ
  select count(*) into v_active from public.orders
  where customer_id = v_uid and is_deleted is not true and is_archived is not true
    and status in ('ออเดอร์ใหม่', 'กำลังทำ', 'รับงาน');
  if v_active >= 3 then raise exception 'TOO_MANY_ACTIVE_ORDERS'; end if;

  select * into v_store from public.stores where id = p_store_id;
  if not found then raise exception 'STORE_NOT_FOUND'; end if;
  if not v_store.is_open then raise exception 'STORE_CLOSED'; end if;

  select * into v_branch from public.branches where id = v_store.branch_id;
  if v_branch.lat is null or v_branch.lng is null then raise exception 'KITCHEN_LOCATION_NOT_SET'; end if;

  if p_payment_method not in ('เงินสด', 'โอน') then raise exception 'INVALID_PAYMENT_METHOD'; end if;
  if coalesce(btrim(p_address), '') = '' or p_lat is null or p_lng is null then raise exception 'ADDRESS_REQUIRED'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 30 then
    raise exception 'INVALID_ITEMS';
  end if;

  -- ระยะทาง (haversine) จากครัวถึงลูกค้า
  v_dist := round((6371 * 2 * asin(sqrt(
              power(sin(radians(p_lat - v_branch.lat::float8) / 2), 2) +
              cos(radians(v_branch.lat::float8)) * cos(radians(p_lat)) *
              power(sin(radians(p_lng - v_branch.lng::float8) / 2), 2)
            )))::numeric, 2);
  if v_dist > v_store.max_delivery_km then raise exception 'OUT_OF_DELIVERY_AREA'; end if;
  v_fee := v_store.delivery_base_fee
         + v_store.delivery_per_km * ceil(greatest(0, v_dist - v_store.delivery_free_km))::int;

  -- ตรวจเมนู + คำนวณราคาจาก DB
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'qty')::int;
    if v_qty is null or v_qty < 1 or v_qty > 50 then raise exception 'INVALID_QTY'; end if;
    select * into v_menu from public.store_menus
    where id = (v_item->>'menu_id')::uuid and store_id = p_store_id and is_available;
    if not found then raise exception 'MENU_UNAVAILABLE:%', v_item->>'menu_id'; end if;
    v_subtotal  := v_subtotal + v_menu.price * v_qty;
    v_menu_text := v_menu_text || case when v_menu_text = '' then '' else E'\n' end
                   || v_menu.name || ' x' || v_qty
                   || coalesce(' (' || nullif(btrim(left(v_item->>'note', 100)), '') || ')', '');
    if coalesce(v_menu.category, '') ~ '(น้ำ|เครื่องดื่ม)' then v_has_drink := true; end if;
  end loop;

  if v_subtotal < v_store.min_order_amount then raise exception 'BELOW_MIN_ORDER'; end if;

  v_details := concat_ws(E'\n',
    'ลูกค้า: ' || coalesce(nullif(v_customer.display_name, ''), '-'),
    'โทร: '   || coalesce(nullif(btrim(left(p_phone, 20)), ''), v_customer.phone, '-'),
    nullif(btrim(left(p_note, 500)), ''));

  -- order_number ว่าง → trigger assign_order_number ออกเลขให้
  insert into public.orders (
    branch_id, store_id, customer_id, job_type, status, order_number,
    menu, details, address, lat, lng,
    total_price, delivery_fee, payment_method, contact_source, has_drink
  ) values (
    v_store.branch_id, v_store.id, v_uid, 'แอป', 'ออเดอร์ใหม่', null,
    v_menu_text, v_details, left(btrim(p_address), 500), p_lat, p_lng,
    v_subtotal + v_fee, v_fee, p_payment_method, v_store.name, v_has_drink
  ) returning * into v_order;

  insert into public.order_items (order_id, store_menu_id, name, unit_price, quantity, note)
  select v_order.id, m.id, m.name, m.price, (i->>'qty')::int, nullif(btrim(left(i->>'note', 100)), '')
  from jsonb_array_elements(p_items) i
  join public.store_menus m on m.id = (i->>'menu_id')::uuid;

  return jsonb_build_object(
    'order_id', v_order.id, 'order_number', v_order.order_number,
    'subtotal', v_subtotal, 'delivery_fee', v_fee,
    'total', v_subtotal + v_fee, 'distance_km', v_dist);
end $function$;

-- ออเดอร์แอปที่ยังไม่ส่ง: ตั้งค่าย้อนหลังให้ด้วย
update public.orders o
set has_drink = true
where o.job_type = 'แอป'
  and o.has_drink = false
  and o.status in ('ออเดอร์ใหม่', 'กำลังทำ', 'รับงาน')
  and exists (
    select 1 from public.order_items oi
    join public.store_menus m on m.id = oi.store_menu_id
    where oi.order_id = o.id and coalesce(m.category, '') ~ '(น้ำ|เครื่องดื่ม)'
  );
