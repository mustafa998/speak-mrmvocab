-- Profit report on a throwaway local Postgres (never the real database):
--   createdb nella_test && psql -d nella_test -v ON_ERROR_STOP=1 -f tests/profit.sql
-- Makes small stand-ins for the Supabase parts it needs, loads supabase/profit-report.sql twice, then checks it.
\set QUIET on
do $$ begin if exists (select 1 from pg_namespace where nspname = 'auth') then raise exception 'not an empty test database'; end if; end $$;
do $$ declare r text; begin foreach r in array array['anon','authenticated','service_role'] loop
  if not exists (select 1 from pg_roles where rolname = r) then execute 'create role ' || r; end if; end loop; end $$;
create schema auth; grant usage on schema auth to authenticated;
create table auth.users(id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create table voice_calls(id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade,
  started_at timestamptz not null default now(), expires_at timestamptz not null, ended_at timestamptz, guest boolean not null default false, ip_hash text);
create table voice_plans(user_id uuid primary key references auth.users on delete cascade, provider text, provider_subscription_id text, billing_interval text, status text, cancel_at timestamptz);
create function _call_sec(c voice_calls) returns int language sql immutable as $$ select greatest(0, floor(extract(epoch from (least(coalesce(c.ended_at, now()), c.expires_at) - c.started_at))))::int $$;
create function plan_tier(uid uuid) returns text language sql stable as $$ select case when uid = '00000000-0000-0000-0000-000000000001' then 'owner' else 'premium' end $$;
\ir ../supabase/profit-report.sql
\ir ../supabase/profit-report.sql
insert into auth.users select ('00000000-0000-0000-0000-00000000000' || i)::uuid, 'learner' || i || '@example.com' from generate_series(1, 5) i;
-- 2: monthly, heavy use, not measured · 3: yearly, measured · 4: refunded · 5: free user
insert into voice_plans values ('00000000-0000-0000-0000-000000000002','paddle','sub_2','month','active'), ('00000000-0000-0000-0000-000000000003','paddle','sub_3','year','active'), ('00000000-0000-0000-0000-000000000004','paddle','sub_4','month','canceled');
insert into billing_payments(transaction_id,user_id,subscription_id,env,billed_at,period_start,period_end,currency,gross,tax,fee,net,refunded) values
 ('t2','00000000-0000-0000-0000-000000000002','sub_2','live',now()-interval '30 days',now()-interval '30 days',now(),'USD',16.99,2.22,1.24,13.53,false),
 ('t3','00000000-0000-0000-0000-000000000003','sub_3','live',now()-interval '30 days',now()-interval '30 days',now()+interval '335 days','USD',155,20.22,7.24,127.75,false),
 ('t4','00000000-0000-0000-0000-000000000004','sub_4','live',now()-interval '5 days',now()-interval '5 days',now()+interval '25 days','USD',16.99,2.22,1.24,-1.24,true),
 ('t5',null,'sub_9','live',now()-interval '5 days',now()-interval '5 days',now()-interval '1 days','USD',10,0,1,9,false),
 ('tS','00000000-0000-0000-0000-000000000005','sub_5','sandbox',now(),null,null,'USD',99,0,0,99,false);
insert into voice_calls(user_id,started_at,expires_at,ended_at) select '00000000-0000-0000-0000-000000000002', now()-interval '1 day'*i, now()-interval '1 day'*i+interval '20 min', null from generate_series(1,29) i;
insert into voice_calls(id,user_id,started_at,expires_at,ended_at,model) values
 ('30000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-000000000003',now()-interval '10 min',now()+interval '5 min',now(),'models/gemini-3.1-flash-live-preview'),
 ('50000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-000000000005',now()-interval '2 days',now()-interval '2 days'+interval '4 min',null,'models/gemini-3.1-flash-live-preview');
do $$ declare c uuid := '30000000-0000-0000-0000-000000000000'; u3 uuid := '00000000-0000-0000-0000-000000000003'; j jsonb := '{"turns":10,"in_text":100000,"in_audio":20000,"out_text":1000,"out_audio":5000}'; r jsonb; s jsonb;
begin
  assert save_call_usage(c, u3, j), 'usage is saved';
  assert save_call_usage(c, u3, j), 'saved again';
  assert save_call_usage(c, u3, '{"turns":3,"in_text":5}'), 'a late, smaller report';
  assert (select cost_usd from voice_call_usage) = 0.1995, 'cost from the price table, counted once';
  assert not save_call_usage(c, '00000000-0000-0000-0000-000000000005', j), 'not another learner''s call';
  assert not save_call_usage('50000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000005', j), 'not an old call';
  assert not save_call_usage(c, u3, '"x"') and not save_call_usage(c, u3, null), 'junk is refused';
  assert not save_call_usage(c, u3, '{"in_text":-5,"out_audio":"9"}'), 'negative or text counts are refused';
  begin perform owner_profit_report(30); assert false, 'signed out must be refused'; exception when raise_exception then null; end;
  perform set_config('test.uid', u3::text, true);
  begin perform owner_profit_report(30); assert false, 'a learner must be refused'; exception when raise_exception then null; end;
  perform set_config('test.uid', '00000000-0000-0000-0000-000000000001', true);
  r := owner_profit_report(30); raise notice '%', jsonb_pretty(r);
  s := r->'subscribers';
  assert jsonb_array_length(s) = 3, 'the three Paddle learners';
  assert s->0->>'subscription' = 'sub_4' and (s->0->>'left')::numeric = -1.24, 'refund: Paddle''s kept fee is a loss at once';
  assert s->1->>'subscription' = 'sub_2' and (s->1->>'cost')::numeric = 14.5 and (s->1->>'earned')::numeric = 13.53 and (s->1->>'left')::numeric = -0.97, 'heavy monthly user: a loss';
  assert s->2->>'subscription' = 'sub_3' and (s->2->>'earned')::numeric = 10.50 and (s->2->>'left')::numeric = 10.30, 'yearly payment is spread over the year';
  assert s->2->>'email' = 'le***@example.com', 'email is masked';
  assert (r#>>'{totals,losing}')::int = 2 and (r#>>'{totals,left}')::numeric = 8.09, 'totals';
  assert (r#>>'{others,cost}')::numeric = 0.10 and (r#>>'{coverage,measured}')::numeric = 10, 'free use, measured minutes';
  assert (r->>'deleted_accounts_earned')::numeric = 9 and (r->>'missing_payments')::int = 0, 'deleted accounts';
  r := owner_profit_report(null); assert (r#>>'{totals,earned}')::numeric = 22.79, 'all time';
  r := owner_profit_report(1); assert (r#>>'{totals,earned}')::numeric = 0.80, 'one day';
  delete from auth.users where id = '00000000-0000-0000-0000-000000000002';
  assert (select user_id is null from billing_payments where transaction_id = 't2'), 'a payment stays after the account is deleted';
end $$;
set role authenticated;
do $$ declare q text; begin foreach q in array array['select * from billing_payments','select * from voice_call_usage','select * from ai_prices','select save_call_usage(null,null,null)'] loop
  begin execute q; raise exception 'learners can run: %', q using errcode = 'P0002'; exception when insufficient_privilege then null; end; end loop; end $$;
reset role;
\echo 'profit.sql: all checks passed'
