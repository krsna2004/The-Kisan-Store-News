-- The AI desk: a program that writes stories and, only while the owner's switch is on, sends them out.
--
-- The switch is the key. Turning it on (owner, with a fresh second-step code) makes a random key; only its hash
-- is kept here and the key itself stays in the admin backend. Turning it off destroys the key at once.
-- Even with the key, the desk can only do what is written below: add its own stories and pictures, a few a day.

alter type news.rights add value if not exists 'ai_generated';

-- ready: finished, goes out while the switch is on. held: a check failed, so a person decides. done: the desk sent it out.
alter table news.articles add column desk text check (desk in ('ready', 'held', 'done'));

create table news.desk (
  only_row boolean primary key default true check (only_row),
  is_on boolean not null default false,
  publish boolean not null default true,
  per_day int not null default 4 check (per_day between 1 and 6),
  key_hash bytea,
  changed_by uuid references news.staff (id),
  changed_at timestamptz not null default now(),
  check (is_on = (key_hash is not null)),
  check (not is_on or changed_by is not null)
);
insert into news.desk default values;
create table news.desk_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null check (kind in ('published', 'held', 'skipped', 'error', 'idle')),
  title text not null default '', reason text not null default ''
);
create table news.desk_uploads (id uuid primary key, at timestamptz not null default now());
alter table news.desk enable row level security; alter table news.desk_log enable row level security; alter table news.desk_uploads enable row level security;
revoke all on news.desk, news.desk_log, news.desk_uploads from public, anon, authenticated, service_role;
revoke all on all sequences in schema news from public, anon, authenticated, service_role;

-- A story keeps the fact that AI wrote it, so readers are told.
create or replace function news.snapshot(a news.articles) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'slug', a.slug, 'section', a.section, 'title_hi', a.title_hi, 'title_en', a.title_en,
    'summary_hi', a.summary_hi, 'summary_en', a.summary_en, 'body_hi', a.body_hi, 'body_en', a.body_en,
    'hero', a.hero, 'tags', to_jsonb(a.tags), 'sources', a.sources, 'breaking', a.breaking, 'is_sample', a.is_sample, 'ai', a.desk is not null)
$$;
create or replace function news.article_json(a news.articles) returns jsonb language sql stable security definer set search_path = '' as $$
  select news.snapshot(a) || jsonb_build_object(
    'id', a.id, 'status', case when a.status = 'scheduled' and p.publish_at <= now() then 'published' else a.status::text end,
    'version', a.version, 'review_note', a.review_note, 'desk', a.desk,
    'created_at', a.created_at, 'updated_at', a.updated_at,
    'author', case when a.desk is not null then 'the AI desk' else (select name_en from news.staff where id = a.created_by) end,
    'editor', (select name_en from news.staff where id = a.updated_by),
    'publish_at', p.publish_at, 'live', p.article_id is not null and p.withdrawn_at is null,
    'changed_since_live', p.article_id is not null and p.withdrawn_at is null and (p.snapshot - 'author_hi' - 'author_en') is distinct from news.snapshot(a))
  from (select 1) one left join news.publications p on p.article_id = a.id
$$;

-- ---------------------------------------------------------------- the owner's switch

create function news.desk_get() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform news.me('owner');
  return (select jsonb_build_object('on', is_on, 'publish', publish, 'per_day', per_day, 'changed_at', changed_at) from news.desk)
    || jsonb_build_object(
      'ready', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'title_hi', title_hi, 'title_en', title_en) order by created_at) from news.articles where desk = 'ready' and status = 'draft' and deleted_at is null), '[]'),
      'log', coalesce((select jsonb_agg(t) from (select at, kind, title, reason from news.desk_log order by id desc limit 40) t), '[]'));
end $$;

create function news.desk_set(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_me news.staff; d news.desk; v_key text; v_on boolean; v_pub boolean;
begin
  v_me := news.me('owner');
  if jsonb_typeof(p) is distinct from 'object' or exists (select 1 from jsonb_object_keys(p) k where k not in ('on', 'publish', 'per_day')) then raise exception 'Bad desk data' using errcode = '22023'; end if;
  select * into d from news.desk for update;
  v_on := coalesce((p ->> 'on')::boolean, d.is_on); v_pub := coalesce((p ->> 'publish')::boolean, d.publish);
  -- Anything that gives the desk more power needs a fresh code. Switching off never does.
  if (v_on and not d.is_on) or (v_on and v_pub and not d.publish) then v_me := news.me_fresh('owner'); end if;
  if v_on and not d.is_on then v_key := translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_'); end if;
  update news.desk set is_on = v_on, publish = v_pub, per_day = coalesce((p ->> 'per_day')::int, per_day),
    key_hash = case when not v_on then null when v_key is not null then extensions.digest(v_key, 'sha256') else key_hash end,
    changed_by = v_me.id, changed_at = now() where only_row;
  perform news.log(v_me.id, v_me.name_en, 'desk.changed', '', p);
  return news.desk_get() || jsonb_build_object('key', v_key);
end $$;

-- ---------------------------------------------------------------- what the desk may do with its key

create function news.desk_door(p_key text) returns news.desk language plpgsql stable security definer set search_path = '' as $$
declare d news.desk;
begin
  select * into d from news.desk where is_on and key_hash = extensions.digest(coalesce(p_key, ''), 'sha256');
  if d.only_row is null then raise exception 'The AI desk is switched off' using errcode = '42501'; end if;
  return d;
end $$;

create function news.desk_made(p_since interval) returns bigint language sql stable security definer set search_path = '' as $$
  select count(*) from news.audit where action = 'desk.wrote' and at > now() - p_since
$$;

create function news.desk_state(p_key text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare d news.desk := news.desk_door(p_key);
begin
  return jsonb_build_object('publish', d.publish, 'per_day', d.per_day, 'made', news.desk_made('22 hours'),
    'ready', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'slug', slug, 'hero', hero, 'title_en', title_en, 'title_hi', title_hi) order by created_at, slug) from news.articles where desk = 'ready' and status = 'draft' and deleted_at is null), '[]'),
    'sections', (select jsonb_agg(slug order by position) from news.sections where active),
    'recent', coalesce((select jsonb_agg(jsonb_build_object('slug', slug, 'title', coalesce(nullif(title_en, ''), title_hi), 'urls', (select jsonb_agg(s ->> 'url') from jsonb_array_elements(sources) s))) from news.articles where not is_sample and created_at > now() - interval '12 days'), '[]'));
