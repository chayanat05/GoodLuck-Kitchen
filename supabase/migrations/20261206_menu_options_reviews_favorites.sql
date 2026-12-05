-- =====================================================================
-- แอป Delivery เฟส 2
--   A. ตัวเลือกเมนู (เช่น ระดับความเผ็ด / เพิ่มไข่ดาว +10)
--      กลุ่มตัวเลือกผูกกับร้าน แล้วเลือกได้ว่าใช้กับเมนูไหน (ใช้ซ้ำหลายเมนูได้)
--   B. place_order รับ option_ids + คิดราคาตัวเลือกที่ DB
--   C. ให้คะแนนร้าน (1 ออเดอร์ = 1 คะแนน) + ค่าเฉลี่ยเก็บไว้ที่ stores
--   D. ร้านโปรดของลูกค้า
-- =====================================================================

-- ---------- A. ตัวเลือกเมนู ----------
create table if not exists public.menu_option_groups (
  id          uuid primary key default gen_random_uuid(),
  store_id    uuid not null references public.stores(id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 60),
  min_select  integer not null default 0 check (min_select >= 0),
  max_select  integer not null default 1 check (max_select >= 1),
  sort_index  integer not null default 0,
  created_at  timestamptz not null default now(),
  check (min_select <= max_select)
);
create index if not exists menu_option_groups_store_idx on public.menu_option_groups (store_id);

create table if not exists public.menu_options (
  id            uuid primary key default gen_random_uuid(),
  group_id      uuid not null references public.menu_option_groups(id) on delete cascade,
  name          text not null check (char_length(btrim(name)) between 1 and 60),
  price         integer not null default 0 check (price between 0 and 10000),
  is_available  boolean not null default true,
  sort_index    integer not null default 0
);
create index if not exists menu_options_group_idx on public.menu_options (group_id);

create table if not exists public.store_menu_option_groups (
  menu_id     uuid not null references public.store_menus(id) on delete cascade,
  group_id    uuid not null references public.menu_option_groups(id) on delete cascade,
  sort_index  integer not null default 0,
  primary key (menu_id, group_id)
);
create index if not exists store_menu_option_groups_group_idx on public.store_menu_option_groups (group_id);

alter table public.menu_option_groups       enable row level security;
alter table public.menu_options             enable row level security;
alter table public.store_menu_option_groups enable row level security;

create policy "Public read menu_option_groups" on public.menu_option_groups for select to anon, authenticated using (true);
create policy "Admins manage menu_option_groups" on public.menu_option_groups for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Public read menu_options" on public.menu_options for select to anon, authenticated using (true);
create policy "Admins manage menu_options" on public.menu_options for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "Public read store_menu_option_groups" on public.store_menu_option_groups for select to anon, authenticated using (true);
create policy "Admins manage store_menu_option_groups" on public.store_menu_option_groups for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- ตัวเลือกที่ลูกค้าเลือก (เก็บชื่อ/ราคา ณ ตอนสั่ง): [{"id":uuid,"group":"ระดับเผ็ด","name":"เผ็ดมาก","price":0}, ...]
alter table public.order_items add column if not exists options jsonb not null default '[]'::jsonb;

-- ---------- B. place_order รองรับตัวเลือก ----------
-- p_items: [{ "menu_id": uuid, "qty": int, "note": text, "option_ids": [uuid, ...] }]
-- unit_price ใน order_items = ราคาเมนู + ราคาตัวเลือก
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

    -- option_ids (ไม่ส่งมา = ไม่เลือก)
    if jsonb_typeof(v_item->'option_ids') = 'array' then
      select coalesce(array_agg(distinct x::uuid), '{}') into v_opt_ids
      from jsonb_array_elements_text(v_item->'option_ids') x;
    else
      v_opt_ids := '{}';
    end if;
    if cardinality(v_opt_ids) > 20 then raise exception 'INVALID_OPTIONS'; end if;

    -- ทุกตัวเลือกต้องมีขาย และอยู่ในกลุ่มที่ผูกกับเมนูนี้
    select count(*) into v_bad
    from unnest(v_opt_ids) oid
    where not exists (
      select 1 from public.menu_options o
      join public.store_menu_option_groups l on l.group_id = o.group_id and l.menu_id = v_menu.id
      where o.id = oid and o.is_available);
    if v_bad > 0 then raise exception 'OPTION_UNAVAILABLE:%', v_menu.name; end if;

    -- จำนวนที่เลือกต่อกลุ่มต้องอยู่ระหว่าง min..max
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

  for v_line in select * from jsonb_array_elements(v_lines) loop
    insert into public.order_items (order_id, store_menu_id, name, unit_price, quantity, note, options)
    values (v_order.id, (v_line->>'menu_id')::uuid, v_line->>'name', (v_line->>'unit_price')::int,
            (v_line->>'qty')::int, v_line->>'note', v_line->'options');
  end loop;

  return jsonb_build_object(
    'order_id', v_order.id, 'order_number', v_order.order_number,
    'subtotal', v_subtotal, 'delivery_fee', v_fee,
    'total', v_subtotal + v_fee, 'distance_km', v_dist);
