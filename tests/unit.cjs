// Nella unit tests: no network, no browser.  Run:  node tests/unit.cjs
// Covers: the 5 learning programs' content, points/streaks/challenges (game.js),
// and the pronunciation judge (pron-assess) refusing to score unclear audio.
const fs = require("fs"), path = require("path");
const KEYS = {};
for (const m of require("fs").readFileSync(require("path").join(__dirname, "../supabase/exercise-keys.sql"), "utf8").matchAll(/\('([a-z0-9-]+)','([a-z0-9-]+)','\{([0-9,]+)\}','\{([0-9,]+)\}'\)/g))
  KEYS[m[1] + "." + m[2]] = { a: m[3].split(",").map(Number), o: m[4].split(",").map(Number) };
const ROOT = path.join(__dirname, "..");
let pass = 0, fail = 0; const failed = [];
const ok = (c, m) => { if (c) { pass++; console.log("PASS " + m); } else { fail++; failed.push(m); console.log("FAIL " + m); } };

// ---------- programs.js ----------
global.window = {};
require(path.join(ROOT, "programs.js"));
const P = window.PROGRAMS;
ok(Array.isArray(P) && P.length === 5, "5 programs: " + (P || []).map(p => p.id).join(", "));
for (const p of P || []) {
  ok(p.objectives && p.objectives.length >= 4, `${p.id}: has learning objectives (${p.objectives.length})`);
  ok(p.lessons.length >= 6, `${p.id}: has structured lessons (${p.lessons.length})`);
  const last = p.lessons[p.lessons.length - 1];
  ok(/final|assessment|test/i.test(last.t + " " + (last.kind || "") + " " + (last.final ? "final" : "")), `${p.id}: last lesson is the final assessment ("${last.t}")`);
  const ids = new Set();
  for (const l of p.lessons) {
    const bad = [];
    if (ids.has(l.id)) bad.push("duplicate id"); ids.add(l.id);
    if (!l.t || !l.ar || !l.aim) bad.push("title/aim");
    if (l !== last) {
      if (!Array.isArray(l.vocab) || l.vocab.length < 4 || l.vocab.some(v => !v[0] || !v[1])) bad.push("vocabulary");
      if (!Array.isArray(l.speak) || !l.speak.length) bad.push("speaking activities");
      if (!Array.isArray(l.ex) || !l.ex.length) bad.push("exercises");
      // answers live in supabase/exercise-keys.sql (graded on the server), never in programs.js
      const key = KEYS[p.id + "." + l.id];
      if (!key) bad.push("no answer key in exercise-keys.sql");
      else if (key.a.length !== (l.ex || []).length) bad.push("answer key has " + key.a.length + " answers for " + (l.ex || []).length + " questions");
      (l.ex || []).forEach((e, i) => { if (!e.q || !Array.isArray(e.o)) bad.push("exercise: " + e.q);
        else if (key && !(key.a[i] >= 0 && key.a[i] < e.o.length && key.o[i] === e.o.length)) bad.push("answer key does not fit: " + e.q);
        if ("a" in e) bad.push("answer is visible in programs.js: " + e.q); });
    }
    if (bad.length) ok(false, `${p.id}.${l.id}: ${bad.join("; ")}`);
  }
  ok(true, `${p.id}: every lesson has vocabulary, speaking activities and exercises with valid answers`);
}

// ---------- game.js (points, streaks, challenges, badges) ----------
global.localStorage = { s: {}, getItem(k) { return this.s[k] || null; }, setItem(k, v) { this.s[k] = v; } };
require(path.join(ROOT, "game.js")); const G = window.NellaGame;
const DAY = 864e5, now = new Date("2026-12-28T15:00:00");
const at = (daysAgo, h = 12) => { const d = new Date(now.getTime() - daysAgo * DAY); d.setHours(h, 0, 0, 0); return d.toISOString(); };
const S = [];
for (let i = 4; i >= 0; i--) S.push({ created_at: at(i), kind: "practice", mode: "free", learner_talk_sec: 90 });
S.push({ created_at: at(0, 13), kind: "practice", mode: "free", learner_talk_sec: 20 });                 // too short: no points
for (let i = 0; i < 7; i++) S.push({ created_at: at(0, 14), kind: "practice", mode: "free", learner_talk_sec: 70 }); // daily cap
S.push({ created_at: at(0, 16), kind: "practice", mode: "challenge", learner_talk_sec: 65, challenge_ref: "daily:" + G.dayKey(now) });
S.push({ created_at: at(0, 16), kind: "practice", mode: "challenge", learner_talk_sec: 65, challenge_ref: "daily:2026-12-20" }); // wrong day
S.push({ created_at: at(1, 16), kind: "practice", mode: "challenge", learner_talk_sec: 30, challenge_ref: "daily:" + G.dayKey(new Date(now - DAY)) }); // too short
S.push({ created_at: at(3, 10), kind: "practice", mode: "challenge", learner_talk_sec: 61, challenge_ref: "d30:1" });
S.push({ created_at: at(2, 10), kind: "practice", mode: "challenge", learner_talk_sec: 61, challenge_ref: "d30:2" });
S.push({ created_at: at(2, 11), kind: "practice", mode: "challenge", learner_talk_sec: 61, challenge_ref: "d30:3" });
S.push({ created_at: at(4, 9), kind: "level_check", mode: "assess", learner_talk_sec: 300 });
S.sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
const D = { uid: "u", sessions: S, levels: [{ created_at: at(4) }], progress: [{ program: "zero", lesson: "l1", passed: true }, { program: "zero", lesson: "l2", passed: false }],
  game: { weekly_goal_min: 10, d30_start: at(5), w7_start: at(5) }, words: 12 };
