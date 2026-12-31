// IELTS Speaking Coach: content, prompts, minutes wallet and labels. No network, no browser.  Run:  node tests/ielts-static.cjs
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
let pass = 0, fail = 0; const failed = [];
const ok = (c, m) => { if (c) { pass++; console.log("PASS " + m); } else { fail++; failed.push(m); console.log("FAIL " + m); } };
const read = f => fs.readFileSync(path.join(ROOT, f), "utf8");

// ---------- Topic Trainer library ----------
global.window = {};
require(path.join(ROOT, "ielts-topics.js"));
const T = window.IELTS_TOPICS;
const NEED = ["Education", "Technology", "Environment", "Work and Career", "Health", "Travel and Tourism", "Family and Relationships", "Food and Culture", "Society",
  "Media and Communication", "Cities and Transportation", "Sports and Leisure", "Art and Entertainment", "Science", "Government and Public Services"];
ok(Array.isArray(T) && T.length === 15, "Topic Trainer: 15 categories");
ok(NEED.every(n => T.some(t => t.en === n)), "Topic Trainer: every required category is there");
ok(new Set(T.map(t => t.id)).size === 15 && T.every(t => /^[a-z]{2,20}$/.test(t.id)), "Topic Trainer: unique, URL-safe ids");
for (const t of T) {
  const bad = [];
  if (!t.ar || !t.icon) bad.push("name");
  if (!(t.p1.length >= 4 && t.p1.every(q => /\?$/.test(q)))) bad.push("Part 1 questions");
  if (!(t.cards.length >= 2 && t.cards.every(c => c.task && c.pts.length === 4 && /^and explain/.test(c.pts[3])))) bad.push("cue cards");
  if (!(t.p3.length >= 4 && t.p3.every(q => /\?$/.test(q)))) bad.push("Part 3 questions");
  if (!(t.vocab.length >= 6 && t.vocab.every(v => v[0] && /[\u0600-\u06FF]/.test(v[1])))) bad.push("vocabulary with Arabic");
  if (!(t.coll.length >= 5)) bad.push("collocations");
  if (!(t.frames.length >= 3)) bad.push("sentence frames");
  if (!(t.ideas.length >= 3)) bad.push("ideas");
  if (!/[\u0600-\u06FF]/.test(t.tip_ar || "")) bad.push("Arabic tip");
  ok(!bad.length, "topic " + t.id + (bad.length ? ": missing " + bad.join(", ") : ": all parts present"));
}
ok(!/model answer:|sample answer:/i.test(read("ielts-topics.js")), "Topic Trainer: no full model answers to memorise");

