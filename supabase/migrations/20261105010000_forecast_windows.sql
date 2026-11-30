create unique index if not exists prediction_runs_cron_window_uniq
  on public.prediction_runs (model_id, horizon_hours, window_start)
  where triggered_by = 'cron';
