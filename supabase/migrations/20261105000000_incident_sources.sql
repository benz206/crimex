create table if not exists public.incident_sources (
  id text primary key,
  region text not null,
  kind text not null check (kind in ('reported_incidents', 'calls_for_service')),
  live boolean not null,
  last_ingested_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.incident_sources enable row level security;

create policy incident_sources_public_read on public.incident_sources
  for select to anon, authenticated using (true);

insert into public.incident_sources (id, region, kind, live)
values ('halton', 'halton', 'reported_incidents', true)
on conflict (id) do nothing;

alter table public.incidents
  add column if not exists source_id text references public.incident_sources (id),
  add column if not exists source_key text,
  add column if not exists category text,
  add column if not exists first_seen_at timestamptz,
  add column if not exists last_seen_at timestamptz,
  add column if not exists removed_at timestamptz;

update public.incidents
set source_id = 'halton',
    source_key = objectid::text,
    last_seen_at = coalesce(last_seen_at, inserted_at)
where source_id is null;

alter table public.incidents
  alter column source_id set not null,
  alter column source_key set not null,
  alter column last_seen_at set not null,
  alter column last_seen_at set default now(),
  alter column objectid drop not null;

alter table public.incidents drop constraint if exists incidents_objectid_uniq;
alter table public.incidents add constraint incidents_source_key_uniq unique (source_id, source_key);

create index if not exists incidents_source_date_idx on public.incidents (source_id, date_ms);

create table if not exists public.incident_changes (
  id bigint generated always as identity primary key,
  incident_id bigint not null references public.incidents (id) on delete cascade,
  source_id text not null references public.incident_sources (id),
  change text not null check (change in ('added', 'updated', 'removed', 'restored')),
  fields jsonb,
  observed_at timestamptz not null default now()
);

create index if not exists incident_changes_source_observed_idx
  on public.incident_changes (source_id, observed_at desc);
create index if not exists incident_changes_incident_idx
  on public.incident_changes (incident_id);

alter table public.incident_changes enable row level security;

create policy incident_changes_public_read on public.incident_changes
  for select to anon, authenticated using (true);

create or replace function public.ingest_incidents_v1(
  p_source jsonb,
  p_rows jsonb,
  p_scan_start_ms bigint,
  p_scan_end_ms bigint,
  p_watch boolean
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_source_id text := p_source ->> 'id';
  v_added bigint[];
  v_removed bigint[];
  v_existing integer;
  v_changed integer;
begin
  insert into incident_sources (id, region, kind, live, last_ingested_at)
  values (v_source_id, p_source ->> 'region', p_source ->> 'kind', (p_source ->> 'live')::boolean, now())
  on conflict (id) do update
    set region = excluded.region,
        kind = excluded.kind,
        live = excluded.live,
        last_ingested_at = excluded.last_ingested_at;

  create temporary table incoming on commit drop as
  select distinct on (r.source_key) r.*
  from jsonb_to_recordset(p_rows) as r(
    source_key text,
    objectid integer,
    date_ms bigint,
    city text,
    description text,
    case_no text,
    category text,
    lng double precision,
    lat double precision
  )
  order by r.source_key;

  insert into incident_changes (incident_id, source_id, change, fields)
  select
    i.id,
    v_source_id,
    case when i.removed_at is not null then 'restored' else 'updated' end,
    nullif(jsonb_strip_nulls(jsonb_build_object(
      'date_ms', case when i.date_ms is distinct from n.date_ms
        then jsonb_build_object('old', i.date_ms, 'new', n.date_ms) end,
      'city', case when i.city is distinct from n.city
        then jsonb_build_object('old', i.city, 'new', n.city) end,
      'description', case when i.description is distinct from n.description
        then jsonb_build_object('old', i.description, 'new', n.description) end,
      'case_no', case when i.case_no is distinct from n.case_no
        then jsonb_build_object('old', i.case_no, 'new', n.case_no) end,
      'location', case when (i.lng, i.lat) is distinct from (n.lng, n.lat)
        then jsonb_build_object('old', jsonb_build_array(i.lng, i.lat), 'new', jsonb_build_array(n.lng, n.lat)) end
    )), '{}'::jsonb)
  from incidents i
  join incoming n on i.source_id = v_source_id and i.source_key = n.source_key
  where p_watch
    and (
      i.removed_at is not null
      or (i.date_ms, i.city, i.description, i.case_no, i.lng, i.lat)
         is distinct from (n.date_ms, n.city, n.description, n.case_no, n.lng, n.lat)
    );
  get diagnostics v_changed = row_count;

  update incidents i
  set objectid = n.objectid,
      date_ms = n.date_ms,
      city = n.city,
      description = n.description,
      case_no = n.case_no,
      category = n.category,
      lng = n.lng,
      lat = n.lat,
      last_seen_at = now(),
      removed_at = null
  from incoming n
  where i.source_id = v_source_id and i.source_key = n.source_key;
  get diagnostics v_existing = row_count;

  with inserted as (
    insert into incidents (
      source_id, source_key, objectid, date_ms, city, description, case_no, category, lng, lat,
      first_seen_at, last_seen_at
    )
    select
      v_source_id, n.source_key, n.objectid, n.date_ms, n.city, n.description, n.case_no, n.category,
      n.lng, n.lat, case when p_watch then now() end, now()
    from incoming n
    where not exists (
      select 1 from incidents i where i.source_id = v_source_id and i.source_key = n.source_key
    )
    returning id
  )
  select coalesce(array_agg(id), '{}') into v_added from inserted;

  with gone as (
    update incidents i
    set removed_at = now()
    where i.source_id = v_source_id
      and i.removed_at is null
      and i.date_ms between p_scan_start_ms and p_scan_end_ms
      and not exists (select 1 from incoming n where n.source_key = i.source_key)
    returning i.id
  )
  select coalesce(array_agg(id), '{}') into v_removed from gone;

  if p_watch then
    insert into incident_changes (incident_id, source_id, change)
    select unnest(v_added), v_source_id, 'added'
    union all
    select unnest(v_removed), v_source_id, 'removed';
  end if;

  return jsonb_build_object(
    'fetched', (select count(*) from incoming),
    'added', cardinality(v_added),
    'existing', v_existing,
    'changed', v_changed,
    'removed', cardinality(v_removed)
  );
end;
$$;

revoke all on function public.ingest_incidents_v1(jsonb, jsonb, bigint, bigint, boolean) from public, anon, authenticated;
grant execute on function public.ingest_incidents_v1(jsonb, jsonb, bigint, bigint, boolean) to service_role;
