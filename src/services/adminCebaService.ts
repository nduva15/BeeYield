/**
 * BeeYield Admin Ceba AI Service & Daily Admin Email Digest Engine
 * ================================================================
 * Monitors live Admin Portal Orders, Contact Inquiries, Newsletter Signups,
 * and Pollination Requests, synthesizes Ceba AI executive briefings, and
 * dispatches daily summary emails to timothy@beeyield.com & info@beeyield.com.
 */

import { supabaseBeeYield, supabaseCEBA, supabaseShop } from "@/lib/supabase";
import { PRIVATE_ADMIN_PATH } from "@/config/constants";

export const DEFAULT_ADMIN_DIGEST_EMAILS = [
  "timothy@beeyield.com",
  "info@beeyield.com",
] as const;

export interface AdminEmailDigestPreference {
  enabled: boolean;
  sendTimeEat: string; // e.g. "07:00"
  recipients: string[];
  lastSentDate: string | null;
  lastSentAt: string | null;
}

export interface AdminLivePulse {
  orders24h: any[];
  pendingOrders: any[];
  orders24hRevenueKes: number;
  totalOrdersCount: number;
  contacts24h: any[];
  openContacts: any[];
  totalContactsCount: number;
  subscribers24h: any[];
  totalSubscribersCount: number;
  pollination24h: any[];
  pendingPollination: any[];
  totalPollinationCount: number;
}

const PREF_KEY = "beeyield_admin_ceba_daily_email_pref_v1";

function isWithinHours(dateVal: unknown, hours = 24): boolean {
  if (!dateVal) return false;
  const ts = Date.parse(String(dateVal));
  if (!Number.isFinite(ts)) return false;
  return Date.now() - ts <= hours * 60 * 60 * 1000;
}

export function computeAdminLivePulse(input: {
  orders: any[];
  contacts: any[];
  subscribers: any[];
  pollinationRequests: any[];
}): AdminLivePulse {
  const orders = Array.isArray(input.orders) ? input.orders : [];
  const contacts = Array.isArray(input.contacts) ? input.contacts : [];
  const subscribers = Array.isArray(input.subscribers) ? input.subscribers : [];
  const pollinationRequests = Array.isArray(input.pollinationRequests)
    ? input.pollinationRequests
    : [];

  const orders24h = orders.filter((o) => isWithinHours(o.created_at || o.order_date, 24));
  const pendingOrders = orders.filter((o) => {
    const st = String(o.status || "").toLowerCase();
    return st === "pending" || st === "processing" || st === "paid" || st === "new";
  });
  const orders24hRevenueKes = orders24h.reduce(
    (sum, o) => sum + (Number(o.total_amount ?? o.total ?? o.amount) || 0),
    0
  );

  const contacts24h = contacts.filter((c) => isWithinHours(c.created_at || c.submitted_at, 24));
  const openContacts = contacts.filter((c) => {
    const st = String(c.status || "new").toLowerCase();
    return st !== "resolved" && st !== "closed" && st !== "replied";
  });

  const subscribers24h = subscribers.filter((s) =>
    isWithinHours(s.created_at || s.subscribed_at, 24)
  );

  const pollination24h = pollinationRequests.filter((p) =>
    isWithinHours(p.created_at || p.requested_at, 24)
  );
  const pendingPollination = pollinationRequests.filter((p) => {
    const st = String(p.status || "pending").toLowerCase();
    return st === "pending" || st === "new" || st === "reviewing";
  });

  return {
    orders24h,
    pendingOrders,
    orders24hRevenueKes,
    totalOrdersCount: orders.length,
    contacts24h,
    openContacts,
    totalContactsCount: contacts.length,
    subscribers24h,
    totalSubscribersCount: subscribers.length,
    pollination24h,
    pendingPollination,
    totalPollinationCount: pollinationRequests.length,
  };
}

export function getAdminDigestPreference(): AdminEmailDigestPreference {
  const fallback: AdminEmailDigestPreference = {
    enabled: true,
    sendTimeEat: "07:00",
    recipients: [...DEFAULT_ADMIN_DIGEST_EMAILS],
    lastSentDate: null,
    lastSentAt: null,
  };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(PREF_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return {
      enabled: parsed?.enabled !== false,
      sendTimeEat:
        typeof parsed?.sendTimeEat === "string" && /^\d{2}:\d{2}$/.test(parsed.sendTimeEat)
          ? parsed.sendTimeEat
          : "07:00",
      recipients:
        Array.isArray(parsed?.recipients) && parsed.recipients.length > 0
          ? parsed.recipients
          : [...DEFAULT_ADMIN_DIGEST_EMAILS],
      lastSentDate: parsed?.lastSentDate || null,
      lastSentAt: parsed?.lastSentAt || null,
    };
  } catch {
    return fallback;
  }
}

