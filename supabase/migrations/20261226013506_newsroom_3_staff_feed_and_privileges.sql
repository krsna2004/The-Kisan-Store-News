-- ---------------------------------------------------------------- staff

create function news.new_invite(p_staff uuid) returns text language plpgsql security definer set search_path = '' as $$
declare v_token text := translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');
begin
  delete from news.invites where staff_id = p_staff and used_at is null;
  insert into news.invites (staff_id, token_hash, expires_at) values (p_staff, extensions.digest(v_token, 'sha256'), now() + interval '48 hours');
  return v_token;
end $$;

-- First owner, and the way back in if the owner loses both password and phone.
-- Not reachable from the web: only the project owner can run it, in the Supabase SQL editor.
--   select news.owner_setup('you@example.com', 'Your Name');
create function news.owner_setup(p_email text, p_name text) returns text language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_user uuid;
begin
  insert into news.staff (email, name_en, role) values (lower(btrim(p_email)), p_name, 'owner')
  on conflict (email) do update set role = 'owner', active = true returning id, user_id into v_id, v_user;
  if v_user is not null then delete from auth.users where id = v_user; update news.staff set user_id = null where id = v_id; end if;
  perform news.log(null, 'database owner', 'owner.setup', lower(btrim(p_email)));
  return news.new_invite(v_id);
end $$;

create function news.staff_list() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform news.me('owner');
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'email', s.email, 'name_en', s.name_en, 'name_hi', s.name_hi, 'role', s.role, 'active', s.active,
    'joined', s.user_id is not null, 'second_step', exists (select 1 from auth.mfa_factors f where f.user_id = s.user_id and f.status::text = 'verified'),
    'last_sign_in', (select u.last_sign_in_at from auth.users u where u.id = s.user_id)) order by s.created_at) from news.staff s), '[]');
end $$;

create function news.staff_invite(p_email text, p_name text, p_role news.role) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_me news.staff := news.me_fresh('owner'); s news.staff;
begin
  select * into s from news.staff where email = lower(btrim(p_email)) for update;
  if s.user_id is not null then raise exception 'This person already has an account. Reset it first' using errcode = '22023'; end if;
  if s.id is null then
    insert into news.staff (email, name_en, role) values (lower(btrim(p_email)), news.clean(p_name), p_role) returning * into s;
  else
    update news.staff set name_en = news.clean(p_name), role = p_role, active = true where id = s.id;
  end if;
  perform news.log(v_me.id, v_me.name_en, 'staff.invited', s.email, jsonb_build_object('role', p_role));
  return jsonb_build_object('token', news.new_invite(s.id), 'email', s.email);
end $$;

