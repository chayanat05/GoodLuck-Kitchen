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

// วิธีจับคำ: รวมทั้ง 2 รายการเป็น regex เดียว เรียงคำยาวก่อน แล้วไล่จากซ้ายไปขวา
// ตำแหน่งไหนเข้าได้หลายคำ → คำที่ยาวที่สุดชนะ เช่น
//   "ชามะนาว" (คำน้ำ) ชนะ "ชาม" (คำยกเว้น) · "น้ำปลา" (คำยกเว้น) ชนะ "น้ำ" (คำน้ำ)
// คำที่ถูกจับแล้วจะไม่ถูกนับซ้ำ ("ขนมจีน" กิน "นม" ข้างในไปด้วย)
// คำเดียวกันอยู่ทั้ง 2 รายการ → ถือว่าเป็นน้ำ
const cache = new WeakMap<DrinkWords, { re: RegExp | null; drinkSet: Set<string> }>();
function compiled(words: DrinkWords) {
  let c = cache.get(words);
  if (!c) {
    const drink = cleanWordList(words.drink);
    const all = cleanWordList([...drink, ...words.notDrink]).sort((a, b) => b.length - a.length);
    c = {
      re: all.length ? new RegExp(all.map(escapeRe).join("|"), "gi") : null,
      drinkSet: new Set(drink.map((w) => w.toLowerCase())),
    };
    cache.set(words, c);
  }
  return c;
}

/** คืนคำที่ทำให้คิดว่ามีน้ำ (เช่น "ชา") หรือ null ถ้าไม่เจอ */
export function detectDrink(menu: string | null | undefined, words: DrinkWords = DEFAULT_DRINK_WORDS): string | null {
  const { re, drinkSet } = compiled(words);
  if (!re) return null;
  for (const m of String(menu ?? "").matchAll(re)) {
    if (drinkSet.has(m[0].toLowerCase())) return m[0];
  }
  return null;
}
