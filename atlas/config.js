// 새 아틀라스 설정. 여기 값만 바꾸면 된다.

// 화면 왼쪽 위 이름
export const SITE_NAME = '회현 아틀라스';

// 로그인을 허용하는 구글 계정 주소 끝자리 (교육청 AIEP 계정). 실제 검사는 서버(sr_email)가 한다
export const ALLOWED_DOMAIN = 'ai.jbedu.kr';

// 회현 아고라 주소 (위쪽 "아고라로" 링크)
export const AGORA_URL = 'https://kyungdaelab.github.io/agora/';

// Supabase 연결: 회현 아고라와 같은 프로젝트를 쓴다 (선생님 계정 · 승인을 그대로 쓰기 위해).
//   값 위치: Supabase 대시보드 → Project Settings → API Keys. 'Secret keys' 는 절대 여기에 넣지 않는다.
//   두 값을 비우거나 주소 끝에 ?demo 를 붙이면 "연습 모드"(서버 없이 이 브라우저에만 저장).
export const SUPABASE_URL = 'https://xublfeuzdvlcbbwhupgm.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_BbhryEZCIeCFYN-wZZsUjw_eXpu7dqA';   // 'Publishable key' (sb_publishable_ 로 시작)

// 서버 함수 이름 (db/functions/atlas-ai). 구글 드라이브 연결과 AI 자동 채우기를 맡는다
export const AI_FUNCTION = 'atlas-ai';
