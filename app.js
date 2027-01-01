/* ============================================================
   이쓰리그리고유씨 — 가족 메신저 PWA (zero-build)
   Supabase(Postgres + Realtime + Storage) 또는 미리보기(데모) 모드
   ------------------------------------------------------------
   · 사용자가 입력한 글자는 언제나 textContent로만 화면에 그립니다.
   · 사진·동영상은 Supabase Storage 'family-media' 버킷에 올립니다.
   · 입장 코드 + 가족 선택은 이 기기(localStorage)에 기억합니다.
   ============================================================ */
(function () {
  "use strict";

  /* ============================================================
     1. 설정 & 상수
     ============================================================ */
  var SVG_NS = "http://www.w3.org/2000/svg";
  var CFG = window.FAMILY_APP_CONFIG || {};
  var SUPA_URL = String(CFG.SUPABASE_URL || "").trim();
  var SUPA_KEY = String(CFG.SUPABASE_ANON_KEY || "").trim();
  var INVITE_CODE = String(
    CFG.FAMILY_INVITE_CODE === undefined || CFG.FAMILY_INVITE_CODE === null || CFG.FAMILY_INVITE_CODE === ""
      ? "2027"
      : CFG.FAMILY_INVITE_CODE
  ).trim();

  var BUCKET = "family-media";
  var MAX_PHOTO = 15 * 1024 * 1024; // 15MB
  var MAX_VIDEO = 50 * 1024 * 1024; // 50MB (Supabase 무료 티어 단일 파일 한도)
  var MESSAGE_LIMIT = 300;
  var IS_TOUCH = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);

  var LS_PROFILE = "lee3yoo_profile_v1";
  var LS_ROOM = "lee3yoo_last_room_v1";
  var LS_DEMO = "lee3yoo_demo_v1";
  var LS_DEMO_BANNER = "lee3yoo_demo_banner_hidden";
  var LS_INSTALL_BANNER = "lee3yoo_install_banner_hidden";

  // 오프라인 지원: 지난 대화 캐시 + 전송 대기열(outbox)
  var LS_CACHE_ROOMS = "lee3yoo_cache_rooms_v1";
  var LS_CACHE_MSGS = "lee3yoo_cache_msgs_v1_";
  var CACHE_MSG_LIMIT = 150;
  var LS_OUTBOX = "lee3yoo_outbox_v1";
  var OUTBOX_RETRY_MS = 20000;

  // 웹 푸시 알림(VAPID 공개 키 — 비밀 값 아님)
  var VAPID_PUBLIC_KEY = String(CFG.VAPID_PUBLIC_KEY || "").trim();

  var MEMBERS = [
    { id: "엄마", key: "mom", emoji: "👩", role: "우리 집 엄마", color: "#1d7a64" },
    { id: "아빠", key: "dad", emoji: "👨", role: "우리 집 아빠", color: "#3f5f9e" },
    { id: "채령", key: "chaeryeong", emoji: "👧", role: "사랑스러운 딸", color: "#d9577f" },
    { id: "지원", key: "jiwon", emoji: "👦", role: "씩씩한 아들", color: "#d97a1f" }
  ];

  /* ============================================================
     2. 이모티콘 12종 (인라인 SVG, viewBox 96x72)
     ============================================================ */
  function P(d, fill, stroke, sw) {
    var a = { d: d, fill: fill || "none" };
    if (stroke) {
      a.stroke = stroke;
      a["stroke-width"] = sw || 3;
      a["stroke-linecap"] = "round";
      a["stroke-linejoin"] = "round";
    }
    return { tag: "path", attrs: a };
  }
  function C(cx, cy, r, fill, stroke, sw) {
    var a = { cx: cx, cy: cy, r: r, fill: fill || "none" };
    if (stroke) {
      a.stroke = stroke;
      a["stroke-width"] = sw || 3;
    }
    return { tag: "circle", attrs: a };
  }
  function E(cx, cy, rx, ry, fill, stroke, sw) {
    var a = { cx: cx, cy: cy, rx: rx, ry: ry, fill: fill || "none" };
    if (stroke) {
      a.stroke = stroke;
      a["stroke-width"] = sw || 2.5;
    }
    return { tag: "ellipse", attrs: a };
  }
  function R(x, y, w, h, rx, fill, stroke, sw) {
    var a = { x: x, y: y, width: w, height: h, rx: rx, fill: fill || "none" };
    if (stroke) {
      a.stroke = stroke;
      a["stroke-width"] = sw || 3;
    }
    return { tag: "rect", attrs: a };
  }
  function L(x1, y1, x2, y2, stroke, sw) {
    return {
      tag: "line",
      attrs: { x1: x1, y1: y1, x2: x2, y2: y2, stroke: stroke, "stroke-width": sw, "stroke-linecap": "round" }
    };
  }
  function starPath(cx, cy, outer, inner, rot) {
    var pts = [];
    for (var i = 0; i < 10; i++) {
      var ang = (Math.PI / 5) * i - Math.PI / 2 + (rot || 0);
      var rad = i % 2 === 0 ? outer : inner;
      pts.push((cx + Math.cos(ang) * rad).toFixed(2) + " " + (cy + Math.sin(ang) * rad).toFixed(2));
    }
    return "M" + pts.join(" L") + " Z";
  }

  var STICKERS = [
    {
      id: "love",
      label: "사랑해",
      bg: "#ffe4ec",
      ring: "#f4b3c8",
      ink: "#b52855",
      shapes: [
        P(
          "M48 62 C 22 44, 10 31, 10 21 C 10 12, 18 6, 27 6 C 35 6, 44 11, 48 19 C 52 11, 61 6, 69 6 C 78 6, 86 12, 86 21 C 86 31, 74 44, 48 62 Z",
          "#ff6f91",
          "#df3f66",
          3
        ),
        P("M40 31 Q48 39 56 31", "none", "#7d1d3d", 3),
        C(37, 27, 3, "#7d1d3d"),
        C(59, 27, 3, "#7d1d3d"),
        C(29, 34, 4, "#ffb7c9"),
        C(67, 34, 4, "#ffb7c9"),
        P("M82 6 L84 11 L89 13 L84 15 L82 20 L80 15 L75 13 L80 11 Z", "#ffd0dc")
      ]
    },
    {
      id: "arrived",
      label: "도착했어!",
      bg: "#e0f4eb",
      ring: "#a8dcc8",
      ink: "#186b51",
      shapes: [
        P("M48 8 L90 42 L6 42 Z", "#e86a42", "#c9522c", 4),
        R(16, 40, 64, 24, 6, "#ffffff", "#1d7a64", 3),
        R(40, 44, 16, 20, 4, "#1d7a64"),
        C(64, 49, 5, "#bfe8f7", "#1d7a64", 2),
        C(78, 14, 11, "#2fae8e", "#ffffff", 3),
        P("M72.5 14 L76.5 18 L84 9.5", "none", "#ffffff", 3.2)
      ]
    },
    {
      id: "cheer",
      label: "화이팅!",
      bg: "#fff0d6",
      ring: "#f4cf94",
      ink: "#9c5700",
      shapes: [
        P(
          "M50 6 C 62 20, 78 28, 72 48 C 68 62, 58 68, 48 68 C 38 68, 28 62, 24 48 C 18 28, 34 22, 40 12 C 43 7, 47 11, 50 6 Z",
          "#ff8a3d",
          "#e05f12",
          3
        ),
        P("M48 32 C 56 42, 61 48, 57 57 C 54 63, 51 65, 48 65 C 45 65, 41 63, 39 57 C 35 48, 42 44, 48 32 Z", "#ffd84d", "#f2a800", 2.5),
        C(44, 54, 1.8, "#9c5700"),
        C(52, 54, 1.8, "#9c5700"),
        P("M44.5 58 Q48 61.5 51.5 58", "none", "#9c5700", 2),
        P("M14 22 L15.5 26 L20 27.5 L15.5 29 L14 33 L12.5 29 L8 27.5 L12.5 26 Z", "#ffc266"),
        P("M84 34 L85.5 38 L90 39.5 L85.5 41 L84 45 L82.5 41 L78 39.5 L82.5 38 Z", "#ffc266")
      ]
    },
    {
      id: "hungry",
      label: "배고파요",
      bg: "#ffe8dc",
      ring: "#f2bfa6",
      ink: "#a13c16",
      shapes: [
        P("M36 20 C 32 15, 40 12, 36 6", "none", "#d9a98e", 3),
        P("M60 20 C 56 15, 64 12, 60 6", "none", "#d9a98e", 3),
        E(48, 33, 27, 15, "#ffffff", "#e0d3bd", 2.5),
        P("M14 38 L82 38 C 82 55, 67 66, 48 66 C 29 66, 14 55, 14 38 Z", "#ff8a5c", "#d95f33", 3),
        P("M22 47 Q48 54 74 47", "none", "#ffd3bd", 3),
        C(39, 30, 1.8, "#c9b89f"),
        C(50, 25.5, 1.8, "#c9b89f"),
        C(57, 31, 1.8, "#c9b89f"),
        C(46, 34, 1.8, "#c9b89f"),
        C(34, 35, 1.8, "#c9b89f")
      ]
    },
    {
      id: "done",
      label: "숙제 끝!",
      bg: "#e4efff",
      ring: "#b3ccf2",
      ink: "#1d4f91",
      shapes: [
        R(22, 8, 52, 58, 7, "#ffffff", "#3b71c9", 3),
        L(33, 14, 33, 60, "#94b8ea", 3),
        L(42, 24, 64, 24, "#c3d8f5", 3),
        L(42, 34, 64, 34, "#c3d8f5", 3),
        P("M40 48 L47 55 L63 38", "none", "#22a06b", 6)
      ]
    },
    {
      id: "thanks",
      label: "고마워",
      bg: "#efe6ff",
      ring: "#c9b3f0",
      ink: "#533199",
      shapes: [
        P("M48 66 C 48 56, 48 50, 48 44", "none", "#2f9e6e", 4),
        P("M48 57 C 39 50, 32 52, 29 58 C 37 63, 45 61, 48 57 Z", "#4cc08a"),
        P("M48 62 C 57 56, 64 57, 67 63 C 59 68, 51 66, 48 62 Z", "#4cc08a"),
        C(48, 15, 9.5, "#ff8fb8", "#e06a98", 2.5),
        C(59.5, 21.5, 9.5, "#ff8fb8", "#e06a98", 2.5),
        C(59.5, 34.5, 9.5, "#ff8fb8", "#e06a98", 2.5),
        C(48, 41, 9.5, "#ff8fb8", "#e06a98", 2.5),
        C(36.5, 34.5, 9.5, "#ff8fb8", "#e06a98", 2.5),
        C(36.5, 21.5, 9.5, "#ff8fb8", "#e06a98", 2.5),
        C(48, 28, 8.5, "#ffd84d", "#e0a800", 2.5)
      ]
    },
    {
      id: "good",
      label: "최고야!",
      bg: "#fff5cc",
      ring: "#f0d37a",
      ink: "#8a6200",
      shapes: [
        P("M16 52 L10 22 L32 36 L48 12 L64 36 L86 22 L80 52 Z", "#ffcc33", "#d99b00", 3.5),
        R(16, 50, 64, 10, 5, "#f2a900", "#d99b00", 2.5),
        C(48, 41, 4.5, "#ff5c8a", "#ffffff", 1.5),
        C(30, 43, 3.5, "#3fa3ff", "#ffffff", 1.5),
        C(66, 43, 3.5, "#3fc79a", "#ffffff", 1.5),
        C(48, 12, 4, "#ffe27a", "#d99b00", 2.5)
      ]
    },
    {
      id: "wait",
      label: "잠깐만!",
      bg: "#e7eef1",
      ring: "#b9ccd4",
      ink: "#334d59",
      shapes: [
        C(26, 12, 8, "#ffb020", "#d98a00", 2.5),
        C(70, 12, 8, "#ffb020", "#d98a00", 2.5),
        L(38, 62, 31, 68, "#1d7a64", 4),
        L(58, 62, 65, 68, "#1d7a64", 4),
        C(48, 38, 25, "#ffffff", "#1d7a64", 4),
        P("M48 38 L48 24", "none", "#1d7a64", 4),
        P("M48 38 L59 43", "none", "#e05f12", 4),
        C(48, 38, 3.5, "#1d7a64"),
        C(48, 7, 4.5, "#1d7a64")
      ]
    },
    {
      id: "laugh",
      label: "하하하",
      bg: "#fffae0",
      ring: "#f0dd8a",
      ink: "#856400",
      shapes: [
        C(48, 36, 26, "#ffd84d", "#e0a800", 3),
        P("M32 31 Q37 25 42 31", "none", "#7a5200", 3.5),
        P("M54 31 Q59 25 64 31", "none", "#7a5200", 3.5),
        P("M34 42 Q48 60 62 42 Z", "#8a3a1a", "#7a2e12", 2),
        E(48, 47, 7, 3, "#ff8a8a"),
        P("M15 34 C 9 42, 9 48, 15 48 C 21 48, 21 42, 15 34 Z", "#6cc5f5"),
        P("M81 34 C 75 42, 75 48, 81 48 C 87 48, 87 42, 81 34 Z", "#6cc5f5")
      ]
    },
    {
      id: "care",
      label: "조심해!",
      bg: "#e8f1ff",
      ring: "#b0c9f0",
      ink: "#27448f",
      shapes: [
        P(
          "M48 12 C 30 12, 12 24, 10 42 Q21 49 33 42 Q40 49 48 42 Q56 49 63 42 Q75 49 86 42 C 84 24, 66 12, 48 12 Z",
          "#6b8cff",
          "#3f5fd0",
          3
        ),
        L(48, 12, 48, 5, "#3f5fd0", 4),
        P("M48 44 L48 58 C 48 66, 35 66, 35 58", "none", "#ffb020", 4),
        P("M18 54 C 14 59, 14 63, 18 63 C 22 63, 22 59, 18 54 Z", "#7cc7f2"),
        P("M80 52 C 76 57, 76 61, 80 61 C 84 61, 84 57, 80 52 Z", "#7cc7f2")
      ]
    },
    {
      id: "sleep",
      label: "굿나잇",
      bg: "#e4e6fa",
      ring: "#b7bbe8",
      ink: "#353d8c",
      shapes: [
        C(44, 38, 26, "#ffe08a"),
        C(57, 30, 21, "#e4e6fa"),
        P(starPath(76, 14, 7, 3, 0), "#ffd84d"),
        P(starPath(84, 40, 5, 2.2, 0), "#ffd84d"),
        P(starPath(68, 60, 4.5, 2, 0), "#ffd84d"),
        P("M20 14 L20 22 M16 18 L24 18", "none", "#ffc94d", 2.5)
      ]
    },
    {
      id: "stamp",
      label: "참 잘했어요",
      bg: "#e0f7f0",
      ring: "#9ddbc8",
      ink: "#0e6b54",
      shapes: [
        P("M36 46 L26 68 L40 63 L48 70 L56 63 L70 68 L60 46 Z", "#ff6f91", "#e0466c", 2.5),
        C(48, 30, 23, "#ffd84d", "#e0a800", 3),
        C(48, 30, 16.5, "#fff3c4", "#e0a800", 2),
        P(starPath(48, 30, 11, 5, 0), "#ff9f1c")
      ]
    }
  ];

  function stickerById(id) {
    for (var i = 0; i < STICKERS.length; i++) {
      if (STICKERS[i].id === id) return STICKERS[i];
    }
    return null;
  }

  /* ============================================================
     3. 앱 상태
     ============================================================ */
  var MODE = "demo";
  var libMissing = false;
  (function detectMode() {
    var configured =
      !!SUPA_URL &&
      !!SUPA_KEY &&
      SUPA_URL.indexOf("YOUR_") === -1 &&
      SUPA_KEY.indexOf("YOUR_") === -1 &&
      /^https:\/\//i.test(SUPA_URL);
    if (configured) {
      if (window.supabase && typeof window.supabase.createClient === "function") {
        MODE = "cloud";
      } else {
        MODE = "demo";
        libMissing = true;
      }
    }
  })();

  var state = {
    me: null,
    rooms: [],
    messages: [],
    activeRoomId: null,
    pending: [],
    outbox: [],
    unread: {},
    loaded: false
  };

  var cloud = {
    client: null,
    roomChannel: null,
    roomsChannel: null,
    channelRoomId: null,
    connected: false,
    errorSource: null,
    flushingOutbox: false
  };

  var pushState = { subscribed: false, busy: false };
  var pendingRoomFromUrl = null;

  var demo = null;
  var gatePick = null;
  var profilePick = null;
  var pendingDelete = null;

  /* ============================================================
     4. 작은 도우미들
     ============================================================ */
  function $(id) {
    return document.getElementById(id);
  }
  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }
  function clear(node) {
    while (node && node.firstChild) node.removeChild(node.firstChild);
  }
  function pad2(n) {
    return n < 10 ? "0" + n : "" + n;
  }
  function randStr(len) {
    var chars = "abcdefghijklmnopqrstuvwxyz0123456789";
    var out = "";
    for (var i = 0; i < len; i++) out += chars.charAt(Math.floor(Math.random() * chars.length));
    return out;
  }
  function lsGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch (e) {
      return null;
    }
  }
  function lsSet(key, val) {
    try {
      window.localStorage.setItem(key, val);
      return true;
    } catch (e) {
      return false;
    }
  }
  function lsRemove(key) {
    try {
      window.localStorage.removeItem(key);
    } catch (e) {}
  }

  function memberById(id) {
    for (var i = 0; i < MEMBERS.length; i++) {
      if (MEMBERS[i].id === id) return MEMBERS[i];
    }
    return null;
  }
  function memberKey(id) {
    var m = memberById(id);
    return m ? m.key : "mom";
  }

  function toDate(value) {
    if (value instanceof Date) return value;
    if (typeof value === "number") return new Date(value);
    var d = new Date(String(value || ""));
    if (isNaN(d.getTime())) d = new Date();
    return d;
  }
  function fmtTime(value) {
    var d = toDate(value);
    return pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }
  function dayKey(value) {
    var d = toDate(value);
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }
  function fmtDayLabel(value) {
    var d = toDate(value);
    try {
      return new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "long", day: "numeric", weekday: "long" }).format(d);
    } catch (e) {
      return d.getFullYear() + "년 " + (d.getMonth() + 1) + "월 " + d.getDate() + "일";
    }
  }
  function fmtSize(bytes) {
    var n = Number(bytes) || 0;
    if (n < 1024) return n + "B";
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + "KB";
    return (n / (1024 * 1024)).toFixed(1) + "MB";
  }
  function sortMsgs(list) {
    return list.slice().sort(function (a, b) {
      var ta = toDate(a.created_at).getTime();
      var tb = toDate(b.created_at).getTime();
      if (ta !== tb) return ta - tb;
      var sa = String(a.id);
      var sb = String(b.id);
      return sa < sb ? -1 : sa > sb ? 1 : 0;
    });
  }
  function safeMediaUrl(u) {
    var s = String(u || "");
    if (/^https:\/\//i.test(s)) return s;
    if (/^blob:/i.test(s)) return s;
    if (/^data:image\//i.test(s) || /^data:video\//i.test(s)) return s;
    return "";
  }
  function currentRoom() {
    return findRoom(state.activeRoomId);
  }
  function findRoom(id) {
    if (!id) return null;
    for (var i = 0; i < state.rooms.length; i++) {
      if (state.rooms[i].id === id) return state.rooms[i];
    }
    return null;
  }
  function findRoomByName(name) {
    for (var i = 0; i < state.rooms.length; i++) {
      if (state.rooms[i].name === name) return state.rooms[i];
    }
    return null;
  }

  /* ============================================================
     5. 토스트 · 모달 · 오류 안내
     ============================================================ */
  function toast(msg, ms) {
    var node = $("toast");
    node.textContent = String(msg || "");
    node.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () {
      node.classList.remove("show");
    }, ms || 2600);
  }
  function openModal(id) {
    var node = $(id);
    if (node) node.classList.add("open");
  }
  function closeModal(id) {
    var node = $(id);
    if (node) node.classList.remove("open");
  }
  function closeAllModals() {
    var nodes = document.querySelectorAll(".modal-bg.open");
    for (var i = 0; i < nodes.length; i++) nodes[i].classList.remove("open");
  }
  function showError(title, body) {
    $("msgModalTitle").textContent = title || "알림";
    $("msgModalBody").textContent = body || "";
    openModal("msgModal");
  }
  function errorText(e) {
    if (!e) return "알 수 없는 오류가 났어요.";
    if (typeof e === "string") return e;
    var parts = [];
    if (e.message) parts.push(String(e.message));
    if (e.error_description && e.error_description !== e.message) parts.push(String(e.error_description));
    if (e.hint) parts.push("힌트: " + String(e.hint));
    if (e.code) parts.push("(코드: " + String(e.code) + ")");
    if (!parts.length) parts.push(String(e));
    return parts.join(" ");
  }
  function friendlyError(e, where) {
    var text = errorText(e);
    var lower = text.toLowerCase();
    if (lower.indexOf("bucket not found") !== -1) {
      text += "\n\n→ Supabase Storage에 ‘family-media’ 버킷이 있는지 확인해 주세요. supabase-setup.sql을 다시 실행하면 만들어집니다.";
    } else if (lower.indexOf("row-level security") !== -1 || lower.indexOf("permission denied") !== -1 || lower.indexOf("not allowed") !== -1) {
      text += "\n\n→ supabase-setup.sql의 RLS·Storage 정책 부분이 모두 실행됐는지 확인해 주세요.";
    } else if (lower.indexOf("does not exist") !== -1) {
      text += "\n\n→ supabase-setup.sql을 먼저 실행해 주세요.";
    } else if (lower.indexOf("failed to fetch") !== -1 || lower.indexOf("networkerror") !== -1 || lower.indexOf("load failed") !== -1) {
      text += "\n\n→ 인터넷 연결과 config.js의 SUPABASE_URL이 맞는지 확인해 주세요.";
    } else if (lower.indexOf("payload too large") !== -1 || lower.indexOf("maximum allowed size") !== -1) {
      text += "\n\n→ 파일 크기가 너무 커요. 사진은 15MB, 동영상은 50MB 이하로 보내 주세요.";
    }
    if (where === "upload") text += "\n\n(파일 업로드 단계에서 멈췄어요)";
    return text;
  }

  function showConnError(text) {
    if (!cloud.errorSource) cloud.errorSource = "manual";
    $("connBarText").textContent = text;
    $("connBar").hidden = false;
  }
  function hideConnError() {
    cloud.errorSource = null;
    $("connBar").hidden = true;
    $("connBarText").textContent = "";
  }

  /* ============================================================
     6. SVG 아이콘 · 앱 로고
     ============================================================ */
  function makeStickerSvg(spec, size) {
    var svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 96 72");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(Math.round((size * 72) / 96)));
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    for (var i = 0; i < spec.shapes.length; i++) {
      var s = spec.shapes[i];
      var node = document.createElementNS(SVG_NS, s.tag);
      var keys = Object.keys(s.attrs);
      for (var k = 0; k < keys.length; k++) node.setAttribute(keys[k], String(s.attrs[keys[k]]));
      svg.appendChild(node);
    }
    return svg;
  }

  function makeLogoSvg() {
    var svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 64 64");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    function add(tag, attrs) {
      var n = document.createElementNS(SVG_NS, tag);
      var keys = Object.keys(attrs);
      for (var i = 0; i < keys.length; i++) n.setAttribute(keys[i], String(attrs[keys[i]]));
      svg.appendChild(n);
    }
    add("rect", { x: 0, y: 0, width: 64, height: 64, rx: 16, fill: "#1d7a64" });
    add("rect", { x: 5, y: 5, width: 54, height: 54, rx: 13, fill: "#eef6f2" });
    add("path", {
      d: "M32 11 L56 32 L8 32 Z",
      fill: "#e86a42",
      stroke: "#e86a42",
      "stroke-width": 4,
      "stroke-linejoin": "round"
    });
    add("rect", { x: 15, y: 31, width: 34, height: 24, rx: 7, fill: "#1d7a64" });
    add("path", {
      d: "M32 50 C 25 45, 22 41, 22 38 C 22 35, 24.5 33, 27 33 C 29 33, 31 34.5, 32 36.5 C 33 34.5, 35 33, 37 33 C 39.5 33, 42 35, 42 38 C 42 41, 39 45, 32 50 Z",
      fill: "#ffe3ec"
    });
    add("path", {
      d: "M32 43.5 C 29.5 41.8, 28.5 40.4, 28.5 39.2 C 28.5 38.2, 29.3 37.5, 30.2 37.5 C 30.9 37.5, 31.6 38, 32 38.8 C 32.4 38, 33.1 37.5, 33.8 37.5 C 34.7 37.5, 35.5 38.2, 35.5 39.2 C 35.5 40.4, 34.5 41.8, 32 43.5 Z",
      fill: "#ff9db8"
    });
    return svg;
  }

  function buildStaticLogos() {
    $("gateLogo").appendChild(makeLogoSvg());
    $("brandLogo").appendChild(makeLogoSvg());
  }

  /* ============================================================
     7. 가족 선택 버튼 (입장 화면 · 내 정보 모달 공용)
     ============================================================ */
  function buildMemberButtons(container, selectedId, onPick) {
    clear(container);
    MEMBERS.forEach(function (m) {
      var btn = el("button", "member-btn" + (m.id === selectedId ? " selected" : ""));
      btn.type = "button";
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", m.id === selectedId ? "true" : "false");
      btn.setAttribute("aria-label", m.id + " (" + m.role + ")");
      btn.style.setProperty("--mc", m.color);
      var em = el("span", "member-emoji", m.emoji);
      em.setAttribute("aria-hidden", "true");
      btn.appendChild(em);
      btn.appendChild(el("span", "member-name", m.id));
      btn.appendChild(el("span", "member-role", m.role));
      btn.addEventListener("click", function () {
        onPick(m.id);
      });
      container.appendChild(btn);
    });
  }
  function pickGateMember(id) {
    gatePick = id;
    renderGateMembers();
  }
  function renderGateMembers() {
    buildMemberButtons($("gateMembers"), gatePick, pickGateMember);
  }
  function pickProfileMember(id) {
    profilePick = id;
    renderProfileMembers();
  }
  function renderProfileMembers() {
    buildMemberButtons($("profileMembers"), profilePick, pickProfileMember);
  }

  /* ============================================================
     8. 입장 화면(Gate)
     ============================================================ */
  function openGate(prefill) {
    $("appScreen").hidden = true;
    $("gateScreen").hidden = false;
    gatePick = null;
    renderGateMembers();
    $("gateCode").value = prefill || "";
    $("gateError").hidden = true;
    $("gateError").textContent = "";

    var note = $("gateDemoNote");
    if (MODE === "demo") {
      note.hidden = false;
      note.textContent = libMissing
        ? "지금은 미리보기 모드예요. (Supabase 연결에 실패했어요) 기본 입장 코드는 “" + INVITE_CODE + "” 입니다."
        : "지금은 미리보기 모드예요 · 기본 입장 코드는 “" + INVITE_CODE + "” 입니다. config.js에 Supabase 정보를 넣으면 가족 모두와 실시간으로 대화할 수 있어요.";
    } else {
      note.hidden = true;
      note.textContent = "";
    }
    setTimeout(function () {
      try {
        $("gateCode").focus();
      } catch (e) {}
    }, 60);
  }

  function handleGateSubmit(ev) {
    if (ev) ev.preventDefault();
    var errNode = $("gateError");
    var code = String($("gateCode").value || "").trim();
    if (!code) {
      errNode.textContent = "입장 코드를 입력해 주세요.";
      errNode.hidden = false;
      try {
        $("gateCode").focus();
      } catch (e) {}
      return;
    }
    if (code !== INVITE_CODE) {
      errNode.textContent = "입장 코드가 맞지 않아요. 우리 집 코드를 다시 확인해 주세요.";
      errNode.hidden = false;
      try {
        $("gateCode").select();
      } catch (e) {}
      return;
    }
    if (!gatePick) {
      errNode.textContent = "누구세요? 이름을 먼저 골라 주세요.";
      errNode.hidden = false;
      return;
    }
    errNode.hidden = true;
    enterApp(gatePick);
  }

  function loadSavedProfile() {
    try {
      var saved = JSON.parse(lsGet(LS_PROFILE) || "null");
      if (saved && saved.member && memberById(saved.member)) return saved.member;
    } catch (e) {}
    return null;
  }

  function enterApp(memberId) {
    state.me = memberId;
    lsSet(LS_PROFILE, JSON.stringify({ member: memberId, at: Date.now() }));
    $("gateScreen").hidden = true;
    $("appScreen").hidden = false;
    renderMe();
    updateInstallBanner();
    startSession();
  }

  /* ============================================================
     9. Supabase 모드 공통
     ============================================================ */
  function getClient() {
    if (cloud.client) return cloud.client;
    cloud.client = window.supabase.createClient(SUPA_URL, SUPA_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
    return cloud.client;
  }
  function dbRoomToLocal(row) {
    return {
      id: row.id,
      name: row.name || "이름 없는 방",
      emoji: row.emoji || "💬",
      announcement: row.announcement || "",
      created_at: row.created_at || new Date().toISOString()
    };
  }
  function dbMsgToLocal(row) {
    return {
      id: row.id,
      room_id: row.room_id,
      sender: row.sender,
      kind: row.kind || "text",
      body: row.body || "",
      media_url: row.media_url || "",
      media_mime: row.media_mime || "",
      created_at: row.created_at || new Date().toISOString()
    };
  }

  function unsubscribeRoomChannel() {
    if (cloud.roomChannel) {
      try {
        getClient().removeChannel(cloud.roomChannel);
      } catch (e) {}
      cloud.roomChannel = null;
      cloud.channelRoomId = null;
    }
  }
  function unsubscribeAll() {
    unsubscribeRoomChannel();
    if (cloud.roomsChannel) {
      try {
        getClient().removeChannel(cloud.roomsChannel);
      } catch (e) {}
      cloud.roomsChannel = null;
    }
    cloud.connected = false;
  }

  function subscribeRoomsCloud() {
    if (cloud.roomsChannel) return;
    var client = getClient();
    cloud.roomsChannel = client
      .channel("lee3yoo-rooms")
      .on("postgres_changes", { event: "*", schema: "public", table: "rooms" }, function (payload) {
        handleRoomRealtime(payload);
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, function (payload) {
        if (payload && payload.new) onGlobalInsert(payload.new);
      })
      .subscribe(function (status) {
        if (status === "SUBSCRIBED") {
          cloud.connected = true;
          if (cloud.errorSource === "realtime") hideConnError();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          cloud.connected = false;
          cloud.errorSource = "realtime";
          showConnError("실시간 연결이 잠시 끊겼어요. 자동으로 다시 연결하고 있어요.");
        }
      });
  }

  function handleRoomRealtime(payload) {
    if (!payload) return;
    if (payload.eventType === "INSERT" && payload.new) {
      var room = dbRoomToLocal(payload.new);
      if (!findRoom(room.id)) state.rooms.push(room);
      state.rooms = sortRooms(state.rooms);
      cacheRooms(state.rooms);
      renderRooms();
      if (!state.activeRoomId) selectRoom(room.id);
    } else if (payload.eventType === "UPDATE" && payload.new) {
      var r = findRoom(payload.new.id);
      if (r) {
        r.name = payload.new.name || r.name;
        r.emoji = payload.new.emoji || r.emoji;
        r.announcement = payload.new.announcement || "";
        cacheRooms(state.rooms);
        renderRooms();
        renderNotice();
      }
    } else if (payload.eventType === "DELETE" && payload.old && payload.old.id) {
      var goneId = payload.old.id;
      state.rooms = state.rooms.filter(function (x) {
        return x.id !== goneId;
      });
      cacheRooms(state.rooms);
      renderRooms();
      if (state.activeRoomId === goneId) selectRoom(state.rooms[0] ? state.rooms[0].id : null);
    }
  }
  function sortRooms(list) {
    return list.slice().sort(function (a, b) {
      return toDate(a.created_at).getTime() - toDate(b.created_at).getTime();
    });
  }

  function subscribeRoomChannel(roomId) {
    unsubscribeRoomChannel();
    var client = getClient();
    var ch = client
      .channel("lee3yoo-room-" + roomId)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: "room_id=eq." + roomId }, function (payload) {
        if (payload && payload.new) onRealtimeInsert(payload.new);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages" }, function (payload) {
        if (payload && payload.new) onRealtimeInsert(payload.new);
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "messages" }, function (payload) {
        if (payload && payload.old && payload.old.id) onRealtimeDelete(payload.old.id);
      })
      .subscribe(function (status) {
        if (status === "SUBSCRIBED") {
          cloud.connected = true;
          if (cloud.errorSource === "realtime") hideConnError();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          cloud.connected = false;
          cloud.errorSource = "realtime";
          showConnError("실시간 연결이 잠시 끊겼어요. 자동으로 다시 연결하고 있어요.");
        }
      });
    cloud.roomChannel = ch;
    cloud.channelRoomId = roomId;
  }

  function onRealtimeInsert(row) {
    var msg = dbMsgToLocal(row);
    if (msg.room_id !== state.activeRoomId) return;
    upsertMessage(msg, msg.sender === state.me);
  }

  // 다른 방에 새 메시지가 오면 방 칩에 안 읽음 점을 표시합니다.
  // (방 채널은 지금 보고 있는 방만 구독하므로, 전체 INSERT를 따로 듣습니다)
  function onGlobalInsert(row) {
    var msg = dbMsgToLocal(row);
    if (msg.room_id === state.activeRoomId) return;
    if (msg.sender === state.me) return;
    if (!findRoom(msg.room_id)) return;
    state.unread[msg.room_id] = (state.unread[msg.room_id] || 0) + 1;
    renderRooms();
  }

  function onRealtimeDelete(id) {
    var before = state.messages.length;
    state.messages = state.messages.filter(function (m) {
      return m.id !== id;
    });
    if (state.messages.length !== before) {
      cacheMessages(state.activeRoomId, state.messages);
      renderFeed(false);
    }
  }

  function upsertMessage(msg, forceScroll) {
    if (!msg || msg.room_id !== state.activeRoomId) return;
    var found = false;
    for (var i = 0; i < state.messages.length; i++) {
      if (state.messages[i].id === msg.id) {
        state.messages[i] = msg;
        found = true;
        break;
      }
    }
    if (!found) state.messages.push(msg);
    state.messages = sortMsgs(state.messages);
    cacheMessages(state.activeRoomId, state.messages);
    renderFeed(!!forceScroll);
  }

  async function loadRoomsCloud() {
    var client = getClient();
    var res = await client.from("rooms").select("*").order("created_at", { ascending: true });
    if (res.error) throw res.error;
    var rows = res.data || [];
    if (!rows.length) {
      // SQL 시드를 건너뛰었더라도 앱이 바로 쓸 수 있게 기본 방 3개를 만들어 줍니다.
      var defaults = [
        { name: "이쓰리그리고유씨", emoji: "🏠", announcement: "우리 집 공지: 우리 가족만의 이야기를 나눠요 💚" },
        { name: "채령이와 엄마", emoji: "🌸", announcement: "" },
        { name: "지원이와 엄마", emoji: "⚽", announcement: "" }
      ];
      var ins = await client.from("rooms").insert(defaults).select("*");
      if (ins.error) throw ins.error;
      state.rooms = (ins.data || []).map(dbRoomToLocal);
      cacheRooms(state.rooms);
      toast("기본 대화방 3개를 만들었어요!");
    } else {
      state.rooms = rows.map(dbRoomToLocal);
      cacheRooms(state.rooms);
    }
  }

  async function loadMessagesCloud(roomId) {
    var client = getClient();
    var res = await client
      .from("messages")
      .select("*")
      .eq("room_id", roomId)
      .order("created_at", { ascending: false })
      .limit(MESSAGE_LIMIT);
    if (res.error) throw res.error;
    if (state.activeRoomId !== roomId) return;
    var rows = (res.data || []).slice().reverse().map(dbMsgToLocal);
    var map = {};
    rows.forEach(function (m) {
      map[m.id] = m;
    });
    // 불러오는 사이에 실시간으로 도착한 메시지(캐시가 아닌 것)가 있으면 합쳐 둡니다.
    state.messages.forEach(function (m) {
      if (!map[m.id] && !m._cached) map[m.id] = m;
    });
    state.messages = sortMsgs(
      Object.keys(map).map(function (k) {
        return map[k];
      })
    );
    cacheMessages(roomId, state.messages);
    renderFeed(false);
  }

  async function softRefresh() {
    if (MODE !== "cloud" || !state.me) return;
    if (!isOnlineNow()) {
      updateOfflineChip();
      return;
    }
    try {
      var client = getClient();
      var roomsRes = await client.from("rooms").select("*").order("created_at", { ascending: true });
      if (!roomsRes.error && roomsRes.data && roomsRes.data.length) {
        state.rooms = roomsRes.data.map(dbRoomToLocal);
        cacheRooms(state.rooms);
        renderRooms();
        renderNotice();
      }
      if (state.activeRoomId && findRoom(state.activeRoomId)) {
        if (!cloud.roomChannel || cloud.channelRoomId !== state.activeRoomId) subscribeRoomChannel(state.activeRoomId);
        await loadMessagesCloud(state.activeRoomId);
      }
    } catch (e) {}
  }

  /* ============================================================
     10. 미리보기(데모) 모드 저장소
     ============================================================ */
  function demoDefaults() {
    var now = Date.now();
    function ago(min) {
      return new Date(now - min * 60000).toISOString();
    }
    return {
      rooms: [
        {
          id: "room-family",
          name: "이쓰리그리고유씨",
          emoji: "🏠",
          announcement: "우리 집 공지: 매일 저녁 8시까지 숙제 끝내기! ✏️",
          created_at: ago(3000)
        },
        {
          id: "room-chaeryeong",
          name: "채령이와 엄마",
          emoji: "🌸",
          announcement: "채령이와 엄마만의 이야기방 💕",
          created_at: ago(2900)
        },
        { id: "room-jiwon", name: "지원이와 엄마", emoji: "⚽", announcement: "지원이와 엄마만의 이야기방 ⚽", created_at: ago(2800) }
      ],
      messages: {
        "room-family": [
          {
            id: "demo-m1",
            room_id: "room-family",
            sender: "엄마",
            kind: "text",
            body: "우리 가족 메신저가 문을 열었어요! 여기에 사진도 올리고 공지도 붙여 보세요 🏠💚",
            media_url: "",
            media_mime: "",
            created_at: ago(40)
          },
          {
            id: "demo-m2",
            room_id: "room-family",
            sender: "아빠",
            kind: "sticker",
            body: "cheer",
            media_url: "",
            media_mime: "",
            created_at: ago(35)
          },
          {
            id: "demo-m3",
            room_id: "room-family",
            sender: "채령",
            kind: "sticker",
            body: "love",
            media_url: "",
            media_mime: "",
            created_at: ago(30)
          },
          {
            id: "demo-m4",
            room_id: "room-family",
            sender: "지원",
            kind: "text",
            body: "나 오늘 숙제 다 했어요! 🎉",
            media_url: "",
            media_mime: "",
            created_at: ago(12)
          }
        ],
        "room-chaeryeong": [
          {
            id: "demo-m5",
            room_id: "room-chaeryeong",
            sender: "엄마",
            kind: "text",
            body: "채령아, 오늘 있었던 재미있는 일 여기에도 적어 줘 💕",
            media_url: "",
            media_mime: "",
            created_at: ago(25)
          }
        ],
        "room-jiwon": [
          {
            id: "demo-m6",
            room_id: "room-jiwon",
            sender: "엄마",
            kind: "text",
            body: "지원아, 오늘 맛있게 먹은 것도 여기에 올려 줘 ⚽",
            media_url: "",
            media_mime: "",
            created_at: ago(25)
          }
        ]
      }
    };
  }

  function loadDemo() {
    if (!demo) {
      var saved = null;
      try {
        saved = JSON.parse(lsGet(LS_DEMO) || "null");
      } catch (e) {
        saved = null;
      }
      if (saved && Array.isArray(saved.rooms) && saved.rooms.length && saved.messages && typeof saved.messages === "object") {
        demo = saved;
      } else {
        demo = demoDefaults();
        persistDemo();
      }
    }
    // 로그아웃 뒤 다시 들어와도 저장해 둔 방·메시지가 그대로 보이도록 매번 맞춰 줍니다.
    state.rooms = demo.rooms.slice();
    Object.keys(demo.messages).forEach(function (rid) {
      if (!Array.isArray(demo.messages[rid])) demo.messages[rid] = [];
    });
  }

  function persistDemo() {
    if (!demo) return;
    var copy = { rooms: demo.rooms, messages: {} };
    Object.keys(demo.messages).forEach(function (rid) {
      copy.messages[rid] = (demo.messages[rid] || [])
        .filter(function (m) {
          return !m.demoOnly;
        })
        .map(function (m) {
          return Object.assign({}, m);
        });
    });
    lsSet(LS_DEMO, JSON.stringify(copy));
  }

  function demoMessages(roomId) {
    if (!demo.messages[roomId]) demo.messages[roomId] = [];
    return demo.messages[roomId];
  }

  function demoAddMessage(msg) {
    demoMessages(msg.room_id).push(msg);
    persistDemo();
    if (msg.room_id === state.activeRoomId) {
      state.messages = demoMessages(msg.room_id).slice();
      renderFeed(true);
    } else {
      state.unread[msg.room_id] = (state.unread[msg.room_id] || 0) + 1;
      renderRooms();
    }
  }

  /* ============================================================
     10-b. 오프라인 캐시 · 전송 대기열(outbox) · 웹 푸시 알림
     ============================================================ */
  function isOnlineNow() {
    return navigator.onLine !== false;
  }

  // 네트워크 문제(오프라인·끊김)로 실패한 오류인지 판별합니다.
  function isNetworkError(e) {
    if (!e) return false;
    if (navigator.onLine === false) return true;
    var text = String(e.message || e.error_description || e || "").toLowerCase();
    if (
      text.indexOf("failed to fetch") !== -1 ||
      text.indexOf("networkerror") !== -1 ||
      text.indexOf("network request failed") !== -1 ||
      text.indexOf("load failed") !== -1 ||
      text.indexOf("fetch failed") !== -1 ||
      text.indexOf("network connection was lost") !== -1 ||
      text.indexOf("the internet connection appears to be offline") !== -1 ||
      text.indexOf("offline") !== -1
    ) {
      return true;
    }
    return false;
  }
  function isOfflineLike(e) {
    return navigator.onLine === false || isNetworkError(e);
  }

  /* ---- 지난 대화 캐시(localStorage) ---- */
  function stripMsgForCache(m) {
    return {
      id: m.id,
      room_id: m.room_id,
      sender: m.sender,
      kind: m.kind,
      body: m.body || "",
      media_url: m.media_url || "",
      media_mime: m.media_mime || "",
      created_at: m.created_at
    };
  }
  function cacheRooms(list) {
    if (MODE !== "cloud") return;
    var clean = (list || []).map(function (r) {
      return { id: r.id, name: r.name, emoji: r.emoji, announcement: r.announcement || "", created_at: r.created_at };
    });
    lsSet(LS_CACHE_ROOMS, JSON.stringify({ savedAt: Date.now(), rooms: clean }));
  }
  function readCachedRooms() {
    try {
      var saved = JSON.parse(lsGet(LS_CACHE_ROOMS) || "null");
      if (saved && Array.isArray(saved.rooms) && saved.rooms.length) return saved.rooms;
    } catch (e) {}
    return [];
  }
  // 최신 150개만 보관합니다. 저장 공간(quota)이 부족하면 더 줄여서라도 저장을 시도합니다.
  function cacheMessages(roomId, list) {
    if (MODE !== "cloud" || !roomId) return;
    var clean = (list || []).map(stripMsgForCache);
    var limits = [CACHE_MSG_LIMIT, 80, 30, 10];
    for (var i = 0; i < limits.length; i++) {
      var part = clean.slice(-limits[i]);
      if (lsSet(LS_CACHE_MSGS + roomId, JSON.stringify(part))) return;
    }
    lsRemove(LS_CACHE_MSGS + roomId);
  }
  function readCachedMessages(roomId) {
    if (!roomId) return [];
    try {
      var arr = JSON.parse(lsGet(LS_CACHE_MSGS + roomId) || "null");
      if (Array.isArray(arr)) {
        return arr.map(function (m) {
          var c = stripMsgForCache(m);
          c._cached = true;
          return c;
        });
      }
    } catch (e) {}
    return [];
  }
  function hydrateFromCache() {
    var rooms = readCachedRooms();
    if (rooms.length) state.rooms = rooms;
    var wanted = peekRoomFromUrl() || lsGet(LS_ROOM);
    var room = findRoom(wanted) || state.rooms[0] || null;
    if (room) {
      state.activeRoomId = room.id;
      state.messages = readCachedMessages(room.id);
    }
  }

  /* ---- 오프라인 전송 대기열(outbox) ---- */
  function loadOutbox() {
    try {
      var arr = JSON.parse(lsGet(LS_OUTBOX) || "null");
      if (Array.isArray(arr)) {
        return arr.filter(function (x) {
          return x && x.id && x.room_id && (x.kind === "text" || x.kind === "sticker");
        });
      }
    } catch (e) {}
    return [];
  }
  function saveOutbox() {
    if (!lsSet(LS_OUTBOX, JSON.stringify(state.outbox))) {
      // 저장 공간이 부족하면 오래된 항목부터 줄여 다시 시도합니다.
      while (state.outbox.length > 1) {
        state.outbox = state.outbox.slice(-Math.max(1, Math.floor(state.outbox.length / 2)));
        if (lsSet(LS_OUTBOX, JSON.stringify(state.outbox))) break;
      }
    }
    updateOutboxBanner();
  }
  function outboxForRoom(roomId) {
    return state.outbox.filter(function (x) {
      return x.room_id === roomId;
    });
  }
  function enqueueOutbox(kind, body) {
    var item = {
      id: "out-" + Date.now().toString(36) + "-" + randStr(5),
      room_id: state.activeRoomId,
      sender: state.me,
      kind: kind,
      body: body,
      created_at: new Date().toISOString(),
      tries: 0
    };
    state.outbox.push(item);
    saveOutbox();
    renderFeed(true);
    toast("인터넷이 연결되지 않아 전송 대기열에 담아 뒀어요. 연결되면 자동으로 보내져요.", 3200);
    return item;
  }
  function updateOutboxBanner() {
    var bar = $("outboxBar");
    if (!bar) return;
    var n = state.outbox.length;
    if (!n || MODE !== "cloud") {
      bar.hidden = true;
      return;
    }
    var failed = state.outbox.filter(function (x) {
      return x.failed;
    }).length;
    $("outboxBarText").textContent = failed
      ? "전송 대기 중인 메시지 " + n + "개 · 일부는 전송하지 못했어요. ‘지금 다시 보내기’를 눌러 주세요."
      : "전송 대기 중인 메시지 " + n + "개 · 인터넷이 연결되면 자동으로 보내요.";
    bar.hidden = false;
  }
  function updateOfflineChip() {
    var chip = $("offlineChip");
    if (!chip) return;
    chip.hidden = isOnlineNow();
  }
  function retryOutboxNow() {
    if (MODE !== "cloud") return;
    if (!isOnlineNow()) {
      toast("아직 인터넷이 연결되지 않았어요. 연결되면 자동으로 보내요.");
      updateOfflineChip();
      return;
    }
    state.outbox.forEach(function (x) {
      x.failed = false;
      x.tries = 0;
    });
    saveOutbox();
    flushOutbox();
  }

  // 대기열을 오래된 것부터 순서대로 하나씩 보냅니다.
  async function flushOutbox() {
    if (MODE !== "cloud" || !state.me) return;
    if (cloud.flushingOutbox) return;
    if (!state.outbox.length) return;
    if (!isOnlineNow()) {
      updateOfflineChip();
      return;
    }
    cloud.flushingOutbox = true;
    var sent = 0;
    try {
      var guard = 0;
      while (state.outbox.length && guard < 50) {
        guard++;
        var item = state.outbox[0];
        if (item.failed) break;
        var res;
        try {
          res = await getClient()
            .from("messages")
            .insert({ room_id: item.room_id, sender: item.sender, kind: item.kind, body: item.body })
            .select("*")
            .single();
        } catch (netErr) {
          if (isNetworkError(netErr)) break;
          throw netErr;
        }
        if (res && res.error) {
          if (isNetworkError(res.error)) break;
          // 서버가 거부한 항목은 3번까지 다시 시도한 뒤 실패 표시를 남깁니다.
          item.tries = (item.tries || 0) + 1;
          if (item.tries >= 3) item.failed = true;
          break;
        }
        var confirmed = dbMsgToLocal(res.data);
        state.outbox.shift();
        saveOutbox();
        sent++;
        if (confirmed.room_id === state.activeRoomId) {
          upsertMessage(confirmed, confirmed.sender === state.me);
        }
      }
    } catch (e) {
      // 예상 못 한 오류는 대기열을 그대로 두고 다음 기회에 다시 시도합니다.
    } finally {
      cloud.flushingOutbox = false;
      saveOutbox();
      renderFeed(false);
    }
    if (sent > 0) toast("대기 중이던 메시지 " + sent + "개를 보냈어요!");
  }

  function handleOnlineEvent() {
    updateOfflineChip();
    if (MODE === "cloud" && state.me) {
      if (!cloud.connected || !state.rooms.length) connectCloud();
      else softRefresh();
      flushOutbox();
    }
  }
  function handleOfflineEvent() {
    updateOfflineChip();
  }
  function maybeFlushOutbox() {
    if (MODE !== "cloud" || !state.me) return;
    if (!state.outbox.length) return;
    if (!isOnlineNow()) return;
    flushOutbox();
  }

  /* ---- 알림함 링크(?room=<id>) ---- */
  function readRoomFromUrl() {
    var q = "";
    try {
      q = String(location.search || "");
    } catch (e) {
      q = "";
    }
    if (!q) {
      try {
        var h = String(location.href || "");
        var idx = h.indexOf("?");
        if (idx !== -1) q = h.slice(idx).split("#")[0];
      } catch (e2) {}
    }
    var m = /[?&]room=([^&]+)/.exec(q);
    if (!m) return null;
    var v = m[1];
    try {
      v = decodeURIComponent(v);
    } catch (e3) {}
    return v || null;
  }
  function peekRoomFromUrl() {
    return pendingRoomFromUrl;
  }
  function takePendingRoomFromUrl() {
    var v = pendingRoomFromUrl;
    pendingRoomFromUrl = null;
    if (v) {
      try {
        if (window.history && window.history.replaceState && location.pathname && location.search) {
          window.history.replaceState(null, "", location.pathname + (location.hash || ""));
        }
      } catch (e) {}
    }
    return v;
  }

  /* ---- 웹 푸시 알림(구독 · 해지) ---- */
  function base64UrlToBytes(b64u) {
    var s = String(b64u || "")
      .replace(/-/g, "+")
      .replace(/_/g, "/")
      .replace(/\s+/g, "");
    while (s.length % 4) s += "=";
    var bin = "";
    if (typeof atob === "function") {
      try {
        bin = atob(s);
      } catch (e) {
        bin = "";
      }
    }
    if (!bin && s.length) {
      // atob가 없는 환경(테스트 등)을 위한 작은 base64 디코더
      var alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
      var bits = 0;
      var acc = 0;
      for (var i = 0; i < s.length; i++) {
        var ch = s.charAt(i);
        if (ch === "=") break;
        var v = alphabet.indexOf(ch);
        if (v === -1) continue;
        acc = (acc << 6) | v;
        bits += 6;
        if (bits >= 8) {
          bits -= 8;
          bin += String.fromCharCode((acc >> bits) & 0xff);
        }
      }
    }
    var out = new Uint8Array(bin.length);
    for (var j = 0; j < bin.length; j++) out[j] = bin.charCodeAt(j);
    return out;
  }
  function bytesToBase64Url(buf) {
    if (!buf) return "";
    var bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    var alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    var out = "";
    var i = 0;
    while (i < bytes.length) {
      var b0 = bytes[i++];
      var b1 = i < bytes.length ? bytes[i++] : NaN;
      var b2 = i < bytes.length ? bytes[i++] : NaN;
      out += alphabet.charAt(b0 >> 2);
      out += alphabet.charAt(((b0 & 3) << 4) | (isNaN(b1) ? 0 : b1 >> 4));
      if (isNaN(b1)) break;
      out += alphabet.charAt(((b1 & 15) << 2) | (isNaN(b2) ? 0 : b2 >> 6));
      if (isNaN(b2)) break;
      out += alphabet.charAt(b2 & 63);
    }
    return out;
  }
  function isIOSPushNeedInstall() {
    return isIOS() && !isStandalone();
  }
  function updatePushButton() {
    var btn = $("btnPush");
    var label = $("btnPushLabel");
    if (!btn || !label) return;
    var on = !!pushState.subscribed;
    label.textContent = on ? "켜짐" : "알림 켜기";
    if (btn.classList) btn.classList.toggle("on", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.setAttribute("aria-label", on ? "웹 푸시 알림 켜짐 · 누르면 끄기" : "웹 푸시 알림 켜기");
  }
  function setupPush() {
    updatePushButton();
    try {
      if (!("serviceWorker" in navigator)) return;
      if (!navigator.serviceWorker || !navigator.serviceWorker.ready) return;
    } catch (e) {
      return;
    }
    Promise.resolve(navigator.serviceWorker.ready)
      .then(function (reg) {
        if (!reg || !reg.pushManager || typeof reg.pushManager.getSubscription !== "function") return null;
        return Promise.resolve(reg.pushManager.getSubscription()).then(function (sub) {
          pushState.subscribed = !!sub;
          updatePushButton();
        });
      })
      .catch(function () {});
  }
  function subKeys(sub) {
    var endpoint = sub && sub.endpoint ? String(sub.endpoint) : "";
    var p256dh = "";
    var auth = "";
    try {
      var json = sub && typeof sub.toJSON === "function" ? sub.toJSON() : null;
      if (json && json.keys) {
        p256dh = json.keys.p256dh || "";
        auth = json.keys.auth || "";
      }
    } catch (e) {}
    if ((!p256dh || !auth) && sub && typeof sub.getKey === "function") {
      p256dh = p256dh || bytesToBase64Url(sub.getKey("p256dh"));
      auth = auth || bytesToBase64Url(sub.getKey("auth"));
    }
    return { endpoint: endpoint, p256dh: p256dh, auth: auth };
  }
  async function savePushSubscription(sub) {
    var info = subKeys(sub);
    var client = getClient();
    var ua = String(navigator.userAgent || "").slice(0, 240);
    var sender = state.me || "";
    try {
      if (typeof client.rpc === "function") {
        var rpc = await client.rpc("register_push_subscription", {
          p_endpoint: info.endpoint,
          p_p256dh: info.p256dh,
          p_auth: info.auth,
          p_sender: sender,
          p_user_agent: ua
        });
        if (rpc && !rpc.error) return true;
      }
      // RPC 함수가 아직 없을 때를 위한 직접 저장
      var ins = await client.from("push_subscriptions").insert({
        endpoint: info.endpoint,
        p256dh: info.p256dh,
        auth: info.auth,
        sender: sender,
        user_agent: ua
      });
      if (ins && !ins.error) return true;
      var code = ins && ins.error ? String(ins.error.code || "") : "";
      var msg = ins && ins.error ? String(ins.error.message || "").toLowerCase() : "";
      if (code === "23505" || msg.indexOf("duplicate") !== -1) {
        var upd = await client
          .from("push_subscriptions")
          .update({ p256dh: info.p256dh, auth: info.auth, sender: sender, user_agent: ua, updated_at: new Date().toISOString() })
          .eq("endpoint", info.endpoint);
        if (upd && !upd.error) return true;
      }
      showError(
        "알림 구독을 저장하지 못했어요",
        errorText(ins && ins.error) + "\n\n→ Supabase SQL Editor에서 supabase-push-setup.sql을 실행했는지 확인해 주세요."
      );
      return false;
    } catch (e) {
      if (isNetworkError(e)) {
        showError("인터넷에 연결되지 않아 알림을 켜지 못했어요", "인터넷이 연결된 뒤 다시 눌러 주세요.");
      } else {
        showError("알림 구독을 저장하지 못했어요", errorText(e) + "\n\n→ Supabase에 supabase-push-setup.sql을 실행했는지 확인해 주세요.");
      }
      return false;
    }
  }
  async function deletePushSubscriptionRow(endpoint) {
    if (!endpoint) return false;
    var client = getClient();
    try {
      if (typeof client.rpc === "function") {
        var rpc = await client.rpc("unregister_push_subscription", { p_endpoint: endpoint });
        if (rpc && !rpc.error) return true;
      }
    } catch (e) {}
    try {
      var del = await client.from("push_subscriptions").delete().eq("endpoint", endpoint);
      return !!(del && !del.error);
    } catch (e2) {
      return false;
    }
  }
  async function onPushButtonClick() {
    if (pushState.busy) return;
    if (isIOSPushNeedInstall()) {
      showError(
        "아이폰은 홈 화면 앱에서 알림을 켤 수 있어요",
        "아이폰은 Safari 공유 → 홈 화면에 추가한 앱에서 열어야 알림을 켤 수 있어요.\n\n① Safari 아래 공유 버튼(⬆️)을 누릅니다\n② ‘홈 화면에 추가’를 선택합니다\n③ 새로 생긴 ‘이쓰리유씨’ 앱을 열고 ‘알림 켜기’를 눌러 주세요."
      );
      return;
    }
    if (!("Notification" in window) || !("PushManager" in window) || !("serviceWorker" in navigator)) {
      showError(
        "이 브라우저에서는 알림을 켤 수 없어요",
        "최신 Safari·Chrome·Edge에서 다시 시도해 주세요. (아이폰은 iOS 16.4 이상, 홈 화면에 추가한 앱에서만 알림을 켤 수 있어요)"
      );
      return;
    }
    if (!VAPID_PUBLIC_KEY) {
      showError("알림 설정이 아직 준비되지 않았어요", "config.js에 웹 푸시 공개 키(VAPID_PUBLIC_KEY)가 없어요.");
      return;
    }
    if (MODE !== "cloud") {
      showError("미리보기 모드에서는 알림을 켤 수 없어요", "config.js에 Supabase를 연결한 실제 가족 메신저에서 알림을 켤 수 있어요.");
      return;
    }
    pushState.busy = true;
    try {
      var reg = await navigator.serviceWorker.ready;
      var existing = null;
      if (reg && reg.pushManager && typeof reg.pushManager.getSubscription === "function") {
        existing = await reg.pushManager.getSubscription();
      }
      if (existing || pushState.subscribed) {
        // 알림 끄기
        try {
          if (existing && typeof existing.unsubscribe === "function") await existing.unsubscribe();
        } catch (e1) {}
        if (existing && existing.endpoint) {
          try {
            await deletePushSubscriptionRow(existing.endpoint);
          } catch (e2) {}
        }
        pushState.subscribed = false;
        updatePushButton();
        toast("알림을 껐어요.");
        return;
      }
      var perm = "granted";
      if (Notification.permission !== "granted") {
        perm = await Notification.requestPermission();
      }
      if (perm !== "granted") {
        showError(
          "알림 권한이 꺼져 있어요",
          "브라우저 주소창 옆 자물쇠(또는 아이폰 설정 → 알림 → 이쓰리유씨)에서 알림을 ‘허용’으로 바꾼 뒤 다시 눌러 주세요."
        );
        return;
      }
      var keyBytes = base64UrlToBytes(VAPID_PUBLIC_KEY);
      if (keyBytes.length !== 65 || keyBytes[0] !== 4) {
        showError("알림 키가 올바르지 않아요", "config.js의 VAPID_PUBLIC_KEY 값을 확인해 주세요.");
        return;
      }
      if (!reg || !reg.pushManager || typeof reg.pushManager.subscribe !== "function") {
        showError("알림을 켤 수 없어요", "이 브라우저의 서비스 워커가 아직 준비되지 않았어요. 잠시 뒤 다시 눌러 주세요.");
        return;
      }
      var sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes });
      var saved = await savePushSubscription(sub);
      if (!saved) return;
      pushState.subscribed = true;
      updatePushButton();
      toast("알림을 켰어요! 새 메시지가 오면 알려드릴게요 🔔", 3000);
    } catch (e) {
      if (isNetworkError(e)) {
        showError("인터넷에 연결되지 않아 알림을 켜지 못했어요", "인터넷이 연결된 뒤 다시 눌러 주세요.");
      } else {
        showError("알림을 켜지 못했어요", errorText(e));
      }
    } finally {
      pushState.busy = false;
    }
  }

  /* ============================================================
     11. 세션 시작 · 방 이동
     ============================================================ */
  function startSession() {
    renderMe();
    state.outbox = loadOutbox();
    if (MODE === "cloud") {
      state.rooms = [];
      state.messages = [];
      state.activeRoomId = null;
      state.pending = [];
      state.unread = {};
      // 오프라인이어도 캐시해 둔 지난 대화를 바로 보여 줍니다.
      hydrateFromCache();
      renderAll();
      updateOfflineChip();
      updateOutboxBanner();
      hideConnError();
      connectCloud();
    } else {
      loadDemo();
      state.loaded = true;
      renderAll();
      updateDemoBanner();
      var wanted = peekRoomFromUrl() || lsGet(LS_ROOM);
      var room = findRoom(wanted) || state.rooms[0] || null;
      if (room) selectRoom(room.id);
      else renderAll();
    }
    if (libMissing) {
      showConnError("Supabase 라이브러리를 불러오지 못했어요. 인터넷 연결을 확인한 뒤 ‘다시 시도’를 눌러 주세요.");
    }
  }

  function connectCloud() {
    hideConnError();
    updateOfflineChip();
    if (!isOnlineNow()) {
      // 오프라인: 캐시해 둔 지난 대화를 그대로 보여 주고, 연결되면 자동으로 다시 불러옵니다.
      cloud.connected = false;
      renderAll();
      updateOutboxBanner();
      return;
    }
    loadRoomsCloud()
      .then(function () {
        subscribeRoomsCloud();
        var wanted = takePendingRoomFromUrl() || lsGet(LS_ROOM);
        var room = findRoom(wanted) || state.rooms[0] || null;
        if (room) selectRoom(room.id);
        else renderAll();
        flushOutbox();
      })
      .catch(function (e) {
        cloud.connected = false;
        if (isNetworkError(e)) {
          updateOfflineChip();
          renderAll();
          if (!state.rooms.length) {
            cloud.errorSource = "load";
            showConnError("인터넷에 연결하지 못했어요. 연결이 되면 자동으로 다시 불러올게요.");
          }
          return;
        }
        cloud.errorSource = "load";
        showConnError("Supabase에 연결하지 못했어요: " + errorText(e));
        renderAll();
      });
  }

  function selectRoom(roomId) {
    var room = findRoom(roomId) || state.rooms[0] || null;
    if (!room) {
      state.activeRoomId = null;
      state.messages = [];
      state.pending = [];
      renderAll();
      return;
    }
    state.activeRoomId = room.id;
    lsSet(LS_ROOM, room.id);
    delete state.unread[room.id];
    state.messages = [];
    state.pending = [];
    if (MODE === "cloud") {
      // 먼저 캐시해 둔 지난 대화를 바로 띄우고, 온라인이면 서버에서 새로 불러옵니다.
      var cachedMsgs = readCachedMessages(room.id);
      if (cachedMsgs.length) state.messages = cachedMsgs;
    }
    closeDrawer();
    renderRooms();
    renderNotice();
    renderFeed(true);

    if (MODE === "cloud") {
      subscribeRoomChannel(room.id);
      loadMessagesCloud(room.id).catch(function (e) {
        if (isOfflineLike(e)) {
          updateOfflineChip();
          return;
        }
        cloud.errorSource = "messages";
        showConnError("메시지를 불러오지 못했어요: " + errorText(e));
      });
    } else {
      state.messages = demoMessages(room.id).slice();
      renderFeed(true);
    }
  }

  function retryConnect() {
    if (libMissing) {
      location.reload();
      return;
    }
    if (MODE !== "cloud") {
      hideConnError();
      return;
    }
    if (!isOnlineNow()) {
      updateOfflineChip();
      toast("오프라인 상태예요. 인터넷이 연결되면 자동으로 다시 연결할게요.");
      return;
    }
    hideConnError();
    toast("다시 연결하는 중…");
    loadRoomsCloud()
      .then(function () {
        subscribeRoomsCloud();
        if (state.activeRoomId && findRoom(state.activeRoomId)) selectRoom(state.activeRoomId);
        else if (state.rooms[0]) selectRoom(state.rooms[0].id);
        else renderAll();
      })
      .catch(function (e) {
        cloud.errorSource = "load";
        showConnError("Supabase에 연결하지 못했어요: " + errorText(e));
      });
  }

  /* ============================================================
     12. 화면 그리기
     ============================================================ */
  function updateDemoBanner() {
    var bar = $("demoBanner");
    if (MODE !== "demo" || lsGet(LS_DEMO_BANNER) === "1") {
      bar.hidden = true;
      return;
    }
    $("demoBannerText").textContent = libMissing
      ? "Supabase 연결에 실패해 지금은 미리보기 모드예요. 인터넷 연결을 확인한 뒤 새로고침해 주세요."
      : "미리보기 모드예요 — 지금은 이 기기에서만 보여요. config.js에 Supabase 주소와 anon key를 넣으면 가족 모두와 실시간으로 대화하고 사진·동영상을 주고받을 수 있어요. (사진·동영상은 이 화면에서만 보여요)";
    bar.hidden = false;
  }

  function isIOS() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent || "");
  }
  function isStandalone() {
    return window.navigator.standalone === true || !!(window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
  }
  function updateInstallBanner() {
    var bar = $("installBanner");
    var ua = navigator.userAgent || "";
    var iosSafari = isIOS() && /safari/i.test(ua) && !/crios|fxios|edgios|chrome|whale|naver/i.test(ua);
    if (!iosSafari || isStandalone() || lsGet(LS_INSTALL_BANNER) === "1") {
      bar.hidden = true;
      return;
    }
    bar.hidden = false;
  }

  function renderMe() {
    var m = memberById(state.me);
    if (!m) return;
    $("meAvatar").textContent = m.emoji;
    $("meAvatar").style.background = m.color;
    $("meName").textContent = m.id;
  }

  function renderRooms() {
    var bar = $("roomsBar");
    clear(bar);
    state.rooms.forEach(function (r) {
      var btn = el("button", "room-chip" + (r.id === state.activeRoomId ? " active" : ""));
      btn.type = "button";
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", r.id === state.activeRoomId ? "true" : "false");
      var em = el("span", "room-emoji", r.emoji || "💬");
      em.setAttribute("aria-hidden", "true");
      btn.appendChild(em);
      btn.appendChild(el("span", "room-name", r.name));
      if (state.unread[r.id]) {
        var dot = el("span", "room-dot");
        dot.setAttribute("aria-label", "새 메시지");
        btn.appendChild(dot);
      }
      btn.addEventListener("click", function () {
        if (r.id === state.activeRoomId) return;
        selectRoom(r.id);
      });
      bar.appendChild(btn);
    });
    var add = el("button", "room-chip add", "+ 방 만들기");
    add.type = "button";
    add.addEventListener("click", openRoomModal);
    bar.appendChild(add);
  }

  function renderNotice() {
    var room = currentRoom();
    var txt = room && room.announcement ? room.announcement : "";
    var node = $("noticeText");
    if (txt) {
      node.textContent = txt;
      node.classList.remove("placeholder");
    } else {
      node.textContent = "공지사항을 눌러 등록해 보세요!";
      node.classList.add("placeholder");
    }
    $("noticeBar").setAttribute("aria-label", room ? "‘" + room.name + "’ 방 공지사항 편집" : "방 공지사항 편집");
  }

  function makeEmpty(title, sub) {
    var box = el("div", "empty");
    var logo = el("div", "empty-logo");
    logo.appendChild(makeLogoSvg());
    box.appendChild(logo);
    box.appendChild(el("div", "empty-title", title));
    box.appendChild(el("div", "empty-sub", sub));
    return box;
  }

  function buildPhotoNode(m) {
    var pw = el("div", "photo-wrap");
    var url = safeMediaUrl(m.media_url);
    if (!url) {
      pw.appendChild(el("div", "photo-fallback", "사진 주소가 올바르지 않아 보여줄 수 없어요."));
      return pw;
    }
    var img = document.createElement("img");
    img.alt = "공유한 사진";
    img.loading = "lazy";
    img.decoding = "async";
    img.src = url;
    img.addEventListener("click", function () {
      openLightbox(url);
    });
    img.addEventListener("error", function () {
      if (img.parentNode) img.parentNode.removeChild(img);
      var note = el("div", "photo-fallback", "사진을 불러오지 못했어요. 잠시 뒤 다시 열거나 다시 올려 주세요.");
      pw.insertBefore(note, pw.firstChild);
    });
    pw.appendChild(img);
    if (m.body) pw.appendChild(el("div", "photo-caption", m.body));
    return pw;
  }

  function buildVideoNode(m) {
    var vc = el("div", "video-card");
    var url = safeMediaUrl(m.media_url);
    if (!url) {
      vc.appendChild(el("div", "video-fallback", "동영상 주소가 올바르지 않아 보여줄 수 없어요."));
      return vc;
    }
    var v = document.createElement("video");
    v.controls = true;
    v.playsInline = true;
    v.setAttribute("playsinline", "");
    v.setAttribute("webkit-playsinline", "");
    v.preload = "metadata";
    v.src = url;
    v.addEventListener("error", function () {
      if (v.parentNode) v.parentNode.removeChild(v);
      var note = el("div", "video-fallback", "동영상을 불러오지 못했어요. 잠시 뒤 다시 열거나 다시 올려 주세요.");
      vc.insertBefore(note, vc.firstChild);
    });
    vc.appendChild(v);
    if (m.body) vc.appendChild(el("div", "photo-caption", m.body));
    return vc;
  }

  function buildMessageNode(m) {
    var mine = m.sender === state.me;
    var wrap = el("div", "msg " + (mine ? "mine" : "other"));
    wrap.dataset.sender = memberKey(m.sender);
    wrap.dataset.id = m.id;

    var member = memberById(m.sender);
    var meta = el("div", "meta");
    var av = el("span", "avatar-sm", member ? member.emoji : "💬");
    if (member) av.style.background = member.color;
    av.setAttribute("aria-hidden", "true");
    meta.appendChild(av);
    meta.appendChild(el("span", "meta-name", m.sender));
    meta.appendChild(el("span", "meta-time", fmtTime(m.created_at)));
    wrap.appendChild(meta);

    if (m.kind === "sticker") {
      var spec = stickerById(m.body) || STICKERS[0];
      var card = el("div", "sticker-card");
      card.style.background = spec.bg;
      card.style.borderColor = spec.ring;
      card.appendChild(makeStickerSvg(spec, 78));
      var lbl = el("div", "sticker-label", spec.label);
      lbl.style.color = spec.ink;
      card.appendChild(lbl);
      wrap.appendChild(card);
    } else if (m.kind === "image") {
      wrap.appendChild(buildPhotoNode(m));
    } else if (m.kind === "video") {
      wrap.appendChild(buildVideoNode(m));
    } else {
      wrap.appendChild(el("div", "bubble", m.body));
    }

    var acts = el("div", "msg-actions");
    if (m.kind === "text" && m.body) {
      var pin = el("button", "mini-act", "공지로 고정");
      pin.type = "button";
      pin.addEventListener("click", function () {
        saveAnnouncement(m.body);
      });
      acts.appendChild(pin);
    }
    var del = el("button", "mini-act del", "삭제");
    del.type = "button";
    del.addEventListener("click", function () {
      askDelete(m);
    });
    acts.appendChild(del);
    wrap.appendChild(acts);
    return wrap;
  }

  function buildOutboxNode(q) {
    var wrap = el("div", "msg mine outbox-msg");
    wrap.dataset.sender = memberKey(q.sender);
    wrap.dataset.outboxId = q.id;
    var meta = el("div", "meta");
    var mm = memberById(q.sender);
    var av = el("span", "avatar-sm", mm ? mm.emoji : "💬");
    if (mm) av.style.background = mm.color;
    av.setAttribute("aria-hidden", "true");
    meta.appendChild(av);
    meta.appendChild(el("span", "meta-name", q.sender || ""));
    meta.appendChild(el("span", "meta-time", q.failed ? "전송 실패" : "전송 대기 중..."));
    wrap.appendChild(meta);

    if (q.kind === "sticker") {
      var spec = stickerById(q.body) || STICKERS[0];
      var card = el("div", "sticker-card");
      card.style.background = spec.bg;
      card.style.borderColor = spec.ring;
      card.appendChild(makeStickerSvg(spec, 78));
      var lbl = el("div", "sticker-label", spec.label);
      lbl.style.color = spec.ink;
      card.appendChild(lbl);
      wrap.appendChild(card);
    } else {
      wrap.appendChild(el("div", "bubble pending-bubble", q.body));
    }
    wrap.appendChild(
      el("span", "outbox-badge" + (q.failed ? " failed" : ""), q.failed ? "전송하지 못했어요 · 다시 시도해 주세요" : "전송 대기 중...")
    );
    return wrap;
  }

  function renderFeed(forceScroll) {
    var feed = $("feed");
    var nearBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 90;
    clear(feed);

    if (!state.rooms.length) {
      feed.appendChild(makeEmpty("아직 대화방이 없어요", "위의 ‘+ 방 만들기’로 첫 대화방을 만들어 보세요."));
      return;
    }
    if (!state.activeRoomId) {
      feed.appendChild(makeEmpty("대화방을 골라 주세요", "위에서 대화방을 선택하면 메시지가 보여요."));
      return;
    }
    var msgs = state.messages;
    var queued = MODE === "cloud" ? outboxForRoom(state.activeRoomId) : [];
    if (!msgs.length && !state.pending.length && !queued.length) {
      feed.appendChild(makeEmpty("아직 대화가 없어요", "첫 메시지나 이모티콘, 사진을 보내 보세요!"));
      return;
    }

    var lastDay = "";
    msgs.forEach(function (m) {
      var dk = dayKey(m.created_at);
      if (dk !== lastDay) {
        lastDay = dk;
        feed.appendChild(el("div", "day-divider", fmtDayLabel(m.created_at)));
      }
      feed.appendChild(buildMessageNode(m));
    });

    state.pending.forEach(function (p) {
      var wrap = el("div", "msg mine");
      wrap.dataset.sender = memberKey(state.me);
      var meta = el("div", "meta");
      var mm = memberById(state.me);
      var av = el("span", "avatar-sm", mm ? mm.emoji : "💬");
      if (mm) av.style.background = mm.color;
      av.setAttribute("aria-hidden", "true");
      meta.appendChild(av);
      meta.appendChild(el("span", "meta-name", state.me || ""));
      meta.appendChild(el("span", "meta-time", "보내는 중"));
      wrap.appendChild(meta);
      wrap.appendChild(el("div", "bubble pending-bubble", p.text));
      feed.appendChild(wrap);
    });

    queued.forEach(function (q) {
      feed.appendChild(buildOutboxNode(q));
    });

    if (forceScroll || nearBottom) feed.scrollTop = feed.scrollHeight;
  }

  function renderAll() {
    renderMe();
    renderRooms();
    renderNotice();
    renderFeed(false);
  }

  /* ============================================================
     13. 이모티콘 서랍 · 입력줄
     ============================================================ */
  function buildStickerDrawer() {
    var grid = $("stickerGrid");
    clear(grid);
    STICKERS.forEach(function (s) {
      var btn = el("button", "sticker-btn");
      btn.type = "button";
      btn.setAttribute("aria-label", s.label + " 이모티콘 보내기");
      btn.appendChild(makeStickerSvg(s, 46));
      btn.appendChild(el("span", "sticker-btn-label", s.label));
      btn.addEventListener("click", function () {
        closeDrawer();
        sendSticker(s.id);
      });
      grid.appendChild(btn);
    });
  }
  function closeDrawer() {
    $("stickerDrawer").classList.remove("open");
    $("btnSticker").classList.remove("active");
    $("btnSticker").setAttribute("aria-expanded", "false");
  }
  function toggleDrawer() {
    var feed = $("feed");
    var near = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 90;
    var open = $("stickerDrawer").classList.toggle("open");
    $("btnSticker").classList.toggle("active", open);
    $("btnSticker").setAttribute("aria-expanded", open ? "true" : "false");
    if (open && near) feed.scrollTop = feed.scrollHeight;
  }
  function autoGrowInput() {
    var input = $("msgInput");
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 112) + "px";
  }
  function sendFromComposer() {
    var input = $("msgInput");
    var text = String(input.value || "").trim();
    if (!text) return;
    input.value = "";
    input.style.height = "";
    sendText(text);
  }

  /* ============================================================
     14. 보내기 (텍스트 · 이모티콘 · 사진 · 동영상)
     ============================================================ */
  async function sendText(raw) {
    var text = String(raw || "").trim();
    if (!text) return;
    if (!state.activeRoomId) {
      toast("먼저 대화방을 선택해 주세요.");
      return;
    }
    if (MODE === "demo") {
      demoAddMessage({
        id: "demo-" + Date.now().toString(36) + "-" + randStr(4),
        room_id: state.activeRoomId,
        sender: state.me,
        kind: "text",
        body: text,
        media_url: "",
        media_mime: "",
        created_at: new Date().toISOString()
      });
      return;
    }
    if (!isOnlineNow()) {
      enqueueOutbox("text", text);
      return;
    }
    try {
      var res = await getClient()
        .from("messages")
        .insert({ room_id: state.activeRoomId, sender: state.me, kind: "text", body: text })
        .select("*")
        .single();
      if (res.error) throw res.error;
      upsertMessage(dbMsgToLocal(res.data), true);
    } catch (e) {
      if (isNetworkError(e)) {
        enqueueOutbox("text", text);
        return;
      }
      showError("메시지를 보내지 못했어요", friendlyError(e, "insert"));
    }
  }

  async function sendSticker(stickerId) {
    if (!state.activeRoomId) {
      toast("먼저 대화방을 선택해 주세요.");
      return;
    }
    if (MODE === "demo") {
      demoAddMessage({
        id: "demo-" + Date.now().toString(36) + "-" + randStr(4),
        room_id: state.activeRoomId,
        sender: state.me,
        kind: "sticker",
        body: stickerId,
        media_url: "",
        media_mime: "",
        created_at: new Date().toISOString()
      });
      return;
    }
    if (!isOnlineNow()) {
      enqueueOutbox("sticker", stickerId);
      return;
    }
    try {
      var res = await getClient()
        .from("messages")
        .insert({ room_id: state.activeRoomId, sender: state.me, kind: "sticker", body: stickerId })
        .select("*")
        .single();
      if (res.error) throw res.error;
      upsertMessage(dbMsgToLocal(res.data), true);
    } catch (e) {
      if (isNetworkError(e)) {
        enqueueOutbox("sticker", stickerId);
        return;
      }
      showError("이모티콘을 보내지 못했어요", friendlyError(e, "insert"));
    }
  }

  function extFor(name, mime, isImage) {
    var m = /\.([a-z0-9]{2,5})$/i.exec(String(name || ""));
    var ext = m ? m[1].toLowerCase() : "";
    if (ext === "jpeg") ext = "jpg";
    if (ext) return "." + ext;
    var map = {
      "image/jpeg": ".jpg",
      "image/png": ".png",
      "image/gif": ".gif",
      "image/webp": ".webp",
      "image/heic": ".heic",
      "image/heif": ".heif",
      "video/mp4": ".mp4",
      "video/quicktime": ".mov",
      "video/webm": ".webm",
      "video/3gpp": ".3gp"
    };
    return map[mime] || (isImage ? ".jpg" : ".mp4");
  }

  // 큰 사진(3MB 초과)이나 아이폰 HEIC 사진은 화면이 잘 보이도록 JPEG로 부드럽게 줄입니다.
  function prepareImageFile(file) {
    return new Promise(function (resolve) {
      var type = String(file.type || "");
      var name = String(file.name || "");
      var isGif = /gif/i.test(type) || /\.gif$/i.test(name);
      var heic = /heic|heif/i.test(type) || /\.(heic|heif)$/i.test(name);
      var big = file.size > 3 * 1024 * 1024;
      if (isGif || (!heic && !big)) {
        resolve(file);
        return;
      }
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
          var maxSide = 1600;
          var w = img.naturalWidth || img.width || 0;
          var h = img.naturalHeight || img.height || 0;
          if (!w || !h) throw new Error("size");
          if (w > maxSide || h > maxSide) {
            if (w >= h) {
              h = Math.round((h * maxSide) / w);
              w = maxSide;
            } else {
              w = Math.round((w * maxSide) / h);
              h = maxSide;
            }
          }
          var canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext("2d");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          canvas.toBlob(
            function (blob) {
              URL.revokeObjectURL(url);
              if (!blob) {
                resolve(file);
                return;
              }
              if (!heic && blob.size >= file.size) {
                resolve(file);
                return;
              }
              try {
                var base = name.replace(/\.[^.]+$/, "") || "photo";
                resolve(new File([blob], base + ".jpg", { type: "image/jpeg" }));
              } catch (e) {
                resolve(blob);
              }
            },
            "image/jpeg",
            0.85
          );
        } catch (e) {
          URL.revokeObjectURL(url);
          resolve(file);
        }
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        resolve(file);
      };
      img.src = url;
    });
  }

  async function sendMediaFile(file) {
    if (!file) return;
    if (!state.activeRoomId) {
      toast("먼저 대화방을 선택해 주세요.");
      return;
    }
    if (MODE === "cloud" && !isOnlineNow()) {
      showError(
        "사진·동영상은 인터넷이 있을 때 보낼 수 있어요",
        "지금은 오프라인 상태예요.\n인터넷이 연결된 뒤 사진·동영상을 다시 선택해 주세요.\n(글과 이모티콘은 지금도 보내면 전송 대기열에 담아 두고 연결되면 자동으로 보내요.)"
      );
      return;
    }
    var type = String(file.type || "");
    var name = String(file.name || "file");
    var isImage = type.indexOf("image/") === 0 || /\.(jpe?g|png|gif|webp|bmp|heic|heif|avif)$/i.test(name);
    var isVideo = type.indexOf("video/") === 0 || /\.(mp4|mov|m4v|webm|3gp|mkv)$/i.test(name);
    if (!isImage && !isVideo) {
      toast("사진이나 동영상 파일만 보낼 수 있어요.");
      return;
    }
    var kind = isImage ? "image" : "video";
    var limit = isImage ? MAX_PHOTO : MAX_VIDEO;

    if (file.size > limit) {
      showError(
        isImage ? "사진이 너무 커요" : "동영상이 너무 커요",
        (isImage ? "사진은 한 장에 최대 15MB" : "동영상은 한 개에 최대 50MB") +
          "까지 보낼 수 있어요.\n선택한 파일: " +
          fmtSize(file.size) +
          " (" +
          name +
          ")\n\n" +
          (isImage
            ? "아이폰 사진 앱에서 크기를 줄이거나, 화면을 캡처해서 다시 보내 보세요."
            : "동영상을 짧게 자르거나 화질을 낮춰서 다시 보내 보세요.")
      );
      return;
    }

    var pendingId = "p-" + Date.now().toString(36) + "-" + randStr(4);
    state.pending.push({ id: pendingId, kind: kind, name: name, text: (isImage ? "사진" : "동영상") + " 올리는 중…" });
    renderFeed(true);

    try {
      if (MODE === "demo") {
        var objectUrl = URL.createObjectURL(file);
        demoAddMessage({
          id: "demo-" + Date.now().toString(36) + "-" + randStr(4),
          room_id: state.activeRoomId,
          sender: state.me,
          kind: kind,
          body: "",
          media_url: objectUrl,
          media_mime: type || (isImage ? "image/jpeg" : "video/mp4"),
          created_at: new Date().toISOString(),
          demoOnly: true
        });
        toast("미리보기 모드라 이 화면에서만 보여요.");
        return;
      }

      var prepared = isImage ? await prepareImageFile(file) : file;
      var client = getClient();
      var roomId = state.activeRoomId;
      var cleanMime = String(prepared.type || type || (isImage ? "image/jpeg" : "video/mp4"));
      var path = roomId + "/" + Date.now() + "-" + randStr(6) + extFor(prepared.name || name, cleanMime, isImage);
      var up = await client.storage.from(BUCKET).upload(path, prepared, {
        contentType: cleanMime,
        cacheControl: "31536000",
        upsert: false
      });
      if (up.error) throw up.error;

      var pub = client.storage.from(BUCKET).getPublicUrl(path);
      var mediaUrl = pub && pub.data ? pub.data.publicUrl : "";
      if (!mediaUrl) throw new Error("업로드한 파일 주소를 만들지 못했어요.");

      var ins = await client
        .from("messages")
        .insert({
          room_id: roomId,
          sender: state.me,
          kind: kind,
          body: "",
          media_url: mediaUrl,
          media_mime: cleanMime
        })
        .select("*")
        .single();
      if (ins.error) {
        try {
          await client.storage.from(BUCKET).remove([path]);
        } catch (e2) {}
        throw ins.error;
      }
      upsertMessage(dbMsgToLocal(ins.data), true);
    } catch (e) {
      if (isNetworkError(e)) {
        showError(
          isImage ? "인터넷에 연결되지 않아 사진을 보내지 못했어요" : "인터넷에 연결되지 않아 동영상을 보내지 못했어요",
          "인터넷이 연결된 뒤 다시 보내 주세요.\n(글과 이모티콘은 오프라인일 때도 전송 대기열에 담아 두고 연결되면 자동으로 보내요.)"
        );
      } else {
        showError(isImage ? "사진을 보내지 못했어요" : "동영상을 보내지 못했어요", friendlyError(e, "upload"));
      }
    } finally {
      state.pending = state.pending.filter(function (p) {
        return p.id !== pendingId;
      });
      renderFeed(false);
    }
  }

  function onFilePicked(e) {
    var input = e.target;
    var file = input.files && input.files[0];
    input.value = "";
    if (!file) return;
    sendMediaFile(file);
  }

  /* ============================================================
     15. 삭제 · 공지 · 방 만들기 · 사진 크게 보기
     ============================================================ */
  function openLightbox(url) {
    var safe = safeMediaUrl(url);
    if (!safe) return;
    $("lightboxImg").src = safe;
    openModal("photoModal");
  }

  function storagePathFromUrl(url) {
    var marker = "/storage/v1/object/public/" + BUCKET + "/";
    var i = String(url || "").indexOf(marker);
    if (i === -1) return null;
    var rest = String(url).slice(i + marker.length).split("?")[0];
    try {
      return decodeURIComponent(rest);
    } catch (e) {
      return rest;
    }
  }

  function askDelete(m) {
    pendingDelete = m;
    $("delModalDesc").textContent =
      m.kind === "image" || m.kind === "video"
        ? "지운 사진·동영상은 가족 모두의 화면에서 사라지고 되돌릴 수 없어요."
        : "지운 메시지는 가족 모두의 화면에서 사라지고 되돌릴 수 없어요.";
    openModal("delModal");
  }

  async function confirmDelete() {
    var m = pendingDelete;
    pendingDelete = null;
    closeModal("delModal");
    if (!m) return;
    if (MODE === "demo") {
      if (m.demoOnly && m.media_url) {
        try {
          URL.revokeObjectURL(m.media_url);
        } catch (e) {}
      }
      demo.messages[m.room_id] = (demo.messages[m.room_id] || []).filter(function (x) {
        return x.id !== m.id;
      });
      persistDemo();
      state.messages = state.messages.filter(function (x) {
        return x.id !== m.id;
      });
      renderFeed(false);
      toast("삭제했어요.");
      return;
    }
    try {
      var client = getClient();
      if (m.media_url) {
        var p = storagePathFromUrl(m.media_url);
        if (p) {
          try {
            await client.storage.from(BUCKET).remove([p]);
          } catch (e2) {}
        }
      }
      var res = await client.from("messages").delete().eq("id", m.id);
      if (res.error) throw res.error;
      onRealtimeDelete(m.id);
      toast("삭제했어요.");
    } catch (e) {
      showError("메시지를 지우지 못했어요", friendlyError(e, "delete"));
    }
  }

  function openNoticeModal() {
    var room = currentRoom();
    if (!room) {
      toast("먼저 대화방을 선택해 주세요.");
      return;
    }
    $("noticeInput").value = room.announcement || "";
    openModal("noticeModal");
    setTimeout(function () {
      try {
        $("noticeInput").focus();
      } catch (e) {}
    }, 60);
  }

  async function submitNotice() {
    var txt = $("noticeInput").value;
    closeModal("noticeModal");
    await saveAnnouncement(txt);
  }

  async function saveAnnouncement(text) {
    var room = currentRoom();
    if (!room) {
      toast("먼저 대화방을 선택해 주세요.");
      return;
    }
    var val = String(text || "")
      .trim()
      .slice(0, 200);
    if (MODE === "demo") {
      room.announcement = val;
      persistDemo();
      renderNotice();
      toast(val ? "공지사항을 고정했어요!" : "공지사항을 비웠어요.");
      return;
    }
    try {
      var res = await getClient().from("rooms").update({ announcement: val }).eq("id", room.id).select("*").single();
      if (res.error) throw res.error;
      room.announcement = res.data && typeof res.data.announcement === "string" ? res.data.announcement : val;
      cacheRooms(state.rooms);
      renderNotice();
      toast(val ? "공지사항을 고정했어요!" : "공지사항을 비웠어요.");
    } catch (e) {
      showError("공지를 저장하지 못했어요", friendlyError(e, "update"));
    }
  }

  function openRoomModal() {
    $("roomNameInput").value = "";
    $("roomEmojiInput").value = "🎈";
    $("roomNoticeInput").value = "";
    openModal("roomModal");
    setTimeout(function () {
      try {
        $("roomNameInput").focus();
      } catch (e) {}
    }, 60);
  }

  async function submitRoom() {
    var ok = await createRoom($("roomNameInput").value, $("roomEmojiInput").value, $("roomNoticeInput").value);
    if (ok) closeModal("roomModal");
  }

  async function createRoom(name, emoji, announcement) {
    var cleanName = String(name || "")
      .trim()
      .slice(0, 24);
    var cleanEmoji = String(emoji || "")
      .trim()
      .slice(0, 8) || "💬";
    var cleanAnn = String(announcement || "")
      .trim()
      .slice(0, 160);
    if (!cleanName) {
      toast("방 이름을 입력해 주세요.");
      return false;
    }
    if (findRoomByName(cleanName)) {
      toast("같은 이름의 방이 이미 있어요.");
      return false;
    }
    if (MODE === "demo") {
      var id = "room-" + Date.now().toString(36) + "-" + randStr(4);
      var room = { id: id, name: cleanName, emoji: cleanEmoji, announcement: cleanAnn, created_at: new Date().toISOString() };
      demo.rooms.push(room);
      demo.messages[id] = [];
      persistDemo();
      state.rooms.push(room);
      selectRoom(id);
      toast("새 대화방을 만들었어요!");
      return true;
    }
    try {
      var res = await getClient()
        .from("rooms")
        .insert({ name: cleanName, emoji: cleanEmoji, announcement: cleanAnn })
        .select("*")
        .single();
      if (res.error) throw res.error;
      var created = dbRoomToLocal(res.data);
      if (!findRoom(created.id)) state.rooms.push(created);
      cacheRooms(state.rooms);
      selectRoom(created.id);
      toast("새 대화방을 만들었어요!");
      return true;
    } catch (e) {
      showError("방을 만들지 못했어요", friendlyError(e, "insert"));
      return false;
    }
  }

  /* ============================================================
     16. 내 정보 (이름 바꾸기 · 나가기)
     ============================================================ */
  function openProfileModal() {
    if (!state.me) return;
    profilePick = state.me;
    renderProfileMembers();
    openModal("profileModal");
  }
  function saveProfile() {
    if (!profilePick) {
      toast("이름을 골라 주세요.");
      return;
    }
    var changed = profilePick !== state.me;
    state.me = profilePick;
    lsSet(LS_PROFILE, JSON.stringify({ member: profilePick, at: Date.now() }));
    closeModal("profileModal");
    renderMe();
    renderFeed(false);
    if (changed) toast(state.me + " 이름으로 바꿨어요.");
  }
  function logout() {
    lsRemove(LS_PROFILE);
    closeModal("profileModal");
    unsubscribeAll();
    state.me = null;
    state.rooms = [];
    state.messages = [];
    state.activeRoomId = null;
    state.pending = [];
    state.unread = {};
    renderAll();
    openGate("");
    toast("나왔어요. 다른 가족으로 다시 들어올 수 있어요.");
  }

  /* ============================================================
     17. Service Worker · 화면 높이(키보드 대응) · 이벤트 연결
     ============================================================ */
  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    var proto = location.protocol;
    if (proto !== "https:" && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") return;
    // 알림을 누르면 서비스 워커가 ‘이 대화방을 열어 주세요’ 메시지를 보내옵니다.
    if (navigator.serviceWorker && typeof navigator.serviceWorker.addEventListener === "function") {
      navigator.serviceWorker.addEventListener("message", function (ev) {
        var d = ev && ev.data;
        if (!d || d.type !== "lee3yoo-open-room" || !d.roomId) return;
        if (state.me && findRoom(d.roomId)) selectRoom(d.roomId);
        else pendingRoomFromUrl = d.roomId;
      });
    }
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("./sw.js").catch(function () {});
    });
  }

  function setupViewportHeight() {
    if (!window.visualViewport) return;
    function apply() {
      var h = window.visualViewport.height;
      if (h > 120) document.documentElement.style.setProperty("--app-h", Math.round(h) + "px");
    }
    window.visualViewport.addEventListener("resize", apply);
    apply();
  }

  function bindEvents() {
    $("gateForm").addEventListener("submit", handleGateSubmit);
    $("gateCode").addEventListener("input", function () {
      $("gateError").hidden = true;
    });

    $("btnProfile").addEventListener("click", openProfileModal);
    $("btnSaveProfile").addEventListener("click", saveProfile);
    $("btnLogout").addEventListener("click", logout);
    $("btnPush").addEventListener("click", onPushButtonClick);
    $("outboxRetry").addEventListener("click", retryOutboxNow);

    $("noticeBar").addEventListener("click", openNoticeModal);
    $("noticeBar").addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openNoticeModal();
      }
    });
    $("btnSaveNotice").addEventListener("click", submitNotice);
    $("btnSaveRoom").addEventListener("click", submitRoom);
    $("btnConfirmDel").addEventListener("click", confirmDelete);

    $("btnSticker").addEventListener("click", toggleDrawer);
    $("btnPhoto").addEventListener("click", function () {
      $("photoInput").click();
    });
    $("btnVideo").addEventListener("click", function () {
      $("videoInput").click();
    });
    $("photoInput").addEventListener("change", onFilePicked);
    $("videoInput").addEventListener("change", onFilePicked);

    $("btnSend").addEventListener("click", sendFromComposer);
    $("msgInput").addEventListener("keydown", function (e) {
      if (e.key !== "Enter" || e.shiftKey) return;
      if (IS_TOUCH) return; // 휴대폰에서는 줄바꿈, ‘보내기’ 버튼으로 전송
      e.preventDefault();
      sendFromComposer();
    });
    $("msgInput").addEventListener("input", autoGrowInput);

    $("btnDemoBannerHide").addEventListener("click", function () {
      lsSet(LS_DEMO_BANNER, "1");
      $("demoBanner").hidden = true;
    });
    $("btnInstallBannerHide").addEventListener("click", function () {
      lsSet(LS_INSTALL_BANNER, "1");
      $("installBanner").hidden = true;
    });
    $("connRetry").addEventListener("click", retryConnect);

    var closers = document.querySelectorAll("[data-close]");
    for (var i = 0; i < closers.length; i++) {
      (function (btn) {
        btn.addEventListener("click", function () {
          closeModal(btn.getAttribute("data-close"));
        });
      })(closers[i]);
    }
    var bgs = document.querySelectorAll(".modal-bg");
    for (var j = 0; j < bgs.length; j++) {
      (function (bg) {
        bg.addEventListener("click", function (e) {
          if (e.target === bg) bg.classList.remove("open");
        });
      })(bgs[j]);
    }
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeAllModals();
    });
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) return;
      updateOfflineChip();
      if (MODE === "cloud" && state.me) {
        maybeFlushOutbox();
        if (state.activeRoomId) softRefresh();
      }
    });
    window.addEventListener("online", handleOnlineEvent);
    window.addEventListener("offline", handleOfflineEvent);
    window.addEventListener("focus", function () {
      updateOfflineChip();
      maybeFlushOutbox();
    });
    // 연결이 돌아온 줄 모를 때를 대비해 가끔씩 대기열을 다시 보냅니다.
    if (typeof setInterval === "function") {
      setInterval(function () {
        if (document.hidden) return;
        if (MODE === "cloud" && state.me && state.outbox.length && isOnlineNow()) flushOutbox();
      }, OUTBOX_RETRY_MS);
    }
  }

  /* ============================================================
     18. 시작!
     ============================================================ */
  function init() {
    registerServiceWorker();
    buildStaticLogos();
    buildStickerDrawer();
    bindEvents();
    setupViewportHeight();
    pendingRoomFromUrl = readRoomFromUrl();
    updateOfflineChip();
    setupPush();
    var saved = loadSavedProfile();
    if (saved) {
      enterApp(saved);
    } else {
      openGate("");
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
