// Run: node tests/one-mistake.mjs [rounds]  (NEW=1 for unseen sentences, MODE=free for free talk). Uses a guest account and real Gemini (~$0.01 a reply).
// Teacher mode: does Nella correct ONE mistake per reply? Learner turns are typed (text), Nella answers in voice (transcript).
import { GoogleGenAI, Modality } from "@google/genai";
import fs from "fs";
const U = "https://yqzcvngbpsqzplowzvvk.supabase.co", K = "sb_publishable_Ri0LwPGxN_uP8N3WB4W8FQ_IYOCxUbY", MODEL = "models/gemini-3.1-flash-live-preview";
const file = process.argv[3] || "/home/user/speak-mrmvocab/nella-gemini.js";
let src = fs.readFileSync(file, "utf8").replace(/^import .*$/m, "").replace(/window\.NellaGemini = .*$/m, "") + "\nreturn { buildPrompt, toolsFor, VOICE };";
const N = new Function("Modality", "GoogleGenAI", src)(Modality, GoogleGenAI);
// each case: a sentence with several different mistakes, and regexes for each distinct point
const CASES = process.env.NEW ? [
  ["She go to school every days and she like the teachers very much.", [/\bgoes\b/i, /every day\b(?!s)/i, /\blikes\b/i]],
  ["I am living in Riyadh since three years and I am work in a bank.", [/have (been )?liv|I've (been )?liv/i, /for three years/i, /\bI work\b|I'm working|I am working/i]],
  ["When I was child I was play football with my friend every evening.", [/when I was a child/i, /\bI played\b|I used to play/i, /\bfriends\b/i]],
] : [
  ["Yesterday I go to the shop and I buyed three apple and she don't like it.", [/\bwent\b|\bbought\b/i, /\bapples\b/i, /\bdoesn'?t\b|does not/i]],
  ["My brother work in hospital and he have two childs.", [/\bworks\b/i, /\bhas\b/i, /\bchildren\b/i, /\bin a hospital|at a hospital|in the hospital/i]],
  ["Last week I am very busy because I must to finish many homeworks.", [/\bwas\b/i, /must finish|had to finish/i, /homework\b(?!s)|assignments/i]],
];
const g = await (await fetch(U + "/auth/v1/signup", { method: "POST", headers: { apikey: K, "Content-Type": "application/json" }, body: "{}" })).json();
const MODE = process.env.MODE || "teacher";
const runs = +process.argv[2] || 1; let one = 0, total = 0; const log = [];
let extraQ = 0;
for (let r = 0; r < runs; r++) for (const [learner, points] of CASES) {
  const t = await (await fetch(U + "/functions/v1/gemini-token", { method: "POST", headers: { apikey: K, Authorization: "Bearer " + g.access_token, Origin: "https://speak.mrmvocab.com", "Content-Type": "application/json" }, body: JSON.stringify({ action: "token", model: MODEL }) })).json();
  if (!t.token) { console.log("token refused", JSON.stringify(t)); process.exit(1); }
  const ai = new GoogleGenAI({ apiKey: t.token, httpOptions: { apiVersion: "v1alpha" } });
  let said = "", done;
  const s = await ai.live.connect({ model: MODEL, config: { responseModalities: [Modality.AUDIO], systemInstruction: N.buildPrompt(MODE, false), tools: N.toolsFor(MODE),
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: N.VOICE } } }, outputAudioTranscription: {} },
    callbacks: { onmessage: m => { const sc = m.serverContent; if (!sc) return; if (sc.outputTranscription?.text) said += sc.outputTranscription.text; if (sc.turnComplete && done) done(); }, onerror: e => console.log("err", e.message), onclose: () => {} } });
  const H = [["user", `[App message – Session mode, private] Mode: ${MODE.toUpperCase()}. Level: A2.`], ["model", "Hi! I'm Nella. Tell me about your week. What did you do?"]];
  s.sendClientContent({ turns: H.map(([role, text]) => ({ role, parts: [{ text }] })), turnComplete: false });
  await new Promise(r => setTimeout(r, 300));
  const wait = new Promise(r => { done = r; setTimeout(r, 25000); });
  s.sendClientContent({ turns: [{ role: "user", parts: [{ text: learner }] }], turnComplete: true });
  await wait; try { s.close(); } catch {}
  await fetch(U + "/functions/v1/gemini-token", { method: "POST", headers: { apikey: K, Authorization: "Bearer " + g.access_token, Origin: "https://speak.mrmvocab.com", "Content-Type": "application/json" }, body: JSON.stringify({ action: "end", call: t.call }) }).catch(() => {});
  const n = points.filter(re => re.test(said)).length; total++; if (n === 1) one++;
  const qs = (said.match(/\?/g) || []).length; if (qs > 1) extraQ++;
  log.push({ learner, n, said: said.trim() });
  console.log(`[${n} point${n === 1 ? "" : "s"}] ${said.trim().replace(/\s+/g, " ")}`);
}
console.log(`== one mistake only: ${one}/${total} · more than one question: ${extraQ}/${total}`); process.exit(0);
