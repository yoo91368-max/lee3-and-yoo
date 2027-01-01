# 🏠 이쓰리그리고유씨 — 우리 가족 비밀 메신저 (PWA)

아빠 · 채령 · 지원 · 엄마, 우리 가족 네 사람만 쓰는 메신저 앱이에요.
**설치할 앱스토어도, 빌드 과정도 없어요.** 폴더를 GitHub Pages나 Vercel에 올리면 끝이고,
휴대폰 홈 화면에 추가하면 일반 앱처럼 전체 화면으로 열려요.

- 실시간 대화: **Supabase Realtime**으로 가족의 새 메시지·공지·새 방이 바로바로 보여요.
- 사진·동영상: **Supabase Storage**(`family-media` 버킷)에 올리고 채팅방 안에서 바로 재생돼요.
  (사진은 누르면 크게 보기, 동영상은 말풍선 안에서 `재생` 버튼으로 재생)
- 고정 공지: 방 맨 위 코랄색 자석 메모를 누르면 수정, 메시지의 `공지로 고정`을 누르면 그 글이 공지가 돼요.
- 가족 이모티콘 12종, 방 여러 개(`+ 방 만들기`), 메시지 삭제, 다크 모드 자동 대응.

---

## 📁 파일 구성

| 파일 | 설명 |
| --- | --- |
| `index.html` | 앱 화면(입장 게이트 + 메신저). 빌드 없이 바로 열려요 |
| `styles.css` | 민트 냉장고 문 & 자석 메모 스타일(라이트/다크 모드) |
| `config.js` | **여기에 Supabase 주소 · anon key · 입장 코드를 적어요** |
| `app.js` | 전체 동작 로직(입장, 방, 실시간, 공지, 이모티콘, 사진·동영상, 삭제) |
| `manifest.json` | PWA 매니페스트(홈 화면 이름·아이콘·테마색) |
| `sw.js` | 오프라인 앱 셸 캐시용 서비스 워커(Supabase 응답은 절대 캐시하지 않음) |
| `icons/icon-192.png`, `icons/icon-512.png` | 앱 아이콘 |
| `supabase-setup.sql` | Supabase SQL Editor에 붙여넣고 한 번 실행하는 설치 SQL |
| `README.md` | 지금 읽고 있는 이 안내서 |

---

## 👀 먼저 30초 미리보기 (설치 전에 맛보기)

`config.js`를 아직 고치지 않은 상태에서 `index.html`을 열면 **미리보기 모드**로 바로 동작해요.
- 입장 코드에 `2027`을 입력하고 가족을 고르면 끝!
- 메시지·이모티콘·공지·방 만들기·삭제는 이 기기(브라우저 저장소)에만 저장돼요.
- 사진·동영상은 그 화면에서만 보이고 저장되지는 않아요.
- 화면 위쪽에 "미리보기 모드예요" 안내가 뜨고, `config.js`를 채우면 사라져요.

> 미리보기 모드에서 만든 내용은 실제 가족 메신저와 이어지지 않아요. 아래 ①~③을 하면 진짜 가족 메신저가 열려요.

---

## ⚡ 5분 설치 가이드

준비물: 구글 계정(또는 GitHub 계정), Supabase 무료 계정. 컴퓨터가 편해요(휴대폰도 가능).

### ① Supabase 프로젝트 만들기 + SQL 실행 + `family-media` 버킷

1. <https://supabase.com> → **Start your project** → 로그인(Google/GitHub 가능).
2. **New project**
   - Name: `lee3-and-yoo` (아무거나)
   - Database Password: 잘 적어 두세요(앱에서는 안 써요)
   - Region: **Northeast Asia (Seoul)** 추천 → **Create new project** (1~2분 기다림)
