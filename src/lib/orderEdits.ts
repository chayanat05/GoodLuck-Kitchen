// ✏️ จำเมนู/หมายเหตุที่ครัว "รับทราบแล้ว" ของแต่ละออเดอร์ ไว้เทียบว่าถูกแก้อะไรไปบ้าง
// เก็บใน localStorage ของเครื่องนี้ → รีเฟรช/ปิดเปิดบอร์ดแล้วป้าย "แก้ไข" ยังอยู่จนกว่าจะกดรับทราบ

export interface LineChange {
  /** null = บรรทัดที่เพิ่มเข้ามา */
  from: string | null;
  /** null = บรรทัดที่เอาออก */
  to: string | null;
}

export interface OrderEdit {
  /** เวอร์ชันล่าสุดที่ใช้คำนวณ — กดรับทราบ = รับทราบเวอร์ชันนี้ */
  menu: string;
  details: string;
  menuChanges: LineChange[];
  detailChanges: LineChange[];
}

interface Seen {
  menu: string;
  details: string;
}

interface OrderLike {
  id: string;
  menu?: string | null;
  details?: string | null;
}

const storageKey = (branchId: string) => `goodluck-order-seen:${branchId}`;
const memory = new Map<string, Record<string, Seen>>(); // สำรองเมื่อ localStorage ใช้ไม่ได้

function readSeen(branchId: string): Record<string, Seen> {
  try {
    const raw = localStorage.getItem(storageKey(branchId));
    if (raw) return JSON.parse(raw) as Record<string, Seen>;
  } catch {
    // อ่านไม่ได้ → ใช้ค่าในหน่วยความจำแทน
  }
  return memory.get(branchId) ?? {};
}

function writeSeen(branchId: string, seen: Record<string, Seen>) {
  memory.set(branchId, seen);
  try {
    localStorage.setItem(storageKey(branchId), JSON.stringify(seen));
  } catch {
    // เก็บถาวรไม่ได้ ก็ยังใช้ได้จนกว่าจะรีเฟรช
  }
}

const toLines = (text: string) => text.split("\n").map((l) => l.trim()).filter(Boolean);
// ชื่อเมนูโดยไม่สนจำนวน/ราคา: "- กะเพราหมู 1" กับ "- กะเพราหมู 2" = เมนูเดียวกัน
const lineName = (line: string) => line.replace(/[\d\s]+/g, "");

export function diffLines(before: string, after: string): LineChange[] {
  const added = toLines(after);
  const removed: string[] = [];
  for (const line of toLines(before)) {
    const i = added.indexOf(line);
    if (i >= 0) added.splice(i, 1);
    else removed.push(line);
  }

  const changes: LineChange[] = removed.map((from) => {
    const i = added.findIndex((line) => lineName(line) === lineName(from));
    return { from, to: i >= 0 ? added.splice(i, 1)[0] : null };
  });
  return [...changes, ...added.map((to) => ({ from: null, to }))];
}

/** เทียบออเดอร์บนบอร์ดกับที่รับทราบไว้ คืนเฉพาะใบที่มีการแก้ (ใบที่เพิ่งเห็นครั้งแรก = จำไว้เฉยๆ) */
export function findOrderEdits(branchId: string, orders: OrderLike[]): Record<string, OrderEdit> {
  if (orders.length === 0) return {}; // อาจโหลดพลาด — อย่าเพิ่งล้างที่จำไว้
  const seen = readSeen(branchId);
  const next: Record<string, Seen> = {};
  const edits: Record<string, OrderEdit> = {};

  for (const order of orders) {
    const menu = order.menu ?? "";
    const details = order.details ?? "";
    const base = seen[order.id] ?? { menu, details };
    next[order.id] = base;
    const menuChanges = diffLines(base.menu, menu);
    const detailChanges = diffLines(base.details, details);
    if (menuChanges.length > 0 || detailChanges.length > 0) {
      edits[order.id] = { menu, details, menuChanges, detailChanges };
    }
  }

  writeSeen(branchId, next);
  return edits;
}

export function acknowledgeOrderEdit(branchId: string, orderId: string, edit: OrderEdit) {
  writeSeen(branchId, { ...readSeen(branchId), [orderId]: { menu: edit.menu, details: edit.details } });
}
