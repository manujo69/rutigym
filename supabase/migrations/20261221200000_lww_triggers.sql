-- Row-level last-write-wins guard for the syncable tables.
-- A client may upload a row edited on a clock that is behind another device: the trigger keeps
-- the stored revision whenever the incoming `updated_at` is not strictly newer (ties keep the
-- stored row too, so every client converges to the same server value when it pulls).

create or replace function public.keep_latest_write()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' and new.updated_at <= old.updated_at then
    return null;
  end if;
  return new;
end;
$$;

drop trigger if exists plan_day_keep_latest on public.plan_day;
create trigger plan_day_keep_latest
  before insert or update on public.plan_day
  for each row execute function public.keep_latest_write();

drop trigger if exists step_day_keep_latest on public.step_day;
create trigger step_day_keep_latest
  before insert or update on public.step_day
  for each row execute function public.keep_latest_write();

drop trigger if exists routine_name_keep_latest on public.routine_name;
create trigger routine_name_keep_latest
  before insert or update on public.routine_name
  for each row execute function public.keep_latest_write();

drop trigger if exists routine_type_keep_latest on public.routine_type;
create trigger routine_type_keep_latest
  before insert or update on public.routine_type
  for each row execute function public.keep_latest_write();

drop trigger if exists routine_item_keep_latest on public.routine_item;
create trigger routine_item_keep_latest
  before insert or update on public.routine_item
  for each row execute function public.keep_latest_write();

drop trigger if exists set_log_keep_latest on public.set_log;
create trigger set_log_keep_latest
  before insert or update on public.set_log
  for each row execute function public.keep_latest_write();

drop trigger if exists last_value_keep_latest on public.last_value;
create trigger last_value_keep_latest
  before insert or update on public.last_value
  for each row execute function public.keep_latest_write();

drop trigger if exists workout_session_keep_latest on public.workout_session;
create trigger workout_session_keep_latest
  before insert or update on public.workout_session
  for each row execute function public.keep_latest_write();

drop trigger if exists session_set_keep_latest on public.session_set;
create trigger session_set_keep_latest
  before insert or update on public.session_set
  for each row execute function public.keep_latest_write();
