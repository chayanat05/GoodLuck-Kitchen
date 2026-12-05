-- =====================================================================
-- ดีลล็อคราคา (แทนโค้ดส่วนลดในแอปลูกค้า)
--   A. store_menus.deal_price / deal_daily_limit  (แอดมินตั้งในหน้าแก้เมนู)
--   B. order_items.is_deal  — นับโควตาดีลต่อวันจากรายการที่ขายในราคาดีล
--   C. deal_menus()  — ลูกค้าดูดีล + จำนวนที่เหลือวันนี้
--   D. place_order  — คิดราคาดีลที่ DB (เกินโควตา → ชิ้นที่เกินคิดราคาปกติ)
-- "วันนี้" = ตั้งแต่เที่ยงคืนเวลาไทย · ออเดอร์ที่ถูกยกเลิก (is_deleted) คืนโควตาอัตโนมัติ
-- โค้ดส่วนลดเดิม (promotions) ยังอยู่ใน DB แค่ซ่อนจากแอป — p_promo_code ยังรับได้เหมือนเดิม
-- =====================================================================

-- ---------- A. ราคาดีลบนเมนู ----------
alter table public.store_menus
  add column if not exists deal_price int,
  add column if not exists deal_daily_limit int;

alter table public.store_menus drop constraint if exists store_menus_deal_price_check;
alter table public.store_menus add constraint store_menus_deal_price_check
  check (deal_price is null or deal_price >= 0);
alter table public.store_menus drop constraint if exists store_menus_deal_daily_limit_check;
alter table public.store_menus add constraint store_menus_deal_daily_limit_check
  check (deal_daily_limit is null or deal_daily_limit > 0);

-- ---------- B. รายการที่ขายในราคาดีล ----------
alter table public.order_items add column if not exists is_deal boolean not null default false;
create index if not exists order_items_deal_menu_idx on public.order_items (store_menu_id, created_at) where is_deal;

