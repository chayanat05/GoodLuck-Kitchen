// ตารางของแอป delivery (migration phase 2)
export interface AppStore {
  id: string;
  branch_id: string;
  name: string;
  slug: string;
  description: string | null;
  logo_url: string | null;
  cover_url: string | null;
  is_open: boolean;
  sort_index: number;
  delivery_base_fee: number;
  delivery_per_km: number;
  delivery_free_km: number;
  max_delivery_km: number;
  min_order_amount: number;
  promptpay_id?: string | null;
  promptpay_name?: string | null;
}

export interface AppMenuOption {
  id: string;
  group_id: string;
  name: string;
  price: number;
  is_available: boolean;
  sort_index: number;
}

export interface AppMenuOptionGroup {
  id: string;
  store_id: string;
  name: string;
  min_select: number;
  max_select: number;
  sort_index: number;
  menu_options: AppMenuOption[];
}

export interface AppMenuGroupLink {
  menu_id: string;
  group_id: string;
  sort_index: number;
}

export interface AppStoreMenu {
  id: string;
  store_id: string;
  name: string;
  description: string | null;
  category: string | null;
  price: number;
  image_url: string | null;
  is_available: boolean;
  sort_index: number;
  /** ดีลล็อคราคา: null = ไม่มีดีล */
  deal_price: number | null;
  /** จำกัดจำนวนชิ้นราคาดีลต่อวัน: null = ไม่จำกัด */
  deal_daily_limit: number | null;
}
