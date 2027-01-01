-- ============================================================
--  이쓰리그리고유씨 (가족 메신저 PWA) — Supabase 한 번에 설치하기
-- ============================================================
--  사용법: Supabase 대시보드 → 왼쪽 메뉴 SQL Editor → New query →
--          이 파일 전체를 붙여넣고 RUN(▶) 한 번 누르면 끝!
--  (여러 번 실행해도 안전하게 다시 쓸 수 있도록 작성했습니다.)
--
--  보안 안내 (꼭 읽어 주세요)
--  · 이 앱은 가족이 링크 하나로 바로 쓰는 '소규모 가족용 편의 설정'입니다.
--    anon 키는 브라우저에 들어가는 공개 키이고, 아래 RLS 정책은 anon 키를 가진
--    사람이면 누구나 읽고 쓸 수 있게 열어 둡니다. 즉 '입장 코드'는 화면에서
--    아무나 못 들어오게 막는 문지기일 뿐, 서버 차원의 강력한 잠금장치는 아닙니다.
--    → 링크와 anon 키는 가족 밖에 공유하지 말고, 입장 코드는 주기적으로 바꿔 주세요.
--  · 나중에 더 단단한 보안이 필요하면 Supabase Auth(이메일 로그인 등)로 단계적으로
--    옮길 수 있습니다. 맨 아래 '선택: Auth로 업그레이드' 주석을 참고하세요.
-- ============================================================


-- ------------------------------------------------------------
-- 1) 테이블 만들기
-- ------------------------------------------------------------

-- 대화방 (기본 3개 + 앱에서 '+ 방 만들기')
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  emoji text not null default '💬',
  announcement text not null default '',
  created_at timestamptz not null default now()
);

-- 메시지 (텍스트 / 이모티콘 / 사진 / 동영상)
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  sender text not null check (sender in ('엄마', '아빠', '채령', '지원')),
  kind text not null default 'text' check (kind in ('text', 'sticker', 'image', 'video')),
  body text not null default '',
  media_url text,
  media_mime text,
  created_at timestamptz not null default now()
);

create index if not exists messages_room_created_idx
  on public.messages (room_id, created_at);


-- ------------------------------------------------------------
-- 2) RLS(Row Level Security) 정책 — 가족 전용 열린 정책
--    (anon 키 + 앱 입장 코드로 보호하는 소규모 가족용 편의 설정)
-- ------------------------------------------------------------

alter table public.rooms enable row level security;
alter table public.messages enable row level security;

drop policy if exists "family_all_rooms" on public.rooms;
create policy "family_all_rooms"
  on public.rooms
  for all
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "family_all_messages" on public.messages;
create policy "family_all_messages"
  on public.messages
  for all
  to anon, authenticated
  using (true)
  with check (true);

grant usage on schema public to anon, authenticated;
grant all on public.rooms, public.messages to anon, authenticated;


-- ------------------------------------------------------------
-- 3) Realtime 켜기 — 새 메시지·공지·새 방이 실시간으로 반영되게
-- ------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'rooms'
    ) then
      execute 'alter publication supabase_realtime add table public.rooms';
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
    ) then
      execute 'alter publication supabase_realtime add table public.messages';
    end if;
  end if;
end $$;

-- 메시지 삭제(DELETE) 이벤트도 가족 화면에 바로 반영되도록
alter table public.messages replica identity full;


-- ------------------------------------------------------------
-- 4) Storage 버킷 'family-media' 만들기 + 접근 정책
--    사진(최대 15MB) · 동영상(최대 50MB) 저장용
-- ------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit)
values ('family-media', 'family-media', true, 52428800)
on conflict (id) do update
  set public = true,
      file_size_limit = 52428800;

-- 가족 편의용 열린 Storage 정책 (bucket_id = 'family-media' 인 파일만 허용)
drop policy if exists "family_media_select" on storage.objects;
create policy "family_media_select"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'family-media');

drop policy if exists "family_media_insert" on storage.objects;
create policy "family_media_insert"
  on storage.objects
  for insert
  to anon, authenticated
  with check (bucket_id = 'family-media');

drop policy if exists "family_media_delete" on storage.objects;
create policy "family_media_delete"
  on storage.objects
  for delete
  to anon, authenticated
  using (bucket_id = 'family-media');

-- 참고: 위 SQL로 버킷이 만들어지지 않는다면 대시보드에서 직접 만들어도 됩니다.
--   Storage → New bucket → name: family-media → Public bucket: ON → Create
--   그리고 Storage → Policies에서 위와 같은 select/insert/delete 정책을 추가하세요.


-- ------------------------------------------------------------
-- 5) 기본 대화방 3개 + 따뜻한 첫 인사 메시지 심기
--    (방이 하나도 없을 때만, 그리고 각 방에 메시지가 없을 때만 들어갑니다)
-- ------------------------------------------------------------

insert into public.rooms (name, emoji, announcement)
select v.name, v.emoji, v.announcement
from (values
  ('이쓰리그리고유씨', '🏠', '우리 집 공지: 매일 저녁 8시까지 숙제 끝내기! ✏️'),
  ('채령이와 엄마', '🌸', '채령이와 엄마만의 이야기방 💕'),
  ('지원이와 엄마', '⚽', '지원이와 엄마만의 이야기방 ⚽')
) as v(name, emoji, announcement)
where not exists (select 1 from public.rooms);

insert into public.messages (room_id, sender, kind, body)
select
  r.id,
  '엄마',
  'text',
  case r.name
    when '이쓰리그리고유씨' then '우리 가족 메신저가 문을 열었어요! 여기에 사진도 올리고 공지도 붙여 보세요 🏠💚'
    when '채령이와 엄마' then '채령아, 오늘 있었던 재미있는 일 여기에도 적어 줘 💕'
    when '지원이와 엄마' then '지원아, 오늘 맛있게 먹은 것도 여기에 올려 줘 ⚽'
    else '안녕! 여기에 메시지를 남겨 보세요.'
  end
from public.rooms r
where r.name in ('이쓰리그리고유씨', '채령이와 엄마', '지원이와 엄마')
  and not exists (select 1 from public.messages m where m.room_id = r.id);

-- 확인용: 아래 쿼리를 따로 실행해 보면 방 3개가 잘 들어갔는지 볼 수 있어요.
-- select name, emoji, announcement from public.rooms order by created_at;


-- ============================================================
--  선택: 나중에 Supabase Auth(이메일 로그인)로 업그레이드하는 방법
-- ============================================================
--  가족이 4명만 쓰는 지금은 위 설정으로 충분합니다. 하지만 인터넷에 링크가
--  퍼질 수 있는 환경이라면 아래처럼 바꾸면 '로그인한 가족만' 접근하게 됩니다.
--
--  ① Supabase → Authentication → Users → Add user 로 가족 이메일 4개를 만듭니다.
--  ② rooms / messages / storage.objects 정책에서 anon 을 빼고 authenticated 만 남깁니다.
--       drop policy "family_all_messages" on public.messages;
--       create policy "family_only_messages" on public.messages
--         for all to authenticated using (true) with check (true);
--     (rooms, storage.objects 도 같은 방식으로!)
--  ③ 앱에서 로그인 화면을 추가하고 supabase.auth.signInWithPassword()를 쓴 뒤,
--     세션을 유지하도록 createClient 옵션의 auth.persistSession 을 true 로 바꿉니다.
--  ④ 이때는 config.js 의 FAMILY_INVITE_CODE 대신 Supabase Auth가 문지기 역할을 합니다.
-- ============================================================
