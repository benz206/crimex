create or replace function public.claim_daily_bonus_v1() returns public.wallets
    language plpgsql security definer
    set search_path to 'public'
    as $$
declare
  uid uuid := auth.uid();
  w public.wallets;
  last_claim timestamptz;
begin
  if uid is null then
    raise exception 'unauthorized';
  end if;

  perform public.get_or_create_wallet_v1();
  perform 1 from public.wallets where user_id = uid for update;

  select max(claimed_at) into last_claim
  from public.daily_bonus_claims
  where user_id = uid;

  if last_claim is not null and last_claim > (now() - interval '24 hours') then
    raise exception 'cooldown';
  end if;

  update public.wallets
  set balance_cents = balance_cents + 1000,
      updated_at = now()
  where user_id = uid
  returning * into w;

  insert into public.daily_bonus_claims(user_id, claimed_at)
  values (uid, now());

  insert into public.ledger_entries(user_id, type, amount_cents)
  values (uid, 'daily_bonus', 1000);

  return w;
end;
$$;

create or replace function public.fund_wallet_v1(amount_cents bigint) returns public.wallets
    language plpgsql security definer
    set search_path to 'public'
    as $$
declare
  uid uuid := auth.uid();
  w public.wallets;
  daily_total bigint;
begin
  if uid is null then
    raise exception 'unauthorized';
  end if;
  if amount_cents is null or amount_cents <= 0 then
    raise exception 'invalid_amount';
  end if;
  -- [FIX #4] Per-call cap
  if amount_cents > 100000 then
    raise exception 'amount_exceeds_per_call_cap';
  end if;

  perform public.get_or_create_wallet_v1();
  perform 1 from public.wallets where user_id = uid for update;

  -- [FIX #4] Per-user-per-day cap
  select coalesce(sum(le.amount_cents), 0) into daily_total
  from public.ledger_entries le
  where le.user_id = uid
    and le.type = 'fund'
    and le.created_at > now() - interval '24 hours';

  if daily_total + amount_cents > 500000 then
    raise exception 'daily_fund_cap_exceeded';
  end if;

  update public.wallets
  set balance_cents = balance_cents + amount_cents,
      updated_at = now()
  where user_id = uid
  returning * into w;

  insert into public.ledger_entries(user_id, type, amount_cents)
  values (uid, 'fund', amount_cents);

  return w;
end;
$$;

alter table public.wallets drop constraint if exists wallets_balance_cents_nonneg;
alter table public.wallets add constraint wallets_balance_cents_nonneg check (balance_cents >= 0);

alter table public.orders drop constraint if exists orders_reserved_cents_remaining_nonneg;
alter table public.orders add constraint orders_reserved_cents_remaining_nonneg check (reserved_cents_remaining >= 0);

alter table public.orders drop constraint if exists orders_client_order_id_len;
alter table public.orders add constraint orders_client_order_id_len check (char_length(client_order_id) <= 100);

alter table public.parimutuel_pools drop constraint if exists parimutuel_pools_nonneg;
alter table public.parimutuel_pools add constraint parimutuel_pools_nonneg check (yes_pool_cents >= 0 and no_pool_cents >= 0);

alter table public.markets drop constraint if exists markets_text_len;
alter table public.markets add constraint markets_text_len check (
  char_length(title) <= 200
  and char_length(description) <= 2000
  and char_length(category) <= 100
);
