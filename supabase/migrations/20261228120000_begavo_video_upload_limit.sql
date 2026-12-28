-- BEGAVO VIDEO: allow larger individual clips while staying within the
-- existing Supabase storage plan's project quota. This does not increase
-- total account storage or create any paid service.
update storage.buckets
set file_size_limit = 52428800,
    allowed_mime_types = array['video/mp4','video/webm']
where id = 'begavo-videos';