3. 왼쪽 메뉴 **SQL Editor** → **New query** →
   이 폴더의 `supabase-setup.sql` 파일 내용을 **전체 복사해서 붙여넣기** → 오른쪽 아래 **Run** (또는 Ctrl+Enter).
   - 한 번에 아래가 만들어져요:
     - `rooms`, `messages` 테이블 + 인덱스 + RLS 정책
     - Realtime 발행 설정(`rooms`, `messages`)
     - 기본 방 3개(`이쓰리그리고유씨`, `채령이와 엄마`, `지원이와 엄마`)와 첫 인사 메시지
     - Storage 버킷 `family-media`(공개)와 사진·동영상 접근 정책
4. 잘 됐는지 확인:
   - 왼쪽 **Table Editor** → `rooms`에 방 3개, `messages`에 인사 메시지 3개가 보이면 성공!
   - 왼쪽 **Storage** → `family-media` 버킷이 보이면 성공!
   - 혹시 Storage 버킷이 안 보이면 직접 만들어요: **Storage → New bucket** → 이름 `family-media` → **Public bucket 켜기** → Create.
     그리고 `supabase-setup.sql`의 ④ Storage 정책 부분만 다시 실행하면 돼요.

> 💡 SQL을 여러 번 실행해도 방·인사 메시지가 중복되지 않게 작성해 두었어요.

### ② `config.js`에 주소 · anon key · 입장 코드 입력

1. Supabase 왼쪽 아래 **Project Settings(⚙️) → API** (또는 **Data API**)로 들어가요.
2. 두 값을 복사해요.
   - **Project URL** → `https://xxxxxxxxxxxx.supabase.co` 형태
   - **Project API keys → `anon` `public`** → `eyJhbGciOi...`로 시작하는 긴 문자열
3. `config.js`를 메모장/편집기로 열어 아래처럼 바꿔요.

```js
window.FAMILY_APP_CONFIG = {
  SUPABASE_URL: "https://xxxxxxxxxxxx.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOi...아주-긴-anon-key...",
  FAMILY_INVITE_CODE: "2027"   // 우리 집만 아는 코드로 바꿔도 돼요 (예: "0415", "yoo123")
};
```

> ⚠️ `anon` 키는 브라우저에 들어가는 **공개 키**예요. `service_role` 키(비밀 키)는 절대 넣지 마세요!
> 자세한 보안 설명은 아래 ⑤를 읽어 주세요.

### ③ GitHub Pages 또는 Vercel에 올리기 (드래그 앤 드롭)

**A. GitHub Pages (무료, 추천)**

1. <https://github.com> → 오른쪽 위 **+ → New repository**
   - Repository name: `lee3-and-yoo-pwa` → **Public** → **Create repository**
2. 생성된 화면에서 **uploading an existing file** 링크 클릭
   (또는 **Add file → Upload files**)
3. 이 폴더(`lee3-and-yoo-pwa`) **안의 파일 전부**를 드래그해서 올려요.
   - `index.html`, `styles.css`, `app.js`, `config.js`, `manifest.json`, `sw.js`, `supabase-setup.sql`, `README.md`
   - **`icons` 폴더는 폴더째** 올려야 `icons/icon-192.png` 경로가 유지돼요.
4. 아래 **Commit changes** 클릭.
5. 저장소 상단 **Settings → Pages**
   - Source: **Deploy from a branch**
   - Branch: **main** / **/ (root)** → **Save**
6. 1~2분 뒤 위쪽에 주소가 떠요:
   `https://<내-깃허브-아이디>.github.io/lee3-and-yoo-pwa/`
   → 이 주소를 가족들에게 보내면 끝!

**B. Vercel (대안, 역시 무료)**

1. <https://vercel.com> → 로그인 → **Add New… → Project**
2. 이 폴더를 드래그 앤 드롭(또는 GitHub 저장소 연결) → Framework Preset: **Other**
   → Build Command·Output Directory는 비워 둔 그대로 → **Deploy**
3. `https://lee3-and-yoo-pwa.vercel.app` 같은 주소가 생겨요.

**나중에 고칠 때**: `config.js` 등 파일을 다시 업로드(커밋)하면 돼요. 서비스 워커가 "네트워크 우선"이라
온라인 상태에서 새로고침하면 바로 최신 버전이 보여요.

