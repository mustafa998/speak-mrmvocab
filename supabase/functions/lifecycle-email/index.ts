// Lifecycle emails through Resend, from Nella <nella@mail.mrmvocab.com>.
//   POST {"kind":"welcome","id"}  database trigger when an account's email is confirmed -> welcome email, once,
//                                 only within a day of confirming.
//   POST {"kind":"nudge"}         hourly (pg_cron) -> reminder to learners who confirmed 2-7 days ago and never
//                                 talked to Nella; once each; not to people who unsubscribed.
//   POST {"kind":"premium","id"}  trigger on voice_plans when a Paddle subscription becomes active -> thank-you
//                                 email, once per subscription.
//   (the hourly run also sends)   renewal reminder 7 days before a yearly subscription renews, once per period.
//   GET  ?action=unsub&u=&t=      unsubscribe link in the reminder (t = HMAC of the user id).
// No shared secret is needed: every send is decided from the database and recorded in email_log (once per kind).
// Secrets: RESEND_API_KEY. Deploy with "Verify JWT" OFF.
const SB = Deno.env.get("SUPABASE_URL")!, SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const RESEND = Deno.env.get("RESEND_API_KEY"), FROM = "Nella <nella@mail.mrmvocab.com>", SITE = "https://speak.mrmvocab.com";
const FN = SB + "/functions/v1/lifecycle-email";
const H = { apikey: SERVICE, Authorization: "Bearer " + SERVICE, "Content-Type": "application/json" };
const db = (path: string, init: RequestInit = {}) => fetch(SB + "/rest/v1/" + path, { ...init, headers: { ...H, ...(init.headers || {}) } });
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });

