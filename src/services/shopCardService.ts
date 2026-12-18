import { supabaseShop, isDedicatedShopBackendConfigured } from "@/lib/supabase";
import type { PaymentMethod } from "./shopService";

export interface ShopCard {
  id: string;
  user_id?: string;
  type: "card" | "mpesa";
  provider: string; // "Visa" | "Mastercard" | "M-Pesa"
  brand: string;
  last4: string;
  cardNumberMasked?: string;
  card_holder_name: string;
  expiry: string;
  expiry_month?: number;
  expiry_year?: number;
  stripe_payment_method_id?: string;
  is_default: boolean;
  status: "active" | "frozen";
  created_at?: string;
  backend_source?: "supabase_shop" | "api_shop_backend" | "local_vault";
}

const STORAGE_KEY_SHOP_CARDS = "shop_vaulted_cards";

function formatExpiryFromParts(month?: unknown, year?: unknown): string {
  const m = Number(month);
  const y = Number(year);
  if (!Number.isFinite(m) || m < 1 || m > 12 || !Number.isFinite(y) || y <= 0) {
    return "";
  }
  const yy = String(y).slice(-2).padStart(2, "0");
  return `${String(m).padStart(2, "0")}/${yy}`;
}

/**
 * Strip any legacy PCI-sensitive fields (raw PAN, CVV) or synthetic demo records
 * before reading or persisting tokenized card metadata.
 */
function sanitizeShopCard(raw: any): ShopCard | null {
  if (!raw || typeof raw !== "object") return null;
  if (
    String(raw.id || "").includes("honey_gold_01") ||
    String(raw.id || "").includes("visa_retail_02") ||
    raw.card_holder_name === "Grace Wanjiku"
  ) {
    return null;
  }

  const last4 = String(raw.last4 || "").replace(/\D/g, "").slice(-4);
  if (last4.length !== 4) {
    return null;
  }

  const expiry =
    typeof raw.expiry === "string" && raw.expiry.trim()
      ? raw.expiry.trim()
      : formatExpiryFromParts(raw.expiry_month, raw.expiry_year);

  const brand = String(raw.brand || raw.provider || "Card").trim() || "Card";
  const type: "card" | "mpesa" = raw.type === "mpesa" ? "mpesa" : "card";

  return {
    id: String(raw.id || raw.stripe_payment_method_id || `pm_${last4}`),
    user_id: raw.user_id ? String(raw.user_id) : undefined,
    type,
    provider: String(raw.provider || brand),
    brand,
    last4,
    cardNumberMasked: `•••• •••• •••• ${last4}`,
    card_holder_name: typeof raw.card_holder_name === "string" ? raw.card_holder_name.trim() : "",
    expiry,
    expiry_month: raw.expiry_month ? Number(raw.expiry_month) : undefined,
    expiry_year: raw.expiry_year ? Number(raw.expiry_year) : undefined,
    stripe_payment_method_id: raw.stripe_payment_method_id
      ? String(raw.stripe_payment_method_id)
      : undefined,
    is_default: Boolean(raw.is_default),
    status: raw.status === "frozen" ? "frozen" : "active",
    created_at: raw.created_at ? String(raw.created_at) : undefined,
    backend_source: raw.backend_source,
  };
}

export function getLocalShopCards(): ShopCard[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SHOP_CARDS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      localStorage.removeItem(STORAGE_KEY_SHOP_CARDS);
      return [];
    }

    const hadUnsafeFields = parsed.some(
      (c: any) =>
        c &&
        typeof c === "object" &&
        ("cardNumberFull" in c || "cvvMasked" in c || "cvv" in c || "cvc" in c || "balance_kes" in c)
    );

    const cleaned = parsed
      .map(sanitizeShopCard)
      .filter((c): c is ShopCard => c !== null);

    if (hadUnsafeFields || cleaned.length !== parsed.length) {
      localStorage.setItem(STORAGE_KEY_SHOP_CARDS, JSON.stringify(cleaned));
    }
    return cleaned;
  } catch {
    return [];
  }
}

export function saveLocalShopCards(cards: ShopCard[]): void {
  if (typeof window === "undefined") return;
  try {
    const sanitized = cards
      .map(sanitizeShopCard)
      .filter((c): c is ShopCard => c !== null);
    localStorage.setItem(STORAGE_KEY_SHOP_CARDS, JSON.stringify(sanitized));
  } catch (e) {
    console.warn("Failed to persist tokenized shop cards to local storage:", e);
  }
}

/**
 * Fetch tokenized payment cards for the current shop user from the Shop Backend and Supabase.
 */
