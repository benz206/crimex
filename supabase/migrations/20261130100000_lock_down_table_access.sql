alter table public.prediction_actual_cache enable row level security;

revoke insert, update, delete, truncate, references, trigger on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke select on public.prediction_actual_cache from anon, authenticated;

drop policy if exists wallets_owner_all on public.wallets;
drop policy if exists wallets_owner_select on public.wallets;
create policy wallets_owner_select on public.wallets
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists daily_bonus_owner_select on public.daily_bonus_claims;
create policy daily_bonus_owner_select on public.daily_bonus_claims
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists ledger_entries_owner_select on public.ledger_entries;
create policy ledger_entries_owner_select on public.ledger_entries
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists orders_owner_select on public.orders;
create policy orders_owner_select on public.orders
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists positions_owner_select on public.positions;
create policy positions_owner_select on public.positions
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists prediction_check_jobs_auth_insert on public.prediction_check_jobs;
drop policy if exists prediction_check_jobs_auth_update on public.prediction_check_jobs;
drop policy if exists prediction_runs_auth_insert on public.prediction_runs;
drop policy if exists prediction_runs_auth_update on public.prediction_runs;
drop policy if exists predictions_auth_insert on public.predictions;
drop policy if exists predictions_auth_update on public.predictions;

revoke select on public.trades from anon, authenticated;
grant select (id, market_id, outcome, maker_order_id, taker_order_id, price_cents, qty, created_at)
  on public.trades to anon, authenticated;
drop policy if exists trades_public_read on public.trades;
create policy trades_public_read on public.trades
  for select to anon, authenticated using (true);

revoke select on public.parimutuel_bets from anon, authenticated;
grant select (id, market_id, outcome, amount_cents, created_at)
  on public.parimutuel_bets to anon, authenticated;
drop policy if exists parimutuel_bets_public_read on public.parimutuel_bets;
create policy parimutuel_bets_public_read on public.parimutuel_bets
  for select to anon, authenticated using (true);

alter view public.trades_public set (security_invoker = true);
alter view public.parimutuel_bets_public set (security_invoker = true);

revoke select on public.prediction_model_snapshots from anon, authenticated;
grant select (model_id, horizon_hours, source, run_id, updated_at)
  on public.prediction_model_snapshots to anon, authenticated;

revoke select on public.prediction_model_versions from anon, authenticated;
grant select (id, model_id, horizon_hours, version_label, trained_at, metrics, training_samples, is_current, created_at)
  on public.prediction_model_versions to anon, authenticated;
