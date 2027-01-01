-- Owner's report on the free IELTS mock test: who took it, who finished it (a report was saved),
-- and who paid after it. days: 7, 30, ... or null for all time (counted from each learner's first free-test call).
-- Owner accounts are left out. Emails are masked. Only real rows are counted: nothing is estimated.
create or replace function public.owner_trial_funnel(days int default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  a timestamptz := case when days is null then '-infinity'::timestamptz else now() - make_interval(days => greatest(1, least(days, 3650))) end;
  res jsonb;
begin
  if not public.is_owner() then raise exception 'forbidden'; end if;
  with own as (
    select u.id from auth.users u join voice_plan_emails e on lower(e.email) = lower(u.email) where e.unlimited
  ), tc as (
    select c.id, c.user_id, c.started_at, _call_sec(c) as sec from voice_calls c
     where c.trial and c.user_id not in (select id from own)
  ), f as (   -- one row per learner who started the free test
    select user_id, min(started_at) as first_at, sum(sec) as sec, count(*) as calls, array_agg(id) as ids
      from tc group by 1 having min(started_at) >= a
  ), rep as (   -- the report saved at the end of the free test
    select distinct on (s.user_id) s.user_id, s.ielts->>'overall' as overall
      from learner_sessions s join f on f.user_id = s.user_id
     where s.call_id = any(f.ids) and s.ielts is not null
     order by s.user_id, s.created_at desc
  ), paid as (   -- a live payment on or after the first free-test call
    select p.user_id, min(p.billed_at) as first_paid, bool_or(p.refunded) as refunded
      from billing_payments p join f on f.user_id = p.user_id
     where p.env = 'live' and p.billed_at >= f.first_at group by 1
  ), r as (
    select f.user_id, f.first_at, f.sec, f.calls, rep.overall, rep.user_id is not null as done,
           paid.first_paid, coalesce(paid.refunded, false) as refunded,
           coalesce(v.provider = 'paddle' and v.status in ('active', 'trialing', 'past_due'), false) as active_now,
           regexp_replace(coalesce(au.email, ''), '^(.{1,2})[^@]*(@.*)$', '\1***\2') as email
      from f join auth.users au on au.id = f.user_id
      left join rep on rep.user_id = f.user_id left join paid on paid.user_id = f.user_id
      left join voice_plans v on v.user_id = f.user_id
  ), acc as (   -- confirmed email accounts in the same period, for comparison
    select u.id, exists (select 1 from voice_calls c where c.user_id = u.id and c.trial) as tried,
           exists (select 1 from billing_payments p where p.user_id = u.id and p.env = 'live') as paid
      from auth.users u
     where u.id not in (select id from own) and not coalesce(u.is_anonymous, false) and u.email is not null
       and u.email_confirmed_at is not null and u.created_at >= a
  )
  select jsonb_build_object(
    'generated_at', now(), 'days', days,
    'started', (select count(*) from r),
    'talked', (select count(*) from r where sec >= 60),
    'finished', (select count(*) from r where done),
    'paid', (select count(*) from r where first_paid is not null),
    'paid_after_finish', (select count(*) from r where first_paid is not null and done),
    'active_now', (select count(*) from r where active_now),
    'refunded', (select count(*) from r where refunded),
    'avg_minutes', (select round(avg(sec) / 60.0, 1) from r),
    'available_now', (select count(*) from auth.users u where u.id not in (select id from own)
                        and not coalesce(u.is_anonymous, false) and u.email_confirmed_at is not null
                        and public.ielts_trial_state(u.id)->>'state' = 'available'),
    'compare', jsonb_build_object(
      'accounts_no_trial', (select count(*) from acc where not tried),
      'paid_no_trial', (select count(*) from acc where not tried and paid),
      'accounts_trial', (select count(*) from acc where tried),
      'paid_trial', (select count(*) from acc where tried and paid)),
    'recent', coalesce((select jsonb_agg(x order by x->>'first_at' desc) from (
        select jsonb_build_object('email', email, 'first_at', first_at, 'minutes', round(sec / 60.0, 1), 'calls', calls,
          'finished', done, 'overall', overall, 'paid', first_paid is not null, 'active_now', active_now, 'refunded', refunded) x
          from r order by first_at desc limit 20) t), '[]'::jsonb)
  ) into res;
  return res;
end $$;
revoke all on function public.owner_trial_funnel(int) from public, anon;
grant execute on function public.owner_trial_funnel(int) to authenticated;
