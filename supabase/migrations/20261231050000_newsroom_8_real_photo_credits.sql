-- Allow the AI desk to attach real licensed photographs with proper credits and source URLs.
-- Omitting credit/rights/source_url preserves the existing ai_generated default for backwards compatibility.

create or replace function news.desk_picture(p_key text, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := (p ->> 'id')::uuid;
  v_rights text := coalesce(nullif(p ->> 'rights', ''), 'ai_generated');
  v_credit text := coalesce(nullif(left(news.clean(p ->> 'credit'), 160), ''), 'TKS News');
  v_source text := coalesce(left(news.clean(p ->> 'source_url'), 500), '');
begin
  perform news.desk_door(p_key);
  if p ->> 'width' is null then
    delete from news.desk_uploads where at < now() - interval '1 day';
    insert into news.desk_uploads default values returning id into v_id;
    return v_id;
  end if;
  if v_rights not in ('own', 'permission', 'press_release', 'creative_commons', 'public_domain', 'ai_generated') then
    raise exception 'Unknown picture rights: %', left(v_rights, 40) using errcode = '22023';
  end if;
  if v_source <> '' and v_source !~ '^https?://[^\s"<>]+$' then
    raise exception 'Picture source URL must be an http or https address' using errcode = '22023';
  end if;
  if v_rights in ('creative_commons', 'public_domain') and v_source = '' then
    raise exception 'Licensed or public domain photos require a source URL' using errcode = '22023';
  end if;
  if not exists (select 1 from news.desk_uploads where id = v_id) or
    (select count(*) from storage.objects o where o.bucket_id = 'news-media' and o.name in (v_id || '/1600.jpg', v_id || '/800.jpg')) <> 2 then
    raise exception 'The picture did not finish uploading' using errcode = '22023';
  end if;
  insert into news.media (id, width, height, bytes, alt_hi, alt_en, credit, rights, source_url)
  values (v_id, (p ->> 'width')::int, (p ->> 'height')::int, (p ->> 'bytes')::int,
          news.clean(p ->> 'alt_hi'), news.clean(p ->> 'alt_en'), v_credit, v_rights::news.rights, v_source);
  return v_id;
end $$;
