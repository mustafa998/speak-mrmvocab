#!/usr/bin/env python3
"""Builds the Arabic landing pages in /ar/ (for Arabic search).  Run:  python3 tools/build-ar-pages.py
Every fact here must match the real site: free minutes, prices, modes, programs. Change it here, then rebuild."""
import json, html, pathlib

SITE = "https://speak.mrmvocab.com"
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "ar"

FACTS_FREE = "٥ دقائق تجربة كضيف بدون تسجيل، ثم ١٠ دقائق ترحيب عند التسجيل بالإيميل، وبعدها ٣ دقائق مجانية كل يوم."
FACTS_PREMIUM = "اشتراك بريميوم: ٢٠ دقيقة يومياً (وتُرحَّل حتى ٥ دقائق غير مستخدمة)، مع ذاكرة شخصية وحفظ نتائج الدروس، بسعر 16.99 دولاراً شهرياً أو 155 دولاراً سنوياً، مع إمكانية استرجاع المبلغ كاملاً خلال ١٠ أيام."

COMMON_FAQ = [
    ("هل نيلا مجانية؟", FACTS_FREE + " وللمزيد يوجد " + FACTS_PREMIUM),
    ("هل أحتاج تطبيقاً؟", "لا. نيلا تعمل من المتصفح مباشرة على الجوال أو الكمبيوتر (Chrome أو Edge أو Safari). تحتاج فقط ميكروفوناً، ويُفضَّل استخدام سماعات."),
    ("ماذا لو لم أفهم أو علقت؟", "قل ذلك بالعربي، مثل «ما فهمت» أو «كيف أقول تعبان؟». نيلا تشرح بجملة عربية قصيرة ثم تكمل معك بالإنجليزية."),
    ("لأي مستوى تصلح؟", "لكل المستويات من A1 إلى C1. نيلا تلاحظ مستواك من أول الكلام وتعدّل كلماتها وسرعتها، ويمكنك أيضاً عمل «تحديد المستوى» في حوالي ٥ دقائق."),
]

