-- Rutigym cloud sync: remote mirror of the SQLite syncable tables, RLS per user and app_config.
-- Apply once from the Supabase SQL Editor (or `supabase db push`). Safe to paste again: tables and
-- indexes use IF NOT EXISTS and every policy is dropped before being recreated.

-- ---------------------------------------------------------------------------
-- Syncable tables. Identity = natural key from SQLite + user_id.
-- `updated_at` / `deleted_at` drive row-level last-write-wins and tombstones.
-- ---------------------------------------------------------------------------

create table if not exists public.plan_day (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day text not null,
  position integer not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  primary key (user_id, day)
);

create table if not exists public.step_day (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  date text not null,
  steps integer not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  primary key (user_id, date)
);

create table if not exists public.routine_name (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day text not null,
  name text not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  primary key (user_id, day)
);

create table if not exists public.routine_type (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day text not null,
  label text not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  primary key (user_id, day)
);

create table if not exists public.routine_item (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day text not null,
  exercise_id text not null,
  series integer not null,
  position integer not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  primary key (user_id, day, exercise_id)
);

create table if not exists public.set_log (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day text not null,
  exercise_id text not null,
  position integer not null,
  reps integer not null,
  kg double precision not null,
  done integer not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  primary key (user_id, day, exercise_id, position)
);

create table if not exists public.last_value (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  exercise_id text not null,
  reps integer not null,
  kg double precision not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  primary key (user_id, exercise_id)
);

create table if not exists public.workout_session (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null,
  date text not null,
  day text not null,
  demo integer not null default 0,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  primary key (user_id, id)
);

create table if not exists public.session_set (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  session_id text not null,
  exercise_id text not null,
  position integer not null,
  reps integer not null,
  kg double precision not null,
  done integer not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  primary key (user_id, session_id, exercise_id, position),
  constraint session_set_session_fk foreign key (user_id, session_id)
    references public.workout_session (user_id, id) on delete cascade
);

create index if not exists plan_day_user_updated_idx on public.plan_day (user_id, updated_at);
create index if not exists step_day_user_updated_idx on public.step_day (user_id, updated_at);
create index if not exists routine_name_user_updated_idx on public.routine_name (user_id, updated_at);
create index if not exists routine_type_user_updated_idx on public.routine_type (user_id, updated_at);
create index if not exists routine_item_user_updated_idx on public.routine_item (user_id, updated_at);
create index if not exists set_log_user_updated_idx on public.set_log (user_id, updated_at);
create index if not exists last_value_user_updated_idx on public.last_value (user_id, updated_at);
create index if not exists workout_session_user_updated_idx on public.workout_session (user_id, updated_at);
create index if not exists session_set_user_updated_idx on public.session_set (user_id, updated_at);

-- ---------------------------------------------------------------------------
-- Row Level Security: each authenticated user only sees and writes their own rows.
-- ---------------------------------------------------------------------------

alter table public.plan_day enable row level security;
drop policy if exists plan_day_owner on public.plan_day;
create policy plan_day_owner on public.plan_day
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table public.step_day enable row level security;
drop policy if exists step_day_owner on public.step_day;
create policy step_day_owner on public.step_day
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table public.routine_name enable row level security;
drop policy if exists routine_name_owner on public.routine_name;
create policy routine_name_owner on public.routine_name
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table public.routine_type enable row level security;
drop policy if exists routine_type_owner on public.routine_type;
create policy routine_type_owner on public.routine_type
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table public.routine_item enable row level security;
drop policy if exists routine_item_owner on public.routine_item;
create policy routine_item_owner on public.routine_item
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table public.set_log enable row level security;
drop policy if exists set_log_owner on public.set_log;
create policy set_log_owner on public.set_log
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table public.last_value enable row level security;
drop policy if exists last_value_owner on public.last_value;
create policy last_value_owner on public.last_value
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table public.workout_session enable row level security;
drop policy if exists workout_session_owner on public.workout_session;
create policy workout_session_owner on public.workout_session
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

alter table public.session_set enable row level security;
drop policy if exists session_set_owner on public.session_set;
create policy session_set_owner on public.session_set
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Remote config: public read (needed before login by the version gate), no public writes.
-- ---------------------------------------------------------------------------

create table if not exists public.app_config (
  platform text primary key,
  min_supported_version text not null
);

alter table public.app_config enable row level security;
drop policy if exists app_config_read on public.app_config;
create policy app_config_read on public.app_config
  for select to anon, authenticated
  using (true);

insert into public.app_config (platform, min_supported_version)
values ('android', '0.2.0'), ('web', '0.2.0')
on conflict (platform) do nothing;
