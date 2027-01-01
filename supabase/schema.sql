-- Nella learner memory: run this once in Supabase → SQL Editor → New query → Run.
-- Safe to run again: it only creates what is missing and replaces the functions.
--
-- Privacy model
--  * Every row belongs to one signed-in learner (user_id = auth.uid()).
--  * Row Level Security: a learner can only READ and DELETE their own rows.
--  * Learners cannot write rows directly. All writes go through the functions
--    below, which always use auth.uid(), so nobody can write into another
--    learner's memory.
--  * Only learning data is stored: no transcripts, no audio.

-- ---------- tables ----------
create table if not exists public.learner_profiles (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  cefr_level  text check (cefr_level in ('A1','A2','B1','B2','C1')),
  level_report jsonb,                 -- last placement report
  goals       text[] not null default '{}',
  next_opener text,                   -- what Nella says first next time
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.learner_mistakes (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references auth.users(id) on delete cascade,
  pattern       text not null,        -- short stable name, e.g. "past simple of irregular verbs"
  category      text not null default 'grammar',
  example_wrong text,
  example_right text,
  times_made    int  not null default 0,
  correct_streak int not null default 0,
  status        text not null default 'active' check (status in ('active','improving','mastered')),
  first_seen    timestamptz not null default now(),
  last_seen     timestamptz not null default now(),
  unique (user_id, pattern)
);

create table if not exists public.learner_vocab (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  word       text not null,
  meaning    text,
  kind       text not null check (kind in ('learned','difficult')),
  times_seen int  not null default 1,
  last_seen  timestamptz not null default now(),
  unique (user_id, word, kind)
);

create table if not exists public.learner_corrections (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  wrong      text not null,
  correct    text not null,
  note       text,
  created_at timestamptz not null default now()
);

create table if not exists public.learner_topics (
  user_id        uuid not null references auth.users(id) on delete cascade,
  topic          text not null,
  times          int  not null default 1,
  last_practised timestamptz not null default now(),
  primary key (user_id, topic)
);

create table if not exists public.learner_sessions (
  id            bigint generated always as identity primary key,
  user_id       uuid not null references auth.users(id) on delete cascade,
  created_at    timestamptz not null default now(),
  did_well      text[] not null default '{}',
  corrections   jsonb  not null default '[]',
  new_vocabulary jsonb not null default '[]',
  topics        text[] not null default '{}',
  practice_goal text,
  level_estimate text
);

create index if not exists learner_mistakes_user on public.learner_mistakes(user_id);
create index if not exists learner_vocab_user on public.learner_vocab(user_id);
create index if not exists learner_corrections_user on public.learner_corrections(user_id, created_at desc);
create index if not exists learner_sessions_user on public.learner_sessions(user_id, created_at desc);

-- ---------- row level security: read and delete your own rows only ----------
do $$
declare t text;
begin
  foreach t in array array['learner_profiles','learner_mistakes','learner_vocab','learner_corrections','learner_topics','learner_sessions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "own rows: read" on public.%I', t);
    execute format('drop policy if exists "own rows: delete" on public.%I', t);
    execute format('create policy "own rows: read" on public.%I for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format('create policy "own rows: delete" on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t);
    execute format('revoke insert, update on public.%I from anon, authenticated', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- ---------- helpers ----------
create or replace function public._clip(t text, n int) returns text
language sql immutable as $$ select nullif(left(btrim(coalesce(t,'')), n), '') $$;

-- ---------- save a placement (level check) result ----------
create or replace function public.save_level_report(report jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); lvl text := upper(report->>'level');
begin
  if uid is null then raise exception 'not signed in'; end if;
  if lvl not in ('A1','A2','B1','B2','C1') then raise exception 'bad level'; end if;
  insert into learner_profiles(user_id, cefr_level, level_report, goals, updated_at)
  values (uid, lvl, report,
          coalesce(array(select _clip(x, 200) from jsonb_array_elements_text(coalesce(report->'goals','[]')) x limit 6), '{}'),
          now())
  on conflict (user_id) do update
    set cefr_level = excluded.cefr_level, level_report = excluded.level_report,
        goals = case when cardinality(excluded.goals) > 0 then excluded.goals else learner_profiles.goals end,
        updated_at = now();
end $$;

-- ---------- save the end-of-session summary + update the error memory ----------
-- s = the arguments of Nella's save_session_summary tool
create or replace function public.record_session(s jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  m jsonb; v jsonb; c jsonb; w text; t text; lvl text := upper(s->>'level_estimate');
begin
  if uid is null then raise exception 'not signed in'; end if;

  insert into learner_profiles(user_id) values (uid) on conflict do nothing;

  -- error memory: count each mistake pattern; 3 correct uses in a row = mastered
  for m in select * from jsonb_array_elements(coalesce(s->'mistake_patterns','[]')) limit 12 loop
    continue when _clip(m->>'pattern', 120) is null;
    if m->>'status' = 'used_correctly' then
      update learner_mistakes set
        correct_streak = correct_streak + 1,
        status = case when correct_streak + 1 >= 3 then 'mastered' else 'improving' end,
        last_seen = now()
      where user_id = uid and pattern = lower(_clip(m->>'pattern', 120));
    else
      insert into learner_mistakes(user_id, pattern, category, example_wrong, example_right, times_made)
      values (uid, lower(_clip(m->>'pattern', 120)), coalesce(_clip(m->>'category', 40), 'grammar'),
              _clip(m->>'wrong', 300), _clip(m->>'right', 300), 1)
      on conflict (user_id, pattern) do update set
        times_made = learner_mistakes.times_made + 1,
        correct_streak = 0, status = 'active', last_seen = now(),
        example_wrong = coalesce(excluded.example_wrong, learner_mistakes.example_wrong),
        example_right = coalesce(excluded.example_right, learner_mistakes.example_right);
    end if;
  end loop;

  for c in select * from jsonb_array_elements(coalesce(s->'corrections','[]')) limit 10 loop
    continue when _clip(c->>'wrong', 300) is null or _clip(c->>'right', 300) is null;
    insert into learner_corrections(user_id, wrong, correct, note)
    values (uid, _clip(c->>'wrong', 300), _clip(c->>'right', 300), _clip(c->>'note', 200));
  end loop;
  -- keep only the latest 100 corrected sentences
  delete from learner_corrections where user_id = uid and id not in
    (select id from learner_corrections where user_id = uid order by created_at desc limit 100);

  for v in select * from jsonb_array_elements(coalesce(s->'new_vocabulary','[]')) limit 15 loop
    continue when _clip(v->>'word', 60) is null;
    insert into learner_vocab(user_id, word, meaning, kind)
    values (uid, lower(_clip(v->>'word', 60)), _clip(v->>'meaning', 160), 'learned')
    on conflict (user_id, word, kind) do update set times_seen = learner_vocab.times_seen + 1, last_seen = now(),
      meaning = coalesce(excluded.meaning, learner_vocab.meaning);
  end loop;

  for w in select jsonb_array_elements_text(coalesce(s->'difficult_words','[]')) limit 15 loop
    continue when _clip(w, 60) is null;
    insert into learner_vocab(user_id, word, kind) values (uid, lower(_clip(w, 60)), 'difficult')
    on conflict (user_id, word, kind) do update set times_seen = learner_vocab.times_seen + 1, last_seen = now();
  end loop;

  for t in select jsonb_array_elements_text(coalesce(s->'topics','[]')) limit 6 loop
    continue when _clip(t, 80) is null;
    insert into learner_topics(user_id, topic) values (uid, lower(_clip(t, 80)))
    on conflict (user_id, topic) do update set times = learner_topics.times + 1, last_practised = now();
  end loop;

  insert into learner_sessions(user_id, did_well, corrections, new_vocabulary, topics, practice_goal, level_estimate)
  values (uid,
    coalesce(array(select _clip(x, 200) from jsonb_array_elements_text(coalesce(s->'did_well','[]')) x limit 4), '{}'),
    coalesce(s->'corrections','[]'), coalesce(s->'new_vocabulary','[]'),
    coalesce(array(select _clip(x, 80) from jsonb_array_elements_text(coalesce(s->'topics','[]')) x limit 6), '{}'),
    _clip(s->>'practice_goal', 300),
    case when lvl in ('A1','A2','B1','B2','C1') then lvl end);
  -- keep only the latest 50 session summaries
  delete from learner_sessions where user_id = uid and id not in
    (select id from learner_sessions where user_id = uid order by created_at desc limit 50);

  update learner_profiles set
    next_opener = coalesce(_clip(s->>'next_opener', 300), next_opener),
    goals = case when _clip(s->>'practice_goal', 300) is not null
                 then (array[_clip(s->>'practice_goal', 300)] || goals)[1:6] else goals end,
    cefr_level = case when lvl in ('A1','A2','B1','B2','C1') and cefr_level is null then lvl else cefr_level end,
    updated_at = now()
  where user_id = uid;
end $$;

-- ---------- what Nella needs at the start of a call (small and prioritised) ----------
create or replace function public.get_learner_context()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'level', p.cefr_level,
    'goals', coalesce(p.goals, '{}'),
    'next_opener', p.next_opener,
    -- most important weaknesses: how often x how recent
    'focus_mistakes', coalesce((select jsonb_agg(x) from (
        select pattern, example_wrong, example_right, times_made, status
        from learner_mistakes where user_id = auth.uid() and status <> 'mastered'
        order by times_made * exp(-extract(epoch from now() - last_seen) / 1209600.0) desc limit 4) x), '[]'),
    'mastered_recently', coalesce((select jsonb_agg(pattern) from (
        select pattern from learner_mistakes where user_id = auth.uid() and status = 'mastered'
        order by last_seen desc limit 3) x), '[]'),
    'difficult_words', coalesce((select jsonb_agg(word) from (
        select word from learner_vocab where user_id = auth.uid() and kind = 'difficult'
        order by times_seen desc, last_seen desc limit 6) x), '[]'),
    'recent_vocabulary', coalesce((select jsonb_agg(word) from (
        select word from learner_vocab where user_id = auth.uid() and kind = 'learned'
        order by last_seen desc limit 8) x), '[]'),
    'recent_topics', coalesce((select jsonb_agg(topic) from (
        select topic from learner_topics where user_id = auth.uid() order by last_practised desc limit 6) x), '[]'),
    'last_session', (select jsonb_build_object('date', created_at::date, 'did_well', did_well,
        'practice_goal', practice_goal, 'topics', topics)
        from learner_sessions where user_id = auth.uid() order by created_at desc limit 1),
    'sessions_count', (select count(*) from learner_sessions where user_id = auth.uid())
  )
  from (select auth.uid() as uid) u
  left join learner_profiles p on p.user_id = u.uid
  where u.uid is not null
$$;

-- ---------- delete: all learning data, or the whole account ----------
-- (programs) structured programs: lesson progress ----------
create table if not exists public.learner_program_progress (
  user_id     uuid not null references auth.users(id) on delete cascade,
  program     text not null check (program ~ '^[a-z0-9-]{1,24}$'),
  lesson      text not null check (lesson ~ '^[a-z0-9-]{1,24}$'),
  speak_score int check (speak_score between 0 and 100),   -- Nella's score for the speaking lesson
  ex_score    int check (ex_score between 0 and 100),      -- best score in the on-page exercise
  passed      boolean not null default false,
  feedback    jsonb,                                       -- did_well / to_improve from Nella
  updated_at  timestamptz not null default now(),
  primary key (user_id, program, lesson)
);
alter table public.learner_program_progress enable row level security;
drop policy if exists "own rows: read" on public.learner_program_progress;
drop policy if exists "own rows: delete" on public.learner_program_progress;
create policy "own rows: read" on public.learner_program_progress for select to authenticated using (user_id = (select auth.uid()));
create policy "own rows: delete" on public.learner_program_progress for delete to authenticated using (user_id = (select auth.uid()));
revoke insert, update on public.learner_program_progress from anon, authenticated;
revoke all on public.learner_program_progress from anon;

-- p = { program, lesson, kind: 'speaking'|'exercise', score, passed?, did_well?, to_improve? }
create or replace function public.save_lesson_progress(p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); sc int := greatest(0, least(100, coalesce((p->>'score')::int, 0)));
begin
  if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false) then raise exception 'not signed in'; end if;
  if p->>'kind' not in ('speaking','exercise') then raise exception 'bad kind'; end if;
  insert into learner_program_progress(user_id, program, lesson, speak_score, ex_score, passed, feedback)
  values (uid, p->>'program', p->>'lesson',
          case when p->>'kind' = 'speaking' then sc end,
          case when p->>'kind' = 'exercise' then sc end,
          p->>'kind' = 'speaking' and coalesce((p->>'passed')::boolean, sc >= 60),
          case when p->>'kind' = 'speaking' then jsonb_build_object(
            'did_well', coalesce(array(select _clip(x, 160) from jsonb_array_elements_text(coalesce(p->'did_well','[]')) x limit 3), '{}'),
            'to_improve', coalesce(array(select _clip(x, 160) from jsonb_array_elements_text(coalesce(p->'to_improve','[]')) x limit 3), '{}')) end)
  on conflict (user_id, program, lesson) do update set
    speak_score = case when p->>'kind' = 'speaking' then greatest(coalesce(learner_program_progress.speak_score, 0), excluded.speak_score) else learner_program_progress.speak_score end,
    ex_score    = case when p->>'kind' = 'exercise' then greatest(coalesce(learner_program_progress.ex_score, 0), excluded.ex_score) else learner_program_progress.ex_score end,
    passed      = learner_program_progress.passed or excluded.passed,
    feedback    = coalesce(excluded.feedback, learner_program_progress.feedback),
    updated_at  = now();
end $$;

create or replace function public.delete_my_learning_data()
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  delete from learner_sessions    where user_id = uid;
  delete from learner_corrections where user_id = uid;
  delete from learner_vocab       where user_id = uid;
  delete from learner_mistakes    where user_id = uid;
  delete from learner_topics      where user_id = uid;
  delete from learner_program_progress where user_id = uid;
  delete from learner_profiles    where user_id = uid;
end $$;


create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public, auth as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  perform public.delete_my_learning_data();
  delete from auth.users where id = uid;   -- removes the sign-in too
end $$;

-- only signed-in learners may call these; nobody else
revoke all on function public.save_level_report(jsonb), public.record_session(jsonb), public.get_learner_context(),
  public.delete_my_learning_data(), public.delete_my_account(), public._clip(text,int) from public, anon;
grant execute on function public.save_level_report(jsonb), public.record_session(jsonb), public.get_learner_context(),
  public.delete_my_learning_data(), public.delete_my_account() to authenticated;
revoke all on function public.save_lesson_progress(jsonb) from public, anon;
grant execute on function public.save_lesson_progress(jsonb) to authenticated;
-- (dashboard) real measurements for the progress dashboard ----------
-- Each call: its kind, length, and the learner's own measured speaking (seconds the microphone heard
-- them, words in their transcript, turns). No transcript or audio is stored.
alter table public.learner_sessions add column if not exists kind text not null default 'practice'
  check (kind in ('practice','lesson','final','level_check'));
