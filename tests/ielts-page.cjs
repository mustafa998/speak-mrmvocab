// IELTS Speaking Coach in the browser, with a fake voice engine (no Gemini, no minutes used).
// Run the site locally first:  python3 -m http.server 8765   then:  node tests/ielts-page.cjs
// Covers: mock test part sequence on screen, Part 2 preparation and speaking timers, no messages to Nella
// during the long turn, notes kept, completion and the assessment report, recovery after a dropped call,
// the minutes warning, a Topic Trainer practice, the IELTS Coach page, and an ordinary mode left unchanged.
const { chromium } = require("playwright");
const BASE = process.env.BASE || "http://localhost:8765";
let pass = 0, fail = 0; const failed = [];
const ok = (c, m) => { if (c) { pass++; console.log("PASS " + m); } else { fail++; failed.push(m); console.log("FAIL " + m); } };
const GUEST = { access_token: "test", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "r",
  user: { id: "00000000-0000-4000-8000-000000000001", aud: "authenticated", role: "authenticated", is_anonymous: true, app_metadata: {}, user_metadata: {} } };

async function page(b, url, { width = 1280, minutes = { remaining_sec: 3600, plan: "subscriber" }, session = null, dialogs = [] } = {}) {
  const ctx = await b.newContext({ viewport: { width, height: 900 }, permissions: ["microphone"] });
  const p = await ctx.newPage(); p.errs = [];
  p.on("pageerror", e => p.errs.push(String(e)));
  p.on("dialog", d => { dialogs.push(d.message()); d.accept().catch(() => {}); });
  // a guest session without creating a real guest account
  await p.route("**/auth/v1/signup**", r => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(GUEST) }));
  await p.route("**/auth/v1/user**", r => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(GUEST.user) }));
  await p.route("**/functions/v1/**", r => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(minutes) }));
  await p.clock.install();
  if (session) await p.addInitScript(s => sessionStorage.setItem("nella.ielts.flow", s), JSON.stringify(session));
  await p.goto(BASE + url); await p.waitForTimeout(800); await p.clock.runFor(1500);
  await p.evaluate(min => {
    window.__sent = []; window.__ended = 0; window.__started = 0;
    if (!window.NellaGemini) return;
    window.NellaGemini.minutes = async () => min;
    window.NellaGemini.startSession = async o => { window.__started++; window.__opts = o;
      const api = { endSession() { window.__ended++; o.onDisconnect && o.onDisconnect(); }, sendContextualUpdate: t => __sent.push(["ctx", t]), sendUserMessage: t => __sent.push(["msg", t]),
        setMicMuted() {}, getInputVolume: () => 0, getOutputVolume: () => 0, output: null };
      setTimeout(() => o.onConnect && o.onConnect(), 50);
      // like the engine: report the call's own minutes (the free mock test has its own time)
      setTimeout(() => o.onMinutes && o.onMinutes({ remaining_sec: o.trial ? 1020 : min.remaining_sec, plan: o.trial ? "trial" : min.plan, deadline: Date.now() + 1020e3 }), 60);
      return api; };
  }, minutes);
  return p;
}
// the call setup waits on real network replies (sign-in, minutes): let real time pass along with the fake clock
async function call(p) { await p.click("#orb"); for (let i = 0; i < 6; i++) { await p.clock.runFor(400); await p.waitForTimeout(250); } }
// run the fake clock one second at a time until cond() is true; returns the seconds it took (or -1)
async function until(p, cond, maxSec) { for (let i = 1; i <= maxSec; i++) { await p.clock.runFor(1000); if (await cond()) return i; } return -1; }
const msgs = (p, re) => p.evaluate(s => __sent.filter(x => x[0] === "msg" && new RegExp(s).test(x[1])).length, re.source);
const nella = (p, text) => p.evaluate(t => __opts.onMessage({ role: "agent", message: t }), text);
const stage = p => p.locator("#ieltsCue .iStage").textContent();