PAGES = [
  {
    "file": "index.html",
    "title": "تعلّم المحادثة الإنجليزية مع نيلا: معلمة ذكاء اصطناعي تتكلم معك صوتياً",
    "desc": "تكلّم الإنجليزية صوتياً مع نيلا، معلمة ذكاء اصطناعي تصحّح أخطاءك بلطف خطأً واحداً كل مرة، وتشرح بالعربي عند الحاجة. جرّبها مجاناً من المتصفح.",
    "h1": "تعلّم المحادثة الإنجليزية بالكلام، لا بالحفظ",
    "lead": "نيلا معلمة إنجليزي بالذكاء الاصطناعي تتكلم معك بصوتها. تحكي لها عن يومك أو عملك أو أي موضوع، وهي تردّ عليك وتصحّح أخطاءك بلطف، وتشرح لك بالعربي إذا علقت.",
    "cta": ("ابدأ المحادثة مجاناً", "../index.html"),
    "sections": [
      ("لماذا المحادثة الصوتية؟", [
        "أغلب المتعلمين العرب يفهمون الإنجليزية ويقرؤونها، لكن يتوقفون عند الكلام. السبب غالباً قلة التدريب، والخوف من الخطأ أمام الناس.",
        "مع نيلا تتدرب على الكلام نفسه، في أي وقت، بدون إحراج. تتكلم وتسمع وتصحّح، وتكرر حتى تصبح الجملة طبيعية على لسانك.",
      ]),
      ("كيف تصحّح نيلا أخطاءك؟", [
        "تصحّح خطأً واحداً مهماً في كل مرة، حتى لا تتشتت: تشجّعك، ثم تقول لك الجزء الصحيح، ثم السبب بكلمات قليلة، ثم تطلب منك أن تقوله.",
        "مثال: إذا قلت «<bdi lang=\"en\" dir=\"ltr\">My brother work in hospital</bdi>»، ترد نيلا: «<bdi lang=\"en\" dir=\"ltr\">Nice! One thing: my brother works. With he or she, we add -s. Can you say it?</bdi>»",
      ]),
    ],
    "bullets_title": "ماذا يمكنك أن تفعل مع نيلا؟",
    "bullets": [
      "💬 <b>محادثة حرة</b> عن أي موضوع تحبه.",
      "✏️ <b>وضع المعلّم</b> للتركيز على القواعد والدقة.",
      "🎭 <b>تمثيل أدوار</b>: مطعم، مطار، فندق، عند الطبيب، مقابلة عمل، اجتماع، وغيرها.",
      "🎓 <b>اختبار آيلتس تجريبي للمحادثة</b>: الأجزاء الثلاثة مع بطاقة موضوع ومؤقّت، وتقدير للدرجة في النهاية.",
      "📚 <b>خمسة برامج تعلّم منظّمة</b> من الصفر حتى المستوى المتوسط، كل برنامج ٨ دروس مع اختبار نهائي.",
      "🏆 <b>تحديات يومية</b> وتحدّي ٧ أيام و٣٠ يوماً، مع نقاط وسلسلة أيام متتالية.",
      "📈 <b>صفحة تقدّم</b> فيها وقت كلامك الحقيقي وأخطاؤك وكلماتك الجديدة.",
    ],
    "faq": COMMON_FAQ,
  },
  {
    "file": "english-conversation-practice.html",
    "title": "ممارسة المحادثة الإنجليزية صوتياً مع الذكاء الاصطناعي | نيلا",
    "desc": "تدرّب على التحدث بالإنجليزية في أي وقت: محادثة حرة، مواقف حقيقية مثل المطعم والمطار والطبيب، وتصحيح لطيف لأخطائك. ابدأ مجاناً بدون تطبيق.",
    "h1": "مارِس المحادثة الإنجليزية كل يوم، ولو ٥ دقائق",
    "lead": "الطلاقة تأتي من الكلام المتكرر. مع نيلا تتكلم الإنجليزية في أي وقت، عن مواضيع حقيقية، وتتلقى تصحيحاً لطيفاً بدون إحراج.",
    "cta": ("ابدأ محادثة حرة", "../index.html?mode=free"),
    "sections": [
      ("محادثة حرة عن أي موضوع", [
        "تكلّم عن عملك، عائلتك، سفرك، أو أي شيء يهمك. نيلا تسألك أسئلة متابعة وتتفاعل مع كلامك، فتتكلم أكثر وتتعود على التفكير بالإنجليزية.",
        "إذا لم تعرف عن ماذا تتكلم، اطلب منها أن تقترح عليك مواضيع.",
      ]),
      ("مواقف من الحياة الحقيقية", [
        "في وضع <b>تمثيل الأدوار</b> تختار موقفاً وتلعب نيلا الدور الآخر: نادل في مطعم، موظف في المطار أو الفندق، طبيب أو صيدلي، بائع في السوق، أو زميل في العمل.",
        "هكذا تتدرب على الجمل التي ستحتاجها فعلاً قبل أن تحتاجها.",
      ]),
      ("للمستوى المتقدم: إنجليزي فقط", [
        "إذا أردت تحدياً أكبر، اختر وضع <b>إنجليزي فقط</b>: بدون أي عربي، ومحادثة طبيعية أقرب إلى الكلام مع متحدث أصلي.",
      ]),
    ],
    "bullets_title": "نصائح لتستفيد أكثر",
    "bullets": [
      "🎧 استخدم سماعات، وتكلّم في مكان هادئ.",
      "⏱️ ٥ إلى ١٠ دقائق يومياً أفضل من ساعة مرة في الأسبوع.",
      "🔁 عندما تصحّح لك نيلا جملة، قلها مرة أو مرتين بصوت عالٍ.",
      "🗣️ لا تخف من الخطأ: الهدف أن تتكلم، والتصحيح يأتي معك خطوة بخطوة.",
    ],
    "faq": COMMON_FAQ[:2] + [
      ("هل تفهم نيلا لهجتي العربية؟", "نعم، يمكنك أن تسأل بالعربي بلهجتك، مثل «كيف أقول…؟» أو «ما فهمت». نيلا ترد بجملة عربية قصيرة، ثم تعيدك إلى الإنجليزية."),
    ],
  },
  {
    "file": "english-for-beginners.html",
    "title": "تعلّم الإنجليزية من الصفر بالمحادثة | برنامج المبتدئين مع نيلا",
    "desc": "برنامج «الإنجليزية من الصفر» للمستوى A1–A2: ٨ دروس للتعريف بنفسك، الأرقام والوقت، العائلة، يومك، الطعام، الاتجاهات والماضي، مع معلمة تتكلم معك وتشرح بالعربي.",
    "h1": "تعلّم الإنجليزية من الصفر، وأنت تتكلم من أول درس",
    "lead": "لا تحتاج أن تعرف قواعد كثيرة لتبدأ. في برنامج «الإنجليزية من الصفر» تتعلم الجمل الأساسية وتقولها بصوتك مع نيلا، وهي تتكلم ببطء وبكلمات سهلة، وتشرح لك بالعربي عند الحاجة.",
    "cta": ("افتح برنامج المبتدئين", "../programs.html#program=zero"),
    "sections": [
      ("كيف يعمل البرنامج؟", [
        "كل درس فيه هدف واضح، وكلمات جديدة مع معناها بالعربي، ثم <b>درس محادثة صوتي</b> مع نيلا تطبّق فيه ما تعلمته، وتمرين قصير مكتوب.",
        "في نهاية البرنامج يوجد اختبار نهائي بالمحادثة وتمرين كتابي، لتعرف أين وصلت.",
      ]),
    ],
    "bullets_title": "دروس البرنامج الثمانية",
    "bullets": [
      "١. مرحباً! عرّف بنفسك",
      "٢. الأرقام والأيام والوقت",
      "٣. عائلتي",
      "٤. يومي",
      "٥. الطعام والمشروبات",
      "٦. الأماكن والاتجاهات",
      "٧. أمس والعطلة الماضية",
      "٨. التقييم النهائي",
    ],
    "after": [
      ("بعد هذا البرنامج", [
        "انتقل إلى <a href=\"../programs.html#program=daily\">الإنجليزية اليومية</a> (A2–B1): الروتين، التسوّق، السفر، المطاعم، والأحاديث الاجتماعية.",
      ]),
    ],
    "faq": [
      ("أنا مبتدئ تماماً، هل أستطيع البدء؟", "نعم. البرنامج مصمَّم لمستوى A1. نيلا تستخدم جملاً قصيرة جداً وكلمات شائعة، وتسألك أسئلة بسيطة بنعم أو لا، وتشرح بالعربي إذا لم تفهم."),
      ("هل البرامج مجانية؟", "يمكنك فتح البرامج والتدرب عليها بدقائقك المجانية. حفظ نتائج الدروس في حسابك من مزايا اشتراك بريميوم."),
    ] + COMMON_FAQ[1:2],
  },
  {
    "file": "english-for-work.html",
    "title": "الإنجليزية للعمل ومقابلات العمل بالمحادثة | نيلا",
    "desc": "تدرّب على إنجليزية العمل: الاجتماعات، المكالمات، شرح المهام، ومشكلات العمل، واستعد لمقابلة العمل بالإنجليزية مع مقابلة تجريبية صوتية وأسئلة الموارد البشرية الشائعة.",
    "h1": "إنجليزية العمل والمقابلات، تدرّب عليها قبل أن تحتاجها",
    "lead": "الاجتماع بالإنجليزية أو مقابلة العمل لا يُتعلَّم من كتاب. تحتاج أن تقول الجمل بصوتك وتسمع الأسئلة وتجيب عنها. مع نيلا تتدرب على ذلك قبل الموقف الحقيقي.",
    "cta": ("افتح برنامج الإنجليزية للعمل", "../programs.html#program=work"),
    "sections": [
      ("برنامج الإنجليزية للعمل (A2–B2)", [
        "ثمانية دروس: التعارف المهني، التواصل اليومي في العمل، الاجتماعات، شرح المهام والإجراءات، مشكلات العمل، المكالمات والبريد الإلكتروني، المفردات المهنية والحديث القصير، ثم تقييم نهائي.",
      ]),
      ("برنامج الإنجليزية للمقابلات (A2–B2)", [
        "حدّثنا عن نفسك، التعليم، الخبرة العملية، نقاط القوة والضعف، أسئلة الموارد البشرية الشائعة، أسئلة المواقف بطريقة STAR، أسئلتك وختام المقابلة، ثم <b>مقابلة تجريبية كاملة</b> مع نيلا.",
        "<a href=\"../programs.html#program=interview\">افتح برنامج الإنجليزية للمقابلات</a>",
      ]),
      ("تمثيل أدوار للعمل", [
        "في وضع تمثيل الأدوار يمكنك اختيار <b>مقابلة عمل</b> أو <b>اجتماع عمل</b> مباشرة، وتلعب نيلا دور المدير أو المحاوِر.",
      ]),
    ],
    "bullets_title": "أمثلة على ما ستتدرب عليه",
    "bullets": [
      "🗣️ «<bdi lang=\"en\" dir=\"ltr\">Tell me about yourself</bdi>» في دقيقة واحدة، ثم تحسينها مع ملاحظات نيلا.",
      "📅 طلب إجازة، وشرح مهمة خطوة بخطوة لزميل جديد.",
      "☎️ بداية مكالمة عمل وختامها بأسلوب مهذب.",
      "💡 الإجابة عن «<bdi lang=\"en\" dir=\"ltr\">Why are you interested in this job?</bdi>» و«<bdi lang=\"en\" dir=\"ltr\">What is your weakness?</bdi>».",
    ],
    "faq": [
      ("هل يكفي هذا للاستعداد لمقابلة حقيقية؟", "هو تدريب على الكلام والإجابة بثقة، وليس بديلاً عن تحضير معلومات الشركة والوظيفة. الأفضل أن تحضّر إجاباتك ثم تتدرب على قولها مع نيلا أكثر من مرة."),
    ] + COMMON_FAQ[:1] + COMMON_FAQ[3:],
  },
  {
    "file": "ielts-speaking-practice.html",
    "title": "تدريب محادثة الآيلتس IELTS Speaking مع د. سارة واختبار تجريبي صوتي | نيلا",
    "desc": "تدرّب على اختبار IELTS Speaking مع د. سارة، ممتحنة ومدرّبة صوتية بالذكاء الاصطناعي: الأجزاء الثلاثة، بطاقة الجزء الثاني مع المؤقّت، وتقدير لدرجتك في المعايير الأربعة. أول اختبار تجريبي كامل مجاني.",
    "eyebrow": "🎓 د. سارة · معلّمة وممتحنة الآيلتس",
    "nav_cta": "تدرّب مع د. سارة",
    "hero_img": "../buddy/ielts-talk.webp",
    "hero_alt": "د. سارة، معلّمة الآيلتس في نيلا",
    "h1": "تدرّب على محادثة الآيلتس مع د. سارة، كأنك في الاختبار",
    "lead": "<b>د. سارة</b> معلّمة الآيلتس في نيلا: مدرّبة هادئة تساعدك في التدريب، وممتحنة صارمة في <b>الاختبار التجريبي</b>. تسألك أسئلة الأجزاء الثلاثة بالإنجليزية، وتعطيك بطاقة الجزء الثاني مع مؤقّت التحضير والكلام، ثم تقديراً لدرجتك في المعايير الأربعة مع نصيحة للدرجة التالية.",
    "cta": ("ابدأ اختبارك التجريبي المجاني", "../ielts.html?start=full"),
    "sections": [
      ("من هي د. سارة؟", [
        "د. سارة معلّمة خاصة بالآيلتس في نيلا، بصوت وشخصية مختلفين عن نيلا معلّمة المحادثة. كل تدريبات الآيلتس واختباراته معها.",
        "<b>في التدريب:</b> مدرّبة هادئة ومحترفة. تدرّبك على جزء واحد، وتقترح عليك أفكاراً لإطالة إجابتك، وتساعدك بجملة عربية قصيرة إذا علقت.",
        "<b>في الاختبار التجريبي:</b> ممتحنة صارمة مثل الاختبار الحقيقي: بالإنجليزية فقط، بدون تصحيح ولا مساعدة أثناء الاختبار، والملاحظات كلها في التقرير النهائي.",
        "د. سارة معلّمة بالذكاء الاصطناعي، وليست ممتحنة آيلتس رسمية.",
      ]),
      ("كيف يجري الاختبار التجريبي؟", [
        "<b>الجزء الأول (٤–٥ دقائق):</b> أسئلة عن نفسك، مثل عملك أو دراستك أو مدينتك، ثم موضوع أو موضوعان عامّان. د. سارة تبني السؤال التالي على ما قلته أنت، لا على قائمة محفوظة.",
        "<b>الجزء الثاني:</b> تظهر لك بطاقة الموضوع على الشاشة، مثل «<bdi lang=\"en\" dir=\"ltr\">Describe a skill you learned that is useful in your daily life</bdi>». دقيقة للتحضير، ثم تتكلم حتى دقيقتين، ود. سارة توقفك عند انتهاء الوقت.",
        "<b>الجزء الثالث (٤–٥ دقائق):</b> نقاش أعمق مرتبط بموضوع البطاقة، مع أسئلة مثل «<bdi lang=\"en\" dir=\"ltr\">Why?</bdi>» و«<bdi lang=\"en\" dir=\"ltr\">Can you give an example?</bdi>» لتطيل إجابتك.",
        "كل ذلك في صفحة الآيلتس نفسها: تختار الاختبار الكامل (١١–١٤ دقيقة) أو جزءاً واحداً، وتبدأ المكالمة بدون أن تغادر الصفحة.",
      ]),
      ("تقدير درجتك في المعايير الأربعة", [
        "في النهاية تعطيك د. سارة تقديراً من ٠ إلى ٩ لكل معيار: الطلاقة والترابط، والمفردات، والقواعد، والنطق، مع سبب ومثال من كلامك أنت، ثم تقديراً عاماً ونصيحة واحدة للدرجة التالية.",
        "إذا سجّلت الدخول، تُحفظ درجاتك وتراها في «تقدّمي في الآيلتس»: آخر درجة، والفرق عن درجتك المستهدفة، وتطوّرك من اختبار لآخر.",
        "هذا <b>تقدير تدريبي</b> من الذكاء الاصطناعي وليس درجة آيلتس رسمية. وتقدير النطق انطباع من الصوت، وليس قياساً دقيقاً.",
      ]),
    ],
    "bullets_title": "ما ستجده في صفحة الآيلتس",
    "bullets": [
      "🎓 اختبار تجريبي كامل مع د. سارة، <b>الأول منه مجاني</b> لأصحاب الحسابات المجانية، ولا يُحسب من دقائقك اليومية.",
      "🗣️ تدريب على كل جزء لوحده: الجزء الأول، أو بطاقة الجزء الثاني، أو نقاش الجزء الثالث.",
      "📚 مدرّب المواضيع: ١٥ مجالاً (مثل العمل، والتقنية، والصحة، والسفر) لكل منها أسئلة، وبطاقات، ومفردات، وقوالب جمل، وأفكار لتطوير إجابتك.",
      "🔀 في كل اختبار مواضيع وأسئلة مختلفة، فلا تحفظ الإجابات بل تتعود على الكلام.",
      "📈 متابعة تقدّمك بدرجات حقيقية من اختباراتك أنت، بدون أرقام مختلقة.",
    ],
    "after": [
      ("نصائح لتستفيد من التدريب", [
        "تكلّم بجمل كاملة وأطل إجابتك: أعطِ سبباً ومثالاً، فالإجابات القصيرة جداً تخفض الدرجة.",
        "في الجزء الثاني استخدم دقيقة التحضير لكتابة كلمات قليلة لكل نقطة في البطاقة، لا جملاً كاملة.",
        "تدرّب على الأجزاء مع د. سارة، ثم خذ اختباراً كاملاً، وقارن تقديراتك ونصائحها من مرة لأخرى.",
      ]),
    ],
    "faq": [
      ("هل الاختبار التجريبي مجاني؟", "نعم، أول اختبار تجريبي كامل مجاني لكل حساب مجاني مؤكَّد البريد، ولا يُحسب من دقائقك اليومية، مع التقرير كاملاً. بعد ذلك تستطيع التدرب بدقائقك المجانية، أو الاشتراك في بريميوم بـ ٢٠ دقيقة يومياً للاختبارات الكاملة."),
      ("هل الدرجة التي تعطيها د. سارة رسمية؟", "لا. هي تقدير تدريبي من الذكاء الاصطناعي بناءً على ما سمعته في هذا الاختبار فقط، وقد تختلف عن درجتك في الاختبار الحقيقي. استخدمها لمعرفة نقاط ضعفك ومتابعة تحسّنك."),
      ("هل تساعدني بالعربي؟", "في التدريب نعم: إذا علقت أو طلبت، تشرح بجملة عربية قصيرة. أما في الاختبار التجريبي فبالإنجليزية فقط، مثل الاختبار الحقيقي."),
      ("هل نيلا ود. سارة تابعتان لاختبار IELTS؟", "لا. نيلا أداة تدريب مستقلة، وليست تابعة للمجلس الثقافي البريطاني أو IDP أو جامعة كامبريدج، ولا تمنح شهادات."),
      ("هل يصلح للآيلتس الأكاديمي والعام؟", "نعم. اختبار المحادثة (Speaking) واحد في الآيلتس الأكاديمي والعام، بنفس الأجزاء الثلاثة."),
    ] + COMMON_FAQ[1:2],
  },
]