alter table public.learner_sessions add column if not exists mode text;
alter table public.learner_sessions add column if not exists lesson_ref text;
alter table public.learner_sessions add column if not exists score int check (score between 0 and 100);
alter table public.learner_sessions add column if not exists duration_sec int check (duration_sec between 0 and 14400);
alter table public.learner_sessions add column if not exists learner_talk_sec int check (learner_talk_sec between 0 and 14400);
alter table public.learner_sessions add column if not exists learner_words int check (learner_words between 0 and 100000);
alter table public.learner_sessions add column if not exists learner_turns int check (learner_turns between 0 and 10000);
-- when a word was first learned (for "new vocabulary this week / month")
alter table public.learner_vocab add column if not exists first_seen timestamptz;
update public.learner_vocab set first_seen = last_seen where first_seen is null;
alter table public.learner_vocab alter column first_seen set default now();
alter table public.learner_vocab alter column first_seen set not null;

-- every level check, so skills can be followed over time
create table if not exists public.learner_level_history (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  level      text not null check (level in ('A1','A2','B1','B2','C1')),
  report     jsonb not null
);
create index if not exists learner_level_history_user on public.learner_level_history(user_id, created_at desc);
alter table public.learner_level_history enable row level security;
drop policy if exists "own rows: read" on public.learner_level_history;
drop policy if exists "own rows: delete" on public.learner_level_history;
create policy "own rows: read" on public.learner_level_history for select to authenticated using (user_id = (select auth.uid()));
create policy "own rows: delete" on public.learner_level_history for delete to authenticated using (user_id = (select auth.uid()));
revoke insert, update on public.learner_level_history from anon, authenticated;
revoke all on public.learner_level_history from anon;
-- the level checks already saved become the first history entry
insert into public.learner_level_history(user_id, created_at, level, report)
select user_id, updated_at, cefr_level, level_report from public.learner_profiles p
where cefr_level is not null and level_report is not null
  and not exists (select 1 from public.learner_level_history h where h.user_id = p.user_id);