async function sign(uid: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(SERVICE), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const s = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode("unsub:" + uid)));
  return Array.from(s.slice(0, 16)).map(b => b.toString(16).padStart(2, "0")).join("");
}
// once per user and kind: true if this call claimed it
async function claim(uid: string, kind: string) {
  const r = await db("email_log?on_conflict=user_id,kind", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=representation" }, body: JSON.stringify({ user_id: uid, kind }) });
  return r.ok && (await r.json()).length > 0;
}
const unclaim = (uid: string, kind: string) => db(`email_log?user_id=eq.${uid}&kind=eq.${kind}`, { method: "DELETE" });

function page(o: { title: string; text: string; btn: string; url?: string; arTitle: string; arText: string; arBtn: string; tips?: [string, string][]; foot: string }) {
  const tips = (o.tips || []).map(([en, ar]) => `<tr><td style="padding:6px 0;font:14.5px/1.55 Arial,Helvetica,sans-serif;color:#243047;">${en}<div dir="rtl" style="text-align:right;font-family:Tahoma,Arial,sans-serif;color:#5a6479;font-size:14px;">${ar}</div></td></tr>`).join("");
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>Nella</title></head>
<body style="margin:0;padding:0;background:#f6f7fb;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f7fb;padding:28px 12px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border:1px solid #e5e8f0;border-radius:18px;overflow:hidden;">
<tr><td style="height:6px;background:#21b8a3;background-image:linear-gradient(90deg,#c7dc3c,#21b8a3);font-size:0;line-height:0;">&nbsp;</td></tr>
<tr><td align="center" style="padding:28px 28px 4px;"><img src="${SITE}/icon-192.png" width="88" height="88" alt="Nella" style="display:block;border:0;width:88px;height:88px;">
<div style="margin-top:8px;font:800 20px Arial,Helvetica,sans-serif;color:#0d1526;">Nella</div><div style="font:13px Arial,Helvetica,sans-serif;color:#5a6479;">Your English speaking teacher</div></td></tr>
<tr><td style="padding:22px 28px 6px;font-family:Arial,Helvetica,sans-serif;"><h1 style="margin:0 0 8px;font-size:21px;line-height:1.3;color:#0d1526;">${o.title}</h1>
<p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#243047;">${o.text}</p></td></tr>
<tr><td align="center" style="padding:0 28px;"><a href="${o.url || SITE + "/"}" style="display:inline-block;background:#0b7c6d;color:#ffffff;text-decoration:none;font:700 16px Arial,Helvetica,sans-serif;padding:14px 30px;border-radius:999px;">${o.btn} · ${o.arBtn}</a></td></tr>
<tr><td dir="rtl" align="right" style="padding:24px 28px 6px;font-family:Tahoma,Arial,sans-serif;text-align:right;"><h2 style="margin:0 0 8px;font-size:19px;line-height:1.4;color:#0d1526;">${o.arTitle}</h2>
<p style="margin:0;font-size:15px;line-height:1.8;color:#243047;">${o.arText}</p></td></tr>
${tips ? `<tr><td style="padding:18px 28px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e5e8f0;padding-top:10px;">${tips}</table></td></tr>` : ""}
<tr><td align="center" style="padding:18px 28px 24px;font:12px/1.6 Arial,Helvetica,sans-serif;color:#8a93a6;">${o.foot}</td></tr>
</table></td></tr></table></body></html>`;
}

async function send(to: string, subject: string, html: string, key: string, extraHeaders?: Record<string, string>) {
  const r = await fetch("https://api.resend.com/emails", { method: "POST",
    headers: { Authorization: "Bearer " + RESEND, "Content-Type": "application/json", "Idempotency-Key": key },
    body: JSON.stringify({ from: FROM, to: [to], subject, html, ...(extraHeaders ? { headers: extraHeaders } : {}) }) });
  if (!r.ok) console.error("lifecycle-email: send failed", key, r.status, (await r.text()).slice(0, 200));
  return r.ok;
}

async function welcome(id: string) {
  const r = await fetch(SB + "/auth/v1/admin/users/" + id, { headers: H });
  if (!r.ok) return json({ skipped: "no_user" });
  const u = await r.json();
  const fresh = u.email_confirmed_at && Date.now() - Date.parse(u.email_confirmed_at) < 864e5;
  if (!u.email || u.is_anonymous || !fresh) return json({ skipped: "not_new" });
  if (!(await claim(id, "welcome"))) return json({ skipped: "already_sent" });
  const html = page({
    title: "Welcome to Nella! 🎉",
    text: "Your account is ready. You have <b>10 free minutes</b> to talk with Nella, then <b>3 free minutes every day</b>. Just tap the button and start speaking. No typing needed.",
    btn: "Talk with Nella", arBtn: "تحدّث مع نيلا",
    arTitle: "أهلاً بك في نيلا!", arText: "حسابك جاهز. لديك <b>10 دقائق مجانية</b> للتحدث مع نيلا، ثم <b>3 دقائق مجانية كل يوم</b>. اضغط الزر وابدأ الكلام مباشرة.",
    tips: [
      ["💬 <b>Don't worry about mistakes.</b> Nella corrects one thing at a time, kindly.", "لا تقلق من الأخطاء، نيلا تصحّح خطأً واحداً كل مرة وبلطف."],
      ["🌍 <b>Stuck? Ask in Arabic.</b> She explains in a few Arabic words, then back to English.", "علقت؟ اسأل بالعربي، تشرح لك بكلمات قليلة ثم تكمل بالإنجليزية."],
      ["🎯 <b>Not sure of your level?</b> Choose “Level check” for a 5-minute test.", "لا تعرف مستواك؟ اختر «تحديد المستوى» لاختبار في 5 دقائق."],
    ],
    foot: `You got this email because you created a Nella account. · <a href="${SITE}" style="color:#0b7c6d;text-decoration:none;">speak.mrmvocab.com</a>`,
  });
  const ok = await send(u.email, "Welcome to Nella · أهلاً بك في نيلا 🎉", html, "welcome-" + id);
  if (!ok) await unclaim(id, "welcome");
  return json({ sent: ok });
}

const PLANS = SITE + "/plans.html";
const fmt = (d: string | number, lang: string) => new Intl.DateTimeFormat(lang, { calendar: "gregory", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Riyadh" }).format(new Date(d));
async function emailOf(id: string) {
  const r = await fetch(SB + "/auth/v1/admin/users/" + id, { headers: H });
  if (!r.ok) return null;
  const u = await r.json();
  return u.email && !u.is_anonymous ? String(u.email) : null;
}

async function premium(id: string) {
  const r = await db(`voice_plans?user_id=eq.${id}&select=status,provider,provider_subscription_id,billing_interval,updated_at`);
  const vp = r.ok ? (await r.json())[0] : null;
  const fresh = vp && Date.now() - Date.parse(vp.updated_at) < 864e5;
  if (!vp || vp.provider !== "paddle" || !["active", "trialing"].includes(vp.status) || !vp.provider_subscription_id || !fresh) return json({ skipped: "not_active" });
  const to = await emailOf(id);
  if (!to) return json({ skipped: "no_email" });
  const kind = "premium:" + vp.provider_subscription_id;
  if (!(await claim(id, kind))) return json({ skipped: "already_sent" });
  const yearly = vp.billing_interval === "year";
  const html = page({
    title: "Thank you for joining Nella Premium! 💚",
    text: `Your ${yearly ? "yearly" : "monthly"} Premium plan is active. Here is what you get now:`,
    btn: "Talk with Nella", arBtn: "تحدّث مع نيلا",
    arTitle: "شكراً لاشتراكك في نيلا بريميوم!", arText: `اشتراكك ${yearly ? "السنوي" : "الشهري"} مفعّل الآن. هذه مزاياك:`,
    tips: [
      ["⏱️ <b>20 minutes every day</b> for talk, programs and challenges. Up to 5 unused minutes move to the next day.", "٢٠ دقيقة يومياً لكل الخدمات، وتُرحَّل حتى ٥ دقائق غير مستخدمة لليوم التالي."],
      ["🧠 <b>Personal memory:</b> Nella remembers your mistakes, words and goals from one call to the next.", "ذاكرة شخصية: نيلا تتذكّر أخطاءك وكلماتك وأهدافك من مكالمة لأخرى."],
      ["📚 <b>Learning programs</b> with saved lesson results, and your <b>full history and reports</b>.", "برامج تعلّم مع حفظ نتائج الدروس، وسجلّك وتقاريرك كاملة."],
      [`🧾 Manage or cancel any time on the <a href="${PLANS}" style="color:#0b7c6d;">Plans page</a>. Not happy? Ask for a full refund there within 10 days.`, `إدارة الاشتراك أو إلغاؤه في أي وقت من <a href="${PLANS}" style="color:#0b7c6d;">صفحة الخطط</a>. لم تعجبك الخدمة؟ اطلب استرجاع المبلغ كاملاً من هناك خلال ١٠ أيام.`],
    ],
    foot: `Paddle, our payment partner, sends your receipt separately. · <a href="${SITE}/contact.html" style="color:#0b7c6d;text-decoration:none;">Contact us</a>`,
  });
  const ok = await send(to, "Welcome to Nella Premium · شكراً لاشتراكك 💚", html, "premium-" + id + "-" + vp.provider_subscription_id);
  if (!ok) await unclaim(id, kind);
  return json({ sent: ok });
}

async function renewals() {
  const r = await db("rpc/_renewal_candidates", { method: "POST", body: "{}" });
  const list: { user_id: string; email: string; sub_id: string; renews_at: string; period_key: string }[] = r.ok ? await r.json() : [];
  let sent = 0;
  for (const u of list) {
    const kind = `renewal:${u.sub_id}:${u.period_key}`;
    if (!(await claim(u.user_id, kind))) continue;
    const en = fmt(u.renews_at, "en-GB"), ar = fmt(u.renews_at, "ar");
    const html = page({
      title: "Your yearly Premium renews in 7 days",
      text: `Your Nella Premium plan renews automatically on <b>${en}</b> for <b>$155</b> for another year. You don't need to do anything to keep it. If you'd like to stop, cancel before that date on the Plans page.`,
      btn: "Manage my subscription", arBtn: "إدارة اشتراكي", url: PLANS,
      arTitle: "اشتراكك السنوي يتجدّد بعد ٧ أيام", arText: `يتجدّد اشتراك نيلا بريميوم تلقائياً يوم <b>${ar}</b> بمبلغ <b>155 دولاراً</b> لسنة أخرى. لا تحتاج لفعل شيء للاستمرار. إذا أردت الإيقاف، ألغِ الاشتراك قبل هذا التاريخ من صفحة الخطط.`,
      foot: `You get this email once a year, before your renewal. · <a href="${SITE}/contact.html" style="color:#0b7c6d;text-decoration:none;">Contact us</a>`,
    });
    const ok = await send(u.email, "Your Nella Premium renews soon · اشتراكك يتجدّد قريباً", html, "renewal-" + u.user_id + "-" + u.sub_id + "-" + u.period_key);
    if (ok) sent++; else await unclaim(u.user_id, kind);
  }
  return sent;
}

async function nudge() {
  const r = await db("rpc/_nudge_candidates", { method: "POST", body: "{}" });
  const list: { user_id: string; email: string }[] = r.ok ? await r.json() : [];
  let sent = 0;
  for (const u of list) {
    if (!(await claim(u.user_id, "nudge"))) continue;
    const unsub = `${FN}?action=unsub&u=${u.user_id}&t=${await sign(u.user_id)}`;
    const html = page({
      title: "Your 10 free minutes are waiting ⏱️",
      text: "You haven't talked with Nella yet. Your first conversation takes just a few minutes: say hello, talk about your day, and Nella helps you along the way.",
      btn: "Start my first conversation", arBtn: "ابدأ أول محادثة",
      arTitle: "دقائقك العشر المجانية في انتظارك", arText: "لم تتحدث مع نيلا بعد. أول محادثة تأخذ دقائق قليلة: قل مرحباً، احكِ عن يومك، ونيلا تساعدك خطوة بخطوة.",
      foot: `Don't want reminders? <a href="${unsub}" style="color:#8a93a6;">Unsubscribe</a> · <a href="${unsub}" style="color:#8a93a6;">إلغاء التذكيرات</a>`,
    });
    const ok = await send(u.email, "Your free minutes are waiting · دقائقك المجانية في انتظارك", html, "nudge-" + u.user_id,
      { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
    if (ok) sent++; else await unclaim(u.user_id, "nudge");
  }
  return json({ candidates: list.length, sent, renewals: await renewals() });
}

async function unsubscribe(url: URL) {
  const u = url.searchParams.get("u") || "", t = url.searchParams.get("t") || "";
  const valid = /^[0-9a-f-]{36}$/.test(u) && t === (await sign(u));
  if (valid) await db("email_optout?on_conflict=user_id", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates" }, body: JSON.stringify({ user_id: u }) });
  return Response.redirect(SITE + "/unsubscribed.html?ok=" + (valid ? "1" : "0"), 303);   // Supabase serves HTML as plain text
}

Deno.serve(async req => {
  const url = new URL(req.url);
  if (url.searchParams.get("action") === "unsub") return unsubscribe(url);   // GET link, or one-click POST
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (!RESEND) return json({ skipped: "not_configured" });
  let b: { kind?: string; id?: string } = {};
  try { b = await req.json(); } catch { return json({ error: "bad_request" }, 400); }
  if (b.kind === "welcome" && /^[0-9a-f-]{36}$/.test(b.id || "")) return welcome(b.id!);
  if (b.kind === "premium" && /^[0-9a-f-]{36}$/.test(b.id || "")) return premium(b.id!);
  if (b.kind === "nudge") return nudge();
  return json({ error: "bad_request" }, 400);
});
