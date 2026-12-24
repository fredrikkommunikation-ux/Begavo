-- BEGAVO public short-video feed and creator studio foundation.
create table if not exists public.begavo_videos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 2 and 80),
  caption text not null default '' check (char_length(caption) <= 400),
  video_path text not null unique,
  duration_seconds numeric(6,2) not null check (duration_seconds > 0 and duration_seconds <= 60),
  soundtrack_preset text not null default 'none' check (soundtrack_preset in ('none','pulse','calm','electro')),
  rights_confirmed boolean not null default false check (rights_confirmed = true),
  published boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists begavo_videos_public_created_idx on public.begavo_videos (created_at desc) where published = true;
alter table public.begavo_videos enable row level security;
revoke all on public.begavo_videos from anon, authenticated;
grant select (id,title,caption,video_path,duration_seconds,soundtrack_preset,created_at) on public.begavo_videos to anon, authenticated;
grant insert (user_id,title,caption,video_path,duration_seconds,soundtrack_preset,rights_confirmed,published) on public.begavo_videos to authenticated;
grant update (title,caption,soundtrack_preset,published) on public.begavo_videos to authenticated;
grant delete on public.begavo_videos to authenticated;
drop policy if exists "Public can view published BEGAVO videos" on public.begavo_videos;
create policy "Public can view published BEGAVO videos" on public.begavo_videos for select to anon, authenticated using (published = true);
drop policy if exists "Creators can publish own BEGAVO videos" on public.begavo_videos;
create policy "Creators can publish own BEGAVO videos" on public.begavo_videos for insert to authenticated with check (user_id = (select auth.uid()) and rights_confirmed = true);
drop policy if exists "Creators can edit own BEGAVO videos" on public.begavo_videos;
create policy "Creators can edit own BEGAVO videos" on public.begavo_videos for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and rights_confirmed = true);
drop policy if exists "Creators can delete own BEGAVO videos" on public.begavo_videos;
create policy "Creators can delete own BEGAVO videos" on public.begavo_videos for delete to authenticated using (user_id = (select auth.uid()));

create table if not exists public.begavo_video_likes (
  video_id uuid not null references public.begavo_videos(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (video_id, user_id)
);
alter table public.begavo_video_likes enable row level security;
revoke all on public.begavo_video_likes from anon, authenticated;
grant select (video_id) on public.begavo_video_likes to anon;
grant select (video_id,user_id) on public.begavo_video_likes to authenticated;
grant insert (video_id,user_id) on public.begavo_video_likes to authenticated;
grant delete on public.begavo_video_likes to authenticated;
drop policy if exists "Public can count BEGAVO video likes" on public.begavo_video_likes;
create policy "Public can count BEGAVO video likes" on public.begavo_video_likes for select to anon, authenticated using (true);
drop policy if exists "Users like videos as themselves" on public.begavo_video_likes;
create policy "Users like videos as themselves" on public.begavo_video_likes for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "Users remove own video likes" on public.begavo_video_likes;
create policy "Users remove own video likes" on public.begavo_video_likes for delete to authenticated using (user_id = (select auth.uid()));

create table if not exists public.begavo_video_comments (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.begavo_videos(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists begavo_video_comments_video_idx on public.begavo_video_comments(video_id, created_at desc);
alter table public.begavo_video_comments enable row level security;
revoke all on public.begavo_video_comments from anon, authenticated;
grant select (id,video_id,body,created_at) on public.begavo_video_comments to anon, authenticated;
grant insert (video_id,user_id,body) on public.begavo_video_comments to authenticated;
grant delete on public.begavo_video_comments to authenticated;
drop policy if exists "Public can read BEGAVO video comments" on public.begavo_video_comments;
create policy "Public can read BEGAVO video comments" on public.begavo_video_comments for select to anon, authenticated using (true);
drop policy if exists "Users comment as themselves" on public.begavo_video_comments;
create policy "Users comment as themselves" on public.begavo_video_comments for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "Users delete own video comments" on public.begavo_video_comments;
create policy "Users delete own video comments" on public.begavo_video_comments for delete to authenticated using (user_id = (select auth.uid()));

create table if not exists public.begavo_video_reports (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.begavo_videos(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (char_length(reason) between 3 and 300),
  created_at timestamptz not null default now(),
  unique (video_id, reporter_id)
);
alter table public.begavo_video_reports enable row level security;
grant insert, select on public.begavo_video_reports to authenticated;
drop policy if exists "Users report videos" on public.begavo_video_reports;
create policy "Users report videos" on public.begavo_video_reports for insert to authenticated with check (reporter_id = (select auth.uid()));
drop policy if exists "Users read own video reports" on public.begavo_video_reports;
create policy "Users read own video reports" on public.begavo_video_reports for select to authenticated using (reporter_id = (select auth.uid()));
drop policy if exists "BEGAVO admins manage video reports" on public.begavo_video_reports;
create policy "BEGAVO admins manage video reports" on public.begavo_video_reports for all to authenticated using (is_begavo_admin()) with check (is_begavo_admin());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('begavo-videos', 'begavo-videos', true, 20971520, array['video/mp4','video/webm'])
on conflict (id) do update set public = true, file_size_limit = 20971520, allowed_mime_types = array['video/mp4','video/webm'];
drop policy if exists "Public can view BEGAVO videos" on storage.objects;
create policy "Public can view BEGAVO videos" on storage.objects for select to anon, authenticated using (bucket_id = 'begavo-videos');
drop policy if exists "Creators upload own BEGAVO videos" on storage.objects;
create policy "Creators upload own BEGAVO videos" on storage.objects for insert to authenticated with check (bucket_id = 'begavo-videos' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Creators update own BEGAVO videos" on storage.objects;
create policy "Creators update own BEGAVO videos" on storage.objects for update to authenticated using (bucket_id = 'begavo-videos' and (storage.foldername(name))[1] = (select auth.uid())::text) with check (bucket_id = 'begavo-videos' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "Creators delete own BEGAVO videos" on storage.objects;
create policy "Creators delete own BEGAVO videos" on storage.objects for delete to authenticated using (bucket_id = 'begavo-videos' and (storage.foldername(name))[1] = (select auth.uid())::text);
