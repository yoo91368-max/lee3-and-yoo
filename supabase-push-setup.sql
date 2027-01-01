-- ============================================================
--  이쓰리그리고유씨 (가족 메신저 PWA) — 웹 푸시 알림 업그레이드 SQL
-- ============================================================
--  사용법: Supabase 대시보드 → 왼쪽 메뉴 SQL Editor → New query →
--          이 파일 전체를 붙여넣고 RUN(▶) 한 번 누르면 끝!
--  (여러 번 실행해도 안전합니다. 기존 supabase-setup.sql 뒤에 실행하세요.)
--
--  무엇이 만들어지나요?
--   1) push_subscriptions 테이블 — 가족 각자의 휴대폰·브라우저 알림 구독 정보
--   2) RLS 정책 — 기기는 anon 키로 '자기 구독을 등록/수정/삭제'만 할 수 있고,
--                 다른 가족의 구독 목록(endpoint 등)은 절대 조회(SELECT)할 수 없음
--   3) 기기 등록·해지용 RPC 함수 2개 (register_push_subscription / unregister_push_subscription)
--      → SELECT 권한 없이도 중복 endpoint를 안전하게 upsert/삭제하기 위해 필요
--   4) 안내: messages INSERT → Edge Function send-push 로 보내는 Database Webhook 설정
--
--  ※ 비밀 값(VAPID_PRIVATE_KEY, SERVICE_ROLE_KEY)은 이 파일에도, 앱 코드에도 넣지 않습니다.
--     그 값들은 Supabase Edge Function Secrets 에만 저장합니다.
-- ============================================================


-- ------------------------------------------------------------
-- 1) push_subscriptions 테이블
-- ------------------------------------------------------------
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  sender text not null default '',
  user_agent text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_subscriptions_sender_idx
  on public.push_subscriptions (sender);

alter table public.push_subscriptions enable row level security;

-- ------------------------------------------------------------
-- 2) RLS 정책 — anon은 등록(insert)/갱신(update)/해지(delete)만, SELECT는 불허
--    · SELECT 정책을 만들지 않으면 RLS 기본값이 '모두 거부'라서
--      anon 키로는 누구의 endpoint도 목록으로 읽을 수 없습니다.
--    · UPDATE/DELETE는 PostgreSQL RLS 특성상 SELECT 정책이 없으면 0행에만 적용되므로,
--      실제 등록·해지는 아래 3)의 SECURITY DEFINER 함수로 처리합니다.
--      (아래 insert/update/delete 정책은 직접 호출을 허용하는 최소 정책입니다.)
-- ------------------------------------------------------------
drop policy if exists "push_anon_insert" on public.push_subscriptions;
create policy "push_anon_insert"
  on public.push_subscriptions
  for insert
  to anon, authenticated
  with check (true);

drop policy if exists "push_anon_update" on public.push_subscriptions;
create policy "push_anon_update"
  on public.push_subscriptions
  for update
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "push_anon_delete" on public.push_subscriptions;
create policy "push_anon_delete"
  on public.push_subscriptions
  for delete
  to anon, authenticated
  using (true);

-- SELECT 정책은 의도적으로 만들지 않습니다 (anon SELECT 불가).
-- Edge Function(send-push)은 service_role 키로 RLS를 통과해 전체 구독을 읽습니다.

grant usage on schema public to anon, authenticated;
grant insert, update, delete on public.push_subscriptions to anon, authenticated;
-- 컬럼 단위 SELECT 권한도 주지 않습니다.

-- ------------------------------------------------------------
-- 3) 기기 등록 · 해지 RPC (SECURITY DEFINER)
--    · 같은 endpoint(같은 휴대폰·브라우저)로 다시 켜면 최신 키로 덮어씁니다(upsert).
--    · endpoint는 길고 추측 불가능한 푸시 서비스 주소라, 본인 것만 지정해 지울 수 있습니다.
-- ------------------------------------------------------------
create or replace function public.register_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_sender text default '',
  p_user_agent text default ''
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_endpoint is null or length(trim(p_endpoint)) < 10
     or p_p256dh is null or length(trim(p_p256dh)) < 10
     or p_auth is null or length(trim(p_auth)) < 4 then
    raise exception 'invalid push subscription';
  end if;

  insert into public.push_subscriptions (endpoint, p256dh, auth, sender, user_agent, updated_at)
  values (trim(p_endpoint), trim(p_p256dh), trim(p_auth), coalesce(p_sender, ''), left(coalesce(p_user_agent, ''), 240), now())
  on conflict (endpoint) do update
    set p256dh = excluded.p256dh,
        auth = excluded.auth,
        sender = excluded.sender,
        user_agent = excluded.user_agent,
        updated_at = now();
end;
$$;

create or replace function public.unregister_push_subscription(p_endpoint text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_endpoint is null or length(trim(p_endpoint)) < 10 then
    return;
  end if;
  delete from public.push_subscriptions where endpoint = trim(p_endpoint);
end;
$$;

revoke all on function public.register_push_subscription(text, text, text, text, text) from public;
revoke all on function public.unregister_push_subscription(text) from public;
grant execute on function public.register_push_subscription(text, text, text, text, text) to anon, authenticated;
grant execute on function public.unregister_push_subscription(text) to anon, authenticated;

-- 참고: Edge Function은 service_role 키로 아래처럼 읽습니다.
--   select id, endpoint, p256dh, auth, sender from public.push_subscriptions where sender <> '<보낸 사람>';
-- 만료된 구독(410/404)은 Edge Function이 delete 로 자동 정리합니다.


-- ============================================================
--  4) Database Webhook 설정 (대시보드에서 1분)
-- ============================================================
--  Supabase 대시보드 → Database → Webhooks → Create a new hook
--    · Name          : send-push-on-message
--    · Table         : public.messages
--    · Events        : Insert  (체크)
--    · Type          : Supabase Edge Functions
--    · Edge Function : send-push
--    · Method        : POST
--    · Headers (선택, 권장): x-webhook-secret = <임의의 긴 문자열>
--        → 같은 값을 Edge Function 비밀값 PUSH_WEBHOOK_SECRET 에 넣으면
--          외부에서 함부로 호출하지 못합니다.
--
--  또는 SQL( pg_net )로 직접 걸고 싶다면 아래 주석을 참고하세요.
--  (project ref 와 서비스 키는 대시보드 값으로 바꿔 넣습니다. 이 파일에는 비밀 값 금지)
--
--  create extension if not exists pg_net;
--  create or replace function public.notify_send_push()
--  returns trigger language plpgsql security definer as $$
--  begin
--    perform net.http_post(
--      url := 'https://<PROJECT_REF>.supabase.co/functions/v1/send-push',
--      headers := jsonb_build_object(
--        'Content-Type', 'application/json',
--        'x-webhook-secret', '<PUSH_WEBHOOK_SECRET>'
--      ),
--      body := jsonb_build_object('type', 'INSERT', 'table', 'messages', 'schema', 'public', 'record', to_jsonb(NEW), 'old_record', null)
--    );
--    return NEW;
--  end $$;
--  drop trigger if exists on_message_insert_send_push on public.messages;
--  create trigger on_message_insert_send_push
--    after insert on public.messages
--    for each row execute function public.notify_send_push();

-- ------------------------------------------------------------
-- 확인용 쿼리 (직접 실행해 보세요)
-- ------------------------------------------------------------
-- select count(*) as 구독수 from public.push_subscriptions;
