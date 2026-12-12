-- ============================================================================
--  다미 앨범 · 가족 공유 DB 설정 (Supabase)   v1.0
-- ----------------------------------------------------------------------------
--  쓰는 법
--   1) Supabase 대시보드 → 프로젝트(rqfazwivtimpuiggmp) 재개(Resume)
--   2) 왼쪽 메뉴 SQL Editor → New query
--   3) 이 파일 전체를 붙여넣고 RUN 한 번
--   4) 앱(설정 → 공유 서버 상태)에서 "지금 확인" → 🟢 가족과 공유 중 으로 바뀝니다
--
--  · 기존 아성길(aseonggil) 표는 건드리지 않고 album_* 표만 새로 만듭니다.
--  · 사진은 Storage 버킷 album-photos 에 들어갑니다.
--  · 여러 번 실행해도 안전합니다(if not exists / create or replace / drop policy if exists).
--  · 부부 코드 기본값은 1004 입니다. 앱 설정에서 바꿀 수 있습니다.
-- ============================================================================

-- 0) 설정 표 (부부 코드 보관, 앱에서는 직접 읽을 수 없음)
create table if not exists public.album_config (
  key   text primary key,
  value text not null
);
alter table public.album_config enable row level security;
grant usage on schema public to anon, authenticated;
revoke all on public.album_config from anon, authenticated;

insert into public.album_config (key, value)
values ('couple_code', '1004')
on conflict (key) do nothing;

-- 1) 표
create table if not exists public.album_posts (
  id          uuid primary key default gen_random_uuid(),
  taken_on    date not null default current_date,
  memo        text not null default '',
  visibility  text not null default 'family' check (visibility in ('family','couple')),
  author      text not null default '',
  likes       integer not null default 0,
  delete_pin  text,
  created_at  timestamptz not null default now()
);
create index if not exists album_posts_taken_on_idx on public.album_posts (taken_on desc, created_at desc);

create table if not exists public.album_photos (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.album_posts(id) on delete cascade,
  path       text not null,
  sort       integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists album_photos_post_idx on public.album_photos (post_id, sort);

create table if not exists public.album_comments (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.album_posts(id) on delete cascade,
  author     text not null default '',
  body       text not null,
  created_at timestamptz not null default now()
);
create index if not exists album_comments_post_idx on public.album_comments (post_id, created_at);

-- 2) 부부 코드 확인 함수 (값은 서버 안에서만 비교)
create or replace function public.album_couple_code()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select value from public.album_config where key = 'couple_code'), '1004');
$$;

create or replace function public.check_album_couple_code(p_code text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(p_code, '') <> '' and p_code = public.album_couple_code();
$$;

create or replace function public.set_album_couple_code(p_old text, p_new text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.album_couple_code() <> coalesce(p_old, '') then
    raise exception '지금 쓰는 부부 코드가 맞지 않아요';
  end if;
  if coalesce(p_new, '') !~ '^[0-9]{4,8}$' then
    raise exception '새 코드는 4~8자리 숫자로 정해 주세요';
  end if;
  insert into public.album_config (key, value) values ('couple_code', p_new)
  on conflict (key) do update set value = excluded.value;
  return true;
end;
$$;

-- 3) 앨범 읽기 (부부만 글은 부부 코드를 넘겼을 때만 함께 돌려줍니다)
create or replace function public.album_feed(p_couple_code text default null)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(row_to_json(t) order by t.taken_on desc, t.created_at desc), '[]'::jsonb)
  from (
    select p.id,
           p.taken_on,
           p.memo,
           p.visibility,
           p.author,
           p.likes,
           p.created_at,
           coalesce((
             select jsonb_agg(jsonb_build_object('id', ph.id, 'path', ph.path, 'sort', ph.sort) order by ph.sort, ph.created_at)
             from public.album_photos ph where ph.post_id = p.id
           ), '[]'::jsonb) as photos,
           coalesce((
             select jsonb_agg(jsonb_build_object('id', c.id, 'author', c.author, 'body', c.body, 'created_at', c.created_at) order by c.created_at)
             from public.album_comments c where c.post_id = p.id
           ), '[]'::jsonb) as comments
    from public.album_posts p
    where p.visibility = 'family'
       or (coalesce(p_couple_code, '') <> '' and p_couple_code = public.album_couple_code())
  ) t;
