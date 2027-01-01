// 이쓰리그리고유씨 — Supabase Edge Function: send-push
// ------------------------------------------------------------
// messages 테이블에 새 메시지(INSERT)가 들어오면 Database Webhook이 이 함수를 부릅니다.
// · 보낸 사람(sender)과 다른 사람의 구독(endpoint)에만 암호화된 Web Push 알림을 보냅니다.
// · 보낸 사람 본인에게는 절대 알림을 보내지 않습니다.
// · 만료된 구독(404 / 410)은 push_subscriptions 에서 자동으로 지웁니다.
//
// 필요한 Edge Function Secrets (Supabase 대시보드 → Edge Functions → Secrets):
//   VAPID_PUBLIC_KEY   : config.js 의 VAPID_PUBLIC_KEY 와 같은 공개 키
//   VAPID_PRIVATE_KEY  : 짝이 되는 비밀 키 (절대 코드/깃헙에 넣지 않음)
//   VAPID_SUBJECT      : mailto:admin@lee3yoo.local
//   SUPABASE_SERVICE_ROLE_KEY : Supabase가 자동 주입(또는 직접 설정)
//   PUSH_WEBHOOK_SECRET (권장) : Webhook 헤더 x-webhook-secret 값과 같게
//
// 배포 예시:
//   supabase functions deploy send-push --no-verify-jwt --project-ref jxzoitrkouhtttcbqwwv
//   supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:admin@lee3yoo.local PUSH_WEBHOOK_SECRET=... --project-ref jxzoitrkouhtttcbqwwv

import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-webhook-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type MessageRecord = {
  id?: string;
  room_id?: string;
  sender?: string;
  kind?: string;
  body?: string;
  created_at?: string;
};

type WebhookBody = {
  type?: string;
  table?: string;
  schema?: string;
  record?: MessageRecord;
  old_record?: MessageRecord | null;
};

type PushSubRow = {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  sender: string;
};

const STICKER_LABELS: Record<string, string> = {
  love: "사랑해",
  arrived: "도착했어!",
  cheer: "화이팅!",
  hungry: "배고파요",
  done: "숙제 끝!",
  thanks: "고마워",
  good: "최고야!",
  wait: "잠깐만!",
  laugh: "하하하",
  care: "조심해!",
  sleep: "굿나잇",
  stamp: "참 잘했어요",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
  });
}

function renderBody(record: MessageRecord): string {
  const sender = String(record.sender || "가족");
  const kind = String(record.kind || "text");
  if (kind === "sticker") {
    const label = STICKER_LABELS[String(record.body || "")] || "이모티콘";
    return `${sender}님이 '${label}' 이모티콘을 보냈어요`;
  }
  if (kind === "image") return `${sender}님이 사진을 보냈어요 📷`;
  if (kind === "video") return `${sender}님이 동영상을 보냈어요 🎬`;
  const text = String(record.body || "").replace(/\s+/g, " ").trim();
  if (!text) return "새 메시지가 도착했어요";
  return text.length > 180 ? text.slice(0, 177) + "…" : text;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "method not allowed" }, 405);

  // Webhook 비밀값을 설정했다면 헤더가 일치해야만 실행합니다.
  const expectedSecret = Deno.env.get("PUSH_WEBHOOK_SECRET") || "";
  if (expectedSecret) {
    const got = req.headers.get("x-webhook-secret") || "";
    if (got !== expectedSecret) return jsonResponse({ error: "unauthorized" }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const vapidPublic = (Deno.env.get("VAPID_PUBLIC_KEY") || "").trim();
  const vapidPrivate = (Deno.env.get("VAPID_PRIVATE_KEY") || "").trim();
  const vapidSubject = (Deno.env.get("VAPID_SUBJECT") || "mailto:admin@lee3yoo.local").trim();

  if (!supabaseUrl || !serviceKey || !vapidPublic || !vapidPrivate) {
    return jsonResponse(
      {
        error: "missing secrets",
        need: ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"],
      },
      500,
    );
  }

  let body: WebhookBody;
  try {
    body = (await req.json()) as WebhookBody;
  } catch (_e) {
    return jsonResponse({ error: "invalid json" }, 400);
  }

  const record = body && body.record ? body.record : null;
  if (!record || !record.room_id || !record.sender) {
    return jsonResponse({ skipped: true, reason: "no record" }, 200);
  }
  if (body.table && body.table !== "messages") {
    return jsonResponse({ skipped: true, reason: "not messages" }, 200);
  }
  if (body.type && body.type !== "INSERT") {
    return jsonResponse({ skipped: true, reason: "not INSERT" }, 200);
  }

  webpush.setVapidDetails(vapidSubject, vapidPublic, vapidPrivate);

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 알림 제목에 쓸 방 이름을 찾아봅니다. (없으면 앱 이름으로 대신)
  let roomLabel = "이쓰리그리고유씨";
  try {
    const roomRes = await supabase.from("rooms").select("name, emoji").eq("id", record.room_id).maybeSingle();
    if (roomRes && roomRes.data) {
      const r = roomRes.data as { name?: string; emoji?: string };
      roomLabel = `${r.emoji || "💬"} ${r.name || "이쓰리그리고유씨"}`;
    }
  } catch (_e) {
    // 방 이름을 못 읽어도 알림은 그대로 보냅니다.
  }

  // 보낸 사람이 아닌 모든 기기 구독을 가져옵니다. (service_role 키라 RLS 통과)
  const subsRes = await supabase
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth, sender")
    .neq("sender", record.sender);
  if (subsRes.error) {
    return jsonResponse({ error: "failed to load subscriptions", detail: subsRes.error.message }, 500);
  }
  const subs = (subsRes.data || []) as PushSubRow[];
  if (!subs.length) return jsonResponse({ ok: true, sent: 0, reason: "no subscribers" }, 200);

  const notification = {
    title: `${roomLabel} · ${record.sender}`,
    body: renderBody(record),
    icon: "./icons/icon-192.png",
    badge: "./icons/icon-192.png",
    data: { url: `./?room=${record.room_id}`, roomId: record.room_id },
    tag: record.room_id,
  };
  const payload = JSON.stringify(notification);

  let sent = 0;
  const expiredIds: string[] = [];
  const failures: string[] = [];

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload,
          { TTL: 3600, urgency: "high" },
        );
        sent++;
      } catch (err) {
        const e = err as { statusCode?: number; status?: number; body?: string; message?: string };
        const status = Number(e && (e.statusCode || e.status)) || 0;
        if (status === 404 || status === 410) {
          expiredIds.push(sub.id);
        } else {
          failures.push(String(status || (e && e.message) || "unknown"));
        }
      }
    }),
  );

  // 만료된 구독은 자동 정리
  if (expiredIds.length) {
    try {
      await supabase.from("push_subscriptions").delete().in("id", expiredIds);
    } catch (_e) {
      // 정리에 실패해도 알림 결과는 반환합니다.
    }
  }

  return jsonResponse({ ok: true, sent, expired: expiredIds.length, failed: failures.length });
});
