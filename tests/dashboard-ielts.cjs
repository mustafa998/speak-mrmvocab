// Run: node tests/dashboard-ielts.cjs  (needs: python3 -m http.server 8765 in the repo). Renders the IELTS section of the progress page with fake data.
const { chromium } = require('playwright');
// Fake Supabase library: a signed-in learner with saved sessions, three of them IELTS tests
const now = Date.now(), D = 864e5;
const sess = (daysAgo, extra) => Object.assign({ id: daysAgo, created_at: new Date(now - daysAgo * D).toISOString(), kind: "practice", mode: "free", did_well: ["Good answers"], corrections: [], new_vocabulary: [], topics: ["travel"], duration_sec: 600, learner_talk_sec: 240, learner_words: 300, learner_turns: 20, ielts: null }, extra);
const mkI = (o, f, l, g, p, tip) => ({ overall: o, fluency: f, lexical: l, grammar: g, pronunciation: p, tip, reasons: { fluency: "Long answers with few pauses.", grammar: "Some past tense errors." } });
const CASES = {
  three: [sess(1, { mode: "ielts", topics: ["a skill you learned"], ielts: mkI(6.5, 6.5, 6.5, 6, 7, "Use more linking words like 'however'.") }), sess(3), sess(5, { mode: "ielts", ielts: mkI(6, 6, 6, 5.5, 6.5) }), sess(9, { mode: "ielts", ielts: mkI(5.5, 5.5, 6, 5, 6) })],
  one: [sess(1, { mode: "ielts", ielts: mkI(6, 6, 6, 5.5, 6.5, "Give longer answers.") }), sess(2)],
  none: [sess(1), sess(2)]
};
const fakeLib = rows => `window.supabase={createClient(){const ok=d=>({data:d,error:null});
 const chain=t=>{const p=Promise.resolve(ok(t==="learner_sessions"?${JSON.stringify(rows)}:[]));p.select=()=>p;p.order=()=>p;p.limit=()=>p;p.maybeSingle=()=>Promise.resolve(ok(null));p.eq=()=>p;return p;};
 return {auth:{getSession:async()=>({data:{session:{user:{id:"u1",is_anonymous:false,email:"learner@example.com"},access_token:"x"}}}),onAuthStateChange(){return{data:{subscription:{unsubscribe(){}}}}},getUser:async()=>({data:{user:{id:"u1",email:"learner@example.com"}}})},
  from:chain,rpc:async()=>ok(null),functions:{invoke:async()=>ok(null)}};}};`;
(async () => {
  const b = await chromium.launch(); const errs = [];
  for (const [name, rows] of Object.entries(CASES)) for (const [vp, w] of [["desk", 1280], ["phone", 390]]) {
    if (name !== "three" && vp === "phone") continue;
    const ctx = await b.newContext({ viewport: { width: w, height: 900 } });
    await ctx.route(/supabase-2\.120\.0\.js/, r => r.fulfill({ status: 200, contentType: "text/javascript", body: fakeLib(rows) }));
    const p = await ctx.newPage(); p.on("pageerror", e => errs.push(name + ": " + e));
    await p.goto("http://localhost:8765/dashboard.html"); await p.waitForTimeout(1500); console.log("  gate:", (await p.locator("#gate").innerText()).slice(0,120).replace(/\s+/g," "), "| dash hidden:", await p.locator("#dash").isHidden());
    const txt = await p.locator("#ielts").innerText();
    console.log(`${name}/${vp}:`, txt.replace(/\s+/g, " ").slice(0, 260));
    const hist = await p.locator("#history .sess .ti small").allTextContents();
    if (name === "three") console.log("  history:", hist.filter(t => /band/.test(t)));
    await p.locator("#ielts").screenshot({ path: `/tmp/dash_${name}_${vp}.png` });
    await ctx.close();
  }
  console.log("errors:", errs); await b.close();
})();
