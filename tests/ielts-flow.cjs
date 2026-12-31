// IELTS Speaking Coach: the app-side test flow (ielts-flow.js). No network, no browser.  Run:  node tests/ielts-flow.cjs
// Covers: part order, Part 2 preparation and speaking timers, no interruptions during the long turn,
// mock test completion, Nella moving on by herself, practice parts, and recovery after a dropped call.
const path = require("path");
const F = require(path.join(__dirname, "../ielts-flow.js"));
let pass = 0, fail = 0; const failed = [];
const ok = (c, m) => { if (c) { pass++; console.log("PASS " + m); } else { fail++; failed.push(m); console.log("FAIL " + m); } };

function make(kind, t0 = 1e12) {
  let t = t0; const msgs = [];
  const f = F.create({ kind, now: () => t, send: m => msgs.push(m) });
  const at = sec => { t = t0 + sec * 1000; return f.tick(); };          // seconds since the stage clock started
  const wait = sec => { t += sec * 1000; return f.tick(); };
  return { f, msgs, at, wait, now: () => t, set: v => (t = v) };
}

// ---------- full mock test: Part 1 → Part 2 (card, prep, talk) → Part 3 → end ----------
{
  const m = make("mock");
  ok(m.f.start().stage === "p1", "mock: starts in Part 1");
  ok(m.at(269).stage === "p1" && m.msgs.length === 0, "mock: Part 1 still running at 4:29, no message to Nella");
  let v = m.at(270);
  ok(v.stage === "p2card" && m.msgs.length === 1 && /Part 1 time is over/.test(m.msgs[0]), "mock: at 4:30 the app ends Part 1 and asks for the cue card");
  ok(v.done.includes(1), "mock: Part 1 marked done");
  m.wait(10); m.f.nellaQuiet();
  ok(m.f.view().stage === "p2card", "mock: preparation does NOT start before Nella has given the cue card");
  m.f.nellaSaid("Now I'm going to give you a topic, and I'd like you to talk about it for one to two minutes. Your one minute starts now.");
  m.wait(1); m.f.nellaQuiet();
  ok(m.f.view().stage === "prep", "mock: preparation starts by itself once Nella has read the card and stopped speaking");
  const n0 = m.msgs.length;
  ok(m.wait(59).stage === "prep" && m.msgs.length === n0, "prep timer: still preparing at 0:59");
  v = m.wait(1);
  ok(v.stage === "talk" && m.msgs.length === n0 + 1 && /preparation is over/.test(m.msgs[n0]), "prep timer: exactly 60 s, then Nella is told to start the learner");
  const n1 = m.msgs.length;
  // during the long turn: no message to Nella, a short reply from Nella does not move on, the warning is on screen only
  m.f.nellaSaid("Mm-hm.");
  ok(m.wait(104).warn === false, "talk: no warning before 1:45");
  v = m.wait(1);
  ok(v.warn === true && m.msgs.length === n1, "talk: gentle on-screen warning at 1:45, with no message to Nella (no interruption)");
  m.f.nellaSaid("That's the end of the speaking test.");
  ok(m.f.view().stage === "talk", "talk: an early 'end of the test' from Nella is ignored during the long turn");
  ok(m.wait(14).stage === "talk" && m.msgs.length === n1, "speaking timer: still talking at 1:59, nothing sent");
  v = m.wait(1);
  ok(v.stage === "p3" && m.msgs.length === n1 + 1 && /Two minutes are up/.test(m.msgs[n1]) && /Part 3/.test(m.msgs[n1]), "speaking timer: exactly 2:00, then Nella stops the learner and goes to Part 3");
  ok(v.done.includes(2), "mock: Part 2 marked done");
  ok(m.wait(269).stage === "p3", "mock: Part 3 still running at 4:29");
  v = m.wait(1);
  ok(v.stage === "closing" && /Part 3 time is over/.test(m.msgs[m.msgs.length - 1]), "mock: at 4:30 the app ends Part 3 and asks Nella to end the test");
  v = m.f.nellaSaid("Thank you. That's the end of the speaking test.");
  ok(v.stage === "done" && [1, 2, 3].every(p => v.done.includes(p)), "mock completion: done, with Parts 1, 2 and 3 completed");
  ok(m.msgs.length === 4, "mock: exactly 4 app messages in the whole test (" + m.msgs.length + ")");
  const total = 270 + 11 + 60 + 120 + 270;
  ok(total / 60 >= 11 && total / 60 <= 14, "mock: timed parts fit the 11–14 minute test (" + (total / 60).toFixed(1) + " min plus greetings)");
}
// ---------- the order never skips: Part 3 cannot start before Part 2 ----------
{
  const m = make("mock"); m.f.start();
  m.f.nellaSaid("We've been talking about work, and now let's discuss more general questions.");
  ok(m.f.view().stage === "p1", "sequence: a Part 3 phrase during Part 1 does not skip Part 2");
  m.f.nellaSaid("Now I'm going to give you a topic, and I'd like you to talk about it for one to two minutes.");
  ok(m.f.view().stage === "p2card" && m.msgs.length === 0, "sequence: if Nella starts Part 2 herself, the app follows and sends no late message");
  m.wait(5); m.f.nellaQuiet(); ok(m.f.view().stage === "prep", "sequence: the card she read counts, so the minute starts");
  m.f.startPrep(); ok(m.f.view().stage === "prep", "sequence: pressing the button again does not restart the minute");
}
// ---------- the button can start the minute sooner ----------
{
  const m = make("mock"); m.f.start(); m.at(270); m.f.startPrep();
  ok(m.f.view().stage === "prep", "prep button: starts the minute at once");
}
// ---------- Nella finishes the long turn early (learner stopped at 1:20) ----------
{
  const m = make("mock"); m.f.start(); m.at(270); m.f.startPrep(); m.wait(60);
  m.wait(80); m.f.nellaSaid("Thank you. We've been talking about a skill, and I'd like to discuss with you one or two more general questions.");
  ok(m.f.view().stage === "p3" && !m.msgs.some(x => /Two minutes/.test(x)), "early end of the talk: app follows Nella into Part 3 and sends no late 'two minutes' message");
}
// ---------- practice parts ----------
{
  const m = make("p1"); m.f.start();
  ok(m.at(900).stage === "p1" && m.msgs.length === 0, "practice Part 1: no time limit messages (coach decides when it is done)");
  ok(m.f.nellaSaid("That's the end of this practice. Well done!").stage === "done", "practice Part 1: ends when Nella ends the practice");
  const p = make("p2"); ok(p.f.start().stage === "p2card", "practice Part 2: starts with the cue card");
  p.f.nellaSaid("You have one minute to prepare. The timer on your screen starts now."); p.wait(5); p.f.nellaQuiet(); p.wait(60);
  const v = p.wait(120);
  ok(v.stage === "p2fb" && /give your feedback/.test(p.msgs[p.msgs.length - 1]), "practice Part 2: after 2:00 Nella is asked for feedback (not Part 3)");
  const q = make("p3"); ok(q.f.start().stage === "p3" && q.at(900).stage === "p3" && q.msgs.length === 0, "practice Part 3: no time limit messages");
}
// ---------- recovery after a dropped call ----------
{
  const m = make("mock"); m.f.start(); m.at(270); m.f.startPrep(); m.wait(60); m.wait(30);
  const saved = m.f.save();
  ok(saved.stage === "talk", "recovery: the state is saved during the long turn");
  ok(F.resumable(saved, "mock", saved.at + 5 * 60e3), "recovery: resumable 5 minutes later");
  ok(!F.resumable(saved, "mock", saved.at + 16 * 60e3), "recovery: not resumable after 15 minutes");
  ok(!F.resumable(saved, "p1", saved.at + 1000), "recovery: not offered for a different kind of session");
  ok(!F.resumable(Object.assign({}, saved, { stage: "done" }), "mock", saved.at + 1000), "recovery: not offered after a finished test");
  const r = make("mock", 2e12); const v = r.f.start(saved);
  ok(v.stage === "p2card" && v.done.includes(1) && !v.done.includes(2), "recovery: a drop during Part 2 restarts Part 2 from the cue card, Part 1 kept as done");
  const m2 = make("mock"); m2.f.start(); m2.at(200); const s2 = m2.f.save();
  const r2 = make("mock", 3e12); r2.f.start(s2);
  ok(r2.f.view().stage === "p1" && r2.f.view().elapsed === 200, "recovery: a drop in Part 1 keeps the time already used (" + r2.f.view().elapsed + " s)");
  ok(r2.wait(70).stage === "p2card", "recovery: Part 1 then ends at its normal limit");
  const m3 = make("mock"); m3.f.start(); m3.at(270); m3.f.startPrep(); m3.wait(60); m3.wait(120); m3.wait(30);
  const r3 = make("mock", 4e12); ok(r3.f.start(m3.f.save()).stage === "p3", "recovery: a drop in Part 3 goes on with Part 3");
}

console.log(`\nielts-flow: ${pass} passed, ${fail} failed`);
if (fail) { console.log("Failed:\n- " + failed.join("\n- ")); process.exit(1); }
