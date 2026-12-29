// Emails the site owner when a new contact-page message arrives (contact.html → support_messages).
// Called by a database trigger right after each new message, with only {"id": <message id>}.
// No shared secret is needed: the function reads the message itself with the service key, and
// claims it (notified_at) so each message is emailed at most once, and only within 15 minutes.
// Secrets: RESEND_API_KEY (resend.com), NOTIFY_EMAIL (where to send).
// Optional: NOTIFY_FROM (a sender on a domain verified in Resend; default Resend's test sender,
// which can only deliver to the email of the Resend account itself).
const SB = Deno.env.get("SUPABASE_URL")!, SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const RESEND = Deno.env.get("RESEND_API_KEY"), TO = Deno.env.get("NOTIFY_EMAIL");
const FROM = Deno.env.get("NOTIFY_FROM") || "Nella <onboarding@resend.dev>";
const SITE = "https://speak.mrmvocab.com";
const CAT: Record<string, string> = { bug: "Technical problem 🐞", suggestion: "Suggestion 💡", payment: "Payment 💳", account: "Account 👤", other: "Other ✉️" };
const db = (path: string, init: RequestInit = {}) =>
  fetch(SB + "/rest/v1/" + path, { ...init, headers: { apikey: SERVICE, Authorization: "Bearer " + SERVICE, "Content-Type": "application/json", ...(init.headers || {}) } });
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async req => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let id: number;
  try { id = Number((await req.json()).id); } catch { return json({ error: "bad_request" }, 400); }
  if (!Number.isInteger(id) || id <= 0) return json({ error: "bad_request" }, 400);
  if (!RESEND || !TO) { console.warn("support-notify: RESEND_API_KEY or NOTIFY_EMAIL not set; message", id, "not emailed"); return json({ skipped: "not_configured" }); }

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
    method: "POST", headers: { Authorization: "Bearer " + RESEND, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [TO], subject: `[Nella] ${title} (#${m.id})`.slice(0, 180), html, text, ...(m.email ? { reply_to: m.email } : {}) }),
  });
  if (!send.ok) {
    const err = (await send.text()).slice(0, 300);
    console.error("support-notify: email failed for", id, send.status, err);
    await db(`support_messages?id=eq.${id}`, { method: "PATCH", body: JSON.stringify({ notified_at: null }) });   // let a retry send it
    return json({ error: "email_failed", status: send.status }, 502);
  }
  return json({ sent: true });
});
