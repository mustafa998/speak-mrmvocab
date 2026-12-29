// Contact-page emails, sent through Resend from the verified domain mail.mrmvocab.com.
// 1. {"id"}: a new message (database trigger on insert) -> email to the site owners.
// 2. {"id","kind":"reply"}: the owner saved a reply in the inbox (trigger on update) -> email to the learner.
// No shared secret is needed: the function reads the message itself with the service key, and claims it
// (notified_at / reply_emailed_at) so each email goes at most once, and only within 15 minutes.
// Secrets: RESEND_API_KEY. Optional: NOTIFY_EMAIL (owner address; default: the unlimited accounts in
// voice_plan_emails), NOTIFY_FROM (default "Nella <nella@mail.mrmvocab.com>").
const SB = Deno.env.get("SUPABASE_URL")!, SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const RESEND = Deno.env.get("RESEND_API_KEY"), NOTIFY = Deno.env.get("NOTIFY_EMAIL");
const FROM = Deno.env.get("NOTIFY_FROM") || "Nella <nella@mail.mrmvocab.com>";
const SITE = "https://speak.mrmvocab.com";
const CAT: Record<string, string> = { bug: "Technical problem 🐞", suggestion: "Suggestion 💡", payment: "Payment 💳", account: "Account 👤", other: "Other ✉️" };
const db = (path: string, init: RequestInit = {}) =>
  fetch(SB + "/rest/v1/" + path, { ...init, headers: { apikey: SERVICE, Authorization: "Bearer " + SERVICE, "Content-Type": "application/json", ...(init.headers || {}) } });
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async req => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let id: number, kind = "new";
  try { const b = await req.json(); id = Number(b.id); if (b.kind === "reply") kind = "reply"; } catch { return json({ error: "bad_request" }, 400); }
  if (!Number.isInteger(id) || id <= 0) return json({ error: "bad_request" }, 400);
  if (!RESEND) { console.warn("support-notify: RESEND_API_KEY not set; message", id, "not emailed"); return json({ skipped: "not_configured" }); }
  if (kind === "reply") return sendReply(id);

  const owners: string[] = NOTIFY ? [NOTIFY] : await (await db("rpc/_support_owner_emails", { method: "POST", body: "{}" })).json().catch(() => []);
  if (!Array.isArray(owners) || !owners.length) { console.warn("support-notify: no owner email"); return json({ skipped: "no_owner" }); }

  // claim the message: only a new, not-yet-emailed message from the last 15 minutes
  const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const r = await db(`support_messages?id=eq.${id}&notified_at=is.null&created_at=gte.${encodeURIComponent(since)}`,
    { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ notified_at: new Date().toISOString() }) });
  const rows = r.ok ? await r.json() : [];
  if (!rows.length) return json({ skipped: "not_new" });
  const m = rows[0], c = m.context || {};

  const title = (CAT[m.category] || m.category) + (m.subject ? ": " + m.subject : "");
  const rowsHtml = [
    ["From", m.email ? `<a href="mailto:${esc(m.email)}">${esc(m.email)}</a>${m.is_guest ? " (guest)" : ""}` : (m.is_guest ? "guest, no email" : "account, no email")],
    m.order_ref && ["Order", esc(m.order_ref)], ["Plan", esc(c.plan || "?")], m.page && ["Page", esc(m.page)],
    c.screen && ["Screen", esc(c.screen)], c.browser && ["Browser", esc(c.browser)],
  ].filter(Boolean).map(x => `<tr><td style="padding:3px 12px 3px 0;color:#57523f">${(x as string[])[0]}</td><td style="padding:3px 0">${(x as string[])[1]}</td></tr>`).join("");
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#161512;max-width:620px">
  <p style="margin:0 0 6px;color:#57523f">New message #${m.id} on Nella · رسالة جديدة</p>
  <h2 style="margin:0 0 12px;font-size:19px">${esc(title)}</h2>
  <div style="white-space:pre-wrap;padding:12px 14px;background:#f6f2e7;border-radius:10px">${esc(m.message)}</div>
  <table style="margin-top:12px;font-size:13.5px">${rowsHtml}</table>
  <p style="margin-top:16px"><a href="${SITE}/contact.html" style="color:#2f7d71;font-weight:bold">Open the inbox to reply · افتح صندوق الرسائل</a></p>
  <p style="color:#57523f;font-size:12.5px">${m.email ? "Reply to this email to answer the learner directly. A reply saved in the inbox also shows on their page." : "This learner left no email: reply in the inbox, they see it on the contact page."}</p></div>`;
  const text = `New message #${m.id}: ${title}\nFrom: ${m.email || "no email"}${m.order_ref ? "\nOrder: " + m.order_ref : ""}\n\n${m.message}\n\nInbox: ${SITE}/contact.html`;

  const send = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: "Bearer " + RESEND, "Content-Type": "application/json", "Idempotency-Key": `new-${m.id}` },
    body: JSON.stringify({ from: FROM, to: owners, subject: `[Nella] ${title} (#${m.id})`.slice(0, 180), html, text, ...(m.email ? { reply_to: m.email } : {}) }),
  });
  if (!send.ok) {
    const err = (await send.text()).slice(0, 300);
    console.error("support-notify: email failed for", id, send.status, err);
    await db(`support_messages?id=eq.${id}`, { method: "PATCH", body: JSON.stringify({ notified_at: null }) });   // let a retry send it
    return json({ error: "email_failed", status: send.status }, 502);
  }
  return json({ sent: true });
});