-- จำนวนที่ขายราคาดีลไปแล้ววันนี้ (ไม่นับออเดอร์ที่ยกเลิก)
create or replace function public._deal_sold_today(p_menu_id uuid)
returns int
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(sum(oi.quantity), 0)::int
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  where oi.store_menu_id = p_menu_id
    and oi.is_deal
    and oi.created_at >= (date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok')
    and o.is_deleted is not true;
$$;
revoke execute on function public._deal_sold_today(uuid) from public, anon, authenticated;

-- ---------- C. รายการดีลสำหรับแอปลูกค้า ----------
-- remaining = null → ไม่จำกัดจำนวน
create or replace function public.deal_menus(p_store_id uuid default null)
returns table (
  menu_id uuid, store_id uuid, store_slug text, store_name text, store_is_open boolean,
  name text, image_url text, category text, price int, deal_price int,
  daily_limit int, remaining int
)
language sql
stable
security definer
set search_path to 'public'
as $$
  select m.id, s.id, s.slug, s.name, s.is_open,
         m.name, m.image_url, m.category, m.price, m.deal_price,
         m.deal_daily_limit,
         case when m.deal_daily_limit is null then null
              else greatest(0, m.deal_daily_limit - public._deal_sold_today(m.id)) end
  from public.store_menus m
  join public.stores s on s.id = m.store_id
  where m.deal_price is not null
    and m.deal_price < m.price
    and m.is_available
    and (p_store_id is null or m.store_id = p_store_id)
  order by m.deal_price, s.sort_index, m.sort_index, m.name;
$$;
grant execute on function public.deal_menus(uuid) to anon, authenticated;

-- ---------- D. place_order คิดราคาดีล ----------
create or replace function public.place_order(
  p_store_id uuid, p_items jsonb, p_address text, p_lat double precision, p_lng double precision,
  p_payment_method text default 'เงินสด', p_note text default null, p_phone text default null,
  p_promo_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid        uuid := auth.uid();
  v_customer   public.customers%rowtype;
  v_store      public.stores%rowtype;
  v_branch     public.branches%rowtype;
  v_item       jsonb;
  v_menu       public.store_menus%rowtype;
  v_qty        int;
  v_note       text;
  v_opt_ids    uuid[];
  v_opt_price  int;
  v_opt_json   jsonb;
  v_opt_text   text;
  v_bad        int;
  v_subtotal   int := 0;
  v_fee        int;
  v_dist       numeric;
  v_menu_text  text := '';
  v_details    text;
  v_order      public.orders%rowtype;
  v_active     int;
  v_has_drink  boolean := false;
  v_lines      jsonb := '[]'::jsonb;
  v_line       jsonb;
  v_promo      jsonb;
  v_discount   int := 0;
  v_code       text;
  v_deal_qty   int;
  v_deal_used  jsonb := '{}'::jsonb;  -- menu_id → จำนวนชิ้นราคาดีลในออเดอร์นี้ (เมนูเดียวกันหลายตัวเลือก)
  v_left       int;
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

  -- ตรวจเมนู + ตัวเลือก + คำนวณราคาจาก DB
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'qty')::int;
    if v_qty is null or v_qty < 1 or v_qty > 50 then raise exception 'INVALID_QTY'; end if;
    -- for update: กันสองออเดอร์พร้อมกันแย่งโควตาดีลชิ้นสุดท้าย
    select * into v_menu from public.store_menus
    where id = (v_item->>'menu_id')::uuid and store_id = p_store_id and is_available
    for update;
    if not found then raise exception 'MENU_UNAVAILABLE:%', v_item->>'menu_id'; end if;
    v_note := nullif(btrim(left(v_item->>'note', 100)), '');

    if jsonb_typeof(v_item->'option_ids') = 'array' then
      select coalesce(array_agg(distinct x::uuid), '{}') into v_opt_ids
      from jsonb_array_elements_text(v_item->'option_ids') x;
    else
      v_opt_ids := '{}';
    end if;
    if cardinality(v_opt_ids) > 20 then raise exception 'INVALID_OPTIONS'; end if;

    select count(*) into v_bad
    from unnest(v_opt_ids) oid
    where not exists (
      select 1 from public.menu_options o
      join public.store_menu_option_groups l on l.group_id = o.group_id and l.menu_id = v_menu.id
      where o.id = oid and o.is_available);
    if v_bad > 0 then raise exception 'OPTION_UNAVAILABLE:%', v_menu.name; end if;

    select count(*) into v_bad
    from public.store_menu_option_groups l
    join public.menu_option_groups g on g.id = l.group_id
    where l.menu_id = v_menu.id
      and (select count(*) from public.menu_options o where o.group_id = g.id and o.id = any(v_opt_ids))
          not between g.min_select and g.max_select;
    if v_bad > 0 then raise exception 'OPTION_REQUIRED:%', v_menu.name; end if;

    select coalesce(sum(o.price), 0)::int,
           coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'group', g.name, 'name', o.name, 'price', o.price)
                     order by l.sort_index, g.sort_index, o.sort_index), '[]'::jsonb),
           string_agg(o.name || case when o.price > 0 then ' +' || o.price else '' end, ', '
                     order by l.sort_index, g.sort_index, o.sort_index)
      into v_opt_price, v_opt_json, v_opt_text
    from public.menu_options o
    join public.menu_option_groups g on g.id = o.group_id
    join public.store_menu_option_groups l on l.group_id = g.id and l.menu_id = v_menu.id
    where o.id = any(v_opt_ids);

    -- ดีลล็อคราคา: กี่ชิ้นได้ราคาดีล (ตามลำดับในตะกร้า)
    v_deal_qty := 0;
    if v_menu.deal_price is not null and v_menu.deal_price < v_menu.price then
      if v_menu.deal_daily_limit is null then
        v_deal_qty := v_qty;
      else
        v_left := v_menu.deal_daily_limit - public._deal_sold_today(v_menu.id)
                  - coalesce((v_deal_used->>v_menu.id::text)::int, 0);
        v_deal_qty := least(v_qty, greatest(v_left, 0));
      end if;
      v_deal_used := jsonb_set(v_deal_used, array[v_menu.id::text],
                       to_jsonb(coalesce((v_deal_used->>v_menu.id::text)::int, 0) + v_deal_qty));
    end if;

    v_subtotal  := v_subtotal
                 + (v_menu.deal_price + v_opt_price) * v_deal_qty
                 + (v_menu.price + v_opt_price) * (v_qty - v_deal_qty);
    v_menu_text := v_menu_text || case when v_menu_text = '' then '' else E'\n' end
                   || v_menu.name || ' x' || v_qty
                   || coalesce(' [' || v_opt_text || ']', '')
                   || coalesce(' (' || v_note || ')', '');
    if coalesce(v_menu.category, '') ~ '(น้ำ|เครื่องดื่ม)' then v_has_drink := true; end if;

    if v_deal_qty > 0 then
      v_lines := v_lines || jsonb_build_object(
        'menu_id', v_menu.id, 'name', v_menu.name, 'unit_price', v_menu.deal_price + v_opt_price,
        'qty', v_deal_qty, 'note', v_note, 'options', v_opt_json, 'is_deal', true);
    end if;
    if v_qty - v_deal_qty > 0 then
      v_lines := v_lines || jsonb_build_object(
        'menu_id', v_menu.id, 'name', v_menu.name, 'unit_price', v_menu.price + v_opt_price,
        'qty', v_qty - v_deal_qty, 'note', v_note, 'options', v_opt_json, 'is_deal', false);
    end if;
  end loop;

  if v_subtotal < v_store.min_order_amount then raise exception 'BELOW_MIN_ORDER'; end if;

  -- โค้ดส่วนลด (ปิดในแอปแล้ว แต่ยังรองรับไว้)
  if nullif(btrim(p_promo_code), '') is not null then
    v_promo := public._eval_promo(p_promo_code, p_store_id, v_uid, v_subtotal, v_fee, true);
    if not (v_promo->>'ok')::boolean then raise exception '%', v_promo->>'error'; end if;
    v_discount := (v_promo->>'discount')::int;
    v_code     := v_promo->>'code';
  end if;

  v_details := concat_ws(E'\n',
    'ลูกค้า: ' || coalesce(nullif(v_customer.display_name, ''), '-'),
    'โทร: '   || coalesce(nullif(btrim(left(p_phone, 20)), ''), v_customer.phone, '-'),
    case when v_discount > 0 then 'ส่วนลด ' || v_code || ': -' || v_discount || '฿' end,
    nullif(btrim(left(p_note, 500)), ''));

  -- order_number ว่าง → trigger assign_order_number ออกเลขให้
  insert into public.orders (
    branch_id, store_id, customer_id, job_type, status, order_number,
    menu, details, address, lat, lng,
    total_price, delivery_fee, payment_method, contact_source, has_drink,
    discount, promo_code
  ) values (
    v_store.branch_id, v_store.id, v_uid, 'แอป', 'ออเดอร์ใหม่', null,
    v_menu_text, v_details, left(btrim(p_address), 500), p_lat, p_lng,
    v_subtotal + v_fee - v_discount, v_fee, p_payment_method, v_store.name, v_has_drink,
    v_discount, v_code
  ) returning * into v_order;

  for v_line in select * from jsonb_array_elements(v_lines) loop
    insert into public.order_items (order_id, store_menu_id, name, unit_price, quantity, note, options, is_deal)
    values (v_order.id, (v_line->>'menu_id')::uuid, v_line->>'name', (v_line->>'unit_price')::int,
            (v_line->>'qty')::int, v_line->>'note', v_line->'options', (v_line->>'is_deal')::boolean);
  end loop;

  if v_code is not null then
    insert into public.promotion_redemptions (promotion_id, order_id, customer_id, discount)
    values ((v_promo->>'promotion_id')::uuid, v_order.id, v_uid, v_discount);
  end if;

  return jsonb_build_object(
    'order_id', v_order.id, 'order_number', v_order.order_number,
    'subtotal', v_subtotal, 'delivery_fee', v_fee, 'discount', v_discount,
    'total', v_subtotal + v_fee - v_discount, 'distance_km', v_dist);
end $function$;

revoke execute on function public.place_order(uuid, jsonb, text, double precision, double precision, text, text, text, text) from public, anon;
grant  execute on function public.place_order(uuid, jsonb, text, double precision, double precision, text, text, text, text) to authenticated;
