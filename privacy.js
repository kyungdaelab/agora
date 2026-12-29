// 개인정보 처리방침 (#/privacy). 누구나(로그인 없이도) 읽는다.
//   교육부 「학습지원 소프트웨어 필수기준 체크리스트」(에듀집, '26.1.) 9개 항목의 증빙이 되도록 조항(제1조 ~ 제13조)으로 나눈다.
//   체크리스트 표(CHECK)의 "증빙" 칸은 아래 조항 번호를 가리킨다. 조항을 바꾸면 CHECK 도 같이 고친다.
//   학교가 정할 칸(학교 이름 · 책임자 · 담당자 · 연락처 · 시행일 · 추가 안내)만 총 관리자가 화면에서 적는다 (db/0038_privacy_yearend.sql 의 sr_privacy)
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
const table = (head, rows) => h('div', { class: 'pv-table' }, h('table', {},
  h('thead', {}, h('tr', {}, head.map((t) => h('th', {}, t)))),
  h('tbody', {}, rows.map((r) => h('tr', {}, r.map((t) => h('td', {}, t)))))));

// 제1조 처리 목적
const PURPOSE = [
  '선생님 · 학생 확인과 권한 관리: 로그인, 선생님 승인, 학생 명단 대조',
  '수업과 평가 운영: 수행평가 결과 확인과 확인 서명(성적확인서), 프로세스 저널 기록과 피드백',
  '가정 연락: 가정통신문 전달, 동의서 · 회신 확인',
  '학생 활동 관리: 자율동아리(방과후) 출석, 회현 다이나미스(SA) 계획 · 성찰 확인',
  '학교 업무: 선생님 전용 온라인 교무실 자료 공유, 교원 연수 이수 확인',
  '안전한 운영: 부정 이용 방지, 관리 기록',
];
// 제2조 처리 항목 · 보유 기간 (기능 · 처리하는 항목 · 목적 · 보관 장소 · 보관 기간)
const ITEMS = [
  ['선생님 계정', '교육청 계정 메일, 이름, 담당 업무', '로그인, 권한 확인, 승인', '서버(가)', '근무하는 동안 (전출 · 퇴직하면 관리자가 계정 정리 기능으로 삭제)'],
  ['학생 계정', '학교 계정(아이디 · 메일), 학번, 이름', '로그인, 학급 · 학년별 안내', '서버(가)', '재학하는 동안 (졸업 · 전출하면 관리자가 계정 정리 기능으로 삭제하며, 그 학생의 기록도 함께 삭제)'],
  ['성적확인서 · 서명', '학번, 이름, 모둠, 점수 · 평가 내용 · 피드백, 서명 그림, 서명 · 열람 시각', '수행평가 결과 확인과 확인 서명', '서버(가)', '해당 학년도 끝까지 → 학교 보관 후 서버에서 삭제'],
  ['가정통신문 · 동의서', '학번, 이름, 서명 · 표시 그림(학생 · 보호자), 보호자 이름(로그인 없이 회신 링크로 낸 경우), 제출 시각', '안내 전달, 동의 · 회신 확인', '서버(가)', '해당 학년도 끝까지 → 학교 보관 후 서버에서 삭제'],
  ['프로세스 저널', '학생이 쓴 글, 올린 사진 · 영상 · 음악, 선생님 피드백, 모둠 · 역할, 선생님 관찰 기록(학생에게 보이지 않음)', '수업 과정 기록과 피드백', '서버(가), 사진 · 영상은 담당 선생님의 구글 드라이브(나)', '해당 학년도 끝까지 → 학교 보관 후 서버에서 삭제'],
  ['자율동아리(방과후)', '학번, 이름, 출석, 지도 내용 (방과후 강사가 출석 링크로 그 반 학생의 학번 · 이름을 보고 출석을 적음)', '출석부 관리', '서버(가)', '해당 학년도 끝까지 → 학교 보관 후 서버에서 삭제'],
  ['동아리 신청', '학번, 이름, 신청한 동아리, 신청 시각', '자율동아리 신청 · 배정', '서버(가)', '재학하는 동안 (계정을 지울 때 함께 삭제)'],
  ['칭찬 뱃지', '학번, 이름, 받은 뱃지, 선생님 한마디, 준 선생님 · 날짜 (본인과 선생님만 봄)', '학생 격려 (학교상 · 교과 뱃지 보관함)', '서버(가)', '재학하는 동안 (졸업 · 전출로 계정을 지울 때 함께 삭제)'],
  ['사진 · 영상 동의 명단', '학교 계정 메일(동의한 학생), 표시한 선생님', '보호자가 동의한 학생만 사진 · 영상을 올리게 함', '서버(가)', '해당 학년도 끝까지 (새 학년도에 비움)'],
  ['회현 다이나미스(SA)', '학번, 이름, 활동 계획 · 성찰, 지도교사 확인', '봉사활동(SA) 계획과 성찰 확인', '서버(가)', '해당 학년도 끝까지 → 학교 보관 후 서버에서 삭제'],
  ['온라인 교무실 자료(선생님 전용)', '자료관리자가 올린 학교 문서(명렬표 등 개인정보가 든 문서 포함), 개인정보 자료를 연 기록(누가 · 언제)', '학교 업무 자료 공유', '올린 파일은 학교 네이버 웍스(다) (웍스 연결 전에는 서버(가)), 링크로 건 자료는 학교 구글 드라이브(나)', '학교가 정한 업무 자료 보관 기간'],
  ['교원 이수증', '선생님이 올린 이수증 파일, 이름', '연수 이수 확인', '서버(가) 또는 학교 네이버 웍스(다)', '학교가 정한 연수 기록 보관 기간'],
  ['이용 기록', '성적확인서 열람 · 인쇄 시각, 개인정보 자료를 연 기록, 관리자의 백업 · 정리 기록', '부정 이용 방지, 관리 기록', '서버(가)', '열람 기록 1년, 관리 기록 3년 (지난 기록은 자동 삭제)'],
];
// 제7조 처리 위탁 (맡는 곳 · 맡기는 일)
const PLACES = [
  ['(가) 서버', 'Supabase Inc.', '홈페이지의 기록 저장(데이터베이스 · 파일 보관). 실제 저장 위치는 한국(서울, Amazon Web Services 서울 리전 ap-northeast-2)'],
  ['(나) 구글', 'Google LLC', '로그인(교육청 AIEP 구글 계정 확인), 프로세스 저널 사진 · 영상을 담당 선생님의 드라이브에 저장, 온라인 교무실에 링크로 건 학교 문서'],
  ['(다) 네이버 웍스', '네이버클라우드(주)', '학교 공용 드라이브에 파일 보관, 지난 학년도 기록 보관 (연결한 경우)'],
  ['홈페이지 화면', 'GitHub (Microsoft)', '화면 파일만 올려 둠. 학생 · 선생님 기록은 저장하지 않음 (화면을 열 때 남는 접속 기록은 제8조)'],
];
// 제8조 국외 이전 (이전받는 자 · 나라 · 항목 · 시기와 방법 · 목적과 보유 기간 · 거부 방법)
const ABROAD = [
  ['Google LLC (개인정보 문의: support.google.com/policies)', '미국 등 구글 데이터센터가 있는 나라', '로그인할 때 계정 메일 · 이름 확인, 프로세스 저널 사진 · 영상, 온라인 교무실에 링크로 건 문서', '로그인하거나 사진 · 영상을 올릴 때 암호화된 통신으로 전송', '제1조의 목적. 학년도 정리 때 또는 선생님이 지울 때까지', '사진 · 영상을 올리지 않고 글로 기록할 수 있습니다(불이익 없음). 로그인은 교육청 · 학교 구글 계정으로만 할 수 있습니다.'],
  ['Supabase Inc. (개인정보 문의: privacy@supabase.com)', '저장은 한국(서울). 회사는 미국에 있어 운영 · 장애 처리 때 미국 등에서 접근할 수 있음', '홈페이지 서버(가)에 저장된 기록 (제2조의 항목)', '저장할 때마다 암호화된 통신으로 서울 서버에 보관. 회사의 접근은 계약에 따른 운영 · 장애 처리에 필요한 때만', '제1조의 목적. 제2조의 보유 기간까지', '서버를 쓰지 않으면 홈페이지를 이용할 수 없어 거부할 수 없습니다. 대신 처리 목적 밖으로 쓰지 못하게 데이터 처리 계약(DPA)으로 묶어 둡니다.'],
  ['GitHub, Inc. (Microsoft)', '미국', '홈페이지 화면을 열 때 남는 접속 기록(IP 주소, 브라우저 정보). 이름 · 학번 · 기록은 보내지 않음', '화면을 열 때마다 암호화된 통신으로 자동 전송', '부정 접속 방지 등 화면 제공. 보유 기간은 GitHub 처리방침에 따름', '화면을 열면 자동으로 생기는 기록이라 거부할 수 없습니다.'],
];
// 제9조 안전성 확보 조치
const SAFE = [
  '관리적 조치: 개인정보를 다루는 선생님을 필요한 사람으로만 정하고(관리자 · 담당 교사 · 자료관리자), 전출 · 퇴직하면 권한을 거둡니다. 관리 업무는 개인정보를 다루는 총 관리자와, 승인 · 게시물 관리 같은 운영 일만 맡고 명단 · 백업 · 계정 정리 등 개인정보에는 접근하지 못하는 부관리자로 나눕니다. 학교의 개인정보 내부 관리 계획에 따라 정기적으로 점검합니다.',
  '접근 통제: 학교 · 교육청 계정으로 로그인해서 쓰며, 선생님은 관리자 승인 · 명단 확인을 거칩니다. 학생은 학교가 올린 명단에 있는 계정만 가입합니다.',
  '로그인 없이 쓰는 기능은 세 가지뿐이며 각각 따로 막아 둡니다. ① 성적확인서 개인 확인번호: 선생님이 쪽지로 나눠 준 6자리 번호와 학번이 맞아야 자기 성적만 보고, 서명하면 다시 쓸 수 없으며, 화면에 이름을 가립니다. ② 가정통신문 회신 링크: 긴 무작위 주소로만 열리고, 선생님이 끄면 쓸 수 없으며, 낸 내용은 올린 선생님과 관리자만 봅니다. ③ 방과후 강사 출석 링크: 긴 무작위 주소로 그 반 학생의 학번 · 이름만 보이고, 주소가 새면 새로 만들어 바꿉니다.',
  '서버의 모든 표는 잠가 두고, 미리 정한 기능(서버 함수)으로만 읽고 씁니다. 누가 무엇을 볼 수 있는지는 화면이 아니라 서버가 로그인한 계정으로 다시 확인합니다.',
  '학생은 자기 기록과 자기 모둠 자료만 봅니다. 선생님의 관찰 기록은 학생 화면 · 학생이 받는 자료 어디에도 나가지 않습니다.',
  '암호화: 주고받는 모든 자료는 암호화(HTTPS)되고, 서버에 저장된 자료도 암호화된 디스크에 보관됩니다. 구글 · 웍스 연결 열쇠는 서버에만 두며 화면 · 백업 파일로 나가지 않습니다. 비밀번호는 따로 받지 않습니다(구글 계정 로그인).',
  '접속 기록: 성적확인서 열람 · 인쇄, 개인정보가 든 자료를 연 기록, 관리자의 전체 백업 · 학년도 정리 · 계정 삭제를 누가 언제 했는지 남깁니다. 열람 기록은 1년, 관리 기록은 3년 보관하며, 총 관리자가 한 달에 한 번 점검하고 점검한 날을 남깁니다.',
  '공개 링크(링크가 있는 누구나 보기)로 파일을 공유하지 않습니다. 검색 사이트 · AI 수집을 막는 표시를 모든 화면에 둡니다.',
];
// 제12조 권익 침해 구제
const HELP = [
  ['개인정보분쟁조정위원회', '1833-6972', 'www.kopico.go.kr'],
  ['개인정보침해신고센터(한국인터넷진흥원)', '118', 'privacy.kisa.or.kr'],
  ['대검찰청', '1301', 'www.spo.go.kr'],
  ['경찰청', '182', 'ecrm.police.go.kr'],
];

