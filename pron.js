// Nella pronunciation course content (American English model).
// Each sound: the two sounds learners mix up, a tip, minimal pairs, practice words and a sentence.
// Audio files: audio/pron/<slug>.mp3, slug = pronSlug(text).
window.pronSlug = t => String(t).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

window.PRON_SOUNDS = [
  { id: "i-ee", title: "ship / sheep", ar: "الصوت القصير والطويل", a: "/ɪ/", b: "/iː/",
    tip: "/ɪ/ is short and relaxed, the mouth almost closed (ship). /iː/ is long, with a smile (sheep).",
    tipAr: "‏/ɪ/ قصير ومرتخٍ، و /iː/ طويل مع ابتسامة.",
    pairs: [["ship", "sheep"], ["live", "leave"], ["sit", "seat"], ["fill", "feel"], ["bit", "beat"], ["chip", "cheap"]],
    words: ["big", "this", "green", "teacher"], sentence: "Please sit in the seat near the ship." },
  { id: "th-s", title: "think / sink", ar: "صوت th", a: "/θ/", b: "/s/",
    tip: "For /θ/ put your tongue lightly between your teeth and blow air (think). /s/ keeps the tongue behind the teeth (sink).",
    tipAr: "‏/θ/: ضع طرف لسانك بين أسنانك وانفخ الهواء، مثل «ث».",
    pairs: [["think", "sink"], ["thick", "sick"], ["thing", "sing"], ["path", "pass"], ["mouth", "mouse"], ["thank", "sank"]],
    words: ["three", "month", "birthday", "nothing"], sentence: "I think three thousand is enough." },
  { id: "dh-z", title: "they / day", ar: "صوت th المجهور", a: "/ð/", b: "/d/",
    tip: "/ð/ is like /θ/ but with voice: tongue between the teeth, and you feel a buzz (they). /d/ stops the air (day).",
    tipAr: "‏/ð/ مثل «ذ»: اللسان بين الأسنان مع اهتزاز.",
    pairs: [["they", "day"], ["then", "den"], ["though", "dough"], ["breathe", "breeze"], ["those", "doze"]],
    words: ["mother", "brother", "together", "weather"], sentence: "My mother and father are together there." },
  { id: "p-b", title: "park / bark", ar: "‏p و b", a: "/p/", b: "/b/",
    tip: "/p/ has no voice and a small puff of air: hold a paper in front of your mouth and it moves (park). /b/ has voice (bark).",
    tipAr: "‏/p/ بلا صوت مع نفخة هواء، و /b/ مثل «ب».",
    pairs: [["park", "bark"], ["pin", "bin"], ["pea", "bee"], ["cap", "cab"], ["pull", "bull"], ["pack", "back"]],
    words: ["people", "paper", "happy", "shopping"], sentence: "Please put the paper in the purple box." },
  { id: "f-v", title: "fan / van", ar: "‏f و v", a: "/f/", b: "/v/",
    tip: "Both use the top teeth on the bottom lip. /f/ is only air (fan). /v/ adds voice: you feel a buzz on your lip (van).",
    tipAr: "‏/v/ مثل /f/ لكن مع اهتزاز في الشفة.",
    pairs: [["fan", "van"], ["fine", "vine"], ["safe", "save"], ["leaf", "leave"], ["few", "view"], ["ferry", "very"]],
    words: ["video", "seven", "every", "love"], sentence: "We have very good videos every evening." },
  { id: "e-a", title: "bed / bad", ar: "‏e و æ", a: "/e/", b: "/æ/",
    tip: "/e/ is a small open mouth (bed). /æ/ opens the mouth wide, the jaw drops (bad).",
    tipAr: "‏/æ/ افتح فمك أكثر وانزل بالفك.",
    pairs: [["bed", "bad"], ["pen", "pan"], ["men", "man"], ["said", "sad"], ["head", "had"], ["set", "sat"]],
    words: ["apple", "black", "bag", "family"], sentence: "The man had a black bag and a red pen." },
  { id: "i-e", title: "bit / bet", ar: "‏ɪ و e", a: "/ɪ/", b: "/e/",
    tip: "/ɪ/ is high and short (bit). For /e/ the jaw goes a little lower (bet).",
    tipAr: "‏/e/ الفك أخفض قليلاً من /ɪ/.",
    pairs: [["bit", "bet"], ["pin", "pen"], ["sit", "set"], ["tin", "ten"], ["fill", "fell"], ["lift", "left"]],
    words: ["window", "Egypt", "listen", "best"], sentence: "Sit next to the window and listen." },
  { id: "ch-sh", title: "chair / share", ar: "‏ch و sh", a: "/tʃ/", b: "/ʃ/",
    tip: "/tʃ/ starts with a stop, like t + sh (chair). /ʃ/ is a long smooth sound, like «ش» (share).",
    tipAr: "‏/tʃ/ مثل «تش»، و /ʃ/ مثل «ش».",
    pairs: [["chair", "share"], ["cheap", "sheep"], ["watch", "wash"], ["chip", "ship"], ["catch", "cash"], ["chop", "shop"]],
    words: ["chicken", "kitchen", "teacher", "lunch"], sentence: "The teacher had chicken for lunch in the kitchen." },
  { id: "o-u", title: "cut / cot", ar: "‏ʌ و ɑ", a: "/ʌ/", b: "/ɑ/",
    tip: "/ʌ/ is short and central, the mouth relaxed (cut). /ɑ/ is open, at the back (cot).",
    tipAr: "‏/ʌ/ قصير في منتصف الفم، و /ɑ/ مفتوح من الخلف.",
    pairs: [["cut", "cot"], ["luck", "lock"], ["duck", "dock"], ["cup", "cop"], ["nut", "not"], ["hut", "hot"]],
    words: ["money", "brother", "sun", "Monday"], sentence: "My brother has some money for the bus.",
    checkNote: "The automatic check often misses the difference between these two sounds, so a good score here is not proof. Listen to the model and to yourself (▶ Me) and compare carefully.",
    checkNoteAr: "التقييم الآلي لا يميّز هذين الصوتين جيداً، فقارن صوتك بالنموذج بنفسك." },
  { id: "clusters", title: "street, spring", ar: "تجمّع الحروف الساكنة", a: "str", b: "spr",
    tip: "Say the consonants together, with no vowel before or between them: «street», not «estreet» or «sitreet».",
    tipAr: "لا تضف حرفاً متحركاً قبل الحروف أو بينها: street وليس estreet.",
    pairs: [],
    words: ["street", "spring", "school", "three", "next", "months", "asked", "splash"], sentence: "She asked the students to stop in the street." }
];

