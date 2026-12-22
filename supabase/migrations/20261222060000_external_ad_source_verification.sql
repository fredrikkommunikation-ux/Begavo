alter table public.begavo_external_ads
  add column if not exists source_verification_status text not null default 'unverified',
  add column if not exists source_verified_at timestamptz,
  add column if not exists source_verified_url text,
  add column if not exists source_verified_host text,
  add column if not exists source_verification_reason text;

alter table public.begavo_external_ads
  drop constraint if exists begavo_external_ads_source_verification_status_check;
alter table public.begavo_external_ads
  add constraint begavo_external_ads_source_verification_status_check
  check (source_verification_status in ('unverified','verified','rejected'));

create index if not exists begavo_external_ads_verification_queue_idx
  on public.begavo_external_ads (source_verification_status, updated_at desc)
  where status in ('pending','approved');

update public.begavo_external_ads
set status='pending',
    source_verification_status='unverified',
    source_verified_at=null,
    source_verified_url=null,
    source_verified_host=null,
    source_verification_reason='Inväntar automatisk kontroll av originalannonsens källa.',
    updated_at=now()
where status='approved';

create or replace function public.begavo_guard_external_ad_publication()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  if new.status = 'approved' and coalesce(new.source_verification_status,'unverified') <> 'verified' then
    raise exception 'External listing cannot be published before source verification';
  end if;
  if new.source_verification_status = 'verified' and new.source_verified_at is null then
    raise exception 'Verified external listing requires source_verified_at';
  end if;
  return new;
end;
$$;
drop trigger if exists begavo_external_ad_publication_guard on public.begavo_external_ads;
create trigger begavo_external_ad_publication_guard
before insert or update of status, source_verification_status, source_verified_at
on public.begavo_external_ads
for each row execute function public.begavo_guard_external_ad_publication();
