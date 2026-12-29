// Minutes rules on the real server (status only: no call is started, no minutes used).
//   QA_FRESH=c@example.com QA_PASSWORD=... node tests/minutes.mjs
// A fresh email account must get the 10 welcome minutes; a guest must get 5; a guest can't sign up as unlimited.
const U = "https://yqzcvngbpsqzplowzvvk.supabase.co", K = "sb_publishable_Ri0LwPGxN_uP8N3WB4W8FQ_IYOCxUbY";
let pass = 0, fail = 0; const failed = [];
const ok = (c, m) => { if (c) { pass++; console.log("PASS " + m); } else { fail++; failed.push(m); console.log("FAIL " + m); } };
const post = async (path, body, token) => { const r = await fetch(U + path, { method: "POST", headers: { apikey: K, "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: JSON.stringify(body) }); return { s: r.status, j: await r.json().catch(() => null) }; };
const fresh = (await post("/auth/v1/token?grant_type=password", { email: process.env.QA_FRESH, password: process.env.QA_PASSWORD })).j;
const st = (await post("/functions/v1/gemini-token", { action: "status" }, fresh.access_token)).j;
ok(st.remaining_sec === 600 && st.plan !== "unlimited", `new email account: 10 welcome minutes (${st.plan}, ${st.remaining_sec}s)`);
const plan = (await post("/rest/v1/rpc/my_plan", {}, fresh.access_token)).j;
ok(plan.tier === "free" && plan.gating === false, `new email account: Free plan, all modes open while gating is off (${plan.tier})`);
const g = (await post("/auth/v1/signup", { data: {} })).j;
ok(g.access_token && g.user.is_anonymous, "guest: can start without an email");
const gs = (await post("/functions/v1/gemini-token", { action: "status" }, g.access_token)).j;
ok(gs.remaining_sec <= 300 && gs.plan !== "unlimited", `guest: at most 5 minutes (${gs.plan}, ${gs.remaining_sec}s, ${gs.reason || ""})`);
const gp = (await post("/rest/v1/rpc/my_plan", {}, g.access_token)).j;
ok(gp.guest === true && gp.tier !== "owner" && gp.tier !== "premium", `guest: not Premium (${gp.tier})`);
const gr = await post("/rest/v1/rpc/record_session", { s: { did_well: ["x"] } }, g.access_token);
const gctx = (await post("/rest/v1/rpc/get_learner_context", {}, g.access_token)).j;
console.log("  guest record_session:", gr.s, "context:", JSON.stringify(gctx).slice(0, 80));
console.log(`\nminutes: ${pass} passed, ${fail} failed`); if (fail) { console.log("Failed:\n- " + failed.join("\n- ")); process.exit(1); }
