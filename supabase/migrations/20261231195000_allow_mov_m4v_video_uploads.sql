-- Keep the BEGAVO Video upload bucket aligned with the formats accepted by the uploader.
-- MOV (iPhone/QuickTime) and M4V are already accepted by site/begavo-video.js.
update storage.buckets
set allowed_mime_types = array[
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-m4v'
]
where id = 'begavo-videos';
