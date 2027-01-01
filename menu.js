// Site menu: wherever the top links are hidden (phones, and the home page's top bar), a ☰ button lists every page.
// Where the top links show, the button stays hidden and nothing changes.
(function () {
  var head = document.querySelector("header.nav .w");
  if (!head || document.getElementById("navMenuBtn")) return;
  var ar = /\/ar\//.test(location.pathname), up = ar ? "../" : "";
  var items = [
    ["index.html", "🎙️", "Talk with Nella", "تحدّث مع نيلا"],
    ["programs.html", "📚", "Programs", "البرامج"],
    ["ielts.html", "🎓", "IELTS Speaking", "محادثة الآيلتس"],
    ["challenges.html", "🏆", "Challenges", "التحديات"],
    ["pronunciation.html", "🔊", "Pronunciation", "النطق"],
    ["dashboard.html", "📈", "My progress", "تقدّمي"],
    ["plans.html", "⭐", "Plans & payment", "الخطط والاشتراك"],
    ["contact.html", "💬", "Help & contact", "المساعدة والتواصل"]
  ];
  if (ar) items.push(["ar/", "🌐", "Arabic pages", "الصفحات العربية"]);
  var here = location.pathname.split("/").pop() || "index.html";

  var css = document.createElement("style");
  css.textContent =
    "#navMenuBtn{display:none;flex:none;width:42px;height:42px;border-radius:12px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);color:#fff;font-size:20px;line-height:1;cursor:pointer;align-items:center;justify-content:center}" +
    "#navMenuBtn:focus-visible{outline:2px solid #fff;outline-offset:2px}" +
    "#navMenu[hidden]{display:none!important}#navMenu{display:block;position:absolute;top:100%;right:10px;left:10px;max-width:360px;margin-left:auto;margin-top:6px;background:#0f1a30;border:1px solid rgba(255,255,255,.12);border-radius:16px;box-shadow:0 18px 40px rgba(0,0,0,.45);padding:8px;z-index:60;max-height:calc(100vh - 90px);overflow:auto}" +
    "#navMenu a{display:flex!important;align-items:center;gap:12px;padding:12px;border-radius:12px;color:#fff;text-decoration:none;font:600 15px var(--body,system-ui)}" +
    "#navMenu a small{display:block;font-weight:500;font-size:12.5px;color:rgba(255,255,255,.6)}" +
    "#navMenu a:hover,#navMenu a:focus-visible{background:rgba(255,255,255,.08);outline:none}" +
    "#navMenu a[aria-current=page]{background:rgba(33,184,163,.18)}" +
    "#navMenu .ic{font-size:20px;width:26px;text-align:center}" +
    "header.nav{position:sticky}header.nav .w{position:relative}" +
    "@media (max-width:640px){header.nav .w{gap:8px}header.nav .btn{padding:0 12px;font-size:13px}header.nav .navprog{display:none}}" +
    "@media (max-width:380px){header.nav .brand span{display:none}}";
  document.head.appendChild(css);

  var btn = document.createElement("button");
  btn.type = "button"; btn.id = "navMenuBtn"; btn.textContent = "☰";
  btn.setAttribute("aria-label", ar ? "القائمة" : "Menu · القائمة");
  btn.setAttribute("aria-expanded", "false"); btn.setAttribute("aria-controls", "navMenu");
  var menu = document.createElement("div");   // not a <nav>: the site's styles hide every <nav> in the top bar
  menu.id = "navMenu"; menu.hidden = true; menu.setAttribute("role", "navigation"); menu.setAttribute("aria-label", ar ? "كل الصفحات" : "All pages");
  if (ar) menu.dir = "rtl";
  items.forEach(function (it) {
    var a = document.createElement("a"); a.href = up + it[0];
    if (ar ? (it[0] === "ar/" && (here === "" || here === "index.html")) : it[0] === here) a.setAttribute("aria-current", "page");
    var ic = document.createElement("span"); ic.className = "ic"; ic.setAttribute("aria-hidden", "true"); ic.textContent = it[1];
    var t = document.createElement("span");
    if (ar) { t.textContent = it[3]; var s = document.createElement("small"); s.lang = "en"; s.textContent = it[2]; t.appendChild(s); }
    else { t.textContent = it[2]; var s2 = document.createElement("small"); s2.lang = "ar"; s2.dir = "rtl"; s2.textContent = it[3]; t.appendChild(s2); }
    a.append(ic, t); menu.appendChild(a);
  });
  head.appendChild(btn); head.appendChild(menu);
  var links = head.querySelector(":scope > nav");
  function fit() {
    // show the button when the top links are hidden, or only some of them fit (inner pages on phones)
    var show = !links || getComputedStyle(links).display === "none" ||
      Array.prototype.some.call(links.querySelectorAll("a"), function (x) { return getComputedStyle(x).display === "none"; });
    btn.style.display = show ? "inline-flex" : "none";
    if (!show) set(false);
  }

  function set(open) {
    menu.hidden = !open; btn.setAttribute("aria-expanded", String(open)); btn.textContent = open ? "✕" : "☰";
  }
  btn.addEventListener("click", function (e) { e.stopPropagation(); set(menu.hidden); if (!menu.hidden) { var f = menu.querySelector("a"); f && f.focus(); } });
  document.addEventListener("click", function (e) { if (!menu.hidden && !menu.contains(e.target)) set(false); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !menu.hidden) { set(false); btn.focus(); } });
  menu.addEventListener("click", function (e) { if (e.target.closest("a")) set(false); });
  fit(); addEventListener("resize", fit);
})();
