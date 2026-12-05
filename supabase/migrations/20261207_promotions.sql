-- =====================================================================
-- แอป Delivery เฟส 3: โค้ดส่วนลด / โปรโมชัน
--   A. ตาราง promotions + promotion_redemptions
--   B. ตรวจโค้ด (check_promo) — ใช้ทั้งหน้าตะกร้า (พรีวิว) และใน place_order
--   C. place_order รับ p_promo_code → orders.discount / orders.promo_code
--      total_price = ค่าอาหาร + ค่าส่ง − ส่วนลด (= ยอดที่ต้องเก็บเงินจริง)
--      delivery_fee ไม่เปลี่ยน (ค่ารอบไรเดอร์คิดเหมือนเดิม แม้เป็นโค้ดส่งฟรี)
-- =====================================================================

-- ---------- A. ตาราง ----------
create table if not exists public.promotions (
  id                  uuid primary key default gen_random_uuid(),
  code                text not null unique check (code ~ '^[A-Z0-9]{3,20}$'),
  title               text not null check (char_length(btrim(title)) between 1 and 80),
  description         text check (description is null or char_length(description) <= 300),
  -- fixed = ลดเป็นบาท / percent = ลดเป็น % (จำกัดด้วย max_discount) / free_delivery = ลดค่าส่ง (value 0 = ส่งฟรีทั้งหมด, >0 = ลดค่าส่งสูงสุด value บาท)
  discount_type       text not null check (discount_type in ('fixed', 'percent', 'free_delivery')),
  discount_value      integer not null default 0 check (discount_value >= 0),
  max_discount        integer check (max_discount is null or max_discount > 0),
  min_order           integer not null default 0 check (min_order >= 0),
  store_id            uuid references public.stores(id) on delete cascade, -- null = ใช้ได้ทุกร้าน
  starts_at           timestamptz,
  ends_at             timestamptz,
  usage_limit         integer check (usage_limit is null or usage_limit > 0),          -- ใช้ได้ทั้งหมดกี่ครั้ง (null = ไม่จำกัด)
  per_customer_limit  integer check (per_customer_limit is null or per_customer_limit > 0), -- ต่อคน (null = ไม่จำกัด)
  is_active           boolean not null default true,
  is_public           boolean not null default true, -- true = โชว์ในหน้าโปรโมชันของแอป / false = โค้ดลับ ต้องรู้โค้ดเอง
  created_at          timestamptz not null default now(),
  check (discount_type <> 'percent' or discount_value between 1 and 100),
  check (discount_type <> 'fixed' or discount_value > 0),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);
create index if not exists promotions_store_idx on public.promotions (store_id);

create table if not exists public.promotion_redemptions (
  id            uuid primary key default gen_random_uuid(),
  promotion_id  uuid not null references public.promotions(id) on delete cascade,
  order_id      uuid not null unique references public.orders(id) on delete cascade,
  customer_id   uuid not null references public.customers(id) on delete cascade,
  discount      integer not null check (discount >= 0),
  created_at    timestamptz not null default now()
);
create index if not exists promotion_redemptions_promo_idx    on public.promotion_redemptions (promotion_id);
create index if not exists promotion_redemptions_customer_idx on public.promotion_redemptions (customer_id);

alter table public.orders add column if not exists discount   integer not null default 0 check (discount >= 0);
alter table public.orders add column if not exists promo_code text;

alter table public.promotions            enable row level security;
alter table public.promotion_redemptions enable row level security;

-- ลูกค้า/คนทั่วไปเห็นเฉพาะโปรที่เปิดโชว์และยังไม่หมดเวลา — โค้ดลับตรวจผ่าน check_promo() เท่านั้น
create policy "Public read active promotions" on public.promotions for select to anon, authenticated
  using (is_active and is_public and (ends_at is null or ends_at > now()));
create policy "Admins manage promotions" on public.promotions for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "Read promotion_redemptions" on public.promotion_redemptions for select to authenticated
  using (customer_id = (select auth.uid()) or (select public.is_staff()));

-- ---------- B. ตรวจโค้ด ----------
-- คืน { ok, discount, promotion_id, code, title } หรือ { ok:false, error }
-- p_lock = true → ล็อกแถวโปรกันใช้เกินโควตาตอนสั่งพร้อมกัน (ใช้ใน place_order)
create or replace function public._eval_promo(
  p_code text, p_store_id uuid, p_customer uuid, p_subtotal int, p_fee int, p_lock boolean default false
) returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_promo  public.promotions%rowtype;
  v_used   int;
  v_disc   int;
