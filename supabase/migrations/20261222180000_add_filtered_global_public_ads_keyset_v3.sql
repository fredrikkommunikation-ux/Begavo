CREATE OR REPLACE FUNCTION public.begavo_public_ads_page_v3(p_country text DEFAULT 'ALL'::text, p_category text DEFAULT NULL::text, p_search text DEFAULT NULL::text, p_min_price numeric DEFAULT NULL::numeric, p_max_price numeric DEFAULT NULL::numeric, p_place text DEFAULT NULL::text, p_county text DEFAULT NULL::text, p_company text DEFAULT NULL::text, p_spec_filters jsonb DEFAULT '{}'::jsonb, p_include_external boolean DEFAULT true, p_sort text DEFAULT 'newest'::text, p_favorites_only boolean DEFAULT false, p_favorite_ids text[] DEFAULT NULL::text[], p_after_created_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_after_id uuid DEFAULT NULL::uuid, p_after_is_external boolean DEFAULT NULL::boolean, p_after_price numeric DEFAULT NULL::numeric, p_after_price_is_null boolean DEFAULT NULL::boolean, p_limit integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 20), 40));
  v_search text := left(trim(coalesce(p_search, '')), 100);
  v_place text := left(trim(coalesce(p_place, '')), 100);
  v_county text := left(trim(coalesce(p_county, '')), 100);
  v_company text := left(trim(coalesce(p_company, '')), 160);
  v_sort text := case when p_sort in ('oldest','priceAsc','priceDesc') then p_sort else 'newest' end;
  v_specs jsonb := case when jsonb_typeof(p_spec_filters) = 'object' then p_spec_filters else '{}'::jsonb end;
  v_favorites text[] := coalesce(p_favorite_ids, array[]::text[]);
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
      case lower(trim(coalesce(a.kategori,a.fordonstyp,'')))
        when 'bil' then 'bil' when 'bilar' then 'bil'
        when 'moped' then 'moped' when 'mopeder' then 'moped'
        when 'elsparkcykel' then 'elsparkcykel' when 'elsparkcyklar' then 'elsparkcykel'
        when 'elscooter' then 'elsparkcykel' when 'elscootrar' then 'elsparkcykel'
        when 'a-traktor' then 'a-traktor' when 'a-traktorer' then 'a-traktor'
        when 'husbil' then 'husbil' when 'husbilar' then 'husbil'
        when 'husvagn' then 'husvagn' when 'husvagnar' then 'husvagn'
        when 'båt' then 'båt' when 'båtar' then 'båt'
        when 'helikopter' then 'helikopter' when 'helikoptrar' then 'helikopter'
        when 'kläder' then 'kläder & skor' when 'kläder & skor' then 'kläder & skor'
        when 'hem' then 'hem & inredning' when 'hem & inredning' then 'hem & inredning'
        when 'fritid' then 'fritid & sport' when 'fritid & sport' then 'fritid & sport'
        when 'barn' then 'barn & familj' when 'barn & familj' then 'barn & familj'
        else lower(trim(coalesce(a.kategori,a.fordonstyp,'')))
      end as category_value,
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
        'expires_at', e.expires_at,
        'source_metadata', e.source_metadata
      ) as payload,
      coalesce(e.title,'') || ' ' || coalesce(e.description,'') || ' ' ||
      coalesce(e.category,'') || ' ' || coalesce(e.location,'') || ' ' ||
      coalesce(e.company_name,'') || ' ' || coalesce(e.source_name,'') as search_blob,
      coalesce(e.country_code,'SE') as country_code,
      case lower(trim(coalesce(e.category,'')))
        when 'bil' then 'bil' when 'bilar' then 'bil'
        when 'moped' then 'moped' when 'mopeder' then 'moped'
        when 'elsparkcykel' then 'elsparkcykel' when 'elsparkcyklar' then 'elsparkcykel'
        when 'elscooter' then 'elsparkcykel' when 'elscootrar' then 'elsparkcykel'
        when 'a-traktor' then 'a-traktor' when 'a-traktorer' then 'a-traktor'
        when 'husbil' then 'husbil' when 'husbilar' then 'husbil'
        when 'husvagn' then 'husvagn' when 'husvagnar' then 'husvagn'
        when 'båt' then 'båt' when 'båtar' then 'båt'
        when 'helikopter' then 'helikopter' when 'helikoptrar' then 'helikopter'
        when 'kläder' then 'kläder & skor' when 'kläder & skor' then 'kläder & skor'
        when 'hem' then 'hem & inredning' when 'hem & inredning' then 'hem & inredning'
        when 'fritid' then 'fritid & sport' when 'fritid & sport' then 'fritid & sport'
        when 'barn' then 'barn & familj' when 'barn & familj' then 'barn & familj'
        else lower(trim(coalesce(e.category,'')))
      end as category_value,
      coalesce(e.location,'') as place_value,
      ''::text as county_value,
      coalesce(e.company_name,e.source_name,'') as company_value,
      '{}'::jsonb as specs_value,
      e.price as price_value
    from public.begavo_external_ads e
    where p_include_external
      and e.status = 'approved'
      and e.permission_confirmed = true
      and (e.expires_at is null or e.expires_at > now())
      and (e.starts_at is null or e.starts_at <= now())
  ),
  filtered as (
    select c.*
    from combined c
    where (coalesce(upper(p_country),'ALL') = 'ALL' or upper(c.country_code) = upper(p_country))
      and (
        nullif(trim(coalesce(p_category,'')),'') is null
        or c.category_value = case lower(trim(p_category))
          when 'bil' then 'bil' when 'bilar' then 'bil'
          when 'moped' then 'moped' when 'mopeder' then 'moped'
          when 'elsparkcykel' then 'elsparkcykel' when 'elsparkcyklar' then 'elsparkcykel'
          when 'a-traktor' then 'a-traktor' when 'a-traktorer' then 'a-traktor'
          when 'husbil' then 'husbil' when 'husbilar' then 'husbil'
          when 'husvagn' then 'husvagn' when 'husvagnar' then 'husvagn'
          when 'båt' then 'båt' when 'båtar' then 'båt'
          when 'helikopter' then 'helikopter' when 'helikoptrar' then 'helikopter'
          when 'kläder' then 'kläder & skor' when 'hem' then 'hem & inredning'
          when 'fritid' then 'fritid & sport' when 'barn' then 'barn & familj'
          else lower(trim(p_category))
        end
      )
      and (p_min_price is null or c.price_value >= p_min_price)
      and (p_max_price is null or c.price_value <= p_max_price)
      and (v_place = '' or position(lower(v_place) in lower(c.place_value)) > 0)
      and (v_county = '' or lower(c.county_value) = lower(v_county))
      and (not c.is_external or v_company = '' or lower(c.company_value) = lower(v_company))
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
            case
              when (f.value #>> '{}') ~ '^-?[0-9]+([.][0-9]+)?$'
               and coalesce(c.specs_value ->> left(f.key, length(f.key)-5), '') ~ '^-?[0-9]+([.][0-9]+)?$'
              then (c.specs_value ->> left(f.key, length(f.key)-5))::numeric >= (f.value #>> '{}')::numeric
              else false
            end
          when right(f.key, 5) = '__max' then
            case
              when (f.value #>> '{}') ~ '^-?[0-9]+([.][0-9]+)?$'
               and coalesce(c.specs_value ->> left(f.key, length(f.key)-5), '') ~ '^-?[0-9]+([.][0-9]+)?$'
              then (c.specs_value ->> left(f.key, length(f.key)-5))::numeric <= (f.value #>> '{}')::numeric
              else false
            end
          else position(lower(f.value #>> '{}') in lower(coalesce(c.specs_value ->> f.key, ''))) > 0
        end is not true
      )
      and (
        not p_favorites_only
        or (case when c.is_external then 'external:' || c.sort_id::text else c.sort_id::text end) = any(v_favorites)
      )
      and (
        p_after_created_at is null or p_after_id is null or p_after_is_external is null
        or (
          v_sort = 'newest' and
          (c.sort_created_at, c.sort_id, c.is_external) < (p_after_created_at, p_after_id, p_after_is_external)
        )
        or (
          v_sort = 'oldest' and
          (c.sort_created_at > p_after_created_at
           or (c.sort_created_at = p_after_created_at and (c.sort_id, c.is_external) < (p_after_id, p_after_is_external)))
        )
        or (
          v_sort = 'priceAsc' and p_after_price_is_null is not null and
          case when p_after_price_is_null
            then c.price_value is null and (c.sort_created_at, c.sort_id, c.is_external) < (p_after_created_at, p_after_id, p_after_is_external)
            else c.price_value is null or c.price_value > p_after_price
              or (c.price_value = p_after_price and (c.sort_created_at, c.sort_id, c.is_external) < (p_after_created_at, p_after_id, p_after_is_external))
          end
        )
        or (
          v_sort = 'priceDesc' and p_after_price_is_null is not null and
          case when p_after_price_is_null
            then c.price_value is null and (c.sort_created_at, c.sort_id, c.is_external) < (p_after_created_at, p_after_id, p_after_is_external)
            else c.price_value is null or c.price_value < p_after_price
              or (c.price_value = p_after_price and (c.sort_created_at, c.sort_id, c.is_external) < (p_after_created_at, p_after_id, p_after_is_external))
          end
        )
      )
  ),
  page as (
    select * from filtered
    order by
      case when v_sort = 'priceAsc' then price_value end asc nulls last,
      case when v_sort = 'priceDesc' then price_value end desc nulls last,
      case when v_sort = 'oldest' then sort_created_at end asc nulls last,
      case when v_sort in ('newest','priceAsc','priceDesc') then sort_created_at end desc nulls last,
      sort_id desc,
      is_external desc
    limit v_limit + 1
  ),
  numbered as (
    select *, row_number() over (
      order by
        case when v_sort = 'priceAsc' then price_value end asc nulls last,
        case when v_sort = 'priceDesc' then price_value end desc nulls last,
        case when v_sort = 'oldest' then sort_created_at end asc nulls last,
        case when v_sort in ('newest','priceAsc','priceDesc') then sort_created_at end desc nulls last,
        sort_id desc,
        is_external desc
    ) as rn
    from page
  ),
  visible as (select * from numbered where rn <= v_limit),
  last_row as (
    select sort_created_at, sort_id, is_external, price_value
    from visible order by rn desc limit 1
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(payload order by rn) from visible), '[]'::jsonb),
    'has_more', (select count(*) > v_limit from page),
    'next_cursor', case when (select count(*) > v_limit from page)
      then (select jsonb_build_object(
        'created_at', sort_created_at,
        'id', sort_id,
        'is_external', is_external,
        'price', price_value,
        'price_is_null', price_value is null
      ) from last_row)
      else null end
  ) into v_result;
  return v_result;
end;
$function$


REVOKE ALL ON FUNCTION public.begavo_public_ads_page_v3(text,text,text,numeric,numeric,text,text,text,jsonb,boolean,text,boolean,text[],timestamptz,uuid,boolean,numeric,boolean,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.begavo_public_ads_page_v3(text,text,text,numeric,numeric,text,text,text,jsonb,boolean,text,boolean,text[],timestamptz,uuid,boolean,numeric,boolean,integer) TO anon, authenticated;
