// The profit section of stats.html with made-up data. Run: python3 -m http.server 8765, then node tests/profit-page.cjs [screenshot folder]
const { chromium } = require("playwright"); const assert = require("node:assert/strict");
const per = { signups: 4, active_learners: 3, minutes: 590, calls: 40, guest_minutes: 4, owner_minutes: 10, new_subscriptions: 2, refunds: 1 };
const stats = { generated_at: new Date().toISOString(), counting_since: "2027-01-01T17:24:20Z", registered_total: 9, registered_talked: 6, support_open: 0, periods: { today: per, d7: per, d30: per, all: per }, subscribers: { monthly: 1, yearly: 1, cancelling: 0 }, emails: { nudge: 0, nudge_then_talked: 0, welcome: 0, unsubscribed: 0 }, daily: [{ day: "2026-12-30", minutes: 20, signups: 1 }, { day: "2026-12-31", minutes: 10, signups: 2 }] };
const sub = o => ({ email: "le***@example.com", subscription: "sub_01abc", interval: "month", status: "active", cancelling: false, refunded: false, owner: false, payments: 1, other_currency: false, minutes: 580, measured_minutes: 580, cost: 14.5, paid_total: 16.99, net_total: 13.53, earned: 13.53, left: -0.97, ...o });
const report = { subscribers: [sub(), sub({ email: "<img src=x onerror=window.bad=1>", interval: "year", minutes: 10, measured_minutes: 4, cost: 0.2, earned: 10.5, left: 10.3, paid_total: 155, net_total: 127.75 })], totals: { people: 2, losing: 1, minutes: 590, cost: 14.7, earned: 24.03, left: 9.33 }, others: { minutes: 4, cost: 0.1 }, coverage: { minutes: 594, measured: 584, measured_cost: 14.6 }, deleted_accounts_earned: 0, missing_payments: 1 };
const trial = { generated_at: new Date().toISOString(), days: 30, started: 5, talked: 4, finished: 3, paid: 1, paid_after_finish: 1, active_now: 1, refunded: 0, avg_minutes: 9.4, available_now: 12,
  compare: { accounts_trial: 5, paid_trial: 1, accounts_no_trial: 20, paid_no_trial: 0 },
  recent: [{ email: "<img src=x onerror=window.bad=2>", first_at: new Date().toISOString(), minutes: 13.2, calls: 2, finished: true, overall: "6.0", paid: true, active_now: true, refunded: false },
           { email: "sa***@example.com", first_at: new Date().toISOString(), minutes: 0.5, calls: 1, finished: false, overall: null, paid: false, active_now: false, refunded: false }] };
(async () => {
  const b = await chromium.launch();
  for (const w of [1280, 390]) {
    const p = await (await b.newContext({ viewport: { width: w, height: 900 } })).newPage(); const errs = []; p.on("pageerror", e => errs.push(String(e)));
    await p.route(/fonts\.g/, r => r.abort());
    await p.route(/supabase-2\.120\.0\.js/, r => r.fulfill({ contentType: "text/javascript", body: `window.asked=[];window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{access_token:"x",user:{is_anonymous:false}}}})},rpc:async(n,a)=>{if(n==="owner_reset_stats"){asked.push("reset");return{data:new Date().toISOString()}}if(n==="owner_profit_report")asked.push(a.days);if(n==="owner_trial_funnel")(window.askedT=window.askedT||[]).push(a.days);return{data:n==="owner_stats"?${JSON.stringify(stats)}:n==="owner_trial_funnel"?${JSON.stringify(trial)}:${JSON.stringify(report)}}}})}` }));
    let calls = 0; await p.route(/functions\/v1\/billing/, r => r.fulfill({ json: calls++ ? { saved: 2, next: null } : { saved: 150, next: "txn_x" }, headers: { "access-control-allow-origin": "*" } }));
    await p.goto("http://localhost:8765/stats.html"); await p.waitForSelector("table.pt");
    assert.equal(await p.locator("table.pt tr.lose").count(), 1); assert.equal(await p.evaluate(() => window.bad), undefined);
    assert.match(await p.locator("#k4").innerText(), /\$9\.33[\s\S]*98%[\s\S]*\$0\.0250 a minute/);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways page scroll");
    await p.waitForSelector("#ttable table");
    assert.match(await p.locator("#k5").innerText(), /Started[\s\S]*5[\s\S]*Finished[\s\S]*3[\s\S]*60% of those who started[\s\S]*Paid after it[\s\S]*1[\s\S]*20%[\s\S]*9\.4 min[\s\S]*12/i);
    assert.match(await p.locator("#tcmp").innerText(), /1 of 5 paid \(20%\)[\s\S]*0 of 20 paid \(0%\)[\s\S]*Too few people/);
    assert.equal(await p.locator("#ttable tr").count(), 3); { const tt = await p.locator("#ttable").innerText(); for (const re of [/band 6\.0 \(AI estimate\)/, /subscribed now/, /2 calls \(reconnected\)/]) assert.match(tt, re); }
    assert.equal(await p.evaluate(() => window.bad), undefined);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways page scroll (trial table)");
    assert.match(await p.locator("#since").innerText(), /Counting since 1 Jan 2027/);
    p.once("dialog", d => d.accept()); await p.click("#resetStats"); await p.waitForFunction(() => window.asked.includes("reset"));
    await p.click("#sync"); await p.waitForFunction(() => /^152 payments/.test(document.getElementById("pnote").textContent));
    await p.click('[data-p="all"]'); await p.waitForFunction(() => asked.at(-1) === null); await p.waitForFunction(() => window.askedT && window.askedT.at(-1) === null); assert.deepEqual(errs, []);
    if (process.argv[2]) await p.locator("#profit").screenshot({ path: `${process.argv[2]}/profit-${w}.png` });
    if (process.argv[2]) await p.locator("#trial").screenshot({ path: `${process.argv[2]}/trial-${w}.png` });
  }
  await b.close(); console.log("profit-page: all checks passed (profit and free mock test sections)");
})().catch(e => { console.error(e); process.exit(1); });