### ④ 휴대폰 홈 화면에 추가 (앱처럼 설치)

**아이폰 (Safari 필수!)**

1. **카카오톡·네이버 등 인앱 브라우저 말고, Safari**로 위 주소를 열어요.
2. 하단 가운데 **공유 버튼(□↑)** → 아래로 스크롤 → **홈 화면에 추가** → **추가**.
3. 홈 화면의 🏠 아이콘으로 열면 주소창 없는 **전체 화면 앱**처럼 동작해요.

**안드로이드 (Chrome)**

1. Chrome으로 위 주소를 열어요.
2. 오른쪽 위 **⋮** → **앱 설치** (또는 **홈 화면에 추가**) → **설치**.
3. 홈 화면 아이콘으로 열면 전체 화면 앱처럼 동작해요.

**가족 모두 각자 휴대폰에서**: 같은 주소를 열고 → **같은 입장 코드** → 자기 이름(엄마/아빠/채령/지원)을 고르면 돼요.
한 번 들어가면 그 휴대폰에 기억되니 다음부터는 바로 열려요. 이름을 바꾸거나 나가려면 오른쪽 위 이름 버튼(▾)을 누르세요.

### ⑤ 용량 · 보안 주의사항

**용량 (Supabase 무료 티어 기준 — 정책은 바뀔 수 있으니 대시보드에서 확인하세요)**

| 항목 | 무료 티어 한도 | 이 앱에서의 모습 |
| --- | --- | --- |
| Storage | 1 GB | 사진 수백~수천 장 또는 짧은 동영상 몇십 개 수준 |
| 단일 파일 | 최대 50 MB | 앱에서 동영상 50MB·사진 15MB로 미리 막아요 |
| Database | 500 MB | 글자 메시지는 아주 오랫동안 쌓여요 |
| 트래픽(egress) | 월 5 GB | 사진·동영상을 많이 다시 볼수록 소모 |
| 프로젝트 일시정지 | 1주일 미사용 시 | 대시보드에서 클릭 한 번으로 깨울 수 있어요 |

- 큰 사진(3MB 초과)과 아이폰 **HEIC** 사진은 올릴 때 자동으로 긴 변 1600px JPEG로 줄여서 올라가요.
- 오래된 사진·동영상은 채팅방에서 `삭제`하면 Storage에서도 함께 지워져요.
- 용량이 걱정되면 Storage → `family-media`에서 오래된 파일을 직접 정리할 수 있어요.

**보안 — 꼭 읽어 주세요**

- 이 앱은 **소규모 가족용 "편의상 비공개" 설정**이에요. `supabase-setup.sql`은 `anon` 키로
  `rooms`·`messages`·`family-media`에 접근할 수 있게 열어 두었어요.
- `anon` 키는 웹페이지 소스에 들어가는 공개 키이고, **입장 코드는 화면의 문지기 역할**만 해요.
  (서버가 코드를 검사하는 게 아니라 앱 화면에서 막는 것이라, 마음먹고 파고드는 사람에게는 뚫릴 수 있어요.)
- 그래서:
  1. 배포 주소와 `config.js`(anon 키)는 **가족 밖에 공유하지 마세요.** (GitHub 저장소는 Private로 바꿔도 되지만 Pages는 Public이어야 무료예요.)
  2. 입장 코드는 다른 곳에서 쓰지 않는 우리 집만의 코드로 바꿔 주세요.
  3. 민감한 개인정보(주민번호, 비밀번호, 카드번호 등)는 메신저에 올리지 마세요.
- **입장 코드 바꾸는 법**: `config.js`의 `FAMILY_INVITE_CODE`를 고쳐 다시 올리면 돼요.
  이미 들어간 휴대폰은 저장된 이름으로 계속 쓰이고, **새 기기 입장에만 새 코드**가 필요해요.
  기존 기기에도 새 코드를 다시 요구하게 하려면 그 휴대폰에서 이름 버튼(▾) → **나가기** 후 새 코드로 다시 들어오면 돼요.
