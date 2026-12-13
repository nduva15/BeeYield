import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

const DEFAULT_RECIPIENTS = ["timothy@beeyield.com", "info@beeyield.com"];

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    let body: Record<string, any> = {};
    try {
      body = await req.json();
    } catch {
      body = {};
    }

    const recipients: string[] =
      Array.isArray(body.recipients) && body.recipients.length > 0
        ? body.recipients.filter((e: unknown) => typeof e === "string" && e.includes("@"))
        : DEFAULT_RECIPIENTS;

    let subject: string = body.subject || "";
    let html: string = body.html || "";

    // If invoked via daily cron (no pre-rendered HTML), query live 24h Supabase tables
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
      subject =
        subject ||
        `BeeYield Ceba AI Daily Digest (${todayLabel}) — ${newOrders.length} Orders · ${newContacts.length} Contacts · ${newSubs.length} Signups`;

      html = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 640px; margin: 0 auto; color: #111827; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden;">
          <div style="background: #12261E; color: #ffffff; padding: 20px 24px; border-bottom: 3px solid #F59E0B;">
            <h2 style="margin: 0; font-size: 18px;">BeeYield · Ceba AI Daily Admin Briefing</h2>
            <p style="margin: 4px 0 0; font-size: 12px; color: #D1FAE5;">Last 24 Hours Summary · ${todayLabel}</p>
          </div>
          <div style="padding: 20px 24px;">
            <table style="width: 100%; border-collapse: collapse; margin-bottom: 18px;">
              <tr>
                <td style="padding: 10px; background: #F5F7F6; border: 1px solid #E5E7EB; text-align: center;">
                  <div style="font-size: 20px; font-weight: 700; color: #12261E;">${newOrders.length}</div>
                  <div style="font-size: 11px; color: #4B5563;">New Orders (KES ${orderRev.toLocaleString()})</div>
                </td>
                <td style="padding: 10px; background: #F5F7F6; border: 1px solid #E5E7EB; text-align: center;">
                  <div style="font-size: 20px; font-weight: 700; color: #12261E;">${newContacts.length}</div>
                  <div style="font-size: 11px; color: #4B5563;">New Contacts</div>
                </td>
                <td style="padding: 10px; background: #F5F7F6; border: 1px solid #E5E7EB; text-align: center;">
                  <div style="font-size: 20px; font-weight: 700; color: #12261E;">${newSubs.length}</div>
                  <div style="font-size: 11px; color: #4B5563;">Newsletter Signups</div>
                </td>
                <td style="padding: 10px; background: #F5F7F6; border: 1px solid #E5E7EB; text-align: center;">
                  <div style="font-size: 20px; font-weight: 700; color: #12261E;">${newPollination.length}</div>
                  <div style="font-size: 11px; color: #4B5563;">Pollination Leads</div>
                </td>
              </tr>
            </table>
            <p style="font-size: 13px; color: #374151; line-height: 1.5;">
              Open the <strong>BeeYield Admin Portal → Ceba AI</strong> to triage pending orders, draft replies to new contacts, and review subscriber growth.
            </p>
            <div style="margin-top: 20px; text-align: center;">
              <a href="https://www.beeyield.com/admin" style="display: inline-block; background: #1B9157; color: #ffffff; padding: 10px 22px; border-radius: 8px; text-decoration: none; font-weight: 600; font-size: 13px;">
                Open BeeYield Admin Portal
              </a>
            </div>
          </div>
        </div>
      `;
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