create or replace function public.save_level_report(report jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); lvl text := upper(report->>'level');
begin
  if uid is null then raise exception 'not signed in'; end if;
  if lvl not in ('A1','A2','B1','B2','C1') then raise exception 'bad level'; end if;
  insert into learner_profiles(user_id, cefr_level, level_report, goals, updated_at)
  values (uid, lvl, report,
          coalesce(array(select _clip(x, 200) from jsonb_array_elements_text(coalesce(report->'goals','[]')) x limit 6), '{}'),
          now())
  on conflict (user_id) do update
    set cefr_level = excluded.cefr_level, level_report = excluded.level_report,
        goals = case when cardinality(excluded.goals) > 0 then excluded.goals else learner_profiles.goals end,
        updated_at = now();
  insert into learner_level_history(user_id, level, report) values (uid, lvl, report);
  delete from learner_level_history where user_id = uid and id not in
    (select id from learner_level_history where user_id = uid order by created_at desc limit 100);
end $$;

-- one row per call: s = Nella's summary (may be empty) + s.metrics measured by the page
create or replace function public.record_session(s jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  m jsonb; v jsonb; c jsonb; w text; t text; lvl text := upper(s->>'level_estimate');
  mt jsonb := coalesce(s->'metrics', '{}');
  k text := coalesce(mt->>'kind', 'practice');
  num int;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if k not in ('practice','lesson','final','level_check') then k := 'practice'; end if;

  insert into learner_profiles(user_id) values (uid) on conflict do nothing;

  for m in select * from jsonb_array_elements(coalesce(s->'mistake_patterns','[]')) limit 12 loop
    continue when _clip(m->>'pattern', 120) is null;
    if m->>'status' = 'used_correctly' then
      update learner_mistakes set
        correct_streak = correct_streak + 1,
        status = case when correct_streak + 1 >= 3 then 'mastered' else 'improving' end,
        last_seen = now()
      where user_id = uid and pattern = lower(_clip(m->>'pattern', 120));
    else
      insert into learner_mistakes(user_id, pattern, category, example_wrong, example_right, times_made)
      values (uid, lower(_clip(m->>'pattern', 120)), coalesce(_clip(m->>'category', 40), 'grammar'),
              _clip(m->>'wrong', 300), _clip(m->>'right', 300), 1)
      on conflict (user_id, pattern) do update set
        times_made = learner_mistakes.times_made + 1,
        correct_streak = 0, status = 'active', last_seen = now(),
        example_wrong = coalesce(excluded.example_wrong, learner_mistakes.example_wrong),
        example_right = coalesce(excluded.example_right, learner_mistakes.example_right);
    end if;
  end loop;

  for c in select * from jsonb_array_elements(coalesce(s->'corrections','[]')) limit 10 loop
    continue when _clip(c->>'wrong', 300) is null or _clip(c->>'right', 300) is null;
    insert into learner_corrections(user_id, wrong, correct, note)
    values (uid, _clip(c->>'wrong', 300), _clip(c->>'right', 300), _clip(c->>'note', 200));
  end loop;
  delete from learner_corrections where user_id = uid and id not in
    (select id from learner_corrections where user_id = uid order by created_at desc limit 100);

  for v in select * from jsonb_array_elements(coalesce(s->'new_vocabulary','[]')) limit 15 loop
    continue when _clip(v->>'word', 60) is null;
    insert into learner_vocab(user_id, word, meaning, kind)
    values (uid, lower(_clip(v->>'word', 60)), _clip(v->>'meaning', 160), 'learned')
    on conflict (user_id, word, kind) do update set times_seen = learner_vocab.times_seen + 1, last_seen = now(),
      meaning = coalesce(excluded.meaning, learner_vocab.meaning);
  end loop;

  for w in select jsonb_array_elements_text(coalesce(s->'difficult_words','[]')) limit 15 loop
    continue when _clip(w, 60) is null;
    insert into learner_vocab(user_id, word, kind) values (uid, lower(_clip(w, 60)), 'difficult')
    on conflict (user_id, word, kind) do update set times_seen = learner_vocab.times_seen + 1, last_seen = now();
  end loop;

  for t in select jsonb_array_elements_text(coalesce(s->'topics','[]')) limit 6 loop
    continue when _clip(t, 80) is null;
    insert into learner_topics(user_id, topic) values (uid, lower(_clip(t, 80)))
    on conflict (user_id, topic) do update set times = learner_topics.times + 1, last_practised = now();
  end loop;

  insert into learner_sessions(user_id, did_well, corrections, new_vocabulary, topics, practice_goal, level_estimate,
                               kind, mode, lesson_ref, score, duration_sec, learner_talk_sec, learner_words, learner_turns)
  values (uid,
    coalesce(array(select _clip(x, 200) from jsonb_array_elements_text(coalesce(s->'did_well','[]')) x limit 4), '{}'),
    coalesce(s->'corrections','[]'), coalesce(s->'new_vocabulary','[]'),
    coalesce(array(select _clip(x, 80) from jsonb_array_elements_text(coalesce(s->'topics','[]')) x limit 6), '{}'),
    _clip(s->>'practice_goal', 300),
    case when lvl in ('A1','A2','B1','B2','C1') then lvl end,
    k, _clip(mt->>'mode', 24), case when mt->>'lesson' ~ '^[a-z0-9-]{1,24}\.[a-z0-9-]{1,24}$' then mt->>'lesson' end,
    case when mt->>'score' ~ '^\d{1,3}$' and (mt->>'score')::int <= 100 then (mt->>'score')::int end,
    case when mt->>'duration_sec' ~ '^\d{1,5}$' then least((mt->>'duration_sec')::int, 14400) end,
    case when mt->>'talk_sec' ~ '^\d{1,5}$' then least((mt->>'talk_sec')::int, 14400) end,
    case when mt->>'words' ~ '^\d{1,6}$' then least((mt->>'words')::int, 100000) end,
    case when mt->>'turns' ~ '^\d{1,5}$' then least((mt->>'turns')::int, 10000) end);
  -- keep the latest 1000 calls (enough for monthly reports and totals)
  delete from learner_sessions where user_id = uid and id not in
    (select id from learner_sessions where user_id = uid order by created_at desc limit 1000);

  update learner_profiles set
    next_opener = coalesce(_clip(s->>'next_opener', 300), next_opener),
    goals = case when _clip(s->>'practice_goal', 300) is not null
                 then (array[_clip(s->>'practice_goal', 300)] || goals)[1:6] else goals end,
    cefr_level = case when lvl in ('A1','A2','B1','B2','C1') and cefr_level is null then lvl else cefr_level end,
    updated_at = now()
  where user_id = uid;
end $$;

-- the opener and memory only use practice summaries
create or replace function public.get_learner_context()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'level', p.cefr_level,
    'goals', coalesce(p.goals, '{}'),
    'next_opener', p.next_opener,
    'focus_mistakes', coalesce((select jsonb_agg(x) from (
        select pattern, example_wrong, example_right, times_made, status
        from learner_mistakes where user_id = auth.uid() and status <> 'mastered'
        order by times_made * exp(-extract(epoch from now() - last_seen) / 1209600.0) desc limit 4) x), '[]'),
    'mastered_recently', coalesce((select jsonb_agg(pattern) from (
        select pattern from learner_mistakes where user_id = auth.uid() and status = 'mastered'
        order by last_seen desc limit 3) x), '[]'),
    'difficult_words', coalesce((select jsonb_agg(word) from (
        select word from learner_vocab where user_id = auth.uid() and kind = 'difficult'
        order by times_seen desc, last_seen desc limit 6) x), '[]'),
    'recent_vocabulary', coalesce((select jsonb_agg(word) from (
        select word from learner_vocab where user_id = auth.uid() and kind = 'learned'
        order by last_seen desc limit 8) x), '[]'),
    'recent_topics', coalesce((select jsonb_agg(topic) from (
        select topic from learner_topics where user_id = auth.uid() order by last_practised desc limit 6) x), '[]'),
    'last_session', (select jsonb_build_object('date', created_at::date, 'did_well', did_well,
        'practice_goal', practice_goal, 'topics', topics)
        from learner_sessions where user_id = auth.uid() and kind in ('practice','lesson') and cardinality(did_well) > 0
        order by created_at desc limit 1),
    'sessions_count', (select count(*) from learner_sessions where user_id = auth.uid())
  )
  from (select auth.uid() as uid) u
  left join learner_profiles p on p.user_id = u.uid
  where u.uid is not null