// Word stress: syllables, index of the stressed one (0-based).
window.PRON_STRESS = [
  { w: "hotel", s: ["ho", "tel"], k: 1 }, { w: "banana", s: ["ba", "na", "na"], k: 1 },
  { w: "computer", s: ["com", "pu", "ter"], k: 1 }, { w: "photograph", s: ["pho", "to", "graph"], k: 0 },
  { w: "photography", s: ["pho", "tog", "ra", "phy"], k: 1 }, { w: "vegetable", s: ["veg", "e", "ta", "ble"], k: 0 },
  { w: "comfortable", s: ["com", "fort", "a", "ble"], k: 0 }, { w: "interesting", s: ["in", "ter", "est", "ing"], k: 0 },
  { w: "information", s: ["in", "for", "ma", "tion"], k: 2 }, { w: "economy", s: ["e", "con", "o", "my"], k: 1 },
  { w: "develop", s: ["de", "vel", "op"], k: 1 }, { w: "important", s: ["im", "por", "tant"], k: 1 },
  { w: "Japanese", s: ["Jap", "a", "nese"], k: 2 }, { w: "engineer", s: ["en", "gi", "neer"], k: 2 },
  { w: "tomorrow", s: ["to", "mor", "row"], k: 1 }, { w: "breakfast", s: ["break", "fast"], k: 0 },
  { w: "begin", s: ["be", "gin"], k: 1 }, { w: "listen", s: ["lis", "ten"], k: 0 }
];

// Everyday sentences for whole-sentence practice (rhythm, linking, intonation).
window.PRON_SENTENCES = [
  "Nice to meet you.", "Can I have a glass of water, please?", "What do you do for a living?",
  "I'd like to book a table for two.", "Could you say that again, please?", "I've been learning English for three months.",
  "How much does this cost?", "I think it's going to rain this afternoon.", "Where is the nearest train station?",
  "Thank you very much for your help."
];

// Every text that needs a model recording.
window.pronAllTexts = () => {
  const t = new Set();
  window.PRON_SOUNDS.forEach(s => { s.pairs.flat().forEach(x => t.add(x)); s.words.forEach(x => t.add(x)); t.add(s.sentence); });
  window.PRON_STRESS.forEach(x => t.add(x.w)); window.PRON_SENTENCES.forEach(x => t.add(x));
  return [...t];
};
