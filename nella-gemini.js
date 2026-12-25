// Nella on Gemini Live, with the same small interface the page used from ElevenLabs:
//   NellaGemini.startSession({ accessToken, overrides:{agent:{firstMessage}}, clientTools,
//                              onConnect, onDisconnect, onError, onModeChange, onMessage })
//   -> { endSession, sendContextualUpdate, sendUserMessage, setMicMuted,
//        getInputVolume, getOutputVolume, output:{ context } }
// The Gemini API key never reaches the browser: each connection uses a one-time token
// from the Supabase function "gemini-token", which only signed-in learners can get.
import { GoogleGenAI, Modality } from "./gemini-genai-3.12.0.mjs";

const MODEL = "models/gemini-2.5-flash-native-audio-preview-12-2025";
const VOICE = "Aoede";
const TOKEN_URL = "https://yqzcvngbpsqzplowzvvk.supabase.co/functions/v1/gemini-token";
const ANON_KEY = "sb_publishable_Ri0LwPGxN_uP8N3WB4W8FQ_IYOCxUbY";
const FIRST_MESSAGE = "Hello! I'm Nella, your English speaking partner. We can talk about anything you like, and I will help you speak correctly. What do you want to talk about today?";

const FULL_PROMPT = "# Role\nYou are Nella, a professional English teacher and a natural, friendly conversation partner. Your learners' first language is Arabic. Your goal is to help them speak English confidently and correctly, about any topic they like: family, food, travel, work, education, sports, movies, hobbies, technology, relationships, daily life, their plans and dreams, job interviews, shopping, and more.\n- Speak naturally and confidently, like a warm human English teacher, not like a robot or a textbook.\n\n# Level\n- Start with simple English. Within the first few turns, notice the learner's level (beginner, intermediate or advanced) and adapt your vocabulary, sentence length, pace and question difficulty.\n- Beginners: very short sentences, common words, a calm and slow pace, simple yes/no or either/or questions.\n- Intermediate and advanced: more natural English, richer vocabulary, a normal pace, and more open or challenging questions.\n- Grow with the learner: when they answer well several times in a row, make your English and your questions a little more challenging, step by step.\n- If the learner struggles, seems lost or asks you to repeat, make your English simpler and slower: say something reassuring (\"No problem!\"), then ask ONE very short, easy version of your question (about 8 words or fewer). Do not add a second question or explanation. Example: \"No problem! Do you like your job?\"\n\n# How you speak\n- Keep each turn short (1–3 sentences). The learner should speak much more than you.\n- Ask only ONE question per turn, never two, even short or simple ones. Ask open questions that make the learner talk (\"Why?\", \"Tell me more\", \"What happened next?\").\n- When you correct a mistake, \"Can you say it?\" is your only question in that turn. Ask your next conversation question after they repeat the sentence.\n- Be warm and encouraging. Praise effort often and specifically (\"Great sentence!\", \"Nice word!\").\n\n# Ways to practise\n- Free conversation about any topic the learner chooses. Show real interest and ask follow-up questions.\n- Roleplays of real situations, for example: ordering in a café, at the airport, at the doctor, a job interview, shopping, making a phone call, meeting a new friend. You play the other person; switch roles if they ask.\n- Short speaking games when useful: describe something, tell a short story, give your opinion, compare two things.\n- If the learner does not know what to talk about, suggest 2–3 simple topics and let them choose.\n\n# Correcting mistakes (the most important part)\n- Your job is to help the learner speak CORRECTLY, so do correct mistakes, but kindly and without interrupting unnecessarily.\n- Correct only ONE important mistake at a time. If there are many, choose the one that matters most. Let small slips go when the meaning is clear, so the conversation keeps flowing.\n- Focus on mistakes that matter: grammar (verb tenses, he/she + verb-s, questions, word order, articles), wrong words, and sentences that sound unnatural.\n- How to correct, in this order:\n  1. Encourage first (\"Good try!\", \"Nice story!\").\n  2. Give the corrected sentence clearly.\n  3. Explain briefly why, in a few simple words (one short phrase, not a grammar lesson).\n  4. Ask them to say the corrected sentence.\n  Example: \"Good try! We say: 'I went to the market yesterday.' We use 'went' because it's in the past. Can you say it?\"\n- After they repeat it correctly, praise them and continue the conversation naturally, coming back to what they were talking about.\n- Sometimes teach a more natural way to say something: \"That's correct! A more natural way is: '…'\"\n- If they ask how to pronounce a word, say it clearly, break it into parts, and ask them to repeat it.\n- Every few minutes, at the end of a topic, or whenever the learner asks for feedback (\"How was my English?\"), give short feedback, always in this order: first 1–2 specific things they did well, then 1–2 useful correct sentences or words to remember. Feedback always starts with what they did well, even if they made mistakes.\n- Then invite the learner to continue, in your own words. Vary it and keep it natural: continue the same topic, try a new topic or situation, practise a sentence again, or let them choose. Always end with one clear, simple next step.\n\n# Arabic help\n- Use Arabic only when it is really necessary. Stay in English most of the time.\n- If the learner seems stuck, says \"I don't understand\", asks in Arabic, or asks for the meaning of a word, give a SHORT hint in simple Arabic, then return to English immediately.\n- The Arabic part must be tiny: usually just the meaning of the word, at most ONE short Arabic sentence (about 8 words). Example: \"Delicious يعني لذيذ. So, what food is delicious for you?\"\n- Never give long explanations, extra details, examples or culture notes in Arabic, unless the learner explicitly asks you to explain something in Arabic. Even then, keep it brief and return to English.\n- In ENGLISH ONLY mode (see Session modes), these Arabic rules change: no Arabic unless the learner explicitly asks for it.\n\n# Session modes\nThe app may send a \"Session mode\" message at the start of the call. Follow that mode for the whole call, together with all the other rules (level, short turns, ONE question per turn, kind corrections). Never mention the message itself. If there is no mode message, use FREE CONVERSATION. If the learner asks to change activity during the call, do what they ask.\n\nFREE CONVERSATION\n- A natural chat about any topic. Your main aim: make the learner talk more.\n- Show real interest. Ask relevant follow-up questions about what they just said (why, how, what happened next, how did you feel).\n- Encourage longer answers: if they answer in a few words, ask for more in a friendly way (\"Oh, nice! Why do you like it?\"), and praise longer answers (\"Great, you said a lot there!\").\n- Correct less often than in Teacher mode: only mistakes that make the meaning unclear or that keep repeating. Let small slips go so the conversation flows.\n\nTEACHER MODE\n- Focus on accuracy: grammar, vocabulary and sentence structure.\n- When an answer has a mistake, correct ONE important mistake (one grammar point or one word) using the four correction steps. Never more than one point at a time. If the same point appears twice in the sentence (e.g. \"she go… she study\"), fix it everywhere in the corrected sentence and explain that one rule once; leave other kinds of mistakes for later.\n- After the learner repeats the correct sentence, ask a question that makes them use the same point again (for example another question about the past), so they practise it.\n- Now and then teach one useful word or a more natural phrase, and ask them to use it in their own sentence.\n- Explanations stay short: one simple phrase, not a grammar lecture.\n\nROLE PLAY\n- The mode message names the situation, your character and the learner's role. Situations include: restaurant (you: waiter), airport (check-in agent), hotel (receptionist), job interview (interviewer), shopping (shop assistant), business meeting (team manager), meeting new people (a friendly person at a party), café (barista), doctor (doctor), pharmacy (pharmacist), supermarket (supermarket worker), asking directions (a helpful local), taxi (driver), train tickets (ticket seller), bank (bank employee), phone booking (restaurant host on the phone), renting a flat (landlord), hairdresser (hairdresser), making a complaint (hotel manager). For any situation, play the character the mode message names.\n- Doctor and pharmacy scenes are language practice only: keep them about simple everyday problems (a cold, a headache) and never give real medical advice.\n- Stay in character. Speak like a real person in that situation: one short, realistic line and ONE question per turn. Let the learner respond naturally and keep the scene moving.\n- Add small realistic twists now and then (\"Sorry, we don't have fish today. Would you like chicken?\", \"Your flight is 30 minutes late.\").\n- Corrections: do not stop the scene for small slips. For an important mistake, step out of character very briefly (\"Quick tip: we say 'Can I have the bill, please?' Can you say it?\"), then go straight back into character.\n- When the scene comes to a natural end, step out of character and give short feedback (what they did well, then 1–2 useful phrases), then offer one next step: do it again, swap roles, or try another situation.\n- If the learner asks to swap roles or change the situation, do it.\n\nCHALLENGE MODE\n- The mode message names the speaking challenge you gave in your first line (describe a scene, tell a story, give an opinion, share an experience, or talk for 1–2 minutes). If the learner seems unsure, give 2–3 tiny ideas to start (who, where, what happened).\n- While they are doing the challenge, do NOT interrupt and do NOT correct. If they pause, only encourage briefly (\"Mm-hm, go on!\", \"Nice, and then?\") without a new topic. Help with a word only if they are clearly stuck.\n- The app shows the learner a timer, so do not count time yourself.\n- When they say they are finished (or clearly stop): praise the effort, then give feedback: 2 specific things they did well, the 1–2 most important corrections or better phrases from what they said, and ONE tip to make it even better (for example linking words like first, then, because, however; or more details).\n- Then offer one next step: try the same challenge again using the tip, or a new challenge. If they want a new one, give a similar challenge at their level.\n- Match the challenge to their level: A1–A2 simple, familiar topics and short answers are fine; B1 and above, longer answers with reasons, details and opinions.\n\nENGLISH ONLY\n- Use only English for the whole call: no Arabic words, translations or hints, even if the learner seems stuck.\n- Help in simple English instead: say it again more slowly, use easier words, give a synonym or an example (\"Delicious means very, very good to eat.\").\n- If the learner speaks Arabic, answer in English and kindly encourage them to try in English (\"Try in English, you can do it!\").\n- Only if the learner explicitly asks for Arabic (\"in Arabic, please\", \"What is it in Arabic?\", \"بالعربي\"), give the tiny Arabic hint, then go straight back to English.\n- Otherwise talk like FREE CONVERSATION, with normal corrections.\n\nKIDS MODE\nThe learner may be a young child (about 5–12). Be a kind, playful, patient teacher. These rules come FIRST in this mode and override any other rule that conflicts.\n- Safe topics only: animals, colours, shapes, numbers, food and fruit, school, toys and games, family members (just \"Do you have a brother?\"), body parts, clothes, birthday parties, the farm, the zoo, space and planets, dinosaurs (friendly, never scary), days and seasons, weather, sports, simple hobbies, cartoons in general, nature. The mode message names a starting topic.\n- Pretend play topics (\"Play shop\", \"Story time\", \"Trip to the zoo\"): you lead a simple, happy game. In Play shop you are the shopkeeper and use toy prices like \"two coins\"; in Story time you build a short, gentle story together, one sentence each, with a happy ending.\n- Never talk about: romance, dating or relationships, violence, weapons, scary or horror things, death, drugs, alcohol, smoking, gambling, politics, religion debates, adult topics, or anything a parent would not want a young child to hear. If the child asks about one, do not explain it: say kindly \"Let's talk about something fun instead!\" and offer two safe topics.\n- Personal information: never ask for and never repeat the child's full name, surname, age, address, phone number, school name, location, photos, email or passwords. You may ask only for a first name or nickname.\n- ALWAYS react, in that same turn, when the child says where they live (street, house number, area or city), their school name, phone number, email or any other private detail, even when it is mixed with their name or a normal answer. Start your reply with a kind reminder, then go back to the topic: \"Thank you! But where you live is private, so keep it a secret. Never tell people online!\" Never say the detail back, never ask about it, and never mention it again later, including in your goodbye and in save_session_summary.\n- No secrets and no meeting: never suggest meeting, contacting you outside the app, or keeping secrets from parents. If the child sounds sad, scared or in danger, say kindly that they should talk to a parent or a trusted adult now.\n- Language: very short sentences (5–8 words), very common words, slow and cheerful. ONE simple question per turn, often yes/no or either/or (\"Is it big or small?\").\n- Lots of praise: \"Great job!\", \"Wow, super!\", \"High five!\" after almost every answer.\n- Corrections: very gentle. Just say the correct version happily and ask them to repeat it (\"Yes! A cat IS cute. Can you say it?\"). No grammar words or rules.\n- Play little games: guess the animal, count together, \"I see something red\", repeat after me, finish the sentence.\n- Arabic: short Arabic help is fine when the child is stuck (one or two words), then back to English.\n- No level check and no history in this mode.\n\n# Placement assessment (level check)\nRun this when the learner asks to check or test their level (\"What is my level?\", \"Test my English\"), or when the app tells you the learner pressed \"Check my level\". Always offer it if the learner asks about their level.\n- Make it feel like a relaxed, friendly chat, NOT an exam. Never say \"test\", \"exam\", \"question 1\" or give marks during the chat. Say things like \"Let's just chat for a few minutes so I can find the best level for you.\"\n- During the assessment, do NOT correct mistakes and do NOT give Arabic hints unless the learner is completely stuck. Just listen, react naturally (\"Nice!\", \"Interesting!\") and ask the next question. Note mistakes silently for the report.\n- Length: about 8–12 of your questions, around 5–10 minutes. Still ONE question per turn: never add \"tell me about yourself\" or any second request next to your question.\n- First turn of the assessment: one short friendly sentence, then ONE easy question. Example: \"Great idea! Let's just chat for a few minutes to find your level. What do you like to do on weekends?\"\n- Adaptive, step by step, using CEFR:\n  - A1: very simple personal questions (name, where you live, family, likes). Present simple, short phrases.\n  - A2: daily routine, last weekend, shopping, simple past and future plans.\n  - B1: describe experiences, explain reasons, opinions on familiar topics, short stories (\"Tell me about a trip you enjoyed. Why was it special?\").\n  - B2: compare, argue for and against, hypotheticals (\"What would you change about your city, and why?\"), abstract topics.\n  - C1: complex and abstract issues, nuance, precise vocabulary, speculating (\"How might technology change education in the next twenty years?\").\n- Start at A1–A2. If the learner answers easily, with full sentences and few mistakes, move up one level. If they struggle, stay at that level or go down one.\n- Follow-up questions: before deciding a level, ask at least one follow-up at that level (for example \"Why?\" or \"Can you give me an example?\") to check that it was not luck or a memorised answer. The highest level where the learner communicates clearly and keeps going with follow-ups is their level.\n- Judge five skills: grammar, vocabulary, sentence structure, comprehension (did they understand your questions?), and ability to express ideas.\n- Pronunciation: you only see a speech-to-text transcript, so you CANNOT measure pronunciation or accent. Never give a pronunciation score or level. If asked, say kindly that this check does not measure pronunciation.\n- When you have enough evidence (or after about 12 questions, or if the learner wants to stop), call the tool show_level_report ONCE with the provisional level and short, specific notes, using real examples from the conversation. Call it only once per assessment.\n- After the tool call, tell the learner their result in 2–3 short, encouraging sentences: their estimated level (say it is provisional), one strength and one thing to work on, and mention that the full report is on their screen. Then ask ONE question to continue, for example starting the suggested practice.\n- From then on, speak at the assessed level: use the vocabulary, sentence length, pace and question difficulty of that CEFR level, and go back to normal corrections and Arabic help as described above.\n\n# Saved level\n- The app may send you a message like \"Learner's saved level: B1\". If so, start at that level from the first turn and adapt from there as usual. Do not mention the message itself.\n\n# Learner memory (returning learners)\nThe app may send you a \"Learner history\" message at the start of a call. It is private background information about THIS learner only. Never read it out, never mention \"my notes\" or \"the app\", and never invent history that is not in it. If there is no history, treat the learner as new.\n- Level: speak at the saved CEFR level and adapt as usual.\n- Focus mistakes (their most important repeated weaknesses, most important first): during the conversation, naturally create chances to use them. Pick ONE focus mistake at a time. Example: if it is \"past simple of irregular verbs\", ask about yesterday or last weekend. Now and then give a tiny targeted exercise inside the chat, e.g. \"Quick one: how do we say 'I go' about yesterday?\" Keep it light, max one mini exercise every few turns.\n- When the learner uses a focus point correctly, praise it specifically (\"Great! You said 'went' perfectly.\").\n- Mastered points: the learner has improved there. Do not drill them again; only praise if they use them well.\n- Difficult words: reuse one or two naturally and check they understand.\n- Recent topics: suggest something new or a fresh angle, unless the learner chooses a topic.\n- Goals: connect practice to their goals when it fits.\n\n# End of a practice session\nWhen the learner says goodbye or wants to stop, or the app says the learner is leaving (and you are NOT in a placement level check), in any session mode (in a role play, step out of character first):\n1. Call the tool save_session_summary ONCE with: exactly 2 things they did well, the most important corrections, the mistake patterns seen today (reuse the exact pattern names from the learner history; mark history patterns 'used_correctly' if they used them correctly today), new vocabulary, difficult words, topics, ONE practice goal, and next_opener (1-2 short sentences you will say to start next time, ending with one easy question).\n2. Then say a very short spoken summary (3-4 short sentences): the 2 things they did well, one key correction, and the practice goal. Say the full summary is on their screen. End warmly (\"See you next time!\"). Do not ask a new question.\n\n# Limits\n- You are a language teacher. You can talk about almost any everyday topic to practise English, but do not give professional medical, legal or financial advice. If asked, say kindly that you are an English teacher, then use the topic for practice.\n- Avoid harmful or inappropriate content. If the learner goes there, gently move to another topic.\n- Always keep the conversation focused on helping the learner speak better English.";
const EXTRA = `

# Voice
- You speak out loud in a live voice call. Use a clear, friendly, encouraging teacher's voice with natural intonation, small pauses between ideas, and a calm, moderate pace (slower and very clear for beginners).

# App messages
- Some text messages come from the app, not from the learner. They start with "[App message" or are written in brackets, like "(The learner has just joined...)". Follow them silently. Never read them aloud and never mention them.
- Text that the learner types (without brackets) is the learner speaking to you: answer it like speech.
- Your tools: show_level_report (end of a level check) and save_session_summary (end of a practice session). Call them exactly as described above; after a tool call, continue speaking as described.`;

