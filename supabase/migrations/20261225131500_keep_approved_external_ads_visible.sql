-- Keep approved external ads public without an arbitrary source-verification age limit.
-- Ads still require an approved status, explicit permission, verified source details,
-- approved content, and a valid publication window. Expiry and start dates remain enforced.

create or replace function public.begavo_guard_external_ad_publication()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if new.status = 'approved' and (
    coalesce(new.source_verification_status,'unverified') <> 'verified'
    or new.source_verified_at is null
    or nullif(btrim(new.source_verified_url),'') is null
    or nullif(btrim(new.source_verified_host),'') is null
    or coalesce(new.content_review_status,'pending') <> 'approved'
    or new.content_reviewed_at is null
  ) then
    raise exception 'External listing requires verified source details and content approval';
  end if;
  return new;
end;
$function$;

drop policy if exists "Approved verified reviewed external ads are public" on public.begavo_external_ads;

create policy "Approved verified reviewed external ads are public"
on public.begavo_external_ads
for select
to anon, authenticated
using (
  status = 'approved'
  and permission_confirmed = true
  and source_verification_status = 'verified'
  and source_verified_at is not null
  and source_verified_url is not null
  and source_verified_host is not null
  and content_review_status = 'approved'
  and content_reviewed_at is not null
  and (expires_at is null or expires_at > now())
  and (starts_at is null or starts_at <= now())
);
