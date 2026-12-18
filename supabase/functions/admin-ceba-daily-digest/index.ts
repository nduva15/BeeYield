import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");
const ADMIN_DIGEST_CRON_SECRET = (Deno.env.get("ADMIN_DIGEST_CRON_SECRET") || "").trim();

const DEFAULT_RECIPIENTS = ["timothy@beeyield.com", "info@beeyield.com"];
const DEFAULT_ADMIN_EMAILS = [
  "timothy@beeyield.com",
  "info@beeyield.com",
  "timothynduva349@gmail.com",
];
const DEFAULT_ALLOWED_ORIGINS = [
  "https://www.beeyield.com",
  "https://beeyield.com",
  "http://localhost:5173",
  "http://localhost:8080",
];
const MAX_CALLER_HTML_LENGTH = 100_000;
const MAX_SUBJECT_LENGTH = 200;

function parseCsvEnv(name: string): string[] {
  const raw = Deno.env.get(name) || "";
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function getAllowedOrigins(): Set<string> {
  const origins = new Set<string>(DEFAULT_ALLOWED_ORIGINS);
  for (const origin of parseCsvEnv("ALLOWED_ORIGINS")) {
    origins.add(origin.replace(/\/+$/, ""));
  }
  return origins;
}

function buildCorsHeaders(req: Request): { headers: Record<string, string>; originAllowed: boolean } {
  const originHeader = (req.headers.get("origin") || "").trim().replace(/\/+$/, "");
  const allowedOrigins = getAllowedOrigins();
  const originMatched = Boolean(originHeader && allowedOrigins.has(originHeader));

  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  if (originMatched) {
    headers["Access-Control-Allow-Origin"] = originHeader;
  }
  return {
    headers,
    originAllowed: !originHeader || originMatched,
  };
}

function constantTimeEquals(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const aBytes = enc.encode(a);
  const bBytes = enc.encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0 && aBytes.length > 0;
}

function getAdminEmailAllowlist(): Set<string> {
  const allowed = new Set<string>(DEFAULT_ADMIN_EMAILS.map((e) => e.toLowerCase()));
  const superAdmin = (Deno.env.get("SUPER_ADMIN_EMAIL") || "").trim().toLowerCase();
  if (superAdmin) allowed.add(superAdmin);
  for (const email of parseCsvEnv("ADMIN_ALLOWED_EMAILS")) {
    allowed.add(email.toLowerCase());
  }
  return allowed;
}

function getRecipientAllowlist(verifiedAdminEmail?: string | null): Set<string> {
  const allowed = new Set<string>(DEFAULT_RECIPIENTS.map((e) => e.toLowerCase()));
  for (const email of parseCsvEnv("ADMIN_DIGEST_ALLOWED_RECIPIENTS")) {
    allowed.add(email.toLowerCase());
  }
  if (verifiedAdminEmail && verifiedAdminEmail.includes("@")) {
    allowed.add(verifiedAdminEmail.trim().toLowerCase());
  }
  return allowed;
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function resolveAdminPortalUrl(): string {
  const raw = (Deno.env.get("PRIVATE_ADMIN_URL") || "").trim();
  if (raw && /^https?:\/\/[^\s"'<>]+$/i.test(raw)) {
    return raw.replace(/\/+$/, "");
  }
  return "https://www.beeyield.com";
}

function validateCallerHtml(html: string): { ok: true; value: string } | { ok: false; error: string } {
  if (html.length > MAX_CALLER_HTML_LENGTH) {
    return { ok: false, error: `HTML payload exceeds maximum allowed size (${MAX_CALLER_HTML_LENGTH} bytes).` };
  }
  const dangerousPatterns: Array<[RegExp, string]> = [
    [/<\s*script\b/i, "Disallowed <script> tag in HTML payload."],
    [/<\s*iframe\b/i, "Disallowed <iframe> tag in HTML payload."],
    [/<\s*(?:object|embed)\b/i, "Disallowed embedded object tag in HTML payload."],
    [/\bjavascript\s*:/i, "Disallowed javascript: URI in HTML payload."],
    [/\bvbscript\s*:/i, "Disallowed vbscript: URI in HTML payload."],
    [/\bdata\s*:\s*text\/html/i, "Disallowed data:text/html URI in HTML payload."],
    [/\bon[a-z]+\s*=/i, "Disallowed inline event handler attribute in HTML payload."],
  ];
  for (const [pattern, message] of dangerousPatterns) {
    if (pattern.test(html)) {
      return { ok: false, error: message };
    }
  }
  return { ok: true, value: html };
}

function sanitizeSubject(raw: unknown): string {
  return String(raw ?? "")
    .replace(/[\r\n]+/g, " ")
    .trim()
    .slice(0, MAX_SUBJECT_LENGTH);
}

async function authenticateRequest(req: Request): Promise<
  | { ok: true; mode: "cron"; adminEmail: null }
  | { ok: true; mode: "admin_jwt"; adminEmail: string | null }
  | { ok: false; status: 401 | 403; error: string }
> {
  const cronHeader = (req.headers.get("x-cron-secret") || "").trim();
  if (cronHeader) {
    if (ADMIN_DIGEST_CRON_SECRET && constantTimeEquals(cronHeader, ADMIN_DIGEST_CRON_SECRET)) {
      return { ok: true, mode: "cron", adminEmail: null };
    }
    return { ok: false, status: 401, error: "Invalid cron secret." };
  }

  const authHeader = (req.headers.get("authorization") || "").trim();
  if (!authHeader.toLowerCase().startsWith("bearer ")) {
    return { ok: false, status: 401, error: "Missing admin authorization or cron secret." };
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return { ok: false, status: 401, error: "Empty bearer token." };
  }

  const supabaseKey = SUPABASE_SERVICE_ROLE_KEY || SUPABASE_ANON_KEY;
  if (!SUPABASE_URL || !supabaseKey) {
    return { ok: false, status: 401, error: "Supabase auth verification is not configured." };
  }

  const authClient = createClient(SUPABASE_URL, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await authClient.auth.getUser(token);
  if (error || !data?.user) {
    return { ok: false, status: 401, error: "Invalid or expired bearer token." };
  }

  const user = data.user;
  const email = (user.email || "").trim().toLowerCase();
  const appRole = String(user.app_metadata?.role || "").trim().toLowerCase();
  const allowedAdminEmails = getAdminEmailAllowlist();

  if (appRole === "admin" || (email && allowedAdminEmails.has(email))) {
    return { ok: true, mode: "admin_jwt", adminEmail: email || null };
  }

  return { ok: false, status: 403, error: "Admin privileges required to dispatch daily digest." };
}

serve(async (req) => {
  const { headers: corsHeaders, originAllowed } = buildCorsHeaders(req);

  if (req.method === "OPTIONS") {
    if (!originAllowed) {
      return new Response(JSON.stringify({ ok: false, error: "Origin not allowed." }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 403,
      });
    }
    return new Response("ok", { headers: corsHeaders, status: 200 });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ ok: false, error: "Method not allowed." }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 405,
    });
  }

  if (!originAllowed) {
    return new Response(JSON.stringify({ ok: false, error: "Origin not allowed." }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 403,
    });
  }

  try {
    // 1. Authenticate BEFORE any database reads or Resend API calls
    const auth = await authenticateRequest(req);
    if (!auth.ok) {
      return new Response(JSON.stringify({ ok: false, error: auth.error }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: auth.status,
      });
    }

    let body: Record<string, any> = {};
    try {
      body = await req.json();
    } catch {
      body = {};
    }

    // 2. Enforce strict recipient allowlist (prevents open email relay)
    const recipientAllowlist = getRecipientAllowlist(auth.adminEmail);
    let recipients: string[] = [...DEFAULT_RECIPIENTS];
    if (Array.isArray(body.recipients) && body.recipients.length > 0) {
      const normalized = body.recipients
        .filter((e: unknown): e is string => typeof e === "string")
        .map((e: string) => e.trim().toLowerCase())
        .filter((e: string) => e.includes("@"));
      const disallowed = normalized.filter((e: string) => !recipientAllowlist.has(e));
      if (disallowed.length > 0) {
        return new Response(
          JSON.stringify({
            ok: false,
            error: "One or more requested recipients are not in the admin digest allowlist.",
          }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 403 }
        );
      }
      const allowedUnique = Array.from(new Set(normalized));
      if (allowedUnique.length === 0) {
        return new Response(
          JSON.stringify({ ok: false, error: "No valid allowlisted recipients provided." }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
        );
      }
      recipients = allowedUnique;
    }

    let subject: string = sanitizeSubject(body.subject);
    let html = "";

    // 3. Only verified admin JWT callers may provide custom HTML, subject to validation
    if (auth.mode === "admin_jwt" && typeof body.html === "string" && body.html.trim().length > 0) {
      const htmlCheck = validateCallerHtml(body.html);
      if (!htmlCheck.ok) {
        return new Response(JSON.stringify({ ok: false, error: htmlCheck.error }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 400,
        });
      }
      html = htmlCheck.value;
    }

    // If invoked via daily cron (or no pre-rendered HTML provided), query live 24h Supabase tables
    if (!html && SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY) {
      const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
      const sinceIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const todayLabel = new Date().toISOString().slice(0, 10);

      const [ordersRes, contactsRes, newsletterRes, pollinationRes] = await Promise.allSettled([
        supabase.from("orders").select("id, customer_name, total_amount, status, created_at").gte("created_at", sinceIso).order("created_at", { ascending: false }).limit(25),
        supabase.from("contact_messages").select("id, name, email, subject, status, created_at").gte("created_at", sinceIso).order("created_at", { ascending: false }).limit(25),
        supabase.from("newsletter_subscribers").select("id, email, created_at").gte("created_at", sinceIso).order("created_at", { ascending: false }).limit(50),
        supabase.from("pollination_requests").select("id, name, crop_type, acreage, status, created_at").gte("created_at", sinceIso).order("created_at", { ascending: false }).limit(25),
      ]);

      const newOrders = ordersRes.status === "fulfilled" && Array.isArray(ordersRes.value.data) ? ordersRes.value.data : [];
      const newContacts = contactsRes.status === "fulfilled" && Array.isArray(contactsRes.value.data) ? contactsRes.value.data : [];
      const newSubs = newsletterRes.status === "fulfilled" && Array.isArray(newsletterRes.value.data) ? newsletterRes.value.data : [];
      const newPollination = pollinationRes.status === "fulfilled" && Array.isArray(pollinationRes.value.data) ? pollinationRes.value.data : [];

      const orderRev = newOrders.reduce((s: number, o: any) => s + (Number(o.total_amount) || 0), 0);
      const safeToday = escapeHtml(todayLabel);
      const safeOrdersCount = escapeHtml(newOrders.length);
      const safeOrderRev = escapeHtml(orderRev.toLocaleString());
      const safeContactsCount = escapeHtml(newContacts.length);
      const safeSubsCount = escapeHtml(newSubs.length);
      const safePollinationCount = escapeHtml(newPollination.length);
      const safeAdminPortalUrl = escapeHtml(resolveAdminPortalUrl());

      subject =
        subject ||
        `BeeYield Ceba AI Daily Digest (${todayLabel}) — ${newOrders.length} Orders · ${newContacts.length} Contacts · ${newSubs.length} Signups`;

      html = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 640px; margin: 0 auto; color: #111827; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden;">
          <div style="background: #12261E; color: #ffffff; padding: 20px 24px; border-bottom: 3px solid #F59E0B;">
            <h2 style="margin: 0; font-size: 18px;">BeeYield · Ceba AI Daily Admin Briefing</h2>
            <p style="margin: 4px 0 0; font-size: 12px; color: #D1FAE5;">Last 24 Hours Summary · ${safeToday}</p>
          </div>
          <div style="padding: 20px 24px;">
            <table style="width: 100%; border-collapse: collapse; margin-bottom: 18px;">
              <tr>
                <td style="padding: 10px; background: #F5F7F6; border: 1px solid #E5E7EB; text-align: center;">
                  <div style="font-size: 20px; font-weight: 700; color: #12261E;">${safeOrdersCount}</div>
                  <div style="font-size: 11px; color: #4B5563;">New Orders (KES ${safeOrderRev})</div>
                </td>
                <td style="padding: 10px; background: #F5F7F6; border: 1px solid #E5E7EB; text-align: center;">
                  <div style="font-size: 20px; font-weight: 700; color: #12261E;">${safeContactsCount}</div>
                  <div style="font-size: 11px; color: #4B5563;">New Contacts</div>
                </td>
                <td style="padding: 10px; background: #F5F7F6; border: 1px solid #E5E7EB; text-align: center;">
                  <div style="font-size: 20px; font-weight: 700; color: #12261E;">${safeSubsCount}</div>
                  <div style="font-size: 11px; color: #4B5563;">Newsletter Signups</div>
                </td>
                <td style="padding: 10px; background: #F5F7F6; border: 1px solid #E5E7EB; text-align: center;">
                  <div style="font-size: 20px; font-weight: 700; color: #12261E;">${safePollinationCount}</div>
                  <div style="font-size: 11px; color: #4B5563;">Pollination Leads</div>
                </td>
              </tr>
            </table>
            <p style="font-size: 13px; color: #374151; line-height: 1.5;">
              Open the <strong>BeeYield Admin Portal → Ceba AI</strong> to triage pending orders, draft replies to new contacts, and review subscriber growth.
            </p>
            <div style="margin-top: 20px; text-align: center;">
              <a href="${safeAdminPortalUrl}" style="display: inline-block; background: #1B9157; color: #ffffff; padding: 10px 22px; border-radius: 8px; text-decoration: none; font-weight: 600; font-size: 13px;">
                Open BeeYield Admin Portal
              </a>
            </div>
          </div>
        </div>
      `;
    }

    if (!html) {
      return new Response(
        JSON.stringify({ ok: false, error: "Digest HTML content could not be generated." }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 400 }
      );
    }

    if (!RESEND_API_KEY) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: "RESEND_API_KEY is not configured in Supabase Edge Function secrets.",
          recipients,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 503 }
      );
    }

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: "BeeYield Ceba AI <notifications@beeyield.com>",
        to: recipients,
        subject: subject || "BeeYield Ceba AI Daily Admin Digest",
        html,
      }),
    });

    const data = await res.json();
    return new Response(
      JSON.stringify({ ok: res.ok, recipients, providerStatus: res.status, data }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: res.ok ? 200 : 502,
      }
    );
  } catch (error: any) {
    return new Response(
      JSON.stringify({ ok: false, error: error?.message || "Failed to send digest" }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 500 }
    );
  }
});
