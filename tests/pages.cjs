// Nella page tests (Playwright). Serves this folder's parent locally and checks every page:
// loads with no JavaScript errors, no sideways scrolling at 360/390/768/1280 px, links work,
// and the voice engine builds the right instructions and tools for every mode.
// Run:  node tests/pages.cjs            (guest)
//       QA_EMAIL=... QA_PASSWORD=... node tests/pages.cjs   (also signed in)
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const U = "https://yqzcvngbpsqzplowzvvk.supabase.co", K = "sb_publishable_Ri0LwPGxN_uP8N3WB4W8FQ_IYOCxUbY";
const PAGES = ["index.html", "programs.html", "dashboard.html", "challenges.html", "plans.html", "pronunciation.html", "privacy.html", "terms.html", "refund.html", "contact.html"];
const WIDTHS = [360, 390, 768, 1280];
let pass = 0, fail = 0; const failed = [];
const ok = (c, m) => { if (c) { pass++; console.log("PASS " + m); } else { fail++; failed.push(m); console.log("FAIL " + m); } };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".ico": "image/x-icon", ".mp3": "audio/mpeg", ".webp": "image/webp", ".jpg": "image/jpeg" };
const server = http.createServer((q, r) => {
  let f = decodeURIComponent(new URL(q.url, "http://x").pathname); if (f === "/") f = "/index.html";
  const p = path.join(ROOT, f); if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": TYPES[path.extname(p)] || "application/octet-stream" }); fs.createReadStream(p).pipe(r);
}).listen(0);
const PORT = server.address().port;
// the pages are opened at their real address; their files come from this checkout
async function local(r) {
  const u = new URL(r.request().url()); const res = await fetch(`http://localhost:${PORT}${u.pathname}`);
  r.fulfill({ status: res.status, body: Buffer.from(await res.arrayBuffer()), headers: { "content-type": res.headers.get("content-type") || "text/html" } });
}