UDEMY_CARD = '<section class="udemy" aria-labelledby="udemyH"><div class="ub" aria-hidden="true">📘</div><div><p class="uk">كورس فيديو على Udemy</p><h2 id="udemyH">الكورس الشامل للمبتدئين في اللغة الإنجليزية</h2><p>إتقان الإنجليزية بسهولة: القواعد، والمفردات، والجمل الجاهزة للاستخدام، بشرح عربي من صانع نيلا. يبدأ معك من الأساسيات، ويناسب من يريد منهجاً واضحاً بالفيديو إلى جانب التدريب على الكلام مع نيلا.</p><ul><li>🎬 ٤١ درساً · ١٠ ساعات</li><li>📅 ٦ أسابيع</li><li>📎 ٧٨ ملفاً للتحميل</li><li>🏅 شهادة إتمام</li></ul><a class="ubtn" href="https://www.udemy.com/course/mrmforenglish/" target="_blank" rel="noopener">شاهد الكورس على Udemy ↗</a><p class="un">يفتح موقع Udemy في نافذة جديدة. الكورس يُشترى من Udemy، وهو منفصل عن اشتراك نيلا.</p></div></section>'
UDEMY_PAGES = ("index.html", "english-for-beginners.html")

def esc(s):
    return html.escape(s, quote=True)


