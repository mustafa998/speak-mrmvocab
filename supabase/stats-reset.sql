-- "Start counting from now" for the owner's numbers, without deleting any data.
-- app_settings.stats_reset_at holds the moment; owner_stats, owner_profit_report and owner_trial_funnel
-- count calls, minutes, costs, income, sign-ups and free tests only from then on.
-- Learners' minutes, free-test rights and history are not touched (they still use every call).
create or replace function public._stats_since() returns timestamptz
language sql stable security definer set search_path = public as $$
  select coalesce((select (value #>> '{}')::timestamptz from app_settings where key = 'stats_reset_at'), '-infinity'::timestamptz)
$$;
revoke all on function public._stats_since() from public, anon, authenticated;

create or replace function public.owner_reset_stats() returns timestamptz
language plpgsql volatile security definer set search_path = public as $$
declare t timestamptz := now();
begin
  if not public.is_owner() then raise exception 'forbidden'; end if;
  insert into app_settings(key, value, updated_at) values ('stats_reset_at', to_jsonb(t), t)
  on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  return t;
end $$;
revoke all on function public.owner_reset_stats() from public, anon;
grant execute on function public.owner_reset_stats() to authenticated;

do $p$
declare d text;
begin
  -- owner_stats: every period, and the 30-day chart, start no earlier than the reset
  d := pg_get_functiondef('public.owner_stats()'::regprocedure);
  if position('_stats_since' in d) = 0 then
    d := replace(d, E'  r jsonb;\n', E'  r jsonb;\n  rs timestamptz := public._stats_since();\n');
    d := replace(d, $$('today', d0), ('d7', now() - interval '7 days'), ('d30', now() - interval '30 days'), ('all', '-infinity'::timestamptz))$$,
                    $$('today', greatest(d0, rs)), ('d7', greatest(now() - interval '7 days', rs)), ('d30', greatest(now() - interval '30 days', rs)), ('all', rs))$$);
    d := replace(d, 'count(*) n from users where not guest group by 1', 'count(*) n from users where not guest and created_at >= rs group by 1');
    d := replace(d, 'round(sum(sec) / 60.0, 1) m from calls where not owner group by 1', 'round(sum(sec) / 60.0, 1) m from calls where not owner and started_at >= rs group by 1');
    d := replace(d, $$'generated_at', now(), 'tz', tz,$$, $$'generated_at', now(), 'tz', tz, 'counting_since', case when rs > '-infinity' then rs end,$$);
    if position('counting_since' in d) = 0 or position('greatest(d0, rs)' in d) = 0
       or position('not guest and created_at >= rs' in d) = 0 or position('not owner and started_at >= rs' in d) = 0 then
      raise exception 'owner_stats patch did not apply';
    end if;
    execute d;
  end if;
  -- owner_profit_report and owner_trial_funnel: the window starts no earlier than the reset
  foreach d in array array[pg_get_functiondef('public.owner_profit_report(int)'::regprocedure), pg_get_functiondef('public.owner_trial_funnel(int)'::regprocedure)] loop
    if position('_stats_since' in d) = 0 then
      d := replace(d, $$if not public.is_owner() then raise exception 'forbidden'; end if;$$,
                      $$if not public.is_owner() then raise exception 'forbidden'; end if;
  a := greatest(a, public._stats_since());$$);
      d := replace(d, $$'generated_at', now(), 'days', days,$$, $$'generated_at', now(), 'days', days, 'counting_since', case when public._stats_since() > '-infinity' then public._stats_since() end,$$);
      if position('a := greatest(a, public._stats_since())' in d) = 0 or position('counting_since' in d) = 0 then
        raise exception 'owner report patch did not apply';
      end if;
      execute d;
    end if;
  end loop;
end $p$;