$$;

create or replace function public.delete_my_learning_data()
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  delete from learner_sessions    where user_id = uid;
  delete from learner_corrections where user_id = uid;
  delete from learner_vocab       where user_id = uid;
  delete from learner_mistakes    where user_id = uid;
  delete from learner_topics      where user_id = uid;
  delete from learner_program_progress where user_id = uid;
  delete from learner_level_history where user_id = uid;
  delete from learner_profiles    where user_id = uid;
end $$;
revoke all on function public.save_level_report(jsonb), public.record_session(jsonb), public.get_learner_context(), public.delete_my_learning_data() from public, anon;
grant execute on function public.save_level_report(jsonb), public.record_session(jsonb), public.get_learner_context(), public.delete_my_learning_data() to authenticated;
-- ---------- Pronunciation practice ----------
-- speak rows were written only by the pron-assess server function (real Azure pronunciation assessment; retired with the Pronunciation page);
-- listen / stress rows are the learner's own quiz answers, saved through save_pron_practice.
create table if not exists public.learner_pron_attempts (
  id bigserial primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('speak','listen','stress')),
  item text not null check (char_length(item) <= 120),
  sound text check (char_length(sound) <= 40),
  correct boolean,                 -- listen / stress answers
  judged boolean,                  -- speak: true only when the audio was clear enough to judge
  accuracy numeric(5,1), fluency numeric(5,1), completeness numeric(5,1), prosody numeric(5,1),
  problems jsonb not null default '[]'::jsonb
);
create index if not exists learner_pron_attempts_user_time on public.learner_pron_attempts(user_id, created_at desc);
alter table public.learner_pron_attempts enable row level security;
drop policy if exists "read own pron" on public.learner_pron_attempts;
create policy "read own pron" on public.learner_pron_attempts for select using (auth.uid() = user_id);
drop policy if exists "delete own pron" on public.learner_pron_attempts;
create policy "delete own pron" on public.learner_pron_attempts for delete using (auth.uid() = user_id);
revoke insert, update on public.learner_pron_attempts from anon, authenticated;