end $function$;

revoke execute on function public.place_order(uuid, jsonb, text, double precision, double precision, text, text, text) from public, anon;
grant  execute on function public.place_order(uuid, jsonb, text, double precision, double precision, text, text, text) to authenticated;

-- ---------- C. ให้คะแนนร้าน ----------
alter table public.stores add column if not exists rating_avg   numeric(2,1);
alter table public.stores add column if not exists rating_count integer not null default 0;

create table if not exists public.store_reviews (
  order_id     uuid primary key references public.orders(id) on delete cascade,
  store_id     uuid not null references public.stores(id) on delete cascade,
  customer_id  uuid not null references public.customers(id) on delete cascade,
  rating       smallint not null check (rating between 1 and 5),
  comment      text check (comment is null or char_length(comment) <= 500),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists store_reviews_store_idx    on public.store_reviews (store_id);
create index if not exists store_reviews_customer_idx on public.store_reviews (customer_id);

alter table public.store_reviews enable row level security;
-- ลูกค้าเห็นของตัวเอง / พนักงานเห็นทั้งหมด — เขียนผ่าน rate_order() เท่านั้น
create policy "Read store_reviews" on public.store_reviews for select to authenticated
  using (customer_id = (select auth.uid()) or (select public.is_staff()));
create policy "Admins delete store_reviews" on public.store_reviews for delete to authenticated
  using ((select public.is_admin()));

create or replace function public.rate_order(p_order_id uuid, p_rating int, p_comment text default null)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_order public.orders%rowtype;
begin
  if p_rating is null or p_rating not between 1 and 5 then raise exception 'INVALID_RATING'; end if;
  select * into v_order from public.orders where id = p_order_id and customer_id = auth.uid();
  if not found or v_order.store_id is null then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.status <> 'ส่งแล้ว/เสร็จ' then raise exception 'ORDER_NOT_DELIVERED'; end if;

  insert into public.store_reviews (order_id, store_id, customer_id, rating, comment)
  values (v_order.id, v_order.store_id, v_order.customer_id, p_rating, nullif(btrim(left(p_comment, 500)), ''))
  on conflict (order_id) do update
    set rating = excluded.rating, comment = excluded.comment, updated_at = now();
end $$;
revoke execute on function public.rate_order(uuid, int, text) from public, anon;
grant  execute on function public.rate_order(uuid, int, text) to authenticated;

-- อัปเดตค่าเฉลี่ยที่ stores ทุกครั้งที่คะแนนเปลี่ยน
create or replace function public.refresh_store_rating() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare
  v_store uuid := coalesce(new.store_id, old.store_id);
begin
  update public.stores s
  set rating_avg   = r.avg_rating,
      rating_count = r.cnt
  from (select round(avg(rating)::numeric, 1) as avg_rating, count(*)::int as cnt
        from public.store_reviews where store_id = v_store) r
  where s.id = v_store;
  return null;
end $$;
revoke execute on function public.refresh_store_rating() from public, anon, authenticated;

drop trigger if exists store_reviews_refresh_rating on public.store_reviews;
create trigger store_reviews_refresh_rating
after insert or update or delete on public.store_reviews
for each row execute function public.refresh_store_rating();

-- ---------- D. ร้านโปรด ----------
create table if not exists public.customer_favorites (
  customer_id  uuid not null default auth.uid() references public.customers(id) on delete cascade,
  store_id     uuid not null references public.stores(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (customer_id, store_id)
);
create index if not exists customer_favorites_store_idx on public.customer_favorites (store_id);

alter table public.customer_favorites enable row level security;
create policy "Customer manage own favorites" on public.customer_favorites for all to authenticated
  using (customer_id = (select auth.uid())) with check (customer_id = (select auth.uid()));
