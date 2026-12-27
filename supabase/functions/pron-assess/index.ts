// Supabase Edge Function: pron-assess
// Real pronunciation assessment with Azure AI Speech (Pronunciation Assessment). It scores the
// learner's actual audio against the expected text, sound by sound. It is NOT speech recognition
// accuracy: recognising the words is only used to check that there is enough clear audio to judge.
//
//   POST { action: "status" }                                  -> { available }
//   POST { action: "assess", text, item, sound, audio(base64 WAV 16 kHz mono PCM16) }
//        -> { judged, reason?, scores?, words?, problems?, saved }
//
// Secrets (Supabase -> Edge Functions -> Secrets): AZURE_SPEECH_KEY, AZURE_SPEECH_REGION (e.g. swedencentral).
// Without them the function answers { available: false } and the page offers practice without scoring.

import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED_ORIGINS = ["https://speak.mrmvocab.com", "https://mrmvocab.com", "https://www.mrmvocab.com"];
const DAILY_LIMIT = 200;
// IPA phoneme -> practice sound on the page (for tips)
const SOUND_OF: Record<string, string> = {
  "ɪ": "i-ee", "i": "i-ee", "iː": "i-ee", "θ": "th-s", "ð": "dh-z", "p": "p-b", "b": "p-b",
  "f": "f-v", "v": "f-v", "ɛ": "e-a", "e": "e-a", "æ": "e-a", "ʌ": "o-u", "ɑ": "o-u", "tʃ": "ch-sh", "ʃ": "ch-sh",
};

function cors(origin: string | null) {
  const o = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return { "Access-Control-Allow-Origin": o, "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin" };
}
const json = (body: unknown, status: number, origin: string | null) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(origin), "Content-Type": "application/json" } });

