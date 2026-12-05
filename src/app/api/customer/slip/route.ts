import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { putR2Object, r2Configured } from "@/lib/r2";
import { bearerToken } from "@/lib/serverAuth";
import { PRIVATE_PREFIX } from "@/lib/media";

/**
 * ลูกค้าในแอป Delivery (คนละโดเมน) แนบสลิปโอนเงินเข้าออเดอร์ของตัวเอง
 * 1) ตรวจ token ลูกค้า  2) อัปโหลดเข้า R2 ส่วนตัว private/slips/customer/<uid>/...
 * 3) เรียก attach_customer_slip() ด้วย token ลูกค้า — DB ตรวจว่าเป็นออเดอร์ของคนนี้จริง
 */
const TYPES: Record<string, string> = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png" };
const MAX_BYTES = 4 * 1024 * 1024;

// โดเมนแอปลูกค้าที่เรียก API นี้ได้ (ตอน dev อนุญาตพอร์ต 3001 ในเครื่อง/วง Wi-Fi)
function allowedOrigin(origin: string | null): string | null {
  if (!origin) return null;
  const prod = (process.env.NEXT_PUBLIC_DELIVERY_APP_URL || "").replace(/\/+$/, "");
  if (prod && origin === prod) return origin;
  if (process.env.NODE_ENV !== "production" && /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+):3001$/.test(origin)) return origin;
  return null;
}

function cors(req: Request): Record<string, string> {
  const origin = allowedOrigin(req.headers.get("origin"));
  return origin
    ? {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "authorization, content-type",
        "Access-Control-Max-Age": "86400",
        Vary: "Origin",
      }
    : { Vary: "Origin" };
}

const reply = (req: Request, body: object, status = 200) => NextResponse.json(body, { status, headers: cors(req) });

export function OPTIONS(req: Request) {
  return new NextResponse(null, { status: 204, headers: cors(req) });
}

const DB_ERRORS: Record<string, string> = {
  ORDER_NOT_FOUND: "ไม่พบออเดอร์นี้",
  NOT_TRANSFER_ORDER: "ออเดอร์นี้ไม่ได้เลือกจ่ายแบบโอน",
  ORDER_CANCELLED: "ออเดอร์นี้ถูกยกเลิกแล้ว",
  SLIP_ALREADY_APPROVED: "ร้านตรวจสลิปผ่านแล้ว ไม่ต้องส่งเพิ่ม",
  TOO_MANY_SLIPS: "แนบสลิปได้ไม่เกิน 5 รูป",
};

export async function POST(req: Request) {
  const token = bearerToken(req);
  if (!token) return reply(req, { success: false, error: "กรุณาเข้าสู่ระบบ" }, 401);

  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: userData, error: userErr } = await sb.auth.getUser(token);
  if (userErr || !userData.user) return reply(req, { success: false, error: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" }, 401);
  const uid = userData.user.id;

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const orderId = String(form?.get("order_id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return reply(req, { success: false, error: "ไม่พบออเดอร์" }, 400);
  if (!(file instanceof File)) return reply(req, { success: false, error: "ไม่พบไฟล์" }, 400);
  const ext = TYPES[file.type];
  if (!ext) return reply(req, { success: false, error: "รองรับเฉพาะรูป JPG / PNG / WebP" }, 400);
  if (file.size > MAX_BYTES) return reply(req, { success: false, error: "ไฟล์ใหญ่เกินไป" }, 400);

  // ตรวจออเดอร์ก่อนอัปโหลด (RLS: ลูกค้าเห็นเฉพาะออเดอร์ตัวเอง) — กันไฟล์ขยะใน R2
  const { data: order } = await sb.from("orders").select("id, payment_method, is_deleted, slip_status").eq("id", orderId).maybeSingle();
  if (!order) return reply(req, { success: false, error: DB_ERRORS.ORDER_NOT_FOUND }, 404);
  if (order.payment_method !== "โอน") return reply(req, { success: false, error: DB_ERRORS.NOT_TRANSFER_ORDER }, 400);
  if (order.is_deleted) return reply(req, { success: false, error: DB_ERRORS.ORDER_CANCELLED }, 400);
  if (order.slip_status === "ผ่าน") return reply(req, { success: false, error: DB_ERRORS.SLIP_ALREADY_APPROVED }, 400);

  if (!r2Configured("private")) return reply(req, { success: false, error: "เซิร์ฟเวอร์ยังไม่ได้ตั้งค่า R2" }, 500);
  const now = new Date();
  const ym = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  const objectKey = `slips/customer/${uid}/${ym}/${crypto.randomUUID()}.${ext}`;
  try {
    await putR2Object("private", objectKey, new Uint8Array(await file.arrayBuffer()), file.type);
  } catch (e) {
    console.error("R2 upload failed", e);
    return reply(req, { success: false, error: "อัปโหลดสลิปไม่สำเร็จ" }, 500);
  }

  const key = PRIVATE_PREFIX + objectKey;
  const { data, error } = await sb.rpc("attach_customer_slip", { p_order_id: orderId, p_key: key });
  if (error) {
    const code = Object.keys(DB_ERRORS).find((k) => error.message.includes(k));
    return reply(req, { success: false, error: code ? DB_ERRORS[code] : "แนบสลิปไม่สำเร็จ" }, 400);
  }
  return reply(req, { success: true, key, slip_image: (data as { slip_image: string }).slip_image });
}