export function saveAdminDigestPreference(
  patch: Partial<AdminEmailDigestPreference>
): AdminEmailDigestPreference {
  const next = { ...getAdminDigestPreference(), ...patch };
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }
  return next;
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function resolveAdminAccessToken(): Promise<string | null> {
  const clients = [supabaseCEBA, supabaseBeeYield, supabaseShop];
  for (const client of clients) {
    if (!client?.auth?.getSession) continue;
    try {
      const { data } = await client.auth.getSession();
      const token = data?.session?.access_token;
      if (typeof token === "string" && token.trim()) {
        return token.trim();
      }
    } catch {
      // ignore and try next Supabase client
    }
  }
  return null;
}

export function buildAdminDailyDigestHtml(pulse: AdminLivePulse): {
  subject: string;
  html: string;
  markdown: string;
} {
  const today = new Date().toISOString().slice(0, 10);
  const safeToday = escapeHtml(today);
  const adminPortalUrl = PRIVATE_ADMIN_PATH
    ? `https://www.beeyield.com${PRIVATE_ADMIN_PATH}`
    : "https://www.beeyield.com";
  const safeAdminPortalUrl = escapeHtml(adminPortalUrl);
  const subject = `BeeYield Ceba AI Daily Digest (${today}) — ${pulse.orders24h.length} New Orders · ${pulse.contacts24h.length} Contacts · ${pulse.subscribers24h.length} Signups`;

  const orderRowsHtml = pulse.orders24h.slice(0, 6).map(
    (o) =>
      `<tr><td style="padding:6px 8px;border-bottom:1px solid #e5e7eb;">${escapeHtml(o.customer_name || o.buyer_name || o.email || "Customer")}</td><td style="padding:6px 8px;border-bottom:1px solid #e5e7eb;">KES ${escapeHtml((Number(o.total_amount ?? o.total ?? 0)).toLocaleString())}</td><td style="padding:6px 8px;border-bottom:1px solid #e5e7eb;">${escapeHtml(o.status || "pending")}</td></tr>`
  ).join("");

  const contactRowsHtml = pulse.contacts24h.slice(0, 6).map(
    (c) =>
      `<tr><td style="padding:6px 8px;border-bottom:1px solid #e5e7eb;">${escapeHtml(c.name || "Visitor")} (${escapeHtml(c.email || "—")})</td><td style="padding:6px 8px;border-bottom:1px solid #e5e7eb;">${escapeHtml(c.subject || c.topic || "General Inquiry")}</td></tr>`
  ).join("");

  const subListHtml = pulse.subscribers24h
    .slice(0, 10)
    .map((s) => `<li style="margin-bottom:4px;">${escapeHtml(s.email || s.subscriber_email || "Subscriber")}</li>`)
    .join("");

  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:660px;margin:0 auto;color:#111827;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;">
      <div style="background:#12261E;color:#ffffff;padding:20px 24px;border-bottom:3px solid #F59E0B;">
        <h2 style="margin:0;font-size:18px;">BeeYield · Ceba AI Daily Admin Briefing</h2>
        <p style="margin:4px 0 0;font-size:12px;color:#D1FAE5;">Daily Operations Summary · ${safeToday}</p>
      </div>
      <div style="padding:20px 24px;">
        <table style="width:100%;border-collapse:collapse;margin-bottom:18px;">
          <tr>
            <td style="padding:10px;background:#F5F7F6;border:1px solid #E5E7EB;text-align:center;">
              <div style="font-size:20px;font-weight:700;color:#12261E;">${escapeHtml(pulse.orders24h.length)}</div>
              <div style="font-size:11px;color:#4B5563;">New Orders (24h)<br/>${escapeHtml(pulse.pendingOrders.length)} pending</div>
            </td>
            <td style="padding:10px;background:#F5F7F6;border:1px solid #E5E7EB;text-align:center;">
              <div style="font-size:20px;font-weight:700;color:#12261E;">${escapeHtml(pulse.contacts24h.length)}</div>
              <div style="font-size:11px;color:#4B5563;">New Contacts (24h)<br/>${escapeHtml(pulse.openContacts.length)} open</div>
            </td>
            <td style="padding:10px;background:#F5F7F6;border:1px solid #E5E7EB;text-align:center;">
              <div style="font-size:20px;font-weight:700;color:#12261E;">${escapeHtml(pulse.subscribers24h.length)}</div>
              <div style="font-size:11px;color:#4B5563;">Newsletter Signups<br/>${escapeHtml(pulse.totalSubscribersCount)} total</div>
            </td>
            <td style="padding:10px;background:#F5F7F6;border:1px solid #E5E7EB;text-align:center;">
              <div style="font-size:20px;font-weight:700;color:#12261E;">${escapeHtml(pulse.pollination24h.length)}</div>
              <div style="font-size:11px;color:#4B5563;">Pollination Leads<br/>${escapeHtml(pulse.pendingPollination.length)} pending</div>
            </td>
          </tr>
        </table>
        ${orderRowsHtml ? `<h3 style="font-size:14px;color:#12261E;margin:16px 0 8px;">New Shop Orders (Last 24h · KES ${escapeHtml(pulse.orders24hRevenueKes.toLocaleString())})</h3><table style="width:100%;border-collapse:collapse;font-size:12px;">${orderRowsHtml}</table>` : `<p style="font-size:12px;color:#6B7280;">No new shop orders in the last 24 hours (${escapeHtml(pulse.pendingOrders.length)} pending total).</p>`}
        ${contactRowsHtml ? `<h3 style="font-size:14px;color:#12261E;margin:16px 0 8px;">New Contact Inquiries (Last 24h)</h3><table style="width:100%;border-collapse:collapse;font-size:12px;">${contactRowsHtml}</table>` : `<p style="font-size:12px;color:#6B7280;">No new contact form messages in the last 24 hours (${escapeHtml(pulse.openContacts.length)} open total).</p>`}
        ${subListHtml ? `<h3 style="font-size:14px;color:#12261E;margin:16px 0 8px;">New Newsletter Signups (Last 24h)</h3><ul style="font-size:12px;padding-left:18px;margin:0;">${subListHtml}</ul>` : `<p style="font-size:12px;color:#6B7280;">No new newsletter signups in the last 24 hours (${escapeHtml(pulse.totalSubscribersCount)} subscribers total).</p>`}
        <div style="margin-top:22px;text-align:center;">
          <a href="${safeAdminPortalUrl}" style="display:inline-block;background:#1B9157;color:#ffffff;padding:10px 22px;border-radius:8px;text-decoration:none;font-weight:600;font-size:13px;">Open BeeYield Admin Portal</a>
        </div>
      </div>
    </div>
  `.trim();

  const markdown = `### BeeYield Ceba AI Executive Admin Briefing (${today})

| Channel | Last 24 Hours | Open / Total |
| :--- | :--- | :--- |
| **Shop Orders** | **${pulse.orders24h.length}** (KES ${pulse.orders24hRevenueKes.toLocaleString()}) | **${pulse.pendingOrders.length} pending** / ${pulse.totalOrdersCount} total |
| **Contact Inquiries** | **${pulse.contacts24h.length}** | **${pulse.openContacts.length} open** / ${pulse.totalContactsCount} total |
| **Newsletter Signups** | **${pulse.subscribers24h.length}** | **${pulse.totalSubscribersCount}** total subscribers |
| **Pollination Requests** | **${pulse.pollination24h.length}** | **${pulse.pendingPollination.length} pending** / ${pulse.totalPollinationCount} total |

#### Recommended Admin Actions
1. **Orders**: ${pulse.pendingOrders.length > 0 ? `Review and fulfill **${pulse.pendingOrders.length}** pending order(s) in the Orders tab.` : "All orders are currently up to date."}
2. **Contacts**: ${pulse.openContacts.length > 0 ? `Respond to **${pulse.openContacts.length}** open inquiry(s) via info@beeyield.com or timothy@beeyield.com.` : "No unanswered contact inquiries."}
3. **Newsletter**: ${pulse.subscribers24h.length > 0 ? `Welcome **${pulse.subscribers24h.length}** new subscriber(s) (${pulse.totalSubscribersCount} total audience).` : `${pulse.totalSubscribersCount} total newsletter subscribers active.`}
4. **Pollination Leads**: ${pulse.pendingPollination.length > 0 ? `Follow up on **${pulse.pendingPollination.length}** pending farm pollination request(s).` : "No pending pollination requests."}`;

  return { subject, html, markdown };
}

export function synthesizeAdminCebaReply(query: string, pulse: AdminLivePulse): string {
  const q = (query || "").toLowerCase();

  if (q.includes("order") || q.includes("shop") || q.includes("revenue") || q.includes("fulfill")) {
    const list = pulse.pendingOrders.slice(0, 6).map(
      (o) =>
        `- **${o.order_number || o.id?.slice(0, 8) || "Order"}** — ${o.customer_name || o.buyer_name || o.email || "Customer"} · **KES ${(Number(o.total_amount ?? o.total ?? 0)).toLocaleString()}** · Status: \`${o.status || "pending"}\``
    ).join("\n");
    return `### 🛒 Ceba AI Orders Triage
- **New Orders (24h)**: **${pulse.orders24h.length}** (KES ${pulse.orders24hRevenueKes.toLocaleString()})
- **Pending Fulfillment**: **${pulse.pendingOrders.length}** out of **${pulse.totalOrdersCount}** total orders

${list || "_No pending orders currently require fulfillment._"}`;
  }

  if (q.includes("contact") || q.includes("inquir") || q.includes("message") || q.includes("reply")) {
    const list = pulse.openContacts.slice(0, 6).map(
      (c) =>
        `- **${c.name || "Visitor"}** (${c.email || "no email"}) — _${c.subject || c.topic || "General Inquiry"}_: "${String(c.message || "").slice(0, 110)}${String(c.message || "").length > 110 ? "…" : ""}"`
    ).join("\n");
    return `### 📩 Ceba AI Contacts & Inquiries Triage
- **New Contacts (24h)**: **${pulse.contacts24h.length}**
- **Open / Unresolved**: **${pulse.openContacts.length}** out of **${pulse.totalContactsCount}** total

${list || "_All contact inquiries have been addressed._"}

**Suggested Reply Workflow**: Reply directly from \`info@beeyield.com\` or \`timothy@beeyield.com\` and mark resolved in the **Contact** tab.`;
  }

  if (q.includes("newsletter") || q.includes("subscrib") || q.includes("signup")) {
    const list = pulse.subscribers24h.slice(0, 8).map(
      (s) => `- **${s.email || s.subscriber_email || "Subscriber"}** (${s.created_at ? new Date(s.created_at).toLocaleDateString() : "recent"})`
    ).join("\n");
    return `### 📰 Ceba AI Newsletter Growth Summary
- **New Signups (24h)**: **${pulse.subscribers24h.length}**
- **Total Active Subscribers**: **${pulse.totalSubscribersCount}**

${list || "_No new signups in the last 24 hours._"}`;
  }

  return buildAdminDailyDigestHtml(pulse).markdown;
}

