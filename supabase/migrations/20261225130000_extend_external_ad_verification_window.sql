-- Keep approved partner listings visible for seven days after a successful source check.
-- The 24-hour window hid hundreds of already verified ads when the verifier did not run daily.

create or replace function public.begavo_guard_external_ad_publication()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'approved' and (
    coalesce(new.source_verification_status,'unverified') <> 'verified'
    or new.source_verified_at is null
    or new.source_verified_at < now() - interval '7 days'
    or nullif(btrim(new.source_verified_url),'') is null
    or nullif(btrim(new.source_verified_host),'') is null
    or coalesce(new.content_review_status,'pending') <> 'approved'
    or new.content_reviewed_at is null
  ) then
    raise exception 'External listing requires source verification within seven days and content approval';
  end if;
  return new;
end;
$$;

drop policy if exists "Approved verified reviewed external ads are public" on public.begavo_external_ads;
create policy "Approved verified reviewed external ads are public"
on public.begavo_external_ads
for select to anon, authenticated
using (
  status = 'approved'
  and permission_confirmed = true
  and source_verification_status = 'verified'
  and source_verified_at > now() - interval '7 days'
  and source_verified_url is not null
  and source_verified_host is not null
  and content_review_status = 'approved'
  and content_reviewed_at is not null
  and (expires_at is null or expires_at > now())
  and (starts_at is null or starts_at <= now())
);