// 교육부 「학습지원 소프트웨어 필수기준 체크리스트(공급자용)」 9개 항목 → 이 안내의 조항
const CHECK = [
  ['1. 최소처리 원칙 준수', '1-1. 개인정보가 최소한으로 수집되는가?', '제2조, 제3조'],
  ['', '1-2. 개인정보 수집·이용 목적이 기재되어 있는가?', '제1조'],
  ['', '1-3. 개인정보 수집항목, 보유기간 등이 기재되어 있는가?', '제2조, 제5조'],
  ['2. 개인정보 안전조치 의무', '2-1. 개인정보 안전성 확보에 필요한 조치 사항이 기재되어 있는가?', '제9조'],
  ['3. 열람/정정/삭제/처리정지 절차', '3-1. 이용자에게 언제든지 자신의 정보를 열람·정정·삭제·처리정지를 요구할 수 있는 절차가 안내되어 있는가?', '제10조, 제12조'],
  ['4. 만14세 미만 아동의 개인정보 보호', '4-1. 만 14세 미만 아동의 경우 법정대리인 동의 등 아동의 개인정보 보호를 위한 절차가 마련되어 있는가?', '제4조'],
  ['5. 보호책임자/제3자제공/위탁 등', '5-1. 개인정보 보호책임자 관련 정보가 안내되어 있는가?', '제11조'],
  ['', '5-2. 개인정보 제3자 제공에 관한 정보가 기재되어 있는가? (필요시)', '제6조'],
  ['', '5-3. 개인정보 위·수탁관계에 관한 정보가 기재되어 있는가? (필요시)', '제7조, 제8조'],
];
const OVERVIEW = '회현 아고라는 학교가 직접 만들어 운영하는 학교 홈페이지로, 선생님 · 학생 · 보호자가 학교 교육과정 운영에 필요한 일을 한곳에서 하도록 돕는다. 주요 기능: 성적확인서 확인 · 서명, 가정통신문 · 동의서, 학생 알림판, 프로세스 저널(수업 과정 기록과 피드백), 자율동아리 출석, 회현 다이나미스(SA), 선생님 전용 온라인 교무실. 광고 · 결제가 없고, 학교 · 교육청 계정으로만 이용한다.';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const today = () => { const d = new Date(); return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`; };
const pageUrl = () => location.origin + location.pathname;

// 내려받는 체크리스트 (한글 · 워드에서 열리는 .doc). 양식은 에듀집의 공급자용 체크리스트를 따른다.
function checkDoc(v) {
  const school = v.school || '우리 학교';
  const td = 'border:1px solid #000;padding:4px 6px;font-size:10pt;vertical-align:middle';
  const th = td + ';background:#e8e8e8;font-weight:bold;text-align:center';
  const rows = CHECK.map((r, i) => {
    const span = r[0] ? CHECK.slice(i + 1).findIndex((x) => x[0]) : -1;
    const n = r[0] ? (span < 0 ? CHECK.length - i : span + 1) : 0;
    return `<tr>${r[0] ? `<td rowspan="${n}" style="${td};text-align:center">${esc(r[0])}</td>` : ''}<td style="${td}">${esc(r[1])}</td>`
      + `<td style="${td};text-align:center">■</td><td style="${td};text-align:center">□</td><td style="${td};text-align:center">□</td>`
      + `<td style="${td};text-align:center;font-size:9pt">(개인정보 처리방침<br>${esc(r[2])})</td></tr>`;
  }).join('');
  return `<html><head><meta charset="utf-8"><title>학습지원 소프트웨어 필수기준 체크리스트</title></head>
<body style="font-family:'맑은 고딕',sans-serif">
${v.since ? '' : '<p style="color:#a00;font-size:9pt">※ 학교 검토 전 초안입니다. 개인정보 보호 담당자의 검토를 거친 뒤 사용하세요.</p>'}
<h2 style="text-align:center">학습지원 소프트웨어 필수기준 체크리스트(공급자용)</h2>
<h3>□ 제품/서비스 개요</h3>
<table style="border-collapse:collapse;width:100%">
<tr><td style="${th};width:20%">제품/서비스명</td><td style="${td}">회현 아고라 (학교 홈페이지)</td><td style="${th};width:14%">공급자</td><td style="${td}">${esc(school)} (자체 개발 · 운영)</td></tr>
<tr><td style="${th}">접속경로</td><td colspan="3" style="${td}">${esc(pageUrl())}</td></tr>
<tr><td style="${th}">주요 내용 및<br>기능·특장점</td><td colspan="3" style="${td}">${esc(OVERVIEW)}</td></tr>
</table>
<h3>□ 개인정보보호 기준 충족여부</h3>
<table style="border-collapse:collapse;width:100%">
<tr><td rowspan="2" style="${th};width:18%">선정기준</td><td rowspan="2" style="${th}">세부 내용</td><td colspan="3" style="${th}">확인</td><td rowspan="2" style="${th};width:17%">증빙</td></tr>
<tr><td style="${th};width:6%">충족</td><td style="${th};width:6%">미충족</td><td style="${th};width:6%">해당<br>없음</td></tr>
${rows}
</table>
<p style="font-size:9pt">※ 개인정보 처리방침 확인 방법 : ${esc(pageUrl())}#/privacy</p>
<h3>□ 작성일 및 문의처</h3>
<table style="border-collapse:collapse;width:100%">
<tr><td style="${th};width:20%">작성일</td><td style="${td};text-align:center">${today()}</td></tr>
<tr><td style="${th}">문의처</td><td style="${td}">${esc(v.contact || '(전화)            (이메일)')}</td></tr>
</table>
</body></html>`;
}
function downloadCheck(v) {
  const blob = new Blob(['\ufeff', checkDoc(v)], { type: 'application/msword' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `체크리스트(회현 아고라_${v.school || '학교'})_${today().replaceAll('.', '')}.doc` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function printCheck() {
  document.documentElement.classList.add('pv-print');
  const off = () => { document.documentElement.classList.remove('pv-print'); removeEventListener('afterprint', off); };
  addEventListener('afterprint', off);
  print();
  setTimeout(off, 1000);
}

export async function mountPrivacy(el) {
  el.replaceChildren(h('p', { class: 'hint' }, '불러오는 중…'));
  const [v, me] = await Promise.all([get().catch(() => ({})), api.whoami().catch(() => ({ kind: 'none' }))]);
  const admin = me.kind === 'teacher' && me.role === 'admin';
  const or = (x, y = '학교에서 정해 적을 예정') => x || h('span', { class: 'pv-blank' }, y);
  let editing = false;
  const draw = () => {
    const school = v.school || '우리 학교';
    el.replaceChildren(h('article', { class: 'pv' },
      h('a', { class: 'link', href: '#/' }, '← 첫 화면'),
      h('h1', {}, '개인정보 처리방침'),
      !v.since && h('p', { class: 'pv-draft' }, '이 처리방침은 학교의 검토를 거치기 전의 초안입니다. 학교가 검토하고 시행일을 정하면 이 표시가 사라집니다.'),
      v.missing && admin && h('p', { class: 'pv-draft' }, '서버에 0038_privacy_yearend.sql 을 아직 실행하지 않아 학교가 정할 칸을 저장할 수 없습니다.'),
      h('p', {}, `${school}는 회현 아고라(학교 홈페이지)에서 선생님 · 학생 · 보호자의 개인정보를 학교 교육과정 운영과 학교 업무에 필요한 만큼만 처리하며, 「개인정보 보호법」 등 관련 법령을 지킵니다.`),
      h('nav', { class: 'pv-toc' }, ['처리 목적', '처리 항목 · 보유 기간', '최소 수집과 자동으로 생기는 정보', '만 14세 미만 학생', '파기', '제3자 제공', '처리 위탁', '국외 이전', '안전성 확보 조치', '열람 · 정정 · 삭제 · 처리정지', '개인정보 보호책임자', '권익 침해 구제', '시행일과 변경']
        .map((t, i) => h('a', { href: '#/privacy', onclick: (e) => { e.preventDefault(); document.getElementById(`pv${i + 1}`)?.scrollIntoView({ behavior: 'smooth' }); } }, `제${i + 1}조 ${t}`))),

      h('h2', { id: 'pv1' }, '제1조 (개인정보의 처리 목적)'),
      h('p', {}, '학교는 다음 목적으로만 개인정보를 처리하며, 목적이 바뀌면 미리 알리고 필요한 경우 동의를 받습니다.'),
      h('ol', {}, PURPOSE.map((t) => h('li', {}, t))),

      h('h2', { id: 'pv2' }, '제2조 (처리하는 개인정보 항목과 보유 기간)'),
      h('p', {}, '학교는 학교 교육과정 운영 등 법령에 따른 학교의 업무(「개인정보 보호법」 제15조 제1항 제3호, 「초 · 중등교육법」)에 필요한 범위에서 아래 항목을 처리합니다. 이 범위를 넘는 항목은 정보주체(만 14세 미만은 법정대리인)의 동의를 받아 처리합니다.'),
      table(['기능', '처리하는 항목', '목적', '보관 장소', '보관 기간'], ITEMS),

      h('h2', { id: 'pv3' }, '제3조 (최소 수집과 자동으로 생기는 정보)'),
      h('ul', {},
        h('li', {}, '로그인할 때 학교 · 교육청 구글 계정의 메일과 이름만 확인합니다. 주소, 전화번호, 주민등록번호, 생년월일 등 필요하지 않은 정보는 모으지 않습니다.'),
        h('li', {}, '브라우저 저장 공간: 로그인 상태와 화면 설정을 기억하는 데에만 씁니다. 광고 · 행태 분석 도구(쿠키 추적 등)는 쓰지 않습니다. 브라우저 설정에서 지울 수 있으며, 지우면 다시 로그인하면 됩니다.'),
        h('li', {}, '서버 접속 기록: 보안을 위해 서버(가)가 접속 시각 · IP 주소 등을 자동으로 남깁니다. 보안 점검 외의 목적으로 쓰지 않습니다.')),

      h('h2', { id: 'pv4' }, '제4조 (만 14세 미만 학생의 개인정보 보호)'),
      h('ul', {},
        h('li', {}, '학교 교육과정 운영(법령에 따른 학교의 업무)에 필요한 범위의 처리는 제2조에 따릅니다.'),
        h('li', {}, '이 범위를 넘는 처리(예: 프로세스 저널의 사진 · 영상을 담당 선생님의 구글 드라이브에 저장하는 일, 제8조의 국외 이전)는 홈페이지의 가정통신문 · 동의서 기능이나 종이 동의서로 법정대리인(보호자)의 동의를 먼저 받습니다. 동의서에는 처리 항목 · 목적 · 보유 기간 · 맡기는 곳 · 동의를 거부할 권리를 적습니다.'),
        h('li', {}, '동의하지 않아도 수업 참여와 평가에 불이익이 없으며, 사진 · 영상 대신 글 등 다른 방법으로 기록할 수 있습니다. 동의는 언제든지 철회할 수 있습니다.'),
        h('li', {}, '학교는 동의서를 받은 학생을 홈페이지의 동의 명단에 표시하며, 동의 명단에 없는 학생은 홈페이지가 사진 · 영상 · 소리 파일을 올리지 못하게 막습니다.'),
        h('li', {}, '학생에게는 알기 쉬운 말로 안내하고, 법정대리인은 제10조의 권리를 학생을 대신해 행사할 수 있습니다.')),

      h('h2', { id: 'pv5' }, '제5조 (개인정보의 파기)'),
      h('ul', {},
        h('li', {}, '보유 기간이 끝나거나 목적을 이루면 지체 없이 파기합니다.'),
        h('li', {}, '학생이 졸업 · 전출하거나 선생님이 전출 · 퇴직하면 총 관리자가 계정 정리 기능으로 계정을 지웁니다. 학생 계정을 지우면 그 학생의 기록도 함께 지워집니다.'),
        h('li', {}, '학년도(3월 ~ 이듬해 2월)가 끝나면 그 학년도의 성적확인서 · 서명, 가정통신문 · 동의서, 학생 알림판, 프로세스 저널, 자율동아리 출석, 다이나미스 기록을 학교가 정한 보관 장소(학교 네이버 웍스 등)에 파일로 보관한 뒤 홈페이지 서버에서 지웁니다. 보관한 파일은 학교의 기록물 관리 기준에 따라 보존하고, 기간이 지나면 파기합니다.'),
        h('li', {}, '전자 파일은 복구할 수 없는 방법으로 지우고, 종이로 출력한 자료는 분쇄하거나 소각합니다. 다른 법령에 따라 보존해야 하는 기록은 따로 나누어 보관합니다.')),

      h('h2', { id: 'pv6' }, '제6조 (개인정보의 제3자 제공)'),
      h('p', {}, '학교는 개인정보를 제3자에게 제공하지 않습니다. 다만 정보주체가 동의하거나 법령에 특별한 규정이 있는 경우(「개인정보 보호법」 제17조 · 제18조)에는 예외로 하며, 이때도 필요한 최소한만 제공합니다.'),

      h('h2', { id: 'pv7' }, '제7조 (개인정보 처리 위탁)'),
      h('p', {}, '홈페이지 운영을 위해 아래 업체에 개인정보 처리를 맡깁니다.'),
      table(['구분', '맡는 곳', '맡기는 일'], PLACES),
      h('p', {}, '위 업체들은 학교의 지시와 각 업체의 서비스 약관 · 데이터 처리 계약에 따라 자료를 저장 · 처리할 뿐, 자기 목적으로 쓰지 않습니다. 맡는 곳이 바뀌면 이 처리방침을 고쳐 알립니다.'),
      h('p', {}, '학교와 계약한 방과후 강사는 출석 관리에 필요한 그 반 학생의 학번 · 이름만 출석 링크로 보며, 다른 목적으로 쓰지 않습니다.'),

      h('h2', { id: 'pv8' }, '제8조 (개인정보의 국외 이전)'),
      h('p', {}, '홈페이지 서버(가)의 저장 위치는 한국(서울)이며, 네이버 웍스(다)도 국내 서비스입니다. 다만 구글을 통해 처리하는 정보는 국외에 저장될 수 있고, 서버 회사(Supabase)와 화면을 올려 둔 곳(GitHub)은 미국 회사라 아래와 같이 국외에서 접근하거나 접속 기록을 받을 수 있습니다.'),
      table(['이전받는 자', '이전되는 나라', '이전되는 항목', '시기와 방법', '목적과 보유 기간', '거부 방법'], ABROAD),

      h('h2', { id: 'pv9' }, '제9조 (개인정보의 안전성 확보 조치)'),
      h('ul', {}, SAFE.map((t) => h('li', {}, t))),

      h('h2', { id: 'pv10' }, '제10조 (열람 · 정정 · 삭제 · 처리정지 요구)'),
      h('ul', {},
        h('li', {}, '학생 · 보호자 · 선생님은 언제든지 자기 개인정보를 열람하거나 정정 · 삭제 · 처리정지하도록 요구할 수 있습니다. 홈페이지에서 자기 기록을 직접 볼 수도 있습니다.'),
        h('li', {}, '요구 방법: 담임 선생님이나 제11조의 담당자에게 서면, 전자우편 또는 직접 말씀해 주세요. 법정대리인이나 위임을 받은 사람이 대신 요구할 수 있습니다(위임장 필요).'),
        h('li', {}, '학교는 요구를 받은 날부터 10일 안에 처리하고 결과를 알려 드립니다. 삭제를 요구하시면 총 관리자가 계정 정리 기능으로 계정과 기록을 지웁니다.'),
        h('li', {}, '법령에 따라 보관해야 하는 기록 등은 요구를 들어드리지 못할 수 있으며, 그때는 이유와 이의를 제기하는 방법을 알려 드립니다.')),

      h('h2', { id: 'pv11' }, '제11조 (개인정보 보호책임자 · 담당자)'),
      h('dl', { class: 'pv-who' },
        h('dt', {}, '보호책임자'), h('dd', {}, or([v.officer, v.officer_job].filter(Boolean).join(' · '))),
        h('dt', {}, '담당자'), h('dd', {}, or([v.manager, v.manager_job].filter(Boolean).join(' · '))),
        h('dt', {}, '연락처'), h('dd', {}, or(v.contact))),

      h('h2', { id: 'pv12' }, '제12조 (권익 침해 구제 방법)'),
      h('p', {}, '개인정보 침해로 상담이나 구제가 필요하면 아래 기관에 문의할 수 있습니다.'),
      table(['기관', '전화', '누리집'], HELP),

      v.extra && h('h2', {}, '그 밖의 안내'),
      v.extra && h('p', { class: 'pv-extra' }, v.extra),

      h('h2', { id: 'pv13' }, '제13조 (시행일과 변경)'),
      h('p', {}, '이 처리방침을 바꿀 때는 시행 7일 전부터 이 화면에 알립니다.'),
      h('p', { class: 'hint' }, v.since ? `시행일: ${v.since}` : '시행일: 학교 검토 후 정함', v.updated ? ` · 마지막으로 고친 날: ${v.updated}` : ''),
      admin && !v.missing && (editing ? editForm() : h('div', { class: 'acts' }, h('button', { class: 'btn ghost small', onclick: () => { editing = true; draw(); } }, '학교가 정할 칸 고치기 (총 관리자)'))),

      checkSection(v)));
  };

  // 학운위 심의용 체크리스트 (교육부 필수기준 9개 항목 ↔ 이 안내의 조항)
  function checkSection() {
    return h('section', { class: 'pv-check' },
      h('h2', {}, '학습지원 소프트웨어 필수기준 체크리스트'),
      h('p', { class: 'hint pv-noprint' }, '교육부 「학습지원 소프트웨어 선정 기준」의 필수기준 9개 항목과, 각 항목의 근거가 되는 이 처리방침의 조항입니다. 학교운영위원회 심의 자료로 내려받거나 인쇄할 수 있습니다.'),
      !v.since && h('p', { class: 'pv-draft' }, '학교 검토 전 초안입니다. 개인정보 보호 담당자의 검토를 거친 뒤 심의 자료로 쓰세요.'),
      h('div', { class: 'pv-table' }, h('table', {},
        h('thead', {}, h('tr', {}, ['선정기준', '세부 내용', '충족', '증빙(처리방침)'].map((t) => h('th', {}, t)))),
        h('tbody', {}, CHECK.map((r, i) => {
          const next = CHECK.slice(i + 1).findIndex((x) => x[0]);
          return h('tr', {},
            r[0] && h('td', { rowSpan: next < 0 ? CHECK.length - i : next + 1 }, r[0]),
            h('td', {}, r[1]), h('td', { class: 'pv-ok' }, '■'), h('td', {}, r[2]));
        })))),
      h('div', { class: 'acts pv-noprint' },
        h('button', { class: 'btn small', onclick: () => downloadCheck(v) }, '체크리스트 내려받기 (한글 · 워드)'),
        h('button', { class: 'btn ghost small', onclick: printCheck }, '인쇄 · PDF로 저장')));
  }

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
      field('contact', '연락처', '예: 학교 대표 전화 · 담당자 전자우편'),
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