def page(p, all_pages):
    url = f"{SITE}/ar/{'' if p['file'] == 'index.html' else p['file']}"
    faq_ld = {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
        {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in p["faq"]]}
    app_ld = {"@context": "https://schema.org", "@type": "WebApplication", "name": "Nella · Speak English", "alternateName": "نيلا",
              "url": SITE + "/", "applicationCategory": "EducationalApplication", "operatingSystem": "Web browser", "inLanguage": ["en", "ar"],
              "offers": [{"@type": "Offer", "price": "0", "priceCurrency": "USD", "name": "Free"},
                         {"@type": "Offer", "price": "16.99", "priceCurrency": "USD", "name": "Premium (monthly)"}]}
    secs = "".join(f"<section class=\"blk\"><h2>{h}</h2>" + "".join(f"<p>{t}</p>" for t in ps) + "</section>" for h, ps in p["sections"])
    after = "".join(f"<section class=\"blk\"><h2>{h}</h2>" + "".join(f"<p>{t}</p>" for t in ps) + "</section>" for h, ps in p.get("after", []))
    bullets = "".join(f"<li>{b}</li>" for b in p["bullets"])
    faq = "".join(f"<details><summary>{esc(q)}</summary><p>{esc(a)}</p></details>" for q, a in p["faq"])
    others = "".join(f"<li><a href=\"{o['file'] if o['file'] != 'index.html' else './'}\">{esc(o['h1'])}</a></li>" for o in all_pages if o is not p)
    cta_t, cta_u = p["cta"]
    udemy = UDEMY_CARD if p["file"] in UDEMY_PAGES else ""
    hreflang = (f'<link rel="alternate" hreflang="ar" href="{SITE}/ar/">\n<link rel="alternate" hreflang="en" href="{SITE}/">\n<link rel="alternate" hreflang="x-default" href="{SITE}/">\n'
                if p["file"] == "index.html" else "")
    return f"""<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(p['title'])}</title>
<meta name="description" content="{esc(p['desc'])}">
<link rel="canonical" href="{url}">
{hreflang}<meta property="og:type" content="website">
<meta property="og:locale" content="ar_AR">
<meta property="og:site_name" content="Nella · نيلا">
<meta property="og:title" content="{esc(p['title'])}">
<meta property="og:description" content="{esc(p['desc'])}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{SITE}/icon-512.png">
<meta name="twitter:card" content="summary">
<link rel="icon" type="image/png" sizes="32x32" href="../favicon-32.png">
<link rel="icon" href="../favicon.ico" sizes="any">
<link rel="apple-touch-icon" href="../apple-touch-icon.png">
<meta name="theme-color" content="#0a1222">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@700;800&family=Inter:wght@400;600&family=Noto+Sans+Arabic:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="../styles.css?v=20270101c">
<style>
  body{{font-family:var(--arab);direction:rtl}}
  .nav nav{{display:flex;margin-left:0;margin-right:auto}}
  @media (max-width:760px){{.nav nav{{display:none}}.nav .btn{{margin-right:auto}}}}
  .nav .btn{{margin-left:0}}
  .ar-hero{{background:radial-gradient(900px 360px at 15% -10%,rgba(199,220,60,.16),transparent 60%),radial-gradient(800px 360px at 100% 0%,rgba(33,184,163,.2),transparent 60%),var(--night);color:#fff;padding:44px 0 56px}}
  .ar-hero h1{{color:#fff;font:800 clamp(28px,4.4vw,44px)/1.3 var(--arab);margin:12px 0 12px;max-width:820px}}
  .ar-hero p{{color:rgba(255,255,255,.8);font-size:18px;line-height:1.9;max-width:760px;margin:0 0 22px}}
  .ar-hero .btn{{min-height:52px;font:700 17px var(--arab);padding:0 26px}}
  .ar-hero .has-pic{{position:relative;padding-inline-end:260px}}
  .ar-hero .hero-pic{{position:absolute;inset-inline-end:10px;top:50%;transform:translateY(-50%);width:240px;height:240px}}
  @media (max-width:760px){{.ar-hero .has-pic{{padding-inline-end:20px}}.ar-hero .hero-pic{{position:static;transform:none;display:block;width:150px;height:150px;margin:0 auto 6px}}}}
  .ar-hero .free{{display:block;margin-top:12px;color:rgba(255,255,255,.7);font-size:14.5px}}
  .ar-main{{display:grid;gap:18px;padding:28px 20px 40px}}
  .blk,.lst,.faq,.more{{background:#fff;border:1px solid var(--line);border-radius:var(--r-lg);padding:22px 24px;box-shadow:var(--sh-1)}}
  .ar-main h2{{font:800 22px/1.5 var(--arab);color:var(--ink);margin:0 0 10px}}
  .ar-main p,.ar-main li{{font-size:16.5px;line-height:1.95;color:var(--text)}}
  .ar-main p{{margin:0 0 10px}}
  .lst ul,.more ul{{margin:0;padding:0 20px 0 0}}
  .lst li{{margin:4px 0}}
  .faq details{{border-top:1px solid var(--line);padding:12px 0}}
  .faq details:first-of-type{{border-top:0}}
  .faq summary{{cursor:pointer;font:700 17px var(--arab);color:var(--ink)}}
  .faq details p{{margin:8px 0 0}}
  .ar-cta{{text-align:center;background:var(--tealbg);border-radius:var(--r-lg);padding:26px 20px}}
  .ar-cta .btn{{min-height:50px;font:700 17px var(--arab);padding:0 26px}}
  .ar-cta p{{margin:10px 0 0;color:var(--muted);font-size:14.5px}}
  footer.site p{{font-family:var(--arab)}}
.udemy{{display:grid;grid-template-columns:auto 1fr;gap:22px;align-items:center;margin:8px 0 34px;padding:24px;border-radius:24px;background:linear-gradient(135deg,#1c1d1f,#2d2f31);color:#fff}}
.udemy .ub{{width:74px;height:74px;border-radius:20px;display:grid;place-items:center;font-size:38px;background:#a435f0}}
.udemy h2{{color:#fff;margin:0 0 4px;font-size:22px;line-height:1.35}}
.udemy .uk{{font:700 12px var(--arab);letter-spacing:.06em;text-transform:uppercase;color:#c0a3ff;margin:0 0 6px}}
.udemy p{{margin:0 0 10px;color:rgba(255,255,255,.82);line-height:1.6}}
.udemy ul{{list-style:none;padding:0;margin:0 0 14px;display:flex;flex-wrap:wrap;gap:8px}}
.udemy li{{color:#fff;border:0;margin:0;font:600 13px var(--arab);background:rgba(255,255,255,.1);border-radius:999px;padding:6px 12px}}
.udemy a.ubtn{{display:inline-flex;align-items:center;gap:8px;min-height:48px;padding:0 24px;border-radius:999px;background:#a435f0;color:#fff;text-decoration:none;font:800 15px var(--arab)}}
.udemy a.ubtn:hover{{background:#8710d8}}
.udemy a.ubtn:focus-visible{{outline:3px solid #fff;outline-offset:3px}}
.udemy .un{{font-size:12.5px;color:rgba(255,255,255,.55);margin:10px 0 0}}
@media (max-width:560px){{.udemy{{grid-template-columns:1fr;padding:20px}}.udemy .ub{{width:58px;height:58px;font-size:30px}}}}
</style>
<script type="application/ld+json">{json.dumps(app_ld, ensure_ascii=False)}</script>
<script type="application/ld+json">{json.dumps(faq_ld, ensure_ascii=False)}</script>
</head>
<body>
<header class="nav">
  <div class="w">
    <a class="brand" href="./" aria-label="نيلا، الصفحة العربية"><img src="../icon-192.png" alt="" width="38" height="38"><span>Nella<small>نيلا · تكلّم إنجليزي</small></span></a>
    <nav aria-label="الأقسام"><a href="../programs.html">البرامج</a><a href="../challenges.html">التحديات</a><a href="../plans.html">الخطط</a><a href="../" lang="en" hreflang="en">English</a></nav>
    <a class="btn btn-primary" href="{cta_u}">{p.get('nav_cta', 'تحدّث مع نيلا')}</a>
  </div>
</header>
<section class="ar-hero">
  <div class="w{' has-pic' if p.get('hero_img') else ''}">
    {f'<img class="hero-pic" src="{p["hero_img"]}" alt="{p.get("hero_alt", "")}" width="240" height="240">' if p.get('hero_img') else ''}
    <span class="eyebrow">{p.get('eyebrow', '🎙️ معلمة إنجليزي بالذكاء الاصطناعي')}</span>
    <h1>{p['h1']}</h1>
    <p>{p['lead']}</p>
    <a class="btn btn-primary" href="{cta_u}">{cta_t}</a>
    <span class="free">{FACTS_FREE}</span>
  </div>
</section>
<main class="w ar-main">
{secs}
<section class="lst"><h2>{p['bullets_title']}</h2><ul>{bullets}</ul></section>
{after}
<section class="faq"><h2>أسئلة شائعة</h2>{faq}</section>
{udemy}
<section class="ar-cta"><a class="btn btn-primary" href="{cta_u}">{cta_t}</a><p>بدون تطبيق، من المتصفح مباشرة. وللتدريب أكثر: <a href="../plans.html">اشتراك بريميوم</a> بـ ٢٠ دقيقة يومياً.</p></section>
<section class="more"><h2>صفحات أخرى قد تهمك</h2><ul>{others}</ul></section>
</main>
<footer class="site">
  <div class="w">
    <div><p><b>نيلا · Nella</b></p><p>معلمة محادثة إنجليزية بالذكاء الاصطناعي، لكل المستويات من A1 إلى C1.</p></div>
    <div><p><a href="../programs.html">البرامج</a> · <a href="../challenges.html">التحديات</a> · <a href="../plans.html">الخطط والأسعار</a> · <a href="../contact.html">التواصل والمساعدة</a> · <a href="../privacy.html">الخصوصية</a> · <a href="../terms.html">الشروط</a> · <a href="../refund.html">الاسترجاع</a></p></div>
    <p class="legal">عند بدء مكالمة، يُعالَج صوتك والمحادثة بواسطة Google (Gemini) لتشغيل الخدمة.</p>
  </div>
</footer>
<script src="../menu.js?v=20270102a" defer></script>
</body>
</html>
"""


def main():
    OUT.mkdir(exist_ok=True)
    for p in PAGES:
        (OUT / p["file"]).write_text(page(p, PAGES), encoding="utf-8")
    public = ["", "programs.html", "contact.html", "privacy.html", "terms.html", "refund.html"]
    urls = [f"{SITE}/{u}" for u in public] + [f"{SITE}/ar/{'' if p['file'] == 'index.html' else p['file']}" for p in PAGES]
    (ROOT / "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "".join(f"  <url><loc>{u}</loc></url>\n" for u in urls) + "</urlset>\n", encoding="utf-8")
    print("built", len(PAGES), "pages,", len(urls), "sitemap urls")


if __name__ == "__main__":
    main()
