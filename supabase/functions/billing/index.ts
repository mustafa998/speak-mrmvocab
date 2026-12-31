// Supabase Edge Function: billing — Paddle Billing (Merchant of Record)
//
//   POST /billing?action=webhook   from Paddle (no user JWT). Verified with the Paddle-Signature header
//        (HMAC-SHA256 of "ts:rawBody" with PADDLE_WEBHOOK_SECRET). Subscription events write the
//        learner's row in voice_plans; each event is applied once (billing_events).
//   POST { "action": "portal" }    signed in -> { url } of Paddle's customer portal (cancel, change card,
//        invoices). Needs PADDLE_API_KEY.
//   POST { "action": "refund", "reason" } signed in -> full refund of the latest payment and immediate
//        cancellation, within 10 days of that payment, once per learner (10-day money-back guarantee).
//        The API key also needs: adjustments write, subscriptions write.
//   POST { "action": "sync_payments", "after" } owner only -> reads all completed payments again from Paddle
//        into billing_payments { saved, skipped, next }; call again with "after": next until next is null.
//   Webhook events transaction.completed and adjustment.* save that payment too (what the owner really gets,
//        after tax, fee and refunds). Turn these events on in the Paddle notification destination.
//
// Secrets (Supabase -> Edge Functions -> Secrets), never in the page or the repository:
//   PADDLE_WEBHOOK_SECRET  the notification destination's secret key
//   PADDLE_API_KEY         server API key (permissions: customer portal sessions write, customers read,
//                          subscriptions read+write, transactions read, prices read, adjustments write)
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
  current_billing_period?: { starts_at?: string; ends_at?: string } | null;
  scheduled_change?: { action?: string; effective_at?: string } | null;
  items?: { price?: { billing_cycle?: { interval?: string } } }[];
};

