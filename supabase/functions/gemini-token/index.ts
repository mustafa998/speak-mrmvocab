// Supabase Edge Function: gemini-token
// Gives a signed-in learner a short-lived, single-use Gemini Live token.
// The real Gemini API key stays here, in the function's secrets (GEMINI_API_KEY).
//
//   POST { "action": "models" }                 -> { models: [{ name, displayName }] }
//   POST { "action": "token", "model": "..." }  -> { token, model, expires }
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

  let body: { action?: string; model?: string } = {};
  try { body = await req.json(); } catch { /* empty body */ }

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

    if (body.action === "probe") {
      // Google does not list Live models, so try to open a Live session with each candidate.
      const candidates = [
        "gemini-live-1", "gemini-4-live", "gemini-4-live-preview", "gemini-3.8-live", "gemini-3.8-live-preview",
        "gemini-3.1-flash-live-preview", "gemini-3.1-flash-live", "gemini-live-2.5-flash-native-audio",
        "gemini-2.5-flash-native-audio-preview-12-2025",
      ];
      const tryModel = (model: string) => new Promise<{ model: string; ok: boolean; reason?: string }>((resolve) => {
        let done = false; let sess: { close: () => void } | null = null;
        const finish = (r: { model: string; ok: boolean; reason?: string }) => { if (done) return; done = true; try { sess?.close(); } catch { /* */ } resolve(r); };
        const timer = setTimeout(() => finish({ model, ok: false, reason: "timeout" }), 9000);
        ai.live.connect({
          model,
          config: { responseModalities: [Modality.AUDIO] },
          callbacks: {
            onmessage: (m: { setupComplete?: unknown }) => { if (m.setupComplete) { clearTimeout(timer); finish({ model, ok: true }); } },
            onerror: (e: { message?: string }) => { clearTimeout(timer); finish({ model, ok: false, reason: String(e?.message || "error").slice(0, 160) }); },
            onclose: (e: { code?: number; reason?: string }) => { clearTimeout(timer); finish({ model, ok: false, reason: (e?.code || "") + " " + String(e?.reason || "").slice(0, 160) }); },
          },
        }).then((x) => { sess = x; if (done) try { x.close(); } catch { /* */ } }).catch((e) => { clearTimeout(timer); finish({ model, ok: false, reason: String(e?.message || e).slice(0, 160) }); });
      });
      const results = await Promise.all(candidates.map(tryModel));
      console.log("probe: " + results.map((r) => r.model + "=" + (r.ok ? "OK" : "no(" + r.reason + ")")).join(" | "));
      return json({ results }, 200, origin);
    }

    if (body.action === "token") {
      const model = String(body.model || "");
      if (!/^models\/[\w.\-]+$/.test(model)) return json({ error: "Choose a model." }, 400, origin);
      const now = Date.now();
      const token = await ai.authTokens.create({
        config: {
          uses: 1,                                                  // one Live session per token
          expireTime: new Date(now + 20 * 60 * 1000).toISOString(), // session may last up to 20 min
          newSessionExpireTime: new Date(now + 60 * 1000).toISOString(), // must connect within 1 min
          liveConnectConstraints: { model, config: { responseModalities: [Modality.AUDIO] } },
          lockAdditionalFields: [],                                 // only model + audio are locked; the page sends Nella's instructions
          httpOptions: { apiVersion: "v1alpha" },
        },
      });
      return json({ token: token.name, model, expires: now + 20 * 60 * 1000 }, 200, origin);
    }

    return json({ error: "Unknown action" }, 400, origin);
  } catch (e) {
    return json({ error: String((e as Error)?.message || e).slice(0, 500) }, 502, origin);
  }
});