// The owner's reply, emailed to the learner who wrote (only when they gave an email).
async function sendReply(id: number): Promise<Response> {
  const r = await db("rpc/_claim_support_reply", { method: "POST", body: JSON.stringify({ p_id: id }) });
  const rows = r.ok ? await r.json() : [];
  if (!rows.length) return json({ skipped: "not_new" });
  const m = rows[0];
  const subj = m.subject ? `Re: ${m.subject}` : "Reply to your message · رد على رسالتك";
  const quote = String(m.message).slice(0, 1500);
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#161512;max-width:620px">
  <p style="margin:0 0 10px">Hello! Here is our reply to your message on Nella. · مرحباً! هذا ردّنا على رسالتك.</p>
  <div dir="auto" style="white-space:pre-wrap;padding:12px 14px;background:#e6f2ef;border-radius:10px">${esc(m.reply)}</div>
  <p style="margin:16px 0 4px;color:#57523f;font-size:13px">Your message · رسالتك:</p>
  <div dir="auto" style="white-space:pre-wrap;padding:10px 12px;border-left:3px solid #d8d0bb;color:#57523f;font-size:13.5px">${esc(quote)}</div>
  <p style="margin-top:16px"><a href="${SITE}/contact.html" style="color:#2f7d71;font-weight:bold">Need more help? Write to us · تحتاج مساعدة أخرى؟</a></p>
  <p style="color:#57523f;font-size:12.5px">Nella · speak.mrmvocab.com</p></div>`;
  const text = `${m.reply}\n\n--- Your message ---\n${quote}\n\nMore help: ${SITE}/contact.html`;
  const send = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: "Bearer " + RESEND, "Content-Type": "application/json", "Idempotency-Key": `reply-${m.id}-${m.replied_at}` },
    body: JSON.stringify({ from: FROM, to: [m.email], subject: `[Nella] ${subj}`.slice(0, 180), html, text }),
  });
  if (!send.ok) {
    console.error("support-notify: reply email failed for", id, send.status, (await send.text()).slice(0, 300));
    await db(`support_messages?id=eq.${id}`, { method: "PATCH", body: JSON.stringify({ reply_emailed_at: null }) });
    return json({ error: "email_failed", status: send.status }, 502);
  }
  return json({ sent: true });
}