$$;

-- 4) 새 글 올리기 (사진은 미리 Storage에 올린 뒤 경로만 넘깁니다)
create or replace function public.create_album_post(
  p_taken_on   date,
  p_memo       text,
  p_visibility text,
  p_author     text,
  p_pin        text,
  p_photos     jsonb,
  p_id         uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
  vis    text;
  result jsonb;
begin
  vis := case when p_visibility = 'couple' then 'couple' else 'family' end;
  new_id := coalesce(p_id, gen_random_uuid());

  -- 같은 id로 다시 부르면(전송 재시도) 한 번만 남도록
  insert into public.album_posts (id, taken_on, memo, visibility, author, delete_pin)
  values (
    new_id,
    coalesce(p_taken_on, current_date),
    coalesce(p_memo, ''),
    vis,
    coalesce(p_author, ''),
    nullif(coalesce(p_pin, ''), '')
  )
  on conflict (id) do nothing;

  delete from public.album_photos where post_id = new_id;

  insert into public.album_photos (post_id, path, sort)
  select new_id,
         t.value->>'path',
         coalesce((t.value->>'sort')::int, (t.ordinality - 1)::int)
  from jsonb_array_elements(coalesce(p_photos, '[]'::jsonb)) with ordinality as t(value, ordinality)
  where coalesce(t.value->>'path', '') <> '';

  select (to_jsonb(p) - 'delete_pin')
         || jsonb_build_object('photos', coalesce((
              select jsonb_agg(jsonb_build_object('id', ph.id, 'path', ph.path, 'sort', ph.sort) order by ph.sort, ph.created_at)
              from public.album_photos ph where ph.post_id = new_id
            ), '[]'::jsonb))
         || jsonb_build_object('comments', '[]'::jsonb)
    into result
  from public.album_posts p
  where p.id = new_id;

  return result;
end;
$$;

-- 5) 수정 (메모·날짜·공개 범위) — 4자리 비밀번호 또는 작성자 이름
create or replace function public.update_album_post(
  p_id         uuid,
  p_pin        text default null,
  p_author     text default null,
  p_memo       text default null,
  p_visibility text default null,
  p_taken_on   date default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  cur public.album_posts;
begin
  select * into cur from public.album_posts where id = p_id;
  if not found then
    raise exception '글을 찾지 못했어요';
  end if;

  if not (
       coalesce(cur.delete_pin, '') = ''
    or (coalesce(cur.delete_pin, '') <> '' and coalesce(p_pin, '') = cur.delete_pin)
    or (coalesce(p_author, '') <> '' and p_author = cur.author)
  ) then
    raise exception '수정할 수 있는 사람이 아니에요 (비밀번호 확인)';
  end if;

  update public.album_posts
     set memo       = coalesce(p_memo, memo),
         taken_on   = coalesce(p_taken_on, taken_on),
         visibility = case when p_visibility in ('family','couple') then p_visibility else visibility end
   where id = p_id;
  return true;
end;
$$;

-- 6) 삭제 — 4자리 비밀번호 또는 작성자 이름 (사진 파일도 함께 지움)
create or replace function public.delete_album_post(
  p_id     uuid,
  p_pin    text default null,
  p_author text default null
)
returns boolean
language plpgsql
security definer
set search_path = public, storage
as $$
declare
  cur public.album_posts;
begin
  select * into cur from public.album_posts where id = p_id;
  if not found then
    return true;
  end if;

  if not (
       coalesce(cur.delete_pin, '') = ''
    or (coalesce(cur.delete_pin, '') <> '' and coalesce(p_pin, '') = cur.delete_pin)
    or (coalesce(p_author, '') <> '' and p_author = cur.author)
  ) then
    raise exception '지울 수 있는 사람이 아니에요 (비밀번호 확인)';
  end if;

  begin
    delete from storage.objects
     where bucket_id = 'album-photos'
       and (name = p_id::text or name like p_id::text || '/%');
  exception when others then
    null;  -- 저장소 정리는 실패해도 기록은 지운다
  end;

  delete from public.album_posts where id = p_id;
  return true;
end;
$$;

