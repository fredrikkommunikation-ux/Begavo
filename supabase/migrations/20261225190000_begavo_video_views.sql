-- BEGAVO Video: privacy-light view counting, one unique browser token per video.
alter table public.begavo_videos
  add column if not exists view_count bigint not null default 0
  check (view_count >= 0);

grant select (view_count) on public.begavo_videos to anon, authenticated;

create table if not exists public.begavo_video_views (
  video_id uuid not null references public.begavo_videos(id) on delete cascade,
  viewer_key uuid not null,
  created_at timestamptz not null default now(),
  primary key (video_id, viewer_key)
);

alter table public.begavo_video_views enable row level security;
revoke all on public.begavo_video_views from anon, authenticated;
grant insert (video_id, viewer_key) on public.begavo_video_views to anon, authenticated;

drop policy if exists "Visitors count published BEGAVO video views" on public.begavo_video_views;
create policy "Visitors count published BEGAVO video views"
on public.begavo_video_views
for insert
to anon, authenticated
with check (
  exists (
    select 1
    from public.begavo_videos v
    where v.id = video_id and v.published = true
  )
);

create or replace function public.bump_begavo_video_view_count()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.begavo_videos
  set view_count = view_count + 1
  where id = new.video_id and published = true;
  return new;
end;
$$;

revoke all on function public.bump_begavo_video_view_count() from public, anon, authenticated;
drop trigger if exists begavo_video_view_count_after_insert on public.begavo_video_views;
create trigger begavo_video_view_count_after_insert
after insert on public.begavo_video_views
for each row execute function public.bump_begavo_video_view_count();
