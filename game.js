// Nella challenges, streaks, points and badges.
// Everything is computed from the learner's REAL saved records (calls, lessons, level checks).
// Points are given for completing activities (speaking time, lessons, challenges), never for
// "having fewer mistakes", and nothing here is estimated or made up.
window.NellaGame = (() => {
  const DAY = 864e5;
  const SPEAK_GOAL = 60;            // seconds the learner must speak for a challenge to count
  const pad = n => String(n).padStart(2, "0");
  const dayKey = d => { d = new Date(d); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
  const weekStart = d => { d = new Date(d); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; }; // Monday

  // ---------- content ----------
  // 30-day speaking challenge: one topic a day, easy enough for A1–A2, open enough for B1–B2.
  const D30 = [
    ["Introduce yourself", "عرّف بنفسك", "👋", "Introduce yourself: your name, where you are from, where you live and one thing you like."],
    ["Your daily routine", "روتينك اليومي", "⏰", "Describe your daily routine: what you do in the morning, afternoon and evening."],
    ["Your family", "عائلتك", "👨‍👩‍👧", "Talk about your family: who they are, what they do and what they are like."],
    ["Your favourite food", "أكلتك المفضّلة", "🍲", "Describe your favourite food: what it is, how it is made and when you eat it."],
    ["Your job or studies", "عملك أو دراستك", "💼", "Talk about your job or your studies: what you do, what you like and what is difficult."],
    ["Your last holiday", "آخر إجازة", "🏖️", "Describe your last holiday or trip: where you went, who was with you and what you did."],
    ["Your opinion", "رأيك", "💬", "Give your opinion: is it better to live in a city or in a village? Give two reasons."],
    ["Your home", "بيتك", "🏠", "Describe your home: the rooms, your favourite place in it and what you would change."],
    ["Your weekend", "عطلة نهاية الأسبوع", "📅", "Tell me about your last weekend and your plans for the next one."],
    ["Your best friend", "صديقك المفضّل", "🤝", "Talk about your best friend: how you met, what they are like and what you do together."],
    ["Shopping", "التسوّق", "🛍️", "Talk about shopping: where you like to shop, what you buy and a good or bad shopping experience."],
    ["Your town", "مدينتك", "🏙️", "Describe your town or city: what visitors should see, eat and do there."],
    ["The weather", "الطقس", "🌦️", "Talk about the weather where you live, your favourite season and why."],
    ["Free time", "وقت الفراغ", "🎨", "Talk about your hobbies: what you do in your free time and how you started."],
    ["A happy memory", "ذكرى سعيدة", "😊", "Tell a story about a happy memory: when it was, what happened and how you felt."],
    ["Health and sport", "الصحة والرياضة", "🏃", "Talk about how you stay healthy: food, sport, sleep and what you want to improve."],
    ["Technology", "التكنولوجيا", "📱", "Talk about your phone and the internet: what you use most and if it helps or wastes your time."],
    ["Learning English", "تعلّم الإنجليزية", "📚", "Talk about learning English: why you learn it, what is easy, what is hard and your goals."],
    ["A person you admire", "شخص تُعجب به", "⭐", "Describe a person you admire and explain why."],
    ["Your future plans", "خططك المستقبلية", "🚀", "Talk about your plans for next year and your dream for the future."],
    ["Celebrations", "المناسبات", "🎉", "Describe a celebration in your country or family: what people do, eat and wear."],
    ["A problem you solved", "مشكلة حللتها", "🧩", "Tell me about a problem you had and how you solved it."],
    ["Films and series", "الأفلام والمسلسلات", "🎬", "Talk about a film or series you like: the story, the characters and why you recommend it."],
    ["Travel dreams", "أحلام السفر", "✈️", "Which country would you like to visit? Explain why and what you would do there."],
    ["Your childhood", "طفولتك", "🧸", "Talk about your childhood: where you lived, what you played and what you remember most."],
    ["Money and saving", "المال والادخار", "💰", "Talk about money: how you save, what you spend on and a good piece of advice."],
    ["Your neighbourhood", "حيّك", "🌳", "Describe your neighbourhood: the people, shops and places, and what you like or dislike."],
    ["A difficult choice", "قرار صعب", "⚖️", "Tell me about a difficult choice you made and how you decided."],
    ["Advice for a beginner", "نصيحة لمبتدئ", "🎓", "Give advice to someone who is starting to learn English: what should they do every day?"],
    ["Your 30 days", "ثلاثون يوماً", "🏆", "Look back on these 30 days: what you practised, what got easier and what you will do next."],
  ].map(([t, ar, icon, task], i) => ({ day: i + 1, t, ar, icon, task }));

  // Daily challenge: the same topic for everyone today, from a separate pool.
  const DAILY = [
    ["Describe your breakfast", "صف فطورك", "🍳", "What did you eat and drink for breakfast today? Where did you eat it and who was with you?"],
    ["Your favourite place", "مكانك المفضّل", "📍", "Describe your favourite place: where it is, what it looks like and why you like it."],
    ["A typical Friday", "يوم الجمعة", "🕌", "Describe what you usually do on Friday, from morning to night."],
    ["Your phone", "هاتفك", "📱", "Talk about your phone: which apps you use most and what you do with them."],
    ["A good teacher", "معلّم جيّد", "🍎", "Describe a good teacher you had. What made them special?"],
    ["Cooking", "الطبخ", "👩‍🍳", "Explain how to make a simple dish you know, step by step."],
    ["Your clothes", "ملابسك", "👕", "Describe what you are wearing today and your favourite clothes."],
    ["Morning or night?", "صباحي أم ليلي؟", "🌙", "Are you a morning person or a night person? Explain with examples."],
    ["A gift", "هدية", "🎁", "Talk about the best gift you have given or received."],
    ["Your street", "شارعك", "🚶", "Describe your street: the buildings, the shops and the people you see."],
    ["Animals", "الحيوانات", "🐪", "Talk about animals: which ones you like, which you don't, and why."],
    ["A busy day", "يوم مزدحم", "⏳", "Tell me about your busiest day this week. What did you do?"],
    ["Sports", "الرياضة", "⚽", "Talk about a sport you play or watch, and your favourite team or player."],
    ["Music", "الموسيقى", "🎵", "What music do you like? When do you listen to it and how does it make you feel?"],
    ["Rules at home", "قواعد البيت", "📏", "What rules did you have at home as a child? Do you think they were good?"],
    ["Transport", "المواصلات", "🚌", "How do you get to work or school? Describe the journey."],
    ["Your skills", "مهاراتك", "🛠️", "What are you good at? Tell me how you learned it."],
    ["A rainy day", "يوم ممطر", "☔", "What do you like to do on a rainy or very hot day? Why?"],
    ["Friendship", "الصداقة", "🤝", "What makes a good friend? Give examples from your life."],
    ["A photo you love", "صورة تحبّها", "🖼️", "Describe a photo you love: who or what is in it and why it is special."],
    ["Your bedroom", "غرفتك", "🛏️", "Describe your bedroom: what is in it and what you would like to change."],
    ["Restaurants", "المطاعم", "🍽️", "Describe a restaurant you like: the food, the place and the service."],
    ["Your goals this month", "أهدافك هذا الشهر", "🎯", "What do you want to do or learn this month? How will you do it?"],
    ["The news", "الأخبار", "📰", "Talk about something interesting you heard or read recently."],
    ["Your country", "بلدك", "🗺️", "Tell a visitor about your country: food, places and traditions."],
    ["Early memories", "ذكريات قديمة", "🧒", "What is one of your earliest memories? Describe it."],
    ["Shopping list", "قائمة التسوّق", "🛒", "What do you need to buy this week? Explain why you need each thing."],
    ["Your neighbours", "جيرانك", "🏘️", "Talk about your neighbours and how you help each other."],
    ["Online or in person?", "أونلاين أم حضوري؟", "💻", "Is it better to study online or in a classroom? Give your reasons."],
    ["A perfect day", "يوم مثالي", "☀️", "Describe your perfect day from morning to night."],
    ["Sleep", "النوم", "😴", "Talk about your sleep: when you go to bed, how long you sleep and how you feel."],
    ["A famous place", "مكان مشهور", "🏛️", "Describe a famous place you have visited or want to visit."],
    ["Your first job", "أول عمل", "🧑‍💼", "Talk about your first job, or the job you would like to have first."],
    ["Water and nature", "الطبيعة", "🌊", "Do you prefer the sea, the desert or the mountains? Explain why."],
    ["A funny moment", "موقف مضحك", "😂", "Tell me about a funny thing that happened to you or someone you know."],
  ].map(([t, ar, icon, task]) => ({ t, ar, icon, task }));
  const dayNumber = d => Math.floor((new Date(dayKey(d) + "T12:00:00").getTime()) / DAY);
  const daily = (d = new Date()) => Object.assign({ date: dayKey(d), ref: "daily:" + dayKey(d) }, DAILY[((dayNumber(d) % DAILY.length) + DAILY.length) % DAILY.length]);

  // 7-day learning challenge: try each way of learning with Nella, one a day.
  const W7 = [
    { t: "Find your level", ar: "اعرف مستواك", icon: "🧭", how: "Do the 5–10 minute level check.", href: "index.html?assess=1", match: s => s.kind === "level_check" },
    { t: "Free talk", ar: "محادثة حرة", icon: "💬", how: "Chat with Nella about your day.", href: "index.html?mode=free", match: s => s.mode === "free" },
    { t: "Teacher mode", ar: "وضع المعلّم", icon: "✏️", how: "Talk in Teacher mode and get kind corrections.", href: "index.html?mode=teacher", match: s => s.mode === "teacher" },
    { t: "Role play", ar: "تمثيل أدوار", icon: "🎭", how: "Act out a real situation, like a café or an airport.", href: "index.html?mode=roleplay", match: s => s.mode === "roleplay" },
    { t: "A program lesson", ar: "درس من برنامج", icon: "📘", how: "Do one lesson from a learning program.", href: "programs.html", match: s => s.kind === "lesson" || s.kind === "final" },
    { t: "Speaking challenge", ar: "تحدّي الكلام", icon: "🏆", how: "Take a speaking challenge and talk for a minute.", href: "index.html?mode=challenge", match: s => s.mode === "challenge" },
    { t: "English only", ar: "إنجليزي فقط", icon: "🇬🇧", how: "Have a whole conversation in English only.", href: "index.html?mode=english", match: s => s.mode === "english" },
  ];

  // ---------- data ----------
  async function load(sb) {
    const s = (await sb.auth.getSession()).data.session;
    if (!s || s.user.is_anonymous) return null;
    const [ses, lv, pp, prof, voc] = await Promise.all([
      sb.from("learner_sessions").select("created_at,kind,mode,lesson_ref,learner_talk_sec,duration_sec,challenge_ref").order("created_at", { ascending: true }).limit(1000),
      sb.from("learner_level_history").select("created_at").limit(500),
      sb.from("learner_program_progress").select("program,lesson,passed,updated_at").limit(1000),
      sb.from("learner_profiles").select("game").maybeSingle(),
      sb.from("learner_vocab").select("word", { count: "exact", head: true }).eq("kind", "learned")]);
    const err = [ses, lv, pp, prof].find(r => r.error);
    if (err) throw new Error(err.error.message);
    return { uid: s.user.id, sessions: ses.data || [], levels: lv.data || [], progress: pp.data || [], game: (prof.data && prof.data.game) || {}, words: voc.count || 0 };
  }
  const saveSettings = (sb, p) => sb.rpc("save_game_settings", { p });

  // ---------- rules ----------
  const spoke = (s, sec = SPEAK_GOAL) => (s.learner_talk_sec || 0) >= sec;
  function streakOf(days, today = new Date()) {
    let cur = 0, d = new Date(today);
    if (!days.has(dayKey(d))) d = new Date(d.getTime() - DAY);
    while (days.has(dayKey(d))) { cur++; d = new Date(d.getTime() - DAY); }
    const sorted = [...days].sort(); let best = 0, run = 0, prev = null;
    for (const k of sorted) { const t = new Date(k + "T12:00:00").getTime(); run = prev && Math.round((t - prev) / DAY) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = t; }
    return { cur, best, today: days.has(dayKey(today)), total: days.size };
  }
  // a sequential challenge: day N counts on a later calendar day than day N-1 (one step a day)
  function sequence(steps, sessions, start, matchStep) {
    const out = []; let lastDay = null;
    const S = start ? sessions.filter(s => s.created_at >= start) : [];
    for (let i = 0; i < steps.length; i++) {
      const hit = S.find(s => matchStep(steps[i], i, s) && (!lastDay || dayKey(s.created_at) > lastDay));
      if (!hit) break;
      lastDay = dayKey(hit.created_at); out.push({ step: i + 1, at: hit.created_at });
    }
    const done = out.length, finished = done === steps.length;
    const waitTomorrow = !finished && done > 0 && lastDay === dayKey(new Date());
    return { started: !!start, start, done, finished, next: finished ? null : done + 1, waitTomorrow, log: out };
  }

  function compute(D, now = new Date()) {
    const S = D.sessions, g = D.game || {};
    const days = new Set(S.map(s => dayKey(s.created_at)));
    const streak = streakOf(days, now);

    // challenges
    const dailyDone = new Set(S.filter(s => s.challenge_ref && s.challenge_ref.startsWith("daily:") && spoke(s) && s.challenge_ref === "daily:" + dayKey(s.created_at)).map(s => s.challenge_ref.slice(6)));
    const w7 = sequence(W7, S, g.w7_start, (st, i, s) => st.match(s) && spoke(s, 30));
    const d30 = sequence(D30, S, g.d30_start, (st, i, s) => s.challenge_ref === "d30:" + (i + 1) && spoke(s));

    // weekly goal: minutes the learner spoke this week (Monday to Sunday)
    const goalMin = g.weekly_goal_min || 15;
    const wk = weekStart(now).getTime();
    const weekSec = S.filter(s => new Date(s.created_at).getTime() >= wk).reduce((a, s) => a + (s.learner_talk_sec || 0), 0);
    const weeks = {}; S.forEach(s => { const k = dayKey(weekStart(s.created_at)); weeks[k] = (weeks[k] || 0) + (s.learner_talk_sec || 0); });
    const goalWeeks = Object.entries(weeks).filter(([, sec]) => sec >= goalMin * 60).map(([k]) => k);

    // totals
    const talkSec = S.reduce((a, s) => a + (s.learner_talk_sec || 0), 0);
    const passedLessons = D.progress.filter(p => p.passed);
    const finishedPrograms = passedLessons.filter(p => p.lesson === "final").length;

    // points: only for completed activities, and at most 5 rewarded calls a day (no point farming)
    const P = [];
    const perDay = {};
    S.forEach(s => { if (!spoke(s)) return; const k = dayKey(s.created_at); perDay[k] = (perDay[k] || 0) + 1; if (perDay[k] <= 5) P.push(["call", 10]); });
    D.levels.forEach(() => P.push(["level", 20]));
    passedLessons.forEach(p => P.push([p.lesson === "final" ? "program" : "lesson", p.lesson === "final" ? 100 : 30]));
    dailyDone.forEach(() => P.push(["daily", 20]));
    w7.log.forEach(() => P.push(["w7", 15])); if (w7.finished) P.push(["w7done", 100]);
    d30.log.forEach(() => P.push(["d30", 20])); if (d30.finished) P.push(["d30done", 200]);
    goalWeeks.forEach(() => P.push(["goal", 50]));
    [[3, 30], [7, 70], [14, 150], [30, 300]].forEach(([n, p]) => { if (streak.best >= n) P.push(["streak", p]); });
    const breakdown = {}; P.forEach(([k, p]) => { breakdown[k] = breakdown[k] || { n: 0, pts: 0 }; breakdown[k].n++; breakdown[k].pts += p; });
    const points = P.reduce((a, [, p]) => a + p, 0);

    // badges: [id, icon, title, arabic, how to earn, current value, target]
    const calls = S.filter(s => spoke(s)).length;
    const B = [
      ["first", "🎤", "First words", "أول كلمات", "Finish your first call (speak for 1 minute)", calls, 1],
      ["level", "🧭", "Explorer", "المستكشف", "Complete a level check", D.levels.length, 1],
      ["daily1", "☀️", "Daily starter", "بداية يومية", "Complete a daily challenge", dailyDone.size, 1],
      ["daily10", "🌟", "Daily hero", "بطل يومي", "Complete 10 daily challenges", dailyDone.size, 10],
      ["streak3", "🔥", "On fire", "متحمّس", "Practise 3 days in a row", streak.best, 3],
      ["streak7", "🔥", "One-week streak", "أسبوع متواصل", "Practise 7 days in a row", streak.best, 7],
      ["streak14", "💪", "Two-week streak", "أسبوعان متواصلان", "Practise 14 days in a row", streak.best, 14],
      ["streak30", "👑", "Month of English", "شهر من الإنجليزية", "Practise 30 days in a row", streak.best, 30],
      ["w7", "🗓️", "7-day challenger", "تحدّي ٧ أيام", "Finish the 7-day learning challenge", w7.done, 7],
      ["d30", "🏆", "30-day champion", "بطل ٣٠ يوماً", "Finish the 30-day speaking challenge", d30.done, 30],
      ["lesson1", "📘", "First lesson", "أول درس", "Pass a program lesson", passedLessons.length, 1],
      ["program", "🎓", "Program graduate", "خرّيج برنامج", "Pass a program's final assessment", finishedPrograms, 1],
      ["talk60", "⏱️", "One hour of speaking", "ساعة كلام", "Speak for 60 minutes in total", Math.floor(talkSec / 60), 60],
      ["talk300", "🎙️", "Five hours of speaking", "خمس ساعات كلام", "Speak for 5 hours in total", Math.floor(talkSec / 60), 300],
      ["calls25", "📞", "Regular speaker", "متحدّث منتظم", "Finish 25 calls", calls, 25],
      ["goal1", "🎯", "Goal getter", "حققت هدفك", "Reach your weekly speaking goal", goalWeeks.length, 1],
      ["goal4", "🥇", "Goal master", "سيّد الأهداف", "Reach your weekly goal in 4 weeks", goalWeeks.length, 4],
      ["words50", "📝", "Word collector", "جامع الكلمات", "Learn 50 new words with Nella", D.words, 50],
    ].map(([id, icon, t, ar, how, v, n]) => ({ id, icon, t, ar, how, v: Math.min(v, n), n, earned: v >= n }));

    return { points, breakdown, streak, daily: daily(now), dailyToday: dailyDone.has(dayKey(now)), dailyDone, w7, d30,
      goalMin, weekSec, weekPct: Math.min(100, Math.round(weekSec / (goalMin * 60) * 100)), goalWeeks, talkSec, calls, badges: B };
  }

  // ---------- celebrations ----------
  const seenKey = uid => "nella.seen.v1." + uid;
  function newMilestones(uid, R) {
    let seen = null; try { seen = JSON.parse(localStorage.getItem(seenKey(uid)) || "null"); } catch {}
    const now = R.badges.filter(b => b.earned).map(b => b.id);
    const marks = []; if (R.dailyToday) marks.push("daily:" + R.daily.date); if (R.weekPct >= 100) marks.push("goal:" + R.goalWeeks[R.goalWeeks.length - 1]);
    R.w7.log.forEach(l => marks.push("w7:" + l.step)); R.d30.log.forEach(l => marks.push("d30:" + l.step));
    const all = now.concat(marks);
    try { localStorage.setItem(seenKey(uid), JSON.stringify(all)); } catch {}
    if (!seen) return [];                       // first visit on this device: no surprise party for old records
    const fresh = all.filter(x => !seen.includes(x));
    return fresh.map(id => {
      const b = R.badges.find(x => x.id === id);
      if (b) return { icon: b.icon, t: "New badge: " + b.t, ar: b.ar, sub: b.how };
      if (id.startsWith("daily:")) return { icon: "☀️", t: "Daily challenge complete! +20 points", ar: "أنجزت تحدّي اليوم!", sub: R.daily.t };
      if (id.startsWith("goal:")) return { icon: "🎯", t: "Weekly goal reached! +50 points", ar: "حققت هدف الأسبوع!", sub: R.goalMin + " minutes of speaking this week" };
      if (id.startsWith("w7:")) { const n = +id.slice(3); return { icon: W7[n - 1].icon, t: "7-day challenge: day " + n + " done! +15", ar: "اليوم " + n + " من تحدّي ٧ أيام", sub: W7[n - 1].t }; }
      if (id.startsWith("d30:")) { const n = +id.slice(4); return { icon: D30[n - 1].icon, t: "30-day challenge: day " + n + " done! +20", ar: "اليوم " + n + " من ٣٠", sub: D30[n - 1].t }; }
      return null;
    }).filter(Boolean);
  }
  function celebrate(items) {
    if (!items || !items.length) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const o = document.createElement("div"); o.className = "ng-cele"; o.setAttribute("role", "dialog"); o.setAttribute("aria-modal", "true"); o.setAttribute("aria-label", "Well done");
    const card = document.createElement("div"); card.className = "ng-card";
    const big = document.createElement("div"); big.className = "ng-big"; big.textContent = items[0].icon; card.append(big);
    const h = document.createElement("h2"); h.textContent = items.length > 1 ? "Well done! " + items.length + " new achievements" : "Well done!"; card.append(h);
    const ul = document.createElement("ul");
    items.slice(0, 6).forEach(x => { const li = document.createElement("li"); const b = document.createElement("b"); b.textContent = x.icon + " " + x.t; li.append(b);
      const s = document.createElement("span"); s.className = "ar"; s.textContent = x.ar; li.append(s);
      if (x.sub) { const m = document.createElement("small"); m.textContent = x.sub; li.append(m); } ul.append(li); });
    card.append(ul);
    const ok = document.createElement("button"); ok.type = "button"; ok.className = "btn btn-primary"; ok.textContent = "Keep going · استمر"; card.append(ok);
    o.append(card);
    if (!reduce) for (let i = 0; i < 70; i++) {
      const c = document.createElement("i"); c.className = "ng-conf";
      c.style.left = Math.random() * 100 + "%"; c.style.background = ["#f97316", "#14b8a6", "#a3e635", "#facc15", "#60a5fa", "#f472b6"][i % 6];
      c.style.animationDelay = (Math.random() * 0.6) + "s"; c.style.animationDuration = (1.6 + Math.random() * 1.4) + "s"; c.style.transform = "rotate(" + (Math.random() * 360) + "deg)";
      o.append(c);
    }
    const close = () => { o.remove(); document.removeEventListener("keydown", esc); };
    const esc = e => { if (e.key === "Escape") close(); };
    ok.onclick = close; o.addEventListener("click", e => { if (e.target === o) close(); }); document.addEventListener("keydown", esc);
    document.body.append(o); ok.focus();
  }

  return { D30, DAILY, W7, SPEAK_GOAL, daily, dayKey, load, compute, saveSettings, newMilestones, celebrate };
})();
