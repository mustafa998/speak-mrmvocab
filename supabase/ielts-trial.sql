-- One free IELTS mock test per free account (signed in with a confirmed email, no subscription).
-- Its call is marked trial: it never uses the learner's daily minutes, and it is still counted in costs and owner stats.
-- The trial may run in several parts (a reconnect or a dropped call) for up to 25 minutes after it starts, 17 minutes in all.
alter table public.voice_calls add column if not exists trial boolean not null default false;

-- daily minutes: trial calls do not count
do $p$ declare d text; begin
  d := pg_get_functiondef('public.voice_status(uuid,boolean)'::regprocedure);
  if position('not c.trial' in d) = 0 then
    d := replace(d, 'from voice_calls c where c.user_id = uid;', 'from voice_calls c where c.user_id = uid and not c.trial;');
    if position('not c.trial' in d) = 0 then raise exception 'voice_status patch did not apply'; end if;
    execute d;
  end if;
end $p$;

create or replace function public.ielts_trial_state(uid uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare st jsonb; ok boolean; t1 timestamptz; used int; open_left int;
begin
  select (u.email is not null and u.email_confirmed_at is not null and not coalesce(u.is_anonymous, false)) into ok from auth.users u where u.id = uid;
  if not coalesce(ok, false) then return jsonb_build_object('state', 'none'); end if;
  st := public.voice_status(uid, false);
  if st->>'plan' not in ('free', 'welcome') then return jsonb_build_object('state', 'none'); end if;
  select min(c.started_at), coalesce(sum(public._call_sec(c)), 0) into t1, used from voice_calls c where c.user_id = uid and c.trial;
  if t1 is null then return jsonb_build_object('state', 'available', 'remaining_sec', 1020); end if;
  if t1 > now() - interval '25 minutes' and used < 1000 then
    -- time still reserved by a part that is open elsewhere
    select coalesce(sum(extract(epoch from (c.expires_at - now())))::int, 0) into open_left from voice_calls c
     where c.user_id = uid and c.trial and c.ended_at is null and c.expires_at > now();
    return jsonb_build_object('state', 'active', 'remaining_sec', greatest(0, 1020 - used - open_left));
  end if;
  return jsonb_build_object('state', 'used');
end $$;
revoke all on function public.ielts_trial_state(uuid) from public, anon, authenticated;
