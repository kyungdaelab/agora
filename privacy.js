// 개인정보 처리 안내 (#/privacy). 누구나(로그인 없이도) 읽는다.
//   안내 글은 이 파일에 있고, 학교가 정할 칸(학교 이름 · 책임자 · 담당자 · 연락처 · 시행일 · 추가 안내)만 총 관리자가 화면에서 적는다 (db/0038_privacy_yearend.sql 의 sr_privacy)
//   시행일을 적기 전까지는 "학교 검토 전 초안" 표시가 붙는다.
//   ※ 이 글은 학교의 개인정보 보호 담당자가 검토해야 하는 초안이다. 기능이 바뀌면(새 방, 새로 모으는 항목) 여기 표도 같이 고친다.
import { DEMO, rpc, api } from './api.js';
import { tell } from './ask.js';

const KEY = 'sr_privacy_demo';
const get = () => (DEMO ? Promise.resolve(JSON.parse(localStorage.getItem(KEY) || '{}'))
  : rpc('sr_privacy').catch((e) => { if (/sr_privacy|schema cache|does not exist/i.test(e.message)) return { missing: true }; throw e; }));
const put = (v) => (DEMO ? (localStorage.setItem(KEY, JSON.stringify({ ...v, updated: new Date().toISOString().slice(0, 10) })), Promise.resolve()) : rpc('sr_privacy_set', { p: v }));

function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e) e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...kids.flat(2).filter((x) => x != null && x !== false));
  return e;
}

// 무엇을 왜 모으는지 (기능 · 모으는 항목 · 목적 · 보관 장소 · 보관 기간)
const ITEMS = [
  ['선생님 계정', '교육청 계정 메일, 이름, 담당 업무', '로그인, 권한 확인, 승인', '서버(가)', '근무하는 동안 (전출 · 퇴직 때 삭제)'],
  ['학생 계정', '학교 계정(아이디 · 메일), 학번, 이름', '로그인, 학급 · 학년별 안내', '서버(가)', '재학하는 동안 (졸업 · 전출 때 삭제)'],
  ['성적확인서 · 서명', '학번, 이름, 모둠, 점수 · 평가 내용 · 피드백, 서명 그림, 서명 · 열람 시각', '수행평가 결과 확인과 확인 서명', '서버(가)', '해당 학년도 끝까지 → 학교 보관 후 서버에서 삭제'],
  ['가정통신문 · 동의서', '학번, 이름, 서명 · 표시 그림(학생 · 보호자), 제출 시각', '안내 전달, 동의 · 회신 확인', '서버(가)', '해당 학년도 끝까지 → 학교 보관 후 서버에서 삭제'],
  ['프로세스 저널', '학생이 쓴 글, 올린 사진 · 영상 · 음악, 선생님 피드백, 모둠 · 역할, 선생님 관찰 기록(학생에게 보이지 않음)', '수업 과정 기록과 피드백', '서버(가), 사진 · 영상은 담당 선생님의 구글 드라이브(나)', '해당 학년도 끝까지 → 학교 보관 후 서버에서 삭제'],
  ['자율동아리(방과후)', '학번, 이름, 출석, 지도 내용', '출석부 관리', '서버(가)', '해당 학년도 끝까지 → 학교 보관 후 서버에서 삭제'],
  ['회현 다이나미스(SA)', '학번, 이름, 활동 계획 · 성찰, 지도교사 확인', '봉사활동(SA) 계획과 성찰 확인', '서버(가)', '해당 학년도 끝까지 → 학교 보관 후 서버에서 삭제'],
  ['교원 이수증', '선생님이 올린 이수증 파일, 이름', '연수 이수 확인', '서버(가) 또는 학교 네이버 웍스(다)', '학교가 정한 연수 기록 보관 기간'],
  ['이용 기록', '성적확인서 열람 · 인쇄 시각, 관리자의 백업 · 정리 기록', '부정 이용 방지, 관리 기록', '서버(가)', '열람 기록은 성적확인서와 함께 삭제, 관리 기록은 학교가 정한 기간'],
];
// 개인정보를 맡기는 곳 (처리 위탁 · 보관 장소)
const PLACES = [
  ['(가) 서버', 'Supabase Inc.', '홈페이지의 기록 저장(데이터베이스 · 파일 보관). 실제 저장 위치는 한국(서울, Amazon Web Services 서울 리전 ap-northeast-2)'],
  ['(나) 구글 드라이브', 'Google LLC', '로그인(교육청 AIEP 구글 계정 확인), 프로세스 저널 사진 · 영상을 담당 선생님의 드라이브에 저장'],
  ['(다) 네이버 웍스', '네이버클라우드(주)', '학교 공용 드라이브에 파일 보관, 지난 학년도 기록 보관 (연결한 경우)'],
  ['홈페이지 화면', 'GitHub (Microsoft)', '화면 파일만 올려 둠. 개인정보는 저장하지 않음'],
];
const SAFE = [
  '학교 · 교육청 계정으로 로그인한 사람만 쓸 수 있고, 선생님은 관리자 승인 · 명단 확인을 거칩니다. 학생은 학교가 올린 명단에 있는 계정만 가입합니다.',
  '서버의 모든 표는 잠가 두고, 미리 정한 기능(서버 함수)으로만 읽고 씁니다. 누가 무엇을 볼 수 있는지는 화면이 아니라 서버가 로그인한 계정으로 다시 확인합니다.',
  '학생은 자기 기록과 자기 모둠 자료만 봅니다. 선생님의 관찰 기록은 학생 화면 · 학생이 받는 자료 어디에도 나가지 않습니다.',
  '주고받는 모든 자료는 암호화(HTTPS)되고, 구글 · 웍스 연결 열쇠는 서버에만 두며 화면 · 백업 파일로 나가지 않습니다.',
  '공개 링크(링크가 있는 누구나 보기)로 파일을 공유하지 않습니다. 검색 사이트 · AI 수집을 막는 표시를 모든 화면에 둡니다.',
  '관리자의 전체 백업 · 학년도 정리는 누가 언제 했는지 기록에 남깁니다.',
];

