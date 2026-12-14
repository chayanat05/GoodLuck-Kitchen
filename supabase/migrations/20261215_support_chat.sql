-- =====================================================================
-- แชทลูกค้า ↔ แอดมิน (แอป Delivery ↔ หน้า /app-admin)
--   A. support_threads  — 1 ห้องต่อลูกค้า 1 คน (เก็บข้อความล่าสุด + จำนวนที่ยังไม่อ่าน)
--   B. support_messages — ข้อความ (แนบออเดอร์ได้)
--   C. RPC: send_support_message (ลูกค้า), admin_send_support_message (แอดมิน),
--           mark_support_read (ทั้งสองฝั่ง) — เขียนตารางตรง ๆ ไม่ได้ ต้องผ่าน RPC
--   D. Realtime
-- ลูกค้าที่ถูกระงับยังทักได้ (เผื่อขอปลดระงับ)
-- =====================================================================

-- ---------- A. ห้องแชท ----------
create table if not exists public.support_threads (
  customer_id     uuid primary key references public.customers(id) on delete cascade,
  created_at      timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  last_preview    text,
  last_sender     text check (last_sender in ('customer', 'admin')),
  customer_unread integer not null default 0,  -- ข้อความจากแอดมินที่ลูกค้ายังไม่อ่าน
  admin_unread    integer not null default 0   -- ข้อความจากลูกค้าที่แอดมินยังไม่อ่าน
);
create index if not exists support_threads_last_idx on public.support_threads (last_message_at desc);

-- ---------- B. ข้อความ ----------
create table if not exists public.support_messages (
  id           uuid primary key default gen_random_uuid(),
  thread_id    uuid not null references public.support_threads(customer_id) on delete cascade,
  sender       text not null check (sender in ('customer', 'admin')),
  sender_id    uuid,
  sender_name  text,
  body         text not null check (char_length(btrim(body)) between 1 and 2000),
  order_id     uuid references public.orders(id) on delete set null,
  order_number text,  -- เก็บไว้แสดง แม้ร้านจะลบออเดอร์ไปแล้ว
  created_at   timestamptz not null default now()
);
create index if not exists support_messages_thread_idx on public.support_messages (thread_id, created_at);
create index if not exists support_messages_order_idx on public.support_messages (order_id) where order_id is not null;

alter table public.support_threads  enable row level security;
alter table public.support_messages enable row level security;

drop policy if exists "Support thread read" on public.support_threads;
create policy "Support thread read" on public.support_threads
  for select to authenticated
  using (customer_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists "Support message read" on public.support_messages;
create policy "Support message read" on public.support_messages
  for select to authenticated
  using (thread_id = (select auth.uid()) or (select public.is_admin()));

-- ไม่มี policy insert/update/delete → ต้องผ่าน RPC ด้านล่าง
revoke insert, update, delete on public.support_threads, public.support_messages from anon, authenticated;
grant  select on public.support_threads, public.support_messages to authenticated;

-- ---------- C1. ลูกค้าส่งข้อความ ----------
create or replace function public.send_support_message(p_body text, p_order_id uuid default null)
returns public.support_messages
language plpgsql security definer set search_path = public as $$
declare
  v_uid     uuid := auth.uid();
  v_body    text := btrim(coalesce(p_body, ''));
  v_name    text;
  v_order_n text;
  v_msg     public.support_messages;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select display_name into v_name from public.customers where id = v_uid;
  if not found then raise exception 'NOT_CUSTOMER'; end if;
  if char_length(v_body) = 0 then raise exception 'EMPTY_MESSAGE'; end if;
  if char_length(v_body) > 2000 then raise exception 'MESSAGE_TOO_LONG'; end if;

  -- กันสแปม: ไม่เกิน 20 ข้อความต่อ 5 นาที
  if (select count(*) from public.support_messages
      where thread_id = v_uid and sender = 'customer' and created_at > now() - interval '5 minutes') >= 20 then
    raise exception 'TOO_MANY_MESSAGES';
  end if;

  if p_order_id is not null then
    select order_number into v_order_n from public.orders where id = p_order_id and customer_id = v_uid;
    if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  end if;

  insert into public.support_threads (customer_id) values (v_uid) on conflict (customer_id) do nothing;

  insert into public.support_messages (thread_id, sender, sender_id, sender_name, body, order_id, order_number)
  values (v_uid, 'customer', v_uid, v_name, v_body, p_order_id, v_order_n)
  returning * into v_msg;

  update public.support_threads
  set last_message_at = v_msg.created_at,
      last_preview    = left(v_body, 120),
      last_sender     = 'customer',
      admin_unread    = admin_unread + 1
  where customer_id = v_uid;

  return v_msg;
end $$;
revoke execute on function public.send_support_message(text, uuid) from public, anon;
grant  execute on function public.send_support_message(text, uuid) to authenticated;

-- ---------- C2. แอดมินตอบ ----------
create or replace function public.admin_send_support_message(p_customer_id uuid, p_body text)
returns public.support_messages
language plpgsql security definer set search_path = public as $$
declare
  v_uid  uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''));
  v_name text;
  v_msg  public.support_messages;
begin
  if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
  if char_length(v_body) = 0 then raise exception 'EMPTY_MESSAGE'; end if;
  if char_length(v_body) > 2000 then raise exception 'MESSAGE_TOO_LONG'; end if;
  if not exists (select 1 from public.customers where id = p_customer_id) then raise exception 'NOT_CUSTOMER'; end if;

  select coalesce(nullif(btrim(username), ''), 'แอดมิน')
    into v_name from public.profiles where id = v_uid;

  insert into public.support_threads (customer_id) values (p_customer_id) on conflict (customer_id) do nothing;

  insert into public.support_messages (thread_id, sender, sender_id, sender_name, body)
  values (p_customer_id, 'admin', v_uid, v_name, v_body)
  returning * into v_msg;

  -- แอดมินตอบแล้ว = อ่านฝั่งลูกค้าครบแล้ว
  update public.support_threads
  set last_message_at = v_msg.created_at,
      last_preview    = left(v_body, 120),
      last_sender     = 'admin',
      customer_unread = customer_unread + 1,
      admin_unread    = 0
  where customer_id = p_customer_id;

  return v_msg;
end $$;
revoke execute on function public.admin_send_support_message(uuid, text) from public, anon;
grant  execute on function public.admin_send_support_message(uuid, text) to authenticated;

-- ---------- C3. อ่านแล้ว ----------
-- ลูกค้า: เรียกแบบไม่ใส่ค่า / แอดมิน: ใส่ customer_id ของห้อง
create or replace function public.mark_support_read(p_customer_id uuid default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_customer_id is null then
    update public.support_threads set customer_unread = 0
    where customer_id = auth.uid() and customer_unread <> 0;
  else
    if not public.is_admin() then raise exception 'NOT_ADMIN'; end if;
    update public.support_threads set admin_unread = 0
    where customer_id = p_customer_id and admin_unread <> 0;
  end if;
end $$;
revoke execute on function public.mark_support_read(uuid) from public, anon;
grant  execute on function public.mark_support_read(uuid) to authenticated;

-- ---------- D. Realtime (สิทธิ์อ่านยังตาม RLS) ----------
do $$
begin
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'support_threads') then
    alter publication supabase_realtime add table public.support_threads;
  end if;
  if not exists (select 1 from pg_publication_tables
                 where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'support_messages') then
    alter publication supabase_realtime add table public.support_messages;
  end if;
end $$;
