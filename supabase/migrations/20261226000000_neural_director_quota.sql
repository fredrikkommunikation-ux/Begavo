-- Per-account, atomic limit of two Neural Director generations per UTC day.
create schema if not exists private;

create table if not exists private.neural_director_daily_quota (
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null,
  videos_used integer not null check (videos_used between 0 and 2),
  primary key (user_id, usage_date)
);

create table if not exists private.neural_director_jobs (
  job_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider_job_id text,
  created_at timestamptz not null default now()
);

alter table private.neural_director_daily_quota enable row level security;
alter table private.neural_director_jobs enable row level security;
revoke all on schema private from public, anon, authenticated;
revoke all on all tables in schema private from public, anon, authenticated;

create or replace function private.neural_director_reserve_job(p_job_id text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_used integer;
begin
  if v_user is null or p_job_id !~ '^[A-Za-z0-9_-]{1,128}$' then
    raise exception 'Authentication or job id invalid';
  end if;
  insert into private.neural_director_daily_quota(user_id, usage_date, videos_used)
  values (v_user, (now() at time zone 'UTC')::date, 1)
  on conflict (user_id, usage_date) do update
    set videos_used = private.neural_director_daily_quota.videos_used + 1
    where private.neural_director_daily_quota.videos_used < 2
  returning videos_used into v_used;
  if v_used is null then
    return jsonb_build_object('allowed', false, 'remaining', 0);
  end if;
  insert into private.neural_director_jobs(job_id, user_id)
  values (p_job_id, v_user);
  return jsonb_build_object('allowed', true, 'used', v_used, 'remaining', 2 - v_used);
end;
$$;

create or replace function private.neural_director_set_provider_job(p_job_id text, p_provider_job_id text)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null or p_provider_job_id !~ '^[A-Za-z0-9_-]{1,128}$' then return false; end if;
  update private.neural_director_jobs
    set provider_job_id = p_provider_job_id
    where job_id = p_job_id and user_id = auth.uid();
  return found;
end;
$$;

create or replace function private.neural_director_get_provider_job(p_job_id text)
returns text language sql security definer set search_path = ''
as $$
  select provider_job_id from private.neural_director_jobs
  where job_id = p_job_id and user_id = auth.uid()
$$;

create or replace function private.neural_director_release_job(p_job_id text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare v_user uuid := auth.uid(); v_created timestamptz;
begin
  if v_user is null then return false; end if;
  delete from private.neural_director_jobs
    where job_id = p_job_id and user_id = v_user
    returning created_at into v_created;
  if v_created is null then return false; end if;
  update private.neural_director_daily_quota
    set videos_used = greatest(0, videos_used - 1)
    where user_id = v_user and usage_date = (v_created at time zone 'UTC')::date;
  return true;
end;
$$;

revoke all on function private.neural_director_reserve_job(text) from public, anon;
revoke all on function private.neural_director_set_provider_job(text,text) from public, anon;
revoke all on function private.neural_director_get_provider_job(text) from public, anon;
revoke all on function private.neural_director_release_job(text) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.neural_director_reserve_job(text) to authenticated;
grant execute on function private.neural_director_set_provider_job(text,text) to authenticated;
grant execute on function private.neural_director_get_provider_job(text) to authenticated;
grant execute on function private.neural_director_release_job(text) to authenticated;

create or replace function public.neural_director_reserve_job(p_job_id text)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.neural_director_reserve_job(p_job_id) $$;
create or replace function public.neural_director_set_provider_job(p_job_id text, p_provider_job_id text)
returns boolean language sql security invoker set search_path = ''
as $$ select private.neural_director_set_provider_job(p_job_id, p_provider_job_id) $$;
create or replace function public.neural_director_get_provider_job(p_job_id text)
returns text language sql security invoker set search_path = ''
as $$ select private.neural_director_get_provider_job(p_job_id) $$;
create or replace function public.neural_director_release_job(p_job_id text)
returns boolean language sql security invoker set search_path = ''
as $$ select private.neural_director_release_job(p_job_id) $$;

revoke all on function public.neural_director_reserve_job(text) from public, anon;
revoke all on function public.neural_director_set_provider_job(text,text) from public, anon;
revoke all on function public.neural_director_get_provider_job(text) from public, anon;
revoke all on function public.neural_director_release_job(text) from public, anon;
grant execute on function public.neural_director_reserve_job(text) to authenticated;
grant execute on function public.neural_director_set_provider_job(text,text) to authenticated;
grant execute on function public.neural_director_get_provider_job(text) to authenticated;
grant execute on function public.neural_director_release_job(text) to authenticated;
