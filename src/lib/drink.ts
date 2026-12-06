// เดาว่าเมนูในออเดอร์มีเครื่องดื่มไหม — ใช้แค่ช่วยเปิดปุ่ม "มีน้ำ" ให้อัตโนมัติ พนักงานแก้เองได้เสมอ
// รายการคำเก็บใน store_settings.drink_words (แก้ได้ที่หน้า /setting → "คำตรวจจับเมนูน้ำ")
// ค่าด้านล่างคือค่าเริ่มต้น ใช้ตอนยังโหลดไม่เสร็จ / ยังไม่เคยตั้ง / คอลัมน์ยังไม่มี

export interface DrinkWords {
  /** คำที่แปลว่ามีน้ำ เช่น "ชา", "โค้ก" */
  drink: string[];
  /** คำที่มี "น้ำ"/"ชา" แต่เป็นอาหาร เช่น "น้ำปลา", "ชาม" — ตัดทิ้งก่อนค้นหา */
  notDrink: string[];
}

export const DEFAULT_DRINK_WORDS: DrinkWords = {
  drink: [
    "ชา", "กาแฟ", "โกโก้", "โค้ก", "โค๊ก", "เป๊ปซี่", "สไปรท์", "แฟนต้า", "นม", "โอเลี้ยง", "โซดา", "ปั่น",
    "สมูทตี้", "ชูก้า", "ชูการ์", "ฮาวาย", "ไข่มุก", "ลาเต้", "มัทฉะ", "อเมริกาโน่", "เอสเพรสโซ่",
    "คาปูชิโน่", "มอคค่า", "น้ำ", "นํ้า", "แก้ว", "เเก้ว", "ขวด",
  ],
  notDrink: [
    "น้ำปลา", "น้ำตก", "น้ำมัน", "น้ำซุป", "น้ำจิ้ม", "ผัดน้ำ", "น้ำพริก", "น้ำแกง", "น้ำราด", "น้ำยำ",
    "น้ำเงี้ยว", "น้ำใส", "น้ำข้น", "เตี๋ยวน้ำ", "หมี่น้ำ", "เส้นเล็กน้ำ", "เส้นใหญ่น้ำ", "ฉ่ำน้ำ",
    "ขนมจีน", "ขนมปัง", "ชาม",
  ],
};

/** ตัดช่องว่าง ตัดคำว่าง ตัดคำซ้ำ */
export function cleanWordList(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const w of v) {
    if (typeof w !== "string") continue;
    const t = w.trim();
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

/** แปลงค่าจากฐานข้อมูล → DrinkWords หรือ null ถ้ารูปแบบไม่ถูก */
export function normalizeDrinkWords(v: unknown): DrinkWords | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as { drink?: unknown; not_drink?: unknown; notDrink?: unknown };
  if (!Array.isArray(o.drink)) return null;
  return {
    drink: cleanWordList(o.drink),
    notDrink: cleanWordList(o.not_drink ?? o.notDrink),
  };
}

/** รูปแบบที่เก็บลงฐานข้อมูล */
export function toDbDrinkWords(w: DrinkWords) {
  return { drink: cleanWordList(w.drink), not_drink: cleanWordList(w.notDrink) };
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** คำยาวก่อน เพื่อให้ "น้ำปลา" ถูกตัดทั้งคำ ไม่ใช่เหลือ "ปลา" */
function buildRe(words: string[], flags: string): RegExp | null {
  const list = cleanWordList(words).sort((a, b) => b.length - a.length).map(escapeRe);
  return list.length ? new RegExp(`(${list.join("|")})`, flags) : null;
}

const cache = new WeakMap<DrinkWords, { drink: RegExp | null; notDrink: RegExp | null }>();
function compiled(words: DrinkWords) {
  let c = cache.get(words);
  if (!c) {
    c = { drink: buildRe(words.drink, "i"), notDrink: buildRe(words.notDrink, "gi") };
    cache.set(words, c);
  }
  return c;
}

/** คืนคำที่ทำให้คิดว่ามีน้ำ (เช่น "ชา") หรือ null ถ้าไม่เจอ */
export function detectDrink(menu: string | null | undefined, words: DrinkWords = DEFAULT_DRINK_WORDS): string | null {
  const { drink, notDrink } = compiled(words);
  if (!drink) return null;
  let text = String(menu ?? "");
  if (notDrink) text = text.replace(notDrink, " ");
  const m = text.match(drink);
  return m ? m[1] : null;
}
