// Supabase Edge Function: billing — Paddle Billing (Merchant of Record)
//
//   POST /billing?action=webhook   from Paddle (no user JWT). Verified with the Paddle-Signature header
//        (HMAC-SHA256 of "ts:rawBody" with PADDLE_WEBHOOK_SECRET). Subscription events write the
//        learner's row in voice_plans; each event is applied once (billing_events).
//   POST { "action": "portal" }    signed in -> { url } of Paddle's customer portal (cancel, change card,
//        invoices). Needs PADDLE_API_KEY.
//
// Secrets (Supabase -> Edge Functions -> Secrets), never in the page or the repository:
//   PADDLE_WEBHOOK_SECRET  the notification destination's secret key
//   PADDLE_API_KEY         server API key (permissions: customer portal sessions write, customers read,
//                          subscriptions read, transactions read, prices read)
//   PADDLE_ENV             "live" (default) or "sandbox": which Paddle API the portal uses.
// While app_settings.payments_enabled is false (and always in sandbox, where test cards are free),
// only the owner's accounts listed in voice_plan_emails can be given a subscription.
// Deploy with "Verify JWT" OFF: the webhook has no user JWT; the portal action checks the user itself.

import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = ["https://speak.mrmvocab.com", "https://mrmvocab.com", "https://www.mrmvocab.com"];
const cors = (o: string | null) => ({
  "Access-Control-Allow-Origin": o && ALLOWED_ORIGINS.includes(o) ? o : ALLOWED_ORIGINS[0],
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin",
});
const json = (b: unknown, s: number, o: string | null) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors(o), "Content-Type": "application/json" } });
const API = () => (Deno.env.get("PADDLE_ENV") === "sandbox" ? "https://sandbox-api.paddle.com" : "https://api.paddle.com");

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
// Paddle-Signature: ts=1671552777;h1=abc...;h1=def...  (several h1 during secret rotation)
async function paddleSignatureOk(header: string, raw: string, secret: string) {
  const parts = header.split(";").map((p) => p.trim().split("="));
  const ts = parts.find((p) => p[0] === "ts")?.[1];
  const h1s = parts.filter((p) => p[0] === "h1").map((p) => (p[1] || "").toLowerCase());
  if (!ts || !h1s.length) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;      // older than 5 minutes: replay
  const want = await hmacHex(secret, ts + ":" + raw);
  return h1s.some((h) => sameText(h, want));
}