-- daily cap on assessments (cost control); only the server function touches it
create table if not exists public.pron_usage (user_id uuid not null, day date not null, n int not null default 0, primary key (user_id, day));
alter table public.pron_usage enable row level security;
revoke all on public.pron_usage from anon, authenticated;

create or replace function public.save_pron_practice(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); anon boolean := coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false);
begin
  if uid is null then raise exception 'not signed in'; end if;
  if anon then return; end if;                                    -- guests: nothing saved
  if (p->>'kind') not in ('listen','stress') then raise exception 'bad kind'; end if;
  if coalesce(p->>'item','') !~ '^[A-Za-z0-9 .,''?!/-]{1,120}$' then raise exception 'bad item'; end if;
  if (p->>'sound') is not null and (p->>'sound') !~ '^[a-z0-9-]{1,40}$' then raise exception 'bad sound'; end if;
  insert into learner_pron_attempts(user_id, kind, item, sound, correct)
  values (uid, p->>'kind', p->>'item', p->>'sound', (p->>'correct')::boolean);
  delete from learner_pron_attempts where user_id = uid and id not in
    (select id from learner_pron_attempts where user_id = uid order by created_at desc limit 3000);
end $$;
revoke all on function public.save_pron_practice(jsonb) from public, anon;
grant execute on function public.save_pron_practice(jsonb) to authenticated;

