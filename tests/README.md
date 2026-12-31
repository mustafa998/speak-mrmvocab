# Nella tests

| Suite | What it checks | Needs |
|---|---|---|
| `node tests/unit.cjs` | 5 programs' content (objectives, lessons, vocabulary, speaking, exercises, final assessment); points, streaks, challenges, badges; the pronunciation judge never scores unclear audio | nothing |
| `node tests/pages.cjs` | every page loads with no errors and no sideways scrolling at 360/390/768/1280 px (guest and signed in); links; the voice instructions and tools of every mode | Playwright |
| `node tests/server.mjs` | sign-in, voice-token function, billing protections, learner data isolation (RLS), memory goes only to its owner | 2 test accounts |
| `node tests/minutes.mjs` | guest 5 min, new email account 10 welcome min, plan tiers | 1 fresh test account |
| `node tests/support.mjs` | contact page: guests and learners can send reports (5 a day), only their own are visible to them, only owners read the inbox and reply | 1 owner test account (`QA_OWNER`) |
| `node tests/conversations.mjs [name…]` | real multi-turn conversations with Nella (Gemini Live): topics, A1 vs C1, corrections one at a time, Arabic help, English only, role play, kids, challenge, level check, lesson, summary, memory across sessions | 2 test accounts; uses real Gemini credit |
| `node tests/usage-meter.mjs` | the Gemini tokens of a call are added up correctly | nothing |
| `psql -d nella_test -v ON_ERROR_STOP=1 -f tests/profit.sql` | cost, income and what is left per subscriber; only the owner can read it | an empty local Postgres database, never the real one |
| `node tests/profit-page.cjs` | the profit section of `stats.html` | Playwright, `python3 -m http.server 8765` |

Accounts come from environment variables (`QA_A`, `QA_B`, `QA_FRESH`, `QA_EMAIL`, `QA_PASSWORD`); no password or key is stored here.
Use throwaway addresses such as `qa-a@example.com`, never a real learner.

## IELTS Speaking Coach
- `node tests/ielts-flow.cjs`: the test timing (part order, 1-minute preparation, 2-minute talk, no interruptions, mock completion, recovery after a dropped call).
- `node tests/ielts-static.cjs`: the 15 Topic Trainer topics, the examiner and coach instructions, other modes unchanged, the minutes wallet, the "not an official score" labels.
- `node tests/ielts-page.cjs` (site served on port 8765): the mock test and practice in a browser with a fake voice engine, the report, recovery, the minutes warning and the IELTS Coach page.
- Database: `supabase/ielts-coach.sql` was tested inside a rolled-back transaction (report saved, bad values refused, IELTS minutes counted separately).
