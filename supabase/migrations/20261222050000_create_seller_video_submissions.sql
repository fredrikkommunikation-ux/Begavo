-- BEGAVO: seller-uploaded listing videos and standalone promotional videos.
-- Videos remain private/pending until an administrator approves them.
create table if not exists public.seller_video_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  video_kind text not null check (video_kind in ('listing_video', 'promo_video')),
  listing_id uuid null references public.annonser(id) on delete cascade,
  storage_path text not null unique,
  original_filename text not null,
  content_type text not null check (content_type in ('video/mp4', 'video/webm', 'video/quicktime')),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 52428800),
  duration_seconds integer null check (duration_seconds is null or duration_seconds between 1 and 120),
  title text null check (title is null or char_length(title) <= 120),
  description text null check (description is null or char_length(description) <= 2000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  moderation_reason text null check (moderation_reason is null or char_length(moderation_reason) <= 1000),
  moderated_by uuid null references auth.users(id) on delete set null,
  moderated_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint seller_video_kind_listing_link check (
    (video_kind = 'listing_video' and listing_id is not null) or
    (video_kind = 'promo_video' and listing_id is null)
  )
);
create index if not exists seller_video_submissions_owner_created_idx on public.seller_video_submissions (user_id, created_at desc);
create index if not exists seller_video_submissions_review_queue_idx on public.seller_video_submissions (status, created_at asc);
create index if not exists seller_video_submissions_listing_idx on public.seller_video_submissions (listing_id) where listing_id is not null;
alter table public.seller_video_submissions enable row level security;
drop policy if exists "Seller videos visible to owner and admins" on public.seller_video_submissions;
create policy "Seller videos visible to owner and admins" on public.seller_video_submissions for select to authenticated using ((select auth.uid()) = user_id or (select public.begavo_is_admin()));
drop policy if exists "Approved seller videos are public" on public.seller_video_submissions;
create policy "Approved seller videos are public" on public.seller_video_submissions for select to anon, authenticated using (status = 'approved');
drop policy if exists "Sellers can submit pending videos" on public.seller_video_submissions;
create policy "Sellers can submit pending videos" on public.seller_video_submissions for insert to authenticated with check ((select auth.uid()) = user_id and status = 'pending');
drop policy if exists "Sellers can edit their pending videos" on public.seller_video_submissions;
create policy "Sellers can edit their pending videos" on public.seller_video_submissions for update to authenticated using ((select auth.uid()) = user_id and status = 'pending') with check ((select auth.uid()) = user_id and status = 'pending');
drop policy if exists "Admins can moderate seller videos" on public.seller_video_submissions;
create policy "Admins can moderate seller videos" on public.seller_video_submissions for update to authenticated using ((select public.begavo_is_admin())) with check ((select public.begavo_is_admin()));
drop policy if exists "Sellers can delete their pending videos" on public.seller_video_submissions;
create policy "Sellers can delete their pending videos" on public.seller_video_submissions for delete to authenticated using ((select auth.uid()) = user_id and status = 'pending');
grant select, insert, update, delete on public.seller_video_submissions to authenticated;
grant select on public.seller_video_submissions to anon;