create function news.staff_set(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_me news.staff := news.me_fresh('owner'); s news.staff; v_user uuid;
begin
  lock table news.staff in share row exclusive mode;
  select * into s from news.staff where id = p_id;
  if s.id is null then raise exception 'Person not found' using errcode = 'P0002'; end if;
  v_user := s.user_id;
  update news.staff set role = coalesce((p ->> 'role')::news.role, role), active = coalesce((p ->> 'active')::boolean, active),
    name_en = coalesce(nullif(news.clean(p ->> 'name_en'), ''), name_en), name_hi = coalesce(news.clean(p ->> 'name_hi'), name_hi) where id = p_id returning * into s;
  if not exists (select 1 from news.staff where role = 'owner' and active and user_id is not null) then
    raise exception 'The site must keep one working owner' using errcode = '22023'; end if;
  if (p ->> 'reset')::boolean then
    if s.id = v_me.id then raise exception 'You cannot reset your own account here' using errcode = '22023'; end if;
    delete from auth.users where id = v_user; update news.staff set user_id = null where id = p_id;
  elsif not s.active and v_user is not null then
    delete from auth.sessions where user_id = v_user;
  end if;
  perform news.log(v_me.id, v_me.name_en, 'staff.changed', s.email, p);
end $$;

-- ---------------------------------------------------------------- settings, audit, backup

create function news.settings_save(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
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
  update news.settings set data = v_out, updated_at = now();
  perform news.log(v_me.id, v_me.name_en, 'settings.changed', '', jsonb_build_object('fields', (select jsonb_agg(x) from jsonb_object_keys(p) x)));
  return v_out;
end $$;

create function news.section_save(p_slug text, p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_me news.staff := news.me('owner');
begin
  insert into news.sections (slug, name_hi, name_en, position, active)
  values (p_slug, news.clean(p ->> 'name_hi'), news.clean(p ->> 'name_en'), coalesce((p ->> 'position')::int, 50), coalesce((p ->> 'active')::boolean, true))
  on conflict (slug) do update set name_hi = excluded.name_hi, name_en = excluded.name_en, position = excluded.position, active = excluded.active;
  perform news.log(v_me.id, v_me.name_en, 'section.saved', p_slug, p);
end $$;

create function news.audit_list(p_before bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform news.me('owner');
  return coalesce((select jsonb_agg(t) from (select id, at, actor_name, action, target, detail from news.audit where p_before is null or id < p_before order by id desc limit 100) t), '[]');
end $$;

create function news.audit_check() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_bad bigint; v_n bigint;
begin
  perform news.me('owner');
  select count(*), min(id) filter (where not ok) into v_n, v_bad from (
    select id, a.hash = news.audit_hash(a.prev_hash, a.at, a.actor, a.actor_name, a.action, a.target, a.detail)
      and a.prev_hash is not distinct from lag(a.hash) over (order by a.id) as ok from news.audit a) t;
  return jsonb_build_object('entries', v_n, 'first_bad', v_bad);
end $$;

create function news.backup_make() returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_me news.staff := news.me_fresh('owner'); v jsonb;
begin
  perform news.log(v_me.id, v_me.name_en, 'backup.downloaded');
  select jsonb_build_object('format', 'kisan-store-news-backup/1', 'made_at', now(),
    'settings', (select data from news.settings),
    'staff', (select coalesce(jsonb_agg(to_jsonb(s) - 'user_id'), '[]') from news.staff s),
    'sections', (select coalesce(jsonb_agg(to_jsonb(s)), '[]') from news.sections s),
    'media', (select coalesce(jsonb_agg(to_jsonb(m)), '[]') from news.media m),
    'articles', (select coalesce(jsonb_agg(to_jsonb(a)), '[]') from news.articles a),
    'publications', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from news.publications p),
    'revisions', (select coalesce(jsonb_agg(to_jsonb(r) order by r.id), '[]') from news.revisions r),
    'audit', (select coalesce(jsonb_agg(to_jsonb(a) order by a.id), '[]') from news.audit a)) into v;
  return v;
end $$;

-- Restores into an empty newsroom only, so it can never overwrite live work.
-- Not reachable from the web. People get their records back but must be invited again, because a backup holds no passwords.
create function news.backup_restore(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if p ->> 'format' <> 'kisan-store-news-backup/1' then raise exception 'This is not a backup of this site' using errcode = '22023'; end if;
  if exists (select 1 from news.articles) or exists (select 1 from news.media) then raise exception 'Restore needs an empty newsroom' using errcode = '22023'; end if;
  update news.settings set data = data || (p -> 'settings'), updated_at = now();
  insert into news.staff select r.* from jsonb_populate_recordset(null::news.staff, p -> 'staff') r on conflict do nothing;
  insert into news.sections select r.* from jsonb_populate_recordset(null::news.sections, p -> 'sections') r
    on conflict (slug) do update set name_hi = excluded.name_hi, name_en = excluded.name_en, position = excluded.position, active = excluded.active;
  insert into news.media select r.* from jsonb_populate_recordset(null::news.media, p -> 'media') r;
  insert into news.articles select r.* from jsonb_populate_recordset(null::news.articles, p -> 'articles') r;
  insert into news.publications select r.* from jsonb_populate_recordset(null::news.publications, p -> 'publications') r;
  insert into news.revisions (article_id, version, action, snapshot, actor, at)
    select r.article_id, r.version, r.action, r.snapshot, r.actor, r.at from jsonb_populate_recordset(null::news.revisions, p -> 'revisions') r order by r.id;
  perform news.log(null, 'database owner', 'backup.restored', '', jsonb_build_object('made_at', p -> 'made_at', 'old_audit_entries', jsonb_array_length(p -> 'audit')));
  return jsonb_build_object('stories', jsonb_array_length(p -> 'articles'), 'pictures', jsonb_array_length(p -> 'media'));
end $$;

-- ---------------------------------------------------------------- the public feed

create function news.feed_version() returns text language sql stable security definer set search_path = '' as $$
  select md5(coalesce((select string_agg(article_id::text || updated_at::text, ',' order by article_id) from news.publications where withdrawn_at is null and publish_at <= now()), '')
    || (select updated_at::text from news.settings) || (select string_agg(s::text, ',' order by slug) from news.sections s))
$$;

create function news.feed() returns jsonb language sql stable security definer set search_path = '' as $$
  with live as (select * from news.publications where withdrawn_at is null and publish_at <= now())
  select jsonb_build_object('version', news.feed_version(), 'settings', (select data from news.settings),
    'sections', (select jsonb_agg(jsonb_build_object('slug', slug, 'name_hi', name_hi, 'name_en', name_en) order by position) from news.sections where active),
    'articles', coalesce((select jsonb_agg(snapshot || jsonb_build_object('published_at', first_published_at, 'updated_at', greatest(updated_at, publish_at), 'correction_hi', correction_hi, 'correction_en', correction_en) order by publish_at desc) from live), '[]'),
    'media', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'width', width, 'height', height, 'alt_hi', alt_hi, 'alt_en', alt_en, 'credit', credit, 'rights', rights, 'source_url', source_url))
      from news.media where id in (select unnest(news.media_ids(snapshot)) from live)), '[]'))