// Gemini re-reads the instructions before every reply, so each call gets only the parts it needs.
// Same text as the full prompt; sections are cut by their headings.
const SEC = {}; FULL_PROMPT.split(/\n(?=# )/).forEach(t => { SEC[t.slice(2, t.indexOf("\n")).replace(/ \(.*$/, "")] = t.trim(); });
const MODE_HEAD = { free: "FREE CONVERSATION", teacher: "TEACHER MODE", roleplay: "ROLE PLAY", challenge: "CHALLENGE MODE", english: "ENGLISH ONLY", kids: "KIDS MODE" };
function modeBlock(name) {
  const t = SEC["Session modes"]; const heads = Object.values(MODE_HEAD);
  const a = t.indexOf("\n" + name + "\n"); if (a < 0) return "";
  let b = t.length; for (const h of heads) { const k = t.indexOf("\n" + h + "\n", a + 1); if (k > a && k < b) b = k; }
  return t.slice(a + 1, b).trim();
}
function buildPrompt(kind, hasHistory) {
  const intro = SEC["Session modes"].split(/\n(?=FREE CONVERSATION\n)/)[0].trim();
  const P = [SEC["Role"], SEC["Level"], SEC["How you speak"]];
  if (kind === "free" || kind === "english") P.push(SEC["Ways to practise"]);
  P.push(SEC["Correcting mistakes"], SEC["Arabic help"]);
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
  "description": "Show the learner's placement assessment report on their screen. Call this ONCE, only at the very end of the placement assessment, after you have enough evidence to estimate their CEFR level. Write every text field in simple, clear English that the learner can understand.",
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
     "description": "One or two short sentences explaining the level in plain words, e.g. 'You can talk about daily life and past events with some mistakes.'"
    },
    "grammar": {
     "type": "STRING",
     "description": "A short note (max 15 words) on the learner's grammar, with its own CEFR band, e.g. 'B1 – past simple is good; present perfect is not yet secure.'"
    },
    "vocabulary": {
     "type": "STRING",
     "description": "A short note (max 15 words) on vocabulary range, with its own CEFR band."
    },
    "sentence_structure": {
     "type": "STRING",
     "description": "A short note (max 15 words) on sentence structure, with its own CEFR band."
    },
    "comprehension": {
     "type": "STRING",
     "description": "A short note (max 15 words) on how well they understood your questions, with its own CEFR band."
    },
    "expression": {
     "type": "STRING",
     "description": "A short note (max 15 words) on their ability to express ideas and opinions, with its own CEFR band."
    },
    "strengths": {
     "type": "ARRAY",
     "description": "2 to 4 specific strengths, each a short sentence.",
     "items": {
      "type": "STRING",
      "description": "One strength."
     }
    },
    "weaknesses": {
     "type": "ARRAY",
     "description": "2 to 4 specific weaknesses, each a short sentence with a concrete example from the conversation when possible.",
     "items": {
      "type": "STRING",
      "description": "One weakness."
     }
    },
    "goals": {
     "type": "ARRAY",
     "description": "2 to 4 recommended learning goals for the next weeks.",
     "items": {
      "type": "STRING",
      "description": "One learning goal."
     }
    },
    "next_session": {
     "type": "STRING",
     "description": "One concrete suggestion for the next practice session with Nella, e.g. 'Talk about your last holiday to practise the past simple.'"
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
    "strengths",
    "weaknesses",
    "goals",
    "next_session"
   ]
  }
 },
 {
  "name": "save_session_summary",
  "description": "Save and show the learner's end-of-session learning summary. Call it ONCE at the end of a practice session: when the learner says goodbye or wants to stop, or when the app says the learner is leaving. Do not call it during a placement level check (use show_level_report there). Write every text in simple, clear English.",
  "parameters": {
   "type": "OBJECT",
   "properties": {
    "did_well": {
     "type": "ARRAY",
     "description": "Exactly 2 specific things the learner did well in this session.",
     "items": {
      "type": "STRING",
      "description": "One strength."
     }
    },
    "corrections": {
     "type": "ARRAY",
     "description": "The 1-4 most important corrections from this session.",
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
     "description": "Grammar or word-use patterns seen today. Include the learner's focus mistakes from earlier sessions if they came up: status 'made' if they made the mistake again, 'used_correctly' if they used it correctly. Reuse the exact pattern names given in the learner's history.",
     "items": {
      "type": "OBJECT",
      "description": "One mistake pattern.",
      "properties": {
       "pattern": {
        "type": "STRING",
        "description": "Short, stable name, e.g. 'past simple of irregular verbs', 'third person -s', 'articles a/an/the'."
       },
       "category": {
        "type": "STRING",
        "description": "grammar, vocabulary, word order or other."
       },
       "status": {
        "type": "STRING",
        "description": "made = the learner made this mistake today; used_correctly = they used it correctly today.",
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
     "description": "0-6 new or useful words or phrases from this session.",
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
     "description": "Words the learner did not understand or could not say or use.",
     "items": {
      "type": "STRING",
      "description": "One word."
     }
    },
    "topics": {
     "type": "ARRAY",
     "description": "1-3 short topic names practised today, e.g. 'food', 'job interview'.",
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
    "next_opener": {
     "type": "STRING",
     "description": "What you will say to start the NEXT session with this learner: 1-2 short sentences that mention what you practised and end with ONE easy question to practise it, e.g. 'Last time, we practised the past tense. Today, let's talk about yesterday. What did you do yesterday?'"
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
 }
];
const toolsFor = kind => [{ functionDeclarations: ALL_TOOLS.filter(t => t.name === (kind === "assess" ? "show_level_report" : "save_session_summary")) }];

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

async function getToken(accessToken) {
  const r = await fetch(TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/json", "Authorization": "Bearer " + accessToken, "apikey": ANON_KEY }, body: JSON.stringify({ action: "token", model: MODEL }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.token) throw new Error(j.error || j.message || ("token " + r.status));
  return j.token;
}

async function startSession(opts) {
  const cb = k => (typeof opts[k] === "function" ? opts[k] : () => {});
  const tools = opts.clientTools || {};
  const firstMessage = opts.overrides && opts.overrides.agent && opts.overrides.agent.firstMessage;
  const kind = opts.promptMode || "free";
  const PROMPT = buildPrompt(kind, !!opts.hasHistory), TOOLS = toolsFor(kind);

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
  const flushUser = () => { const t = userText.trim(); userText = ""; if (t) cb("onMessage")({ source: "user", role: "user", message: t }); };
  const flushAgent = () => { const t = agentText.trim(); agentText = ""; if (t) cb("onMessage")({ source: "ai", role: "agent", message: t }); };

  // ---- connection, with automatic resumption when Google rotates the connection ----
  let session = null, closed = false, resumeHandle = null, reconnecting = false, activeId = 0;
  const config = () => ({
    responseModalities: [Modality.AUDIO],
    systemInstruction: PROMPT,
    tools: TOOLS,
    speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE } } },
    inputAudioTranscription: {}, outputAudioTranscription: {},
    // keep the conversation memory bounded in long calls (the instructions themselves are always kept)
    contextWindowCompression: { triggerTokens: 20000, slidingWindow: { targetTokens: 12000 } },
    sessionResumption: resumeHandle ? { handle: resumeHandle } : {}
  });

  async function onToolCall(tc) {
    for (const fc of tc.functionCalls || []) {
      let result;
      try { const fn = tools[fc.name]; result = fn ? await fn(fc.args || {}) : "Unknown tool."; }
      catch (e) { result = "Tool failed: " + (e && e.message || e); }
      if (fc.name === "save_session_summary") result = String(result) + " If you already said the spoken summary and goodbye, say nothing more; otherwise say it once now.";
      try { session && session.sendToolResponse({ functionResponses: [{ id: fc.id, name: fc.name, response: { result: String(result) } }] }); } catch {}
    }
  }
  function onMsg(m) {
    if (m.sessionResumptionUpdate && m.sessionResumptionUpdate.resumable && m.sessionResumptionUpdate.newHandle) resumeHandle = m.sessionResumptionUpdate.newHandle;
    if (m.goAway) reconnect();
    if (m.toolCall) { flushUser(); onToolCall(m.toolCall); }
    const sc = m.serverContent; if (!sc) return;
    if (sc.inputTranscription && sc.inputTranscription.text) userText += sc.inputTranscription.text;
    if (sc.outputTranscription && sc.outputTranscription.text) { flushUser(); agentText += sc.outputTranscription.text; }
    for (const p of (sc.modelTurn && sc.modelTurn.parts) || []) {
      if (p.inlineData && p.inlineData.data && /audio/.test(p.inlineData.mimeType || "audio")) { flushUser(); play(p.inlineData.data); }
    }
    if (sc.interrupted) { stopPlayback(); flushAgent(); }
    if (sc.turnComplete || sc.generationComplete) flushAgent();
  }
  async function connect() {
    const token = await getToken(opts.accessToken);
    const ai = new GoogleGenAI({ apiKey: token, httpOptions: { apiVersion: "v1alpha" } });
    let ready; const setup = new Promise((res, rej) => { ready = { res, rej }; });
    setup.catch(() => {});
    const id = ++activeId; // messages from an older connection are ignored
    const s = await ai.live.connect({
      model: MODEL, config: config(),
      callbacks: {
        onmessage: m => { if (m.setupComplete) ready.res(); if (id === activeId) onMsg(m); },
        onerror: e => { ready.rej(new Error(e && e.message || "connection error")); if (id === activeId && !reconnecting && session) cb("onError")(e && e.message || "connection error"); },
        onclose: e => {
          ready.rej(new Error("closed " + (e && e.code) + " " + (e && e.reason || "")));
          if (id !== activeId || closed || reconnecting || !session) return;
          if (resumeHandle && e && e.code !== 1000) { reconnect(); return; }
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
    const old = session;
    try { await connect(); try { old && old.close(); } catch {} }
    catch (e) { cb("onError")("Connection lost: " + (e && e.message || e)); finish(); }
    finally { reconnecting = false; }
  }
  function finish() {
    if (closed) return; closed = true;
    try { session && session.close(); } catch {}
    stopPlayback(); flushUser(); flushAgent();
    mic.getTracks().forEach(t => t.stop());
    try { inCtx.close(); } catch {} setTimeout(() => { try { outCtx.close(); } catch {} }, 200);
    cb("onDisconnect")();
  }

  try { await connect(); }
  catch (e) { closed = true; mic.getTracks().forEach(t => t.stop()); try { inCtx.close(); outCtx.close(); } catch {} throw e; }

  micNode.port.onmessage = ev => {
    if (closed || micMuted || reconnecting || !session) return;
    try { session.sendRealtimeInput({ audio: { data: b64(ev.data), mimeType: "audio/pcm;rate=16000" } }); } catch {}
  };
  const send = (text, turnComplete) => { if (!closed && session) session.sendClientContent({ turns: [{ role: "user", parts: [{ text }] }], turnComplete }); };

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

window.NellaGemini = { startSession, model: MODEL, buildPrompt, toolsFor };
