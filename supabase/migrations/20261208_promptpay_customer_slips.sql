-- =====================================================================
-- แอป Delivery เฟส 4: จ่ายด้วย PromptPay QR + ลูกค้าแนบสลิปเอง
--   A. stores.promptpay_id / promptpay_name — เลขพร้อมเพย์ของร้าน (แอปสร้าง QR พร้อมยอดเงินให้)
--   B. attach_customer_slip() — ลูกค้าแนบสลิปเข้าออเดอร์ของตัวเอง
--      ใช้คอลัมน์เดิม orders.slip_image / slip_status → สลิปไปโผล่ที่หน้า /slips และการ์ดบนบอร์ดเหมือนเดิม
--      ไฟล์อัปโหลดผ่าน API ของระบบครัว (/api/customer/slip) ไปที่ R2 ส่วนตัว: private/slips/customer/<uid>/...
-- =====================================================================

-- ---------- A. เลขพร้อมเพย์ของร้าน ----------
-- เบอร์มือถือ 10 หลัก / เลขบัตรประชาชน-เลขผู้เสียภาษี 13 หลัก / e-Wallet 15 หลัก
alter table public.stores add column if not exists promptpay_id   text check (promptpay_id is null or promptpay_id ~ '^([0-9]{10}|[0-9]{13}|[0-9]{15})$');
alter table public.stores add column if not exists promptpay_name text check (promptpay_name is null or char_length(promptpay_name) <= 80);

-- ---------- B. ลูกค้าแนบสลิป ----------
create or replace function public.attach_customer_slip(p_order_id uuid, p_key text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid   uuid := auth.uid();
  v_order public.orders%rowtype;
  v_slips text[];
begin
  select * into v_order from public.orders where id = p_order_id and customer_id = v_uid for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if v_order.payment_method <> 'โอน' then raise exception 'NOT_TRANSFER_ORDER'; end if;
  if v_order.is_deleted then raise exception 'ORDER_CANCELLED'; end if;
  if v_order.slip_status = 'ผ่าน' then raise exception 'SLIP_ALREADY_APPROVED'; end if;

  -- รับเฉพาะไฟล์ที่ API ของระบบครัวอัปโหลดให้ลูกค้าคนนี้เท่านั้น
  if p_key !~ ('^private/slips/customer/' || v_uid::text || '/[0-9]{4}/[0-9]{2}/[0-9a-f-]{36}\.(webp|jpg|png)$') then
    raise exception 'INVALID_SLIP_KEY';
  end if;

  v_slips := array_remove(string_to_array(coalesce(v_order.slip_image, ''), ','), '');
  if cardinality(v_slips) >= 5 then raise exception 'TOO_MANY_SLIPS'; end if;
  if p_key = any(v_slips) then return jsonb_build_object('slip_image', v_order.slip_image); end if;

  update public.orders
  set slip_image  = array_to_string(v_slips || p_key, ','),
      slip_status = 'รอตรวจ'  -- ส่งใหม่หลังถูกตีกลับ → กลับไปรอตรวจ
  where id = v_order.id
  returning slip_image into v_order.slip_image;

  return jsonb_build_object('slip_image', v_order.slip_image);
end $$;
revoke execute on function public.attach_customer_slip(uuid, text) from public, anon;
grant  execute on function public.attach_customer_slip(uuid, text) to authenticated;