$$;

create function news.whoami() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s news.staff;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  select * into s from news.staff where user_id = auth.uid() and active;
  if s.id is null then raise exception 'This account has no access' using errcode = '42501'; end if;
  if coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then return jsonb_build_object('step', 'second'); end if;
  s := news.me();
  return jsonb_build_object('step', 'in', 'name', s.name_en, 'email', s.email, 'role', s.role);
end $$;

create function news.signed_in() returns void language plpgsql security definer set search_path = '' as $$
declare s news.staff := news.me();
begin perform news.log(s.id, s.name_en, 'signed.in', s.email); end $$;

create function news.settings_get() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform news.me();
  return jsonb_build_object('settings', (select data from news.settings),
    'sections', (select jsonb_agg(to_jsonb(s) order by position) from news.sections s),
    'last_backup', (select max(at) from news.audit where action = 'backup.downloaded'));
end $$;

-- ---------------------------------------------------------------- the only doors in (schema public)

create function public.nr_whoami() returns jsonb language sql stable security invoker set search_path = '' as $$ select news.whoami() $$;
create function public.nr_signed_in() returns void language sql security invoker set search_path = '' as $$ select news.signed_in() $$;
create function public.nr_article_save(p_id uuid, p_version int, p jsonb) returns jsonb language sql security invoker set search_path = '' as $$ select news.article_save(p_id, p_version, p) $$;
create function public.nr_article_list(p_status text default 'all', p_query text default '', p_before timestamptz default null) returns jsonb language sql security invoker set search_path = '' as $$ select news.article_list(p_status, p_query, p_before) $$;
create function public.nr_article_get(p_id uuid) returns jsonb language sql security invoker set search_path = '' as $$ select news.article_get(p_id) $$;
create function public.nr_article_move(p_id uuid, p_version int, p_to text, p_opts jsonb default '{}') returns jsonb language sql security invoker set search_path = '' as $$ select news.article_move(p_id, p_version, p_to, p_opts) $$;
create function public.nr_revision_get(p_id bigint) returns jsonb language sql security invoker set search_path = '' as $$ select news.revision_get(p_id) $$;
create function public.nr_media_add(p jsonb) returns jsonb language sql security invoker set search_path = '' as $$ select news.media_add(p) $$;
create function public.nr_media_list(p_before timestamptz default null) returns jsonb language sql security invoker set search_path = '' as $$ select news.media_list(p_before) $$;
create function public.nr_media_remove(p_id uuid) returns void language sql security invoker set search_path = '' as $$ select news.media_remove(p_id) $$;
create function public.nr_staff_list() returns jsonb language sql security invoker set search_path = '' as $$ select news.staff_list() $$;
create function public.nr_staff_invite(p_email text, p_name text, p_role text) returns jsonb language sql security invoker set search_path = '' as $$ select news.staff_invite(p_email, p_name, p_role::news.role) $$;
create function public.nr_staff_set(p_id uuid, p jsonb) returns void language sql security invoker set search_path = '' as $$ select news.staff_set(p_id, p) $$;
create function public.nr_settings_get() returns jsonb language sql stable security invoker set search_path = '' as $$ select news.settings_get() $$;
create function public.nr_settings_save(p jsonb) returns jsonb language sql security invoker set search_path = '' as $$ select news.settings_save(p) $$;
create function public.nr_section_save(p_slug text, p jsonb) returns void language sql security invoker set search_path = '' as $$ select news.section_save(p_slug, p) $$;
create function public.nr_audit_list(p_before bigint default null) returns jsonb language sql security invoker set search_path = '' as $$ select news.audit_list(p_before) $$;
create function public.nr_audit_check() returns jsonb language sql security invoker set search_path = '' as $$ select news.audit_check() $$;
create function public.nr_backup_make() returns jsonb language sql security invoker set search_path = '' as $$ select news.backup_make() $$;
create function public.nr_feed() returns jsonb language sql stable security invoker set search_path = '' as $$ select news.feed() $$;
create function public.nr_feed_version() returns text language sql stable security invoker set search_path = '' as $$ select news.feed_version() $$;

