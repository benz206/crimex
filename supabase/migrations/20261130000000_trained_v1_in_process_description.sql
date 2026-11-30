update public.prediction_models
set description = 'Per-horizon LightGBM Poisson regressor; inference runs in-process from the R2 snapshot.'
where id = 'trained-v1';
