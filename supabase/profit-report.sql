-- Profit per subscriber: real Gemini usage of each call, real Paddle payments, and the owner's report.
-- Safe to run again. Needs the tables and plan_tier(uid) described in schema.sql.

-- ===== Gemini prices (US$ per 1 million tokens, paid tier) =====
-- When Google changes a price, or the page moves to another model, change/add a row here. Saved calls keep the
-- cost worked out when they were made. est_per_min is used only for calls without measured tokens.
create table if not exists public.ai_prices (
  model text primary key,
  in_text numeric not null, in_audio numeric not null,
  out_text numeric not null, out_audio numeric not null,
  est_per_min numeric not null default 0.025,
  updated_at timestamptz not null default now()
);
alter table public.ai_prices enable row level security;
revoke all on public.ai_prices from anon, authenticated;
insert into public.ai_prices(model, in_text, in_audio, out_text, out_audio)
  values ('models/gemini-3.1-flash-live-preview', 0.75, 3.00, 4.50, 12.00) on conflict (model) do nothing;

-- ===== Tokens of each call =====
alter table public.voice_calls add column if not exists model text;
create table if not exists public.voice_call_usage (
  call_id uuid primary key references public.voice_calls(id) on delete cascade,
  turns int not null default 0,
  in_text bigint not null default 0, in_audio bigint not null default 0,
  out_text bigint not null default 0, out_audio bigint not null default 0,
  cost_usd numeric,                                  -- null: no price for this model yet (the report estimates it)
  updated_at timestamptz not null default now()
);
alter table public.voice_call_usage enable row level security;
revoke all on public.voice_call_usage from anon, authenticated;

