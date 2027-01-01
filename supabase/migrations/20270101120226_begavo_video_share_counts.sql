create table public.begavo_video_shares (
  video_id uuid not null references public.begavo_videos(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  share_minute timestamptz not null default date_trunc('minute', now()),
  primary key (video_id, user_id, share_minute)
);
create index begavo_video_shares_user_idx on public.begavo_video_shares(user_id);
alter table public.begavo_video_shares enable row level security;
revoke all on table public.begavo_video_shares from public, anon, authenticated;
grant select(video_id) on public.begavo_video_shares to anon, authenticated;
grant insert(video_id) on public.begavo_video_shares to authenticated;
create policy "Public can count shares of published videos" on public.begavo_video_shares
  for select to anon, authenticated
  using (exists (select 1 from public.begavo_videos v where v.id = video_id and v.published));
create policy "Signed in users record a share as themselves" on public.begavo_video_shares
  for insert to authenticated
  with check ((select auth.uid()) = user_id
    and coalesce((select (auth.jwt()->>'is_anonymous')::boolean), false) = false
    and exists (select 1 from public.begavo_videos v where v.id = video_id and v.published));
