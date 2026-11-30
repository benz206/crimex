alter table public.orders drop constraint if exists orders_price_cents_check;
alter table public.orders add constraint orders_price_cents_check check (price_cents between 1 and 99);

create or replace function public.place_order_v1(p_market_id uuid, p_client_order_id text, p_outcome text, p_side text, p_price_cents integer, p_qty integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  uid uuid := auth.uid();
  m public.markets;
  w public.wallets;
  incoming public.orders;
  maker public.orders;
  seller_ord public.orders;

  reserve_needed bigint;
  closable_long int;
  fill_qty int;
  trade_price int;

  buyer_id uuid;
  seller_id uuid;
  buyer_order_id uuid;
  seller_order_id uuid;
  buyer_limit int;
  seller_limit int;

  buyer_reserved_consume bigint;
  buyer_refund bigint;

  buyer_cover int;
  buyer_open_long int;
  seller_close_long int;
  seller_open_short int;
  seller_reserved_after bigint;
  seller_wallet_delta bigint;

  t public.trades;
  trades_arr jsonb := '[]'::jsonb;

  buyer_pos public.positions;
begin
  if uid is null then
    raise exception 'unauthorized';
  end if;
  if p_outcome not in ('YES','NO') then
    raise exception 'invalid_outcome';
  end if;
  if p_side not in ('buy','sell') then
    raise exception 'invalid_side';
  end if;
  if p_price_cents is null or p_price_cents < 1 or p_price_cents > 99 then
    raise exception 'invalid_price';
  end if;
  if p_qty is null or p_qty <= 0 then
    raise exception 'invalid_qty';
  end if;

  select * into m from public.markets where id = p_market_id for update;
  if not found then
    raise exception 'market_not_found';
  end if;
  if m.market_type <> 'orderbook' then
    raise exception 'invalid_market_type';
  end if;
  if m.status <> 'open' then
    raise exception 'market_closed';
  end if;
  if m.close_time is not null and now() > m.close_time then
    raise exception 'market_closed';
  end if;

  if p_client_order_id is not null then
    select * into incoming
    from public.orders
    where user_id = uid and client_order_id = p_client_order_id;
    if found then
      select * into w from public.get_or_create_wallet_v1();
      return jsonb_build_object(
        'order', row_to_json(incoming),
        'trades', '[]'::jsonb,
        'wallet', row_to_json(w),
        'positions', coalesce((
          select jsonb_agg(row_to_json(p))
          from public.positions p
          where p.user_id = uid and p.market_id = p_market_id
        ), '[]'::jsonb)
      );
    end if;
  end if;

  perform public.get_or_create_wallet_v1();
  select * into w from public.wallets where user_id = uid for update;

  if p_side = 'buy' then
    reserve_needed := p_price_cents::bigint * p_qty::bigint;
  else
    select greatest(coalesce(max(p.qty), 0), 0) - coalesce((
      select sum(o.remaining_qty)
      from public.orders o
      where o.user_id = uid and o.market_id = p_market_id and o.outcome = p_outcome
        and o.side = 'sell' and o.status in ('open','partially_filled')
    ), 0)
    into closable_long
    from public.positions p
    where p.user_id = uid and p.market_id = p_market_id and p.outcome = p_outcome;

    reserve_needed := (100 - p_price_cents)::bigint * greatest(p_qty - greatest(closable_long, 0), 0)::bigint;
  end if;

  if w.balance_cents < reserve_needed then
    raise exception 'insufficient_funds';
  end if;

  update public.wallets
  set balance_cents = balance_cents - reserve_needed,
      updated_at = now()
  where user_id = uid;

  insert into public.orders(
    client_order_id, market_id, user_id, outcome, side, price_cents,
    qty, remaining_qty, status, reserved_cents_remaining
  )
  values (
    p_client_order_id, p_market_id, uid, p_outcome, p_side, p_price_cents,
    p_qty, p_qty, 'open', reserve_needed
  )
  returning * into incoming;

  insert into public.ledger_entries(user_id, type, amount_cents, market_id, order_id)
  values (uid, 'reserve_order', -reserve_needed, p_market_id, incoming.id);

  loop
    exit when incoming.remaining_qty <= 0;

    select * into maker
    from public.orders
    where market_id = incoming.market_id
      and outcome = incoming.outcome
      and side <> incoming.side
      and status in ('open','partially_filled')
      and remaining_qty > 0
      and user_id <> uid
      and (
        (incoming.side = 'buy' and side = 'sell' and price_cents <= incoming.price_cents) or
        (incoming.side = 'sell' and side = 'buy' and price_cents >= incoming.price_cents)
      )
    order by
      case when incoming.side = 'buy' then price_cents end asc,
      case when incoming.side = 'sell' then price_cents end desc,
      created_at asc
    limit 1
    for update skip locked;

    exit when not found;

    fill_qty := least(incoming.remaining_qty, maker.remaining_qty);
    trade_price := maker.price_cents;

    if incoming.side = 'buy' then
      buyer_id := uid;
      seller_id := maker.user_id;
      buyer_order_id := incoming.id;
      seller_order_id := maker.id;
      buyer_limit := incoming.price_cents;
      seller_limit := maker.price_cents;
    else
      buyer_id := maker.user_id;
      seller_id := uid;
      buyer_order_id := maker.id;
      seller_order_id := incoming.id;
      buyer_limit := maker.price_cents;
      seller_limit := incoming.price_cents;
    end if;

    insert into public.wallets(user_id, balance_cents, updated_at)
    values (buyer_id, 100000, now())
    on conflict (user_id) do nothing;
    insert into public.wallets(user_id, balance_cents, updated_at)
    values (seller_id, 100000, now())
    on conflict (user_id) do nothing;

    perform 1 from public.wallets where user_id = buyer_id for update;
    select * into w from public.wallets where user_id = seller_id for update;

    select greatest(coalesce(max(qty), 0), 0) into seller_close_long
    from public.positions
    where user_id = seller_id and market_id = p_market_id and outcome = incoming.outcome;
    seller_close_long := least(fill_qty, seller_close_long);
    seller_open_short := fill_qty - seller_close_long;

    select * into seller_ord from public.orders where id = seller_order_id;
    seller_reserved_after := least(
      greatest(seller_ord.reserved_cents_remaining - (100 - seller_limit)::bigint * seller_open_short::bigint, 0),
      (100 - seller_limit)::bigint * (seller_ord.remaining_qty - fill_qty)::bigint
    );
    seller_wallet_delta := seller_ord.reserved_cents_remaining - seller_reserved_after
      - (100 - trade_price)::bigint * seller_open_short::bigint;

    if seller_wallet_delta < 0 and seller_order_id = maker.id and w.balance_cents < -seller_wallet_delta then
      update public.orders
      set status = 'cancelled',
          remaining_qty = 0,
          cancelled_at = now(),
          reserved_cents_remaining = 0
      where id = maker.id;

      if maker.reserved_cents_remaining > 0 then
        update public.wallets
        set balance_cents = balance_cents + maker.reserved_cents_remaining,
            updated_at = now()
        where user_id = seller_id;

        insert into public.ledger_entries(user_id, type, amount_cents, market_id, order_id)
        values (seller_id, 'release_order', maker.reserved_cents_remaining, p_market_id, maker.id);
      end if;

      continue;
    end if;

    buyer_reserved_consume := buyer_limit::bigint * fill_qty::bigint;
    buyer_refund := (buyer_limit - trade_price)::bigint * fill_qty::bigint;

    update public.orders
    set reserved_cents_remaining = reserved_cents_remaining - buyer_reserved_consume
    where id = buyer_order_id;

    if buyer_refund > 0 then
      update public.wallets
      set balance_cents = balance_cents + buyer_refund,
          updated_at = now()
      where user_id = buyer_id;

      insert into public.ledger_entries(user_id, type, amount_cents, market_id, order_id)
      values (buyer_id, 'release_order', buyer_refund, p_market_id, buyer_order_id);
    end if;

    update public.orders
    set reserved_cents_remaining = seller_reserved_after
    where id = seller_order_id;

    insert into public.trades(
      market_id, outcome, maker_order_id, taker_order_id,
      maker_user_id, taker_user_id, price_cents, qty
    )
    values (
      p_market_id, incoming.outcome, maker.id, incoming.id,
      maker.user_id, uid, trade_price, fill_qty
    )
    returning * into t;

    trades_arr := trades_arr || jsonb_build_array(row_to_json(t)::jsonb);

    insert into public.positions(user_id, market_id, outcome, qty, collateral_cents, updated_at)
    values (buyer_id, p_market_id, incoming.outcome, 0, 0, now())
    on conflict (user_id, market_id, outcome) do nothing;
    insert into public.positions(user_id, market_id, outcome, qty, collateral_cents, updated_at)
    values (seller_id, p_market_id, incoming.outcome, 0, 0, now())
    on conflict (user_id, market_id, outcome) do nothing;

    select * into buyer_pos from public.positions
    where user_id = buyer_id and market_id = p_market_id and outcome = incoming.outcome
    for update;
    perform 1 from public.positions
    where user_id = seller_id and market_id = p_market_id and outcome = incoming.outcome
    for update;

    buyer_cover := least(fill_qty, greatest(-buyer_pos.qty, 0));
    buyer_open_long := fill_qty - buyer_cover;

    if buyer_cover > 0 then
      update public.positions
      set qty = qty + buyer_cover,
          collateral_cents = greatest(collateral_cents - (100::bigint * buyer_cover::bigint), 0),
          updated_at = now()
      where user_id = buyer_id and market_id = p_market_id and outcome = incoming.outcome;

      update public.wallets
      set balance_cents = balance_cents + (100::bigint * buyer_cover::bigint),
          updated_at = now()
      where user_id = buyer_id;

      insert into public.ledger_entries(user_id, type, amount_cents, market_id, trade_id)
      values (buyer_id, 'release_collateral', 100::bigint * buyer_cover::bigint, p_market_id, t.id);
    end if;

    if buyer_open_long > 0 then
      update public.positions
      set qty = qty + buyer_open_long,
          updated_at = now()
      where user_id = buyer_id and market_id = p_market_id and outcome = incoming.outcome;
    end if;

    if seller_close_long > 0 then
      update public.positions
      set qty = qty - seller_close_long,
          updated_at = now()
      where user_id = seller_id and market_id = p_market_id and outcome = incoming.outcome;

      update public.wallets
      set balance_cents = balance_cents + (trade_price::bigint * seller_close_long::bigint),
          updated_at = now()
      where user_id = seller_id;

      insert into public.ledger_entries(user_id, type, amount_cents, market_id, trade_id)
      values (seller_id, 'sell_proceeds', trade_price::bigint * seller_close_long::bigint, p_market_id, t.id);
    end if;

    if seller_open_short > 0 then
      update public.positions
      set qty = qty - seller_open_short,
          collateral_cents = collateral_cents + (100::bigint * seller_open_short::bigint),
          updated_at = now()
      where user_id = seller_id and market_id = p_market_id and outcome = incoming.outcome;

      insert into public.ledger_entries(user_id, type, amount_cents, market_id, trade_id)
      values (seller_id, 'move_to_collateral', 0, p_market_id, t.id);
    end if;

    if seller_wallet_delta <> 0 then
      update public.wallets
      set balance_cents = balance_cents + seller_wallet_delta,
          updated_at = now()
      where user_id = seller_id;

      insert into public.ledger_entries(user_id, type, amount_cents, market_id, order_id)
      values (
        seller_id,
        case when seller_wallet_delta > 0 then 'release_order' else 'reserve_order' end,
        seller_wallet_delta, p_market_id, seller_order_id
      );
    end if;

    update public.orders
    set remaining_qty = remaining_qty - fill_qty,
        status = case
          when remaining_qty - fill_qty = 0 then 'filled'
          else 'partially_filled'
        end
    where id = maker.id;

    update public.orders
    set remaining_qty = remaining_qty - fill_qty,
        status = case
          when remaining_qty - fill_qty = 0 then 'filled'
          else 'partially_filled'
        end
    where id = incoming.id
    returning * into incoming;
  end loop;

  if incoming.remaining_qty = 0 and incoming.reserved_cents_remaining > 0 then
    update public.wallets
    set balance_cents = balance_cents + incoming.reserved_cents_remaining,
        updated_at = now()
    where user_id = uid;

    insert into public.ledger_entries(user_id, type, amount_cents, market_id, order_id)
    values (uid, 'release_order', incoming.reserved_cents_remaining, p_market_id, incoming.id);

    update public.orders
    set reserved_cents_remaining = 0
    where id = incoming.id
    returning * into incoming;
  end if;

  select * into w from public.wallets where user_id = uid;

  return jsonb_build_object(
    'order', row_to_json(incoming),
    'trades', trades_arr,
    'wallet', row_to_json(w),
    'positions', coalesce((
      select jsonb_agg(row_to_json(p))
      from public.positions p
      where p.user_id = uid and p.market_id = p_market_id
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.pay_parimutuel_pool_v1(p_market_id uuid, p_outcome text) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
declare
  pool public.parimutuel_pools;
  total_pool bigint;
  winner_pool bigint;
  b record;
begin
  select * into pool from public.parimutuel_pools where market_id = p_market_id for update;
  total_pool  := coalesce(pool.yes_pool_cents, 0) + coalesce(pool.no_pool_cents, 0);
  winner_pool := case when p_outcome = 'YES' then coalesce(pool.yes_pool_cents, 0) else coalesce(pool.no_pool_cents, 0) end;

  if total_pool = 0 then
    return;
  end if;

  for b in
    with shares as (
      select id, user_id, created_at,
             case when winner_pool = 0 then amount_cents else amount_cents * total_pool / winner_pool end as base,
             case when winner_pool = 0 then 0 else amount_cents * total_pool % winner_pool end as remainder
      from public.parimutuel_bets
      where market_id = p_market_id and (winner_pool = 0 or outcome = p_outcome)
    )
    select user_id,
           base + case when row_number() over (order by remainder desc, created_at, id) <= total_pool - sum(base) over ()
                       then 1 else 0 end as payout
    from shares
  loop
    insert into public.wallets (user_id, balance_cents, updated_at)
    values (b.user_id, 100000, now())
    on conflict (user_id) do nothing;
    perform 1 from public.wallets where user_id = b.user_id for update;

    update public.wallets
    set balance_cents = balance_cents + b.payout,
        updated_at    = now()
    where user_id = b.user_id;

    insert into public.ledger_entries (user_id, type, amount_cents, market_id)
    values (b.user_id, case when winner_pool = 0 then 'parimutuel_refund' else 'parimutuel_payout' end, b.payout, p_market_id);
  end loop;
end;
$$;

revoke execute on function public.pay_parimutuel_pool_v1(uuid, text) from public, anon, authenticated, service_role;

drop function public.resolve_parimutuel_admin_v1(uuid, text);

create function public.resolve_parimutuel_admin_v1(p_market_id uuid, p_outcome text, p_resolved_by uuid default null) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  m public.markets;
begin
  if auth.role() <> 'service_role' then
    raise exception 'forbidden';
  end if;

  if p_outcome not in ('YES', 'NO') then
    raise exception 'invalid_outcome';
  end if;

  select * into m from public.markets where id = p_market_id for update;
  if not found then
    raise exception 'market_not_found';
  end if;

  if m.market_type <> 'parimutuel' then
    raise exception 'invalid_market_type';
  end if;

  if m.status = 'resolved' then
    raise exception 'market_already_resolved';
  end if;

  update public.markets
  set status = 'resolved'
  where id = p_market_id;

  insert into public.resolutions (market_id, resolved_outcome, resolved_by)
  values (p_market_id, p_outcome, coalesce(p_resolved_by, '00000000-0000-0000-0000-000000000000'::uuid))
  on conflict (market_id) do update
    set resolved_outcome = excluded.resolved_outcome,
        resolved_by      = excluded.resolved_by,
        resolved_at      = now();

  perform public.pay_parimutuel_pool_v1(p_market_id, p_outcome);
end;
$$;

drop function public.resolve_market_admin_v1(uuid, text);

create function public.resolve_market_admin_v1(p_market_id uuid, p_outcome text, p_resolved_by uuid default null) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
declare
  m public.markets;
  ord record;
  p record;
  payout bigint;
begin
  if auth.role() <> 'service_role' then
    raise exception 'forbidden';
  end if;

  if p_outcome not in ('YES', 'NO') then
    raise exception 'invalid_outcome';
  end if;

  select * into m from public.markets where id = p_market_id for update;
  if not found then
    raise exception 'market_not_found';
  end if;

  if m.status = 'resolved' then
    raise exception 'market_already_resolved';
  end if;

  update public.markets
  set status = 'resolved'
  where id = p_market_id;

  insert into public.resolutions (market_id, resolved_outcome, resolved_by)
  values (p_market_id, p_outcome, coalesce(p_resolved_by, '00000000-0000-0000-0000-000000000000'::uuid))
  on conflict (market_id) do update
    set resolved_outcome = excluded.resolved_outcome,
        resolved_by      = excluded.resolved_by,
        resolved_at      = now();

  for ord in
    select * from public.orders
    where market_id = p_market_id
      and status in ('open','partially_filled')
    for update
  loop
    update public.orders
    set status = 'cancelled',
        remaining_qty = 0,
        cancelled_at = now()
    where id = ord.id;

    if ord.reserved_cents_remaining > 0 then
      insert into public.wallets(user_id, balance_cents, updated_at)
      values (ord.user_id, 100000, now())
      on conflict (user_id) do nothing;
      perform 1 from public.wallets where user_id = ord.user_id for update;

      update public.wallets
      set balance_cents = balance_cents + ord.reserved_cents_remaining,
          updated_at = now()
      where user_id = ord.user_id;

      insert into public.ledger_entries(user_id, type, amount_cents, market_id, order_id)
      values (ord.user_id, 'refund_on_resolve', ord.reserved_cents_remaining, p_market_id, ord.id);

      update public.orders
      set reserved_cents_remaining = 0
      where id = ord.id;
    end if;
  end loop;

  if m.market_type = 'parimutuel' then
    perform public.pay_parimutuel_pool_v1(p_market_id, p_outcome);
    return;
  end if;

  for p in
    select * from public.positions where market_id = p_market_id for update
  loop
    insert into public.wallets (user_id, balance_cents, updated_at)
    values (p.user_id, 100000, now())
    on conflict (user_id) do nothing;
    perform 1 from public.wallets where user_id = p.user_id for update;

    if p.outcome = p_outcome then
      if p.qty > 0 then
        payout := 100::bigint * p.qty::bigint;
        update public.wallets
        set balance_cents = balance_cents + payout,
            updated_at    = now()
        where user_id = p.user_id;
        insert into public.ledger_entries (user_id, type, amount_cents, market_id)
        values (p.user_id, 'settlement', payout, p_market_id);
      elsif p.qty < 0 then
        update public.positions
        set collateral_cents = greatest(collateral_cents - (100::bigint * (-p.qty)::bigint), 0),
            updated_at       = now()
        where user_id = p.user_id and market_id = p_market_id and outcome = p.outcome;
      end if;
    else
      if p.qty < 0 then
        payout := 100::bigint * (-p.qty)::bigint;
        update public.wallets
        set balance_cents = balance_cents + payout,
            updated_at    = now()
        where user_id = p.user_id;
        update public.positions
        set collateral_cents = greatest(collateral_cents - payout, 0),
            updated_at       = now()
        where user_id = p.user_id and market_id = p_market_id and outcome = p.outcome;
        insert into public.ledger_entries (user_id, type, amount_cents, market_id)
        values (p.user_id, 'release_collateral', payout, p_market_id);
      end if;
    end if;

    update public.positions
    set qty                = 0,
        avg_open_price_cents = null,
        collateral_cents   = 0,
        updated_at         = now()
    where user_id = p.user_id and market_id = p_market_id and outcome = p.outcome;
  end loop;
end;
$$;

revoke execute on function public.resolve_market_admin_v1(uuid, text, uuid) from public, anon, authenticated;
revoke execute on function public.resolve_parimutuel_admin_v1(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.resolve_market_admin_v1(uuid, text, uuid) to service_role;
grant execute on function public.resolve_parimutuel_admin_v1(uuid, text, uuid) to service_role;