-- Called by the gemini-token function. The page sends running totals, so a repeated or late report never adds twice.
create or replace function public.save_call_usage(p_call uuid, p_user uuid, u jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  m text;
  n constant bigint := 50000000;                     -- no real call part (20 min) gets near this
  f jsonb := '{}'; k text; v numeric;
begin
  select c.model into m from voice_calls c
    where c.id = p_call and c.user_id = p_user and c.expires_at > now() - interval '10 minutes';
  if not found or jsonb_typeof(u) is distinct from 'object' then return false; end if;
  foreach k in array array['turns','in_text','in_audio','out_text','out_audio'] loop
    v := case when jsonb_typeof(u->k) = 'number' then (u->>k)::numeric else 0 end;
    f := f || jsonb_build_object(k, floor(least(n, greatest(0, v))));
  end loop;
  if (f->>'in_text')::bigint + (f->>'in_audio')::bigint + (f->>'out_text')::bigint + (f->>'out_audio')::bigint = 0 then return false; end if;
  insert into voice_call_usage as t (call_id, turns, in_text, in_audio, out_text, out_audio)
    values (p_call, least(100000, (f->>'turns')::bigint)::int, (f->>'in_text')::bigint, (f->>'in_audio')::bigint, (f->>'out_text')::bigint, (f->>'out_audio')::bigint)
  on conflict (call_id) do update set turns = greatest(t.turns, excluded.turns),
    in_text = greatest(t.in_text, excluded.in_text), in_audio = greatest(t.in_audio, excluded.in_audio),
    out_text = greatest(t.out_text, excluded.out_text), out_audio = greatest(t.out_audio, excluded.out_audio), updated_at = now();
  update voice_call_usage t set cost_usd =
      (t.in_text * p.in_text + t.in_audio * p.in_audio + t.out_text * p.out_text + t.out_audio * p.out_audio) / 1000000
    from ai_prices p where t.call_id = p_call and p.model = m;
  return true;
end $$;
revoke all on function public.save_call_usage(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.save_call_usage(uuid, uuid, jsonb) to service_role;

-- ===== Payments (written by the billing function from Paddle's own numbers) =====
-- Amounts are in the payout currency. net = what Paddle pays the owner after tax, its fee and any refund.
create table if not exists public.billing_payments (
  transaction_id text primary key,
  user_id uuid references auth.users(id) on delete set null,   -- the accounts stay right if a learner deletes their account
  subscription_id text,
  env text not null default 'live',                  -- 'sandbox' payments are never counted
  billed_at timestamptz not null,
  period_start timestamptz, period_end timestamptz,
  currency text not null,
  gross numeric not null, tax numeric not null, fee numeric not null,
  net numeric not null,
  refunded boolean not null default false,           -- fully refunded
  updated_at timestamptz not null default now()
);
create index if not exists billing_payments_user on public.billing_payments(user_id);
alter table public.billing_payments enable row level security;
revoke all on public.billing_payments from anon, authenticated;

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and coalesce(public.plan_tier(auth.uid())::text = 'owner', false)
$$;
revoke all on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated;

-- The part of a payment that belongs to [a, b): a yearly payment is spread over its year, day by day.
-- A fully refunded payment (what is left is Paddle's kept fee) counts at once, on the day it was paid.
create or replace function public._earned(p public.billing_payments, a timestamptz, b timestamptz)
returns numeric language sql immutable as $$
  select case
    when p.refunded or p.period_start is null or p.period_end is null or p.period_end <= p.period_start
      then case when p.billed_at >= a and p.billed_at < b then p.net else 0 end
    else p.net * greatest(0, extract(epoch from least(b, p.period_end) - greatest(a, p.period_start)))
              / extract(epoch from p.period_end - p.period_start) end
$$;
revoke all on function public._earned(public.billing_payments, timestamptz, timestamptz) from public, anon, authenticated;

-- Owner's report. days: 7, 30, ... or null for all time. Emails are masked.
create or replace function public.owner_profit_report(days int default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  b timestamptz := now();
  a timestamptz := case when days is null then '-infinity'::timestamptz else now() - make_interval(days => greatest(1, least(days, 3650))) end;
  res jsonb;
begin
  if not public.is_owner() then raise exception 'forbidden'; end if;
  with calls as (
    select c.user_id, _call_sec(c) / 60.0 as min, u.cost_usd is not null as measured,
           coalesce(u.cost_usd, _call_sec(c) / 60.0 * coalesce(p.est_per_min, 0.025)) as cost
      from voice_calls c left join voice_call_usage u on u.call_id = c.id left join ai_prices p on p.model = c.model
      where c.started_at >= a
  ), use as (
    select user_id, sum(min) min, coalesce(sum(min) filter (where measured), 0) measured_min, sum(cost) cost from calls group by 1
  ), pay as (
    select p.user_id, sum(_earned(p, a, b)) earned, sum(p.net) net_all, sum(p.gross) gross_all, count(*) n,
           bool_or(p.currency <> 'USD') other_currency, bool_or(p.refunded) refunded
      from billing_payments p where p.env = 'live' group by 1
  ), subs as (
    -- everyone who has paid, or has a Paddle subscription
    select x.user_id, plan_tier(x.user_id)::text = 'owner' as own from (
      select user_id from pay where user_id is not null union select user_id from voice_plans where provider = 'paddle') x
  ), r as (
    select s.user_id, s.own,
      regexp_replace(coalesce(au.email, ''), '^(.{1,2})[^@]*(@.*)$', '\1***\2') as email,
      v.provider_subscription_id as subscription, v.billing_interval as interval, v.status,
      v.cancel_at is not null as cancelling, coalesce(pay.refunded, false) as refunded,
      coalesce(pay.n, 0) as payments, coalesce(pay.other_currency, false) as other_currency,
      coalesce(use.min, 0) as min, coalesce(use.measured_min, 0) as measured_min, coalesce(use.cost, 0) as cost,
      coalesce(pay.gross_all, 0) as gross_all, coalesce(pay.net_all, 0) as net_all, coalesce(pay.earned, 0) as earned
    from subs s join auth.users au on au.id = s.user_id
      left join voice_plans v on v.user_id = s.user_id and v.provider = 'paddle'
      left join use on use.user_id = s.user_id left join pay on pay.user_id = s.user_id
  )
  select jsonb_build_object(
    'generated_at', now(), 'days', days,
    'subscribers', coalesce((select jsonb_agg(jsonb_build_object(
        'email', email, 'subscription', subscription, 'interval', interval, 'status', status, 'cancelling', cancelling,
        'refunded', refunded, 'owner', own, 'payments', payments, 'other_currency', other_currency,
        'minutes', round(min, 1), 'measured_minutes', round(measured_min, 1), 'cost', round(cost, 4),
        'paid_total', round(gross_all, 2), 'net_total', round(net_all, 2),
        'earned', round(earned, 2), 'left', round(earned - cost, 2)) order by own, earned - cost, user_id) from r), '[]'),
    'totals', (select jsonb_build_object('people', count(*), 'losing', count(*) filter (where earned - cost < 0),
        'minutes', round(coalesce(sum(min), 0), 1), 'cost', round(coalesce(sum(cost), 0), 2),
        'earned', round(coalesce(sum(earned), 0), 2), 'left', round(coalesce(sum(earned - cost), 0), 2)) from r where not own),
    'others', (select jsonb_build_object('minutes', round(coalesce(sum(u.min), 0), 1), 'cost', round(coalesce(sum(u.cost), 0), 2))
        from use u where not exists (select 1 from r where r.user_id = u.user_id and not r.own)),
    'coverage', (select jsonb_build_object('minutes', round(coalesce(sum(min), 0), 1), 'measured', round(coalesce(sum(measured_min), 0), 1),
        'measured_cost', (select round(coalesce(sum(cost) filter (where measured), 0), 4) from calls)) from use),
    -- payments of learners who deleted their account: real money, but no longer anyone's row
    'deleted_accounts_earned', (select round(coalesce(sum(earned), 0), 2) from pay where user_id is null),
    -- Paddle subscriptions with no saved payment: press "Update from Paddle"
    'missing_payments', (select count(*) from r where payments = 0 and not own)
  ) into res;
  return res;
end $$;
revoke all on function public.owner_profit_report(int) from public, anon;
grant execute on function public.owner_profit_report(int) to authenticated;