-- ---------------------------------------------------------------- privileges: closed, then opened one by one

revoke all on all tables in schema news from public, anon, authenticated, service_role;
revoke all on all sequences in schema news from public, anon, authenticated, service_role;
revoke execute on all functions in schema news from public, anon, authenticated, service_role;
alter default privileges in schema news revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'nr\_%' loop
    execute format('revoke execute on function %s from public, anon, authenticated, service_role', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;
grant execute on function public.nr_feed(), public.nr_feed_version() to anon;

grant usage on schema news to anon, authenticated;
grant execute on function news.feed(), news.feed_version(), news.media_is_public(text) to anon, authenticated;
grant execute on function news.whoami(), news.signed_in(), news.settings_get(), news.is_staff_live(), news.article_save(uuid, int, jsonb), news.article_list(text, text, timestamptz), news.article_get(uuid),
  news.article_move(uuid, int, text, jsonb), news.revision_get(bigint), news.media_add(jsonb), news.media_list(timestamptz), news.media_remove(uuid),
  news.staff_list(), news.staff_invite(text, text, news.role), news.staff_set(uuid, jsonb), news.settings_save(jsonb), news.section_save(text, jsonb), news.audit_list(bigint),
  news.audit_check(), news.backup_make() to authenticated;
grant usage on type news.role to authenticated;

-- ---------------------------------------------------------------- starting data

insert into news.sections (slug, name_hi, name_en, position) values
  ('india', 'देश', 'India', 1), ('business', 'कारोबार', 'Business', 2),
  ('technology', 'टेक्नोलॉजी', 'Technology', 3), ('sports', 'खेल', 'Sports', 4), ('entertainment', 'मनोरंजन', 'Entertainment', 5), ('viral', 'वायरल', 'Viral', 6);

insert into news.settings (data) values (jsonb_build_object(
  'site_name', 'The Kisan Store News', 'tagline_hi', 'ट्रेंडिंग ख़बरें, आसान भाषा में', 'tagline_en', 'Trending news in simple words',
  'publisher_name', '', 'contact_email', '', 'postal_address', '', 'grievance_officer', '', 'grievance_email', '',
  'about_hi', '', 'about_en', ''));
