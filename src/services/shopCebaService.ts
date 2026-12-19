/**
 * Shop CEBA AI Service
 * --------------------
 * Strictly scoped to the BeeYield Shop Dashboard customer session
 * (`shopSession?.access_token` from `useShopAuth()`).
 *
 * SECURITY:
 * - Never reads or falls back to BeeYield / CEBA admin sessions.
 * - Never sends client-fabricated `user_id`, `email`, or order payloads.
 *   The backend derives identity strictly from the verified Bearer JWT / RLS.
 */

import { API_V1_URL } from "./api";

export type ShopCebaLanguage = "en" | "sw";

export interface ShopCebaMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ShopCebaStreamMeta {
  insightId?: string | null;
  intent?: string | null;
  financialBlocked?: boolean;
}

export interface StreamShopCebaChatParams {
  messages: ShopCebaMessage[];
  accessToken?: string | null;
  language?: ShopCebaLanguage;
  onDelta: (chunk: string) => void;
  onMeta?: (meta: ShopCebaStreamMeta) => void;
  signal?: AbortSignal;
}

export interface ShopCebaContextResponse {
  authenticated?: boolean;
  customer_name?: string | null;
  orders_count?: number;
  recent_orders?: Array<{
    order_number?: string;
    status?: string;
    payment_status?: string;
    total_amount?: number;
    created_at?: string;
  }>;
  [key: string]: unknown;
}

export interface SubmitShopCebaFeedbackParams {
  insightId: string;
  rating: "up" | "down" | 1 | -1;
  reason?: string;
  accessToken?: string | null;
}

function buildHeaders(accessToken?: string | null, accept?: string): HeadersInit {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (accept) {
    headers["Accept"] = accept;
  }
  const token = typeof accessToken === "string" ? accessToken.trim() : "";
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  return headers;
}

function extractErrorFallback(status: number, bodyText?: string): string {
  if (status === 401) {
    return "Your shop session has expired or requires sign-in. Please sign in to your Shop account to check your orders, tracking, and payment status.";
  }
  if (status === 403) {
    return "CEBA AI can only share information for your own Shop account and does not display company financials or admin data.";
  }
  if (status === 429) {
    return "Too many requests right now. Please wait a moment and try again.";
  }
  if (bodyText) {
    try {
      const parsed = JSON.parse(bodyText);
      const detail = parsed?.detail || parsed?.message || parsed?.error;
      if (typeof detail === "string" && detail.trim()) {
        return detail.trim();
      }
    } catch {
      // ignore non-JSON body
    }
  }
  return "CEBA AI is temporarily unavailable. Please try again in a moment or check the Orders & Tracking tab directly.";
}

/**
 * Stream a customer-scoped Shop CEBA AI chat completion over SSE.
 */
