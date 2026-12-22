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
  ) then
    raise exception 'External listing requires a recent successful source verification before publication';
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

drop policy if exists "Approved permitted external ads are public" on public.begavo_external_ads;
create policy "Approved verified external ads are public"
on public.begavo_external_ads
for select to anon, authenticated
using (
  status = 'approved'
  and permission_confirmed = true
  and source_verification_status = 'verified'
  and source_verified_at > now() - interval '24 hours'
  and source_verified_url is not null
  and source_verified_host is not null
  and (expires_at is null or expires_at > now())
  and (starts_at is null or starts_at <= now())
);
