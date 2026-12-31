export type PhotographerRole = "super_admin" | "photographer";
export type EventStatus = "published" | "upcoming" | "archived";
export type SizeStatus = "in_stock" | "sold_out" | "pre_order";
export type MerchSize = "XS" | "S" | "M" | "L" | "XL" | "2XL";

export const MERCH_SIZES: MerchSize[] = ["XS", "S", "M", "L", "XL", "2XL"];

export interface AppSettings {
  id: number;
  brand_name: string;
  slogan: string;
  watermark_enabled: boolean;
  auto_archive_days: number;
  team_gcash_name: string;
  team_gcash_number: string;
  team_gcash_qr_url: string | null;
  tip_presets: number[];
  high_res_price: number;
  bundle_price: number;
  delivery_fee: number;
  free_shipping_min: number;
  sponsor_title: string;
  sponsor_body: string;
  sponsor_code: string;
  sponsor_active: boolean;
}

export interface Photographer {
  id: string;
  auth_user_id: string | null;
  name: string;
  handle: string;
  email: string;
  role: PhotographerRole;
  primary_beat: string;
  gcash_number: string | null;
  gcash_qr_url: string | null;
  is_active: boolean;
  created_at?: string;
}

export interface RaceEvent {
  id: string;
  slug: string;
  name: string;
  event_date: string;
  location: string;
  distances: string;
  status: EventStatus;
  co_sponsor_logo_url: string | null;
  poster_url?: string | null;
  watermark_text?: string | null;
  watermark_logo_url?: string | null;
  free_hires_download?: boolean;
  allow_paid_unlocks: boolean;
  rsvp_count: number;
  created_at?: string;
}

export interface RacePhoto {
  id: string;
  event_id: string;
  photographer_id: string;
  bib_numbers: string[];
  km_marker: string;
  shot_time: string;
  preview_url: string;
  original_path: string | null;
  face_descriptors?: number[][];
  votes: number;
  free_downloads: number;
  created_at?: string;
}

export interface UnlockRequest {
  id: string;
  photo_id: string | null;
  event_id: string | null;
  bib_number: string;
  request_type: "tip" | "single_high_res" | "bib_bundle";
  photographer_id: string | null;
  amount_php: number;
  runner_name: string;
  runner_contact: string | null;
  gcash_ref: string;
  receipt_url: string | null;
  status: "pending" | "approved" | "rejected";
  created_at?: string;
}

export interface MerchProduct {
  id: string;
  slug: string;
  name: string;
  variant: string;
  category: string;
  price_php: number;
  description: string;
  image_url: string;
  size_stock: Record<MerchSize, SizeStatus>;
  is_active: boolean;
  sort_order: number;
  created_at?: string;
}

export interface CartItem {
  productId: string;
  size: MerchSize;
  qty: number;
}

export interface MerchOrderItemSummary {
  product_id: string;
  name: string;
  size: MerchSize;
  qty: number;
  price_php: number;
}

export interface MerchOrder {
  id: string;
  order_ref: string;
  runner_name: string;
  runner_contact: string;
  items: MerchOrderItemSummary[];
  fulfillment: "pickup" | "delivery";
  payment_method: string;
  shipping_address: string | null;
  subtotal_php: number;
  shipping_php: number;
  total_php: number;
  gcash_ref: string | null;
  receipt_url: string | null;
  status: "pending" | "paid" | "ready_for_pickup" | "completed" | "cancelled";
  created_at?: string;
}

export interface RunningClub {
  id: string;
  name: string;
  area: string;
  schedule: string;
  pace_info: string;
  member_count: string;
  contact_url: string | null;
  is_active: boolean;
}

export type ArticleStatus = "draft" | "published";

export interface Article {
  id: string;
  slug: string;
  title: string;
  body: string;
  cover_image_url: string | null;
  author_name: string;
  status: ArticleStatus;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

