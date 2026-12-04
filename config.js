// 교무실 홈페이지 설정. 여기 값만 바꾸면 된다.

// 화면 왼쪽 위에 보이는 이름
//   SITE_NAME : 로그인 화면과 학생 화면 (학생 · 선생님이 함께 들어오는 입구)
//   STAFF_NAME: 선생님이 로그인한 뒤
export const SITE_NAME = '회현 아고라';
export const STAFF_NAME = '온라인 교무실';

// 로그인을 허용하는 구글 계정 주소 끝자리 (교육청 AIEP 계정)
export const ALLOWED_DOMAIN = 'ai.jbedu.kr';

// 다이나미스 화면 위에 보이는 학기 이름
export const DYNAMIS_TERM = '2027학년도 1학기';

// Supabase 연결. 두 값을 비워 두면 "연습 모드"로 열린다 (실제 로그인 없이 화면만 둘러보기).
//   값 위치: Supabase 대시보드 → Project Settings → API Keys
//   ※ 'Secret keys' 는 절대 여기에 넣지 않는다.
export const SUPABASE_URL = 'https://xublfeuzdvlcbbwhupgm.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_BbhryEZCIeCFYN-wZZsUjw_eXpu7dqA';   // 'Publishable key' (sb_publishable_ 로 시작)
