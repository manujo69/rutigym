-- Synchronized user settings (theme, language, image model) stored as key/value rows so each
-- preference resolves conflicts independently with the same last-write-wins rules as the rest.

create table if not exists public.user_preference (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  key text not null,
  value text not null,
  updated_at timestamptz not null,
  deleted_at timestamptz,
  primary key (user_id, key)
);

create index if not exists user_preference_user_updated_idx
  on public.user_preference (user_id, updated_at);

alter table public.user_preference enable row level security;
drop policy if exists user_preference_owner on public.user_preference;
create policy user_preference_owner on public.user_preference
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop trigger if exists user_preference_keep_latest on public.user_preference;
create trigger user_preference_keep_latest
  before insert or update on public.user_preference
  for each row execute function public.keep_latest_write();