create or replace function public.delete_my_learning_data() returns void
language plpgsql security definer set search_path to 'public' as $function$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  delete from learner_sessions    where user_id = uid;
  delete from learner_corrections where user_id = uid;
  delete from learner_vocab       where user_id = uid;
  delete from learner_mistakes    where user_id = uid;
  delete from learner_topics      where user_id = uid;
  delete from learner_program_progress where user_id = uid;
  delete from learner_level_history where user_id = uid;
  delete from learner_pron_attempts where user_id = uid;
  delete from pron_usage          where user_id = uid;
  delete from learner_profiles    where user_id = uid;
end $function$;

-- ===== Challenges & gamification (applied as migration gamification_challenges) =====
alter table public.learner_sessions add column if not exists challenge_ref text
  check (challenge_ref is null or challenge_ref ~ '^(daily:[0-9]{4}-[0-9]{2}-[0-9]{2}|d30:[0-9]{1,2})$');
alter table public.learner_profiles add column if not exists game jsonb not null default '{}';
-- record_session also stores metrics.challenge in challenge_ref
do $mig$
declare d text := pg_get_functiondef('public.record_session(jsonb)'::regprocedure);
begin
  if position('challenge_ref' in d) = 0 then
    d := replace(d, 'learner_words, learner_turns)', 'learner_words, learner_turns, challenge_ref)');
    d := replace(d, 'then least((mt->>''turns'')::int, 10000) end);',
      'then least((mt->>''turns'')::int, 10000) end,
    case when mt->>''challenge'' ~ ''^(daily:[0-9]{4}-[0-9]{2}-[0-9]{2}|d30:([1-9]|[12][0-9]|30))$'' then mt->>''challenge'' end);');
    if position('challenge_ref)' in d) = 0 or position('mt->>''challenge''' in d) = 0 then raise exception 'record_session patch failed'; end if;
    execute d;
  end if;
