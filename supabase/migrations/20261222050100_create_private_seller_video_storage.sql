-- Private storage for seller videos. Files are never served from a public bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'begavo-videos',
  'begavo-videos',
  false,
  52428800,
  array['video/mp4', 'video/webm', 'video/quicktime']::text[]
)
on conflict (id) do update
set public = false,
    file_size_limit = 52428800,
    allowed_mime_types = excluded.allowed_mime_types;

create unique index if not exists seller_video_one_per_listing_idx
  on public.seller_video_submissions (listing_id)
  where video_kind = 'listing_video';

-- Owners and the BEGAVO owner-admin can read private/pending files.
-- Anonymous visitors can read only files whose moderation row is approved.
drop policy if exists "BEGAVO video owner admin or approved read" on storage.objects;
create policy "BEGAVO video owner admin or approved read"
on storage.objects
for select
to anon, authenticated
using (
  bucket_id = 'begavo-videos'
  and (
    (select auth.uid())::text = (storage.foldername(name))[1]
    or (select public.begavo_is_admin())
    or exists (
      select 1
      from public.seller_video_submissions s
      where s.storage_path = objects.name
        and s.status = 'approved'
    )
  )
);

-- Uploads must be placed under the authenticated user's own UUID folder.
drop policy if exists "BEGAVO sellers upload own videos" on storage.objects;
create policy "BEGAVO sellers upload own videos"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'begavo-videos'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

-- A seller may remove only their own video while it is still pending.
-- Admins can remove any video as part of moderation.
drop policy if exists "BEGAVO owner admin delete video" on storage.objects;
create policy "BEGAVO owner admin delete video"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'begavo-videos'
  and (
    (select public.begavo_is_admin())
    or (
      (storage.foldername(name))[1] = (select auth.uid())::text
      and exists (
        select 1
        from public.seller_video_submissions s
        where s.storage_path = objects.name
          and s.user_id = (select auth.uid())
          and s.status = 'pending'
      )
    )
  )
);
