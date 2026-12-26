-- Newsroom database.
--
-- Rule 1: every table lives in schema "news", which the web API does not expose,
--         and no web role (anon, authenticated) holds any table privilege.
-- Rule 2: the only way in is the short list of functions in schema "public".
--         Each one checks who is calling before it does anything.
-- Rule 3: a caller counts as staff only with a live session, a second-step
--         (TOTP) sign-in, and an active staff record.

create schema news;
revoke all on schema news from public;

create type news.role as enum ('writer', 'editor', 'owner');
create type news.status as enum ('draft', 'review', 'scheduled', 'published', 'unpublished');
create type news.rights as enum ('own', 'permission', 'press_release', 'creative_commons', 'public_domain');

-- ---------------------------------------------------------------- tables

create table news.staff (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete set null deferrable initially deferred,
  email text not null unique check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 254),
  name_en text not null check (length(name_en) between 1 and 80),
  name_hi text not null default '' check (length(name_hi) <= 80),
  role news.role not null default 'writer',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table news.invites (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references news.staff (id) on delete cascade,
  token_hash bytea not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table news.sections (
  slug text primary key check (slug ~ '^[a-z][a-z0-9-]{1,30}$'),
  name_hi text not null check (length(name_hi) between 1 and 40),
  name_en text not null check (length(name_en) between 1 and 40),
  position int not null default 0,
  active boolean not null default true
);

create table news.media (
  id uuid primary key,
  width int not null check (width between 200 and 1600),
  height int not null check (height between 100 and 4000),
  bytes int not null check (bytes between 1 and 3145728),
  alt_hi text not null default '' check (length(alt_hi) <= 300),
  alt_en text not null default '' check (length(alt_en) <= 300),
  credit text not null check (length(credit) between 1 and 160),
  rights news.rights not null,
  source_url text not null default '' check (source_url = '' or (source_url ~ '^https?://[^\s"<>]+$' and length(source_url) <= 500)),
  uploaded_by uuid references news.staff (id),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (alt_hi <> '' or alt_en <> ''),
  check (rights not in ('creative_commons', 'public_domain') or source_url <> '')
);

create table news.articles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) between 3 and 90),
  section text not null references news.sections (slug),
  status news.status not null default 'draft',
  title_hi text not null default '' check (length(title_hi) <= 200),
  title_en text not null default '' check (length(title_en) <= 200),
  summary_hi text not null default '' check (length(summary_hi) <= 400),
  summary_en text not null default '' check (length(summary_en) <= 400),
  body_hi text not null default '' check (length(body_hi) <= 60000),
  body_en text not null default '' check (length(body_en) <= 60000),
  hero uuid references news.media (id),
  tags text[] not null default '{}' check (cardinality(tags) <= 8),
  sources jsonb not null default '[]',
  breaking boolean not null default false,
  is_sample boolean not null default false,
  review_note text not null default '' check (length(review_note) <= 1000),
  version int not null default 1,
  created_by uuid references news.staff (id),
  updated_by uuid references news.staff (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on news.articles (updated_at desc);
create index on news.articles (created_by);

-- What readers see. A frozen copy, so editing a live story changes nothing
-- in public until an editor publishes again.
create table news.publications (
  article_id uuid primary key references news.articles (id),
  slug text not null unique,
  snapshot jsonb not null,
  publish_at timestamptz not null,
  first_published_at timestamptz not null,
  updated_at timestamptz not null default now(),
  published_by uuid references news.staff (id),
  correction_hi text not null default '' check (length(correction_hi) <= 500),
  correction_en text not null default '' check (length(correction_en) <= 500),
  withdrawn_at timestamptz,
  withdrawn_reason text not null default ''
);
create index on news.publications (publish_at desc);

create table news.revisions (
  id bigint generated always as identity primary key,
  article_id uuid not null references news.articles (id),
  version int not null,
  action text not null,
  snapshot jsonb not null,
  actor uuid references news.staff (id),
  at timestamptz not null default now()
);
create index on news.revisions (article_id, id desc);

create table news.settings (
  only_row boolean primary key default true check (only_row),
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- Every admin action. Rows are chained by hash, so a changed or missing row shows.
create table news.audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default clock_timestamp(),
  actor uuid,
  actor_name text not null,
  action text not null,
  target text not null default '',
  detail jsonb not null default '{}',
  prev_hash bytea,
  hash bytea not null
);

alter table news.staff enable row level security;
alter table news.invites enable row level security;
alter table news.sections enable row level security;
alter table news.media enable row level security;
alter table news.articles enable row level security;
alter table news.publications enable row level security;
alter table news.revisions enable row level security;
alter table news.settings enable row level security;
alter table news.audit enable row level security;

-- ---------------------------------------------------------------- audit log

create function news.audit_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'The audit log can only be added to' using errcode = '42501';
end $$;
create trigger audit_no_change before update or delete on news.audit for each row execute function news.audit_guard();
create trigger audit_no_truncate before truncate on news.audit for each statement execute function news.audit_guard();
create trigger revisions_no_change before update or delete on news.revisions for each row execute function news.audit_guard();
create trigger revisions_no_truncate before truncate on news.revisions for each statement execute function news.audit_guard();

create function news.audit_hash(p_prev bytea, p_at timestamptz, p_actor uuid, p_name text, p_action text, p_target text, p_detail jsonb)
returns bytea language sql immutable set search_path = '' as $$
  select extensions.digest(
    coalesce(encode(p_prev, 'hex'), '') || '|' || extract(epoch from p_at)::text || '|' ||
    jsonb_build_array(p_actor, p_name, p_action, p_target, p_detail)::text, 'sha256')
$$;

create function news.log(p_actor uuid, p_name text, p_action text, p_target text default '', p_detail jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
declare v_prev bytea; v_at timestamptz;
begin
  perform pg_advisory_xact_lock(8264001);
  select a.hash into v_prev from news.audit a order by a.id desc limit 1;
  v_at := clock_timestamp();
  insert into news.audit (at, actor, actor_name, action, target, detail, prev_hash, hash)
  values (v_at, p_actor, p_name, p_action, p_target, p_detail, v_prev,
          news.audit_hash(v_prev, v_at, p_actor, p_name, p_action, p_target, p_detail));
end $$;

-- ---------------------------------------------------------------- who is calling

-- The caller's staff record, or an error. Checks, in the database:
-- signed in, second step done, session still open and under 12 hours old, staff record active.
create function news.me(p_min news.role default 'writer') returns news.staff
language plpgsql stable security definer set search_path = '' as $$
declare v news.staff; v_jwt jsonb := auth.jwt();
begin
  if auth.uid() is null or coalesce(v_jwt ->> 'aal', '') <> 'aal2' then
    raise exception 'Sign in with your second step first' using errcode = '42501';
  end if;
  if not exists (
    select 1 from auth.sessions s
    where s.id = (v_jwt ->> 'session_id')::uuid and s.user_id = auth.uid()
      and s.aal::text = 'aal2' and s.created_at > now() - interval '12 hours'
  ) then
    raise exception 'This session has ended. Sign in again' using errcode = '42501';
  end if;
  select * into v from news.staff where user_id = auth.uid() and active;
  if v.id is null then
    raise exception 'This account has no access' using errcode = '42501';
  end if;
  if v.role < p_min then
    raise exception 'Your role does not allow this' using errcode = '42501';
  end if;
  return v;
end $$;

-- For the most dangerous steps: the second-step code must have been typed in the last 10 minutes.
create function news.me_fresh(p_min news.role) returns news.staff
language plpgsql stable security definer set search_path = '' as $$
declare v news.staff := news.me(p_min); v_at numeric;
begin
  select max((e ->> 'timestamp')::numeric) into v_at
  from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) e where e ->> 'method' = 'totp';
  if v_at is null or v_at < extract(epoch from now()) - 600 then
    raise exception 'FRESH_CODE_NEEDED' using errcode = '42501';
  end if;
  return v;
end $$;

-- ---------------------------------------------------------------- no open sign-up

-- An account can be created only with an unused, unexpired invite for that exact email.
-- This holds even if sign-up is left on in the Supabase dashboard.
create function news.guard_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_token text := new.raw_user_meta_data ->> 'invite'; v_invite news.invites; v_staff news.staff;
begin
  if v_token is null or length(v_token) < 40 or new.email is null then
    raise exception 'Sign-up is closed' using errcode = '42501';
  end if;
  select i.* into v_invite from news.invites i
  where i.token_hash = extensions.digest(v_token, 'sha256') and i.used_at is null and i.expires_at > now() for update;
  if v_invite.id is null then raise exception 'Sign-up is closed' using errcode = '42501'; end if;
  select s.* into v_staff from news.staff s
  where s.id = v_invite.staff_id and s.email = lower(new.email) and s.active and s.user_id is null for update;
  if v_staff.id is null then raise exception 'Sign-up is closed' using errcode = '42501'; end if;
  update news.invites set used_at = now() where id = v_invite.id;
  update news.staff set user_id = new.id where id = v_staff.id;
  new.raw_user_meta_data := (new.raw_user_meta_data - 'invite');
  perform news.log(v_staff.id, v_staff.name_en, 'account.created', v_staff.email);
  return new;
end $$;
create trigger news_guard_new_user before insert on auth.users for each row execute function news.guard_new_user();

create function news.guard_user_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is distinct from old.email or new.phone is distinct from old.phone or coalesce(new.email_change, '') <> '' then
    raise exception 'The sign-in address cannot be changed here' using errcode = '42501';
  end if;
  if new.raw_user_meta_data ? 'invite' then new.raw_user_meta_data := new.raw_user_meta_data - 'invite'; end if;
  return new;
end $$;
create trigger news_guard_user_change before update on auth.users for each row execute function news.guard_user_change();

