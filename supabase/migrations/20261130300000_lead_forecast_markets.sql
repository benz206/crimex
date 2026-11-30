alter table public.prediction_runs drop constraint if exists prediction_runs_triggered_by_check;
alter table public.prediction_runs add constraint prediction_runs_triggered_by_check
  check (triggered_by in ('cron', 'manual', 'lead'));

create unique index if not exists prediction_runs_lead_window_uniq
  on public.prediction_runs (model_id, horizon_hours, window_start)
  where triggered_by = 'lead';

create or replace function public.count_window_incidents_v1(
  p_start_ms bigint,
  p_end_ms bigint,
  p_type text,
  p_city text
) returns integer
language sql
stable
set search_path = public
as $$
  select count(*)::int
  from incidents i
  where i.date_ms >= p_start_ms
    and i.date_ms < p_end_ms
    and i.removed_at is null
    and i.city = p_city
    and upper(btrim(i.description)) = upper(btrim(p_type))
    and upper(btrim(i.description)) not in ('ROADSIDE TEST', 'ROAD TEST', 'ROADTEST')
    and upper(btrim(i.description)) not like 'FEDERAL STATS%';
$$;

revoke execute on function public.count_window_incidents_v1(bigint, bigint, text, text) from public, anon, authenticated;
grant execute on function public.count_window_incidents_v1(bigint, bigint, text, text) to service_role;