end $mig$;
create or replace function public.save_game_settings(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); g jsonb; k text;
begin
  if uid is null then raise exception 'not signed in'; end if;
  if (select is_anonymous from auth.users where id = uid) then raise exception 'guests cannot save'; end if;
  insert into learner_profiles(user_id) values (uid) on conflict do nothing;
  select game into g from learner_profiles where user_id = uid;
  g := coalesce(g, '{}');
  if p ? 'weekly_goal_min' and (p->>'weekly_goal_min') ~ '^[0-9]{1,3}$' and (p->>'weekly_goal_min')::int between 5 and 300 then
    g := g || jsonb_build_object('weekly_goal_min', (p->>'weekly_goal_min')::int); end if;
  foreach k in array array['w7_start','d30_start'] loop
    if p ? k and (p->>k) ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+Z$' then g := g || jsonb_build_object(k, p->>k); end if;
  end loop;
  update learner_profiles set game = g, updated_at = now() where user_id = uid;
  return g;
end $$;
revoke all on function public.save_game_settings(jsonb) from public, anon;
grant execute on function public.save_game_settings(jsonb) to authenticated;

-- ===== Voice minutes (applied as migration voice_minutes) =====
-- guest: 5 min once · email account: 10 welcome min, then 3 min a day from the next day
-- subscriber (row in voice_plans): 20 min a day + unused minutes from yesterday (max 5). Day = Africa/Khartoum.
-- The gemini-token function checks voice_status before giving a token; the token expires when the minutes end.
create table if not exists public.voice_calls (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  ended_at timestamptz,
  guest boolean not null default false,
  ip_hash text
);
create index if not exists voice_calls_user on public.voice_calls(user_id, started_at desc);
create index if not exists voice_calls_ip on public.voice_calls(ip_hash, started_at desc) where ip_hash is not null;
alter table public.voice_calls enable row level security;
drop policy if exists "own calls" on public.voice_calls;
create policy "own calls" on public.voice_calls for select using (auth.uid() = user_id);
revoke insert, update, delete on public.voice_calls from anon, authenticated;
create table if not exists public.voice_plans (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null default 'subscriber' check (plan in ('subscriber')),
  active_until timestamptz,
  note text,
  updated_at timestamptz not null default now()
);
alter table public.voice_plans enable row level security;
drop policy if exists "own plan" on public.voice_plans;
create policy "own plan" on public.voice_plans for select using (auth.uid() = user_id);
revoke insert, update, delete on public.voice_plans from anon, authenticated;
create or replace function public._call_sec(c public.voice_calls)
returns int language sql immutable as $$
  select greatest(0, floor(extract(epoch from (least(coalesce(c.ended_at, now()), c.expires_at) - c.started_at))))::int
$$;
create or replace function public.voice_status(uid uuid, is_guest boolean)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  tz constant text := 'Africa/Khartoum';
  today date := (now() at time zone tz)::date;
  t0 timestamptz := (today::timestamp at time zone tz);
  used_today int; used_before int; used_yday int; total int; rem int; plan text; reason text := null;
  sub boolean;
begin
  select coalesce(sum(public._call_sec(c)) filter (where c.started_at >= t0), 0),
         coalesce(sum(public._call_sec(c)) filter (where c.started_at < t0), 0),
         coalesce(sum(public._call_sec(c)) filter (where c.started_at >= t0 - interval '1 day' and c.started_at < t0), 0)
    into used_today, used_before, used_yday
    from voice_calls c where c.user_id = uid;
  total := used_today + used_before;
  sub := exists (select 1 from voice_plans p where p.user_id = uid and (p.active_until is null or p.active_until > now()));
  if sub and not is_guest then
    plan := 'subscriber';
    rem := 1200 + least(300, greatest(0, 1200 - used_yday)) - used_today;
    if rem <= 0 then reason := 'sub_used'; end if;
  elsif is_guest then
    plan := 'guest';
    rem := 300 - total;
    if rem <= 0 then reason := 'guest_used'; end if;
  else
    plan := 'free';
    if used_before + used_today < 600 then
      plan := 'welcome'; rem := 600 - total;
    elsif used_before < 600 then
      rem := 0; reason := 'welcome_used';
    else
      rem := 180 - used_today;
      if rem <= 0 then reason := 'daily_used'; end if;
    end if;
  end if;
  return jsonb_build_object('plan', plan, 'remaining_sec', greatest(0, rem), 'used_today_sec', used_today,
    'reason', reason, 'tz', tz, 'next_reset', (t0 + interval '1 day'));
end $$;
revoke all on function public.voice_status(uuid, boolean) from public, anon, authenticated;
revoke all on function public._call_sec(public.voice_calls) from public, anon;

-- ===== Subscriptions by email (applied as migration voice_plan_emails) =====
-- A confirmed account whose email is listed here counts as a subscriber, even if it signs up later.
create table if not exists public.voice_plan_emails (
  email text primary key check (email = lower(email)),
  active_until timestamptz,
  note text,
  updated_at timestamptz not null default now()
);
alter table public.voice_plan_emails enable row level security;
revoke all on public.voice_plan_emails from anon, authenticated;
-- voice_status also checks: exists (voice_plan_emails e join auth.users u on lower(u.email) = e.email
--   where u.id = uid and u.email_confirmed_at is not null and (e.active_until is null or e.active_until > now()))
-- The owner's email is added in the dashboard (Table editor -> voice_plan_emails), not in this file.