export async function sendAdminDailyDigestEmail(params: {
  pulse: AdminLivePulse;
  recipients?: string[];
}): Promise<{ ok: boolean; via: "edge-function" | "fallback"; message: string }> {
  const pref = getAdminDigestPreference();
  const recipients = (params.recipients?.length ? params.recipients : pref.recipients).filter((e) =>
    e.includes("@")
  );
  const { subject, html } = buildAdminDailyDigestHtml(params.pulse);

  try {
    if (!supabaseBeeYield?.functions) {
      return {
        ok: false,
        via: "fallback",
        message: "Supabase BeeYield client is not configured for admin digest dispatch.",
      };
    }
    const token = await resolveAdminAccessToken();
    const { data, error } = await supabaseBeeYield.functions.invoke("admin-ceba-daily-digest", {
      body: { recipients, subject, html },
      ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
    });

    if (!error && data?.ok) {
      const today = new Date().toISOString().slice(0, 10);
      saveAdminDigestPreference({
        lastSentDate: today,
        lastSentAt: new Date().toISOString(),
      });
      return {
        ok: true,
        via: "edge-function",
        message: `Daily digest emailed to ${recipients.join(", ")}`,
      };
    }
    return {
      ok: false,
      via: "fallback",
      message:
        data?.error ||
        error?.message ||
        "Edge function admin-ceba-daily-digest not deployed or RESEND_API_KEY missing.",
    };
  } catch (err: any) {
    return {
      ok: false,
      via: "fallback",
      message: err?.message || "Could not reach admin-ceba-daily-digest function.",
    };
  }
}
