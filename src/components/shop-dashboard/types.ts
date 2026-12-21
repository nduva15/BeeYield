import type { LucideIcon } from "lucide-react";
import type {
  Product,
  Order,
  Address,
  PaymentMethod,
  CustomerProfileData,
  SupportTicket,
  TrackingInfo,
} from "@/services/shopService";
import type { CartItem } from "@/contexts/CartContext";
import type { WishlistItem } from "@/contexts/WishlistContext";

export type ShopTabType =
  | "overview"
  | "orders"
  | "products"
  | "checkout"
  | "addresses"
  | "payments"
  | "wishlist"
  | "profile"
  | "support"
  | "assistant";

export const VALID_SHOP_TABS = new Set<ShopTabType>([
  "overview",
  "orders",
  "products",
  "checkout",
  "addresses",
  "payments",
  "wishlist",
  "profile",
  "support",
  "assistant",
]);

export interface ShopNavItem {
  id: ShopTabType;
  label: string;
  description: string;
  icon: LucideIcon;
  badge?: number;
}

export interface ShopNavGroup {
  title: string;
  items: ShopNavItem[];
}

export interface AddressDraft {
  name: string;
  phone: string;
  street: string;
  apartment: string;
  building: string;
  floor: string;
  city: string;
  county: string;
  postal_code: string;
  is_default: boolean;
}

export interface PaymentDraft {
  type: "mpesa" | "card";
  phone: string;
  brand: string;
  last4: string;
  card_holder_name: string;
  expiry: string;
  is_default: boolean;
}

export interface TicketDraft {
  subject: string;
  category: SupportTicket["category"];
  order_id: string;
  message: string;
}

export interface DeleteTarget {
  type: "order" | "delete_order" | "address" | "payment";
  id: string;
  title: string;
}

export function formatSafeEstimatedDelivery(value?: string): string {
  if (!value || !value.trim()) return "Pending dispatch";
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const parsed = Date.parse(trimmed);
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
    }
  }
  return trimmed;
}

export function formatSafeDate(value?: string): string {
  if (!value) return "—";
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return value;
  return new Date(parsed).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function getOrderStatusStyle(status?: string): string {
  const s = (status || "").toLowerCase();
  switch (s) {
    case "delivered":
    case "completed":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "processing":
    case "shipped":
    case "in_transit":
    case "dispatched":
    case "confirmed":
      return "bg-sky-50 text-sky-700 border-sky-200";
    case "pending":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "cancelled":
      return "bg-rose-50 text-rose-700 border-rose-200";
    default:
      return "bg-neutral-100 text-neutral-700 border-neutral-200";
  }
}

export type {
  Product,
  Order,
  Address,
  PaymentMethod,
  CustomerProfileData,
  SupportTicket,
  TrackingInfo,
  CartItem,
  WishlistItem,
};
