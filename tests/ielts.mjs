// Run: node tests/ielts.mjs   Uses a guest account and real Gemini (a few cents).
// IELTS Speaking mode: does Nella act as an examiner (no corrections during the test), follow the Part 2
// timing messages from the app, and call save_session_summary with ielts_feedback at the end?
import { GoogleGenAI, Modality } from "@google/genai";
import fs from "fs";
const U = "https://yqzcvngbpsqzplowzvvk.supabase.co", K = "sb_publishable_Ri0LwPGxN_uP8N3WB4W8FQ_IYOCxUbY", MODEL = "models/gemini-3.1-flash-live-preview";
let src = fs.readFileSync(new URL("../nella-gemini.js", import.meta.url), "utf8").replace(/^import .*$/m, "").replace(/window\.NellaGemini = .*$/m, "") + "\nreturn { buildPrompt, toolsFor, VOICE };";
const N = new Function("Modality", "GoogleGenAI", src)(Modality, GoogleGenAI);
const card = { theme: "skills and learning", task: "Describe a skill you learned that is useful in your daily life.", pts: ["what the skill is", "how and when you learned it", "how long it took you", "and explain why it is useful to you."],
  p3: ["What practical skills should schools teach?", "Is it better to learn a skill from a teacher or online? Why?", "Do you think older people find it harder to learn new skills?"] };
const cue = c => c.task + " You should say: " + c.pts.join("; ");
const g = await (await fetch(U + "/auth/v1/signup", { method: "POST", headers: { apikey: K, "Content-Type": "application/json" }, body: "{}" })).json();
const CORRECTS = /can you say|we say|you should say|one thing:|quick tip|the correct|instead of/i;
async function run(name, plan, opener, steps) {
  const t = await (await fetch(U + "/functions/v1/gemini-token", { method: "POST", headers: { apikey: K, Authorization: "Bearer " + g.access_token, Origin: "https://speak.mrmvocab.com", "Content-Type": "application/json" }, body: JSON.stringify({ action: "token", model: MODEL }) })).json();
  if (!t.token) { console.log("token refused", JSON.stringify(t)); process.exit(1); }
  const ai = new GoogleGenAI({ apiKey: t.token, httpOptions: { apiVersion: "v1alpha" } });
  let said = "", done, tool = null, s;
  s = await ai.live.connect({ model: MODEL, config: { responseModalities: [Modality.AUDIO], systemInstruction: N.buildPrompt("ielts", false), tools: N.toolsFor("ielts"),
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: N.VOICE } } }, outputAudioTranscription: {} },
    callbacks: { onmessage: m => {
      if (m.toolCall) for (const f of m.toolCall.functionCalls) { tool = f; s.sendToolResponse({ functionResponses: [{ id: f.id, name: f.name, response: { result: "Summary shown on screen and saved." } }] }); }
      const sc = m.serverContent; if (!sc) return; if (sc.outputTranscription?.text) said += sc.outputTranscription.text; if (sc.turnComplete && done) done(); },
      onerror: e => console.log("err", e.message), onclose: () => {} } });
  // the page streams the microphone all the time; send 100 ms of silence every second, as a quiet microphone would
  const quiet = Buffer.alloc(3200).toString("base64"), keep = setInterval(() => { try { s.sendRealtimeInput({ audio: { data: quiet, mimeType: "audio/pcm;rate=16000" } }); } catch {} }, 1000);
  const turn = (text, ctx) => new Promise(r => { said = ""; done = () => { done = null; r(said.trim()); }; s.sendClientContent({ turns: [{ role: "user", parts: [{ text }] }], turnComplete: !ctx }); if (ctx) r(""); setTimeout(() => { if (done) { done = null; r(said.trim() + " [timeout]"); } }, 90000); });
  await turn("[App message – Session mode, private] Mode: IELTS SPEAKING. " + plan, true);
  const log = [["NELLA", await turn("(The learner has just joined. Start now: say exactly this first line, then wait for the learner's answer: \"" + opener + "\")")]];
  for (const st of steps) { const a = await turn(st); log.push([st.startsWith("[") ? "APP" : "LEARNER", st], ["NELLA", a]); }
  if (!tool) { const a = await turn("OK, thank you. Goodbye!"); log.push(["LEARNER", "OK, thank you. Goodbye!"], ["NELLA", a]); }
  await new Promise(r => setTimeout(r, 3000)); clearInterval(keep); s.close();
  console.log("\n===== " + name + " ====="); for (const [w, x] of log) console.log(w + ": " + x);
  // Nella's turns during the test: after her first line (the cue card) and before "end of the test"
  const nl = log.filter(([w]) => w === "NELLA").map(x => x[1]), endAt = nl.findIndex(x => /end of the test/i.test(x));
  const during = nl.slice(1, endAt < 0 ? nl.length : endAt);
  const corr = during.filter(x => CORRECTS.test(x));
  const qs = during.map(x => (x.match(/\?/g) || []).length);
  const f = tool && tool.args && tool.args.ielts_feedback;
  console.log("\nCHECK corrections during test:", corr.length ? "FAIL " + corr.join(" || ") : "pass (none)");
  console.log("CHECK max questions in one turn:", Math.max(...qs));
  console.log("CHECK tool:", tool ? tool.name : "none", "| ielts_feedback:", f ? JSON.stringify(f) : "MISSING");
  return { corr: corr.length, f: !!f };
}
const r1 = await run("PART 2", "PART 2. Cue card: " + cue(card) + "\nSingle-part practice: run ONLY this part, then end the test. No other part.",
  "Hello! I'm Nella, and this is IELTS Speaking Part 2 practice. I'm going to give you a topic, and I'd like you to talk about it for one to two minutes. " + cue(card) + " You have one minute to prepare. Press 'Start preparation' on your screen, and I'll tell you when to begin.",
  ["[App message – private] The one-minute preparation is over. Tell the learner to start speaking now.",
   "OK. I want to talk about driving. I learned to drive when I was eighteen years old, my father teached me in the desert near our city. In the beginning it was very difficult for me because I was afraid from the cars. It take me about three months to feel confident. Now driving is very useful for me because in my city the public transport is not good, so I drive to my work every day and I take my children to school. Also in the weekend we go to visit my family in another city.",
   "[App message – private] Two minutes are up. Stop the learner politely and continue the test.",
   "Yes, I think my children will learn it too, maybe when they are eighteen."]);
const r2 = await run("PART 1", "PART 1. Topics and questions, in order:\n- Free time: What do you usually do in your free time? | Do you prefer spending free time alone or with other people? | Did you have the same hobbies when you were a child?\nRun ONLY this part, then end the test.",
  "Hello! My name is Nella, and I'll be your examiner today. This is a practice IELTS Speaking test. First, what should I call you?",
  ["You can call me Omar.", "In my free time I usually going to the gym and I watching football with my friends.", "I prefer with other people, because alone is boring for me.", "No, when I was child I was play with my brothers in the street, we don't have a gym."]);
console.log("\nRESULT: corrections during tests =", r1.corr + r2.corr, "| ielts_feedback in both =", r1.f && r2.f);
