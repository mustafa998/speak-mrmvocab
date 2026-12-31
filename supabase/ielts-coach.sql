-- IELTS Speaking Coach: target band profile, full saved report, IELTS usage tracked separately (same minutes wallet)
alter table public.learner_profiles add column if not exists ielts_profile jsonb;
alter table public.voice_calls add column if not exists mode text;

create or replace function public.set_ielts_profile(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); r jsonb;
begin
  if uid is null then raise exception 'not signed in'; end if;
  -- empty means "not set"; anything else must be a known value (a bad value never wipes a saved profile)
  if coalesce(p->>'target', '') not in ('', '5.0','5.5','6.0','6.5','7.0','7.5','8.0+') then raise exception 'invalid target band'; end if;
  if coalesce(p->>'current', '') not in ('', '4.0','4.5','5.0','5.5','6.0','6.5','7.0','7.5','8.0+') then raise exception 'invalid current band'; end if;
  if coalesce(p->>'module', '') not in ('', 'academic','general') then raise exception 'invalid module'; end if;
  r := jsonb_strip_nulls(jsonb_build_object(
    'target', case when p->>'target' in ('5.0','5.5','6.0','6.5','7.0','7.5','8.0+') then p->>'target' end,
    'current', case when p->>'current' in ('4.0','4.5','5.0','5.5','6.0','6.5','7.0','7.5','8.0+') then p->>'current' end,
    'module', case when p->>'module' in ('academic','general') then p->>'module' end,
    'updated_at', now()));
  insert into learner_profiles(user_id, ielts_profile) values (uid, r)
  on conflict (user_id) do update set ielts_profile = excluded.ielts_profile, updated_at = now();
  return r;
end $$;
revoke all on function public.set_ielts_profile(jsonb) from public, anon;
grant execute on function public.set_ielts_profile(jsonb) to authenticated;

-- the whole report, cleaned: bands, per-criterion evidence, corrections, words, plan, and what kind of session it was
create or replace function public._ielts_list(a jsonb, n int, len int) returns jsonb
language sql immutable set search_path = public as $$
  select coalesce(jsonb_agg(_clip(x, len)) filter (where _clip(x, len) is not null), '[]'::jsonb)
  from (select jsonb_array_elements_text(case when jsonb_typeof(a) = 'array' then a else '[]'::jsonb end) x limit n) t
$$;
create or replace function public._ielts_report(j jsonb, meta jsonb) returns jsonb
language plpgsql immutable set search_path = public as $$
declare r jsonb; k text; s jsonb := '{}'; i jsonb := '{}'; e jsonb := '{}';
begin
  r := public._ielts_bands(j);
  if r is null then return null; end if;
  foreach k in array array['fluency','lexical','grammar','pronunciation'] loop
    if _clip(j #>> array[k,'strength'], 300) is not null then s := s || jsonb_build_object(k, _clip(j #>> array[k,'strength'], 300)); end if;
    if _clip(j #>> array[k,'improve'], 300) is not null then i := i || jsonb_build_object(k, _clip(j #>> array[k,'improve'], 300)); end if;
    if _clip(j #>> array[k,'example'], 200) is not null then e := e || jsonb_build_object(k, _clip(j #>> array[k,'example'], 200)); end if;
  end loop;
  r := r || jsonb_build_object('strengths', s, 'improves', i, 'examples', e,
    'corrections', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('said', _clip(c->>'said', 300), 'better', _clip(c->>'better', 300), 'why', _clip(c->>'why', 200))))
       from (select c from jsonb_array_elements(case when jsonb_typeof(j->'grammar_corrections') = 'array' then j->'grammar_corrections' else '[]' end) c limit 6) t
       where _clip(c->>'said', 300) is not null and _clip(c->>'better', 300) is not null
         and lower(regexp_replace(c->>'said', '[^a-zA-Z0-9]+', '', 'g')) <> lower(regexp_replace(c->>'better', '[^a-zA-Z0-9]+', '', 'g'))), '[]'),
    'vocab', coalesce((select jsonb_agg(jsonb_build_object('said', _clip(c->>'said', 120), 'better', _clip(c->>'better', 120)))
       from (select c from jsonb_array_elements(case when jsonb_typeof(j->'vocabulary_upgrades') = 'array' then j->'vocabulary_upgrades' else '[]' end) c limit 6) t
       where _clip(c->>'said', 120) is not null and _clip(c->>'better', 120) is not null
         and lower(regexp_replace(c->>'said', '[^a-zA-Z0-9]+', '', 'g')) <> lower(regexp_replace(c->>'better', '[^a-zA-Z0-9]+', '', 'g'))), '[]'),
    'repeated', _ielts_list(j->'repeated_mistakes', 4, 200), 'expressions', _ielts_list(j->'useful_expressions', 6, 160),
    'exercises', _ielts_list(j->'exercises', 4, 240), 'plan', _ielts_list(j->'study_plan', 6, 240), 'topics', _ielts_list(j->'practice_topics', 4, 80));
  r := r || jsonb_strip_nulls(jsonb_build_object(
    'session', case when meta->>'session' in ('mock','practice') then meta->>'session' end,
    'part', case when meta->>'part' in ('full','p1','p2','p3') then meta->>'part' end,
    'topic', case when meta->>'topic' ~ '^[a-z]{2,20}$' then meta->>'topic' end,
    'target', case when meta->>'target' in ('5.0','5.5','6.0','6.5','7.0','7.5','8.0+') then meta->>'target' end));
  return r;
end $$;
revoke all on function public._ielts_report(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public._ielts_list(jsonb, int, int) from public, anon, authenticated;
-- record_session: save the whole IELTS report and mark the call's mode (for separate IELTS usage stats)
do $p$ declare d text; begin
  d := pg_get_functiondef('public.record_session(jsonb)'::regprocedure);
  if position('_ielts_report' in d) = 0 then
    d := replace(d, 'public._ielts_bands(s->''ielts_feedback'')', 'public._ielts_report(s->''ielts_feedback'', mt->''ielts'')');
    d := replace(d, '  insert into learner_profiles(user_id) values (uid) on conflict do nothing;',
      '  insert into learner_profiles(user_id) values (uid) on conflict do nothing;' || chr(10) ||
      '  update voice_calls set mode = _clip(mt->>''mode'', 24) where id = cid and mode is null;');
    if position('_ielts_report' in d) = 0 or position('update voice_calls set mode' in d) = 0 then raise exception 'record_session patch did not apply'; end if;
    execute d;
  end if;
end $p$;
-- owner_stats: IELTS calls and minutes per period (same wallet; counted separately)
do $p$ declare d text; begin
  d := pg_get_functiondef('public.owner_stats()'::regprocedure);
  if position('ielts_minutes' in d) = 0 then
    d := replace(d, 'select c.user_id, c.started_at, public._call_sec(c) sec, c.user_id in (select id from own) as owner',
                    'select c.user_id, c.started_at, public._call_sec(c) sec, c.user_id in (select id from own) as owner, c.mode');
    d := replace(d, '''owner_minutes'',', '''ielts_calls'', (select count(*) from calls where not owner and mode = ''ielts'' and started_at >= p.since and sec > 0),' || chr(10) ||
      '      ''ielts_minutes'', round((select coalesce(sum(sec), 0) from calls where not owner and mode = ''ielts'' and started_at >= p.since) / 60.0, 1),' || chr(10) || '      ''owner_minutes'',');
    if position('ielts_minutes' in d) = 0 or position(', c.mode' in d) = 0 then raise exception 'owner_stats patch did not apply'; end if;
    execute d;
  end if;
end $p$;
