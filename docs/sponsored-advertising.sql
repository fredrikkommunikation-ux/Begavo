-- Additive, isolated sponsored advertising schema. Existing advertisements are untouched.
create schema if not exists begavo_sponsor_private;
revoke all on schema begavo_sponsor_private from public, anon, authenticated;
grant usage on schema begavo_sponsor_private to anon, authenticated;

-- Pin notification recipient to the existing sole admin account without publishing its address.
create table begavo_sponsor_private.settings (singleton boolean primary key check(singleton), owner_id uuid not null);
revoke all on begavo_sponsor_private.settings from public,anon,authenticated;
insert into begavo_sponsor_private.settings(singleton,owner_id)
select true,id from auth.users where raw_app_meta_data->>'role'='admin';
do $check_owner$ begin if not exists(select 1 from begavo_sponsor_private.settings) then raise exception 'Missing BEGAVO owner'; end if; end $check_owner$;

create table public.begavo_sponsor_applications (
 id uuid primary key default gen_random_uuid(),
 company text not null check (char_length(company) between 2 and 160),
 contact_name text not null check (char_length(contact_name) between 2 and 120),
 email text not null check (char_length(email) between 5 and 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
 website text check (website is null or (char_length(website)<=1000 and website ~ '^https://[^[:space:]]+$')),
 kind text not null check (kind in ('partner','advertising','sponsoring','international')),
 budget text check (char_length(budget)<=120),
 message text not null check (char_length(message) between 3 and 2000),
 state text not null default 'new' check (state in ('new','reviewing','free_approved','paid_offer','declined')),
 offer_sek numeric(12,2) check (offer_sek is null or offer_sek>0),
 read_at timestamptz,
 created_at timestamptz not null default now(),
 email_request_id bigint,
 email_error boolean not null default false
);
create index sponsor_app_created_idx on public.begavo_sponsor_applications(created_at desc);
create index sponsor_app_email_created_idx on public.begavo_sponsor_applications(email,created_at desc);
create index sponsor_app_unread_idx on public.begavo_sponsor_applications(created_at) where read_at is null;
alter table public.begavo_sponsor_applications enable row level security;
revoke all on public.begavo_sponsor_applications from public, anon, authenticated;
grant select on public.begavo_sponsor_applications to authenticated;
grant update(state,offer_sek,read_at) on public.begavo_sponsor_applications to authenticated;
create policy sponsor_application_owner_read on public.begavo_sponsor_applications for select to authenticated using ((select public.begavo_is_admin()));
create policy sponsor_application_owner_update on public.begavo_sponsor_applications for update to authenticated using ((select public.begavo_is_admin())) with check ((select public.begavo_is_admin()));

create table public.begavo_sponsor_campaigns (
 id uuid primary key default gen_random_uuid(),
 application_id uuid references public.begavo_sponsor_applications(id) on delete set null,
 advertiser text not null check (char_length(advertiser) between 2 and 160),
 title text not null check (char_length(title) between 2 and 160),
 description text not null default '' check (char_length(description)<=500),
 link_url text not null check (char_length(link_url)<=1000 and link_url ~ '^https://[^[:space:]]+$'),
 image_path text not null check (image_path ~ '^[0-9a-f-]{36}\.jpg$'),
 pricing text not null check (pricing in ('free','paid')),
 price_sek numeric(12,2) not null default 0,
 payment_status text not null check (payment_status in ('not_required','awaiting','confirmed')),
 state text not null default 'draft' check (state in ('draft','active','paused')),
 starts_at timestamptz not null,
 ends_at timestamptz not null,
 created_at timestamptz not null default now(),
 check (ends_at>starts_at),
 check ((pricing='free' and price_sek=0 and payment_status='not_required') or (pricing='paid' and price_sek>0 and payment_status in ('awaiting','confirmed'))),
 check (state<>'active' or pricing='free' or payment_status='confirmed')
);
create index sponsor_campaign_active_idx on public.begavo_sponsor_campaigns(starts_at,ends_at) where state='active';
create index sponsor_campaign_application_idx on public.begavo_sponsor_campaigns(application_id);
alter table public.begavo_sponsor_campaigns enable row level security;
revoke all on public.begavo_sponsor_campaigns from public, anon, authenticated;
grant select,insert,update,delete on public.begavo_sponsor_campaigns to authenticated;
create policy sponsor_campaign_owner on public.begavo_sponsor_campaigns for all to authenticated using ((select public.begavo_is_admin())) with check ((select public.begavo_is_admin()));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('begavo-sponsor-images','begavo-sponsor-images',true,3145728,array['image/jpeg']);
-- Existing broad storage policies are permissive; constrain ONLY the new bucket.
create policy sponsor_image_restrict_owner on storage.objects as restrictive for all to authenticated
using (bucket_id <> 'begavo-sponsor-images' or (select public.begavo_is_admin()))
with check (bucket_id <> 'begavo-sponsor-images' or (select public.begavo_is_admin()));
create policy sponsor_image_anon_restriction on storage.objects as restrictive for all to anon using (bucket_id <> 'begavo-sponsor-images') with check (bucket_id <> 'begavo-sponsor-images');
create policy sponsor_image_owner_insert on storage.objects for insert to authenticated with check (bucket_id='begavo-sponsor-images' and (select public.begavo_is_admin()));
create policy sponsor_image_owner_select on storage.objects for select to authenticated using (bucket_id='begavo-sponsor-images' and (select public.begavo_is_admin()));
create policy sponsor_image_owner_delete on storage.objects for delete to authenticated using (bucket_id='begavo-sponsor-images' and (select public.begavo_is_admin()));

-- Only the public creative fields are returned. Financial and contact information is never exposed.
create function begavo_sponsor_private.active_campaigns()
returns table(id uuid,advertiser text,title text,description text,link_url text,image_path text,ends_at timestamptz)
language sql stable security definer set search_path='' as $$
 select c.id,c.advertiser,c.title,c.description,c.link_url,c.image_path,c.ends_at
 from public.begavo_sponsor_campaigns c
 where c.state='active' and c.starts_at<=now() and c.ends_at>now() and (c.pricing='free' or c.payment_status='confirmed')
 order by c.created_at desc,c.id limit 100;
$$;
revoke all on function begavo_sponsor_private.active_campaigns() from public,anon,authenticated;
grant execute on function begavo_sponsor_private.active_campaigns() to anon,authenticated;
create function public.begavo_sponsor_active()
returns table(id uuid,advertiser text,title text,description text,link_url text,image_path text,ends_at timestamptz)
language sql stable security invoker set search_path='' as $$ select * from begavo_sponsor_private.active_campaigns(); $$;
revoke all on function public.begavo_sponsor_active() from public,anon,authenticated;
grant execute on function public.begavo_sponsor_active() to anon,authenticated;

-- Public submissions have deliberately narrow privileges and bounded creation volume.
-- Serialize the short rate-limit check to prevent parallel requests from bypassing it.
create function begavo_sponsor_private.submit_application(p_company text,p_contact text,p_email text,p_website text,p_kind text,p_budget text,p_message text,p_trap text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_key text; v_req bigint; v_email text; v_text text; v_recipient text;
begin
 if coalesce(p_trap,'')<>'' then raise exception 'Kontrollera formuläret.'; end if;
 if not coalesce(char_length(trim(p_company)) between 2 and 160 and char_length(trim(p_contact)) between 2 and 120 and char_length(trim(p_email)) between 5 and 254 and trim(p_email) ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' and p_kind in ('partner','advertising','sponsoring','international') and char_length(trim(p_message)) between 3 and 2000 and char_length(coalesce(p_budget,''))<=120 and char_length(coalesce(p_website,''))<=1000 and (coalesce(p_website,'')='' or p_website ~ '^https://[^[:space:]]+$'),false) then raise exception 'Kontrollera uppgifterna.'; end if;
 v_email:=lower(trim(p_email));
 perform pg_catalog.pg_advisory_xact_lock(716279154);
 if (select count(*) from public.begavo_sponsor_applications where created_at>now()-interval '1 day')>=25 or
    (select count(*) from public.begavo_sponsor_applications where email=v_email and created_at>now()-interval '1 day')>=3
 then raise exception 'För många ansökningar just nu. Försök igen senare.'; end if;
 insert into public.begavo_sponsor_applications(company,contact_name,email,website,kind,budget,message)
 values(trim(p_company),trim(p_contact),v_email,nullif(trim(p_website),''),p_kind,nullif(trim(p_budget),''),trim(p_message)) returning id into v_id;
 -- Use the same configured mail provider and owner mailbox as existing BEGAVO notifications.
 begin
   select decrypted_secret into v_key from vault.decrypted_secrets where name='RESEND_API_KEY' limit 1;
   select u.email into v_recipient from auth.users u where u.raw_app_meta_data->>'role'='admin' and u.id=(select owner_id from begavo_sponsor_private.settings where singleton) limit 1;
   if nullif(v_key,'') is null or v_recipient is null then
     update public.begavo_sponsor_applications set email_error=true where id=v_id;
   else
     -- Do not include private contact details or arbitrary applicant text in email; open the authenticated admin page instead.
     v_text:='En ny ansökan om partnerskap eller annonsering har kommit in. Företag: '||trim(p_company)||'. Logga in på https://begavo.se/ och öppna Reklam & sponsring. Ansökan: '||v_id::text;
     select net.http_post(url:='https://api.resend.com/emails',
         headers:=jsonb_build_object('Authorization','Bearer '||v_key,'Content-Type','application/json','Idempotency-Key','sponsor-application/'||v_id::text),
         body:=jsonb_build_object('from','BEGAVO <onboarding@resend.dev>','to',jsonb_build_array(v_recipient),'subject','BEGAVO – ny partneransökan','text',v_text),
         timeout_milliseconds:=10000) into v_req;
     update public.begavo_sponsor_applications set email_request_id=v_req where id=v_id;
   end if;
 exception when others then
   update public.begavo_sponsor_applications set email_error=true where id=v_id;
 end;
 return v_id;
end;
$$;
revoke all on function begavo_sponsor_private.submit_application(text,text,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function begavo_sponsor_private.submit_application(text,text,text,text,text,text,text,text) to anon,authenticated;
create function public.begavo_sponsor_apply(p_company text,p_contact text,p_email text,p_website text,p_kind text,p_budget text,p_message text,p_trap text)
returns uuid language sql security invoker set search_path='' as $$
 select begavo_sponsor_private.submit_application(p_company,p_contact,p_email,p_website,p_kind,p_budget,p_message,p_trap);
$$;
revoke all on function public.begavo_sponsor_apply(text,text,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.begavo_sponsor_apply(text,text,text,text,text,text,text,text) to anon,authenticated;

-- Approximate daily deduplicated impressions/clicks. No personal details or IP addresses are stored.
create table public.begavo_sponsor_events (
 campaign_id uuid not null references public.begavo_sponsor_campaigns(id) on delete cascade,
 event text not null check(event in ('impression','click')),
 day date not null default current_date,
 browser_id uuid not null,
 primary key(campaign_id,event,day,browser_id)
);
alter table public.begavo_sponsor_events enable row level security;
revoke all on public.begavo_sponsor_events from public,anon,authenticated;
grant select on public.begavo_sponsor_events to authenticated;
create policy sponsor_event_owner_read on public.begavo_sponsor_events for select to authenticated using ((select public.begavo_is_admin()));
create function begavo_sponsor_private.record_event(p_campaign uuid,p_event text,p_browser uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if p_event is null or p_event not in ('impression','click') or p_browser is null then return; end if;
 if not exists(select 1 from public.begavo_sponsor_campaigns c where c.id=p_campaign and c.state='active' and c.starts_at<=now() and c.ends_at>now() and (c.pricing='free' or c.payment_status='confirmed')) then return; end if;
 insert into public.begavo_sponsor_events(campaign_id,event,day,browser_id) values(p_campaign,p_event,current_date,p_browser) on conflict do nothing;
end; $$;
revoke all on function begavo_sponsor_private.record_event(uuid,text,uuid) from public,anon,authenticated;
grant execute on function begavo_sponsor_private.record_event(uuid,text,uuid) to anon,authenticated;
create function public.begavo_sponsor_event(p_campaign uuid,p_event text,p_browser uuid)
returns void language sql security invoker set search_path='' as $$select begavo_sponsor_private.record_event(p_campaign,p_event,p_browser);$$;
revoke all on function public.begavo_sponsor_event(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.begavo_sponsor_event(uuid,text,uuid) to anon,authenticated;
create function public.begavo_sponsor_stats()
returns table(campaign_id uuid,impressions bigint,clicks bigint) language sql stable security invoker set search_path='' as $$
 select e.campaign_id,count(*) filter(where e.event='impression'),count(*) filter(where e.event='click') from public.begavo_sponsor_events e where (select public.begavo_is_admin()) group by e.campaign_id;
$$;
revoke all on function public.begavo_sponsor_stats() from public,anon,authenticated;
grant execute on function public.begavo_sponsor_stats() to authenticated;