// Azure returns scores either directly or under PronunciationAssessment, depending on the API version.
const pa = (x: any, k: string) => (x?.PronunciationAssessment?.[k] ?? x?.[k]);
const norm = (s: string) => s.toLowerCase().replace(/[^a-z' ]/g, " ").split(/\s+/).filter(Boolean);

export function judge(text: string, az: any, seconds: number) {
  if (seconds < 0.3) return { judged: false, reason: "too_short" };
  if (!az || az.RecognitionStatus !== "Success" || !az.NBest?.length) return { judged: false, reason: az?.RecognitionStatus === "NoMatch" || az?.RecognitionStatus === "InitialSilenceTimeout" ? "no_speech" : "not_recognised" };
  const nb = az.NBest[0];
  const scores = { accuracy: pa(nb, "AccuracyScore"), fluency: pa(nb, "FluencyScore"), completeness: pa(nb, "CompletenessScore"), prosody: pa(nb, "ProsodyScore") ?? null };
  const words = (nb.Words || []).map((w: any) => ({
    word: w.Word, accuracy: pa(w, "AccuracyScore"), error: pa(w, "ErrorType") || "None",
    phonemes: (w.Phonemes || []).map((p: any) => {
      const best = (pa(p, "NBestPhonemes") || [])[0];
      return { p: p.Phoneme, acc: pa(p, "AccuracyScore"), heardAs: best && best.Phoneme !== p.Phoneme ? best.Phoneme : null };
    }),
  }));
  // Enough evidence? Every expected word must be found (no omissions/insertions) and the clip complete.
  const missing = words.filter((w: any) => w.error === "Omission" || w.error === "Insertion");
  const expected = norm(text).length;
  if (missing.length || (scores.completeness ?? 0) < 80 || words.filter((w: any) => w.error !== "Insertion").length < expected)
    return { judged: false, reason: "words_unclear", heard: nb.Display || nb.Lexical || "" };
  if (typeof nb.Confidence === "number" && nb.Confidence < 0.4) return { judged: false, reason: "low_confidence", heard: nb.Display || "" };
  // Problems, only with clear evidence inside words that were found: a weak sound (accuracy < 60), or a sound
  // that Azure heard as a different sound (its top guess differs) with accuracy below 90 (e.g. think -> "sink").
  const problems: any[] = [];
  for (const w of words) for (const p of w.phonemes)
    if (typeof p.acc === "number" && (p.acc < 60 || (p.heardAs && p.acc < 90))) problems.push({ word: w.word, phoneme: p.p, acc: Math.round(p.acc), heardAs: p.heardAs, sound: SOUND_OF[p.p] || (p.heardAs && SOUND_OF[p.heardAs]) || null });
  return { judged: true, scores, words, problems };
}

function wavSeconds(b: Uint8Array) { return Math.max(0, b.length - 44) / 32000; }

Deno.serve(async (req) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "POST only" }, 405, origin);
  if (origin && !ALLOWED_ORIGINS.includes(origin)) return json({ error: "Origin not allowed" }, 403, origin);

  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const sbUser = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!);
  const { data: u, error: ue } = await sbUser.auth.getUser(jwt);
  if (ue || !u?.user) return json({ error: "Please sign in first." }, 401, origin);
  const user = u.user;

  const key = Deno.env.get("AZURE_SPEECH_KEY"), region = Deno.env.get("AZURE_SPEECH_REGION");
  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  if (body.action === "status") return json({ available: !!(key && region) }, 200, origin);
  if (body.action !== "assess") return json({ error: "Unknown action" }, 400, origin);
  if (!key || !region) return json({ available: false, error: "Pronunciation scoring is not switched on yet." }, 503, origin);

  const text = String(body.text || "").slice(0, 200), item = String(body.item || text).slice(0, 120);
  const sound = body.sound && /^[a-z0-9-]{1,40}$/.test(body.sound) ? body.sound : null;
  if (!/^[A-Za-z0-9 .,'?!-]{1,200}$/.test(text)) return json({ error: "Bad text" }, 400, origin);
  let audio: Uint8Array<ArrayBuffer>;
  try { audio = Uint8Array.from(atob(String(body.audio || "")), c => c.charCodeAt(0)); } catch { return json({ error: "Bad audio" }, 400, origin); }
  if (audio.length < 44 || audio.length > 16000 * 2 * 15 + 44) return json({ error: "Audio must be 0–15 seconds" }, 400, origin);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const day = new Date().toISOString().slice(0, 10);
  const { data: use } = await admin.from("pron_usage").select("n").eq("user_id", user.id).eq("day", day).maybeSingle();
  if ((use?.n || 0) >= DAILY_LIMIT) return json({ error: "Daily practice limit reached. Try again tomorrow." }, 429, origin);
  await admin.from("pron_usage").upsert({ user_id: user.id, day, n: (use?.n || 0) + 1 });

  const sentence = norm(text).length > 1;
  const params: Record<string, unknown> = { ReferenceText: text, GradingSystem: "HundredMark", Granularity: "Phoneme", Dimension: "Comprehensive", EnableMiscue: true, PhonemeAlphabet: "IPA", NBestPhonemeCount: 3 };
  if (sentence) params.EnableProsodyAssessment = true;
  const call = (p: Record<string, unknown>) => fetch(`https://${region}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=en-US&format=detailed`, {
    method: "POST",
    headers: { "Ocp-Apim-Subscription-Key": key, "Content-Type": "audio/wav; codecs=audio/pcm; samplerate=16000", "Accept": "application/json",
      "Pronunciation-Assessment": btoa(JSON.stringify(p)) },
    body: audio as BodyInit,
  });
  // The free Azure tier (F0) runs one assessment at a time: when busy (429), wait briefly and retry.
  const callRetry = async (p: Record<string, unknown>) => {
    let res = await call(p);
    for (const wait of [350, 700, 1200, 2000]) {
      if (res.status !== 429) break;
      await new Promise(ok => setTimeout(ok, wait + Math.random() * 300));
      res = await call(p);
    }
    return res;
  };
  let r = await callRetry(params);
  if (r.status === 400 && sentence) { delete params.EnableProsodyAssessment; r = await callRetry(params); }
  if (r.status === 429) return json({ error: "Many learners are practising right now. Please try again in a few seconds." }, 503, origin);
  if (!r.ok) { console.error("azure", r.status, (await r.text()).slice(0, 300)); return json({ error: "The pronunciation service did not answer. Please try again." }, 502, origin); }
  const result = judge(text, await r.json(), wavSeconds(audio)) as any;

  let saved = false;
  if (!user.is_anonymous) {
    const row: any = { user_id: user.id, kind: "speak", item, sound, judged: result.judged, problems: result.problems || [] };
    if (result.judged) Object.assign(row, { accuracy: result.scores.accuracy, fluency: sentence ? result.scores.fluency : null, completeness: result.scores.completeness, prosody: result.scores.prosody });
    const { error } = await admin.from("learner_pron_attempts").insert(row);
    saved = !error; if (error) console.error("save", error.message);
  }
  return json({ ...result, sentence, saved }, 200, origin);
});
