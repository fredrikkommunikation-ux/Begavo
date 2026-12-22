-- Require a separate human content review before any partner listing can be public.
alter table public.begavo_external_ads
  add column if not exists content_review_status text not null default 'pending',
  add column if not exists content_reviewed_at timestamptz,
  add column if not exists content_review_reason text;

alter table public.begavo_external_ads
  drop constraint if exists begavo_external_ads_content_review_status_check;
alter table public.begavo_external_ads
  add constraint begavo_external_ads_content_review_status_check
  check (content_review_status in ('pending','approved','rejected'));

create or replace function public.begavo_guard_external_ad_publication()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.status = 'approved' and (
    coalesce(new.source_verification_status,'unverified') <> 'verified'
    or new.source_verified_at is null
    or new.source_verified_at < now() - interval '24 hours'
    or nullif(btrim(new.source_verified_url),'') is null
    or nullif(btrim(new.source_verified_host),'') is null
    or coalesce(new.content_review_status,'pending') <> 'approved'
    or new.content_reviewed_at is null
  ) then
    raise exception 'External listing requires fresh source verification and separate content approval';
  end if;
  return new;
end;
$$;

drop policy if exists "Approved verified external ads are public" on public.begavo_external_ads;
create policy "Approved verified reviewed external ads are public"
on public.begavo_external_ads
for select to anon, authenticated
using (
  status = 'approved'
  and permission_confirmed = true
  and source_verification_status = 'verified'
  and source_verified_at > now() - interval '24 hours'
  and source_verified_url is not null
  and source_verified_host is not null
  and content_review_status = 'approved'
  and content_reviewed_at is not null
  and (expires_at is null or expires_at > now())
  and (starts_at is null or starts_at <= now())
);