end $$;

create function news.desk_note(p_key text, p_kind text, p_title text, p_reason text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform news.desk_door(p_key);
  insert into news.desk_log (kind, title, reason) values (p_kind, left(news.clean(p_title), 200), left(news.clean(p_reason), 500));
  delete from news.desk_log where at < now() - interval '60 days';
end $$;

-- A picture: reserve a random number, upload the two files to it, then describe it.
create function news.desk_picture(p_key text, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid := (p ->> 'id')::uuid;
begin
  perform news.desk_door(p_key);
  if p ->> 'width' is null then
    delete from news.desk_uploads where at < now() - interval '1 day';
    if (select count(*) from news.desk_uploads) >= 30 then raise exception 'Too many pictures today' using errcode = '22023'; end if;
    insert into news.desk_uploads default values returning id into v_id; return v_id;
  end if;
  if not exists (select 1 from news.desk_uploads where id = v_id) or
    (select count(*) from storage.objects o where o.bucket_id = 'news-media' and o.name in (v_id || '/1600.jpg', v_id || '/800.jpg')) <> 2 then
    raise exception 'The picture did not finish uploading' using errcode = '22023'; end if;
  insert into news.media (id, width, height, bytes, alt_hi, alt_en, credit, rights, source_url)
  values (v_id, (p ->> 'width')::int, (p ->> 'height')::int, (p ->> 'bytes')::int, news.clean(p ->> 'alt_hi'), news.clean(p ->> 'alt_en'), 'TKS News', 'ai_generated', '');
  return v_id;
end $$;
alter table news.desk_uploads alter column id set default gen_random_uuid();

create function news.desk_may_upload(p_name text) returns boolean language sql stable security definer set search_path = '' as $$
  select case when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/(1600|800)\.jpg$' then exists (
    select 1 from news.desk_uploads u, news.desk d where d.is_on and u.id = split_part(p_name, '/', 1)::uuid and u.at > now() - interval '15 minutes'
      and not exists (select 1 from news.media m where m.id = u.id)) else false end
$$;
create policy news_media_desk_add on storage.objects for insert to anon with check (bucket_id = 'news-media' and news.desk_may_upload(name));

-- Sends one finished desk story out. Same rules as for people: both languages, a picture, sources.
create function news.desk_send(d news.desk, p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare a news.articles; v_name text := coalesce((select nullif(data ->> 'publisher_name', '') from news.settings), 'TKS News');
begin
  if not d.publish then return; end if;
  select * into a from news.articles where id = p_id for update;
  if a.desk is distinct from 'ready' or a.status <> 'draft' or a.deleted_at is not null or a.is_sample then raise exception 'This story is not waiting for the desk' using errcode = '22023'; end if;
  if '' in (a.title_hi, a.summary_hi, a.body_hi, a.title_en, a.summary_en, a.body_en) or a.hero is null or a.sources = '[]' then
    raise exception 'The story is not complete' using errcode = '22023'; end if;
  if exists (select 1 from unnest(news.media_ids(news.snapshot(a))) x where not exists (select 1 from news.media m where m.id = x and m.deleted_at is null)) then
    raise exception 'A picture in the story is missing from the library' using errcode = '22023'; end if;
  insert into news.publications (article_id, slug, snapshot, publish_at, first_published_at, published_by)
  values (a.id, a.slug, news.snapshot(a) || jsonb_build_object('author_en', v_name, 'author_hi', v_name), now(), now(), d.changed_by);
  update news.articles set desk = 'done', status = 'published', version = a.version + 1, updated_at = now() where id = a.id returning * into a;
  insert into news.revisions (article_id, version, action, snapshot) values (a.id, a.version, 'publish', news.snapshot(a));
  insert into news.desk_log (kind, title) values ('published', a.title_en);
  perform news.log(null, 'AI desk', 'story.publish', a.slug, jsonb_build_object('switch', d.changed_by));
end $$;

create function news.desk_story(p_key text, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare d news.desk := news.desk_door(p_key); a news.articles; s jsonb; v_src jsonb := '[]'; v_note text := left(news.clean(p ->> 'note', true), 1000);
begin
  perform pg_advisory_xact_lock(8264002);
  if news.desk_made('22 hours') >= d.per_day then raise exception 'The desk has written enough for today' using errcode = '22023'; end if;
  for s in select * from jsonb_array_elements(p -> 'sources') loop
    if coalesce(s ->> 'url', '') !~ '^https://[^\s"<>/]+\.[^\s"<>]+$' or length(s ->> 'url') > 500 then raise exception 'Each source needs a full web address' using errcode = '22023'; end if;
    v_src := v_src || jsonb_build_object('title', left(news.clean(s ->> 'title'), 160), 'url', s ->> 'url');
  end loop;
  if jsonb_array_length(v_src) not between 1 and 8 then raise exception 'Bad sources' using errcode = '22023'; end if;
  if not exists (select 1 from news.media where id = (p ->> 'hero')::uuid and deleted_at is null) then raise exception 'The story needs a picture' using errcode = '22023'; end if;
  insert into news.articles (slug, section, title_hi, title_en, summary_hi, summary_en, body_hi, body_en, hero, tags, sources, review_note, desk, created_by)
  values (p ->> 'slug', p ->> 'section', news.clean(p ->> 'title_hi'), news.clean(p ->> 'title_en'), news.clean(p ->> 'summary_hi'), news.clean(p ->> 'summary_en'),
    news.clean(p ->> 'body_hi', true), news.clean(p ->> 'body_en', true), (p ->> 'hero')::uuid,
    (select coalesce(array_agg(distinct t), '{}') from (select left(news.clean(x), 40) t from jsonb_array_elements_text(coalesce(p -> 'tags', '[]')) x limit 8) q where t <> ''),
    v_src, v_note, case when v_note = '' then 'ready' else 'held' end, d.changed_by) returning * into a;
  insert into news.revisions (article_id, version, action, snapshot) values (a.id, a.version, 'save', news.snapshot(a));
  perform news.log(null, 'AI desk', 'desk.wrote', a.slug);
  if v_note = '' then perform news.desk_send(d, a.id); else insert into news.desk_log (kind, title, reason) values ('held', a.title_en, left(v_note, 500)); end if;
  return (select jsonb_build_object('id', id, 'status', status, 'desk', desk) from news.articles where id = a.id);
end $$;

-- For finished drafts that were waiting for the switch: adds the picture if there is none, and sends the story out.
create function news.desk_release(p_key text, p_id uuid, p_hero uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare d news.desk := news.desk_door(p_key);
begin
  update news.articles set hero = p_hero, version = version + 1, updated_at = now()
    where id = p_id and hero is null and desk = 'ready' and status = 'draft' and deleted_at is null and p_hero is not null and exists (select 1 from news.media where id = p_hero and deleted_at is null);
  perform news.desk_send(d, p_id);
  return (select jsonb_build_object('id', id, 'status', status, 'desk', desk) from news.articles where id = p_id);
end $$;

-- ---------------------------------------------------------------- doors and privileges

create function public.nr_desk_get() returns jsonb language sql stable security invoker set search_path = '' as $$ select news.desk_get() $$;
create function public.nr_desk_set(p jsonb) returns jsonb language sql security invoker set search_path = '' as $$ select news.desk_set(p) $$;
create function public.nr_desk_state(p_key text) returns jsonb language sql stable security invoker set search_path = '' as $$ select news.desk_state(p_key) $$;
create function public.nr_desk_note(p_key text, p_kind text, p_title text, p_reason text) returns void language sql security invoker set search_path = '' as $$ select news.desk_note(p_key, p_kind, p_title, p_reason) $$;
create function public.nr_desk_picture(p_key text, p jsonb) returns uuid language sql security invoker set search_path = '' as $$ select news.desk_picture(p_key, p) $$;
create function public.nr_desk_story(p_key text, p jsonb) returns jsonb language sql security invoker set search_path = '' as $$ select news.desk_story(p_key, p) $$;
create function public.nr_desk_release(p_key text, p_id uuid, p_hero uuid default null) returns jsonb language sql security invoker set search_path = '' as $$ select news.desk_release(p_key, p_id, p_hero) $$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname as n, p.pronamespace::regnamespace::text as s from pg_proc p where p.pronamespace in ('public'::regnamespace, 'news'::regnamespace) and p.proname ~ '^(nr_)?desk_' loop
    execute format('revoke execute on function %s from public, anon, authenticated, service_role', f.sig);
    if f.n ~ '^(nr_)?desk_(get|set)$' then execute format('grant execute on function %s to authenticated', f.sig);
    elsif f.n ~ '^(nr_)?desk_(state|note|picture|story|release)$' or f.n = 'desk_may_upload' then execute format('grant execute on function %s to anon', f.sig); end if;
  end loop;
end $$;
