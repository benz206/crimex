revoke execute on function public.bulk_update_prediction_actuals(uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.create_market_admin_v1(text, text, text, timestamptz, timestamptz, jsonb) from public, anon, authenticated;
revoke execute on function public.generate_prediction_run_short_id_v1() from public, anon, authenticated;
revoke execute on function public.get_daily_incident_counts(date, date, text, text) from public, anon, authenticated;
revoke execute on function public.ingest_incident_v1(integer, bigint, text, text, text, double precision, double precision) from public, anon, authenticated;
revoke execute on function public.prediction_runs_fill_identity_v1() from public, anon, authenticated;
revoke execute on function public.resolve_market_admin_v1(uuid, text) from public, anon, authenticated;
revoke execute on function public.resolve_parimutuel_admin_v1(uuid, text) from public, anon, authenticated;
revoke execute on function public.set_current_model_version_set(text, text) from public, anon, authenticated;
revoke execute on function public.try_lock_model_state(bigint) from public, anon, authenticated;
revoke execute on function public.unlock_model_state(bigint) from public, anon, authenticated;

grant execute on function public.bulk_update_prediction_actuals(uuid, jsonb) to service_role;
grant execute on function public.create_market_admin_v1(text, text, text, timestamptz, timestamptz, jsonb) to service_role;
grant execute on function public.generate_prediction_run_short_id_v1() to service_role;
grant execute on function public.get_daily_incident_counts(date, date, text, text) to service_role;
grant execute on function public.ingest_incident_v1(integer, bigint, text, text, text, double precision, double precision) to service_role;
grant execute on function public.prediction_runs_fill_identity_v1() to service_role;
grant execute on function public.resolve_market_admin_v1(uuid, text) to service_role;
grant execute on function public.resolve_parimutuel_admin_v1(uuid, text) to service_role;
grant execute on function public.set_current_model_version_set(text, text) to service_role;
grant execute on function public.try_lock_model_state(bigint) to service_role;
grant execute on function public.unlock_model_state(bigint) to service_role;

revoke execute on function public.cancel_order_v1(uuid) from public, anon;
revoke execute on function public.claim_daily_bonus_v1() from public, anon;
revoke execute on function public.create_market_v1(text, text, text, timestamptz, timestamptz) from public, anon;
revoke execute on function public.create_parimutuel_market_v1(text, text, text, timestamptz, timestamptz) from public, anon;
revoke execute on function public.fund_wallet_v1(bigint) from public, anon;
revoke execute on function public.get_or_create_wallet_v1() from public, anon;
revoke execute on function public.place_order_v1(uuid, text, text, text, integer, integer) from public, anon;
revoke execute on function public.place_parimutuel_bet_v1(uuid, text, bigint) from public, anon;
revoke execute on function public.resolve_market_v1(uuid, text) from public, anon;
revoke execute on function public.resolve_parimutuel_market_v1(uuid, text) from public, anon;

grant execute on function public.cancel_order_v1(uuid) to authenticated, service_role;
grant execute on function public.claim_daily_bonus_v1() to authenticated, service_role;
grant execute on function public.create_market_v1(text, text, text, timestamptz, timestamptz) to authenticated, service_role;
grant execute on function public.create_parimutuel_market_v1(text, text, text, timestamptz, timestamptz) to authenticated, service_role;
grant execute on function public.fund_wallet_v1(bigint) to authenticated, service_role;
grant execute on function public.get_or_create_wallet_v1() to authenticated, service_role;
grant execute on function public.place_order_v1(uuid, text, text, text, integer, integer) to authenticated, service_role;
grant execute on function public.place_parimutuel_bet_v1(uuid, text, bigint) to authenticated, service_role;
grant execute on function public.resolve_market_v1(uuid, text) to authenticated, service_role;
grant execute on function public.resolve_parimutuel_market_v1(uuid, text) to authenticated, service_role;

alter function public.list_model_versions(text) security invoker;

alter function public.bulk_update_prediction_actuals(uuid, jsonb) set search_path = public;
alter function public.generate_prediction_run_short_id_v1() set search_path = public;
alter function public.get_incident_type_stats_v1() set search_path = public;
alter function public.get_model_calibration_v1(text, integer) set search_path = public;
alter function public.get_run_prediction_stats_v1() set search_path = public;
alter function public.prediction_runs_fill_identity_v1() set search_path = public;
alter function public.try_lock_model_state(bigint) set search_path = public;
alter function public.unlock_model_state(bigint) set search_path = public;
alter function public.get_prediction_calibration_v1(integer) set search_path = public;
alter function public.get_prediction_daily_performance_v1() set search_path = public;
