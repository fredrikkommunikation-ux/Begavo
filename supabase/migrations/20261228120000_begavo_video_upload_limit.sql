-- BEGAVO VIDEO: allow larger individual clips while staying within the
-- existing Supabase storage plan's project quota. This does not increase
-- total account storage or create any paid service.
update storage.buckets
set file_size_limit = 52428800,
    allowed_mime_types = array['video/mp4','video/webm']
where id = 'begavo-videos';

-- The public feed filters on published, so the column must be selectable too.
grant select (id,title,caption,video_path,duration_seconds,soundtrack_preset,created_at,published)
on public.begavo_videos to anon, authenticated;