type PaddleSub = {
  id: string; status: string; customer_id?: string;
  custom_data?: { user_id?: string } | null;
  current_billing_period?: { ends_at?: string } | null;
  scheduled_change?: { action?: string; effective_at?: string } | null;
  items?: { price?: { billing_cycle?: { interval?: string } } }[];
};

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "POST only" }, 405, origin);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const url = new URL(req.url);

  // ---------- webhook from Paddle ----------
  if (url.searchParams.get("action") === "webhook") {
    const secret = Deno.env.get("PADDLE_WEBHOOK_SECRET");
    if (!secret) return json({ error: "payments_not_active" }, 503, origin);
    const raw = await req.text();
    if (!(await paddleSignatureOk(req.headers.get("paddle-signature") || "", raw, secret))) return json({ error: "bad signature" }, 401, origin);
    let ev: { event_id?: string; event_type?: string; occurred_at?: string; data?: PaddleSub };
    try { ev = JSON.parse(raw); } catch { return json({ error: "bad body" }, 400, origin); }
    const type = String(ev.event_type || "");
    if (!ev.event_id || !type) return json({ error: "bad event" }, 400, origin);

    // apply each event once
    const { error: dup } = await admin.from("billing_events").insert({ event_id: ev.event_id, event_type: type, payload: ev });
    if (dup) return json({ ok: true, duplicate: true }, 200, origin);
    if (!type.startsWith("subscription.") || !ev.data?.id) return json({ ok: true, ignored: type }, 200, origin);

    const s = ev.data;
    let uid = s.custom_data?.user_id || "";
    if (!/^[0-9a-f-]{36}$/.test(uid)) {
      const { data: known } = await admin.from("voice_plans").select("user_id").eq("provider", "paddle").eq("provider_subscription_id", s.id).maybeSingle();
      uid = known?.user_id || "";
    }
    if (!uid) { console.warn("billing: no user for", s.id, type); return json({ ok: true, unmatched: true }, 200, origin); }
    await admin.from("billing_events").update({ user_id: uid }).eq("event_id", ev.event_id);

    // until payments are opened (and always in sandbox), only the owner's own accounts may subscribe
    const { data: open } = await admin.from("app_settings").select("value").eq("key", "payments_enabled").maybeSingle();
    if (Deno.env.get("PADDLE_ENV") === "sandbox" || open?.value !== true) {
      const { data: au } = await admin.auth.admin.getUserById(uid);
      const email = (au?.user?.email || "").toLowerCase();
      const { data: tester } = email ? await admin.from("voice_plan_emails").select("email").eq("email", email).maybeSingle() : { data: null };
      if (!tester) { console.warn("billing: sandbox event for a non-tester ignored", s.id); return json({ ok: true, ignored: "not_open_non_tester" }, 200, origin); }
    }

    // ignore an event older than the one already applied
    const at = ev.occurred_at && !isNaN(Date.parse(ev.occurred_at)) ? new Date(ev.occurred_at).toISOString() : new Date().toISOString();
    const { data: cur } = await admin.from("voice_plans").select("provider_event_at, unlimited").eq("user_id", uid).maybeSingle();
    if (cur?.provider_event_at && Date.parse(cur.provider_event_at) > Date.parse(at)) return json({ ok: true, stale: true }, 200, origin);

    const status = ["active", "trialing", "past_due", "paused", "canceled"].includes(s.status) ? s.status : "incomplete";
    const ends = s.current_billing_period?.ends_at;
    // paid time runs to the end of the billing period, plus one day while Paddle retries a renewal
    const activeUntil = (status === "active" || status === "trialing" || status === "past_due") && ends
      ? new Date(Date.parse(ends) + 864e5).toISOString() : new Date().toISOString();
    const cancelAt = s.scheduled_change?.action === "cancel" ? s.scheduled_change.effective_at || null : null;
    const { error } = await admin.from("voice_plans").upsert({
      user_id: uid, plan: "subscriber", status, active_until: activeUntil, cancel_at: cancelAt,
      billing_interval: s.items?.[0]?.price?.billing_cycle?.interval || null,
      provider: "paddle", provider_customer_id: s.customer_id || null, provider_subscription_id: s.id,
      provider_event_at: at, unlimited: cur?.unlimited ?? false,
      note: "paddle " + type, updated_at: new Date().toISOString(),
    }, { onConflict: "user_id" });
    if (error) {                                                      // Paddle retries on 5xx: let the retry apply it
      await admin.from("billing_events").delete().eq("event_id", ev.event_id);
      return json({ error: error.message }, 500, origin);
    }
    return json({ ok: true }, 200, origin);
  }

  // ---------- actions of a signed-in learner ----------
  if (origin && !ALLOWED_ORIGINS.includes(origin)) return json({ error: "Origin not allowed" }, 403, origin);
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u } = await createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!).auth.getUser(jwt);
  if (!u?.user) return json({ error: "Please sign in first." }, 401, origin);
  let body: { action?: string } = {};
  try { body = await req.json(); } catch { /* empty */ }

  if (body.action === "portal") {
    const key = Deno.env.get("PADDLE_API_KEY");
    if (!key) return json({ error: "portal_not_ready" }, 503, origin);
    const { data: vp } = await admin.from("voice_plans").select("provider, provider_customer_id, provider_subscription_id").eq("user_id", u.user.id).maybeSingle();
    if (!vp || vp.provider !== "paddle" || !vp.provider_customer_id) return json({ error: "no_subscription" }, 404, origin);
    const r = await fetch(`${API()}/customers/${encodeURIComponent(vp.provider_customer_id)}/portal-sessions`, {
      method: "POST", headers: { "Authorization": "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify(vp.provider_subscription_id ? { subscription_ids: [vp.provider_subscription_id] } : {}),
    });
    const j = await r.json().catch(() => ({}));
    const link = j?.data?.urls?.general?.overview;
    if (!r.ok || !link) { console.warn("portal", r.status, JSON.stringify(j).slice(0, 300)); return json({ error: "portal_failed" }, 502, origin); }
    return json({ url: link }, 200, origin);
  }

  return json({ error: "Unknown action" }, 400, origin);
});
