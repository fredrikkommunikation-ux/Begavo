-- Keep approved external listings visible after a successful source check.
-- A 24-hour timestamp window caused otherwise valid ads to disappear solely
-- because the verifier had not refreshed them within one day. Explicit
-- rejection, expiry, start dates, source verification and content review
-- remain enforced.
create or replace function public.begavo_guard_external_ad_publication()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.status = 'approved' and (
    coalesce(new.source_verification_status,'unverified') <> 'verified'
    or new.source_verified_at is null
    or nullif(btrim(new.source_verified_url),'') is null
    or nullif(btrim(new.source_verified_host),'') is null
    or coalesce(new.content_review_status,'pending') <> 'approved'
    or new.content_reviewed_at is null
  ) then
    raise exception 'External listing requires successful source verification and separate content approval';
  end if;
  if new.source_verification_status = 'verified' and (
    new.source_verified_at is null
    or nullif(btrim(new.source_verified_url),'') is null
    or nullif(btrim(new.source_verified_host),'') is null
  ) then
    raise exception 'Verified external listing requires timestamp, verified URL and host';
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
  and source_verified_at is not null
  and source_verified_url is not null
  and source_verified_host is not null
  and content_review_status = 'approved'
  and content_reviewed_at is not null
  and (expires_at is null or expires_at > now())
  and (starts_at is null or starts_at <= now())
);
