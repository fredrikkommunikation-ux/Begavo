create table public.begavo_care_requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  organization text not null check (char_length(btrim(organization)) between 2 and 120),
  organization_website text not null check (char_length(organization_website) <= 500 and organization_website ~ '^https://[^[:space:]<>]+$'),
  contact_email text not null check (char_length(contact_email) <= 254 and contact_email ~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$'),
  country_code text not null check (country_code ~ '^[A-Z]{2}$' or country_code = 'WORLD'),
  category text not null check (category in ('food','clothing','shelter','hygiene','medical','transport','education','other')),
  title text not null check (char_length(btrim(title)) between 5 and 120),
  description text not null check (char_length(btrim(description)) between 20 and 2000),
  status text not null default 'pending' check (status in ('pending','approved','rejected','closed')),
  created_at timestamptz not null default now()
);
create index begavo_care_status_created_idx on public.begavo_care_requests(status,created_at desc);
create index begavo_care_owner_idx on public.begavo_care_requests(owner_id);
alter table public.begavo_care_requests enable row level security;
revoke all on public.begavo_care_requests from public, anon, authenticated;
grant select (id,organization,organization_website,contact_email,country_code,category,title,description,status,created_at) on public.begavo_care_requests to anon,authenticated;
grant select (owner_id) on public.begavo_care_requests to authenticated;
grant insert (organization,organization_website,contact_email,country_code,category,title,description) on public.begavo_care_requests to authenticated;
grant update (status) on public.begavo_care_requests to authenticated;
grant delete on public.begavo_care_requests to authenticated;
create policy care_public_read on public.begavo_care_requests for select to anon,authenticated using (status = 'approved');
create policy care_owner_admin_read on public.begavo_care_requests for select to authenticated using (
  coalesce((select auth.jwt()->>'is_anonymous'),'false') = 'false' and (owner_id = (select auth.uid()) or (select public.is_begavo_admin()))
);
create policy care_submit_pending on public.begavo_care_requests for insert to authenticated with check (
  owner_id = (select auth.uid()) and status = 'pending' and coalesce((select auth.jwt()->>'is_anonymous'),'false') = 'false'
);
create policy care_admin_review on public.begavo_care_requests for update to authenticated using (
  coalesce((select auth.jwt()->>'is_anonymous'),'false') = 'false' and (select public.is_begavo_admin())
) with check (
  coalesce((select auth.jwt()->>'is_anonymous'),'false') = 'false' and (select public.is_begavo_admin())
);
create policy care_owner_admin_delete on public.begavo_care_requests for delete to authenticated using (
  coalesce((select auth.jwt()->>'is_anonymous'),'false') = 'false' and (owner_id = (select auth.uid()) or (select public.is_begavo_admin()))
);
