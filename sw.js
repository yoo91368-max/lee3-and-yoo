/*
 * 이쓰리그리고유씨 — Service Worker
 * ------------------------------------------------
 * - 같은 출처(앱 셸: index.html, styles.css, app.js, config.js, 아이콘)만 캐시합니다.
 * - 네트워크 우선(network-first) + 오프라인일 때만 캐시로 대체합니다.
 * - Supabase API(rest / storage / realtime / auth / functions)와 다른 출처(CDN, 폰트)는
 *   절대 가로채거나 캐시하지 않고 브라우저에 그대로 맡깁니다.
 * - Web Push: 서버(Edge Function send-push)가 보낸 알림을 띄우고,
 *   누르면 이미 열린 앱 창을 앞으로 가져오거나 그 대화방으로 앱을 엽니다.
 */
var CACHE_NAME = "lee3yoo-shell-v2";
var SHELL_URLS = [
  "./",
  "./index.html",
  "./styles.css",
  "./config.js",
  "./app.js",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(function (cache) {
        return Promise.all(
          SHELL_URLS.map(function (url) {
            return cache.add(new Request(url, { cache: "reload" })).catch(function () {
              return null;
            });
          })
        );
      })
      .then(function () {
        return self.skipWaiting();
      })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (keys) {
        return Promise.all(
          keys.map(function (key) {
            if (key !== CACHE_NAME) return caches.delete(key);
            return null;
          })
        );
      })
      .then(function () {
        return self.clients.claim();
      })
  );
});

function isSupabaseOrForeign(url) {
  if (url.origin !== self.location.origin) return true;
  var p = url.pathname;
  return (
    p.indexOf("/rest/v1/") !== -1 ||
    p.indexOf("/storage/v1/") !== -1 ||
    p.indexOf("/realtime/v1/") !== -1 ||
    p.indexOf("/auth/v1/") !== -1 ||
    p.indexOf("/functions/v1/") !== -1
  );
}

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;

  var url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }
  // Supabase 응답과 외부 CDN/폰트는 건드리지 않습니다.
  if (isSupabaseOrForeign(url)) return;

  // 페이지 이동(HTML) 요청: 네트워크 우선, 실패하면 캐시된 index.html
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then(function (res) {
          if (res && res.ok) {
            var copy = res.clone();
            caches.open(CACHE_NAME).then(function (cache) {
              cache.put("./index.html", copy);
            });
          }
          return res;
        })
        .catch(function () {
          return caches.match("./index.html").then(function (hit) {
            return hit || caches.match("./");
          });
        })
    );
    return;
  }

  // 앱 셸 정적 파일: 네트워크 우선 + 성공 시 캐시 갱신, 오프라인일 때만 캐시 사용
  event.respondWith(
    fetch(req)
      .then(function (res) {
        if (res && res.ok && res.type === "basic") {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(req, copy);
          });
        }
        return res;
      })
      .catch(function () {
        return caches.match(req);
      })
  );
});

/* ============================================================
   Web Push 알림
   ============================================================ */
self.addEventListener("push", function (event) {
  var data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? String(event.data.text() || "") : "" };
  }
  var payloadData = data.data || {};
  var roomId = payloadData.roomId || data.roomId || "";
  var title = data.title || "이쓰리그리고유씨";
  var body = data.body || "새 메시지가 도착했어요.";
  var url = payloadData.url || data.url || (roomId ? "./?room=" + encodeURIComponent(roomId) : "./");

  event.waitUntil(
    self.registration.showNotification(title, {
      body: body,
      icon: "./icons/icon-192.png",
      badge: "./icons/icon-192.png",
      data: { url: url, roomId: roomId },
      tag: data.tag || roomId || undefined
    })
  );
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  var data = event.notification.data || {};
  var roomId = data.roomId || "";
  var targetUrl = data.url || (roomId ? "./?room=" + encodeURIComponent(roomId) : "./");

  event.waitUntil(
    (function () {
      var listPromise =
        self.clients && self.clients.matchAll
          ? self.clients.matchAll({ type: "window", includeUncontrolled: true })
          : Promise.resolve([]);
      return listPromise.then(function (clientList) {
        var list = clientList || [];
        for (var i = 0; i < list.length; i++) {
          var c = list[i];
          var sameApp = false;
          try {
            sameApp = String(c.url || "").indexOf(self.registration.scope) === 0;
          } catch (e) {
            sameApp = false;
          }
          if (sameApp) {
            var focused = c.focus ? c.focus() : Promise.resolve(null);
            return Promise.resolve(focused).then(function () {
              if (c.postMessage) c.postMessage({ type: "lee3yoo-open-room", roomId: roomId });
              return null;
            });
          }
        }
        if (self.clients && self.clients.openWindow) return self.clients.openWindow(targetUrl);
        return null;
      });
    })()
  );
});