(async () => {
  const b = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] });
  // ---------- 1. full mock test ----------
  for (const width of [1280, 390]) {
    const tag = width < 500 ? "phone" : "desktop";
    const p = await page(b, "/index.html?mode=ielts&embed=1&ielts=full", { width });
    await call(p);
    ok(await p.evaluate(() => __opts.promptMode) === "ielts_mock", tag + " mock: examiner prompt (ielts_mock) is used");
    const plan = await p.evaluate(() => (__sent.find(x => /IELTS MOCK TEST/.test(x[1])) || [])[1] || "");
    ok(/PART 1/.test(plan) && /PART 2\. Cue card/.test(plan) && /PART 3/.test(plan), tag + " mock: the plan has Parts 1, 2 and 3");
    ok(await p.locator("#ieltsCue").isVisible() && /Part 1/.test(await stage(p)), tag + " mock: progress panel shows Part 1");
    ok(await p.locator("#ieltsCue .iSteps li.now").textContent().then(t => /Part 1/.test(t)), tag + " mock: progress indicator highlights Part 1");
    ok(!(await p.locator("#ieltsCue .iCard").isVisible()), tag + " mock: no cue card during Part 1");
    let t = await until(p, async () => await msgs(p, /Part 1 time is over/) > 0, 290);
    ok(t >= 265 && t <= 272, tag + " sequence: Part 1 ends at 4:30 (" + t + " s after the 2.4 s call setup) and Nella is told to give the cue card");
    await nella(p, "Now I'm going to give you a topic, and I'd like you to talk about it for one to two minutes. Before you talk, you'll have one minute to think. Your one minute starts now.");
    ok(await p.locator("#ieltsCue .iCard").isVisible(), tag + " Part 2: cue card is on screen");
    t = await until(p, async () => /Preparation/.test(await stage(p)), 30);
    ok(t > 0 && /left/.test(await p.locator("#ieltsCue .iClock").textContent()), tag + " Part 2: the preparation minute started by itself once Nella finished reading the card (" + t + " s)");
    await p.fill("#iNotes", "night shifts, patients, tired");
    t = await until(p, async () => await msgs(p, /preparation is over/) > 0, 70);
    ok(t >= 59 && t <= 62 && /Your talk/.test(await stage(p)), tag + " prep timer: one minute (" + t + " s), then Nella starts the learner");
    const before = await p.evaluate(() => __sent.length);
    t = await until(p, async () => await p.locator("#ieltsCue .iWarn").isVisible(), 130);
    ok(t >= 104 && t <= 107, tag + " Part 2: gentle warning on screen at 1:45 (" + t + " s)");
    ok(await p.evaluate(() => __sent.length) === before, tag + " no interruption: nothing was sent to Nella during the first 1:45 of the long turn");
    ok(await p.inputValue("#iNotes") === "night shifts, patients, tired", tag + " Part 2: the learner's notes are kept while the timers run");
    const t2 = await until(p, async () => await msgs(p, /Two minutes are up/) > 0, 30);
    ok(t + t2 >= 119 && t + t2 <= 122 && /Part 3/.test(await stage(p)), tag + " speaking timer: 2:00 (" + (t + t2) + " s), then Nella stops the learner and Part 3 starts");
    ok(await p.evaluate(n => __sent.length, 0) === before + 1, tag + " no interruption: the 2:00 message is the only one sent during the long turn");
    const saved = await p.evaluate(() => JSON.parse(sessionStorage.getItem("nella.ielts.flow") || "null"));
    ok(saved && saved.flow.stage === "p3" && saved.plan.card, tag + " recovery: the test state is saved while it runs");
    t = await until(p, async () => await msgs(p, /Part 3 time is over/) > 0, 300);
    ok(t >= 268 && t <= 296, tag + " sequence: Part 3 ends at about 4:30 (" + t + " s; waits up to 25 s for a pause) and Nella is asked to end the test");
    await nella(p, "Thank you. That's the end of the speaking test.");
    const first = await p.evaluate(() => __opts.clientTools.save_session_summary({ did_well: ["Long answers"], corrections: [], practice_goal: "x" }));
    ok(/ielts_feedback is missing/.test(first) && !(await p.locator("#sIelts").isVisible()), tag + " report: a summary without the bands is refused once and Nella is asked again");
    await p.evaluate(() => __opts.clientTools.save_session_summary({ did_well: ["Long answers", "Good examples"], corrections: [], mistake_patterns: [], new_vocabulary: [], practice_goal: "Use past tenses", next_opener: "Hi!",
      ielts_feedback: { fluency: { band: "6.0", reason: "r", strength: "You kept talking for two minutes.", improve: "Use linking words.", example: "I work in a hospital" },
        lexical: { band: "6.5", reason: "r", strength: "Good topic words.", improve: "More collocations." }, grammar: { band: "5.5", reason: "r", strength: "Some complex sentences.", improve: "Verb endings." },
        pronunciation: { band: "6.0", reason: "r", strength: "Clear.", improve: "Word stress." }, overall: "6.0", next_band_tip: "Extend your Part 3 answers.",
        grammar_corrections: [{ said: "the shift make me tired", better: "the shift makes me tired", why: "he/she/it + s" }, { said: "Taxes alone don't change habits.", better: "taxes alone don't change habits", why: "invented" }], vocabulary_upgrades: [{ said: "very tired", better: "exhausted" }],
        repeated_mistakes: ["third person s"], useful_expressions: ["it depends on"], exercises: ["Say 5 sentences with he/she."], study_plan: ["Week 1: one Part 2 card a day."], practice_topics: ["Health"] } }));
    await p.clock.runFor(1000);
    const rep = await p.locator("#sIelts").textContent();
    ok(await p.locator("#sIelts").isVisible() && rep.includes("AI Estimated IELTS Speaking Band — Not an Official IELTS Score"), tag + " report: shown, with the required label");
    ok((await p.locator("#sIelts .ibn").allTextContents()).join(",") === "6.0,6.5,5.5,6.0" && /Overall estimated band: 6\.0/.test(rep), tag + " report: a band for each of the 4 criteria and the overall band");
    ok(/You kept talking/.test(rep) && /Use linking words/.test(rep) && /I work in a hospital/.test(rep), tag + " report: strength, priority improvement and evidence per criterion");
    ok(/the shift makes me tired/.test(rep) && /exhausted/.test(rep) && /third person s/.test(rep) && /Week 1/.test(rep) && /Say 5 sentences/.test(rep), tag + " report: corrections, better words, repeated mistakes, exercises and study plan");
    ok(!/invented/.test(rep), tag + " report: a 'correction' that changes nothing is not shown");
    ok(/not a measured score/.test(rep), tag + " report: pronunciation is labelled as not measured");
    await p.clock.runFor(9000);
    ok(await p.evaluate(() => __ended) >= 1, tag + " completion: the call ends by itself after the report is saved");
    ok(await p.evaluate(() => sessionStorage.getItem("nella.ielts.flow")) === null, tag + " completion: no resume offered after a finished test");
    if (tag === "desktop") await p.locator("#summary").screenshot({ path: process.env.SHOT_DIR ? process.env.SHOT_DIR + "/ielts-report.png" : "/tmp/ielts-report.png" }).catch(() => {});
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), tag + " layout: no sideways scrolling");
    ok(!p.errs.length, tag + " mock: no page errors " + p.errs.join(" | "));
    await p.context().close();
  }
  // ---------- 2. recovery after a dropped call ----------
  {
    const now = Date.now(), dialogs = [];
    const session = { at: now - 60e3, flow: { kind: "mock", stage: "talk", elapsed: 50, done: [1], at: now - 60e3 },
      plan: { part: "full", p1: [{ t: "Work", q: ["Do you work?"] }], card: { theme: "skills", task: "Describe a skill you learned.", pts: ["a", "b", "c", "and explain why."], p3: ["Why?"] }, topic: "", target: "6.5",
        talk: ["Nella: Your one minute starts now.", "Learner: I learned to drive when I was eighteen."] } };
    const p = await page(b, "/index.html?mode=ielts&embed=1&ielts=full", { session, dialogs });
    await call(p);
    ok(dialogs.some(d => /Continue your mock test from Part 2/.test(d)), "recovery: offers to continue the mock test from Part 2");
    ok(/continue the mock test from Part 2. Are you ready for your topic/.test(await p.evaluate(() => __opts.overrides && __opts.overrides.agent.firstMessage)), "recovery: Nella's first line continues, it does not restart");
    ok(/RESUME: the call dropped during Part 2/.test(await p.evaluate(() => (__sent.find(x => /IELTS MOCK TEST/.test(x[1])) || [])[1])), "recovery: the plan tells Nella to go on with Part 2");
    ok(/What was said just before the call dropped[\s\S]*I learned to drive/.test(await p.evaluate(() => (__sent.find(x => /IELTS MOCK TEST/.test(x[1])) || [])[1])), "recovery: Nella is told what the learner said before the drop");
    await nella(p, "Welcome back! Here is your topic again.");
    await p.clock.runFor(1500);
    const sv = await p.evaluate(() => JSON.parse(sessionStorage.getItem("nella.ielts.flow") || "null"));
    ok(sv && sv.plan.talk.length === 3 && /Welcome back/.test(sv.plan.talk[2]), "recovery: the saved exchanges continue after the resume (" + (sv ? sv.plan.talk.length : 0) + ")");
    ok(/Your topic/.test(await stage(p)) && /Describe a skill you learned/.test(await p.locator("#ieltsCue .iCard").textContent()), "recovery: the same cue card is back on screen");
    await p.context().close();
  }
  // ---------- 3. minutes: a mock test with too few minutes left asks first ----------
  {
    const dialogs = [];
    const p = await page(b, "/index.html?mode=ielts&embed=1&ielts=full", { minutes: { remaining_sec: 300, plan: "free" }, dialogs });
    p.removeAllListeners("dialog"); p.on("dialog", d => { dialogs.push(d.message()); d.dismiss().catch(() => {}); });
    await call(p);
    ok(dialogs.some(d => /5 minutes left today/.test(d) && /about 14 minutes/.test(d)), "wallet: warns that a mock test needs about 14 minutes");
    ok(await p.evaluate(() => __started) === 0, "wallet: saying no starts no call (no minutes used)");
    await p.context().close();
  }
  // ---------- 3b. the free mock test for free accounts ----------
  {
    const dialogs = [];
    const p = await page(b, "/index.html?mode=ielts&embed=1&ielts=full", { minutes: { remaining_sec: 0, plan: "free", reason: "daily_used", ielts_trial: { state: "available", remaining_sec: 1020 } }, dialogs });
    await call(p);
    ok(dialogs.some(d => /free IELTS mock test/.test(d) && /does not use your daily minutes/.test(d)), "free mock test: offered to a free account with no minutes left");
    ok(await p.evaluate(() => __started) === 1 && await p.evaluate(() => __opts.trial) === "ielts_mock", "free mock test: the call starts on the trial, not the daily minutes");
    ok(!dialogs.some(d => /minutes left today, and a full mock test/.test(d)), "free mock test: no 'not enough minutes' warning");
    ok(/free mock test/.test(await p.locator("#mins").textContent()), "free mock test: the timer says it is the free test");
    ok(await p.locator("#minsBox").isHidden(), "free mock test: no 'no minutes' box");
    await p.context().close();
  }
  {
    const dialogs = [];
    const p = await page(b, "/index.html?mode=ielts&embed=1&ielts=full", { minutes: { remaining_sec: 0, plan: "free", reason: "daily_used", ielts_trial: { state: "active", remaining_sec: 400 } }, dialogs });
    await call(p);
    ok(!dialogs.some(d => /free IELTS mock test/.test(d)) && await p.evaluate(() => __opts.trial) === "ielts_mock", "free mock test: a dropped free test goes on without asking again");
    await p.context().close();
  }
  {
    const p = await page(b, "/index.html?mode=ielts&embed=1&ielts=full", { minutes: { remaining_sec: 0, plan: "free", reason: "daily_used", ielts_trial: { state: "used" } } });
    await call(p);
    ok(await p.evaluate(() => __started) === 0 && await p.locator("#minsBox").isVisible(), "free mock test used: no call, the 'no minutes' box shows");
    ok(await p.locator('#minsBox a[href*="start=full"]').count() === 0, "free mock test used: no free-test button");
    await p.context().close();
  }
  {
    const p = await page(b, "/index.html?mode=free", { minutes: { remaining_sec: 0, plan: "free", reason: "daily_used", ielts_trial: { state: "available", remaining_sec: 1020 } } });
    await call(p);
    ok(await p.evaluate(() => __started) === 0 && await p.locator('#minsBox a[href*="start=full"]').count() === 1, "no minutes left: the box offers the free IELTS mock test");
    await p.context().close();
  }
  {
    const dialogs = [];
    const p = await page(b, "/index.html?mode=ielts&embed=1&ielts=full", { minutes: { remaining_sec: 300, plan: "guest", ielts_trial: { state: "none" } }, dialogs });
    await call(p);
    ok(dialogs.some(d => /Sign up free/.test(d) && /first full mock test/.test(d)) && await p.evaluate(() => __started) === 0, "guest: a mock test offers free sign-up for the free test, and starts no call");
    await p.context().close();
  }
  {
    const dialogs = [];
    const p = await page(b, "/index.html?mode=ielts&embed=1&ielts=full", { minutes: { remaining_sec: 3600, plan: "subscriber", ielts_trial: { state: "none" } }, dialogs });
    await call(p);
    ok(await p.evaluate(() => __opts.trial) === undefined && !dialogs.length, "subscriber: normal mock test, no trial and no questions");
    await p.context().close();
  }
  // ---------- 4. Topic Trainer practice ----------
  {
    const p = await page(b, "/index.html?mode=ielts&embed=1&ielts=p2&topic=health");
    await call(p);
    ok(await p.evaluate(() => __opts.promptMode) === "ielts", "topic practice: coach prompt (ielts)");
    const plan = await p.evaluate(() => (__sent.find(x => /IELTS PRACTICE/.test(x[1])) || [])[1] || "");
    ok(/Topic Trainer: Health/.test(plan) && /balanced diet/.test(plan), "topic practice: the plan uses the Health topic and its words");
    ok(/healthy habit|ill or injured/.test(await p.locator("#ieltsCue .iCard").textContent()), "topic practice: a Health cue card");
    ok(!(await p.locator("#ieltsCue .iSteps").isVisible()), "topic practice: no mock-test progress bar in practice");
    await p.context().close();
  }
  // ---------- 4b. Part 1 and Part 3 practice (no cue card in Part 1) ----------
  for (const part of ["p1", "p3"]) {
    const p = await page(b, "/index.html?mode=ielts&embed=1&ielts=" + part);
    await call(p);
    const plan = await p.evaluate(() => (__sent.find(x => /IELTS PRACTICE/.test(x[1])) || [])[1] || "");
    ok(plan.includes(part === "p1" ? "PART 1." : "PART 3.") && /Single-part practice/.test(plan), part + " practice: Nella gets the plan for this part only");
    ok(!plan.includes(part === "p1" ? "PART 3." : "PART 1."), part + " practice: no other part in the plan");
    ok(await p.locator("#ieltsCue").isVisible() && !(await p.locator("#ieltsCue .iCard").isVisible()), part + " practice: panel shown, no cue card");
    ok(!p.errs.length, part + " practice: no page errors " + p.errs.join(" | "));
    await p.context().close();
  }
  // ---------- 5. an ordinary mode is unchanged ----------
  {
    const p = await page(b, "/index.html?mode=free");
    await call(p);
    ok(await p.evaluate(() => __opts.promptMode) === "free" && !(await p.locator("#ieltsCue").isVisible()), "free talk: no IELTS panel, normal prompt");
    ok(await p.evaluate(() => __sent.filter(x => x[0] === "msg").length) === 0, "free talk: no app timing messages");
    ok(!p.errs.length, "free talk: no page errors");
    await p.context().close();
  }
  // ---------- 6. the IELTS Coach page ----------
  for (const width of [1280, 390]) {
    const tag = width < 500 ? "phone" : "desktop";
    const p = await page(b, "/ielts.html#topics", { width });
    ok(await p.locator(".tb").count() === 15, tag + " coach page: 15 topics in the Topic Trainer");
    await p.locator(".tb").nth(4).click();
    const td = await p.locator("#td").textContent();
    ok(/Part 1 questions/.test(td) && /Part 2 cue cards/.test(td) && /Useful vocabulary/.test(td) && /Natural collocations/.test(td) && /Sentence frames/.test(td) && /Ideas to develop/.test(td), tag + " coach page: a topic shows all its parts");
    ok(await p.locator('#td a[href*="topic=health"]').count() === 3, tag + " coach page: practise buttons open Nella on this topic");
    await p.selectOption("#target", "6.5"); await p.clock.runFor(300);
    ok(await p.evaluate(() => JSON.parse(localStorage.getItem("nella.ielts.v1")).target) === "6.5", tag + " coach page: target band is saved");
    await p.goto(BASE + "/ielts.html#mock"); await p.clock.runFor(500);
    ok(await p.locator("#v-mock").isVisible() && await p.locator('#v-mock a[href*="start=full"]').count() === 1, tag + " coach page: mock test section starts a full test");
    await p.locator('#v-mock a[href*="start=full"]').click(); await p.clock.runFor(1500);
    ok(await p.locator("#callwrap").isVisible() && /\/ielts\.html/.test(p.url()) && /mode=ielts&embed=1&ielts=full/.test(await p.locator("#callframe").getAttribute("src")), tag + " coach page: the mock test opens in a call window on this page");
    const fr = p.frameLocator("#callframe");
    await fr.locator("#orb").waitFor({ timeout: 8000 });
    ok(!(await fr.locator("header.nav").isVisible()) && !(await fr.locator("#modes").isVisible()) && await fr.locator("#orb").isVisible() && /Dr\. Sarah/.test(await fr.locator("#coachName").textContent()), tag + " coach page: the window shows only Dr. Sarah's call, no home page parts");
    await p.locator("#callClose").click(); await p.clock.runFor(500);
    ok(!(await p.locator("#callwrap").isVisible()) && /\/ielts\.html#mock$/.test(p.url()), tag + " coach page: Close returns to the IELTS page");
    await p.goto(BASE + "/index.html?mode=ielts&ielts=p2&topic=health"); await p.clock.runFor(1500);
    ok(/\/ielts\.html/.test(p.url()) && await p.locator("#callwrap").isVisible() && /ielts=p2&topic=health/.test(await p.locator("#callframe").getAttribute("src")), tag + " coach page: an old home-page IELTS link opens the call on the IELTS page");
    await p.goto(BASE + "/ielts.html#progress"); await p.clock.runFor(1500);
    ok(/Sign in/.test(await p.locator("#pg").textContent()), tag + " coach page: progress asks guests to sign in (no made-up data)");
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), tag + " coach page: no sideways scrolling");
    ok(!p.errs.length, tag + " coach page: no page errors " + p.errs.join(" | "));
    await p.context().close();
  }
  await b.close();
  console.log(`\nielts-page: ${pass} passed, ${fail} failed`);
  if (fail) { console.log("Failed:\n- " + failed.join("\n- ")); process.exit(1); }
})();
