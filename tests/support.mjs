// Contact / problem reports on the real server.
//   QA_OWNER=owner-test@example.com QA_PASSWORD=... node tests/support.mjs
// Uses two throwaway guests (anonymous sign-in) as learners, and an owner test account for the inbox.
const U = "https://yqzcvngbpsqzplowzvvk.supabase.co", K = "sb_publishable_Ri0LwPGxN_uP8N3WB4W8FQ_IYOCxUbY";
let pass = 0, fail = 0; const failed = [];
const ok = (c, m) => { if (c) { pass++; console.log("PASS " + m); } else { fail++; failed.push(m); console.log("FAIL " + m); } };
const call = async (path, body, token, method = "POST") => { const r = await fetch(U + path, { method, headers: { apikey: K, "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: method === "GET" ? undefined : JSON.stringify(body || {}) });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { s: r.status, j, t }; };
const rpc = (f, p, t) => call("/rest/v1/rpc/" + f, p, t);
const guest = async () => (await call("/auth/v1/signup", { data: {} })).j.access_token;
const owner = (await call("/auth/v1/token?grant_type=password", { email: process.env.QA_OWNER, password: process.env.QA_PASSWORD })).j.access_token;
const g1 = await guest(), g2 = await guest();
const msg = (extra) => ({ p: Object.assign({ category: "payment", subject: "QA test", message: "QA test: I paid but Premium is not active.", email: "learner@example.com", order_ref: "txn_qa_test", page: "/plans.html", context: { browser: "QA", screen: "390x844" } }, extra) });
ok((await rpc("send_support_message", msg())).s === 401, "not signed in at all: refused (the page signs in as a guest first)");
const sent = await rpc("send_support_message", msg(), g1);
ok(sent.s === 200 && sent.j.id > 0, `guest with email: message saved (#${sent.j && sent.j.id})`);
ok(/email_required/.test((await rpc("send_support_message", msg({ email: "" }), g2)).t), "guest without email: asked for an email");
ok(/bad_email/.test((await rpc("send_support_message", msg({ email: "not-an-email" }), g2)).t), "bad email address: refused");
ok(/too_short/.test((await rpc("send_support_message", msg({ message: "help" }), g2)).t), "too-short message: refused");
ok(/bad_category/.test((await rpc("send_support_message", msg({ category: "spam" }), g2)).t), "unknown type: refused");
for (const c of ["bug", "suggestion", "account", "other"]) ok((await rpc("send_support_message", msg({ category: c, message: "QA test message for " + c }), g2)).s === 200, `type "${c}" can be sent`);
ok(/too_many/.test((await rpc("send_support_message", msg(), g2)).t) || (await rpc("send_support_message", msg(), g2)).s >= 400, "more than 5 messages a day: refused");
const mine1 = (await rpc("my_support_messages", {}, g1)).j, mine2 = (await rpc("my_support_messages", {}, g2)).j;
ok(Array.isArray(mine1) && mine1.length === 1 && mine1[0].order_ref === "txn_qa_test", "learner sees their own message");
ok(Array.isArray(mine2) && !mine2.some(m => m.id === sent.j.id), "another learner never sees it");
const direct = await call("/rest/v1/support_messages?select=*", null, g2, "GET");
ok(direct.s >= 400 || (Array.isArray(direct.j) && direct.j.length === 0), "the messages table can't be read directly");
ok(/not_allowed/.test((await rpc("support_inbox", {}, g1)).t), "learners can't open the owner inbox");
ok(/not_allowed/.test((await rpc("support_update", { p_id: sent.j.id, p_status: "resolved", p_reply: "hacked" }, g2)).t), "learners can't reply or change status");
const inbox = (await rpc("support_inbox", { p_status: "new" }, owner)).j;
const item = Array.isArray(inbox) && inbox.find(m => m.id === sent.j.id);
ok(item && item.email === "learner@example.com" && item.context.plan && !("ip_hash" in item), "owner inbox shows the message, email and plan (not the connection hash)");
ok((await rpc("support_update", { p_id: sent.j.id, p_status: "resolved", p_reply: "QA reply: Premium is active now." }, owner)).s < 300, "owner can reply and mark it answered");
const after = (await rpc("my_support_messages", {}, g1)).j[0];
ok(after.status === "resolved" && /QA reply/.test(after.reply) && after.replied_at, "learner sees the reply and the new status");
console.log(`\nsupport: ${pass} passed, ${fail} failed`); if (fail) { console.log("Failed:\n- " + failed.join("\n- ")); process.exit(1); }