export async function mountPrivacy(el) {
  el.replaceChildren(h('p', { class: 'hint' }, '불러오는 중…'));
  const [v, me] = await Promise.all([get().catch(() => ({})), api.whoami().catch(() => ({ kind: 'none' }))]);
  const admin = me.kind === 'teacher' && me.role === 'admin';
  const or = (x, y = '학교에서 정해 적을 예정') => x || h('span', { class: 'pv-blank' }, y);
  let editing = false;
  const draw = () => el.replaceChildren(h('article', { class: 'pv' },
    h('a', { class: 'link', href: '#/' }, '← 첫 화면'),
    h('h1', {}, '개인정보 처리 안내'),
    !v.since && h('p', { class: 'pv-draft' }, '이 안내는 학교의 검토를 거치기 전의 초안입니다. 학교가 검토하고 시행일을 정하면 이 표시가 사라집니다.'),
    v.missing && admin && h('p', { class: 'pv-draft' }, '서버에 0038_privacy_yearend.sql 을 아직 실행하지 않아 학교가 정할 칸을 저장할 수 없습니다.'),
    h('p', {}, `${v.school || '우리 학교'}는 회현 아고라(학교 홈페이지)에서 선생님 · 학생의 개인정보를 학교 교육과정 운영과 학교 업무에 필요한 만큼만 처리하며, 「개인정보 보호법」 등 관련 법령을 지킵니다.`),

    h('h2', {}, '1. 무엇을, 왜, 얼마 동안'),
    h('div', { class: 'pv-table' }, h('table', {},
      h('thead', {}, h('tr', {}, ['기능', '처리하는 항목', '목적', '보관 장소', '보관 기간'].map((t) => h('th', {}, t)))),
      h('tbody', {}, ITEMS.map((r) => h('tr', {}, r.map((t) => h('td', {}, t))))))),
    h('p', { class: 'hint' }, '로그인할 때 학교 · 교육청 구글 계정의 메일과 이름을 확인합니다. 그 밖에 필요하지 않은 정보(주소, 전화번호, 주민등록번호 등)는 모으지 않습니다.'),

    h('h2', {}, '2. 보관 기간이 끝난 기록의 처리'),
    h('p', {}, '학년도(3월 ~ 이듬해 2월)가 끝나면 그 학년도의 성적확인서 · 서명, 가정통신문 · 동의서, 학생 알림판, 프로세스 저널, 자율동아리 출석, 다이나미스 기록을 학교가 정한 보관 장소(학교 네이버 웍스 등)에 파일로 보관한 뒤 홈페이지 서버에서 지웁니다. 학교 보관 기간은 학교의 기록물 관리 기준을 따릅니다.'),

    h('h2', {}, '3. 개인정보를 맡기는 곳 (처리 위탁 · 보관 장소)'),
    h('div', { class: 'pv-table' }, h('table', {},
      h('thead', {}, h('tr', {}, ['구분', '맡는 곳', '맡기는 일'].map((t) => h('th', {}, t)))),
      h('tbody', {}, PLACES.map((r) => h('tr', {}, r.map((t) => h('td', {}, t))))))),
    h('p', {}, '위 업체들은 학교의 지시에 따라 자료를 저장 · 처리할 뿐, 자기 목적으로 쓰지 않습니다. 학교는 이 밖의 다른 곳에 개인정보를 제공하지 않습니다(법령에 정한 경우는 제외).'),

    h('h2', {}, '4. 만 14세 미만 학생'),
    h('p', {}, '학생의 개인정보는 학교 교육과정 운영(법령에 따른 학교의 업무)에 필요한 범위에서 처리합니다. 이 범위를 넘는 처리가 필요하면 법정대리인(보호자)의 동의를 먼저 받습니다.'),

    h('h2', {}, '5. 열람 · 정정 · 삭제 · 처리정지 요청'),
    h('p', {}, '학생 · 보호자 · 선생님은 자기 개인정보를 보거나 고치거나 지우거나 처리를 멈추도록 요청할 수 있습니다. 담임 선생님이나 아래 개인정보 보호 담당자에게 말씀해 주세요. 법령에 따라 보관해야 하는 기록은 그 기간 동안 지우지 못할 수 있으며, 그때는 이유를 알려 드립니다.'),

    h('h2', {}, '6. 안전하게 지키는 방법'),
    h('ul', {}, SAFE.map((t) => h('li', {}, t))),

    h('h2', {}, '7. 개인정보 보호책임자 · 담당자'),
    h('dl', { class: 'pv-who' },
      h('dt', {}, '보호책임자'), h('dd', {}, or([v.officer, v.officer_job].filter(Boolean).join(' · '))),
      h('dt', {}, '담당자'), h('dd', {}, or([v.manager, v.manager_job].filter(Boolean).join(' · '))),
      h('dt', {}, '연락처'), h('dd', {}, or(v.contact))),
    v.extra && h('h2', {}, '8. 그 밖의 안내'),
    v.extra && h('p', { class: 'pv-extra' }, v.extra),

    h('p', { class: 'hint' }, v.since ? `시행일: ${v.since}` : '시행일: 학교 검토 후 정함', v.updated ? ` · 마지막으로 고친 날: ${v.updated}` : ''),
    admin && !v.missing && (editing ? editForm() : h('div', { class: 'acts' }, h('button', { class: 'btn ghost small', onclick: () => { editing = true; draw(); } }, '학교가 정할 칸 고치기 (총 관리자)')))));

  function editForm() {
    const f = {};
    const field = (k, label, hint = '', type = 'text') => h('label', { class: 'pv-field' }, label,
      f[k] = type === 'area' ? h('textarea', { rows: 4, maxLength: 3000, value: v[k] ?? '' }) : h('input', { type, maxLength: 100, value: v[k] ?? '', placeholder: hint }));
    const err = h('p', { class: 'hint pv-err', role: 'alert' });
    return h('div', { class: 'pv-form' },
      h('p', { class: 'hint' }, '학교의 개인정보 보호 담당자와 확인한 내용을 적어 주세요. 위의 표와 글을 바꿔야 하면 홈페이지를 고쳐야 합니다(관리하는 선생님께 말씀해 주세요).'),
      field('school', '학교 이름', '예: ○○중학교'),
      field('officer', '보호책임자 이름', '보통 교감 선생님'), field('officer_job', '보호책임자 직위', '예: 교감'),
      field('manager', '담당자 이름'), field('manager_job', '담당자 직위 · 부서', '예: 정보부장'),
      field('contact', '연락처', '예: 학교 대표 전화 · 교무실 전화'),
      field('since', '시행일', '', 'date'),
      field('extra', '그 밖의 안내 (선택)', '', 'area'),
      err,
      h('div', { class: 'acts' },
        h('button', { class: 'btn small', onclick: async (e) => {
          const b = e.currentTarget; b.disabled = true;
          try {
            const next = Object.fromEntries(Object.entries(f).map(([k, x]) => [k, x.value.trim()]));
            await put(next); Object.assign(v, next, { updated: new Date().toISOString().slice(0, 10) }); editing = false; draw(); tell('저장했습니다.');
          } catch (x) { err.textContent = x?.message || String(x); } finally { b.disabled = false; }
        } }, '저장'),
        h('button', { class: 'btn ghost small', onclick: () => { editing = false; draw(); } }, '취소')));
  }
  draw();
  scrollTo(0, 0);
}
