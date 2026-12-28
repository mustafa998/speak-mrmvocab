// Supabase Edge Function: billing  (prepared, NOT active)
// Payments stay off until a provider is chosen, configured and approved.
//
//   POST { "action": "checkout" }  (signed in)  -> 503 { error: "payments_not_active" } while payments are off.
//        When a provider is connected, this returns { url } of the provider's checkout page.
//   POST /billing?action=webhook   (from the payment provider, no user JWT)
//        Signed with HMAC-SHA256 of the raw body, hex, in header "x-billing-signature",
//        using the secret BILLING_WEBHOOK_SECRET. Body:
//        { "event_id", "user_id", "status": "active|trialing|past_due|canceled|incomplete",
//          "current_period_end": ISO, "provider", "customer_id", "subscription_id" }
//        -> writes the learner's row in voice_plans. Without the secret every webhook is refused.
//
// To go live later: pick a provider (e.g. Paddle, Lemon Squeezy, Stripe), add its secrets,
// add the provider's checkout call and map its webhook to the body above, set app_settings.payments_enabled = true
// and app_settings.premium_gating = true. Deploy with "Verify JWT" OFF (the webhook has no user JWT);
// the checkout action checks the user itself.

import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = ["https://speak.mrmvocab.com", "https://mrmvocab.com", "https://www.mrmvocab.com"];
const cors = (o: string | null) => ({
  "Access-Control-Allow-Origin": o && ALLOWED_ORIGINS.includes(o) ? o : ALLOWED_ORIGINS[0],
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin",
});
const json = (b: unknown, s: number, o: string | null) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors(o), "Content-Type": "application/json" } });

async function hmacHex(secret: string, body: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body))))
    .map((b) => b.toString(16).padStart(2, "0")).join("");
}
function sameText(a: string, b: string) {          // constant-time compare
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "POST only" }, 405, origin);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const url = new URL(req.url);

  // ---------- webhook from the payment provider ----------
  if (url.searchParams.get("action") === "webhook") {
    const secret = Deno.env.get("BILLING_WEBHOOK_SECRET");
    if (!secret) return json({ error: "payments_not_active" }, 503, origin);
    const raw = await req.text();
    const sig = (req.headers.get("x-billing-signature") || "").toLowerCase();
    if (!sameText(sig, await hmacHex(secret, raw))) return json({ error: "bad signature" }, 401, origin);
    let ev: Record<string, string>;
    try { ev = JSON.parse(raw); } catch { return json({ error: "bad body" }, 400, origin); }
    const okStatus = ["active", "trialing", "past_due", "canceled", "incomplete"];
    if (!/^[0-9a-f-]{36}$/.test(ev.user_id || "") || !okStatus.includes(ev.status)) return json({ error: "bad event" }, 400, origin);
    const end = ev.current_period_end && !isNaN(Date.parse(ev.current_period_end)) ? new Date(ev.current_period_end).toISOString() : null;
    const { error } = await admin.from("voice_plans").upsert({
      user_id: ev.user_id, plan: "subscriber", status: ev.status, active_until: end,
      provider: String(ev.provider || "unknown").slice(0, 40),
      provider_customer_id: ev.customer_id ? String(ev.customer_id).slice(0, 200) : null,
      provider_subscription_id: ev.subscription_id ? String(ev.subscription_id).slice(0, 200) : null,
      note: "webhook " + String(ev.event_id || "").slice(0, 100), updated_at: new Date().toISOString(),
    }, { onConflict: "user_id" });
    if (error) return json({ error: error.message }, 500, origin);
    return json({ ok: true }, 200, origin);
  }

  // ---------- checkout, started by a signed-in learner ----------
  if (origin && !ALLOWED_ORIGINS.includes(origin)) return json({ error: "Origin not allowed" }, 403, origin);
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u } = await createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!).auth.getUser(jwt);
  if (!u?.user) return json({ error: "Please sign in first." }, 401, origin);
  let body: { action?: string } = {};
  try { body = await req.json(); } catch { /* empty */ }
  if (body.action !== "checkout") return json({ error: "Unknown action" }, 400, origin);
  if (u.user.is_anonymous || !u.user.email) return json({ error: "email_required" }, 400, origin);
  const { data: s } = await admin.from("app_settings").select("value").eq("key", "payments_enabled").maybeSingle();
  if (!s || s.value !== true) return json({ error: "payments_not_active" }, 503, origin);
  return json({ error: "payments_not_active", detail: "No payment provider is connected yet." }, 503, origin);
});
