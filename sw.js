/*
 * 이쓰리그리고유씨 — Service Worker
 * ------------------------------------------------
 * - 같은 출처(앱 셸: index.html, styles.css, app.js, config.js, 아이콘)만 캐시합니다.
 * - 네트워크 우선(network-first) + 오프라인일 때만 캐시로 대체합니다.
 * - Supabase API(rest / storage / realtime / auth / functions)와 다른 출처(CDN, 폰트)는
 *   절대 가로채거나 캐시하지 않고 브라우저에 그대로 맡깁니다.
 */
var CACHE_NAME = "lee3yoo-shell-v1";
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
