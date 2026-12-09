/**
 * BeeYield Type-Safe Stripe Checkout Client
 * Calls the server-validated `/api/v1/stripe/checkout` endpoint (never sends raw prices).
 */

import { API_BASE_URL } from "@/services/api";

export type StripeHoneySize = "250g" | "500g" | "1kg";

export interface StripeHoneyCatalogItem {
  size: StripeHoneySize;
  name: string;
  priceKes: number;
  productId: string;
  priceId: string;
}

export const BEEYIELD_STRIPE_HONEY_PRICES: Record<StripeHoneySize, StripeHoneyCatalogItem> = {
  "250g": {
    size: "250g",
    name: "BeeYield Pure Acacia Honey — 250g",
    priceKes: 250,
    productId: "prod_VmN9YD68pveifE",
    priceId: "price_1UkoPOIC5v48Dn1sJauNHsTB",
  },
  "500g": {
    size: "500g",
    name: "BeeYield Pure Acacia Honey — 500g",
    priceKes: 500,
    productId: "prod_VmN9ghBTgolgbG",
    priceId: "price_1UkoPPIC5v48Dn1svAn9CwbN",
  },
  "1kg": {
    size: "1kg",
    name: "BeeYield Pure Acacia Honey — 1kg",
    priceKes: 1000,
    productId: "prod_VmN9VdaXzluy6X",
    priceId: "price_1UkoPQIC5v48Dn1srvufwKdY",
  },
};

export interface StripeCheckoutLineItemInput {
  size: StripeHoneySize | string;
  quantity: number;
}

export interface CreateStripeCheckoutRequest {
  items: StripeCheckoutLineItemInput[];
  email?: string;
  userId?: string;
  successUrl?: string;
  cancelUrl?: string;
  idempotencyKey?: string;
}

export interface StripeCheckoutSessionResponse {
  sessionId: string;
  url: string | null;
  currency: "kes";
  total_kes: number;
  line_items: Array<{
    size: StripeHoneySize;
    name: string;
    sku: string;
    stripe_product_id: string;
    stripe_price_id: string;
    price_kes: number;
    quantity: number;
    subtotal_kes: number;
  }>;
}

export async function createStripeCheckoutSession(
  payload: CreateStripeCheckoutRequest,
): Promise<StripeCheckoutSessionResponse> {
  if (!payload.items.length) {
    throw new Error("At least one honey item is required for Stripe Checkout.");
  }

  const base = API_BASE_URL.replace(/\/$/, "");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (payload.idempotencyKey) {
    headers["Idempotency-Key"] = payload.idempotencyKey;
  }

  const response = await fetch(`${base}/v1/stripe/checkout`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      items: payload.items,
      email: payload.email,
      userId: payload.userId,
      success_url: payload.successUrl,
      cancel_url: payload.cancelUrl,
    }),
  });

  const data = (await response.json().catch(() => ({}))) as Partial<StripeCheckoutSessionResponse> & {
    error?: string;
  };

  if (!response.ok || !data.sessionId) {
    throw new Error(data.error || `Stripe checkout failed (HTTP ${response.status}).`);
  }

  return data as StripeCheckoutSessionResponse;
}