-- ===== Unlimited minutes (applied as migration voice_unlimited) =====
-- voice_plans.unlimited / voice_plan_emails.unlimited = true -> plan 'unlimited' (remaining 86400 s; each token still lasts at most 20 min, then the call reconnects).
alter table public.voice_plan_emails add column if not exists unlimited boolean not null default false;
alter table public.voice_plans add column if not exists unlimited boolean not null default false;

-- ===== Free / Premium plans (applied as migration plans_free_premium) =====
-- app_settings: premium_gating (false until payments go live), payments_enabled (false).
-- voice_plans gains status/provider/provider ids (written by the billing webhook).
-- plan_tier(uid) -> free | premium | owner ; premium_access(uid) = gating off OR premium/owner.
-- my_plan() -> what the page shows. get_learner_context() (memory) and save_lesson_progress() (programs)
-- return null / raise 'premium_required' without premium access. Restrictive select policy
-- "free plan: 14 days" on learner_sessions, learner_level_history, learner_pron_attempts.
-- The full SQL is in the migration history of the Supabase project.

-- ===== Paddle billing (applied as migration paddle_billing) =====
-- voice_plans: status adds 'paused'; new columns provider_event_at, billing_interval, cancel_at.
-- billing_events(event_id pk, event_type, received_at, user_id, payload): each Paddle event applied once.
-- my_plan() also returns status, interval, cancel_at, can_manage.

-- ===== Self-service refund (applied as migration paddle_refund_button) =====
-- voice_plans.period_started_at (start of the paid period, from Paddle).
-- billing_refunds: one self-service refund per learner (transaction_id unique); no client access.
-- my_plan() returns refund_until = period start + 10 days while the learner has no refund yet.

-- ---------------------------------------------------------------------------
-- Contact & help (contact.html): problem reports, suggestions, payment and account questions.
-- Table public.support_messages (RLS on, no direct client access; deleted with the account).
-- send_support_message(p jsonb): signed-in learners and guests (guests must give an email);
--   5 messages a day per learner, 10 a day per connection (hashed). my_support_messages(): own messages + reply.
-- support_inbox(status) / support_update(id, status, reply): owner accounts only (plan_tier = 'owner').
-- ---------------------------------------------------------------------------
-- Email to the owner on each new message: trigger support_messages_notify (pg_net) calls the
-- support-notify Edge Function with the message id; it emails through Resend and sets notified_at.
-- Secrets: RESEND_API_KEY, NOTIFY_EMAIL (optional NOTIFY_FROM).
-- Replies: trigger support_messages_reply_notify calls support-notify with kind "reply" when the owner saves a
-- reply; it emails the learner (if they gave an email) and sets reply_emailed_at. Owner recipients come from
-- _support_owner_emails() (unlimited accounts). Sender: Nella <nella@mail.mrmvocab.com> (domain verified in Resend).
-- public_settings(): payments_enabled / premium_gating, readable without sign-in (plans page for visitors).
-- record_session needs a real call: the caller's voice_calls row from the last 6 hours (running, or ended
-- in the last 30 min) without a summary yet (learner_sessions.call_id, unique). A second summary for the
-- same call is ignored; durations are capped at the call's real length + 60 s. Else: no_recent_call.
-- premium_access(uid) answers only about auth.uid() (false for anyone else); RLS rules use it.
-- _has_recent_call(uid): a call started in the last 6 h, running or ended in the last 30 min.
-- save_level_report: needs a recent call, except the account's first level (moving a level found on the
-- device into a new account after sign-in). save_lesson_progress: "speaking" results need a recent call;
-- "exercise" results (programs page, no call) do not. Else: no_recent_call.
-- Lifecycle emails (Edge Function lifecycle-email, verify_jwt off, secret RESEND_API_KEY):
-- trigger nella_on_email_confirmed on auth.users -> welcome email once (email_log); pg_cron job
-- 'nella-nudge-emails' (hourly, :17) -> reminder to learners confirmed 2-7 days ago with no call
-- (_nudge_candidates, owners excluded); unsubscribe link -> email_optout, then unsubscribed.html.
-- Subscriber emails (lifecycle-email): trigger nella_on_plan_active on voice_plans -> thank-you email once per
-- Paddle subscription (email_log kind premium:<sub>); the hourly job also sends a renewal reminder 7 days before
-- a yearly plan renews, unless set to cancel (_renewal_candidates; kind renewal:<sub>:<period start>).
-- owner_stats(): totals for stats.html (counts and sums only), raises 'forbidden' unless plan_tier = 'owner'.
-- Program exercises are graded on the server: answers in program_exercise_keys (supabase/exercise-keys.sql, no
-- client access); check_exercise(program, lesson, picks) returns the right answers and score, and saves it for a
-- signed-in Premium learner. save_lesson_progress accepts only "speaking" results (else use_check_exercise).
-- Profit per subscriber: supabase/profit-report.sql (ai_prices, voice_call_usage, billing_payments, is_owner,
-- save_call_usage, owner_profit_report). The page sends each call's Gemini token counts to gemini-token; the billing
-- function saves every Paddle payment. Shown to the owner on stats.html.
