// Shared sign-in box for Nella pages (pronunciation, programs, dashboard).
// One Supabase session is stored in this browser for the whole site, so signing in on any page
// signs you in on every page, and signing out anywhere signs you out everywhere.
//   NellaAuth.mount(element, supabaseClient, { onUser(user) })
window.NellaAuth = (() => {
  const URL = "https://yqzcvngbpsqzplowzvvk.supabase.co", KEY = "sb_publishable_Ri0LwPGxN_uP8N3WB4W8FQ_IYOCxUbY";
  const G = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  let googleOn = null;
  const google = () => googleOn !== null ? Promise.resolve(googleOn) :
    fetch(URL + "/auth/v1/settings", { headers: { apikey: KEY } }).then(r => r.json()).then(d => (googleOn = !!(d && d.external && d.external.google))).catch(() => (googleOn = false));
  const back = () => location.origin + location.pathname;   // come back to this same page after signing in

  function mount(box, sb, opt = {}) {
    box.classList.add("nauth");
    let user;
    const render = async u => {
      box.innerHTML = "";
      if (u) {
        const row = el("div", "nauth-row");
        row.append(el("span", "nauth-who", "✓ Signed in as " + (u.email || "learner")));
        const out = el("button", "nauth-link", "Sign out"); out.type = "button"; out.onclick = () => sb.auth.signOut();
        row.append(el("small", "nauth-ar", "مسجّل الدخول، وتقدّمك يُحفظ في كل الصفحات"), out);
        box.append(row); return;
      }
      const open = el("button", "nauth-open"); open.type = "button";
      open.append(el("b", null, "Sign in to save your progress"), el("small", null, "سجّل الدخول لحفظ تقدّمك"));
      open.onclick = () => form();
      box.append(open);
    };
    const form = async () => {
      box.innerHTML = "";
      const f = el("form"); f.id = "signin";
      const m = el("p", null, "We will email you a link. No password needed. / سنرسل لك رابط الدخول."); m.id = "signinMsg";
      if (await google()) {
        const g = el("button"); g.type = "button"; g.id = "gbtn"; g.innerHTML = G; g.append("Continue with Google");
        g.onclick = async () => { g.disabled = true; const { error } = await sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: back() } }); if (error) { m.textContent = "Google sign-in failed: " + error.message; g.disabled = false; } };
        f.append(g, el("p", "or", "or with email / أو بالبريد"));
      }
      const i = el("input"); i.type = "email"; i.required = true; i.autocomplete = "email"; i.placeholder = "Your email"; i.setAttribute("aria-label", "Your email");
      const b = el("button", null, "Send me a sign-in link"); b.type = "submit";
      const c = el("button", "linkbtn", "Cancel"); c.type = "button"; c.onclick = () => render(user);
      f.append(i, b, m, c); box.append(f); (f.querySelector("#gbtn") || i).focus();
      f.onsubmit = async e => {
        e.preventDefault(); b.disabled = true;
        const { error } = await sb.auth.signInWithOtp({ email: i.value.trim(), options: { emailRedirectTo: back() } });
        m.textContent = error ? "Could not send the link: " + error.message : "Check your email and open the link on this device. / افتح الرابط من بريدك على نفس الجهاز.";
        b.disabled = false;
      };
    };
    const set = session => {
      const u = session && !session.user.is_anonymous ? session.user : null;
      const changed = (u && u.id) !== (user && user.id);
      user = u; render(u);
      if (changed && opt.onUser) opt.onUser(u);
    };
    sb.auth.getSession().then(r => set(r.data.session));
    sb.auth.onAuthStateChange((_e, session) => set(session));
  }
  return { mount };
})();
