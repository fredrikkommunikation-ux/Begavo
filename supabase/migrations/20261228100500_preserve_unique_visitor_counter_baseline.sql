-- Preserve the existing lifetime unique-visitor total in the visible counter.
-- Only sessions from browsers already counted as unique add to the historical baseline.

alter table private.begavo_site_visits
  add column if not exists is_returning boolean not null default false;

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
  returning_visitor boolean;
  total_visits bigint;
begin
  if p_visit_id is null or p_visitor_id is null then
    raise exception 'visit id and visitor id are required';
  end if;

  select exists (
    select 1 from public.begavo_site_visitors v
    where v.visitor_id = p_visitor_id
  ) into returning_visitor;

  insert into private.begavo_site_visits (visit_id, visitor_id, is_returning)
  values (p_visit_id, p_visitor_id, returning_visitor)
  on conflict (visit_id) do nothing;

  select
    (select count(*) from public.begavo_site_visitors) +
    (select count(*) from private.begavo_site_visits where is_returning)
  into total_visits;

  return total_visits;
end;
$function$;

create or replace function public.get_begavo_site_visit_count()
returns bigint
language sql
security definer
set search_path = ''
as $function$
  select
    (select count(*) from public.begavo_site_visitors) +
    (select count(*) from private.begavo_site_visits where is_returning);
$function$;
