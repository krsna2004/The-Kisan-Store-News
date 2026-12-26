-- ---------------------------------------------------------------- helpers

-- Removes control characters and the invisible "bidi" marks used to disguise text. Keeps ZWJ/ZWNJ, which Hindi needs.
create function news.clean(p text, p_multiline boolean default false) returns text
language sql immutable set search_path = '' as $$
  select case when p_multiline
    then btrim(regexp_replace(regexp_replace(replace(coalesce(p, ''), E'\r', ''), '[\u202A-\u202E\u2066-\u2069\uFEFF]', '', 'g'), '[\u0001-\u0008\u000B-\u001F\u007F]', '', 'g'), E' \n\t')
    else btrim(regexp_replace(regexp_replace(coalesce(p, ''), '[\u202A-\u202E\u2066-\u2069\uFEFF]', '', 'g'), '[\u0001-\u001F\u007F]+', ' ', 'g')) end
$$;

create function news.snapshot(a news.articles) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'slug', a.slug, 'section', a.section, 'title_hi', a.title_hi, 'title_en', a.title_en,
    'summary_hi', a.summary_hi, 'summary_en', a.summary_en, 'body_hi', a.body_hi, 'body_en', a.body_en,
    'hero', a.hero, 'tags', to_jsonb(a.tags), 'sources', a.sources, 'breaking', a.breaking, 'is_sample', a.is_sample)
$$;

-- Media ids a piece of content uses: the main picture and ![...](media:<id>) in the text.
create function news.media_ids(p jsonb) returns uuid[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg(distinct x::uuid), '{}') from (
    select p ->> 'hero' as x where p ->> 'hero' is not null
    union select m[1] from regexp_matches(coalesce(p ->> 'body_hi', '') || ' ' || coalesce(p ->> 'body_en', ''),
      '\(media:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\)', 'g') m) t
$$;

create function news.can_edit(s news.staff, a news.articles) returns boolean language sql immutable set search_path = '' as $$
  select s.role >= 'editor' or (a.created_by = s.id and a.status in ('draft', 'review'))
$$;

create function news.article_json(a news.articles) returns jsonb language sql stable security definer set search_path = '' as $$
  select news.snapshot(a) || jsonb_build_object(
    'id', a.id, 'status', case when a.status = 'scheduled' and p.publish_at <= now() then 'published' else a.status::text end,
    'version', a.version, 'review_note', a.review_note,
    'created_at', a.created_at, 'updated_at', a.updated_at,
    'author', (select name_en from news.staff where id = a.created_by),
    'editor', (select name_en from news.staff where id = a.updated_by),
    'publish_at', p.publish_at, 'live', p.article_id is not null and p.withdrawn_at is null,
    'changed_since_live', p.article_id is not null and p.withdrawn_at is null and (p.snapshot - 'author_hi' - 'author_en') is distinct from news.snapshot(a))
  from (select 1) one left join news.publications p on p.article_id = a.id
$$;

-- ---------------------------------------------------------------- stories