// ---------- payments ledger (billing_payments, see supabase/profit-report.sql) ----------
type Totals = { subtotal?: string; tax?: string; total?: string; grand_total?: string; fee?: string | null; earnings?: string | null; currency_code?: string } | null;
type PaddleTxn = {
  id: string; status: string; subscription_id?: string | null; billed_at?: string | null; created_at?: string;
  custom_data?: { user_id?: string } | null; billing_period?: { starts_at?: string; ends_at?: string } | null;
  details?: { totals?: Totals; adjusted_totals?: Totals; payout_totals?: Totals; adjusted_payout_totals?: Totals };
};
const ZERO_DECIMAL = ["JPY", "KRW", "VND", "CLP"];
// "saved" | "skipped" (not a finished payment of this site); throws when the database refuses
// deno-lint-ignore no-explicit-any
async function savePayment(admin: any, t: PaddleTxn) {
  const paid = t.details?.payout_totals, now = t.details?.adjusted_payout_totals || paid;
  if (t.status !== "completed" || !t.subscription_id || !paid || !now || paid.earnings == null || now.earnings == null) return "skipped";
  const { data: known } = await admin.from("voice_plans").select("user_id").eq("provider", "paddle").eq("provider_subscription_id", t.subscription_id).maybeSingle();
  let uid: string | null = known?.user_id || null;
  const claimed = t.custom_data?.user_id || "";
  if (!uid) {
    if (!/^[0-9a-f-]{36}$/.test(claimed)) return "skipped";            // another product of the same Paddle account
    const { data: au } = await admin.auth.admin.getUserById(claimed);
    uid = au?.user?.id || null;                                        // null: the learner deleted their account
  }
  const cur = paid.currency_code || "USD", unit = ZERO_DECIMAL.includes(cur) ? 1 : 100;
  const amount = (v: string | null | undefined) => Number(v || 0) / unit;
  const left = t.details?.adjusted_totals;                             // what the learner has still paid, after refunds
  const { error } = await admin.from("billing_payments").upsert({
    transaction_id: t.id, user_id: uid, subscription_id: t.subscription_id,
    env: Deno.env.get("PADDLE_ENV") === "sandbox" ? "sandbox" : "live",
    billed_at: t.billed_at || t.created_at, period_start: t.billing_period?.starts_at || null, period_end: t.billing_period?.ends_at || null,
    currency: cur, gross: amount(paid.total), tax: amount(paid.tax), fee: amount(paid.fee), net: amount(now.earnings),
    refunded: !!left && Number(left.total || 0) <= 0 && Number(t.details?.totals?.total || 0) > 0,
    updated_at: new Date().toISOString(),
  }, { onConflict: "transaction_id" });
  if (error) throw new Error("payment: " + error.message);
  return "saved";
}
async function fetchPayment(id: string) {
  const key = Deno.env.get("PADDLE_API_KEY");
  if (!key) throw new Error("PADDLE_API_KEY is not set");
  const r = await fetch(`${API()}/transactions/${encodeURIComponent(id)}`, { headers: { "Authorization": "Bearer " + key } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j?.data?.id) throw new Error("transaction " + r.status);
  return j.data as PaddleTxn;
}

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
    // a payment, a refund or a chargeback: read that payment from Paddle as it is now, and save it
    const txnId = type === "transaction.completed" ? ev.data?.id : type.startsWith("adjustment.") ? (ev.data as { transaction_id?: string } | undefined)?.transaction_id : null;
    if (txnId) {
      try { return json({ ok: true, payment: await savePayment(admin, await fetchPayment(txnId)) }, 200, origin); }
      catch (e) {                                                     // let Paddle's retry apply it
        console.warn("billing:", type, String((e as Error)?.message || e));
        await admin.from("billing_events").delete().eq("event_id", ev.event_id);
        return json({ error: "payment_not_saved" }, 500, origin);
      }
    }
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
      if (!tester) { console.warn("billing: event for a non-tester ignored (payments closed)", s.id); return json({ ok: true, ignored: "not_open_non_tester" }, 200, origin); }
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
      period_started_at: s.current_billing_period?.starts_at || null,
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
  let body: { action?: string; reason?: string; after?: string } = {};
  try { body = await req.json(); } catch { /* empty */ }

  if (body.action === "sync_payments") {
    const asUser = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: "Bearer " + jwt } } });
    const { data: owner } = await asUser.rpc("is_owner");
    if (owner !== true) return json({ error: "forbidden" }, 403, origin);
    const key = Deno.env.get("PADDLE_API_KEY");
    if (!key) return json({ error: "PADDLE_API_KEY is not set" }, 503, origin);
    let after = /^txn_[a-z0-9]+$/.test(body.after || "") ? body.after! : "", saved = 0, skipped = 0;
    try {
      for (let page = 0; page < 5; page++) {                           // 150 payments a call; the page asks again for more
        const q = new URLSearchParams({ status: "completed", order_by: "id[ASC]", per_page: "30", ...(after ? { after } : {}) });
        const r = await fetch(`${API()}/transactions?${q}`, { headers: { "Authorization": "Bearer " + key } });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !Array.isArray(j?.data)) throw new Error("Paddle answered " + r.status);
        for (const t of j.data as PaddleTxn[]) (await savePayment(admin, t)) === "saved" ? saved++ : skipped++;
        if (!j.meta?.pagination?.has_more || !j.data.length) return json({ saved, skipped, next: null }, 200, origin);
        after = j.data[j.data.length - 1].id;
      }
      return json({ saved, skipped, next: after }, 200, origin);
    } catch (e) { return json({ error: String((e as Error)?.message || e).slice(0, 200), saved }, 502, origin); }
  }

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

  if (body.action === "refund") {
    const key = Deno.env.get("PADDLE_API_KEY");
    if (!key) return json({ error: "refund_not_ready" }, 503, origin);
    const H = { "Authorization": "Bearer " + key, "Content-Type": "application/json" };
    const { data: vp } = await admin.from("voice_plans").select("provider, status, provider_subscription_id").eq("user_id", u.user.id).maybeSingle();
    if (!vp || vp.provider !== "paddle" || !vp.provider_subscription_id || !["active", "trialing", "past_due"].includes(vp.status))
      return json({ error: "no_subscription" }, 404, origin);
    const { data: used } = await admin.from("billing_refunds").select("id").eq("user_id", u.user.id).limit(1);
    if (used && used.length) return json({ error: "refund_used" }, 409, origin);

    // the latest completed payment of this subscription, checked at Paddle (not trusted from the page)
    const q = new URLSearchParams({ subscription_id: vp.provider_subscription_id, status: "completed", order_by: "billed_at[DESC]", per_page: "1" });
    const tr = await fetch(`${API()}/transactions?${q}`, { headers: H });
    const tj = await tr.json().catch(() => ({}));
    const txn = tj?.data?.[0];
    if (!tr.ok || !txn?.id) { console.warn("refund: no transaction", tr.status, JSON.stringify(tj).slice(0, 300)); return json({ error: "refund_failed" }, 502, origin); }
    const paidAt = Date.parse(txn.billed_at || txn.created_at || "");
    if (!paidAt || Date.now() - paidAt > 10 * 864e5) return json({ error: "refund_window_closed" }, 403, origin);

    const reason = String(body.reason || "").replace(/\s+/g, " ").trim().slice(0, 300) || "not given";
    // reserve first, so a double click cannot refund twice (transaction_id is unique)
    const { error: resErr } = await admin.from("billing_refunds").insert({ user_id: u.user.id, transaction_id: txn.id, subscription_id: vp.provider_subscription_id, reason });
    if (resErr) return json({ error: "refund_used" }, 409, origin);

    const ar = await fetch(`${API()}/adjustments`, { method: "POST", headers: H,
      body: JSON.stringify({ action: "refund", type: "full", transaction_id: txn.id, reason: "10-day money-back guarantee (self-service). Learner's reason: " + reason }) });
    const aj = await ar.json().catch(() => ({}));
    if (!ar.ok || !aj?.data?.id) {
      console.warn("refund: adjustment failed", ar.status, JSON.stringify(aj).slice(0, 300));
      await admin.from("billing_refunds").delete().eq("transaction_id", txn.id);
      return json({ error: "refund_failed" }, 502, origin);
    }
    const cr = await fetch(`${API()}/subscriptions/${encodeURIComponent(vp.provider_subscription_id)}/cancel`, { method: "POST", headers: H,
      body: JSON.stringify({ effective_from: "immediately" }) });
    if (!cr.ok) console.warn("refund: cancel failed", cr.status, (await cr.text()).slice(0, 300));
    await admin.from("billing_refunds").update({ adjustment_id: aj.data.id, amount: aj.data.totals?.total || null,
      currency: aj.data.currency_code || null, status: cr.ok ? "refunded" : "refunded_cancel_failed" }).eq("transaction_id", txn.id);
    await admin.from("voice_plans").update({ status: "canceled", active_until: new Date().toISOString(), updated_at: new Date().toISOString(),
      note: "self-service refund" }).eq("user_id", u.user.id);
    return json({ ok: true, refund_status: aj.data.status, canceled: cr.ok }, 200, origin);
  }

  return json({ error: "Unknown action" }, 400, origin);
});