- 더 단단한 잠금이 필요하면 Supabase **Authentication**(이메일 로그인 등)으로 업그레이드할 수 있어요.
  방법은 `supabase-setup.sql` 맨 아래 "선택: Auth로 업그레이드" 주석을 참고하세요.

**알림 안내**

- 이 기본 버전에는 **푸시 알림이 없어요.** 앱이 열려 있거나 다시 앞으로 나오면 새 메시지가 실시간으로 반영돼요.
- 잠금 화면 알림(웹 푸시)은 VAPID 키 발급 + Supabase Edge Function 같은 추가 설정이 필요해요.
  (아이폰은 홈 화면에 추가한 PWA에서 iOS 16.4 이상만 웹 푸시를 지원해요.)

---

## 🩺 문제 해결 (FAQ)

| 증상 | 해결 |
| --- | --- |
| "미리보기 모드예요" 안내가 계속 떠요 | `config.js`의 `SUPABASE_URL`·`SUPABASE_ANON_KEY`가 `YOUR_...` 그대로이거나, 수정한 파일이 배포되지 않았어요. |
| "Supabase에 연결하지 못했어요" | URL·anon key가 맞는지, 인터넷이 되는지, `supabase-setup.sql`을 실행했는지 확인해요. |
| 사진 올릴 때 `Bucket not found` | Storage에 `family-media` 버킷(Public)이 있는지 확인하고 SQL을 다시 실행해요. |
| 실시간 반영이 안 돼요(새로고침하면 보여요) | SQL의 Realtime 부분(`alter publication supabase_realtime add table ...`, `replica identity full`)이 실행됐는지 확인해요. Database → Publications에서 `supabase_realtime`에 두 테이블이 켜져 있어야 해요. |
| 사진은 올라가는데 다른 휴대폰에서 안 보여요 | 잠깐 기다렸다가 아래로 당겨 새로고침하거나 앱을 다시 열어 보세요. (앱이 다시 앞으로 나올 때 자동 새로고침돼요) |
| `config.js`를 고쳤는데 그대로예요 | 커밋/배포 여부 확인 후 새로고침. 그래도 그대로면 브라우저 캐시를 비우거나 시크릿 창에서 확인해요. |
| 입장 코드를 잊었어요 | `config.js`의 `FAMILY_INVITE_CODE` 값이 우리 집 코드예요. |
| 아이폰에서 "홈 화면에 추가"가 안 보여요 | Safari가 아닌 인앱 브라우저예요. 꼭 **Safari**로 열어 주세요. |

---

## 🛠 개발 메모

- **빌드 도구 없음**: `@supabase/supabase-js@2`, Pretendard, Jua는 CDN에서 불러와요. 오프라인이면 시스템 폰트·캐시로 자동 대체돼요.
- **XSS 방지**: 사용자가 보낸 글자(메시지·이름·공지·방 이름)는 모두 `textContent`로만 그려요. `innerHTML`을 쓰지 않아요.
- **서비스 워커**: 같은 출처의 앱 셸만 네트워크 우선으로 캐시하고, Supabase API(`/rest/v1`, `/storage/v1`, `/realtime/v1`, `/auth/v1`)와 CDN 응답은 가로채지 않아요.
- **데이터 모델**
  - `rooms(id uuid, name, emoji, announcement, created_at)`
  - `messages(id uuid, room_id → rooms.id, sender ∈ {엄마, 아빠, 채령, 지원}, kind ∈ {text, sticker, image, video}, body, media_url, media_mime, created_at)`
- **Storage 경로**: `family-media/<room_id>/<timestamp>-<random>.<ext>`
- **입장 정보 저장**: `localStorage`의 `lee3yoo_profile_v1` (이름만 저장, 헤더의 이름 버튼으로 변경·나가기)
- **앱 이름·색 바꾸기**: `index.html`의 `<title>`·`meta theme-color`, `manifest.json`, `styles.css`의 `:root` 색 변수

즐거운 가족 수다 되세요! 💚
