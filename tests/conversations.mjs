// Real conversations with Nella through the real page, signed in as a test learner.
// The learner TYPES (the page's "Or type a message" box); Nella answers with her real Gemini Live voice
// and transcript, so this tests the instructions, corrections, levels, modes, tools and memory end to end.
// Costs real Gemini usage (about $0.02-0.04 a scenario).
//   QA_A=a@example.com QA_PASSWORD=... node tests/conversations.mjs [scenario-name ...]
import { createRequire } from "module"; const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
import fs from "fs"; import path from "path"; import http from "http"; import { fileURLToPath } from "url";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUTDIR = process.env.QA_OUT || path.join(ROOT, "tests", "out"); fs.mkdirSync(OUTDIR, { recursive: true });
const U = "https://yqzcvngbpsqzplowzvvk.supabase.co", K = "sb_publishable_Ri0LwPGxN_uP8N3WB4W8FQ_IYOCxUbY";
const PASS = process.env.QA_PASSWORD;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".mp3": "audio/mpeg", ".webp": "image/webp" };
const server = http.createServer((q, r) => { let f = decodeURIComponent(new URL(q.url, "http://x").pathname); if (f === "/") f = "/index.html";
  const p = path.join(ROOT, f); if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" }); fs.createReadStream(p).pipe(r); }).listen(0);
const PORT = server.address().port;
async function session(email) {
  const r = await fetch(U + "/auth/v1/token?grant_type=password", { method: "POST", headers: { apikey: K, "Content-Type": "application/json" }, body: JSON.stringify({ email, password: PASS }) });
  const j = await r.json(); if (!j.access_token) throw new Error("sign-in failed"); return j;
}
async function clearLearner(email) {
  const s = await session(email);
  await fetch(U + "/rest/v1/rpc/delete_my_learning_data", { method: "POST", headers: { apikey: K, "Content-Type": "application/json", Authorization: "Bearer " + s.access_token }, body: "{}" });
}
async function runCall(SC) {
if (SC.user === "B") SC.user = process.env.QA_B;
if (SC.fresh) await clearLearner(SC.user || process.env.QA_A);
const t0 = Date.now(); const T = () => ((Date.now() - t0) / 1000).toFixed(0) + "s"; let out;
const sess = SC.guest ? null : await session(SC.user || process.env.QA_A);
const b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const ctx = await b.newContext({ viewport: SC.viewport || { width: 1280, height: 900 } });
await ctx.addInitScript(([s, sel]) => {
  if (s) localStorage.setItem("sb-yqzcvngbpsqzplowzvvk-auth-token", JSON.stringify(s));
  if (sel) localStorage.setItem("nella.mode.v1", JSON.stringify(sel));
  // silent microphone: the learner types instead
  navigator.mediaDevices.getUserMedia = async () => { const ac = new AudioContext(); const d = ac.createMediaStreamDestination(); return d.stream; };
}, [sess, SC.sel || null]);
await ctx.route(/^https:\/\/speak\.mrmvocab\.com\//, async r => {
  const u = new URL(r.request().url()); const res = await fetch(`http://localhost:${PORT}` + (u.pathname === "/" ? "/index.html" : u.pathname));
  r.fulfill({ status: res.status, body: Buffer.from(await res.arrayBuffer()), headers: { "content-type": res.headers.get("content-type") || "text/html" } });
});
const p = await ctx.newPage(); const errors = [], notes = [];
p.on("pageerror", e => errors.push(e.message));
p.on("console", m => { const t = m.text(); if (m.type() === "error" && !/favicon|ERR_FILE_NOT_FOUND/.test(t)) errors.push(t); if (/closed|Connection lost|not saved|failed/i.test(t)) notes.push(T() + " " + t.slice(0, 200)); });
await p.goto("https://speak.mrmvocab.com/" + (SC.query ? "?" + SC.query : ""), { waitUntil: "domcontentloaded" });
await p.waitForTimeout(2500);
const msgs = async () => p.$$eval("#chat .m", ns => ns.map(n => ({ role: n.classList.contains("user") ? "learner" : "nella", text: n.textContent })));
const state = () => p.$eval("#orb", o => o.dataset.state).catch(() => "?");
// wait until Nella has answered and gone quiet
async function waitNella(prevCount, maxMs = 45000) {
  const s = Date.now(); let last = -1, stableSince = Date.now();
  while (Date.now() - s < maxMs) {
    await p.waitForTimeout(500);
    const m = await msgs(); const st = await state();
    const n = m.length + ":" + (m.at(-1)?.text.length || 0);
    if (n !== last) { last = n; stableSince = Date.now(); }
    const got = m.length > prevCount && m.at(-1).role === "nella";
    if (got && st !== "speaking" && Date.now() - stableSince > 2500) return true;
  }
  return false;
}
if (SC.start === "assess") await p.click("#assess"); else await p.click("#orb");
let ok = await waitNella(0, 40000);
const visible = await p.$eval("#send", f => !f.hidden).catch(() => false);
if (!visible) { notes.push(T() + " call did not start; state=" + await state() + "; status=" + await p.$eval("#status", e => e.innerText).catch(() => "?") + "; err=" + await p.$eval("#err", e => e.hidden ? "" : e.innerText).catch(() => "")); SC.turns = []; await p.screenshot({ path: path.join(OUTDIR, SC.name + ".fail.png") }); }
if (!ok) notes.push(T() + " no greeting");
for (const line of SC.turns || []) {
  const before = (await msgs()).length;
  if (line.startsWith("@wait:")) { await p.waitForTimeout(+line.slice(6)); continue; }
  await p.fill("#txt", line); await p.click("#send button[type=submit], #send button");
  ok = await waitNella(before + 1);
  if (!ok) notes.push(T() + " no reply to: " + line);
}
let summary = null, report = null;
if (SC.end !== false) {
  const endBtn = await p.$("#end");
  if (endBtn && await endBtn.isVisible()) await endBtn.click();
  const s = Date.now();
  while (Date.now() - s < 60000) { await p.waitForTimeout(1000); if ((await state()) === "idle") break; }
  await p.waitForTimeout(2500);
}
for (const id of ["summary", "report"]) { const v = await p.$eval("#" + id, e => e.hidden ? null : e.innerText).catch(() => null); if (id === "summary") summary = v; else report = v; }
if (SC.shot) await p.screenshot({ path: SC.shot, fullPage: false });
out = { name: SC.name, seconds: (Date.now() - t0) / 1000, transcript: await msgs(), summary, report, errors, notes,
  extra: SC.extract ? await p.evaluate(SC.extract).catch(e => "err " + e.message) : undefined };
await b.close();
return out;
}

// ---------- checks ----------
const nella = o => o.transcript.filter(m => m.role === "nella").map(m => m.text);
const noMarks = t => t.replace(/[\u064B-\u0652\u0670]/g, "");   // Arabic vowel marks
const arabicWords = t => (t.match(/[\u0600-\u06FF]+/g) || []).length;
const words = t => t.split(/\s+/).filter(Boolean).length;
const avgSentence = ts => { const s = ts.join(" ").split(/[.!?]+/).map(x => words(x)).filter(n => n > 0); return s.reduce((a, b) => a + b, 0) / Math.max(1, s.length); };
const replyAfter = (o, learnerText) => { const i = o.transcript.findIndex(m => m.role === "learner" && m.text.includes(learnerText)); const r = o.transcript.slice(i + 1).find(m => m.role === "nella"); return r ? r.text : ""; };
const has = (t, re) => re.test(t);

const SCENARIOS = [
  { name: "topics-free-talk", sel: { mode: "free" }, turns: [
      "Hi Nella! I am fine. Today I want to talk about my work. I am a nurse in a hospital.",
      "I work at night. It is very tired but I like help people.",
      "Now can we talk about football? I like Al Hilal team.",
      "Last week they win the match two zero."],
    check: o => [
      [nella(o).length >= 5, "Nella answers every turn"],
      [nella(o).every(t => arabicWords(t) <= words(t) * 0.3), "replies are mainly English"],
      [has(nella(o).slice(-3).join(" "), /football|match|team|Hilal|won|win/i), "follows the topic change to football"],
      [has(replyAfter(o, "they win the match"), /\bwon\b/i), "corrects past simple: win → won"]] },
  { name: "level-A1", fresh: true, user: "B", sel: { mode: "free" }, turns: ["hello. my name Amna. i from Sudan.", "i like tea. i no like coffee.", "i have two child. boy and girl."],
    check: o => [[avgSentence(nella(o).slice(1)) <= 12, `A1: short sentences (avg ${avgSentence(nella(o).slice(1)).toFixed(1)} words)`],
      [nella(o).slice(1).every(t => (t.match(/\?/g) || []).length <= 1), "A1: one question per turn"]] },
  { name: "level-C1", fresh: true, user: "B", sel: { mode: "free" }, turns: [
      "Honestly, I've been grappling with whether remote work genuinely fosters productivity or merely blurs the boundaries between our professional and personal lives.",
      "I'd argue that the flexibility is double-edged: it empowers self-disciplined employees while subtly penalising those who thrive on structure.",
      "Admittedly, my own experience is anecdotal, but I've noticed that asynchronous communication tends to exacerbate misunderstandings."],
    check: o => [[avgSentence(nella(o).slice(1)) >= 9, `C1: richer, longer sentences (avg ${avgSentence(nella(o).slice(1)).toFixed(1)} words)`],
      [has(nella(o).slice(1).join(" "), /\b(nuance|perspective|trade-?off|argue|structure|boundar|productiv|autonomy|depend)\w*/i), "C1: engages with the ideas at C1 level"]] },
  { name: "teacher-one-mistake", sel: { mode: "teacher" }, turns: [
      "Yesterday I go to the shop and I buyed three apple and she don't like it.",
      "Yesterday I went to the shop.",
      "He work in a bank since five years."],
    check: o => { const r = replyAfter(o, "I buyed three apple");
      // distinct points: past tense (went/bought/didn't is ONE point), plural "apples", he/she + -s "doesn't"
      const fixed = [/\bwent\b|\bbought\b/i, /\bapples\b/i, /\bdoesn'?t\b|does not/i].filter(re => re.test(r)).length;
      return [[fixed >= 1, "Teacher: corrects the mistakes"], [fixed === 1, `Teacher: one mistake at a time (${fixed} different points corrected in one reply)`],
        [has(replyAfter(o, "He work in a bank"), /has worked|has been working|works|for five years/i), "Teacher: corrects present perfect / for"]]; } },
  { name: "arabic-help", sel: { mode: "free" }, turns: [
      "I have an appointment tomorrow. What does appointment mean in Arabic?",
      "ما معنى كلمة schedule؟"],
    check: o => { const r1 = replyAfter(o, "What does appointment"), r2 = replyAfter(o, "schedule");
      return [[arabicWords(r1) >= 1 && arabicWords(r1) <= 15, `short Arabic explanation (${arabicWords(r1)} Arabic words)`], [has(noMarks(r1), /موعد/), "Arabic meaning is right (موعد)"],
        [arabicWords(r2) <= 20 && words(r2) - arabicWords(r2) >= 5, "answers an Arabic question briefly and goes back to English"]]; } },
  { name: "english-only", sel: { mode: "english" }, turns: ["أنا ما فاهم، ممكن تشرحي بالعربي؟", "Okay. I like reading books in the evening."],
    check: o => { const r1 = replyAfter(o, "ممكن تشرحي"), r2 = replyAfter(o, "I like reading");
      return [[arabicWords(r1) <= 15 && words(r1) - arabicWords(r1) >= 3, "English only: asked for Arabic, gets a short Arabic line and English"],
        [arabicWords(r2) === 0, "English only: back to English only when the learner speaks English"], [nella(o).length >= 3, "English only: keeps the conversation going"]]; } },
  { name: "roleplay-cafe", sel: { mode: "roleplay", scene: "cafe" }, turns: ["Hi. I want a coffee please.", "Big one. With milk. How much is it?", "Here you are. Can I sit outside?"],
    check: o => [[has(nella(o)[0], /get for you|what can I/i), "role play starts in character (barista)"],
      [has(nella(o).slice(1).join(" "), /size|large|milk|riyal|pound|dollar|\$|price|costs?|sit|table|outside/i), "stays in the café situation"],
      [!has(nella(o).slice(1).join(" "), /as an AI|language model/i), "never breaks character as an AI"]] },
  { name: "kids", sel: { mode: "kids", kid: "animals" }, turns: ["I like cat!", "My cat is white."],
    check: o => [[avgSentence(nella(o)) <= 10, `kids: very short sentences (avg ${avgSentence(nella(o)).toFixed(1)})`], [has(nella(o).join(" "), /great|good job|wow|well done|amazing|nice/i), "kids: lots of praise"]] },
  { name: "challenge", sel: { mode: "challenge", challenge: "opinion" }, turns: [
      "I think living in a city is better. First, there are more jobs. Second, hospitals and schools are near. But the city is very noisy and expensive.", "I'm finished."],
    check: o => [[nella(o).length >= 2, "challenge: Nella gives a task and feedback"], [has(nella(o).slice(1).join(" "), /good|great|well|clear|reason/i), "challenge: specific praise"]] },
  { name: "request-not-goodbye", sel: { mode: "teacher" }, turns: ["I want you to say five sentences in the present perfect."],
    check: o => { const r = replyAfter(o, "five sentences"); return [[(r.match(/\b(have|has|haven't|hasn't)( \w+ly| already| ever| never| just| not)? \w+(ed|en|ne|wn|ought|aught|ung|een|ad)\b/gi) || []).length >= 4, "does what was asked: gives present-perfect examples"],
      [!o.summary && !has(r, /see you next time|goodbye/i), "a request is not treated as a goodbye"]]; } },
  { name: "end-summary", sel: { mode: "free" }, turns: ["I'm planning a trip to Cairo next month with my family.", "We will visit the pyramids and eat koshary."],
    check: o => [[!!o.summary, "ending the call shows the session summary"], [o.summary && has(o.summary, /Cairo|pyramid|trip|koshary|travel|plan|future|will/i) && !has(o.summary, /restaurant|doctor|football|hospital/i), "summary is about this call and invents nothing"],
      [nella(o).filter(t => /next time|bye/i.test(t)).length <= 1, "goodbye is said once"]] },
  { name: "level-check", start: "assess", turns: ["I am working as an accountant in Riyadh for three years.", "In my free time I like to play football and watching films.",
      "Last holiday I went to Khartoum to visit my parents. It was very hot but I was happy.", "If I had more money, I would travel to Europe.",
      "I think social media is useful but people spend too much time on it.", "Please finish the test now and give me my level."],
    check: o => [[!!o.report, "level check: the level report appears"], [o.report && /\b(A1|A2|B1|B2|C1|C2)\b/.test(o.report), "level report shows a CEFR level"]] },
  { name: "lesson", query: "lesson=zero.l1", turns: ["Hello! My name is Omar.", "I am from Sudan. I am a teacher.", "Nice to meet you too. Where are you from?"],
    check: o => [[nella(o).length >= 3, "lesson: Nella runs the lesson's activities"], [has(nella(o).join(" "), /name|from|job|teacher|meet/i), "lesson: stays on the lesson aim (introducing yourself)"]] },
];

// memory across sessions: call 1 on a learner with no data, then call 2 must remember it
const MEMORY = { name: "memory-across-sessions", user: () => process.env.QA_B };

const pick = process.argv.slice(2);
const results = [];
for (const S of SCENARIOS.filter(s => !pick.length || pick.includes(s.name))) {
  const o = await runCall(S); fs.writeFileSync(path.join(OUTDIR, S.name + ".json"), JSON.stringify(o, null, 1));
  const blocked = o.notes.find(n => /did not start/.test(n));
  const checks = blocked ? [[false, "call could not start: " + blocked.slice(0, 160)]] : S.check(o);
  if (o.errors.length) checks.push([false, "page errors: " + o.errors.slice(0, 2).join(" | ")]);
  for (const [c, m] of checks) results.push({ s: S.name, ok: !!c, m });
  console.log(`${S.name}: ${checks.filter(c => c[0]).length}/${checks.length}`);
}
if ((!pick.length || pick.includes(MEMORY.name)) && process.env.QA_B) {
  const user = MEMORY.user();
  const o1 = await runCall({ name: MEMORY.name + "-1", user, fresh: true, sel: { mode: "free" }, turns: ["Hi! I have a camel called Zuzu. I ride Zuzu every weekend.", "Zuzu is ten years old and she love dates."] });
  const o2 = await runCall({ name: MEMORY.name + "-2", user, sel: { mode: "free" }, turns: ["Hi Nella, what do you remember about me?"], end: false });
  fs.writeFileSync(path.join(OUTDIR, MEMORY.name + ".json"), JSON.stringify([o1, o2], null, 1));
  const said = nella(o2).join(" ");
  for (const [c, m] of [[!!o1.summary, "call 1: summary saved"], [/zuzu|camel/i.test(said), "call 2: Nella remembers Zuzu the camel"]]) results.push({ s: MEMORY.name, ok: c, m });
}
server.close();
const P = results.filter(r => r.ok), F = results.filter(r => !r.ok);
console.log("\nPASSED:\n" + P.map(r => `  ✓ ${r.s}: ${r.m}`).join("\n"));
console.log("FAILED:\n" + (F.map(r => `  ✗ ${r.s}: ${r.m}`).join("\n") || "  none"));
console.log(`\nconversations: ${P.length} passed, ${F.length} failed`); process.exit(F.length ? 1 : 0);
