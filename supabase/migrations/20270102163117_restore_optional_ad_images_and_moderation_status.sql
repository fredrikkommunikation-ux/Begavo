-- Align database validation with the authenticated moderation endpoint.
-- Existing rows are not rewritten. Moderation alone determines the status.
create or replace function public.begavo_auto_publish_ad()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $function$
begin
  if nullif(btrim(coalesce(new.rubrik, '')), '') is null then
    raise exception 'Annonsen måste ha en rubrik.';
  end if;
  if nullif(btrim(coalesce(new.kategori, '')), '') is null then
    raise exception 'Annonsen måste ha en kategori.';
  end if;
  if new.pris is not null and new.pris < 0 then
    raise exception 'Annonsen måste ha ett giltigt pris.';
  end if;
  return new;
end;
$function$;

-- New ads and owner edits must pass the authenticated server moderation flow.
-- Admin update and owner delete policies remain unchanged.
drop policy if exists annonser_insert_own_auto_publish on public.annonser;
drop policy if exists annonser_owner_update on public.annonser;