(async () => {
  let sess = null;
  if (process.env.QA_EMAIL && process.env.QA_PASSWORD) {
    const r = await fetch(U + "/auth/v1/token?grant_type=password", { method: "POST", headers: { apikey: K, "Content-Type": "application/json" }, body: JSON.stringify({ email: process.env.QA_EMAIL, password: process.env.QA_PASSWORD }) });
    sess = await r.json(); if (!sess.access_token) { console.log("sign-in failed"); sess = null; }
  }
  const b = await chromium.launch();
  const linkSet = new Set();
  for (const who of sess ? ["guest", "signed-in"] : ["guest"]) {
    for (const w of WIDTHS) {
      const ctx = await b.newContext({ viewport: { width: w, height: 860 } });
      await ctx.route(/^https:\/\/speak\.mrmvocab\.com\//, local);
      await ctx.route("https://cdn.paddle.com/**", r => r.fulfill({ status: 200, contentType: "text/javascript", body: "window.Paddle={Environment:{set(){}},Initialize(){},Checkout:{open(){}}};" }));
      if (who === "signed-in") await ctx.addInitScript(s => localStorage.setItem("sb-yqzcvngbpsqzplowzvvk-auth-token", JSON.stringify(s)), sess);
      for (const pg of PAGES) {
        const p = await ctx.newPage(); const errs = [];
        p.on("pageerror", e => errs.push(e.message));
        p.on("console", m => { if (m.type() === "error" && !/favicon|Failed to load resource/.test(m.text())) errs.push(m.text()); });
        const resp = await p.goto(`https://speak.mrmvocab.com/${pg}`, { waitUntil: "networkidle" }).catch(e => null);
        await p.waitForTimeout(600);
        const o = await p.evaluate(() => {
          const W = document.documentElement.clientWidth, wide = [];
          for (const el of document.querySelectorAll("body *")) {
            const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
            if (r.width && r.right > W + 1 && cs.position !== "fixed" && !el.closest("[hidden]") && !el.closest("#sub, .chips, .scroller, [class*=scroll], nav")) {
              let a = el.parentElement, clipped = false; while (a) { const s = getComputedStyle(a); if (/(auto|scroll|hidden|clip)/.test(s.overflowX)) { clipped = true; break; } a = a.parentElement; }
              if (!clipped) wide.push((el.id ? "#" + el.id : el.tagName.toLowerCase() + "." + [...el.classList].join(".")) + " " + Math.round(r.right));
            }
          }
          return { sideways: document.documentElement.scrollWidth > W + 1, sw: document.documentElement.scrollWidth, W, wide: wide.slice(0, 4),
            links: [...document.querySelectorAll("a[href]")].map(a => a.getAttribute("href")) };
        });
        o.links.forEach(l => linkSet.add(l));
        ok(resp && resp.status() === 200 && !errs.length, `${who} ${w}px ${pg}: loads with no JavaScript errors${errs.length ? " — " + errs.slice(0, 2).join(" | ") : ""}`);
        ok(!o.sideways && !o.wide.length, `${who} ${w}px ${pg}: no sideways scrolling${o.sideways || o.wide.length ? ` (page ${o.sw}px > ${o.W}px; ${o.wide.join(", ")})` : ""}`);
        await p.close();
      }
      await ctx.close();
    }
  }
  // links between pages
  for (const l of linkSet) {
    if (/^(https?:|mailto:|#|tel:)/.test(l)) continue;
    const f = l.split(/[?#]/)[0]; if (!f) continue;
    ok(fs.existsSync(path.join(ROOT, f)), `link works: ${l}`);
  }
  // voice engine: instructions and tools for every mode
  const ctx = await b.newContext(); await ctx.route(/^https:\/\/speak\.mrmvocab\.com\//, local);
  const p = await ctx.newPage(); await p.goto("https://speak.mrmvocab.com/index.html"); await p.waitForFunction(() => window.NellaGemini, null, { timeout: 15000 });
  const E = await p.evaluate(() => { const N = window.NellaGemini, o = {};
    for (const k of ["free", "teacher", "roleplay", "challenge", "english", "kids", "assess", "lesson", "final"])
      o[k] = { p: N.buildPrompt(k, true, "Aim: greet people. Vocabulary: hello, name."), tools: N.toolsFor(k)[0].functionDeclarations.map(t => t.name) };
    o.freeNoHistory = N.buildPrompt("free", false); o.model = N.model; return o; });
  ok(/gemini-3\.1-flash-live/.test(E.model), "voice engine model: " + E.model);
  for (const k of ["free", "teacher", "roleplay", "challenge", "english", "kids"]) {
    ok(/ONE important mistake at a time/.test(E[k].p), `${k}: one-mistake-at-a-time rule is in the instructions`);
    ok(E[k].tools.join() === "save_session_summary", `${k}: only the session-summary tool (${E[k].tools})`);
  }
  ok(/# Arabic help/.test(E.free.p) && !/English-only session/.test(E.free.p), "free: short Arabic help allowed");
  ok(/English-only session/.test(E.english.p) && !/# Arabic help/.test(E.english.p), "english-only: Arabic only when the learner asks for it");
  ok(/ROLE PLAY/.test(E.roleplay.p) && !/KIDS MODE/.test(E.roleplay.p), "role play: only the role-play mode text is sent");
  ok(/KIDS MODE/.test(E.kids.p) && !/# Learner memory/.test(E.kids.p), "kids: no learner memory is used");
  ok(/# Learner memory/.test(E.free.p) && !/# Learner memory/.test(E.freeNoHistory), "memory instructions only for returning learners");
  ok(E.assess.tools.join() === "show_level_report" && /Placement assessment/.test(E.assess.p), "level check: report tool and placement rules");
  ok(E.lesson.tools.join() === "complete_lesson" && /Structured lesson/.test(E.lesson.p) && /greet people/.test(E.lesson.p), "lesson: lesson plan and complete_lesson tool");
  ok(E.final.tools.join() === "complete_lesson" && /Final assessment/.test(E.final.p) && /No corrections during the test/.test(E.final.p), "final assessment: no teaching, scored");
  for (const k of Object.keys(E)) if (E[k].p) ok(E[k].p.length < 16000, `${k}: instruction size ${E[k].p.length} chars (cost control)`);
  await b.close(); server.close();
  console.log(`\npages: ${pass} passed, ${fail} failed`); if (fail) { console.log("Failed:\n- " + failed.join("\n- ")); process.exit(1); }
})();