const R = G.compute(D, now);
ok(R.streak.cur === 5 && R.streak.today, "streak: 5 days in a row, practised today");
ok(R.dailyToday && R.dailyDone.size === 1, "daily challenge: only today's, long enough, counts");
ok(R.d30.done === 2 && R.d30.next === 3, "30-day challenge: one day per calendar day");
ok(R.w7.done === 2, "7-day challenge progress");
ok(R.breakdown.call.n === 13, "points for calls: short calls skipped, max 5 rewarded a day");
ok(R.breakdown.lesson.n === 1, "points for lessons: only a passed lesson counts");
ok(R.weekPct === 100 && R.breakdown.goal, "weekly speaking goal reached");
ok(G.newMilestones("u", R).length === 0, "milestones: no celebration for old records on first visit");
D.sessions.push({ created_at: at(0, 18), kind: "practice", mode: "challenge", learner_talk_sec: 70, challenge_ref: "d30:3" });
ok(G.newMilestones("u", G.compute(D, now)).length === 1, "milestones: a new 30-day day is celebrated once");
const E = G.compute({ sessions: [], levels: [], progress: [], game: {}, words: 0 }, now);
ok(E.points === 0 && E.streak.cur === 0, "new learner: 0 points, no streak (nothing invented)");

// ---------- pronunciation judge (pron-assess) ----------
let src = fs.readFileSync(path.join(ROOT, "supabase/functions/pron-assess/index.ts"), "utf8");
let code = src.slice(src.indexOf("const SOUND_OF"), src.indexOf("function cors")) + src.slice(src.indexOf("// Azure returns scores"), src.indexOf("function wavSeconds"));
code = code.replace(/export /g, "").replace(/: Record<string, string>/g, "").replace(/\((\w+): any\)/g, "($1)").replace(/(\w+): (string|number|any)([,)])/g, "$1$3").replace(/: any\[\]/g, "").replace(/ as any/g, "");
const judge = new Function(code + "; return judge;")();
const ph = (p, a, nb) => ({ Phoneme: p, PronunciationAssessment: { AccuracyScore: a, NBestPhonemes: nb ? [{ Phoneme: nb, Score: 90 }, { Phoneme: p, Score: 40 }] : [{ Phoneme: p, Score: 95 }] } });
const word = (w, a, err, phs) => ({ Word: w, PronunciationAssessment: { AccuracyScore: a, ErrorType: err }, Phonemes: phs });
const res = (words, comp = 100) => ({ RecognitionStatus: "Success", NBest: [{ Confidence: 0.9, Display: "x", PronunciationAssessment: { AccuracyScore: 80, FluencyScore: 90, CompletenessScore: comp, PronScore: 82 }, Words: words }] });
const clear = judge("ship", res([word("ship", 95, "None", [ph("ʃ", 97), ph("ɪ", 93), ph("p", 96)])]), 0.8);
ok(clear.judged && !(clear.problems || []).length, "pronunciation: clear word is scored with no problems");
const weak = judge("ship", res([word("ship", 52, "Mispronunciation", [ph("ʃ", 97), ph("ɪ", 31, "i"), ph("p", 96)])]), 0.8);
ok(weak.problems && weak.problems.length === 1 && weak.problems[0].phoneme === "ɪ", "pronunciation: only the weak sound (ɪ, heard as i) is reported");
ok(judge("ship", { RecognitionStatus: "InitialSilenceTimeout" }, 2).judged === false, "pronunciation: silence is not scored");
ok(judge("ship", res([]), 0.1).judged === false, "pronunciation: too-short audio is not scored");
ok(judge("Nice to meet you.", res([word("nice", 90, "None", []), word("to", 0, "Omission", []), word("meet", 88, "None", []), word("you", 90, "None", [])], 75), 1.5).judged === false,
  "pronunciation: unclear/incomplete sentence is not given a score");

console.log(`\nunit: ${pass} passed, ${fail} failed`); if (fail) { console.log("Failed:\n- " + failed.join("\n- ")); process.exit(1); }
