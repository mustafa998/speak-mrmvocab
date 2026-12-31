// Supabase Edge Function: gemini-token
// Gives a signed-in learner a short-lived, single-use Gemini Live token.
// The real Gemini API key stays here, in the function's secrets (GEMINI_API_KEY).
//
//   POST { "action": "models" }                 -> { models: [{ name, displayName }] }
//   POST { "action": "token", "model": "..." }  -> { token, model, expires, call, remaining_sec, plan }
//        402 { error: "no_minutes", plan, reason } when today's minutes are used up
//   POST { "action": "token", "model": "...", "trial": "ielts_mock" } -> the same, for the one free IELTS mock test
//        of a free account (its own 17 minutes; the daily minutes are not used), or 402 { error: "no_trial" }
//   POST { "action": "status" }                 -> { plan, remaining_sec, used_today_sec, reason, next_reset, ielts_trial }
//   POST { "action": "end", "call": id, "usage": {...} }   -> status (the page reports the end of a call)
//   POST { "action": "usage", "call": id, "usage": {...} } -> { ok } (Gemini tokens so far, once a minute;
//        running totals, saved by save_call_usage, see supabase/profit-report.sql)
//
// Deploy: Supabase dashboard -> Edge Functions -> Deploy a new function -> name "gemini-token",
// paste this file, keep "Verify JWT" ON. Then Edge Functions -> Secrets -> add GEMINI_API_KEY.

import { GoogleGenAI, Modality } from "npm:@google/genai@3.12.0";
import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = ["https://speak.mrmvocab.com", "https://mrmvocab.com", "https://www.mrmvocab.com"];

