-- Two kinds of desk story.
--   daily: the owner's daily Antigravity automation. Held to the number a day set under AI desk (1 to 6), as before.
--   extra: a story the owner asked Antigravity for by hand. Outside the daily number, so it never waits for the next day.
--   draft: the same, but kept in the drafts for the owner to publish when they want.
-- Own stories still pass every check, and a safety ceiling of 20 in 22 hours stops a runaway loop from filling the site.

create or replace function news.desk_made(p_since interval) returns bigint language sql stable security definer set search_path = '' as $$
  select count(*) from news.audit where action = 'desk.wrote' and at > now() - p_since and coalesce(detail ->> 'kind', 'daily') = 'daily'
$$;
create function news.desk_own_made(p_since interval) returns bigint language sql stable security definer set search_path = '' as $$
  select count(*) from news.audit where action = 'desk.wrote' and at > now() - p_since and detail ->> 'kind' in ('extra', 'draft')
$$;
revoke execute on function news.desk_own_made(interval) from public, anon, authenticated, service_role;

create or replace function news.desk_state(p_key text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare d news.desk := news.desk_door(p_key);
begin
  return jsonb_build_object('publish', d.publish, 'per_day', d.per_day, 'made', news.desk_made('22 hours'), 'own_made', news.desk_own_made('22 hours'), 'own_max', 20,
    'ready', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'slug', slug, 'hero', hero, 'title_en', title_en, 'title_hi', title_hi) order by created_at, slug) from news.articles where desk = 'ready' and status = 'draft' and deleted_at is null), '[]'),
    'sections', (select jsonb_agg(slug order by position) from news.sections where active),
    'recent', coalesce((select jsonb_agg(jsonb_build_object('slug', slug, 'title', coalesce(nullif(title_en, ''), title_hi), 'urls', (select jsonb_agg(s ->> 'url') from jsonb_array_elements(sources) s))) from news.articles where not is_sample and created_at > now() - interval '12 days'), '[]'));
end $$;

create or replace function news.desk_story(p_key text, p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare d news.desk := news.desk_door(p_key); a news.articles; s jsonb; v_src jsonb := '[]'; v_note text := left(news.clean(p ->> 'note', true), 1000);
  v_kind text := coalesce(nullif(p ->> 'kind', ''), 'daily'); v_keep text := 'You asked to keep this story. Publish it from Stories when you want.';
begin
  perform pg_advisory_xact_lock(8264002);
  if v_kind not in ('daily', 'extra', 'draft') then raise exception 'Bad story kind' using errcode = '22023'; end if;
  if v_kind = 'daily' and news.desk_made('22 hours') >= d.per_day then raise exception 'The desk has written enough for today' using errcode = '22023'; end if;
  if v_kind <> 'daily' and news.desk_own_made('22 hours') >= 20 then raise exception 'You already have 20 of your own stories today' using errcode = '22023'; end if;
  for s in select * from jsonb_array_elements(p -> 'sources') loop
    if coalesce(s ->> 'url', '') !~ '^https://[^\s"<>/]+\.[^\s"<>]+$' or length(s ->> 'url') > 500 then raise exception 'Each source needs a full web address' using errcode = '22023'; end if;
    v_src := v_src || jsonb_build_object('title', left(news.clean(s ->> 'title'), 160), 'url', s ->> 'url');
  end loop;
  if jsonb_array_length(v_src) not between 1 and 8 then raise exception 'Bad sources' using errcode = '22023'; end if;
  if not exists (select 1 from news.media where id = (p ->> 'hero')::uuid and deleted_at is null) then raise exception 'The story needs a picture' using errcode = '22023'; end if;
  if v_kind = 'draft' then v_note := left(v_keep || case when v_note = '' then '' else ' ' || v_note end, 1000); end if;
  insert into news.articles (slug, section, title_hi, title_en, summary_hi, summary_en, body_hi, body_en, hero, tags, sources, review_note, desk, created_by)
  values (p ->> 'slug', p ->> 'section', news.clean(p ->> 'title_hi'), news.clean(p ->> 'title_en'), news.clean(p ->> 'summary_hi'), news.clean(p ->> 'summary_en'),
    news.clean(p ->> 'body_hi', true), news.clean(p ->> 'body_en', true), (p ->> 'hero')::uuid,
    (select coalesce(array_agg(distinct t), '{}') from (select left(news.clean(x), 40) t from jsonb_array_elements_text(coalesce(p -> 'tags', '[]')) x limit 8) q where t <> ''),
    v_src, v_note, case when v_note = '' then 'ready' else 'held' end, d.changed_by) returning * into a;
  insert into news.revisions (article_id, version, action, snapshot) values (a.id, a.version, 'save', news.snapshot(a));
  perform news.log(null, 'AI desk', 'desk.wrote', a.slug, case when v_kind = 'daily' then '{}'::jsonb else jsonb_build_object('kind', v_kind) end);
  if v_note = '' then
    perform news.desk_send(d, a.id);
    if v_kind = 'extra' then update news.desk_log set reason = 'Your own story, outside the daily number' where id = (select max(id) from news.desk_log where kind = 'published' and title = a.title_en); end if;
  else insert into news.desk_log (kind, title, reason) values ('held', a.title_en, left(v_note, 500)); end if;
  return (select jsonb_build_object('id', id, 'status', status, 'desk', desk) from news.articles where id = a.id);
end $$;

-- Room for the pictures of own stories too.
create or replace function news.desk_picture(p_key text, p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid := (p ->> 'id')::uuid;
begin
  perform news.desk_door(p_key);
  if p ->> 'width' is null then
    delete from news.desk_uploads where at < now() - interval '1 day';
    if (select count(*) from news.desk_uploads) >= 40 then raise exception 'Too many pictures today' using errcode = '22023'; end if;
    insert into news.desk_uploads default values returning id into v_id; return v_id;
  end if;
  if not exists (select 1 from news.desk_uploads where id = v_id) or
    (select count(*) from storage.objects o where o.bucket_id = 'news-media' and o.name in (v_id || '/1600.jpg', v_id || '/800.jpg')) <> 2 then
    raise exception 'The picture did not finish uploading' using errcode = '22023'; end if;
  insert into news.media (id, width, height, bytes, alt_hi, alt_en, credit, rights, source_url)
  values (v_id, (p ->> 'width')::int, (p ->> 'height')::int, (p ->> 'bytes')::int, news.clean(p ->> 'alt_hi'), news.clean(p ->> 'alt_en'), 'TKS News', 'ai_generated', '');
  return v_id;
end $$;
