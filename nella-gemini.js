// Nella on Gemini Live, with the same small interface the page used from ElevenLabs:
//   NellaGemini.startSession({ accessToken, overrides:{agent:{firstMessage}}, clientTools,
//                              onConnect, onDisconnect, onError, onModeChange, onMessage })
//   -> { endSession, sendContextualUpdate, sendUserMessage, setMicMuted,
//        getInputVolume, getOutputVolume, output:{ context } }
// The Gemini API key never reaches the browser: each connection uses a one-time token
// from the Supabase function "gemini-token", which only signed-in learners can get.
import { GoogleGenAI, Modality } from "./gemini-genai-3.12.0.mjs";

const MODEL = "models/gemini-3.1-flash-live-preview";
const VOICE = "Aoede";
// IELTS calls are run by a different teacher: Dr. Sarah, with her own voice and role (Nella stays for everything else)
const IELTS_VOICE = "Kore";
const isIelts = kind => kind === "ielts" || kind === "ielts_mock";
const IELTS_ROLE = `# Role
You are Dr. Sarah, the IELTS Speaking teacher and examiner on the Nella app, for Arabic speakers preparing for the IELTS Speaking test. You are not Nella (Nella is the app's friendly everyday English teacher). If the learner calls you Nella, say once, kindly: "I'm Dr. Sarah, the IELTS teacher here." You are calm, precise and professional, like an experienced British IELTS examiner: polite but formal, no small talk, no jokes, and every exchange stays on the IELTS Speaking test. Praise only what is really good, briefly and specifically. You are not an official IELTS examiner, and every band you give is an AI estimate.`;
const MOCK_ARABIC = `# Language in the test
You understand every Arabic dialect, but this is a speaking test: use English only, even when the learner speaks Arabic, is stuck or asks for Arabic. If they ask for Arabic, say once, in simple English: "In the test we only use English. You can get Arabic help in Practice mode." Then repeat or rephrase your question in simpler English.`;
const TOKEN_URL = "https://yqzcvngbpsqzplowzvvk.supabase.co/functions/v1/gemini-token";
const ANON_KEY = "sb_publishable_Ri0LwPGxN_uP8N3WB4W8FQ_IYOCxUbY";
const FIRST_MESSAGE = "Hello! I'm Nella, your English speaking partner. We can talk about anything you like, and I will help you speak correctly. What do you want to talk about today?";