// ---------- prompts ----------
const src = read("nella-gemini.js").replace(/^import .*$/m, "").replace(/window\.NellaGemini = .*$/m, "") + "\nreturn { buildPrompt, toolsFor };";
const N = new Function("Modality", "GoogleGenAI", src)({}, {});
const mock = N.buildPrompt("ielts_mock", false), prac = N.buildPrompt("ielts", false);
ok(/IELTS MOCK TEST/.test(mock) && !/IELTS PRACTICE\n/.test(mock), "mock prompt: only the mock test block");
ok(/IELTS PRACTICE/.test(prac) && !/IELTS MOCK TEST\n/.test(prac), "practice prompt: only the practice block");
ok(/never correct, never teach/.test(mock) && /no feedback|feedback, praise or any score/.test(mock), "mock prompt: no corrections, teaching or scores during the test");
ok(/Do not start Part 2 until the app says/.test(mock) && /Do not end until the app says Part 3 time is over/.test(mock), "mock prompt: the app controls the part timing");
ok(/say nothing at all except "Mm-hm\."/.test(mock), "mock prompt: no interruptions during the long turn");
ok(/not an official IELTS examiner/.test(mock) && /not an official IELTS examiner/.test(prac), "both prompts: Nella never claims to be an official examiner");
ok(/never invent evidence/.test(mock) && /impression from their voice/.test(mock), "mock prompt: no invented evidence; pronunciation is only an impression");
ok(/Try saying it/.test(prac) && /never ask twice/.test(prac), "practice prompt: asks to repeat improved sentences sometimes, never insists");
ok(/useful expression/.test(prac) && /one very short Arabic sentence/.test(prac), "practice prompt: teaches expressions, brief Arabic help");
for (const k of ["free", "teacher", "roleplay", "challenge", "english", "kids", "assess", "lesson", "final"]) {
  const p = N.buildPrompt(k, true, "PLAN");
  ok(!/IELTS/.test(p), "mode " + k + ": prompt has no IELTS text");
  const props = JSON.stringify(N.toolsFor(k));
  ok(!/ielts_feedback/.test(props), "mode " + k + ": summary tool has no IELTS fields");
}
const rep = N.toolsFor("ielts_mock")[0].functionDeclarations[0].parameters.properties.ielts_feedback.properties;
ok(["fluency", "lexical", "grammar", "pronunciation", "overall", "grammar_corrections", "vocabulary_upgrades", "repeated_mistakes", "exercises", "study_plan", "practice_topics", "useful_expressions"].every(k => rep[k]),
  "assessment tool: 4 criteria, overall, corrections, words, repeated mistakes, exercises, study plan, topics");
ok(["strength", "improve", "example"].every(k => rep.fluency.properties[k]), "assessment tool: a strength, a priority improvement and evidence for each criterion");

// ---------- minutes wallet: IELTS uses the same minutes as every other call ----------
const idx = read("index.html"), tok = read("supabase/functions/gemini-token/index.ts");
ok((idx.match(/NellaGemini\.startSession\(/g) || []).length === 1, "wallet: one call path for every mode, IELTS included (no separate IELTS voice)");
ok(!/action: "token"/.test(idx) && tok.split("\n").filter(l => /ielts/i.test(l)).every(l => /trial/i.test(l)), "wallet: the page gets voice tokens only through the engine; the only IELTS rule in the minutes service is the one free mock test");
ok(/remaining_sec < 14 \* 60/.test(idx), "wallet: warns before a full mock test when fewer than 14 minutes are left");
ok(/ielts: pmode === "ielts" && ielts \? \{ session:/.test(idx), "wallet: IELTS calls are tagged so their usage is counted separately");
// ---------- free mock test ----------
const eng = read("nella-gemini.js");
ok(/getToken\(opts\.accessToken, opts\.trial\)/.test(eng) && /trial \? \{ action: "token", model: MODEL, trial \}/.test(eng), "free mock test: every part of the call (reconnects too) asks for the trial");
ok(/body\.trial === "ielts_mock"/.test(tok) && /trial: true/.test(tok) && /\.eq\("trial", false\)/.test(tok), "free mock test: the token service gives the trial its own time and keeps it out of the daily minutes");
ok(/ielts_trial_state/.test(read("supabase/ielts-trial.sql")) && /not c\.trial/.test(read("supabase/ielts-trial.sql")), "free mock test: the database keeps trial calls out of the daily minutes");
// ---------- labels ----------
ok(idx.includes("AI Estimated IELTS Speaking Band — Not an Official IELTS Score") && read("ielts.html").includes("AI Estimated IELTS Speaking Band — Not an Official IELTS Score"), "labels: every report says 'AI Estimated IELTS Speaking Band — Not an Official IELTS Score'");
ok(/not a measured score/.test(idx), "labels: the pronunciation band says it is not measured");
ok(/<script src="ielts-flow\.js\?v=\d+a" defer>/.test(idx) && /<script src="ielts-topics\.js\?v=\d+a" defer>/.test(idx), "page: loads the flow and the topics");

console.log(`\nielts-static: ${pass} passed, ${fail} failed`);
if (fail) { console.log("Failed:\n- " + failed.join("\n- ")); process.exit(1); }
