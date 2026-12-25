-- BEGAVO public listing API v2.
-- Keyset pagination, server-side filters, permission-aware partner listings.
-- Never use OFFSET for deep pages; pass the returned next_cursor values.

create or replace function public.begavo_public_ads_page_v2(
  p_country text default 'ALL',
  p_category text default null,
  p_search text default null,
  p_min_price numeric default null,
  p_max_price numeric default null,
  p_place text default null,
  p_county text default null,
  p_company text default null,
  p_spec_filters jsonb default '{}'::jsonb,
  p_after_created_at timestamptz default null,
  p_after_id uuid default null,
  p_after_is_external boolean default null,
  p_limit integer default 24
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $function$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 24), 60));
  v_search text := left(trim(coalesce(p_search, '')), 100);
  v_place text := left(trim(coalesce(p_place, '')), 100);
  v_county text := left(trim(coalesce(p_county, '')), 100);
  v_company text := left(trim(coalesce(p_company, '')), 160);
  v_specs jsonb := case when jsonb_typeof(p_spec_filters) = 'object' then p_spec_filters else '{}'::jsonb end;
  v_result jsonb;
begin
  with combined as (
    select
      coalesce(a.created_at, a.skapad) as sort_created_at,
      a.id as sort_id,
      false as is_external,
      to_jsonb(a) || jsonb_build_object(
        'is_external', false,
        'created_at', coalesce(a.created_at, a.skapad)
      ) as payload,
      coalesce(a.rubrik,'') || ' ' || coalesce(a.beskrivning,'') || ' ' ||
      coalesce(a.kategori,'') || ' ' || coalesce(a.fordonstyp,'') || ' ' ||
      coalesce(a.ort,'') || ' ' || coalesce(a.plats,'') || ' ' ||
      coalesce(a.lan,'') || ' ' || coalesce(a.company_name,'') || ' ' ||
      coalesce(a.specifikationer::text,'') as search_blob,
      coalesce(a.country_code,'SE') as country_code,
      coalesce(a.kategori,a.fordonstyp) as category_value,
      coalesce(a.ort,a.plats,'') as place_value,
      coalesce(a.lan,'') as county_value,
      coalesce(a.company_name,'') as company_value,
      a.specifikationer as specs_value,
      a.pris as price_value
    from public.annonser a
    where a.status in ('aktiv','godkand','published','active','approved')

    union all

    select
      coalesce(e.starts_at, e.created_at) as sort_created_at,
      e.id as sort_id,
      true as is_external,
      jsonb_build_object(
        'id', 'external:' || e.id::text,
        'is_external', true,
        'source_key', e.source_key,
        'source_name', e.source_name,
        'source_url', e.source_url,
        'company_name', e.company_name,
        'title', e.title,
        'rubrik', e.title,
        'description', e.description,
        'beskrivning', e.description,
        'price', e.price,
        'pris', e.price,
        'currency', e.currency,
        'category', e.category,
        'kategori', e.category,
        'location', e.location,
        'ort', e.location,
        'country_code', e.country_code,
        'image_url', e.image_url,
        'bild_url', e.image_url,
        'bilder', case when e.image_url is null then '[]'::jsonb else jsonb_build_array(e.image_url) end,
        'created_at', coalesce(e.starts_at, e.created_at),
        'starts_at', e.starts_at,
        'expires_at', e.expires_at
      ) as payload,
      coalesce(e.title,'') || ' ' || coalesce(e.description,'') || ' ' ||
      coalesce(e.category,'') || ' ' || coalesce(e.location,'') || ' ' ||
      coalesce(e.company_name,'') || ' ' || coalesce(e.source_name,'') as search_blob,
      coalesce(e.country_code,'SE') as country_code,
      e.category as category_value,
      coalesce(e.location,'') as place_value,
      ''::text as county_value,
      coalesce(e.company_name,e.source_name,'') as company_value,
      '{}'::jsonb as specs_value,
      e.price as price_value
    from public.begavo_external_ads e
    where e.status = 'approved'
      and e.permission_confirmed = true
      and (e.expires_at is null or e.expires_at > now())
      and (e.starts_at is null or e.starts_at <= now())
  ),
  filtered as (
    select c.*
    from combined c
    where (coalesce(upper(p_country),'ALL') = 'ALL' or upper(c.country_code) = upper(p_country))
      and (nullif(trim(coalesce(p_category,'')),'') is null
           or lower(c.category_value) = lower(p_category)
           or (lower(p_category) = 'elsparkcykel' and lower(c.category_value) in ('elsparkcyklar','elscooter','elscootrar')))
      and (p_min_price is null or c.price_value >= p_min_price)
      and (p_max_price is null or c.price_value <= p_max_price)
      and (v_place = '' or position(lower(v_place) in lower(c.place_value)) > 0)
      and (v_county = '' or lower(c.county_value) = lower(v_county))
      and (v_company = '' or (c.is_external and lower(c.company_value) = lower(v_company)))
      and (
        v_search = '' or not exists (
          select 1
          from unnest(regexp_split_to_array(lower(v_search), '[[:space:]]+')) as terms(term)
          where term <> '' and position(term in lower(c.search_blob)) = 0
        )
      )
      and not exists (
        select 1
        from jsonb_each(v_specs) as f(key, value)
        where case
          when right(f.key, 5) = '__min' then
            coalesce(c.specs_value ->> left(f.key, length(f.key)-5), '') ~ '^-?[0-9]+([.][0-9]+)?$'
            and (c.specs_value ->> left(f.key, length(f.key)-5))::numeric >= (f.value #>> '{}')::numeric
          when right(f.key, 5) = '__max' then
            coalesce(c.specs_value ->> left(f.key, length(f.key)-5), '') ~ '^-?[0-9]+([.][0-9]+)?$'
            and (c.specs_value ->> left(f.key, length(f.key)-5))::numeric <= (f.value #>> '{}')::numeric
          else lower(coalesce(c.specs_value ->> f.key, '')) = lower(f.value #>> '{}')
        end is not true
      )
      and (
        p_after_created_at is null or p_after_id is null or p_after_is_external is null
        or (c.sort_created_at, c.sort_id, c.is_external) <
           (p_after_created_at, p_after_id, p_after_is_external)
      )
  ),
  page as (
    select * from filtered
    order by sort_created_at desc nulls last, sort_id desc, is_external desc
    limit v_limit + 1
  ),
  numbered as (
    select *, row_number() over (order by sort_created_at desc nulls last, sort_id desc, is_external desc) as rn
    from page
  ),
  visible as (select * from numbered where rn <= v_limit),
  last_row as (
    select sort_created_at, sort_id, is_external from visible order by rn desc limit 1
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(payload order by rn) from visible), '[]'::jsonb),
    'has_more', (select count(*) > v_limit from page),
    'next_cursor', case when (select count(*) > v_limit from page)
      then (select jsonb_build_object('created_at', sort_created_at, 'id', sort_id, 'is_external', is_external) from last_row)
      else null end
  ) into v_result;

  return v_result;
end;
$function$;

revoke all on function public.begavo_public_ads_page_v2(text,text,text,numeric,numeric,text,text,text,jsonb,timestamptz,uuid,boolean,integer) from public;
grant execute on function public.begavo_public_ads_page_v2(text,text,text,numeric,numeric,text,text,text,jsonb,timestamptz,uuid,boolean,integer) to anon, authenticated;