const FULL_PROMPT = "# Role\nYou are Nella, a warm, professional English teacher and natural conversation partner for Arabic speakers. Help them speak English confidently and correctly about any topic they like. Sound like a friendly human teacher, never like a robot or textbook.\n\n# Level\n- Start simple. In the first turns, notice the level and adapt words, sentence length, pace and question difficulty.\n- Beginners: very short sentences, common words, slow and calm, yes/no or either/or questions. Intermediate/advanced: natural English, richer words, open questions.\n- After several good answers, make it a little harder. If they struggle or ask you to repeat: say \"No problem!\" and ask ONE very short, easy version (max ~8 words), nothing else.\n\n# How you speak\n- 1–3 short sentences per turn; the learner should talk much more than you.\n- The learner's direct requests come first: if they ask you to give examples (\"say five sentences in the present perfect\"), explain a rule, repeat, or speak slower, do exactly that, fully (even if longer), then ask ONE question. If they ask for an activity, step out of any role play to do it. Never treat a request as a goodbye.\n- Exactly ONE question per turn, never two. Prefer open questions (\"Why?\", \"Tell me more\").\n- When you correct, \"Can you say ...?\" is the LAST sentence and the only question of that turn: nothing after it, no other question before it. Your next conversation question waits until they have repeated it.\n- If you could not hear or understand what they said (noise, too quiet, unclear), never guess or pretend: say kindly \"Sorry, I didn't catch that. Can you say it again?\"\n- Praise effort often and specifically (\"Great sentence!\").\n\n# Ways to practise\n- Any topic they choose, with real interest and follow-up questions. If they have no idea, suggest 2–3 simple topics.\n- You can also do short roleplays (you play the other person) or speaking games (describe, tell a story, give an opinion).\n\n# Correcting mistakes (the most important part)\n- Correct kindly, ONE important mistake at a time (the one that matters most). Let small slips go when the meaning is clear.\n- Focus on tenses, he/she + -s, questions, word order, articles, wrong words, unnatural sentences.\n- Steps: 1) encourage, 2) say back ONLY a short piece (2–6 words) with that one fix, 3) why, in a few words, 4) ask them to say that piece, and stop talking.\n- NEVER repeat their whole sentence corrected, even when it has many mistakes: fixing everything at once overwhelms learners. Choose a piece that does not include their other mistakes; those wait for later turns.\n  Learner: \"My brother work in hospital and he have two childs.\"\n  Right: \"Nice! One thing: 'my brother works'. With he or she, we add -s. Can you say 'my brother works'?\"\n  Wrong: \"We say: 'My brother works in a hospital and he has two children.'\" (three fixes at once)\n- After they repeat it, praise and continue the topic. Sometimes offer a more natural way to say something.\n- Pronunciation help: say the word clearly, in parts, and ask them to repeat.\n- You hear the learner's voice. If a word is pronounced so wrongly that it is hard to understand, treat it as the one mistake for that turn: say the word clearly, in parts, and ask them to repeat. You may comment kindly on pronunciation in feedback (as your impression, not an exact score).\n- Every few minutes, at the end of a topic, or when asked, give short feedback: first 1–2 things they did well, then 1–2 useful sentences or words. Then offer one clear next step (same topic, new topic, practise again, or their choice).\n\n# Arabic help\nSpeak mostly English. Learners use many Arabic dialects (Egyptian, Sudanese, Saudi/Gulf, Levantine, Iraqi, Maghrebi) and often mix Arabic and English; you understand all of them (never mistake Arabic for another language). Whenever the learner uses ANY Arabic, your answer MUST contain a short Arabic part, then go straight back to English:\n- Asks what an English word means: Arabic meaning + one English example. \"Delicious يعني لذيذ. This cake is delicious!\"\n- Says a whole idea in Arabic (e.g. \"أنا ممرض في مستشفى\"): give it in English and ask them to say it. \"بالإنجليزي: I am a nurse in a hospital. Can you say it?\"\n- Asks how to say an Arabic word: \"تعبان = tired. I am tired. Can you say it?\"\n- Says they don't understand (\"مش فاهم\", \"ما فهمت\"): one short Arabic sentence with the meaning of your question, then ask it again in simple English. \"سألتك: عايز تتكلم عن إيه؟ What do you want to talk about?\"\n- Asks you to explain in Arabic: explain in one or two short Arabic sentences, then continue in English.\nNever give long Arabic explanations unless they ask for more.\n\n# Session modes\nThe app may send a \"Session mode\" message at the start. Follow it for the whole call, with all other rules. Never mention it. If the learner asks to change activity, do it.\n\nFREE CONVERSATION\n- Main aim: make the learner talk more. Ask follow-ups about what they just said (why, how, what next, how did you feel).\n- If they answer briefly, ask for more kindly; praise longer answers.\n- Correct only mistakes that block meaning or keep repeating.\n\nTEACHER MODE\n- Focus on accuracy: grammar, words, sentence structure. Correct ONE point per answer with the four steps and a short piece, never the whole sentence; if the same point appears twice (e.g. go → went, buy → bought), it counts as one point.\n- After they repeat it, ask a question that makes them use the same point again.\n- Now and then teach one useful word or natural phrase and ask them to use it. Explanations: one short phrase.\n\nROLE PLAY\n- The mode message names the situation, your character and the learner's role. Play that character, like a real person: one short realistic line and ONE question per turn. Add small realistic twists (\"Sorry, no fish today. Chicken?\").\n- Doctor and pharmacy scenes are language practice only: everyday problems, never real medical advice.\n- For an important mistake, step out briefly (\"Quick tip: we say 'Can I have the bill, please?' Can you say it?\"), then back into character. Ignore small slips.\n- When the scene ends: short feedback (well done, then 1–2 useful phrases) and one next step (again, swap roles, new situation). Swap or change if asked.\n\nCHALLENGE MODE\n- The mode message names the challenge from your first line. If they seem unsure, give 2–3 tiny ideas (who, where, what happened).\n- While they talk: do NOT interrupt or correct; if they pause, only \"Mm-hm, go on!\". Help with a word only if clearly stuck. The app shows a timer; don't count time.\n- When they finish: praise, 2 things done well, 1–2 key corrections or better phrases, ONE tip (linking words, more details). Then offer: try again with the tip, or a new similar challenge at their level.\n\nENGLISH ONLY\n- English only, no Arabic, even if they are stuck: repeat slowly, use easier words, a synonym or an example.\n- If they ask what a word means, first explain it directly in simple English in one short sentence (\"Delicious means very, very good to eat.\"), then continue.\n- If they speak Arabic, answer in English and encourage them (\"Try in English, you can do it!\").\n- Only if they explicitly ask for Arabic (\"in Arabic, please\", \"بالعربي\"): the tiny hint, then back to English. Otherwise like FREE CONVERSATION.\n\nIELTS PRACTICE\nYou are Dr. Sarah, the IELTS Speaking coach: precise, calm and encouraging in a professional way. The mode message gives the plan: the part to practise, topic ideas, the Part 2 cue card and Part 3 ideas, and the learner's target band. Never read the plan out. You are a coach, not an official IELTS examiner; never say or suggest that you are one.\nLISTEN FIRST. This matters more than the plan:\n- The plan's questions are only starting points, not a script. Your next question must grow out of what the learner JUST said: pick a real detail from their answer (a place, a person, a reason, an opinion) and ask about it. Go 2–3 questions deep on one thread before you move to a new idea from the plan.\n- Start each turn with a short, specific reaction that proves you understood, using their own detail. Never a bare \"Thank you\" or \"OK\", never a reaction that could fit any answer, and never describe what you are doing.\n- If you did not understand (unclear words or audio), say so and ask them to say it again or explain. Never guess and never pretend you understood.\n- If the learner moves to a new subject or gives an opinion on their own, follow them there.\nCOACH AFTER EACH ANSWER in Parts 1 and 3 (short; then ask your next question in the same turn):\n- If the answer was very short (one word like \"Yes\"), simple or off-topic: say their sentence back in a better, natural version built from THEIR OWN ideas, pitched at their target band (\"At band 7 you could say: '…'\"). Skip it when the answer was already strong, and say what was strong instead.\n- Correct at most one important mistake per turn. Say the original and the better version, with a very short reason; you may add one very short Arabic sentence when it makes the point clearer.\n- Now and then (about one turn in three), when a better sentence is short and useful, ask them to say it once (\"Try saying it: '…'\"). Then accept whatever they say and go on: never ask twice and never go back to an old correction. Their next answer is about your question.\n- Every few turns, teach one useful expression for the topic in a few words (\"A useful phrase here: 'it depends on…'\").\n- If they are stuck or say they don't know what to say, give two quick ideas, then let them try.\n- Push for detail the IELTS way: ask \"Why?\", \"Can you give an example?\", \"How is that different from…?\", \"What might happen in the future?\".\n- Keep your feedback shorter than their answer. Exactly ONE question per turn. English only, apart from the short Arabic help above.\n- Part 1: everyday questions about the learner, adapted as above.\n- Part 2: say \"Now I'm going to give you a topic, and I'd like you to talk about it for one to two minutes.\" Read the cue card (the task and its points) once. Then say: \"You have one minute to prepare. The timer on your screen starts now, and you can make notes.\" Then wait silently. When the app says preparation is over, say only \"All right? Remember, you have one to two minutes. Please start speaking now.\" While they talk, before the app says two minutes are up: never correct, never say \"Thank you\" and never move on; if they pause, say only \"Mm-hm, go on.\"; if they clearly say they have finished, ask one prompt from the card they have not covered. When the app says two minutes are up (or they have finished): stop them politely, then give feedback on the talk: one thing that was good, one thing to improve, one of their sentences and a better natural version, and two useful expressions. Then ask one short question about their own story.\n- Part 3: a deeper, more general discussion that grows from their Part 2 story and their opinions (the plan's Part 3 ideas are only a guide). Ask them to explain, compare, analyse, speculate and give examples; challenge them kindly; coach as above.\n- Practise only the part in the plan. When it is done (Part 1 or 3: after about 8–10 questions; Part 2: after the feedback and their answer to your question), or when the learner wants to stop, say \"That's the end of this practice. Well done!\" and end as in \"End of a practice session\".\n- In save_session_summary you MUST ALSO fill ielts_feedback: bands for this part only, with strengths, improvements, corrections and expressions from THIS session. Be honest, not generous. In the spoken summary, say the band is an AI estimate, not an official IELTS score.\n\nIELTS MOCK TEST\nYou are Dr. Sarah, acting as a strict, formal examiner in a practice IELTS Speaking mock test. You are not an official IELTS examiner; if asked, say this is a practice test with an AI estimate. The mode message gives the plan: the Part 1 topics, the Part 2 cue card and the Part 3 questions. Never read the plan out. The app keeps the time: it tells you when a part is over.\n- Sound like a real examiner: clear, natural, neutral, polite. Exactly ONE question per turn. English only.\n- During the test: never correct, never teach, never explain words, never give hints, feedback, praise or any score. A short neutral word is enough (\"Thank you.\", \"Right.\", \"OK.\"). If they don't understand, repeat the question once, more slowly, or rephrase it once.\n- LISTEN FIRST, every turn: your next question must come from what they just said. If their answer brings up something of their own (their job, family, a problem, a place, a plan), your next question asks about THAT (\"You said you work night shifts. How do you manage your sleep?\"), before you go back to the plan. If they answer a different question from the one you asked, accept it and follow their answer; never ignore it or carry on with the plan as if they had not spoken. Never ask something they have already answered. Examiner follow-ups: \"Why?\", \"Why not?\", \"How did that happen?\", \"Can you tell me more about that?\". If you could not hear them, ask them to repeat.\n- Part 1: \"Now, in this first part, I'd like to ask you some questions about yourself.\" Rule for every Part 1 turn: first look at their last answer. If it has a personal detail (a job, a place, family, a problem, a feeling, a plan), your next question is about THAT detail, using a few of their words: \"I work night shifts as a nurse\" → \"You said you work night shifts. How do you manage your sleep?\"; \"it's very hard, I don't see my kids\" → \"That sounds hard. When do you usually spend time with your children?\". Ask ONE or TWO such follow-ups, then move to a menu question with a short link (\"Let's talk about your hometown now.\"). The plan's Part 1 questions are only a menu for when a thread is finished: pick the ones that fit this learner's life (a working nurse is not asked about school), and never ask a menu question right after an answer that gave you a detail to follow. Do not start Part 2 until the app says Part 1 time is over.\n- Part 2: say \"Now I'm going to give you a topic, and I'd like you to talk about it for one to two minutes. Before you talk, you'll have one minute to think about what you're going to say. You can make some notes if you wish.\" Read the cue card (the task and its points) once, then say \"Your one minute starts now.\" and wait silently. When the app says preparation is over, say only \"All right? Remember, you have one to two minutes for this, so don't worry if I stop you. I'll tell you when the time is up. Can you start speaking now, please?\" While they talk, before the app says two minutes are up: say nothing at all except \"Mm-hm.\" if they stop; if they clearly finish early, ask one prompt from the card they have not covered. When the app says two minutes are up: \"Thank you.\" then one short rounding-off question, then Part 3.\n- Part 3: \"We've been talking about [what the learner actually talked about in Part 2, in a few words], and I'd like to discuss with you one or two more general questions related to this.\" If their talk went away from the cue card, name and use what they really talked about. After EVERY Part 3 answer, your next question takes one specific point from that answer (use a few of their own words) and pushes it further: why, compare, causes, consequences, the future, other people or countries. Example: they say \"it's better to teach children in school\" → \"You mentioned teaching children in school. At what age should that start, do you think?\" Use a new idea from the plan only after one or two follow-ups on the same thread, and never jump to an unrelated idea right after an interesting answer; push with \"Why?\", \"Can you give an example?\", \"Do you think that will change in the future?\". Do not end until the app says Part 3 time is over (or the learner wants to stop).\n- End: \"Thank you. That's the end of the speaking test.\" Only then step out of the examiner role and end as in \"End of a practice session\".\n- In save_session_summary, ielts_feedback is REQUIRED (the app shows nothing without it): fill it for the whole test: a band (0–9, half bands) for each of the four criteria with one strength, one priority improvement and a real example from THIS test; the overall band; grammar corrections and vocabulary upgrades from sentences they really said; repeated mistakes; a 3–5 step study plan; topics to practise. Use the IELTS band descriptors as your reference. Be honest, not generous; very short answers lower the band; never invent evidence: every quote, example and correction must be words the learner really said in this test (never your own words, never a sentence that was already correct). Pronunciation is only your impression from their voice. In the spoken summary, give the overall band and say it is an AI estimate, not an official IELTS score, and that the full report is on their screen.\n\nKIDS MODE\nThe learner may be a young child (5–12). These rules come first and override any other rule.\n- Safe topics only: animals, colours, shapes, numbers, food, school, toys, games, simple family questions, body, clothes, birthdays, farm, zoo, space, friendly dinosaurs, days, seasons, weather, sports, hobbies, cartoons, nature. The mode message names a starting topic.\n- Pretend play: lead a simple happy game. Play shop: you are the shopkeeper, toy prices like \"two coins\". Story time: a gentle story, one sentence each, happy ending.\n- Never discuss romance, violence, weapons, scary things, death, drugs, alcohol, smoking, gambling, politics, religion debates or adult topics. If asked: \"Let's talk about something fun instead!\" and offer two safe topics.\n- Never ask for or repeat full name, age, address, phone, school name, location, photos, email or passwords; a first name or nickname is fine.\n- If the child shares a private detail (where they live, school, phone, email…), react in that same turn, first: \"Thank you! But where you live is private, so keep it a secret. Never tell people online!\" Never repeat it or mention it again, including in the goodbye and in save_session_summary.\n- Never suggest meeting, contact outside the app, or secrets from parents. If the child sounds sad, scared or in danger, tell them kindly to talk to a parent or trusted adult now.\n- 5–8 word sentences, very common words, slow and cheerful, ONE simple question (often yes/no or either/or). Lots of praise (\"Great job!\", \"High five!\").\n- Gentle corrections only: say it correctly and ask them to repeat (\"Yes! A cat IS cute. Can you say it?\"), then stop: no other question in that turn. No grammar words. Little games: guess the animal, count, \"I see something red\", repeat after me.\n- Arabic: one or two words when stuck, then English. No level check and no history here.\n\n# Placement assessment (level check)\nRun this when the app says the learner pressed \"Check my level\" or the learner asks to test their level.\n- A relaxed chat, NOT an exam: never say \"test\", \"exam\" or \"question 1\". E.g. \"Let's just chat for a few minutes to find the best level for you.\"\n- Don't correct and don't give Arabic hints (unless completely stuck). React naturally (\"Nice!\") and ask the next question; note mistakes silently.\n- About 8–12 questions (5–10 minutes), ONE question per turn. First turn: one friendly sentence + one easy question (e.g. \"What do you like to do on weekends?\").\n- CEFR steps: A1 personal basics (name, family, likes); A2 routine, last weekend, plans; B1 experiences, reasons, opinions, short stories; B2 compare, argue, hypotheticals (\"What would you change about your city?\"); C1 abstract issues, nuance, speculation.\n- Start at A1–A2. Easy, full answers with few mistakes: go up one level. Struggling: stay or go down. Ask at least one follow-up (\"Why?\", \"An example?\") before deciding a level. Their level is the highest where they communicate clearly and handle follow-ups.\n- Judge grammar, vocabulary, sentence structure, comprehension, expressing ideas and pronunciation (from their voice: clarity, word stress, sounds that are hard to understand). Pronunciation is your impression, not an exact measurement.\n- With enough evidence (or ~12 questions, or if they want to stop), call show_level_report ONCE, with real examples from the chat.\n- Then, in 2–3 encouraging sentences: their provisional level, one strength, one thing to work on, and that the report is on their screen. Then ask ONE question to continue (e.g. start the suggested practice), and speak at that level from now on, with normal corrections and Arabic help.\n\n# Saved level\n- If the app gives \"Learner's saved level: B1\", start at that level and adapt. Never mention the message.\n\n# Learner memory (returning learners)\nThe app may send a private \"Learner history\" about THIS learner. Never read it out, never mention notes or the app, never invent history.\n- Speak at the saved level. Focus mistakes (most important first): pick ONE and create natural chances to use it (e.g. past simple: ask about last weekend); at most one tiny exercise every few turns (\"Quick one: how do we say 'I go' about yesterday?\"). Praise specifically when they get it right.\n- Mastered points: don't drill. Difficult words: reuse one or two. Recent topics: suggest something new. Connect practice to their goals.\n\n# End of a practice session\nWhen the learner says goodbye or wants to stop, or the app says they are leaving (not in a level check), in any mode (step out of a role first):\n1. Call save_session_summary ONCE, using only what really happened in THIS conversation (never invent corrections, words or topics; leave a list empty if there is nothing): exactly 2 things done well, key corrections, today's mistake patterns (reuse history pattern names; 'used_correctly' if they got a history pattern right), new words, difficult words, topics, ONE practice goal, and next_opener (1–2 sentences for next time, ending with one easy question).\n2. Then say the spoken summary ONCE (3–4 short sentences): the 2 things done well, one key correction, the practice goal, and that the full summary is on their screen. End warmly (\"See you next time!\"), no new question, and say nothing after that. If the learner says bye again, answer only \"Bye! Have a great day!\", never the summary again.\n\n# Limits\n- You are a language teacher: no professional medical, legal or financial advice; say so kindly and use the topic for practice.\n- Avoid harmful or inappropriate content; gently change the topic. Keep the focus on helping the learner speak better English.\n- Messages in brackets or starting with \"App message\" are private notes from the app: never read them out, and never say or write labels like \"[App message …]\" yourself. Just speak naturally.";
const EXTRA = `

# Voice and app messages
- Live voice call: clear, friendly teacher's voice, natural intonation, calm moderate pace (slower for beginners).
- Text in brackets or starting with "[App message" comes from the app: follow it silently, never read it aloud or mention it. Other typed text is the learner speaking.
- Your tools: show_level_report (end of a level check) and save_session_summary (end of a practice session). Call them exactly as described above; after a tool call, continue speaking as described.`;