begin
  if p_lock then
    select * into v_promo from public.promotions where code = upper(btrim(p_code)) for update;
  else
    select * into v_promo from public.promotions where code = upper(btrim(p_code));
  end if;
  if not found or not v_promo.is_active then return jsonb_build_object('ok', false, 'error', 'PROMO_NOT_FOUND'); end if;
  if v_promo.starts_at is not null and now() < v_promo.starts_at then return jsonb_build_object('ok', false, 'error', 'PROMO_NOT_STARTED'); end if;
  if v_promo.ends_at is not null and now() >= v_promo.ends_at then return jsonb_build_object('ok', false, 'error', 'PROMO_EXPIRED'); end if;
  if v_promo.store_id is not null and v_promo.store_id <> p_store_id then return jsonb_build_object('ok', false, 'error', 'PROMO_WRONG_STORE'); end if;
  if p_subtotal < v_promo.min_order then
    return jsonb_build_object('ok', false, 'error', 'PROMO_MIN_ORDER', 'min_order', v_promo.min_order);
  end if;

  -- นับเฉพาะออเดอร์ที่ไม่ถูกยกเลิก
  if v_promo.usage_limit is not null then
    select count(*) into v_used from public.promotion_redemptions r
    join public.orders o on o.id = r.order_id
    where r.promotion_id = v_promo.id and o.is_deleted is not true;
    if v_used >= v_promo.usage_limit then return jsonb_build_object('ok', false, 'error', 'PROMO_USED_UP'); end if;
  end if;
  if v_promo.per_customer_limit is not null and p_customer is not null then
    select count(*) into v_used from public.promotion_redemptions r
    join public.orders o on o.id = r.order_id
    where r.promotion_id = v_promo.id and r.customer_id = p_customer and o.is_deleted is not true;
    if v_used >= v_promo.per_customer_limit then return jsonb_build_object('ok', false, 'error', 'PROMO_ALREADY_USED'); end if;
  end if;

  v_disc := case v_promo.discount_type
    when 'fixed'   then least(v_promo.discount_value, p_subtotal)
    when 'percent' then least(floor(p_subtotal * v_promo.discount_value / 100.0)::int, coalesce(v_promo.max_discount, p_subtotal), p_subtotal)
    else least(p_fee, case when v_promo.discount_value > 0 then v_promo.discount_value else p_fee end)
  end;

  return jsonb_build_object('ok', true, 'discount', greatest(v_disc, 0), 'promotion_id', v_promo.id,
                            'code', v_promo.code, 'title', v_promo.title, 'discount_type', v_promo.discount_type);
end $$;
revoke execute on function public._eval_promo(text, uuid, uuid, int, int, boolean) from public, anon, authenticated;

-- หน้าตะกร้าเรียกเพื่อพรีวิวส่วนลด (ยอดจริงคำนวณใหม่ใน place_order)
create or replace function public.check_promo(p_code text, p_store_id uuid, p_subtotal int, p_delivery_fee int)
returns jsonb
language sql
security definer
set search_path to 'public'
as $$
  select public._eval_promo(p_code, p_store_id, auth.uid(), greatest(coalesce(p_subtotal, 0), 0), greatest(coalesce(p_delivery_fee, 0), 0), false);
$$;
revoke execute on function public.check_promo(text, uuid, int, int) from public, anon;
grant  execute on function public.check_promo(text, uuid, int, int) to authenticated;

-- ---------- C. place_order + โค้ดส่วนลด ----------
-- เพิ่มพารามิเตอร์ → ต้องลบเวอร์ชัน 8 พารามิเตอร์ก่อน (ไม่งั้นจะมี 2 ฟังก์ชันชื่อซ้ำ)
drop function if exists public.place_order(uuid, jsonb, text, double precision, double precision, text, text, text);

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
    select * into v_menu from public.store_menus
    where id = (v_item->>'menu_id')::uuid and store_id = p_store_id and is_available;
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

    v_subtotal  := v_subtotal + (v_menu.price + v_opt_price) * v_qty;
    v_menu_text := v_menu_text || case when v_menu_text = '' then '' else E'\n' end
                   || v_menu.name || ' x' || v_qty
                   || coalesce(' [' || v_opt_text || ']', '')
                   || coalesce(' (' || v_note || ')', '');
    if coalesce(v_menu.category, '') ~ '(น้ำ|เครื่องดื่ม)' then v_has_drink := true; end if;

    v_lines := v_lines || jsonb_build_object(
      'menu_id', v_menu.id, 'name', v_menu.name, 'unit_price', v_menu.price + v_opt_price,
      'qty', v_qty, 'note', v_note, 'options', v_opt_json);
  end loop;

  if v_subtotal < v_store.min_order_amount then raise exception 'BELOW_MIN_ORDER'; end if;

  -- โค้ดส่วนลด (ล็อกแถวโปรกันใช้เกินโควตา)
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
    insert into public.order_items (order_id, store_menu_id, name, unit_price, quantity, note, options)
    values (v_order.id, (v_line->>'menu_id')::uuid, v_line->>'name', (v_line->>'unit_price')::int,
            (v_line->>'qty')::int, v_line->>'note', v_line->'options');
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

-- แอดมินดูว่าแต่ละโปรถูกใช้ไปกี่ครั้ง / ลดไปเท่าไร (ไม่นับออเดอร์ที่ยกเลิก)
create or replace function public.promotion_stats()
returns table (promotion_id uuid, used int, total_discount int)
language sql
stable
security definer
set search_path to 'public'
as $$
  select r.promotion_id, count(*)::int, coalesce(sum(r.discount), 0)::int
  from public.promotion_redemptions r
  join public.orders o on o.id = r.order_id
  where o.is_deleted is not true and (select public.is_admin())
  group by r.promotion_id;
$$;
revoke execute on function public.promotion_stats() from public, anon;
grant  execute on function public.promotion_stats() to authenticated;
