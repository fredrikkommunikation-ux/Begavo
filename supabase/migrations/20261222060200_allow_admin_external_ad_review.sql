drop policy if exists "BEGAVO admins review external ads" on public.begavo_external_ads;
create policy "BEGAVO admins review external ads"
on public.begavo_external_ads
for select to authenticated
using (public.is_begavo_admin());

drop policy if exists "BEGAVO admins update external ads" on public.begavo_external_ads;
create policy "BEGAVO admins update external ads"
on public.begavo_external_ads
for update to authenticated
using (public.is_begavo_admin())
with check (public.is_begavo_admin());