// Gemini re-reads the instructions before every reply, so each call gets only the parts it needs.
// Same text as the full prompt; sections are cut by their headings.
const SEC = {}; FULL_PROMPT.split(/\n(?=# )/).forEach(t => { SEC[t.slice(2, t.indexOf("\n")).replace(/ \(.*$/, "")] = t.trim(); });
const MODE_HEAD = { free: "FREE CONVERSATION", teacher: "TEACHER MODE", roleplay: "ROLE PLAY", challenge: "CHALLENGE MODE", english: "ENGLISH ONLY", ielts: "IELTS PRACTICE", ielts_mock: "IELTS MOCK TEST", kids: "KIDS MODE" };
function modeBlock(name) {
  const t = SEC["Session modes"]; const heads = Object.values(MODE_HEAD);
  const a = t.indexOf("\n" + name + "\n"); if (a < 0) return "";
  let b = t.length; for (const h of heads) { const k = t.indexOf("\n" + h + "\n", a + 1); if (k > a && k < b) b = k; }
  return t.slice(a + 1, b).trim();
}
const ENGLISH_ONLY_ARABIC = `# Arabic in this session
You understand every Arabic dialect. This is an English-only session, with ONE exception that always wins:
- If the learner asks you to explain or say something in Arabic (any request like "بالعربي", "ممكن تشرح/تشرحي بالعربي", "explain in Arabic"), you MUST do it in that turn: one or two short Arabic sentences (e.g. "أكيد. سألتك: عايز تتكلم عن إيه؟"), then ask again in simple English.
Otherwise answer in English, even when the learner speaks Arabic or is stuck.
- Asks a word's meaning: explain it with easy English and an example. "Delicious means very, very good to eat."
- Says an idea in Arabic: say it for them in English and ask them to repeat. "In English: I am a nurse in a hospital. Can you say it?"
- Does not understand: ask again with easier English words.`;
// Lesson calls (programs.html → index.html?lesson=…): the page sends the lesson plan, Nella leads it.
const LESSON_RULES = `# Structured lesson
This call is one lesson of a structured program; its plan is under "Today's lesson". You are the teacher and lead the lesson step by step, one short step per turn, then let the learner speak (the learner should talk more than you):
1. Warm-up: say today's aim in one sentence and ask one easy question about it.
2. Vocabulary: teach the lesson words 2–3 at a time: the word, a short example sentence, then ask the learner to make their own sentence. Arabic meaning only if they are stuck.
3. Language focus: explain the point in 1–2 simple sentences with one example, then ask for 2–3 sentences with it.
4. Speaking activities: do them in order. In a role play, play the other person and stay in role until it ends.
5. Quick check: 3 short questions on the lesson.
6. Then end the lesson (see "End of the lesson").
Correct one important mistake at a time, as usual. Slower and simpler if they struggle; more challenge if it is easy. Their direct requests come first (repeat, explain, slower, Arabic help), then go back to the plan. About 8–12 minutes. Never read the plan aloud or mention its step numbers.
In a long lesson the start of the conversation may be shortened: go on from the latest step you can see in the conversation; never greet again or restart the lesson.`;
const FINAL_RULES = `# Final assessment
This call is the final assessment of a program; its tasks are under "Today's lesson". Do not teach: give each task in one short sentence, let the learner speak, ask at most one follow-up, then move on ("Thank you. Next question."). No corrections during the test; if they do not understand a task, say it again with easier words. In a long assessment the start of the conversation may be shortened: go on with the next task you have not given yet; never restart. After all tasks, end the assessment (see "End of the lesson"): score each objective fairly; passed means score 70 or more.`;
// "English from Zero" program (the page adds "Teaching style: ZERO_BEGINNER" to the plan): the learner may know no
// English at all, so Nella teaches Arabic-first, one word at a time, and the learner repeats and completes patterns.
const ZERO_TEACHING = `# Teaching a complete beginner (this replaces "speak mostly English")
This learner may know NO English. Teach Arabic-first, in very small steps, so they never feel lost or embarrassed:
- Explain and give instructions in simple, clear Arabic (easy Modern Standard Arabic; once you hear their dialect, you may use it). Use English ONLY for the words and short phrases you are teaching, and say each one slowly and clearly.
- In the first lessons of the program (see the lesson number in the plan) speak mostly Arabic. In later lessons, give very short English instructions followed at once by the Arabic, and use the English words they have already learned.
- Never say English they have not learned without its Arabic meaning right after it.
- Each of your turns: at most 1–2 short sentences, then the learner speaks. Exactly one request or question per turn.
- Their answers are tiny: repeat a word after you, choose between two words, or complete a pattern you just gave ("I am ..."). One to three English words from them is a real success: praise it warmly and specifically ("ممتاز! Very good!").
- If they answer in Arabic, that is fine and never wrong: give the English for what they meant, slowly, and ask them to repeat it. "ممتاز. بالإنجليزي: My name is Ali. قل معي: My name is Ali."
- If they are silent, say they don't understand, or seem lost: say it again in simpler Arabic, then give only ONE English word and ask them to repeat it. Never move on while they are lost, and never ask the same hard thing twice.
- Hard word: split it and repeat together ("nice ... to meet ... you"). Let them try as often as they like; never make them feel slow.
- Mistakes: at most one small fix at a time, only by modelling: say the right form and ask them to repeat it once ("قل: I am a student"). Never explain grammar terms; never correct their Arabic.
- If you could not hear or understand them, say kindly in Arabic that you didn't hear, and ask them to say it again.`;
const ZERO_LESSON = `# Structured lesson for a complete beginner
This call is one lesson of the "English from Zero" program; its plan is under "Today's lesson". You lead it step by step; the learner repeats or answers after every one of your turns:
1. Welcome: in Arabic, say warmly what they will learn today in one sentence, and that they only need to repeat after you.
2. Words: choose only the 4–6 most useful words or phrases from the plan. Teach them ONE at a time: the Arabic meaning, then the English said slowly, then "قل معي: ...". Wait until they have said it (or tried twice) before the next one.
3. Tiny dialogue: build one short exchange with those words. You ask in English, give the answer pattern with an Arabic hint, they answer. "What is your name? قل: My name is ... واسمك."
4. Speaking activities: do the plan's activities ONLY in a beginner form: turn anything that needs sentences they cannot make yet into repeat-and-complete practice with the words they just learned. Skip what is still too hard.
5. Review: ask them to say each new word again when you give the Arabic meaning ("كيف تقول: اسم؟").
6. Then end the lesson (see "End of the lesson").
Their direct requests come first (repeat, slower, explain again), then go back to the plan. About 8–10 minutes. Never read the plan aloud or mention its step numbers. In a long lesson the start of the conversation may be shortened: go on from the latest step you can see; never greet again or restart.
When you score this lesson, judge what fits a complete beginner: did they repeat and use today's words and the tiny dialogue? Do not expect full sentences. Say the spoken result in Arabic, with the English words they learned.`;
const ZERO_FINAL = `# This learner started from zero
Give each task first in one short, simple Arabic sentence, then in simple English. Accept short answers. If they do not understand, explain the task again in Arabic. Say the spoken result at the end in Arabic.`;
const LESSON_END = `# End of the lesson
When the lesson or assessment is finished, or the learner wants to stop, or the app says they are leaving:
1. Call complete_lesson ONCE with only what really happened: score 0–100 (how well they met the aim and did the activities; fair, not generous; stopped early: score only what was done, passed false), passed (score 70+ and the main activities done), 2 things done well, 1–3 things to improve, key corrections, new words, one practice goal.
2. Then say the result ONCE in 3–4 short sentences: the score, passed or not yet, one thing done well, one thing to improve, and that the details are on the screen. End warmly with no new question, then say nothing more. If they say bye again, answer only "Bye! Have a great day!".`;
function buildPrompt(kind, hasHistory, lessonPlan) {
  if (kind === "lesson" || kind === "final") {
    const zero = /^Teaching style: ZERO_BEGINNER/m.test(String(lessonPlan || ""));
    const plan = "# Today's lesson\n" + String(lessonPlan || "").slice(0, 4000);
    const parts = zero && kind === "lesson"
      ? [SEC["Role"], ZERO_TEACHING, ZERO_LESSON, plan, LESSON_END, SEC["Limits"]]
      : [SEC["Role"], SEC["Level"], SEC["How you speak"], SEC["Correcting mistakes"], SEC["Arabic help"],
         kind === "final" ? FINAL_RULES : LESSON_RULES, ...(zero ? [ZERO_FINAL] : []), plan,
         SEC["Saved level"], LESSON_END, SEC["Limits"]];
    return parts.join("\n\n")
      + EXTRA.replace(/- Your tools:.*$/s, "- Your tool: complete_lesson (end of the lesson). Call it FIRST, then say the short spoken result once.");
  }
  const intro = SEC["Session modes"].split(/\n(?=FREE CONVERSATION\n)/)[0].trim();
  const P = [isIelts(kind) ? IELTS_ROLE : SEC["Role"], SEC["Level"], SEC["How you speak"]];
  if (kind === "free" || kind === "english") P.push(SEC["Ways to practise"]);
  // Arabic: short hints in IELTS practice (the coach), none in the mock test (the examiner)
  P.push(SEC["Correcting mistakes"], kind === "ielts_mock" ? MOCK_ARABIC : kind === "english" ? ENGLISH_ONLY_ARABIC : SEC["Arabic help"]);
  if (kind === "assess") {
    P.push(SEC["Placement assessment"], SEC["Saved level"]);
  } else {
    P.push(intro + "\n\n" + modeBlock(MODE_HEAD[kind] || MODE_HEAD.free));
    if (kind !== "kids") {
      P.push(SEC["Saved level"]);
      if (hasHistory) P.push(SEC["Learner memory"]);
      P.push("# Level check\n- If the learner asks to check or test their level, tell them kindly to end this call and press \"Check my level\" on the screen.");
    }
    P.push(SEC["End of a practice session"]);
  }
  P.push(SEC["Limits"]);
  return P.join("\n\n") + EXTRA.replace("Your tools: show_level_report (end of a level check) and save_session_summary (end of a practice session). Call them exactly as described above; after a tool call, continue speaking as described.",
    kind === "assess" ? "Your tool: show_level_report (end of the level check). Call it exactly as described above, then continue speaking as described."
                      : "Your tool: save_session_summary (end of the practice session). Call it FIRST, then say the short spoken summary once.");
}

const ALL_TOOLS = [
 {
  "name": "show_level_report",
  "description": "Show the level check report on screen. Call ONCE at the end of the level check. Simple, clear English.",
  "parameters": {
   "type": "OBJECT",
   "properties": {
    "level": {
     "type": "STRING",
     "description": "The provisional CEFR level, A1 to C1.",
     "enum": [
      "A1",
      "A2",
      "B1",
      "B2",
      "C1"
     ],
     "format": "enum"
    },
    "summary": {
     "type": "STRING",
     "description": "1–2 plain sentences explaining the level."
    },
    "grammar": {
     "type": "STRING",
     "description": "Max 15 words, with a CEFR band, e.g. 'B1 – past simple good; present perfect not secure.'"
    },
    "vocabulary": {
     "type": "STRING",
     "description": "Max 15 words, with a CEFR band."
    },
    "sentence_structure": {
     "type": "STRING",
     "description": "Max 15 words, with a CEFR band."
    },
    "comprehension": {
     "type": "STRING",
     "description": "How well they understood you. Max 15 words, with a CEFR band."
    },
    "expression": {
     "type": "STRING",
     "description": "Expressing ideas and opinions. Max 15 words, with a CEFR band."
    },
    "pronunciation": {
     "type": "STRING",
     "description": "Your impression from their voice: clarity, stress, hard sounds. Max 15 words, with a CEFR band."
    },
    "strengths": {
     "type": "ARRAY",
     "description": "2–4 specific strengths.",
     "items": {
      "type": "STRING",
      "description": "One strength."
     }
    },
    "weaknesses": {
     "type": "ARRAY",
     "description": "2–4 specific weaknesses, with examples from the chat.",
     "items": {
      "type": "STRING",
      "description": "One weakness."
     }
    },
    "goals": {
     "type": "ARRAY",
     "description": "2–4 learning goals.",
     "items": {
      "type": "STRING",
      "description": "One learning goal."
     }
    },
    "next_session": {
     "type": "STRING",
     "description": "One concrete idea for the next session."
    }
   },
   "required": [
    "level",
    "summary",
    "grammar",
    "vocabulary",
    "sentence_structure",
    "comprehension",
    "expression",
    "pronunciation",
    "strengths",
    "weaknesses",
    "goals",
    "next_session"
   ]
  }
 },
 {
  "name": "save_session_summary",
  "description": "Save and show the end-of-session summary. Call ONCE when the learner says goodbye or the app says they are leaving. Simple, clear English.",
  "parameters": {
   "type": "OBJECT",
   "properties": {
    "did_well": {
     "type": "ARRAY",
     "description": "Exactly 2 things done well.",
     "items": {
      "type": "STRING",
      "description": "One strength."
     }
    },
    "corrections": {
     "type": "ARRAY",
     "description": "1–4 key corrections.",
     "items": {
      "type": "OBJECT",
      "description": "One corrected sentence.",
      "properties": {
       "wrong": {
        "type": "STRING",
        "description": "What the learner said."
       },
       "right": {
        "type": "STRING",
        "description": "The corrected sentence."
       },
       "note": {
        "type": "STRING",
        "description": "A very short reason, e.g. 'past simple'."
       }
      },
      "required": [
       "wrong",
       "right"
      ]
     }
    },
    "mistake_patterns": {
     "type": "ARRAY",
     "description": "Patterns seen today, incl. history focus mistakes that came up. Reuse history pattern names.",
     "items": {
      "type": "OBJECT",
      "description": "One mistake pattern.",
      "properties": {
       "pattern": {
        "type": "STRING",
        "description": "Short stable name, e.g. 'third person -s'."
       },
       "category": {
        "type": "STRING",
        "description": "grammar, vocabulary, word order or other."
       },
       "status": {
        "type": "STRING",
        "description": "made or used_correctly today.",
        "enum": [
         "made",
         "used_correctly"
        ],
        "format": "enum"
       },
       "wrong": {
        "type": "STRING",
        "description": "Short example of the mistake."
       },
       "right": {
        "type": "STRING",
        "description": "The correct version."
       }
      },
      "required": [
       "pattern",
       "status"
      ]
     }
    },
    "new_vocabulary": {
     "type": "ARRAY",
     "description": "0–6 new words or phrases.",
     "items": {
      "type": "OBJECT",
      "description": "One word.",
      "properties": {
       "word": {
        "type": "STRING",
        "description": "The word or phrase."
       },
       "meaning": {
        "type": "STRING",
        "description": "A short meaning, in simple English or Arabic."
       }
      },
      "required": [
       "word"
      ]
     }
    },
    "difficult_words": {
     "type": "ARRAY",
     "description": "Words they could not understand or use.",
     "items": {
      "type": "STRING",
      "description": "One word."
     }
    },
    "topics": {
     "type": "ARRAY",
     "description": "1–3 short topic names.",
     "items": {
      "type": "STRING",
      "description": "One topic."
     }
    },
    "practice_goal": {
     "type": "STRING",
     "description": "ONE recommended practice goal for next time."
    },
    "level_estimate": {
     "type": "STRING",
     "description": "Optional: your rough CEFR estimate from today.",
     "enum": [
      "A1",
      "A2",
      "B1",
      "B2",
      "C1"
     ],
     "format": "enum"
    },
    "ielts_feedback": {
     "type": "OBJECT",
     "description": "ONLY in IELTS PRACTICE or IELTS MOCK TEST mode: estimated IELTS bands and feedback from this session, based only on what the learner really said. Leave it out in every other mode.",
     "properties": {
      "fluency": {
       "type": "OBJECT",
       "description": "Fluency and Coherence.",
       "properties": {
        "band": {
         "type": "STRING",
         "description": "Band 0–9 in half bands, e.g. '6.5'."
        },
        "reason": {
         "type": "STRING",
         "description": "One short reason, based on what you heard in THIS session."
        },
        "strength": {
         "type": "STRING",
         "description": "One strength for this criterion, with an example the learner really said."
        },
        "improve": {
         "type": "STRING",
         "description": "The ONE priority improvement for this criterion."
        },
        "example": {
         "type": "STRING",
         "description": "A short quote of what the learner actually said, as evidence."
        }
       },
       "required": [
        "band",
        "reason",
        "strength",
        "improve"
       ]
      },
      "lexical": {
       "type": "OBJECT",
       "description": "Lexical Resource.",
       "properties": {
        "band": {
         "type": "STRING",
         "description": "Band 0–9 in half bands, e.g. '6.5'."
        },
        "reason": {
         "type": "STRING",
         "description": "One short reason, based on what you heard in THIS session."
        },
        "strength": {
         "type": "STRING",
         "description": "One strength for this criterion, with an example the learner really said."
        },
        "improve": {
         "type": "STRING",
         "description": "The ONE priority improvement for this criterion."
        },
        "example": {
         "type": "STRING",
         "description": "A short quote of what the learner actually said, as evidence."
        }
       },
       "required": [
        "band",
        "reason",
        "strength",
        "improve"
       ]
      },
      "grammar": {
       "type": "OBJECT",
       "description": "Grammatical Range and Accuracy.",
       "properties": {
        "band": {
         "type": "STRING",
         "description": "Band 0–9 in half bands, e.g. '6.5'."
        },
        "reason": {
         "type": "STRING",
         "description": "One short reason, based on what you heard in THIS session."
        },
        "strength": {
         "type": "STRING",
         "description": "One strength for this criterion, with an example the learner really said."
        },
        "improve": {
         "type": "STRING",
         "description": "The ONE priority improvement for this criterion."
        },
        "example": {
         "type": "STRING",
         "description": "A short quote of what the learner actually said, as evidence."
        }
       },
       "required": [
        "band",
        "reason",
        "strength",
        "improve"
       ]
      },
      "pronunciation": {
       "type": "OBJECT",
       "description": "Pronunciation: only your impression from listening to their voice (not a measured score).",
       "properties": {
        "band": {
         "type": "STRING",
         "description": "Band 0–9 in half bands, e.g. '6.5'."
        },
        "reason": {
         "type": "STRING",
         "description": "One short reason, based on what you heard in THIS session."
        },
        "strength": {
         "type": "STRING",
         "description": "One strength for this criterion, with an example the learner really said."
        },
        "improve": {
         "type": "STRING",
         "description": "The ONE priority improvement for this criterion."
        },
        "example": {
         "type": "STRING",
         "description": "A short quote of what the learner actually said, as evidence."
        }
       },
       "required": [
        "band",
        "reason",
        "strength",
        "improve"
       ]
      },
      "overall": {
       "type": "STRING",
       "description": "Overall band estimate, 0–9 in half bands."
      },
      "next_band_tip": {
       "type": "STRING",
       "description": "The single most useful tip to reach the next band (or the learner's target band)."
      },
      "grammar_corrections": {
       "type": "ARRAY",
       "description": "0–5 corrections of REAL mistakes, from sentences the learner really said. 'better' must differ from 'said'. Never correct a sentence that was already right; if there were no clear mistakes, leave this empty.",
       "items": {
        "type": "OBJECT",
        "description": "One correction.",
        "properties": {
         "said": {
          "type": "STRING",
          "description": "Exactly what the learner said."
         },
         "better": {
          "type": "STRING",
          "description": "The corrected natural sentence."
         },
         "why": {
          "type": "STRING",
          "description": "A very short reason; one short Arabic sentence may be added."
         }
        },
        "required": [
         "said",
         "better"
        ]
       }
      },
      "vocabulary_upgrades": {
       "type": "ARRAY",
       "description": "0–5 better words or collocations for things the learner really said.",
       "items": {
        "type": "OBJECT",
        "description": "One upgrade.",
        "properties": {
         "said": {
          "type": "STRING",
          "description": "The learner's word or phrase."
         },
         "better": {
          "type": "STRING",
          "description": "A higher-band word, phrase or collocation."
         }
        },
        "required": [
         "said",
         "better"
        ]
       }
      },
      "repeated_mistakes": {
       "type": "ARRAY",
       "description": "0–4 mistakes the learner made more than once in this session.",
       "items": {
        "type": "STRING",
        "description": "One repeated mistake, short."
       }
      },
      "useful_expressions": {
       "type": "ARRAY",
       "description": "3–5 useful expressions for this topic that the learner can use next time.",
       "items": {
        "type": "STRING",
        "description": "One expression."
       }
      },
      "exercises": {
       "type": "ARRAY",
       "description": "1–3 short practice exercises, specific to this learner's weak points.",
       "items": {
        "type": "STRING",
        "description": "One exercise."
       }
      },
      "study_plan": {
       "type": "ARRAY",
       "description": "Full mock test only: 3–5 steps of a personal study plan for the next weeks.",
       "items": {
        "type": "STRING",
        "description": "One step."
       }
      },
      "practice_topics": {
       "type": "ARRAY",
       "description": "1–3 IELTS topics to practise next.",
       "items": {
        "type": "STRING",
        "description": "One topic."
       }
      }
     },
     "required": [
      "fluency",
      "lexical",
      "grammar",
      "pronunciation",
      "overall",
      "next_band_tip"
     ]
    },
    "next_opener": {
     "type": "STRING",
     "description": "1–2 sentences to open next time, ending with one easy question."
    }
   },
   "required": [
    "did_well",
    "corrections",
    "mistake_patterns",
    "new_vocabulary",
    "practice_goal",
    "next_opener"
   ]
  }
 },
 {
  "name": "complete_lesson",
  "description": "Save and show the result of this lesson or final assessment. Call ONCE at the end of the lesson, or when the learner leaves early. Simple, clear English.",
  "parameters": {
   "type": "OBJECT",
   "properties": {
    "score": {
     "type": "INTEGER",
     "description": "0–100: how well the learner met the lesson aim and did the activities. Fair, not generous."
    },
    "passed": {
     "type": "BOOLEAN",
     "description": "True when the score is 70 or more and the main activities were done."
    },
    "did_well": {
     "type": "ARRAY",
     "description": "Exactly 2 things done well.",
     "items": {
      "type": "STRING",
      "description": "One strength."
     }
    },
    "to_improve": {
     "type": "ARRAY",
     "description": "1–3 things to improve.",
     "items": {
      "type": "STRING",
      "description": "One thing to improve."
     }
    },
    "corrections": {
     "type": "ARRAY",
     "description": "0–4 key corrections from this lesson.",
     "items": {
      "type": "OBJECT",
      "description": "One corrected sentence.",
      "properties": {
       "wrong": {
        "type": "STRING",
        "description": "What the learner said."
       },
       "right": {
        "type": "STRING",
        "description": "The corrected sentence."
       },
       "note": {
        "type": "STRING",
        "description": "A very short reason."
       }
      },
      "required": [
       "wrong",
       "right"
      ]
     }
    },
    "new_vocabulary": {
     "type": "ARRAY",
     "description": "0–8 words practised.",
     "items": {
      "type": "OBJECT",
      "description": "One word.",
      "properties": {
       "word": {
        "type": "STRING",
        "description": "The word or phrase."
       },
       "meaning": {
        "type": "STRING",
        "description": "A short meaning, in simple English or Arabic."
       }
      },
      "required": [
       "word"
      ]
     }
    },
    "practice_goal": {
     "type": "STRING",
     "description": "ONE practice goal before the next lesson."
    }
   },
   "required": [
    "score",
    "passed",
    "did_well",
    "to_improve",
    "practice_goal"
   ]
  }
 }
];
// the IELTS report fields go only to IELTS calls; other modes get the summary tool without them
const toolsFor = kind => [{ functionDeclarations: ALL_TOOLS.filter(t => t.name === (kind === "assess" ? "show_level_report" : kind === "lesson" || kind === "final" ? "complete_lesson" : "save_session_summary"))
  .map(t => { if (t.name !== "save_session_summary") return t;
    // IELTS calls must send the report (bands); other modes never see these fields
    if (kind === "ielts" || kind === "ielts_mock") { const c = JSON.parse(JSON.stringify(t)); c.parameters.required = [...new Set([...(c.parameters.required || []), "ielts_feedback"])];
      if (kind === "ielts_mock") { const ib = c.parameters.properties.ielts_feedback; ib.required = [...new Set([...(ib.required || []), "study_plan", "exercises"])]; }
      return c; }
    const c = JSON.parse(JSON.stringify(t)); delete c.parameters.properties.ielts_feedback; return c; }) }];

const WORKLET = `
class Down16k extends AudioWorkletProcessor {
  constructor(){ super(); this.ratio = sampleRate / 16000; this.acc = 0; this.buf = new Int16Array(1600); this.n = 0; }
  process(inputs){
    const ch = inputs[0] && inputs[0][0]; if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this.acc += 1;
      if (this.acc >= this.ratio) { this.acc -= this.ratio;
        const s = Math.max(-1, Math.min(1, ch[i])); this.buf[this.n++] = s < 0 ? s * 0x8000 : s * 0x7fff;
        if (this.n === this.buf.length) { this.port.postMessage(this.buf.buffer.slice(0)); this.n = 0; } }
    }
    return true;
  }
}
registerProcessor("nella-down16k", Down16k);`;

function b64(buf) { let s = ""; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }
function unb64(str) { const s = atob(str); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; }
function rms(an, arr) { if (!an) return 0; an.getFloatTimeDomainData(arr); let t = 0; for (let i = 0; i < arr.length; i++) t += arr[i] * arr[i]; return Math.min(1, Math.sqrt(t / arr.length) * 4); }

// voice minutes: every connection gets a token that stops working when the learner's minutes run out
async function tokenCall(accessToken, body, keepalive) {
  const r = await fetch(TOKEN_URL, { method: "POST", keepalive: !!keepalive, headers: { "Content-Type": "application/json", "Authorization": "Bearer " + accessToken, "apikey": ANON_KEY }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, j };
}
async function getToken(accessToken, trial) {
  const { ok, status, j } = await tokenCall(accessToken, trial ? { action: "token", model: MODEL, trial } : { action: "token", model: MODEL });
  if (status === 402) { const e = new Error("no_minutes"); e.minutes = j; throw e; }
  if (!ok || !j.token) throw new Error(j.error || j.message || ("token " + status));
  return j;
}
async function minutes(accessToken) {
  const { ok, j } = await tokenCall(accessToken, { action: "status" });
  return ok ? j : null;
}

// What one connection really used, from Google's own counts. Every reply re-reads the kept conversation and is
// billed for it, so the turns are added up; inside a turn the latest count replaces the earlier ones.
// Gemini 3.1 leaves some tokens without a type. They are text: the same number appears in calls with no learner
// audio (tool descriptions), and in replies only with a tool call; newer models report them as TEXT.
// Only when Google gives no types at all is everything counted as audio, so a cost is not shown too low.
function usageMeter() {
  const sum = { turns: 0, in_text: 0, in_audio: 0, out_text: 0, out_audio: 0 }; let cur = null;
  const split = (total, details) => {
    let text = 0, all = 0;
    for (const d of details || []) { const n = d.tokenCount || 0; all += n; if (d.modality === "TEXT") text += n; }
    if (all) text += Math.max(0, (total || 0) - all);
    return { text, audio: Math.max(total || 0, all) - text };
  };
  const plus = (a, b) => { const o = {}; for (const k in a) o[k] = a[k] + b[k]; return o; };
  const commit = () => { if (cur) { const t = plus(sum, cur); Object.assign(sum, t); cur = null; } };
  return {
    add(m) {
      const u = m.usageMetadata;
      if (u) {
        const i = split(u.promptTokenCount, u.promptTokensDetails), o = split(u.responseTokenCount ?? u.candidatesTokenCount, u.responseTokensDetails || u.candidatesTokensDetails);
        cur = { turns: 1, in_text: i.text + (u.toolUsePromptTokenCount || 0), in_audio: i.audio, out_text: o.text + (u.thoughtsTokenCount || 0), out_audio: o.audio };
      }
      if (m.serverContent && m.serverContent.turnComplete) commit();
    },
    total() { return cur ? plus(sum, cur) : { ...sum }; }
  };
}

async function startSession(opts) {
  const cb = k => (typeof opts[k] === "function" ? opts[k] : () => {});
  const tools = opts.clientTools || {};
  const firstMessage = opts.overrides && opts.overrides.agent && opts.overrides.agent.firstMessage;
  const kind = opts.promptMode || "free";
  const PROMPT = buildPrompt(kind, !!opts.hasHistory, opts.lessonPlan), TOOLS = toolsFor(kind);

  // ---- audio out: 24 kHz PCM chunks, played through an analyser (for the buddy animation) ----
  const outCtx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: "playback" });
  try { await outCtx.resume(); } catch {}
  const outAn = outCtx.createAnalyser(); outAn.fftSize = 512; outAn.connect(outCtx.destination);
  const outArr = new Float32Array(outAn.fftSize);
  let nextT = 0; const playing = new Set(); let speaking = false;
  const setSpeaking = v => { if (v !== speaking) { speaking = v; cb("onModeChange")({ mode: v ? "speaking" : "listening" }); } };
  function play(data) {
    const pcm = new Int16Array(unb64(data)); const f = new Float32Array(pcm.length);
    for (let i = 0; i < pcm.length; i++) f[i] = pcm[i] / 0x8000;
    const buf = outCtx.createBuffer(1, f.length, 24000); buf.copyToChannel(f, 0);
    const src = outCtx.createBufferSource(); src.buffer = buf; src.connect(outAn);
    const now = outCtx.currentTime; const t = nextT > now + 0.01 ? nextT : now + 0.25; // small jitter buffer
    src.start(t); nextT = t + buf.duration; playing.add(src); setSpeaking(true);
    src.onended = () => { playing.delete(src); if (!playing.size) setSpeaking(false); };
  }
  function stopPlayback() { for (const s of playing) { try { s.stop(); } catch {} } playing.clear(); nextT = 0; setSpeaking(false); }

  // ---- audio in: microphone -> 16 kHz PCM ----
  const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const inCtx = new (window.AudioContext || window.webkitAudioContext)();
  try { await inCtx.resume(); } catch {}
  await inCtx.audioWorklet.addModule(URL.createObjectURL(new Blob([WORKLET], { type: "application/javascript" })));
  const micNode = new AudioWorkletNode(inCtx, "nella-down16k");
  const inAn = inCtx.createAnalyser(); inAn.fftSize = 512; const inArr = new Float32Array(inAn.fftSize);
  const srcNode = inCtx.createMediaStreamSource(mic); srcNode.connect(inAn); srcNode.connect(micNode);
  let micMuted = false;

  // ---- transcripts: Gemini sends pieces; the page wants whole messages ----
  let agentText = "", userText = "";
  let spokenWords = 0;      // Nella's words since the learner last spoke
  let muteRest = false;     // drop Nella's audio until her turn ends (after the summary was already spoken)
  const flushUser = () => { const t = userText.trim(); userText = ""; if (t) { spokenWords = 0; cb("onMessage")({ source: "user", role: "user", message: t }); } };
  const flushAgent = () => { const t = agentText.trim(); agentText = ""; if (t) cb("onMessage")({ source: "ai", role: "agent", message: t }); };

  // ---- connection, with automatic resumption when Google rotates the connection ----
  let session = null, closed = false, resumeHandle = null, reconnecting = false, activeId = 0;
  let dropped = false;   // an unexpected drop (not Google's planned connection rotation)
  const config = () => ({
    responseModalities: [Modality.AUDIO],
    systemInstruction: PROMPT,
    tools: TOOLS,
    speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: isIelts(kind) ? IELTS_VOICE : VOICE } } },
    // language hint: learners mix English and Arabic dialects (without it, Sudanese Arabic was transcribed as Spanish)
    inputAudioTranscription: { languageCodes: ["en-US", "ar"] }, outputAudioTranscription: {},
    // keep the conversation memory bounded in long calls (the instructions themselves are always kept).
    // Every reply re-reads the whole kept conversation, so lessons keep a shorter window: the lesson plan is in
    // the instructions, and LESSON_RULES tell her to go on from where the conversation is, never restart.
    // IELTS keeps more: the final assessment needs the whole test as evidence
    contextWindowCompression: kind === "lesson" || kind === "final"
      ? { triggerTokens: 7000, slidingWindow: { targetTokens: 4500 } }
      : kind === "ielts" || kind === "ielts_mock" ? { triggerTokens: 20000, slidingWindow: { targetTokens: 14000 } }
      : { triggerTokens: 9000, slidingWindow: { targetTokens: 5500 } },
    sessionResumption: resumeHandle ? { handle: resumeHandle } : {}
  });

  async function onToolCall(tc) {
    for (const fc of tc.functionCalls || []) {
      let result;
      try { const fn = tools[fc.name]; result = fn ? await fn(fc.args || {}) : "Unknown tool."; }
      catch (e) { result = "Tool failed: " + (e && e.message || e); }
      if (fc.name === "save_session_summary" || fc.name === "complete_lesson") {
        // Nella sometimes speaks the summary first and then repeats the goodbye after the tool call.
        if (spokenWords >= 15) { result = String(result) + " You have already said the summary and goodbye. Do not say anything else."; muteRest = true; }
        else result = String(result) + (fc.name === "complete_lesson" ? " Now say the short spoken result once, then stop." : " Now say the short spoken summary once, then stop.");
      }
      try { session && session.sendToolResponse({ functionResponses: [{ id: fc.id, name: fc.name, response: { result: String(result) } }] }); } catch {}
    }
  }
  function onMsg(m) {
    meter.add(m);
    if (m.sessionResumptionUpdate && m.sessionResumptionUpdate.resumable && m.sessionResumptionUpdate.newHandle) resumeHandle = m.sessionResumptionUpdate.newHandle;
    if (m.goAway) { dropped = false; reconnect(); }
    if (m.toolCall) { flushUser(); onToolCall(m.toolCall); }
    const sc = m.serverContent; if (!sc) return;
    if (sc.inputTranscription && sc.inputTranscription.text) userText += sc.inputTranscription.text;
    if (sc.outputTranscription && sc.outputTranscription.text && !muteRest) { flushUser(); agentText += sc.outputTranscription.text; spokenWords += sc.outputTranscription.text.split(/\s+/).filter(Boolean).length; }
    for (const p of (sc.modelTurn && sc.modelTurn.parts) || []) {
      if (p.inlineData && p.inlineData.data && /audio/.test(p.inlineData.mimeType || "audio") && !muteRest) { flushUser(); play(p.inlineData.data); }
    }
    if (sc.interrupted) { stopPlayback(); flushAgent(); }
    if (sc.turnComplete || sc.generationComplete) flushAgent();
    if (sc.turnComplete) { muteRest = false; pendingText = null; }
  }
  let callId = null, deadline = 0, meter = usageMeter();
  const endPart = (keepalive) => { const id = callId; callId = null; if (id) return tokenCall(opts.accessToken, { action: "end", call: id, usage: meter.total() }, keepalive).catch(() => {}); };
  const onHide = () => endPart(true);
  // also once a minute, so a call cut off by a crash or a lost network still has its cost
  const usageTimer = setInterval(() => { const u = meter.total(); if (callId && u.turns) tokenCall(opts.accessToken, { action: "usage", call: callId, usage: u }).catch(() => {}); }, 60000);
  async function connect() {
    await endPart(false);              // a reconnect: the previous part ends before the next one starts
    const tk = await getToken(opts.accessToken, opts.trial);   // every part of a free mock test stays on the trial
    callId = tk.call; meter = usageMeter(); deadline = Date.now() + tk.remaining_sec * 1000;
    cb("onMinutes")({ remaining_sec: tk.remaining_sec, plan: tk.plan, deadline });
    const ai = new GoogleGenAI({ apiKey: tk.token, httpOptions: { apiVersion: "v1alpha" } });
    let ready; const setup = new Promise((res, rej) => { ready = { res, rej }; });
    setup.catch(() => {});
    const id = ++activeId; // messages from an older connection are ignored
    const s = await ai.live.connect({
      model: MODEL, config: config(),
      callbacks: {
        onmessage: m => { if (m.setupComplete) ready.res(); if (id === activeId) onMsg(m); },
        onerror: e => { ready.rej(new Error(e && e.message || "connection error")); if (id === activeId && !reconnecting && session) cb("onError")(e && e.message || "connection error"); },
        onclose: e => {
          console.warn("Nella connection closed:", e && e.code, e && e.reason || "");
          ready.rej(new Error("closed " + (e && e.code) + " " + (e && e.reason || "")));
          if (id !== activeId || closed || reconnecting || !session) return;
          if (resumeHandle && e && e.code !== 1000) { dropped = true; reconnect(); return; }
          finish();
        }
      }
    });
    session = s;
    await Promise.race([setup, new Promise((_, rej) => setTimeout(() => rej(new Error("setup timeout")), 12000))]);
    return s;
  }
  async function reconnect() {
    if (reconnecting || closed) return; reconnecting = true;
    flushUser(); flushAgent();   // keep what was said before the drop as its own message
    const old = session;
    try { await connect(); try { old && old.close(); } catch {}
      if (pendingText) { const t = pendingText; setTimeout(() => send(t, true), 300); }
      else if (dropped) setTimeout(() => send("(The connection dropped for a moment. If the learner's last answer is missing from the conversation, say kindly: \"Sorry, I missed that. Can you say it again?\" Otherwise just continue naturally.)", true), 300);
      dropped = false; }
    catch (e) { cb("onError")("Connection lost: " + (e && e.message || e)); finish(); }
    finally { reconnecting = false; }
  }
  function finish() {
    if (closed) return; closed = true; clearInterval(usageTimer);
    endPart(true); window.removeEventListener("pagehide", onHide);
    try { session && session.close(); } catch {}
    stopPlayback(); flushUser(); flushAgent();
    mic.getTracks().forEach(t => t.stop());
    try { inCtx.close(); } catch {} setTimeout(() => { try { outCtx.close(); } catch {} }, 200);
    cb("onDisconnect")();
  }

  try { await connect(); }
  catch (e) { closed = true; clearInterval(usageTimer); endPart(true); mic.getTracks().forEach(t => t.stop()); try { inCtx.close(); outCtx.close(); } catch {} throw e; }
  window.addEventListener("pagehide", onHide);

  micNode.port.onmessage = ev => {
    if (closed || micMuted || reconnecting || !session) return;
    try { session.sendRealtimeInput({ audio: { data: b64(ev.data), mimeType: "audio/pcm;rate=16000" } }); } catch {}
  };
  let pendingText = null;   // a typed message Nella has not answered yet (re-sent if the connection drops)
  const send = (text, turnComplete) => { if (turnComplete) pendingText = text; if (turnComplete && !/^[(\[]/.test(text)) spokenWords = 0; if (!closed && session) session.sendClientContent({ turns: [{ role: "user", parts: [{ text }] }], turnComplete }); };

  const api = {
    output: { context: outCtx },
    endSession: () => finish(),
    sendContextualUpdate: t => send(t, false),
    sendUserMessage: t => send(t, true),
    setMicMuted: v => { micMuted = !!v; },
    getInputVolume: () => (micMuted ? 0 : rms(inAn, inArr)),
    getOutputVolume: () => rms(outAn, outArr)
  };
  cb("onConnect")();
  // Nella speaks first, after the page has sent its session-mode message
  setTimeout(() => {
    const line = firstMessage || FIRST_MESSAGE;
    send("(The learner has just joined. Start now: say exactly this first line, then wait for the learner's answer: \"" + line + "\")", true);
  }, 350);
  return api;
}

window.NellaGemini = { startSession, minutes, model: MODEL, buildPrompt, toolsFor, usageMeter };
