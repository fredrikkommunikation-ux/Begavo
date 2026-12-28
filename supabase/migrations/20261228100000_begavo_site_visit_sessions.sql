-- Count public browsing sessions separately from lifetime unique browsers.
-- Existing begavo_site_visitors rows and the 684 lifetime unique count remain untouched.

create table if not exists private.begavo_site_visits (
  visit_id uuid primary key,
  visitor_id uuid not null,
  first_seen_at timestamptz not null default now()
);
create index if not exists begavo_site_visits_first_seen_idx
  on private.begavo_site_visits (first_seen_at desc);
alter table private.begavo_site_visits enable row level security;

create or replace function public.record_begavo_site_visit(
  p_visit_id uuid,
  p_visitor_id uuid
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $function$
declare
  total_visits bigint;
begin
  if p_visit_id is null or p_visitor_id is null then
    raise exception 'visit id and visitor id are required';
  end if;

  insert into private.begavo_site_visits (visit_id, visitor_id)
  values (p_visit_id, p_visitor_id)
  on conflict (visit_id) do nothing;

  select count(*) into total_visits
  from private.begavo_site_visits;

  return total_visits;
end;
$function$;

create or replace function public.get_begavo_site_visit_count()
returns bigint
language sql
security definer
set search_path = ''
as $function$
  select count(*) from private.begavo_site_visits;
$function$;

revoke all on function public.record_begavo_site_visit(uuid, uuid) from public, anon, authenticated;
revoke all on function public.get_begavo_site_visit_count() from public, anon, authenticated;
grant execute on function public.record_begavo_site_visit(uuid, uuid) to anon, authenticated;
grant execute on function public.get_begavo_site_visit_count() to anon, authenticated;
