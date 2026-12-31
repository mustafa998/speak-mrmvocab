// IELTS Speaking: the app's side of the test. It keeps the parts in order and the timers exact, and sends
// Nella short private messages ("[App message – private] …") when a part's time is over. Nella reads them
// silently. No timing depends on Nella: she can forget the clock, the app does not.
//
//   kind: "mock" (full test: Part 1 → Part 2 → Part 3, examiner, no feedback until the end)
//         "p1" | "p2" | "p3" (practice of one part, coach)
//   const f = IELTSFlow.create({ kind, send: text => …, onChange: state => …, now: () => Date.now() })
//   f.start(resumeState?)   f.tick() every second   f.nellaSaid(text) for each finished Nella turn
//   f.nellaQuiet() when Nella stops speaking   f.startPrep() from the screen button   f.save() → JSON for recovery
(function (root) {
  const LIMITS = { p1: 270, prep: 60, talk: 120, warn: 105, p3: 270 };   // seconds
  const MSG = {
    toP2: "[App message – private] Part 1 time is over. Finish this exchange in one short sentence, then start Part 2 now: give the learner the cue card from the plan.",
    prepOver: "[App message – private] The one-minute preparation is over. Tell the learner to start speaking now.",
    talkOverMock: "[App message – private] Two minutes are up. Stop the learner politely, ask one short rounding-off question, then go on to Part 3.",
    talkOverPractice: "[App message – private] Two minutes are up. Stop the learner politely and give your feedback on the talk.",
    endTest: "[App message – private] Part 3 time is over. Ask no new question. End the test now as your instructions say."
  };
  // Nella moved on by herself (the app then follows her rather than sending a late message)
  const STARTS_P2 = /give you a topic|cue card|talk about it for one to two minutes/i;
  const STARTS_P3 = /part 3|we've been talking about|now (i'd like to|let's) (discuss|ask you|talk about)|more general questions/i;
  const ENDS = /end of (the|this) (speaking )?(test|practice)/i;

  function create(o) {
    const now = o.now || (() => Date.now()), L = Object.assign({}, LIMITS, o.limits || {});
    const kind = o.kind, mock = kind === "mock";
    let st = { kind, stage: "idle", since: 0, done: [], warned: false, prepAuto: false };
    const sent = [];
    const secs = () => Math.floor((now() - st.since) / 1000);
    function go(stage, extra) { st = Object.assign({}, st, { stage, since: now(), warned: false, heard: false }, extra || {}); o.onChange && o.onChange(view()); }
    function send(t) { sent.push(t); o.send && o.send(t); }
    function finishPart(p) { if (!st.done.includes(p)) st.done = st.done.concat(p); }
    function view() {
      const s = st.stage, t = secs();
      const left = s === "p1" && mock ? L.p1 - t : s === "prep" ? L.prep - t : s === "talk" ? L.talk - t : s === "p3" && mock ? L.p3 - t : null;
      return { kind, stage: s, elapsed: t, left: left == null ? null : Math.max(0, left), warn: s === "talk" && t >= L.warn,
        part: s === "p1" ? 1 : s === "p2card" || s === "prep" || s === "talk" || s === "p2fb" ? 2 : s === "p3" ? 3 : null, done: st.done.slice() };
    }
    function start(resume) {
      const first = mock || kind === "p1" ? "p1" : kind === "p2" ? "p2card" : "p3";
      if (resume && resume.kind === kind && resume.stage && resume.stage !== "done") {
        // a dropped call: go on from the start of the part that was running (Part 1 keeps the time already used)
        st.done = (resume.done || []).slice();
        const s = resume.stage === "prep" || resume.stage === "talk" ? "p2card" : resume.stage === "p2fb" ? (mock ? "p3" : "p2fb") : resume.stage;
        go(s); if (s === "p1" && resume.elapsed) st.since = now() - Math.min(resume.elapsed, L.p1 - 30) * 1000;
        return view();
      }
      go(first); return view();
    }
    function tick() {
      const s = st.stage, t = secs();
      if (s === "p1" && mock && t >= L.p1) { finishPart(1); send(MSG.toP2); go("p2card"); }
      else if (s === "prep" && t >= L.prep) { send(MSG.prepOver); go("talk"); }
      else if (s === "talk") {
        if (t >= L.talk) { finishPart(2); send(mock ? MSG.talkOverMock : MSG.talkOverPractice); go(mock ? "p3" : "p2fb"); }
        else if (t >= L.warn && !st.warned) { st.warned = true; o.onChange && o.onChange(view()); }   // on screen only: never interrupt the talk
      }
      else if (s === "p3" && mock && t >= L.p3) { finishPart(3); send(MSG.endTest); go("closing"); }
      return view();
    }
    function nellaSaid(text) {
      const s = st.stage; text = String(text || "");
      if (s === "p2card" && (STARTS_P2.test(text) || /one minute|starts now|prepare/i.test(text))) st.heard = true;   // she is giving the cue card
      if (ENDS.test(text) && s !== "talk") { if (s === "p3") finishPart(3); if (s === "p1") finishPart(1); go("done"); return view(); }
      if (s === "p1" && mock && STARTS_P2.test(text)) { finishPart(1); go("p2card"); st.heard = true; }
      else if (s === "talk" && mock && secs() >= 20 && STARTS_P3.test(text)) { finishPart(2); go("p3"); }
      else if (s === "p2fb" && mock && STARTS_P3.test(text)) { go("p3"); }
      return view();
    }
    // after Nella has read the cue card, the minute starts by itself (the button can start it sooner)
    function nellaQuiet() { if (st.stage === "p2card" && st.heard && secs() >= 4) startPrep(); return view(); }
    function startPrep() { if (st.stage === "p2card") go("prep"); return view(); }
    function closing() { if (st.stage !== "done") go("closing"); return view(); }
    function save() { return { kind, stage: st.stage, elapsed: secs(), done: st.done.slice(), at: now() }; }
    return { start, tick, nellaSaid, nellaQuiet, startPrep, closing, save, view, sent, LIMITS: L };
  }
  // a saved state is worth resuming only for a short while after the drop
  function resumable(saved, kind, at) { return !!(saved && saved.kind === kind && saved.stage && !["idle", "done", "closing"].includes(saved.stage) && (at - saved.at) < 15 * 60 * 1000); }
  const api = { create, resumable, LIMITS, MSG };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.IELTSFlow = api;
})(typeof window !== "undefined" ? window : globalThis);
