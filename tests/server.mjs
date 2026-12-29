// Nella server tests: sign-in, minutes, the voice-token function, billing, and that one learner
// can never read or change another learner's data. Needs two confirmed test accounts:
//   QA_A=a@example.com QA_B=b@example.com QA_PASSWORD=... node tests/server.mjs
const U = "https://yqzcvngbpsqzplowzvvk.supabase.co", K = "sb_publishable_Ri0LwPGxN_uP8N3WB4W8FQ_IYOCxUbY";
const ORIGIN = "https://speak.mrmvocab.com";
let pass = 0, fail = 0; const failed = [];
const ok = (c, m) => { if (c) { pass++; console.log("PASS " + m); } else { fail++; failed.push(m); console.log("FAIL " + m); } };
const H = t => ({ apikey: K, "Content-Type": "application/json", Origin: ORIGIN, ...(t ? { Authorization: "Bearer " + t } : {}) });
const req = async (path, { method = "POST", token, body, headers } = {}) => {
  const r = await fetch(U + path, { method, headers: { ...H(token), ...(headers || {}) }, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
  let j = null; const txt = await r.text(); try { j = JSON.parse(txt); } catch { j = txt; } return { s: r.status, j };
};
const signIn = async email => (await req("/auth/v1/token?grant_type=password", { body: { email, password: process.env.QA_PASSWORD } })).j;
const A = await signIn(process.env.QA_A), B = await signIn(process.env.QA_B);
ok(A.access_token && B.access_token, "two test learners can sign in with email");
const ta = A.access_token, tb = B.access_token, ida = A.user.id, idb = B.user.id;
ok((await signIn(process.env.QA_A.replace("@", "+wrong@"))).access_token === undefined, "wrong email/password is refused");

// ---- voice-token function ----
const gt = (body, token) => req("/functions/v1/gemini-token", { token, body });
ok((await gt({ action: "status" })).s === 401, "voice token: refused without sign-in");
ok((await gt({ action: "status" }, "not-a-real-token")).s === 401, "voice token: refused with a fake sign-in");
const st = await gt({ action: "status" }, ta);
ok(st.s === 200 && typeof st.j.remaining_sec === "number" && st.j.tz === "Africa/Khartoum", `voice token: minutes status works (${st.j.plan}, ${st.j.remaining_sec}s)`);
const pre = await fetch(U + "/functions/v1/gemini-token", { method: "OPTIONS", headers: { Origin: ORIGIN, "Access-Control-Request-Method": "POST" } });
ok(pre.ok && (pre.headers.get("access-control-allow-origin") || "").includes("speak.mrmvocab.com") || pre.headers.get("access-control-allow-origin") === "*", "voice token: the site's browser requests are allowed (CORS)");
const MODEL = "models/gemini-3.1-flash-live-preview";
const tk = await gt({ action: "token", model: MODEL }, ta);
ok(tk.s === 200 && tk.j.token && tk.j.call && !/AIza/.test(JSON.stringify(tk.j)), "voice token: gives a short-lived call token, never the Google key");
if (tk.j.call) {
  const tk2 = await gt({ action: "token", model: MODEL }, ta);
  ok(tk2.s === 200 || tk2.s === 409 || tk2.s === 429, `voice token: a second call while one is open is handled (${tk2.s})`);
  const otherEnd = await gt({ action: "end", call: tk.j.call }, tb);
  const stillOpen = await req(`/rest/v1/voice_calls?id=eq.${tk.j.call}&select=ended_at`, { method: "GET", token: ta });
  ok(Array.isArray(stillOpen.j) && stillOpen.j[0] && !stillOpen.j[0].ended_at, `voice token: another learner cannot end my call (${otherEnd.s})`);
  ok((await gt({ action: "end", call: tk.j.call }, ta)).s === 200, "voice token: my call is ended and counted");
  if (tk2.j && tk2.j.call) await gt({ action: "end", call: tk2.j.call }, ta);
}

// ---- billing ----
const bl = (body, token, headers) => req("/functions/v1/billing", { token, body, headers });
ok([401, 403].includes((await bl({ action: "refund", reason: "x" })).s), "billing: refund refused without sign-in");
ok([401, 403].includes((await bl({ action: "portal" })).s), "billing: subscription portal refused without sign-in");
const rf = await bl({ action: "refund", reason: "testing" }, ta);
ok(rf.s >= 400 && /no_subscription|refund/.test(JSON.stringify(rf.j)), `billing: refund without a paid subscription is refused (${JSON.stringify(rf.j).slice(0, 60)})`);
const fake = JSON.stringify({ event_id: "evt_fake", event_type: "subscription.activated", data: { id: "sub_" + "x".repeat(26), status: "active", custom_data: { user_id: ida } } });
const wh = await req("/functions/v1/billing", { body: fake, headers: { "Paddle-Signature": "ts=1;h1=deadbeef" } });
ok(wh.s === 401 || wh.s === 400, `billing: a fake payment notice (bad signature) is rejected (${wh.s})`);
const myp = await req("/rest/v1/rpc/my_plan", { token: ta, body: {} });
ok(myp.s === 200 && myp.j.status !== "active", "billing: the fake notice did not give Premium");

// ---- learner data isolation ----
const fake = await req("/rest/v1/rpc/record_session", { token: tb, body: { s: { did_well: ["fake"] } } });
ok(fake.s === 400 && /no_recent_call/.test(JSON.stringify(fake.j)), `a hand-made summary without a real call is refused (${fake.s})`);
const pa = await req("/rest/v1/rpc/premium_access", { token: tb, body: { uid: ida } });
ok(pa.j === false, "premium_access answers nothing about another learner");
await gt({ action: "token", model: "models/gemini-3.1-flash-live-preview" }, ta);   // a real call, as the page does
const rec = await req("/rest/v1/rpc/record_session", { token: ta, body: { s: {
  did_well: ["QA-A only: asked clear questions", "QA-A only: used past tense"], corrections: [{ wrong: "I go yesterday", right: "I went yesterday", note: "past simple" }],
  mistake_patterns: [{ pattern: "qa-a past simple", category: "grammar", wrong: "I go yesterday", right: "I went yesterday" }],
  new_vocabulary: [{ word: "qa-a-word", meaning: "test" }], difficult_words: ["qa-a-hard"], topics: ["qa-a topic"], practice_goal: "QA-A goal",
  next_opener: "QA-A opener?", level_estimate: "A2", metrics: { kind: "practice", mode: "free", learner_talk_sec: 75, duration_sec: 140 } } } });
ok(rec.s === 200 || rec.s === 204, `learner A can save a session summary (${rec.s} ${typeof rec.j === "string" ? rec.j.slice(0, 80) : ""})`);
const lvl = await req("/rest/v1/rpc/save_level_report", { token: ta, body: { report: { level: "A2", strengths: ["QA-A"], weaknesses: ["QA-A"], scores: {}, summary: "QA-A level" } } });
ok(lvl.s === 200 || lvl.s === 204, `learner A can save a level report (${lvl.s})`);
const ctxA = await req("/rest/v1/rpc/get_learner_context", { token: ta, body: {} });
ok(JSON.stringify(ctxA.j).includes("QA-A"), "memory: learner A's next call gets A's history");
const ctxB = await req("/rest/v1/rpc/get_learner_context", { token: tb, body: {} });
ok(!JSON.stringify(ctxB.j).includes("QA-A"), "memory: learner B's call never gets A's history");
const TABLES = ["learner_profiles", "learner_sessions", "learner_mistakes", "learner_corrections", "learner_vocab", "learner_topics", "learner_level_history", "learner_program_progress", "learner_pron_attempts", "voice_calls", "voice_plans", "billing_refunds", "billing_events", "voice_plan_emails", "pron_usage"];
for (const t of TABLES) {
  const mine = await req(`/rest/v1/${t}?select=*&limit=50`, { method: "GET", token: ta });
  const asB = await req(`/rest/v1/${t}?select=*&user_id=eq.${ida}`, { method: "GET", token: tb });
  const asGuest = await req(`/rest/v1/${t}?select=*&limit=5`, { method: "GET" });
  const leakB = Array.isArray(asB.j) && asB.j.length > 0;
  const leakAnon = Array.isArray(asGuest.j) && asGuest.j.length > 0;
  const onlyMine = !Array.isArray(mine.j) || mine.j.every(r => !("user_id" in r) || r.user_id === ida);
  ok(!leakB && !leakAnon && onlyMine, `isolation ${t}: A sees only A's rows; B and signed-out visitors see none of A's`);
  // writes straight to the table are blocked (only the server functions write)
  const ins = await req(`/rest/v1/${t}`, { token: tb, body: { user_id: ida }, headers: { Prefer: "return=minimal" } });
  ok(ins.s >= 400, `isolation ${t}: B cannot write rows (${ins.s})`);
  const del = await req(`/rest/v1/${t}?user_id=eq.${ida}`, { method: "DELETE", token: tb, headers: { Prefer: "return=representation" } });
  ok(del.s >= 400 || (Array.isArray(del.j) && del.j.length === 0), `isolation ${t}: B cannot delete A's rows`);
}
const after = await req("/rest/v1/rpc/get_learner_context", { token: ta, body: {} });
ok(JSON.stringify(after.j).includes("QA-A"), "isolation: A's data is still there after B's attempts");
const upd = await req(`/rest/v1/voice_plans?user_id=eq.${idb}`, { method: "PATCH", token: tb, body: { unlimited: true, status: "active" }, headers: { Prefer: "return=representation" } });
ok(upd.s >= 400 || (Array.isArray(upd.j) && upd.j.length === 0), "billing: a learner cannot give themselves Premium or unlimited minutes");
const set = await req(`/rest/v1/app_settings?key=eq.payments_enabled`, { method: "PATCH", token: tb, body: { value: true }, headers: { Prefer: "return=representation" } });
ok(set.s >= 400 || (Array.isArray(set.j) && set.j.length === 0), "settings: a learner cannot switch payments or Premium gating");
// delete my learning data only deletes mine
const delB = await req("/rest/v1/rpc/delete_my_learning_data", { token: tb, body: {} });
const stillA = await req("/rest/v1/rpc/get_learner_context", { token: ta, body: {} });
ok((delB.s === 200 || delB.s === 204) && JSON.stringify(stillA.j).includes("QA-A"), "\"Delete my data\" by B leaves A's data untouched");
console.log(`\nserver: ${pass} passed, ${fail} failed`); if (fail) { console.log("Failed:\n- " + failed.join("\n- ")); process.exit(1); }
