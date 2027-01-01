/*
 * 이쓰리그리고유씨 — 설정 파일
 * ------------------------------------------------
 * 아래 세 값을 채우면 가족 모두와 실시간으로 대화할 수 있어요.
 * 아직 비워 두면(= YOUR_... 그대로) '미리보기 모드'로 열려서
 * 이 기기에서만 보이는 체험용 화면이 바로 동작합니다.
 *
 * 1) SUPABASE_URL      : Supabase 프로젝트 → Settings → API → Project URL
 *                        (예: https://abcdefghijklmn.supabase.co)
 * 2) SUPABASE_ANON_KEY : Settings → API → Project API keys → anon public
 * 3) FAMILY_INVITE_CODE: 우리 집만 아는 입장 코드 (기본값 "2027", 원하는 숫자·글자로 바꾸세요)
 * 4) VAPID_PUBLIC_KEY  : 웹 푸시 알림용 공개 키(브라우저에 공개되는 키, 비밀 값 아님).
 *                        짝이 되는 비밀 키(VAPID_PRIVATE_KEY)는 Supabase Edge Function 비밀값에만 넣습니다.
 *
 * ※ anon key는 브라우저에 공개되는 키예요. 소규모 가족용 '편의상 비공개' 설정이며,
 *    자세한 보안 설명은 README.md의 ⑤번 항목을 꼭 읽어 주세요.
 */
window.FAMILY_APP_CONFIG = {
  SUPABASE_URL: "https://jxzoitrkouhtttcbqwwv.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_xdxpVHGwlRX0tOzFIqiNSQ_RvaIAuh4",
  FAMILY_INVITE_CODE: "2027",
  VAPID_PUBLIC_KEY: "BOswMaWCzBqU5W9bc7WZfkEin51etkX1ARTc_0jFmXXwJ5oiR8b-L3R0ijZAKgpqfKtKlfBfupNroQdIa81yVlo"
};