export async function getShopCards(shopUserId?: string): Promise<ShopCard[]> {
  const localCards = getLocalShopCards();
  const cardMap = new Map<string, ShopCard>();
  localCards.forEach((c) => cardMap.set(c.id, c));

  // 1. Try Dedicated Shop Backend API endpoint
  try {
    const res = await fetch("/api/shop/cards", {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "X-Shop-User-Id": shopUserId || "",
      },
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.cards)) {
        data.cards.forEach((rawCard: any) => {
          const sanitized = sanitizeShopCard({ ...rawCard, backend_source: "api_shop_backend" });
          if (sanitized) cardMap.set(sanitized.id, sanitized);
        });
      }
    }
  } catch {
    // Backend API fetch failed; proceed to direct Supabase database
  }

  // 2. Query Dedicated Supabase Shop Database (tokenized payment_methods & shop_cards)
  if (supabaseShop) {
    try {
      const { data: pmRows, error: pmErr } = await (supabaseShop as any)
        .from("payment_methods")
        .select("id, user_id, type, provider, brand, last4, expiry, expiry_month, expiry_year, card_holder_name, stripe_payment_method_id, is_default, status, created_at")
        .eq("type", "card")
        .order("is_default", { ascending: false });

      if (!pmErr && Array.isArray(pmRows)) {
        pmRows.forEach((row: any) => {
          const sanitized = sanitizeShopCard({ ...row, backend_source: "supabase_shop" });
          if (sanitized) cardMap.set(sanitized.id, sanitized);
        });
      }

      const { data: dbCards, error: dbErr } = await (supabaseShop as any)
        .from("shop_cards")
        .select("id, user_id, type, provider, brand, last4, expiry, expiry_month, expiry_year, card_holder_name, stripe_payment_method_id, is_default, status, created_at")
        .order("is_default", { ascending: false });

      if (!dbErr && Array.isArray(dbCards)) {
        dbCards.forEach((row: any) => {
          const sanitized = sanitizeShopCard({ ...row, backend_source: "supabase_shop" });
          if (sanitized) cardMap.set(sanitized.id, sanitized);
        });
      }

      const { data: authData } = await supabaseShop.auth.getUser();
      const metaMethods = authData?.user?.user_metadata?.payment_methods;
      if (Array.isArray(metaMethods)) {
        metaMethods.forEach((c: any) => {
          if (c?.type === "card" || c?.last4) {
            const sanitized = sanitizeShopCard({ ...c, backend_source: "supabase_shop" });
            if (sanitized) cardMap.set(sanitized.id, sanitized);
          }
        });
      }

      const metaCards = authData?.user?.user_metadata?.shop_cards;
      if (Array.isArray(metaCards)) {
        metaCards.forEach((c: any) => {
          const sanitized = sanitizeShopCard({ ...c, backend_source: "supabase_shop" });
          if (sanitized) cardMap.set(sanitized.id, sanitized);
        });
      }
    } catch (err) {
      console.warn("Direct Supabase Shop DB query error:", err);
    }
  }

  const result = Array.from(cardMap.values()).sort((a, b) => {
    if (a.is_default && !b.is_default) return -1;
    if (!a.is_default && b.is_default) return 1;
    return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
  });

  saveLocalShopCards(result);
  return result;
}

/**
 * Save a tokenized card reference (brand, last4, expiry, stripe_payment_method_id) to the Shop Database.
 * Raw PANs and CVVs are strictly rejected.
 */