function cors(origin: string | null) {
  const o = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": o,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function json(body: unknown, status: number, origin: string | null) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(origin), "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "POST only" }, 405, origin);
  if (origin && !ALLOWED_ORIGINS.includes(origin)) return json({ error: "Origin not allowed" }, 403, origin);

  // Only signed-in learners may get a token.
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!);
  const { data: userData, error: userErr } = await sb.auth.getUser(jwt);
  if (userErr || !userData?.user) return json({ error: "Please sign in first." }, 401, origin);

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return json({ error: "GEMINI_API_KEY is not set in the function's secrets." }, 500, origin);

  let body: { action?: string; model?: string; call?: string; usage?: unknown; trial?: string } = {};
  try { body = await req.json(); } catch { /* empty body */ }

  // ---- voice minutes (see the voice_minutes migration for the rules) ----
  const user = userData.user;
  const guest = !!user.is_anonymous || !user.email;
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  const ipHash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("nella-ip:" + ip))))
    .map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
  const status = async () => {
    const { data, error } = await admin.rpc("voice_status", { uid: user.id, is_guest: guest });
    if (error) throw new Error("minutes: " + error.message);
    return data as { plan: string; remaining_sec: number; used_today_sec: number; reason: string | null; next_reset: string };
  };
  // the one free IELTS mock test (trial): { state: none | available | active | used, remaining_sec }
  const trialState = async () => {
    if (guest) return { state: "none" } as { state: string; remaining_sec?: number };
    const { data, error } = await admin.rpc("ielts_trial_state", { uid: user.id });
    if (error) { console.warn("trial:", error.message); return { state: "none" }; }
    return data as { state: string; remaining_sec?: number };
  };
  const endOpen = async (callId: string | null) => {
    if (!callId || !/^[0-9a-f-]{36}$/.test(callId)) return;
    await admin.from("voice_calls").update({ ended_at: new Date().toISOString() }).eq("user_id", user.id).eq("id", callId).is("ended_at", null).gt("expires_at", new Date().toISOString());
  };

  // the tokens Gemini counted for a call of this learner; a problem here never stops a call
  const saveUsage = async (callId: unknown, usage: unknown) => {
    if (typeof callId !== "string" || !/^[0-9a-f-]{36}$/.test(callId) || !usage || typeof usage !== "object") return false;
    const { data, error } = await admin.rpc("save_call_usage", { p_call: callId, p_user: user.id, u: usage });
    if (error) console.warn("usage:", error.message);
    return data === true;
  };

  try {
    const ai = new GoogleGenAI({ apiKey });

    if (body.action === "models") {
      // Models that support the Live API (bidiGenerateContent).
      const models: { name: string; displayName?: string }[] = [];
      let total = 0; const all: string[] = [];
      const pager = await ai.models.list({ config: { pageSize: 200 } });
      for await (const m of pager) {
        total++;
        const actions = (m.supportedActions || []) as string[];
        const name = m.name || "";
        all.push(name.replace("models/", "") + " [" + actions.join(",") + "]");
        if (actions.includes("bidiGenerateContent") || /live|native-audio/i.test(name)) models.push({ name, displayName: m.displayName });
      }
      console.log(`models: ${total} total, ${models.length} live:`, models.map((m) => m.name).join(", "));
      console.log("all models: " + all.join(" | "));
      return json({ models, total }, 200, origin);
    }

    if (body.action === "status") return json({ ...(await status()), ielts_trial: await trialState() }, 200, origin);

    if (body.action === "end") {
      // the page reports that the call (or this part of it) ended
      await endOpen(typeof body.call === "string" ? body.call : null);
      await saveUsage(body.call, body.usage);
      return json({ ...(await status()), ielts_trial: await trialState() }, 200, origin);
    }

    if (body.action === "usage") return json({ ok: await saveUsage(body.call, body.usage) }, 200, origin);

    if (body.action === "token") {
      const model = String(body.model || "");
      if (!/^models\/[\w.\-]+$/.test(model)) return json({ error: "Choose a model." }, 400, origin);
      // the free mock test: its own time, never the daily minutes
      if (body.trial === "ielts_mock") {
        const tr = await trialState();
        const left = tr.state === "available" || tr.state === "active" ? (tr.remaining_sec || 0) : 0;
        if (left < 30) return json({ ...(await status()), ielts_trial: tr, error: "no_trial" }, 402, origin);
        const now = Date.now(), lifeMs = Math.min(left + 15, 20 * 60) * 1000;
        const { data: call, error: ce } = await admin.from("voice_calls")
          .insert({ user_id: user.id, model, expires_at: new Date(now + lifeMs).toISOString(), guest: false, trial: true, mode: "ielts" }).select("id").single();
        if (ce) return json({ error: "Could not start the call: " + ce.message }, 500, origin);
        const token = await ai.authTokens.create({
          config: {
            uses: 1, expireTime: new Date(now + lifeMs).toISOString(), newSessionExpireTime: new Date(now + 60 * 1000).toISOString(),
            liveConnectConstraints: { model, config: { responseModalities: [Modality.AUDIO] } }, lockAdditionalFields: [], httpOptions: { apiVersion: "v1alpha" },
          },
        }).catch(async (e) => { await admin.from("voice_calls").update({ ended_at: new Date().toISOString() }).eq("id", call.id); throw e; });
        return json({ token: token.name, model, expires: now + lifeMs, call: call.id, remaining_sec: left, plan: "trial" }, 200, origin);
      }
      // the page ends its previous part first (action "end"); a call still open elsewhere keeps its time reserved
      const st = await status();
      const { data: open } = await admin.from("voice_calls").select("expires_at").eq("user_id", user.id).eq("trial", false).is("ended_at", null).gt("expires_at", new Date().toISOString());
      st.remaining_sec = Math.max(0, st.remaining_sec - Math.round((open || []).reduce((a, c) => a + (Date.parse(c.expires_at) - Date.now()) / 1000, 0)));
      if (st.remaining_sec < 10) return json({ ...st, error: "no_minutes" }, 402, origin);
      if (guest) {
        // guests: at most 15 minutes a day from one network, so new guest accounts cannot go on forever
        const since = new Date(Date.now() - 864e5).toISOString();
        const { data: rows } = await admin.from("voice_calls").select("started_at,expires_at,ended_at").eq("ip_hash", ipHash).gte("started_at", since).limit(500);
        const ipSec = (rows || []).reduce((a, c) => a + Math.max(0, (Math.min(c.ended_at ? Date.parse(c.ended_at) : Date.now(), Date.parse(c.expires_at)) - Date.parse(c.started_at)) / 1000), 0);
        if (ipSec >= 900) return json({ ...st, remaining_sec: 0, reason: "guest_used", error: "no_minutes" }, 402, origin);
      }
      const now = Date.now();
      const lifeMs = Math.min(st.remaining_sec + 15, 20 * 60) * 1000;   // the token stops working when the minutes run out
      const { data: call, error: ce } = await admin.from("voice_calls")
        .insert({ user_id: user.id, model, expires_at: new Date(now + lifeMs).toISOString(), guest, ip_hash: guest ? ipHash : null }).select("id").single();
      if (ce) return json({ error: "Could not start the call: " + ce.message }, 500, origin);
      const release = () => admin.from("voice_calls").update({ ended_at: new Date().toISOString() }).eq("id", call.id);
      const token = await ai.authTokens.create({
        config: {
          uses: 1,                                                  // one Live session per token
          expireTime: new Date(now + lifeMs).toISOString(),         // stops when the learner's minutes run out
          newSessionExpireTime: new Date(now + 60 * 1000).toISOString(), // must connect within 1 min
          liveConnectConstraints: { model, config: { responseModalities: [Modality.AUDIO] } },
          lockAdditionalFields: [],                                 // only model + audio are locked; the page sends Nella's instructions
          httpOptions: { apiVersion: "v1alpha" },
        },
      }).catch(async (e) => { await release(); throw e; });
      return json({ token: token.name, model, expires: now + lifeMs, call: call.id, remaining_sec: st.remaining_sec, plan: st.plan }, 200, origin);
    }

    return json({ error: "Unknown action" }, 400, origin);
  } catch (e) {
    return json({ error: String((e as Error)?.message || e).slice(0, 500) }, 502, origin);
  }
});
