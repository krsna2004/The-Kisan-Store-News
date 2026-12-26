-- The front page: which live stories lead, and the order of the trending list. Editors choose both.
-- Left empty, the site fills them with breaking and newest stories.

create table news.front (
  only_row boolean primary key default true check (only_row),
  top text[] not null default '{}' check (cardinality(top) <= 8),
  trending text[] not null default '{}' check (cardinality(trending) <= 20),
  updated_at timestamptz not null default now(),
  updated_by uuid references news.staff (id)
);
insert into news.front default values;
alter table news.front enable row level security;
revoke all on news.front from public, anon, authenticated, service_role;

create function news.front_get() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform news.me('editor');
  return (select jsonb_build_object('top', to_jsonb(top), 'trending', to_jsonb(trending), 'updated_at', updated_at) from news.front)
    || jsonb_build_object('live', coalesce((select jsonb_agg(t) from (
      select slug, snapshot ->> 'title_hi' as title_hi, snapshot ->> 'title_en' as title_en, snapshot ->> 'section' as section, snapshot ->> 'hero' as hero, first_published_at as published_at
      from news.publications where withdrawn_at is null and publish_at <= now() order by publish_at desc limit 300) t), '[]'));
end $$;

create function news.front_save(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_me news.staff := news.me('editor'); k text; v text[]; v_top text[]; v_trending text[];
begin
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Bad front page data' using errcode = '22023'; end if;
  for k in select * from jsonb_object_keys(p) loop
    if k not in ('top', 'trending') or jsonb_typeof(p -> k) <> 'array' then raise exception 'Bad front page data' using errcode = '22023'; end if;
    -- keeps the order and drops repeats
    select coalesce(array_agg(slug order by n), '{}') into v from (select slug, min(n) n from jsonb_array_elements_text(p -> k) with ordinality x(slug, n) group by slug) q;
    if cardinality(v) > (case k when 'top' then 8 else 20 end) then raise exception 'That list is too long' using errcode = '22023'; end if;
    if exists (select 1 from unnest(v) s where not exists (select 1 from news.publications where slug = s and withdrawn_at is null and publish_at <= now())) then
      raise exception 'Only stories that are live can go on the front page' using errcode = '22023'; end if;
    if k = 'top' then v_top := v; else v_trending := v; end if;
  end loop;
  update news.front set top = coalesce(v_top, top), trending = coalesce(v_trending, trending), updated_at = clock_timestamp(), updated_by = v_me.id where only_row;
  perform news.log(v_me.id, v_me.name_en, 'front.changed', '', p);
end $$;

-- Supabase refuses an update with no condition when it comes from the web, so saving the site details needs one.
create or replace function news.settings_save(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_me news.staff := news.me_fresh('owner'); k text; v text; v_out jsonb;
begin
  select data into v_out from news.settings for update;
  for k, v in select * from jsonb_each_text(p) loop
    if not v_out ? k then raise exception 'Unknown setting: %', left(k, 40) using errcode = '22023'; end if;
    v := news.clean(v, true);
    if length(v) > 3000 then raise exception 'That text is too long' using errcode = '22023'; end if;
    if k like '%email' and v <> '' and v !~ '^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$' then raise exception 'That email address looks wrong' using errcode = '22023'; end if;
    v_out := jsonb_set(v_out, array[k], to_jsonb(v));
  end loop;
  update news.settings set data = v_out, updated_at = now() where only_row;
  perform news.log(v_me.id, v_me.name_en, 'settings.changed', '', jsonb_build_object('fields', (select jsonb_agg(x) from jsonb_object_keys(p) x)));
  return v_out;
end $$;

create or replace function news.feed_version() returns text language sql stable security definer set search_path = '' as $$
  select md5(coalesce((select string_agg(article_id::text || updated_at::text, ',' order by article_id) from news.publications where withdrawn_at is null and publish_at <= now()), '')
    || (select updated_at::text from news.settings) || (select updated_at::text from news.front) || (select string_agg(s::text, ',' order by slug) from news.sections s))
$$;

create or replace function news.feed() returns jsonb language sql stable security definer set search_path = '' as $$
  with live as (select * from news.publications where withdrawn_at is null and publish_at <= now())
  select jsonb_build_object('version', news.feed_version(), 'settings', (select data from news.settings),
    'front', (select jsonb_build_object(
      'top', coalesce((select jsonb_agg(s order by n) from unnest(top) with ordinality x(s, n) where s in (select slug from live)), '[]'),
      'trending', coalesce((select jsonb_agg(s order by n) from unnest(trending) with ordinality x(s, n) where s in (select slug from live)), '[]')) from news.front),
    'sections', (select jsonb_agg(jsonb_build_object('slug', slug, 'name_hi', name_hi, 'name_en', name_en) order by position) from news.sections where active),
    'articles', coalesce((select jsonb_agg(snapshot || jsonb_build_object('published_at', first_published_at, 'updated_at', greatest(updated_at, publish_at), 'correction_hi', correction_hi, 'correction_en', correction_en) order by publish_at desc) from live), '[]'),
    'media', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'width', width, 'height', height, 'alt_hi', alt_hi, 'alt_en', alt_en, 'credit', credit, 'rights', rights, 'source_url', source_url))
      from news.media where id in (select unnest(news.media_ids(snapshot)) from live)), '[]'))
$$;

-- The backup keeps the front page too. Older backups without it still restore.
alter function news.backup_make() rename to backup_make_base;
create function news.backup_make() returns jsonb language sql security definer set search_path = '' as $$
  select news.backup_make_base() || jsonb_build_object('front', (select to_jsonb(f) from news.front f))
$$;
alter function news.backup_restore(jsonb) rename to backup_restore_base;
create function news.backup_restore(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb := news.backup_restore_base(p); f news.front;
begin
  if p ? 'front' then
    f := jsonb_populate_record(null::news.front, p -> 'front');
    update news.front set top = f.top, trending = f.trending, updated_by = f.updated_by, updated_at = now();
  end if;
  return v;
end $$;

create function public.nr_front_get() returns jsonb language sql stable security invoker set search_path = '' as $$ select news.front_get() $$;
create function public.nr_front_save(p jsonb) returns void language sql security invoker set search_path = '' as $$ select news.front_save(p) $$;

revoke execute on function news.front_get(), news.front_save(jsonb), news.backup_make(), news.backup_make_base(), news.backup_restore(jsonb), news.backup_restore_base(jsonb),
  public.nr_front_get(), public.nr_front_save(jsonb) from public, anon, authenticated, service_role;
grant execute on function news.front_get(), news.front_save(jsonb), news.backup_make(), public.nr_front_get(), public.nr_front_save(jsonb) to authenticated;

update news.settings set data = data || jsonb_build_object('site_name', 'TKS News'), updated_at = now() where data ->> 'site_name' = 'The Kisan Store News';