export async function addShopCard(cardInput: Partial<ShopCard>): Promise<ShopCard> {
  const last4 = String(cardInput.last4 || "").replace(/\D/g, "").slice(-4);
  if (last4.length !== 4) {
    throw new Error("Only tokenized card references with a valid 4-digit last4 can be stored.");
  }

  const brand = String(cardInput.brand || cardInput.provider || "Card").trim() || "Card";
  const expiry =
    typeof cardInput.expiry === "string" && cardInput.expiry.trim()
      ? cardInput.expiry.trim()
      : formatExpiryFromParts(cardInput.expiry_month, cardInput.expiry_year);

  const newCard: ShopCard = {
    id: cardInput.id || cardInput.stripe_payment_method_id || `pm_shop_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    user_id: cardInput.user_id,
    type: cardInput.type === "mpesa" ? "mpesa" : "card",
    provider: cardInput.provider || brand,
    brand,
    last4,
    cardNumberMasked: `•••• •••• •••• ${last4}`,
    card_holder_name: (cardInput.card_holder_name || "").trim(),
    expiry,
    expiry_month: cardInput.expiry_month,
    expiry_year: cardInput.expiry_year,
    stripe_payment_method_id: cardInput.stripe_payment_method_id,
    is_default: Boolean(cardInput.is_default),
    status: "active",
    created_at: new Date().toISOString(),
    backend_source: isDedicatedShopBackendConfigured ? "supabase_shop" : "local_vault",
  };

  try {
    await fetch("/api/shop/cards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ card: newCard }),
    });
  } catch {
    // API endpoint might be offline; continue to database
  }

  if (supabaseShop) {
    try {
      await (supabaseShop as any).from("shop_cards").insert([
        {
          id: newCard.id,
          user_id: newCard.user_id,
          type: newCard.type,
          provider: newCard.provider,
          brand: newCard.brand,
          last4: newCard.last4,
          card_holder_name: newCard.card_holder_name,
          expiry: newCard.expiry,
          expiry_month: newCard.expiry_month,
          expiry_year: newCard.expiry_year,
          stripe_payment_method_id: newCard.stripe_payment_method_id,
          is_default: newCard.is_default,
          status: newCard.status,
        },
      ]);
    } catch {
      // Table may not exist in all environments
    }

    try {
      const { data: authData } = await supabaseShop.auth.getUser();
      if (authData?.user) {
        const existing = Array.isArray(authData.user.user_metadata?.shop_cards)
          ? authData.user.user_metadata.shop_cards.map(sanitizeShopCard).filter(Boolean)
          : [];
        const updated = [newCard, ...existing.filter((c: any) => c.id !== newCard.id)];
        await supabaseShop.auth.updateUser({
          data: { shop_cards: updated },
        });
      }
    } catch {
      // non-blocking
    }
  }

  const current = getLocalShopCards();
  const adjusted = newCard.is_default ? current.map((c) => ({ ...c, is_default: false })) : current;
  const nextList = [newCard, ...adjusted.filter((c) => c.id !== newCard.id)];
  saveLocalShopCards(nextList);

  return newCard;
}

/**
 * Toggle freeze / active status on a tokenized card in the database
 */
export async function toggleFreezeShopCard(cardId: string): Promise<ShopCard | null> {
  const cards = getLocalShopCards();
  const target = cards.find((c) => c.id === cardId);
  if (!target) return null;

  const nextStatus: "active" | "frozen" = target.status === "frozen" ? "active" : "frozen";
  const updatedCard: ShopCard = { ...target, status: nextStatus };

  try {
    await fetch("/api/shop/cards", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cardId, action: "toggle_status", status: nextStatus }),
    });
  } catch {
    // ignore
  }

  if (supabaseShop) {
    try {
      await (supabaseShop as any)
        .from("shop_cards")
        .update({ status: nextStatus })
        .eq("id", cardId);
    } catch {
      // ignore
    }
  }

  const updatedList = cards.map((c) => (c.id === cardId ? updatedCard : c));
  saveLocalShopCards(updatedList);

  return updatedCard;
}

/**
 * Set a tokenized card as default in the Shop Database
 */
export async function setDefaultShopCard(cardId: string): Promise<ShopCard[]> {
  const cards = getLocalShopCards();
  const updatedList = cards.map((c) => ({
    ...c,
    is_default: c.id === cardId,
  }));

  try {
    await fetch("/api/shop/cards", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cardId, action: "set_default" }),
    });
  } catch {
    // ignore
  }

  if (supabaseShop) {
    try {
      await (supabaseShop as any)
        .from("shop_cards")
        .update({ is_default: false })
        .neq("id", cardId);
      await (supabaseShop as any)
        .from("shop_cards")
        .update({ is_default: true })
        .eq("id", cardId);
    } catch {
      // ignore
    }
  }

  saveLocalShopCards(updatedList);
  return updatedList;
}

/**
 * Delete a tokenized card from the Shop Database & Backend
 */
export async function deleteShopCard(cardId: string): Promise<boolean> {
  try {
    await fetch(`/api/shop/cards?id=${encodeURIComponent(cardId)}`, {
      method: "DELETE",
    });
  } catch {
    // ignore
  }

  if (supabaseShop) {
    try {
      await (supabaseShop as any).from("shop_cards").delete().eq("id", cardId);
    } catch {
      // ignore
    }

    try {
      const { data: authData } = await supabaseShop.auth.getUser();
      if (authData?.user?.user_metadata?.shop_cards) {
        const remaining = authData.user.user_metadata.shop_cards
          .map(sanitizeShopCard)
          .filter((c: ShopCard | null): c is ShopCard => c !== null && c.id !== cardId);
        await supabaseShop.auth.updateUser({
          data: { shop_cards: remaining },
        });
      }
    } catch {
      // ignore
    }
  }

  const cards = getLocalShopCards();
  const filtered = cards.filter((c) => c.id !== cardId);
  saveLocalShopCards(filtered);

  return true;
}

/**
 * Convert ShopCard into shopService's PaymentMethod type for seamless interop
 */
export function toPaymentMethod(card: ShopCard): PaymentMethod {
  return {
    id: card.id,
    type: card.type === "mpesa" ? "mpesa" : "card",
    provider: card.provider,
    brand: card.brand,
    last4: card.last4,
    expiry: card.expiry,
    expiry_month: card.expiry_month,
    expiry_year: card.expiry_year,
    card_holder_name: card.card_holder_name,
    stripe_payment_method_id: card.stripe_payment_method_id,
    is_default: card.is_default,
    status: card.status,
    created_at: card.created_at,
  };
}
