const { chromium, devices } = require("playwright");
const BASE = process.env.BASE || "http://localhost:8765"; let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + m); };
const SES = uid => JSON.stringify({ access_token: "t-" + uid, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: 4102444800, user: { id: uid, email: uid + "@example.com", is_anonymous: false } });
(async () => {
  const b = await chromium.launch();
  async function page(path, tier, opts = {}) {
    const ctx = await b.newContext(opts.phone ? { ...devices["Galaxy S9+"], deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 800 } });
    if (tier) await ctx.addInitScript(s => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("sb-yqzcvngbpsqzplowzvvk-auth-token", s); sessionStorage.setItem("seeded", "1"); } }, SES(tier + "-user"));
    const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, OPTIONS" };
    await ctx.route("**/rest/v1/rpc/my_plan", r => r.request().method() === "OPTIONS" ? r.fulfill({ status: 204, headers: CORS })
      : r.fulfill({ status: 200, headers: CORS, contentType: "application/json", body: JSON.stringify({ tier: tier === "owner" ? "owner" : "free" }) }));
    await ctx.route("**/supabase.co/**", r => r.request().url().includes("my_plan") ? r.fallback() : r.fulfill({ status: 401, body: "{}" }));
    const p = await ctx.newPage(); p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
    await p.goto(BASE + path); await p.waitForTimeout(1500); return p;
  }
  const vis = async (p, sel) => p.locator(sel).isVisible();
  for (const path of ["/programs.html", "/index.html", "/ielts.html", "/stats.html", "/ar/index.html"]) {
    const p = await page(path, "owner");
    ok(await vis(p, "#navMenuBtn"), path + " owner: menu button shows (desktop too)");
    await p.click("#navMenuBtn");
    ok(await vis(p, "#navMenu .own") && await p.locator('#navMenu .own a[href$="stats.html"]').isVisible() && await p.locator('#navMenu .own a[href$="contact.html#inboxBox"]').isVisible(), path + " owner: owner section with stats, profit and inbox");
    ok(!p.errs.length, path + " owner: no page errors " + p.errs.join("|"));
    // sign out in this tab: the owner part goes away within a few seconds
    await p.evaluate(() => localStorage.removeItem("sb-yqzcvngbpsqzplowzvvk-auth-token")); await p.waitForTimeout(3500);
    ok(!(await p.locator("#navMenu .own").isVisible()) && await p.locator("#navMenu .own").evaluate(e => e.hidden), path + " owner signed out: owner section hidden");
    await p.context().close();
  }
  for (const [tier, tag] of [["free", "ordinary account"], [null, "signed out"]]) {
    const p = await page("/programs.html", tier);
    ok(!(await vis(p, "#navMenuBtn")), "programs desktop " + tag + ": no menu button (unchanged)");
    ok(await p.locator("#navMenu .own").evaluate(e => e.hidden), "programs " + tag + ": no owner section");
    await p.context().close();
    const q = await page("/index.html", tier, { phone: true }); await q.click("#navMenuBtn");
    ok(await q.locator("#navMenu a").filter({ visible: true }).count() === 8 && !(await q.locator("#navMenu .own").isVisible()), "phone " + tag + ": 8 normal links (incl. Udemy course), no owner links");
    await q.context().close();
  }
  { const p = await page("/index.html", "owner", { phone: true }); await p.click("#navMenuBtn"); await p.waitForTimeout(300);
    await p.screenshot({ path: "/tmp/claude-0/s/056701593562/scratchpad/owner-menu.png" }); await p.context().close(); }
  await b.close(); console.log(`owner-menu: ${pass} passed, ${fail} failed`); if (fail) process.exit(1);
})();