create function news.article_save(p_id uuid, p_version int, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me news.staff := news.me(); a news.articles; v_new boolean := false; v_key text; v_src jsonb; v_tags text[]; v_sources jsonb := '[]'; v_id uuid;
begin
  if jsonb_typeof(p) <> 'object' then raise exception 'Bad story data' using errcode = '22023'; end if;
  select k into v_key from jsonb_object_keys(p) k
  where k not in ('slug','section','title_hi','title_en','summary_hi','summary_en','body_hi','body_en','hero','tags','sources','breaking','is_sample') limit 1;
  if v_key is not null then raise exception 'Unknown field: %', left(v_key, 40) using errcode = '22023'; end if;

  if p_id is not null then
    select * into a from news.articles where id = p_id and deleted_at is null for update;
    if a.id is null or not news.can_edit(v_me, a) then raise exception 'You cannot edit this story' using errcode = '42501'; end if;
    if a.version <> p_version then raise exception 'Someone else changed this story. Reload it first' using errcode = 'PT409'; end if;
  else
    v_new := true; a.id := gen_random_uuid(); a.created_by := v_me.id; a.created_at := now(); a.status := 'draft'; a.version := 0; a.review_note := '';
  end if;

  if jsonb_typeof(coalesce(p -> 'tags', '[]')) <> 'array' or jsonb_typeof(coalesce(p -> 'sources', '[]')) <> 'array' then
    raise exception 'Bad story data' using errcode = '22023'; end if;
  select coalesce(array_agg(distinct t), '{}') into v_tags
  from (select left(news.clean(x), 40) t from jsonb_array_elements_text(coalesce(p -> 'tags', '[]')) x) q where t <> '';
  for v_src in select * from jsonb_array_elements(coalesce(p -> 'sources', '[]')) loop
    if coalesce(v_src ->> 'url', '') !~ '^https?://[^\s"<>/]+\.[^\s"<>]+$' or length(v_src ->> 'url') > 500 then raise exception 'Each source needs a full web address' using errcode = '22023'; end if;
    v_sources := v_sources || jsonb_build_object('title', left(news.clean(v_src ->> 'title'), 160), 'url', v_src ->> 'url');
  end loop;
  if jsonb_array_length(v_sources) > 20 then raise exception 'Too many sources' using errcode = '22023'; end if;

  v_id := nullif(p ->> 'hero', '')::uuid;
  if v_id is not null and not exists (select 1 from news.media where id = v_id and deleted_at is null) then
    raise exception 'That picture is not in the library' using errcode = '22023'; end if;

  if exists (select 1 from news.publications where article_id = a.id) then
    if p ->> 'slug' is distinct from a.slug then raise exception 'The web address of a published story is fixed' using errcode = '22023'; end if;
  end if;
  a.slug := news.clean(p ->> 'slug');
  a.section := p ->> 'section';
  a.title_hi := news.clean(p ->> 'title_hi');     a.title_en := news.clean(p ->> 'title_en');
  a.summary_hi := news.clean(p ->> 'summary_hi'); a.summary_en := news.clean(p ->> 'summary_en');
  a.body_hi := news.clean(p ->> 'body_hi', true); a.body_en := news.clean(p ->> 'body_en', true);
  a.hero := v_id; a.tags := v_tags; a.sources := v_sources;
  a.breaking := coalesce((p ->> 'breaking')::boolean, false);
  a.is_sample := coalesce((p ->> 'is_sample')::boolean, false);
  a.version := a.version + 1; a.updated_by := v_me.id; a.updated_at := now();
  if a.title_hi = '' and a.title_en = '' then raise exception 'Give the story a headline first' using errcode = '22023'; end if;

  if v_new then insert into news.articles select a.*;
  else
    update news.articles set slug = a.slug, section = a.section, title_hi = a.title_hi, title_en = a.title_en,
      summary_hi = a.summary_hi, summary_en = a.summary_en, body_hi = a.body_hi, body_en = a.body_en, hero = a.hero,
      tags = a.tags, sources = a.sources, breaking = a.breaking, is_sample = a.is_sample,
      version = a.version, updated_by = a.updated_by, updated_at = a.updated_at where id = a.id;
  end if;
  insert into news.revisions (article_id, version, action, snapshot, actor) values (a.id, a.version, 'save', news.snapshot(a), v_me.id);
  if v_new then perform news.log(v_me.id, v_me.name_en, 'story.created', a.slug); end if;
  return news.article_json(a);
end $$;

create function news.article_list(p_status text, p_query text, p_before timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_me news.staff := news.me(); v_q text := '%' || replace(replace(replace(left(coalesce(p_query, ''), 80), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  return coalesce((select jsonb_agg(news.article_json(t.a) - 'body_hi' - 'body_en' - 'sources') from (
    select a from news.articles a
    where (case when p_status = 'trash' then a.deleted_at is not null else a.deleted_at is null end)
      and (coalesce(p_status, 'all') in ('all', 'trash') or a.status::text = p_status)
      and (v_me.role >= 'editor' or a.created_by = v_me.id)
      and (p_before is null or a.updated_at < p_before)
      and (a.title_hi ilike v_q or a.title_en ilike v_q or a.slug ilike v_q)
    order by a.updated_at desc limit 50) t), '[]');
end $$;

create function news.article_get(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_me news.staff := news.me(); a news.articles;
begin
  select * into a from news.articles where id = p_id;
  if a.id is null or not (v_me.role >= 'editor' or a.created_by = v_me.id) then
    raise exception 'Story not found' using errcode = 'P0002'; end if;
  return news.article_json(a) || jsonb_build_object('can_edit', news.can_edit(v_me, a) and a.deleted_at is null,
    'revisions', coalesce((select jsonb_agg(r) from (
      select r.id, r.version, r.action, r.at, s.name_en as by from news.revisions r left join news.staff s on s.id = r.actor
      where r.article_id = a.id order by r.id desc limit 40) r), '[]'));
end $$;

create function news.revision_get(p_id bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_me news.staff := news.me(); r news.revisions; a news.articles;
begin
  select * into r from news.revisions where id = p_id;
  select * into a from news.articles where id = r.article_id;
  if a.id is null or not (v_me.role >= 'editor' or a.created_by = v_me.id) then raise exception 'Version not found' using errcode = 'P0002'; end if;
  return r.snapshot;
end $$;

-- One function for every change of state, so the allowed moves sit in one place.
create function news.article_move(p_id uuid, p_version int, p_to text, p_opts jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me news.staff := news.me(); a news.articles; pub news.publications; v_at timestamptz; v_snap jsonb; v_note text; v_missing uuid;
begin
  select * into a from news.articles where id = p_id for update;
  if a.id is null or not (v_me.role >= 'editor' or a.created_by = v_me.id) then raise exception 'Story not found' using errcode = 'P0002'; end if;
  if a.version <> p_version then raise exception 'Someone else changed this story. Reload it first' using errcode = 'PT409'; end if;
  if a.deleted_at is not null and p_to <> 'untrash' then raise exception 'This story is in the bin' using errcode = '22023'; end if;
  select * into pub from news.publications where article_id = a.id;
  v_note := left(news.clean(p_opts ->> 'note', true), 1000);

  if p_to = 'review' then
    if a.status <> 'draft' then raise exception 'Only a draft can be sent for review' using errcode = '22023'; end if;
    a.status := 'review'; a.review_note := '';
  elsif p_to = 'draft' then
    if a.status <> 'review' then raise exception 'This story is not in review' using errcode = '22023'; end if;
    a.status := 'draft'; a.review_note := v_note;
  elsif p_to = 'publish' then
    perform news.me('editor');
    if a.is_sample then raise exception 'Sample stories can never be published' using errcode = '22023'; end if;
    if not ((a.title_hi <> '' and a.summary_hi <> '' and a.body_hi <> '') or (a.title_en <> '' and a.summary_en <> '' and a.body_en <> '')) then
      raise exception 'At least one language needs a headline, a summary and the full story' using errcode = '22023'; end if;
    if a.sources = '[]' then raise exception 'Add at least one source before publishing' using errcode = '22023'; end if;
    v_snap := news.snapshot(a);
    select x into v_missing from unnest(news.media_ids(v_snap)) x where not exists (select 1 from news.media m where m.id = x and m.deleted_at is null) limit 1;
    if v_missing is not null then raise exception 'A picture in the story is missing from the library' using errcode = '22023'; end if;
    v_at := greatest(coalesce((p_opts ->> 'publish_at')::timestamptz, now()), now());
    if v_at > now() + interval '1 year' then raise exception 'Choose a time within one year' using errcode = '22023'; end if;
    if pub.article_id is not null and pub.withdrawn_at is null and pub.publish_at <= now() then
      if p_opts ->> 'publish_at' is not null then raise exception 'This story is already live, so its update goes out now' using errcode = '22023'; end if;
      v_at := pub.publish_at;
    end if;
    select v_snap || jsonb_build_object('author_en', s.name_en, 'author_hi', coalesce(nullif(s.name_hi, ''), s.name_en)) into v_snap from news.staff s where s.id = a.created_by;
    insert into news.publications (article_id, slug, snapshot, publish_at, first_published_at, published_by, correction_hi, correction_en)
    values (a.id, a.slug, v_snap, v_at, v_at, v_me.id, news.clean(p_opts ->> 'correction_hi'), news.clean(p_opts ->> 'correction_en'))
    on conflict (article_id) do update set snapshot = excluded.snapshot, publish_at = excluded.publish_at, updated_at = now(),
      first_published_at = case when news.publications.publish_at <= now() then news.publications.first_published_at else excluded.publish_at end,
      published_by = excluded.published_by, withdrawn_at = null, withdrawn_reason = '',
      correction_hi = coalesce(nullif(excluded.correction_hi, ''), news.publications.correction_hi),
      correction_en = coalesce(nullif(excluded.correction_en, ''), news.publications.correction_en);
    a.status := case when v_at > now() then 'scheduled' else 'published' end::news.status; a.review_note := '';
  elsif p_to = 'unpublish' then
    perform news.me('editor');
    if pub.article_id is null or pub.withdrawn_at is not null then raise exception 'This story is not live or scheduled' using errcode = '22023'; end if;
    if v_note = '' then raise exception 'Say why it is coming down' using errcode = '22023'; end if;
    update news.publications set withdrawn_at = now(), updated_at = now(), withdrawn_reason = v_note where article_id = a.id;
    a.status := 'unpublished';
  elsif p_to = 'trash' then
    if pub.article_id is not null and pub.withdrawn_at is null then raise exception 'Take the story down first' using errcode = '22023'; end if;
    if not news.can_edit(v_me, a) then raise exception 'You cannot remove this story' using errcode = '42501'; end if;
    a.deleted_at := now();
  elsif p_to = 'untrash' then
    if not news.can_edit(v_me, a) then raise exception 'You cannot restore this story' using errcode = '42501'; end if;
    a.deleted_at := null;
  else raise exception 'Unknown step' using errcode = '22023';
  end if;

  a.version := a.version + 1; a.updated_at := now(); a.updated_by := v_me.id;
  update news.articles set status = a.status, review_note = a.review_note, deleted_at = a.deleted_at,
    version = a.version, updated_at = a.updated_at, updated_by = a.updated_by where id = a.id;
  insert into news.revisions (article_id, version, action, snapshot, actor) values (a.id, a.version, p_to, news.snapshot(a), v_me.id);
  perform news.log(v_me.id, v_me.name_en, 'story.' || p_to, a.slug, jsonb_strip_nulls(jsonb_build_object('note', nullif(v_note, ''), 'publish_at', case when p_to = 'publish' then v_at end)));
  return news.article_json(a);
end $$;

-- ---------------------------------------------------------------- pictures

create function news.media_json(m news.media) returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(m) - 'deleted_at' - 'uploaded_by' || jsonb_build_object('by', (select name_en from news.staff where id = m.uploaded_by))
$$;

create function news.media_add(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_me news.staff := news.me(); m news.media; v_id uuid := (p ->> 'id')::uuid;
begin
  if (select count(*) from storage.objects o where o.bucket_id = 'news-media' and o.name in (v_id || '/1600.jpg', v_id || '/800.jpg')) <> 2 then
    raise exception 'The picture did not finish uploading' using errcode = '22023'; end if;
  insert into news.media (id, width, height, bytes, alt_hi, alt_en, credit, rights, source_url, uploaded_by)
  values (v_id, (p ->> 'width')::int, (p ->> 'height')::int, (p ->> 'bytes')::int, news.clean(p ->> 'alt_hi'), news.clean(p ->> 'alt_en'),
    news.clean(p ->> 'credit'), (p ->> 'rights')::news.rights, coalesce(p ->> 'source_url', ''), v_me.id) returning * into m;
  perform news.log(v_me.id, v_me.name_en, 'picture.added', m.id::text, jsonb_build_object('credit', m.credit, 'rights', m.rights));
  return news.media_json(m);
end $$;

create function news.media_list(p_before timestamptz) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform news.me();
  return coalesce((select jsonb_agg(news.media_json(t.m)) from (select m from news.media m where m.deleted_at is null and (p_before is null or m.created_at < p_before) order by m.created_at desc limit 60) t), '[]');
end $$;

create function news.media_remove(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare v_me news.staff := news.me(); m news.media;
begin
  select * into m from news.media where id = p_id and deleted_at is null for update;
  if m.id is null then raise exception 'Picture not found' using errcode = 'P0002'; end if;
  if v_me.role < 'editor' and m.uploaded_by is distinct from v_me.id then raise exception 'You cannot remove this picture' using errcode = '42501'; end if;
  if exists (select 1 from news.publications p where p.withdrawn_at is null and p_id = any (news.media_ids(p.snapshot))) then
    raise exception 'A live or scheduled story uses this picture' using errcode = '22023'; end if;
  update news.media set deleted_at = now() where id = p_id;
  perform news.log(v_me.id, v_me.name_en, 'picture.removed', p_id::text);
end $$;

-- Used by the storage rules below. They answer yes or no and reveal nothing else.
create function news.is_staff_live() returns boolean language plpgsql stable security definer set search_path = '' as $$
begin perform news.me(); return true; exception when others then return false; end $$;

create function news.media_is_public(p_name text) returns boolean language sql stable security definer set search_path = '' as $$
  select case when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/(1600|800)\.jpg$' then exists (
    select 1 from news.publications p where p.withdrawn_at is null and p.publish_at <= now()
      and split_part(p_name, '/', 1)::uuid = any (news.media_ids(p.snapshot))) else false end
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('news-media', 'news-media', false, 3145728, array['image/jpeg']);

-- Add only. Nobody can overwrite or delete a picture file through the web API.
create policy news_media_add on storage.objects for insert to authenticated
  with check (bucket_id = 'news-media' and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/(1600|800)\.jpg$' and (select news.is_staff_live()));
create policy news_media_staff_read on storage.objects for select to authenticated
  using (bucket_id = 'news-media' and (select news.is_staff_live()));
create policy news_media_public_read on storage.objects for select to anon
  using (bucket_id = 'news-media' and news.media_is_public(name));

