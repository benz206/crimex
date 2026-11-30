create table if not exists public.rate_limits (
  user_id uuid not null,
  action text not null,
  window_start timestamptz not null,
  count integer not null,
  primary key (user_id, action)
);

alter table public.rate_limits enable row level security;

create or replace function public.enforce_rate_limit_v1(p_action text, p_max integer, p_window_seconds integer)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  uid uuid := auth.uid();
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_count integer;
begin
  if uid is null then
    return;
  end if;

  insert into public.rate_limits as r (user_id, action, window_start, count)
  values (uid, p_action, v_window, 1)
  on conflict (user_id, action) do update
    set count = case when r.window_start = excluded.window_start then r.count + 1 else 1 end,
        window_start = excluded.window_start
  returning count into v_count;

  if v_count > p_max then
    raise exception 'rate_limited retry_after=%',
      greatest(1, ceil(extract(epoch from v_window + make_interval(secs => p_window_seconds) - now())))::integer;
  end if;
end;
$$;

revoke all on function public.enforce_rate_limit_v1(text, integer, integer) from public, anon, authenticated;

create or replace function public.limit_order_insert_v1()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  perform public.enforce_rate_limit_v1('place_order', 30, 60);
  if exists (
    select 1 from public.orders o
    where o.user_id = new.user_id
      and o.market_id = new.market_id
      and o.outcome = new.outcome
      and o.side = new.side
      and o.price_cents = new.price_cents
      and o.qty = new.qty
      and o.created_at > now() - interval '5 seconds'
  ) then
    raise exception 'duplicate_submission';
  end if;
  return new;
end;
$$;

create or replace function public.limit_parimutuel_bet_insert_v1()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  perform public.enforce_rate_limit_v1('parimutuel_bet', 30, 60);
  if exists (
    select 1 from public.parimutuel_bets b
    where b.user_id = new.user_id
      and b.market_id = new.market_id
      and b.outcome = new.outcome
      and b.amount_cents = new.amount_cents
      and b.created_at > now() - interval '5 seconds'
  ) then
    raise exception 'duplicate_submission';
  end if;
  return new;
end;
$$;

create or replace function public.limit_market_insert_v1()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  perform public.enforce_rate_limit_v1('create_market', 10, 86400);
  if exists (
    select 1 from public.markets m
    where m.created_by = new.created_by
      and lower(m.title) = lower(new.title)
      and m.created_at > now() - interval '10 minutes'
  ) then
    raise exception 'duplicate_submission';
  end if;
  return new;
end;
$$;

create or replace function public.limit_fund_insert_v1()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  perform public.enforce_rate_limit_v1('fund_wallet', 10, 3600);
  return new;
end;
$$;

revoke all on function public.limit_order_insert_v1() from public, anon, authenticated;
revoke all on function public.limit_parimutuel_bet_insert_v1() from public, anon, authenticated;
revoke all on function public.limit_market_insert_v1() from public, anon, authenticated;
revoke all on function public.limit_fund_insert_v1() from public, anon, authenticated;

drop trigger if exists orders_rate_limit on public.orders;
create trigger orders_rate_limit before insert on public.orders
  for each row execute function public.limit_order_insert_v1();

drop trigger if exists parimutuel_bets_rate_limit on public.parimutuel_bets;
create trigger parimutuel_bets_rate_limit before insert on public.parimutuel_bets
  for each row execute function public.limit_parimutuel_bet_insert_v1();

drop trigger if exists markets_rate_limit on public.markets;
create trigger markets_rate_limit before insert on public.markets
  for each row execute function public.limit_market_insert_v1();

drop trigger if exists ledger_entries_fund_rate_limit on public.ledger_entries;
create trigger ledger_entries_fund_rate_limit before insert on public.ledger_entries
  for each row when (new.type = 'fund') execute function public.limit_fund_insert_v1();