-- 7) 하트
create or replace function public.like_album_post(p_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  update public.album_posts set likes = likes + 1 where id = p_id returning likes into n;
  return coalesce(n, 0);
end;
$$;

-- 8) 댓글
create or replace function public.create_album_comment(p_post_id uuid, p_author text, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  row public.album_comments;
begin
  if coalesce(trim(p_body), '') = '' then
    raise exception '댓글 내용이 비어 있어요';
  end if;
  insert into public.album_comments (post_id, author, body)
  values (p_post_id, coalesce(p_author, ''), left(trim(p_body), 500))
  returning * into row;
  return jsonb_build_object('id', row.id, 'post_id', row.post_id, 'author', row.author,
                            'body', row.body, 'created_at', row.created_at);
end;
$$;

create or replace function public.delete_album_comment(p_id uuid, p_author text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  cur public.album_comments;
begin
  select * into cur from public.album_comments where id = p_id;
  if not found then
    return true;
  end if;
  if coalesce(p_author, '') <> cur.author then
    raise exception '내가 쓴 댓글만 지울 수 있어요';
  end if;
  delete from public.album_comments where id = p_id;
  return true;
end;
$$;

-- 9) 접근 권한: 표는 읽기만, 쓰기는 위 함수로만
alter table public.album_posts    enable row level security;
alter table public.album_photos   enable row level security;
alter table public.album_comments enable row level security;

revoke all on public.album_posts    from anon, authenticated;
revoke all on public.album_photos   from anon, authenticated;
revoke all on public.album_comments from anon, authenticated;
grant select on public.album_posts    to anon, authenticated;
grant select on public.album_photos   to anon, authenticated;
grant select on public.album_comments to anon, authenticated;

drop policy if exists album_posts_read on public.album_posts;
create policy album_posts_read on public.album_posts
  for select to anon, authenticated
  using (visibility = 'family');

drop policy if exists album_photos_read on public.album_photos;
create policy album_photos_read on public.album_photos
  for select to anon, authenticated
  using (exists (select 1 from public.album_posts p where p.id = album_photos.post_id));

drop policy if exists album_comments_read on public.album_comments;
create policy album_comments_read on public.album_comments
  for select to anon, authenticated
  using (exists (select 1 from public.album_posts p where p.id = album_comments.post_id));

revoke all on function public.album_couple_code() from public, anon, authenticated;
grant execute on function public.check_album_couple_code(text) to anon, authenticated;
grant execute on function public.set_album_couple_code(text, text) to anon, authenticated;
grant execute on function public.album_feed(text) to anon, authenticated;
grant execute on function public.create_album_post(date, text, text, text, text, jsonb, uuid) to anon, authenticated;
grant execute on function public.update_album_post(uuid, text, text, text, text, date) to anon, authenticated;
grant execute on function public.delete_album_post(uuid, text, text) to anon, authenticated;
grant execute on function public.like_album_post(uuid) to anon, authenticated;
grant execute on function public.create_album_comment(uuid, text, text) to anon, authenticated;
grant execute on function public.delete_album_comment(uuid, text) to anon, authenticated;

-- 10) 사진 저장소 (공개 버킷 · 올리기/지우기 허용)
insert into storage.buckets (id, name, public)
values ('album-photos', 'album-photos', true)
on conflict (id) do update set public = true;

drop policy if exists album_photos_storage_read on storage.objects;
create policy album_photos_storage_read on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'album-photos');

drop policy if exists album_photos_storage_insert on storage.objects;
create policy album_photos_storage_insert on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'album-photos');

drop policy if exists album_photos_storage_update on storage.objects;
create policy album_photos_storage_update on storage.objects
  for update to anon, authenticated
  using (bucket_id = 'album-photos')
  with check (bucket_id = 'album-photos');

drop policy if exists album_photos_storage_delete on storage.objects;
create policy album_photos_storage_delete on storage.objects
  for delete to anon, authenticated
  using (bucket_id = 'album-photos');

-- 11) 스키마 새로고침 + 결과 확인
notify pgrst, 'reload schema';

select
  '다미 앨범 설정 완료' as 결과,
  (select count(*) from storage.buckets where id = 'album-photos') as 사진버킷,
  (select count(*) from public.album_posts)    as 글수,
  (select count(*) from public.album_photos)   as 사진수,
  (select count(*) from public.album_comments) as 댓글수,
  (select value from public.album_config where key = 'couple_code') as 부부코드;