export async function streamShopCebaChat({
  messages,
  accessToken,
  language = "en",
  onDelta,
  onMeta,
  signal,
}: StreamShopCebaChatParams): Promise<ShopCebaStreamMeta> {
  const sanitizedMessages = messages
    .filter(
      (m) =>
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string" &&
        m.content.trim().length > 0
    )
    .map((m) => ({
      role: m.role,
      content: m.content,
    }));

  let response: Response;
  try {
    response = await fetch(`${API_V1_URL}/shop/ceba/chat`, {
      method: "POST",
      headers: buildHeaders(accessToken, "text/event-stream"),
      body: JSON.stringify({
        messages: sanitizedMessages,
        language,
        stream: true,
      }),
      signal,
    });
  } catch (err: any) {
    if (err?.name === "AbortError") {
      throw err;
    }
    throw new Error(
      "Could not reach Shop CEBA AI right now. Please check your connection and try again.",
      { cause: err }
    );
  }

  if (!response.ok) {
    let errorBody = "";
    try {
      errorBody = await response.text();
    } catch {
      // ignore
    }
    throw new Error(extractErrorFallback(response.status, errorBody));
  }

  const insightId = response.headers.get("X-Shop-Ceba-Insight-Id");
  const intent = response.headers.get("X-Shop-Ceba-Intent");
  const financialBlockedRaw = response.headers.get("X-Shop-Ceba-Financial-Blocked");
  const meta: ShopCebaStreamMeta = {
    insightId: insightId || null,
    intent: intent || null,
    financialBlocked:
      financialBlockedRaw === "true" || financialBlockedRaw === "1",
  };
  onMeta?.(meta);

  const contentType = response.headers.get("content-type") || "";
  if (!response.body || !contentType.includes("text/event-stream")) {
    // Graceful JSON / plain text fallback if proxy/server returns non-SSE body
    const text = await response.text();
    if (text) {
      try {
        const parsed = JSON.parse(text);
        const content =
          parsed?.choices?.[0]?.message?.content ??
          parsed?.reply ??
          parsed?.content ??
          parsed?.message ??
          "";
        if (typeof content === "string" && content.length > 0) {
          onDelta(content);
          return meta;
        }
      } catch {
        onDelta(text);
        return meta;
      }
    }
    return meta;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let done = false;

  const processLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line || line.startsWith(":")) return;
    if (!line.startsWith("data:")) return;

    const data = line.slice(5).trim();
    if (!data) return;
    if (data === "[DONE]") {
      done = true;
      return;
    }

    try {
      const parsed = JSON.parse(data);
      const delta =
        parsed?.choices?.[0]?.delta?.content ??
        parsed?.choices?.[0]?.message?.content ??
        parsed?.delta?.content ??
        parsed?.content;
      if (typeof delta === "string" && delta.length > 0) {
        onDelta(delta);
      }
      if (parsed?.meta && typeof parsed.meta === "object") {
        const updatedMeta: ShopCebaStreamMeta = {
          insightId: parsed.meta.insight_id ?? meta.insightId ?? null,
          intent: parsed.meta.intent ?? meta.intent ?? null,
          financialBlocked:
            parsed.meta.financial_blocked ?? meta.financialBlocked ?? false,
        };
        Object.assign(meta, updatedMeta);
        onMeta?.(meta);
      }
    } catch {
      // Ignore malformed SSE chunk without aborting the stream
    }
  };

  try {
    while (!done) {
      const { value, done: readerDone } = await reader.read();
      if (readerDone) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        processLine(line);
        if (done) break;
      }
    }
    if (!done && buffer.trim()) {
      processLine(buffer);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }

  return meta;
}

/**
 * Fetch the authenticated customer's read-only Shop CEBA AI context.
 */
export async function fetchShopCebaContext(
  accessToken?: string | null
): Promise<ShopCebaContextResponse | null> {
  try {
    const response = await fetch(`${API_V1_URL}/shop/ceba/context`, {
      method: "GET",
      headers: buildHeaders(accessToken, "application/json"),
    });
    if (!response.ok) {
      return null;
    }
    return (await response.json()) as ShopCebaContextResponse;
  } catch {
    return null;
  }
}

/**
 * Submit thumbs-up / thumbs-down feedback for a Shop CEBA AI assistant message.
 */
export async function submitShopCebaFeedback({
  insightId,
  rating,
  reason,
  accessToken,
}: SubmitShopCebaFeedbackParams): Promise<{ success: boolean }> {
  const numericRating = rating === "up" || rating === 1 ? 1 : -1;
  const response = await fetch(`${API_V1_URL}/shop/ceba/feedback`, {
    method: "POST",
    headers: buildHeaders(accessToken, "application/json"),
    body: JSON.stringify({
      insight_id: insightId,
      rating: numericRating,
      ...(reason ? { reason } : {}),
    }),
  });

  if (!response.ok) {
    let errorBody = "";
    try {
      errorBody = await response.text();
    } catch {
      // ignore
    }
    throw new Error(extractErrorFallback(response.status, errorBody));
  }

  return { success: true };
}
