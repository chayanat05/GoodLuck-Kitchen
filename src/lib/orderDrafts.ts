// ใบสร้างออเดอร์ที่ "พับเก็บไว้" — เก็บใน IndexedDB ของเครื่องที่กรอก (เก็บไฟล์รูปได้ รีเฟรชแล้วไม่หาย)
// ยังไม่ลงฐานข้อมูลออเดอร์ ครัว/ไรเดอร์จึงไม่เห็นจนกว่าจะกดสร้างจริง

export interface OrderFormData {
  order_number: string;
  job_type: string;
  menu: string;
  details: string;
  location_name: string;
  address: string;
  total_price: string;
  payment_method: string;
  lat: number | null;
  lng: number | null;
  contact_link: string;
  contact_source: string;
}

export interface OrderDraft {
  id: string;
  branchId: string;
  savedAt: number;
  /** true = เลขออเดอร์เป็นเลขที่ระบบเติมให้ → ตอนเปิดกลับมาต้องขอเลขใหม่ */
  autoNumber: boolean;
  formData: OrderFormData;
  drinkOverride: boolean | null;
  files: File[];
}

const DB_NAME = "goodluck-order-drafts";
const STORE = "drafts";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function loadDrafts(branchId: string): Promise<OrderDraft[]> {
  const all = await run<OrderDraft[]>("readonly", (s) => s.getAll());
  return all.filter((d) => d.branchId === branchId).sort((a, b) => a.savedAt - b.savedAt);
}

export const saveDraft = (draft: OrderDraft) => run("readwrite", (s) => s.put(draft));

export const deleteDraft = (id: string) => run("readwrite", (s) => s.delete(id));

/** มีอะไรกรอกไว้แล้วหรือยัง (ไม่นับเลขออเดอร์กับประเภทงานที่ระบบใส่ให้) */
export function hasFormContent(f: OrderFormData, fileCount: number) {
  return (
    fileCount > 0 ||
    [f.menu, f.details, f.location_name, f.total_price, f.payment_method, f.contact_link, f.contact_source].some(
      (v) => v.trim() !== "",
    )
  );
}

/** ช่องบังคับที่ยังไม่ได้กรอก — ให้ตรงกับ required ในฟอร์ม */
export function missingFields(f: OrderFormData): string[] {
  const fields: [string, string][] =
    f.job_type === "shopee"
      ? [[f.menu, "เมนู"]]
      : [
          [f.location_name, "ที่อยู่"],
          [f.menu, "เมนู"],
          [f.total_price, "ราคา"],
          [f.payment_method, "วิธีจ่าย"],
          [f.contact_source, "เพจ"],
          [f.contact_link, "ลิงก์ติดต่อ"],
        ];
  return fields.filter(([v]) => v.trim() === "").map(([, label]) => label);
}
