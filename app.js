// 교무실 홈페이지의 화면. 주소 끝의 #/… 에 따라 화면을 바꿔 그린다.
//   (로그인 전) 선생님 / 학생 고르기 → 구글 로그인
//   (처음 온 사람) 선생님: 신청 → 관리자 승인 대기,  학생: 학번 · 이름 적고 바로 사용
//   (로그인 후) 첫 화면(방 카드) · 방 안 · 관리자의 승인 목록
import { SITE_NAME, ALLOWED_DOMAIN } from './config.js';
import { ROOMS } from './rooms.js';
import { api, DEMO, wanted } from './api.js';
import { mountDynamis } from './dynamis.js';
import { mountClub } from './club.js';
import { readTable } from './xlsx.js';
import { mountFiles } from './files.js';
import { rs } from './files-api.js';
import { sure, tell } from './ask.js';
import { mountAfter } from './after.js';
import { mountAttend, mountAttendEntry } from './attend.js';
import { mountSign } from './sign-room.js';
import { mountGuest } from './guest.js';
import { mountLetters } from './letters.js';
import { mountNotice } from './notice.js';
import { newsFor, markSeen } from './news.js';
import { makeBackup, saveBlob } from './backup.js';
import { mountPrivacy } from './privacy.js';
import { yearPanel } from './yearend.js';
import { accountsPanel, logsPanel, consentPanel } from './privacy-admin.js';
import { works, worksState, BROKEN_MSG } from './works-api.js';
import { mountJournal, journalHome } from './journal.js';
import { mountBadge, badgeCount } from './badge.js';

const app = document.getElementById('app');
document.title = SITE_NAME;

function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e) e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter((x) => x != null && x !== false));
  return e;
}
// 버튼을 누르면: 두 번 눌리지 않게 하고, 오류는 errBox 에 보여 준 뒤 화면을 다시 그린다
async function run(btn, work, errBox) {
  if (btn.disabled) return;
  btn.disabled = true;
  try { await work(); await draw(); }
  catch (e) { if (errBox) errBox.textContent = e?.message || String(e); else tell(e?.message || String(e)); }
  finally { btn.disabled = false; }
}

const isDeputy = (me) => me.kind === 'teacher' && me.role !== 'admin' && (me.roles ?? []).includes('deputy');
const kindName = (me) => (me.kind === 'student' ? '학생' : me.role === 'admin' ? '관리자' : isDeputy(me) ? '부관리자' : '선생님');

// 네이버 웍스 연결 상태 (draw 에서 한 번 묻는다). 끊기면 모든 화면 맨 위에 알린다
let worksNow = 'off';
function frame(me, ...body) {
  const signedIn = me.kind !== 'none';
  const title = SITE_NAME;
  document.title = title;
  return [
    DEMO && h('div', { class: 'demo' }, h('div', { class: 'wrap' }, '연습 모드입니다. 실제 구글 로그인 없이 화면만 둘러봅니다. 여기서 적은 내용은 이 컴퓨터에만 남습니다.')),
    signedIn && worksNow === 'broken' && h('div', { class: 'works-down', role: 'alert' }, h('div', { class: 'wrap' }, '⚠ ', BROKEN_MSG,
      me.role === 'admin' && h('a', { href: '#/admin', onclick: () => { worksOpen = true; adminTab = 'data'; } }, ' 관리 화면의 "네이버 웍스 연결"에서 다시 연결해 주세요.'))),
    h('div', { class: 'wrap' },
      h('header', { class: 'top' },
        h('a', { class: 'brand', href: location.hash.startsWith('#/att') ? '#/att' : '#/' }, title),
        signedIn && h('div', { class: 'who' },
          (me.kind === 'teacher' || me.kind === 'student') && h('span', { class: 'tag' }, kindName(me)),
          me.name && h('span', {}, me.name),
          h('button', { class: 'btn ghost small', onclick: (e) => run(e.target, () => api.signOut()) }, '로그아웃')),
        !signedIn && me.right),
      ...body,
      h('footer', { class: 'site-foot' }, h('a', { href: '#/privacy' }, '개인정보 처리방침'))),
  ];
}

// ── 바탕화면 · 휴대전화 홈 화면에 아이콘 만들기 (앱처럼 설치)
//   크롬 · 엣지 · 안드로이드는 브라우저가 설치 창을 띄워 준다. 아이폰 등 그렇지 않은 곳에서는 만드는 방법을 알려 준다
let installEvt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
async function install() {
  if (installEvt) { const e = installEvt; installEvt = null; e.prompt(); await e.userChoice.catch(() => {}); return; }
  const ua = navigator.userAgent;
  tell(/KAKAOTALK|NAVER\(inapp|Instagram|FB_IAB/i.test(ua) ? '카카오톡 같은 앱 안에서는 아이콘을 만들 수 없어요.\n오른쪽 아래(또는 위)의 ⋮ 를 눌러 "다른 브라우저로 열기"를 고른 뒤 다시 눌러 주세요.'
    : /iPhone|iPad|iPod/i.test(ua) ? '아이폰 · 아이패드: 사파리로 연 뒤\n① 아래의 공유 버튼(네모에 화살표 ↑)을 누르고\n② "홈 화면에 추가"를 고르면 아이콘이 생깁니다.'
    : /Android/i.test(ua) ? '안드로이드: 크롬 오른쪽 위의 ⋮ 를 누르고\n"홈 화면에 추가" 또는 "앱 설치"를 고르면 아이콘이 생깁니다.'
    : '컴퓨터(크롬 · 엣지):\n① 주소창 오른쪽 끝의 설치 아이콘(모니터에 ↓ 모양)을 누르거나\n② 오른쪽 위 메뉴(⋮) → "캐스트, 저장, 공유" → "페이지를 앱으로 설치"를 고르면 바탕화면에 아이콘이 생깁니다.\n(엣지: 메뉴 ⋯ → "앱" → "이 사이트를 앱으로 설치")\n이미 설치했다면 바탕화면이나 시작 메뉴에서 "회현 아고라"를 찾아 주세요.');
}
const installBox = (where = '') => !installed() && h('section', { class: 'install ' + where },
  h('img', { src: 'icon-192.png', alt: '', width: 48, height: 48 }),
  h('div', {}, h('b', {}, where === 'on-phone' ? '홈 화면에 바로가기' : '바탕화면 · 휴대전화에 아이콘 만들기'), h('p', {}, '앱처럼 아이콘을 눌러 회현 아고라를 바로 열 수 있습니다.')),
  h('button', { class: 'btn ghost small', onclick: install }, '📲 아이콘 만들기'));

// ── 로그인 전: 선생님 / 학생 고르기
//   학생 칸이 먼저(왼쪽 · 휴대전화에서는 위), 선생님 칸이 그다음
function loginView(me) {
  const choice = (want, title, text) => h('div', { class: 'choice' },
    h('h2', {}, title), h('p', {}, text),
    h('button', { class: 'btn', onclick: (e) => run(e.target, () => api.signIn(want)) }, '구글 계정으로 로그인'));
  return frame(me,
    h('section', { class: 'hero' },
      h('h1', {}, '우리 학교 일을', h('br'), '한곳에서.'),
      h('p', {}, '학생인지 선생님인지 먼저 골라 로그인해 주세요.'),
      me.note && h('p', { class: 'err', role: 'alert' }, me.note)),
    installBox('on-phone'),   // 휴대전화에서는 로그인 칸 위에 얇게 보여 한 화면에 들어오게 한다
    h('section', { class: 'choose' },
      choice('student', '학생', '학교에서 만들어 준 구글 아이디나 교육청 계정으로 로그인합니다. 처음에 학번과 이름을 적으면 바로 쓸 수 있습니다.'),
      choice('teacher', '선생님', `교육청 계정(@${ALLOWED_DOMAIN})으로 로그인합니다. 처음 로그인하면 이름과 담당을 적어 신청하고, 관리자가 승인한 뒤부터 쓸 수 있습니다.`)),
    installBox('on-pc'));
}
// ── 처음 온 사람: 선생님 신청 / 학생 가입
function joinView(me) {
  const teacher = wanted() === 'teacher';
  const a = h('input', { id: 'a', autocomplete: 'off', inputMode: teacher ? 'text' : 'numeric', placeholder: teacher ? '예: 홍길동' : '예: 1101' });
  const b = h('input', { id: 'b', autocomplete: 'off', placeholder: teacher ? '예: 미술, 2학년 3반 담임' : '예: 홍길동' });
  const err = h('p', { class: 'err', role: 'alert' });
  // 학생 명단 때문에 이쪽으로는 들어올 수 없는 계정: 적는 칸 대신 까닭을 알려 준다
  const blocked = teacher ? me.isStudent && '학생 계정은 선생님으로 신청할 수 없습니다. 학생 쪽으로 다시 로그인해 주세요.'
    : me.studentOk === false && '학생 명단에 없는 계정입니다. 우리 학교 학생이라면 담임 선생님께 알려 주세요.';
  if (blocked) return frame(me,
    h('section', { class: 'hero' }, h('h1', {}, '들어올 수 없는 계정입니다')),
    h('div', { class: 'box' },
      h('h2', {}, me.email ?? ''), h('p', {}, blocked),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: (e) => run(e.target, () => api.signOut()) }, '다른 쪽으로 다시 로그인'))));
  const submit = (e) => {
    e.preventDefault();
    const x = a.value.trim(), y = b.value.trim();
    if (!x || !y) { err.textContent = '두 칸을 모두 적어 주세요.'; return; }
    if (!teacher && !/^\d{4,6}$/.test(x)) { err.textContent = '학번은 숫자로 적어 주세요. (예: 1학년 1반 1번 → 1101)'; return; }
    run(e.submitter, () => (teacher ? api.applyTeacher(x, y) : api.signupStudent(x, y)), err);
  };
  return frame(me,
    h('section', { class: 'hero' }, h('h1', {}, teacher ? '선생님 신청' : '학생 가입')),
    h('form', { class: 'box', onsubmit: submit },
      h('h2', {}, teacher ? '이름과 담당을 적어 주세요' : '학번과 이름을 적어 주세요'),
      h('p', {}, teacher ? '관리자가 확인하고 승인하면 선생님 화면에 들어올 수 있습니다.' : '한 번만 적으면 다음부터는 바로 들어옵니다.'),
      h('label', { htmlFor: 'a' }, teacher ? '이름' : '학번'), a,
      h('label', { htmlFor: 'b' }, teacher ? '담당 교과 · 업무' : '이름'), b,
      err,
      h('div', { class: 'row' },
        h('button', { class: 'btn', type: 'submit' }, teacher ? '신청하기' : '가입하기'),
        h('button', { class: 'link', type: 'button', onclick: (e) => run(e.target, () => api.signOut()) }, '다른 쪽으로 다시 로그인'))));
}

// ── 선생님: 승인 기다리는 중 / 거절됨
function waitView(me) {
  const rejected = me.kind === 'rejected';
  return frame(me,
    h('section', { class: 'hero' }, h('h1', {}, rejected ? '승인되지 않았습니다' : '승인을 기다리는 중입니다')),
    h('div', { class: 'box' },
      h('h2', {}, me.name ? me.name + ' 선생님' : '선생님'),
      h('p', {}, rejected ? '신청이 승인되지 않았습니다. 관리자에게 문의해 주세요.' : '관리자가 승인하면 이 화면이 선생님 첫 화면으로 바뀝니다. 승인 뒤에 다시 들어와 주세요.'),
      h('div', { class: 'row' },
        !rejected && h('button', { class: 'btn ghost', onclick: (e) => run(e.target, async () => {}) }, '다시 확인'),
        DEMO && !rejected && h('button', { class: 'btn', onclick: (e) => run(e.target, () => api.demoApprove()) }, '(연습) 승인된 것으로 보기'))));
}

// ── 관리자: 선생님 명단 (미리 넣어 두면 그 계정은 신청 · 승인 없이 바로 들어온다)
// 한 줄에 한 명 "아이디 또는 메일, 이름, 담당". 엑셀 · 시트에서 복사해 붙여도 된다(칸은 쉼표나 탭으로 구분)
// 방 관리자 역할 (총 관리자가 준다): [서버에 저장되는 이름, 화면에 보이는 이름, 할 수 있는 일]
const ROOM_ROLES = [
  ['deputy', '부관리자', '선생님 가입 승인 · 거절, 첫 화면 방 순서 바꾸기, 학생 알림판의 다른 선생님 글 고치기 · 지우기, 온라인 교무실 열람 기록 보기를 할 수 있습니다. 선생님 · 학생 명단, 백업, 계정 정리 같은 개인정보 관리는 할 수 없습니다.'],
  ['club', '창체관리자', '창체동아리의 기간 · 인원 설정, 동아리 넣기 · 폐쇄 · 되살리기 · 제거, 명단 내려받기를 할 수 있습니다.'],
  ['files', '자료관리자', '온라인 교무실에 묶음과 자료 링크를 넣고, 고치고, 지울 수 있고, 주간업무계획의 업무 · 담당자를 정합니다. (열람 기록은 관리자만 봅니다)'],
  ['after', '방과후관리자', '자율동아리(방과후) 방에서 프로그램과 학생 명단을 넣고, 강사에게 줄 출석 링크를 만들고, 출석부를 인쇄할 수 있습니다.'],
  ['cert', '이수증관리자', '이수증은 선생님이면 누구나 넣을 수 있습니다. 이수증관리자는 다른 선생님이 넣은 이수증까지 모두 고치고, 낸 파일을 모두 보고 받고 지울 수 있습니다.'],
];
const ADMIN_ABOUT = '관리자(총 관리자)는 선생님 · 학생 명단, 관리자 · 부관리자 지정, 백업, 학년도 정리, 계정 정리, 이용 기록 점검, 사진 동의 같은 개인정보 관리와 다이나미스 코디네이터 일을 모두 할 수 있습니다.';
let rosterOpen = false;   // 명단을 펴 둔 채로 넣고 빼도 접히지 않게 기억한다
function parseRoster(text) {
  return text.split(/\r?\n/).map((line) => line.split(/[,\t]/).map((x) => x.trim())).filter((c) => c[0]).map(([id, name = '', duty = '']) => {
    const email = (id.includes('@') ? id : id + '@' + ALLOWED_DOMAIN).toLowerCase();
    if (!email.endsWith('@' + ALLOWED_DOMAIN) || /\s/.test(email)) throw new Error(`교육청 계정(@${ALLOWED_DOMAIN})이 아닌 줄이 있어요: ${id}`);
    return { email, name, duty };
  });
}
function rosterPanel(list) {
  const box = h('textarea', { id: 'roster', rows: 4, placeholder: `kdyok0328@${ALLOWED_DOMAIN}\nabc1234@${ALLOWED_DOMAIN}, 김하늘, 국어` });
  const err = h('p', { class: 'err', role: 'alert' });
  const add = (e) => {
    let rows;
    try { rows = parseRoster(box.value); } catch (x) { err.textContent = x.message; return; }
    if (!rows.length) { err.textContent = '한 줄에 한 명씩 적어 주세요.'; return; }
    run(e.target, () => api.allowedAdd(rows), err);
  };
  return h('details', { class: 'panel fold', open: rosterOpen, ontoggle: (e) => { rosterOpen = e.target.open; } },
    h('summary', {}, `선생님 명단 ${list.length}명`, h('span', {}, '여기 있는 계정은 승인 없이 바로 들어옵니다')),
    h('div', { class: 'pad' },
      h('label', { htmlFor: 'roster' }, '명단 넣기 — 한 줄에 메일 하나씩. 이름과 담당은 쉼표 뒤에 적어도 되고 비워도 됩니다'),
      box, err,
      h('button', { class: 'btn small', onclick: add }, '명단에 넣기')),
    list.map((a) => {
      // 권한: 아직 안 들어온 선생님은 처음 로그인할 때 받는다. 서버에 0006_roster_grants.sql 을 실행하기 전에는 값이 없어 버튼을 숨긴다
      const who = a.name || a.email.split('@')[0], when = a.joined ? '' : '\n아직 로그인하지 않아서, 처음 로그인할 때 이 권한을 가지고 들어옵니다.';
      const grant = (key, label, about) => a[key] !== undefined && h('button', { class: 'btn small ' + (a[key] ? 'danger' : 'ghost'), onclick: (e) => {
        if (sure(a[key] ? `${who} 님의 ${label} 권한을 거둘까요?` : `${who} 님에게 ${label} 권한을 줄까요?\n${about}${when}`)) run(e.target, () => api.allowedGrant(a.email, key, !a[key]), err);
      } }, a[key] ? `${label} 해제` : `${label} 지정`);
      return h('div', { class: 'item' },
        h('div', {}, h('b', {}, who), a.duty && ` · ${a.duty}`, ' ', a.admin && h('span', { class: 'tag' }, '관리자'),
          ROOM_ROLES.map(([key, label]) => a[key] && !a.admin && h('span', { class: 'tag' }, label)),
          h('span', {}, `${a.email} · ${a.joined ? '들어옴' : '아직 로그인 안 함'}`)),
        h('div', { class: 'acts' },
          ROOM_ROLES.map(([key, label, about]) => !a.admin && grant(key, label, about)),
          grant('admin', '관리자', ADMIN_ABOUT),
          h('button', { class: 'btn small danger', onclick: (e) => { if (sure(`${a.email} 을 명단에서 뺄까요?\n이미 들어와 있는 계정은 그대로 남습니다.`)) run(e.target, () => api.allowedRemove(a.email)); } }, '빼기')));
    }));
}

// ── 관리자: 학생 명단 (AIEP 아이디). 엑셀 파일을 올리면 파일 안의 아이디만 골라 넣는다
// 명단이 있으면 명단의 아이디만 학생으로 가입할 수 있고, 그 아이디는 승인 없이 바로 들어온다
let idsOpen = false;
// 교육청 계정뿐 아니라 학교에서 만들어 준 구글 아이디(다른 메일 주소)도 넣을 수 있다
const MAIL_RE = /^[a-z0-9._+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/;
// 표의 줄들 → [{ email, code?, name? }]. 머리 줄에 "학번"과 "이름(성명)" 칸이 있으면 그 칸을 학번 · 이름으로 읽고, 없으면 메일만 고른다
function pickIds(rows) {
  const out = new Map(); let ci = -1, ni = -1;
  for (const row of rows) {
    const cells = row.map((x) => String(x ?? '').trim()), bare = cells.map((c) => c.replace(/\s/g, ''));
    const nameAt = bare.findIndex((c) => c === '이름' || c === '성명');
    if (bare.includes('학번') && nameAt >= 0) { ci = bare.indexOf('학번'); ni = nameAt; continue; }
    const email = cells.map((c) => c.toLowerCase()).find((c) => MAIL_RE.test(c));
    if (!email) continue;
    const code = ci >= 0 ? cells[ci] : '', name = ni >= 0 ? cells[ni] : '';
    out.set(email, /^\d{4,6}$/.test(code) && name ? { email, code, name } : { email });
  }
  return [...out.values()];
}
// 적는 칸: 한 줄에 "아이디(메일)" 또는 "아이디(메일), 학번, 이름". @ 가 없으면 그 분류의 메일 주소 뒷부분을 붙인다 (없으면 교육청 계정)
const typedIds = (text, domain) => pickIds([['메일', '학번', '이름'], ...text.split(/\r?\n/).map((line) => {
  const [id = '', code = '', name = ''] = line.split(/[,\t]/).map((x) => x.trim());
  return [id && !id.includes('@') ? id + '@' + (domain || ALLOWED_DOMAIN) : id, code, name];
})]);
const idText = (s, domain = ALLOWED_DOMAIN) => (domain && s.email.endsWith('@' + domain) ? s.email.split('@')[0] : s.email) + (s.code ? ` · ${s.code} ${s.name}` : '');
// 학생 명단. groups = 분류 목록 [{ name, domain }] (예: AIEP 아이디, 회현 아이디). 분류마다 접고 펼 수 있고, 관리자가 분류를 더 만들 수 있다
//   groups 가 null 이면(서버에 0022 를 아직 실행하지 않음) 분류 없이 예전처럼 한 덩어리로 보여 준다
const idsOpenGroups = new Set();
function studentPanel(list, groups) {
  const joined = list.filter((s) => s.joined).length;
  // 분류 하나의 안쪽: 올리기 · 적어 넣기 · 목록.  g.name 이 null = 분류 기능 없음, '' = 분류 없는 아이디
  const inside = (g, items) => {
    const err = h('p', { class: 'err', role: 'alert' }), dom = g.domain || '', label = g.name || '학생 명단';
    const box = h('textarea', { rows: 3, 'aria-label': `${label}에 넣을 아이디`, placeholder: `한 줄에 한 명: 아이디(메일), 학번, 이름\n${dom ? 'abc.kim12' : 'abc.kim12@' + ALLOWED_DOMAIN}\n${dom ? 'hh2201' : 'hh2201@gmail.com'}, 2201, 홍길동` });
    const add = (btn, ids, from) => {
      err.textContent = '';
      if (!ids.length) { err.textContent = `${from}에서 학생 아이디(메일 주소)를 찾지 못했어요.`; return; }
      const named = ids.filter((s) => s.code).length, other = dom ? ids.filter((s) => !s.email.endsWith('@' + dom)).length : 0;
      if (!sure(`학생 아이디 ${ids.length}개를 찾았어요${named ? ` (학번 · 이름까지 있는 학생 ${named}명)` : ''}. ${g.name ? `'${g.name}' 분류에` : '학생 명단에'} 넣을까요?${other ? `\n이 가운데 ${other}개는 메일 주소가 @${dom} 이 아닙니다.` : ''}\n\n${ids.slice(0, 5).map((s) => idText(s, dom)).join('\n')}${ids.length > 5 ? `\n… 외 ${ids.length - 5}개` : ''}`, () => add(btn, ids, from))) return;
      run(btn, async () => {
        const r = await api.studentIdsAdd(ids, g.name || undefined);
        tell(`${r.added}개를 새로 넣었어요.` + (ids.length - r.added - r.skipped ? ` ${ids.length - r.added - r.skipped}개는 이미 명단에 있었어요.` : '') + (r.skipped ? ` ${r.skipped}개는 선생님 계정이라 넣지 않았어요.` : ''));
      }, err);
    };
    const file = h('input', { type: 'file', accept: '.xlsx,.csv', hidden: true });
    const pick = h('button', { class: 'btn small', onclick: () => file.click() }, '엑셀 파일 올리기');
    file.onchange = async () => {
      const f = file.files[0]; file.value = '';
      if (!f) return;
      try { add(pick, pickIds(await readTable(f)), '파일'); } catch (x) { err.textContent = x.message; }
    };
    return [
      h('div', { class: 'pad' },
        g.name !== '' && h('div', { class: 'acts' }, pick, file,
          items.length > 0 && h('button', { class: 'btn small danger', onclick: (e) => { if (sure(`${g.name ? `'${g.name}' 분류의 아이디` : '학생 명단'} ${items.length}명을 모두 비울까요?\n이미 가입한 학생의 계정과 자료는 그대로 남습니다.${list.length === items.length ? '\n명단이 모두 비면 교육청 계정이면 누구나 학생으로 가입할 수 있게 됩니다.' : ''}`)) run(e.target, () => api.studentIdsClear(g.name ?? undefined), err); } }, g.name ? '이 분류 비우기' : '명단 비우기'),
          g.name && items.length === 0 && h('button', { class: 'btn small danger', onclick: (e) => { if (sure(`'${g.name}' 분류를 지울까요?`)) run(e.target, () => api.studentGroupRemove(g.name), err); } }, '분류 지우기')),
        g.name === '' && h('div', { class: 'acts' }, h('button', { class: 'btn small danger', onclick: (e) => { if (sure(`분류 없는 아이디 ${items.length}명을 모두 비울까요?\n이미 가입한 학생의 계정과 자료는 그대로 남습니다.`)) run(e.target, () => api.studentIdsClear(''), err); } }, '모두 비우기')),
        g.name !== '' && box, err,
        g.name !== '' && h('button', { class: 'btn small ghost', onclick: (e) => add(e.target, typedIds(box.value, dom), '적은 내용') }, '적은 아이디 넣기')),
      h('div', { class: 'scroll' }, items.map((s) => h('div', { class: 'item' },
        h('div', {}, h('b', {}, idText(s, dom || ALLOWED_DOMAIN)), h('span', {}, s.joined ? '가입함' : '아직 로그인 안 함')),
        h('button', { class: 'btn small danger', onclick: (e) => { if (sure(`${s.email} 을 학생 명단에서 뺄까요?\n이미 가입한 학생이면 계정은 그대로 남습니다.`)) run(e.target, () => api.studentIdsRemove(s.email)); } }, '빼기')))),
    ];
  };
  const hints = [
    h('p', { class: 'hint' }, 'AIEP에서 내려받은 학생 목록 엑셀을 그대로 올리면 아이디만 골라 넣습니다. 학교에서 만들어 준 구글 아이디(다른 메일 주소)도 넣을 수 있고, 명단에 있는 아이디는 교육청 계정이 아니어도 학생으로 로그인됩니다.'),
    h('p', { class: 'hint' }, '엑셀 첫 줄에 "학번"과 "이름" 칸이 있거나 아래 칸에 "아이디, 학번, 이름"으로 적으면 학번 · 이름까지 저장합니다. 그 학생은 처음 로그인할 때 아무것도 적지 않고 바로 들어옵니다.'),
  ];
  const summary = h('summary', {}, `학생 명단 ${list.length}명`, h('span', {}, list.length ? `가입 ${joined}명 · 명단에 있는 아이디만 학생으로 들어옵니다` : '비어 있어서 지금은 교육청 계정이면 누구나 학생으로 가입할 수 있습니다'));
  const outer = { class: 'panel fold', open: idsOpen, ontoggle: (e) => { if (e.target === e.currentTarget) idsOpen = e.target.open; } };
  if (!groups) return h('details', outer, summary, h('div', { class: 'pad' }, hints), inside({ name: null, domain: '' }, list));
  const rest = list.filter((s) => !groups.some((g) => g.name === s.grp));
  const sections = [...groups.map((g) => [g, list.filter((s) => s.grp === g.name)]), ...(rest.length ? [[{ name: '', domain: '' }, rest]] : [])];
  const gErr = h('p', { class: 'err', role: 'alert' });
  const gName = h('input', { maxlength: 30, placeholder: '분류 이름 (예: 회현 아이디)', 'aria-label': '새 분류 이름' });
  const gDom = h('input', { maxlength: 60, placeholder: '메일 주소 뒷부분 (예: hoehyun.ms.kr)', 'aria-label': '새 분류의 메일 주소 뒷부분' });
  return h('details', outer, summary,
    h('div', { class: 'pad' }, hints, h('p', { class: 'hint' }, '아이디는 아래 분류를 펼쳐서 넣습니다. 분류는 보기 편하게 나누는 것이고, 어느 분류에 있든 명단에 있는 아이디는 똑같이 학생으로 로그인됩니다.')),
    sections.map(([g, items]) => h('details', { class: 'fold idgroup', open: idsOpenGroups.has(g.name), ontoggle: (e) => { if (e.target !== e.currentTarget) return; if (e.target.open) idsOpenGroups.add(g.name); else idsOpenGroups.delete(g.name); } },
      h('summary', {}, `${g.name || '분류 없음'} ${items.length}명`, h('span', {}, [g.domain && '@' + g.domain, `가입 ${items.filter((s) => s.joined).length}명`].filter(Boolean).join(' · '))),
      inside(g, items))),
    h('div', { class: 'pad idgroup-new' },
      h('label', {}, '분류 추가'),
      h('div', { class: 'acts' }, gName, gDom,
        h('button', { class: 'btn small ghost', onclick: (e) => { gErr.textContent = ''; if (!gName.value.trim()) { gErr.textContent = '분류 이름을 적어 주세요.'; return; } idsOpenGroups.add(gName.value.trim()); run(e.target, () => api.studentGroupAdd(gName.value, gDom.value), gErr); } }, '분류 만들기')),
      h('p', { class: 'hint' }, '메일 주소 뒷부분을 적어 두면, 그 분류에 아이디를 적을 때 @ 뒤를 생략할 수 있고 이미 들어 있던 같은 주소의 아이디가 그 분류로 모입니다. 비워 둬도 됩니다.'),
      gErr));
}
// ── 관리자: 들어와 있는 선생님 목록. 여기서 다른 선생님을 관리자로 지정하거나 해제한다
let staffOpen = false;
function staffPanel(list, me) {
  const admins = list.filter((t) => t.role === 'admin').length;
  return h('details', { class: 'panel fold', open: staffOpen, ontoggle: (e) => { staffOpen = e.target.open; } },
    h('summary', {}, `들어온 선생님 ${list.length}명`, h('span', {}, `관리자 ${admins}명 · 관리자 권한을 나눌 수 있습니다`)),
    list.map((t) => {
      const isAdmin = t.role === 'admin', self = t.id === 'me' || t.id === me.id;
      const ask = isAdmin ? `${t.name} 님의 관리자 권한을 해제할까요?${self ? '\n해제하면 이 화면의 관리 기능을 더는 쓸 수 없습니다.' : ''}`
        : `${t.name} 님을 관리자로 지정할까요?\n${ADMIN_ABOUT}`;
      // 방 관리자 역할: 총 관리자가 준다. 서버에 0004_clubs.sql 을 실행하기 전에는 roles 가 없어 버튼을 숨긴다
      const has = (key) => (t.roles ?? []).includes(key);
      return h('div', { class: 'item' },
        h('div', {}, h('b', {}, t.name), t.duty && ` · ${t.duty}`, ' ', isAdmin && h('span', { class: 'tag' }, '관리자'),
          ROOM_ROLES.map(([key, label]) => has(key) && !isAdmin && h('span', { class: 'tag' }, label)),
          h('span', {}, t.email + (self ? ' · 나' : ''))),
        h('div', { class: 'acts' },
          ROOM_ROLES.map(([key, label, about]) => t.roles && !isAdmin && h('button', { class: 'btn small ' + (has(key) ? 'danger' : 'ghost'), onclick: (e) => {
            if (sure(has(key) ? `${t.name} 님의 ${label} 역할을 거둘까요?` : `${t.name} 님을 ${label}로 지정할까요?\n${about}`)) run(e.target, () => api.setRole(t.id, key, !has(key)));
          } }, has(key) ? `${label} 해제` : `${label} 지정`)),
          h('button', { class: 'btn small ' + (isAdmin ? 'danger' : 'ghost'), onclick: (e) => { if (sure(ask)) run(e.target, () => api.setAdmin(t.id, !isAdmin)); } }, isAdmin ? '관리자 해제' : '관리자로 지정')));
    }));
}

// ── 관리자: 자료 백업. 서버 자료를 zip 파일 하나로 내려받는다 (db/0029_backup.sql)
let backupOpen = false, backupFiles = false, backupNote = '';
function backupPanel() {
  const note = h('p', { class: 'hint backup-note', role: 'status' }, backupNote);
  const go = async (btn) => {
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      const r = await makeBackup(backupFiles, (text) => { note.textContent = text; });
      saveBlob(r.blob, r.name);
      backupNote = `${new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })} 에 받았습니다 · 표 ${r.tables}개 ${r.rows}줄` + (backupFiles ? ` · 첨부 파일 ${r.files}개` : '') + (r.failed ? ` · 받지 못한 파일 ${r.failed}개(zip 안의 읽어보세요.txt 참고)` : '') + ` · ${r.name}`;
    } catch (e) { backupNote = ''; tell(e?.message || String(e)); }
    finally { btn.disabled = false; note.textContent = backupNote; }
  };
  return h('details', { class: 'panel fold', open: backupOpen, ontoggle: (e) => { backupOpen = e.target.open; } },
    h('summary', {}, '자료 백업', h('span', {}, '서버에 쌓인 자료를 파일 하나로 내려받습니다')),
    h('div', { class: 'pad' },
      h('p', { class: 'hint' }, '선생님 · 학생 명단, 성적확인서와 서명, 가정통신문, 알림판, 동아리, 주간업무계획 등 서버의 모든 표를 zip 파일 하나로 받습니다. 받은 파일은 학교 드라이브의 접근이 제한된 폴더에 보관해 주세요. 학기 말이나 한 달에 한 번쯤 받아 두면 좋습니다.'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: backupFiles, onchange: (e) => { backupFiles = e.target.checked; } }), ' 첨부 파일도 함께 (올린 PDF · 사진 · 이수증 등. 오래 걸릴 수 있습니다)'),
      h('div', { class: 'acts' }, h('button', { class: 'btn', onclick: (e) => {
        if (sure('학생 이름 · 성적 · 서명이 들어 있는 파일이 이 기기에 저장됩니다.\n공용 컴퓨터라면 받지 마세요. 계속할까요?')) go(e.currentTarget);
      } }, '전체 백업 내려받기')),
      note));
}

// ── 관리자: 네이버 웍스 연결. 학교 자료를 웍스 공용 드라이브 한 곳에 학년도별로 모은다 (db/0036_works.sql, 서버 함수 works-drive)
let worksOpen = false, worksNote = '', worksDrives = null;
function worksPanel(st, me) {
  const act = (btn, work) => run(btn, async () => { worksOpen = true; await work(); });
  const say = (t) => { worksNote = t; };
  const choose = () => {
    let pick = worksDrives.find((d) => d.write)?.id ?? '';
    return h('div', { class: 'pad works-pick' },
      h('label', {}, '자료를 모을 공용 드라이브 ',
        h('select', { onchange: (e) => { pick = e.target.value; } },
          worksDrives.map((d) => h('option', { value: d.id, disabled: !d.write, selected: d.id === pick }, d.name + (d.write ? '' : ' (읽기만 가능)'))))),
      h('div', { class: 'acts' },
        h('button', { class: 'btn small', onclick: (e) => act(e.currentTarget, async () => { if (!pick) throw new Error('쓰기 권한이 있는 공용 드라이브가 없습니다. 웍스에서 공용 드라이브를 만들거나 연결한 계정에 쓰기 권한을 주세요'); await works.pick(pick); worksDrives = null; say('공용 드라이브를 골랐습니다. [연결 시험]으로 파일이 잘 들어가는지 확인해 보세요.'); }) }, '이 드라이브에 모으기'),
        h('button', { class: 'btn small ghost', onclick: () => { worksDrives = null; draw(); } }, '취소')));
  };
  let body;
  if (st.error) body = [h('p', { class: 'hint' }, st.error)];
  else if (!st.connected) body = [
    h('p', { class: 'hint' }, '학교 자료(프로세스 저널 · 온라인 교무실 · 다이나미스(SA) · 회현 아틀라스)를 네이버 웍스 공용 드라이브 한 곳에 학년도별로 모으기 위한 연결입니다. 공용 드라이브에 쓰기 권한이 있는 웍스 관리자 계정으로 한 번 로그인하면 됩니다. 연결 열쇠는 서버에만 보관되고 화면 · 학생 · 백업 파일로는 나가지 않습니다.'),
    h('div', { class: 'acts' }, h('button', { class: 'btn', onclick: (e) => act(e.currentTarget, async () => { say(''); await works.start(me); }) }, '네이버 웍스 연결하기'))];
  else body = [
    h('p', {}, h('b', {}, '연결됨'), ` · ${st.by ? st.by + ' 선생님 · ' : ''}${st.at}`),
    h('p', {}, '자료가 쌓이는 곳: ', st.ready ? h('b', {}, `${st.drive} / 회현 아고라 / ${st.year} / …`) : h('span', { class: 'tag' }, '공용 드라이브를 아직 고르지 않았습니다')),
    worksDrives ? choose() : h('div', { class: 'acts' },
      h('button', { class: 'btn small ' + (st.ready ? 'ghost' : ''), onclick: (e) => act(e.currentTarget, async () => { worksDrives = await works.drives(); if (!worksDrives.length) { worksDrives = null; throw new Error('연결한 계정으로 볼 수 있는 공용 드라이브가 없습니다. 웍스 관리자 화면에서 공용 드라이브를 먼저 만들어 주세요'); } }) }, st.ready ? '다른 공용 드라이브로 바꾸기' : '공용 드라이브 고르기'),
      st.ready && h('button', { class: 'btn small', onclick: (e) => act(e.currentTarget, async () => {
        say('시험하는 중…'); const r = await works.test();
        say(`시험 파일을 넣었습니다: ${r.path} / ${r.name}${r.direct ? ' · 큰 영상도 학생 기기에서 웍스로 바로 보낼 수 있는 방식입니다' : ''}. 웍스 드라이브에서 확인해 보세요.`);
      }) }, '연결 시험')),
    st.tested_at && h('p', { class: 'hint' }, `마지막 시험 ${st.tested_at} · 웍스에 넣은 파일 ${st.files}개`),
    (st.recent ?? []).length > 0 && h('ul', { class: 'hint works-recent' }, st.recent.map((f) => h('li', {}, `${f.path}/${f.name} · ${f.by} · ${f.at}`))),
    st.broken && h('div', { class: 'works-broken' },
      h('p', {}, h('b', {}, '⚠ 연결이 끊겼습니다.'), ' 지금은 아무도 웍스에 파일을 올리거나 열 수 없고, 모든 사람 화면 맨 위에 알림이 떠 있습니다. 웍스 관리자 계정으로 다시 연결해 주세요.'),
      h('div', { class: 'acts' }, h('button', { class: 'btn', onclick: (e) => act(e.currentTarget, async () => { say(''); await works.start(me); }) }, '네이버 웍스 다시 연결하기'))),
    st.ready && !st.broken && h('div', { class: 'works-tools' },
      h('p', { class: 'hint' }, h('b', {}, '이수증 파일'), st.certs_left > 0 ? ` · 아직 이 서버에 있는 파일 ${st.certs_left}개 (새로 올리는 것은 웍스로 갑니다)` : ' · 모두 웍스에 있습니다'),
      st.certs_left > 0 && h('div', { class: 'acts' }, h('button', { class: 'btn small', onclick: (e) => act(e.currentTarget, async () => {
        let moved = 0, failed = [], left = st.certs_left;
        for (let round = 0; round < 50 && left > 0; round++) {
          const r = await works.moveCerts(); moved += r.moved; failed = r.failed; left = r.left;
          say(`옮기는 중… ${moved}개 옮김 · 남은 ${left}개`);
          if (!r.moved) break;
        }
        say(`이수증 파일 ${moved}개를 웍스(${st.year} / 이수증)로 옮기고 이 서버에서는 지웠습니다.${left ? ` 옮기지 못한 파일 ${left}개${failed.length ? `(${failed.slice(0, 3).join(', ')}…)` : ''}가 남았습니다. 다시 눌러 보세요.` : ''}`);
      }) }, `이수증 파일 ${st.certs_left}개를 웍스로 옮기기`)),
      // 온라인 교무실 (db/0039_works_files.sql): 올린 파일은 웍스로 옮기고, 구글 드라이브 링크는 자료관리자가 [고치기 → 파일로 바꾸기]로 하나씩 옮긴다
      st.rs && h('p', { class: 'hint' }, h('b', {}, '온라인 교무실 파일'), st.rs.files > 0 ? ` · 아직 이 서버에 있는 파일 ${st.rs.files}개 (새로 올리는 것은 웍스로 갑니다)` : ' · 올린 파일은 모두 웍스에 있습니다',
        st.rs.google > 0 ? ` · 구글 드라이브에 걸어 둔 링크 ${st.rs.google}개${st.rs.google_private ? `(그중 개인정보 표시 ${st.rs.google_private}개)` : ''}는 자동으로 옮길 수 없어, 온라인 교무실에서 [고치기 → 이 링크를 파일로 바꾸기]로 하나씩 옮겨 주세요` : ''),
      st.rs?.files > 0 && h('div', { class: 'acts' }, h('button', { class: 'btn small', onclick: (e) => act(e.currentTarget, async () => {
        let moved = 0, failed = [], left = st.rs.files;
        for (let round = 0; round < 100 && left > 0; round++) {
          const r = await works.moveFiles(); moved += r.moved; failed = r.failed; left = r.left;
          say(`옮기는 중… ${moved}개 옮김 · 남은 ${left}개`);
          if (!r.moved) break;
        }
        say(`온라인 교무실 파일 ${moved}개를 웍스(${st.year} / 온라인 교무실)로 옮기고 이 서버에서는 지웠습니다.${left ? ` 옮기지 못한 파일 ${left}개${failed.length ? `(${failed.slice(0, 3).join(', ')}…)` : ''}가 남았습니다. 다시 눌러 보세요.` : ''}`);
      }) }, `온라인 교무실 파일 ${st.rs.files}개를 웍스로 옮기기`)),
      h('p', { class: 'hint' }, h('b', {}, '기록 보관'), ` · 서버의 모든 기록(명단 · 성적확인서 · 서명 · 신청 등)을 표마다 엑셀(CSV) 파일로 웍스 "${st.year} / 기록 보관 / 날짜" 폴더에 남깁니다. 한 달에 한 번, 학기 말과 학년도 말에는 꼭 해 주세요.`, st.archived_at ? ` 마지막 보관: ${st.archived_at}` : ' 아직 보관한 적이 없습니다.'),
      h('div', { class: 'acts' }, h('button', { class: 'btn small', onclick: (e) => {
        if (sure('서버의 모든 기록을 웍스 공용 드라이브에 보관할까요?\n학생 이름 · 성적 · 서명이 들어 있는 파일이 웍스에 생깁니다. 공용 드라이브를 볼 수 있는 사람을 꼭 필요한 관리자로만 정해 두세요.')) act(e.currentTarget, async () => {
          let r = { next: 0 };
          while (r.next != null) { r = await works.archive(r.next); say(`보관하는 중… 표 ${r.done} / ${r.total}`); }
          say(`기록을 보관했습니다: ${r.path} (표 ${r.total}개). 웍스 드라이브에서 확인해 보세요.`);
        });
      } }, '웍스에 기록 보관하기'))),
    st.days_left <= 20 && h('p', { class: 'hint' }, `⚠ 웍스 연결은 90일 동안 한 번도 쓰지 않으면 끊깁니다. 남은 날 ${st.days_left}일 — [연결 시험]을 한 번 누르면 다시 90일이 됩니다.`),
    h('div', { class: 'acts' }, h('button', { class: 'btn small danger', onclick: (e) => {
      if (sure('네이버 웍스 연결을 끊을까요?\n웍스에 이미 들어간 파일은 그대로 남습니다. 다시 쓰려면 연결하기를 처음부터 합니다.')) act(e.currentTarget, async () => { await works.disconnect(); worksDrives = null; say('연결을 끊었습니다.'); });
    } }, '연결 끊기'))];
  return h('details', { class: 'panel fold', open: worksOpen, ontoggle: (e) => { worksOpen = e.target.open; } },
    h('summary', {}, '네이버 웍스 연결', h('span', {}, st.error ? '설치가 끝나지 않았습니다' : !st.connected ? '학교 자료를 웍스 공용 드라이브에 학년도별로 모읍니다' : st.ready ? `연결됨 · ${st.drive}` : '연결됨 · 공용 드라이브를 골라 주세요')),
    h('div', { class: 'pad' }, body, worksNote && h('p', { class: 'hint', role: 'status' }, worksNote)));
}

// ── 첫 화면: 방 카드
const canEnter = (room, me) => room.who === 'all' || me.kind === 'teacher';
const AIEP_URL = 'https://ai.jbedu.kr/';
const WORKS_DRIVE_URL = 'https://drive.worksmobile.com/';   // 웍스 폴더 주소를 아직 정하지 않았을 때
let ordering = null;   // 관리자가 방 순서 · 중요 표시를 바꾸는 중이면 { order: [방 id], hot: [중요한 방 id] }
// ── 관리 화면(#/admin): 첫 화면에 늘어서 있던 관리 칸을 탭 네 개로 모았다
//   총 관리자: 네 탭 모두.  부관리자(0041): "승인 · 운영" 탭만 (나머지는 개인정보라 서버도 거절한다)
let adminTab = sessionStorage.getItem('sr_admin_tab') || 'ops';
let startOrdering = false;   // 관리 화면에서 "방 순서 바꾸기"를 누르면 첫 화면으로 가서 바로 바꾸는 상태로 연다
const ADMIN_TABS = [
  ['ops', '승인 · 운영'],
  ['people', '선생님 · 학생 명단'],
  ['data', '백업 · 웍스 · 학년도'],
  ['privacy', '개인정보 보호'],
];
async function adminView(me) {
  const admin = me.kind === 'teacher' && me.role === 'admin';
  if (!admin && !isDeputy(me)) { location.hash = '#/'; return []; }
  const tabs = admin ? ADMIN_TABS : ADMIN_TABS.slice(0, 1);
  if (!tabs.some(([k]) => k === adminTab)) adminTab = 'ops';
  const pick = (k) => { adminTab = k; sessionStorage.setItem('sr_admin_tab', k); draw(); };
  let body;
  if (adminTab === 'ops') {
    let waiting = [], waitErr = '';
    try { waiting = await api.pendingTeachers(); } catch (e) { waitErr = admin ? (e?.message || String(e)) : '서버에 0041_deputy.sql 을 아직 실행하지 않아 부관리자는 승인 목록을 볼 수 없습니다. 총 관리자에게 알려 주세요.'; }
    body = [
      h('p', { class: 'section' }, `승인을 기다리는 선생님 ${waiting.length}명`),
      h('div', { class: 'panel' },
        waitErr ? h('div', { class: 'empty' }, waitErr)
        : waiting.length === 0 ? h('div', { class: 'empty' }, '기다리는 신청이 없습니다.') : waiting.map((w) => h('div', { class: 'item' },
          h('div', {}, h('b', {}, w.name), ` · ${w.duty}`, h('span', {}, `${w.email} · ${w.at ?? ''}`)),
          h('div', { class: 'acts' },
            h('button', { class: 'btn small', onclick: (e) => run(e.target, () => api.decideTeacher(w.id, true)) }, '승인'),
            h('button', { class: 'btn small danger', onclick: (e) => { if (sure(`${w.name} 님의 신청을 거절할까요?`)) run(e.target, () => api.decideTeacher(w.id, false)); } }, '거절'))))),
      h('p', { class: 'section' }, '다른 방에서 하는 운영 일'),
      h('div', { class: 'panel' },
        h('div', { class: 'item' },
          h('div', {}, h('b', {}, '첫 화면 방 순서 · 중요 표시'), h('span', {}, '모든 선생님 · 학생의 첫 화면에 그대로 나옵니다')),
          h('div', { class: 'acts' }, h('button', { class: 'btn small ghost', onclick: () => { startOrdering = true; location.hash = '#/'; } }, '바꾸러 가기'))),
        h('div', { class: 'item' },
          h('div', {}, h('b', {}, '학생 알림판'), h('span', {}, '다른 선생님이 올린 알림도 알림판에서 바로 고치거나 지울 수 있습니다')),
          h('div', { class: 'acts' }, h('a', { class: 'btn small ghost', href: '#/room/notice' }, '알림판 열기'))),
        h('div', { class: 'item' },
          h('div', {}, h('b', {}, '온라인 교무실 열람 기록'), h('span', {}, '개인정보 자료를 누가 열었는지는 온라인 교무실의 [열람 기록] 버튼에서 봅니다')),
          h('div', { class: 'acts' }, h('a', { class: 'btn small ghost', href: '#/room/files' }, '온라인 교무실 열기')))),
      !admin && h('p', { class: 'hint adm-note' }, '부관리자는 개인정보를 다루지 않는 운영 일만 맡습니다. 선생님 · 학생 명단, 권한 주기, 백업, 네이버 웍스, 학년도 정리, 계정 정리, 이용 기록 점검, 사진 동의 명단은 총 관리자만 다룹니다.'),
    ];
  } else if (adminTab === 'people') {
    // 서버에 0003 · 0005 · 0022 를 아직 실행하지 않았으면 그 칸만 빼고 보여 준다
    const staff = await api.staffList().catch(() => null);
    const ids = await api.studentIds().catch(() => null);
    const idGroups = ids ? await api.studentGroups().catch(() => null) : null;
    body = [
      h('p', { class: 'hint adm-note' }, '부관리자는 "들어온 선생님"에서 선생님 이름 옆의 [부관리자 지정] 버튼으로 줍니다.'),
      rosterPanel(await api.allowedList()),
      staff && staffPanel(staff, me),
      ids && studentPanel(ids, idGroups),
    ];
  } else if (adminTab === 'data') {
    // 네이버 웍스 로그인에서 돌아왔으면 연결을 마무리한다 (works-api.js 가 주소에서 받아 둔 것)
    const nwBack = sessionStorage.getItem('nw_back');
    if (nwBack) {
      sessionStorage.removeItem('nw_back'); worksOpen = true;
      try { await works.finish(JSON.parse(nwBack)); worksNote = '네이버 웍스를 연결했습니다. 이제 자료를 모을 공용 드라이브를 골라 주세요.'; }
      catch (e) { worksNote = e?.message || String(e); }
    }
    const worksSt = await works.status().catch((e) => ({ error: e?.message || String(e) }));
    if (worksSt?.ready) worksSt.rs = await works.filesLeft();      // 온라인 교무실 파일 · 구글 링크 개수 (0039 실행 전에는 null)
    body = [backupPanel(), worksPanel(worksSt, me), yearPanel()];
  } else {
    body = [
      accountsPanel(), logsPanel(), consentPanel(),
      h('p', { class: 'hint adm-note' }, '개인정보 처리방침 화면(책임자 · 연락처 · 시행일)은 ', h('a', { href: '#/privacy' }, '개인정보 처리방침'), ' 화면 아래의 [학교가 정할 칸 고치기]에서 고칩니다.'),
    ];
  }
  return frame(me,
    h('a', { class: 'back', href: '#/' }, '← 첫 화면'),
    h('div', { class: 'roomhead' }, h('h1', {}, admin ? '관리 화면' : '관리 화면 (부관리자)')),
    tabs.length > 1 && h('nav', { class: 'adm-tabs', 'aria-label': '관리 화면 탭' },
      tabs.map(([k, label]) => h('button', { class: 'adm-tab' + (k === adminTab ? ' on' : ''), 'aria-current': k === adminTab ? 'page' : null, onclick: () => pick(k) }, label))),
    ...body);
}

async function homeView(me) {
  const admin = me.kind === 'teacher' && me.role === 'admin', ops = admin || isDeputy(me);
  // 네이버 웍스 로그인에서 돌아왔으면 관리 화면에서 연결을 마무리한다
  if (admin && sessionStorage.getItem('nw_back')) { adminTab = 'data'; location.hash = '#/admin'; return []; }
  const waiting = ops ? await api.pendingTeachers().catch(() => []) : [];
  const today = new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
  // 새 소식: 새로 올라온 알림 · 서명할 성적확인서. 누르면 그 방으로 가고 사라진다 (7일이 지나도 사라진다)
  const news = await newsFor(me).catch(() => []);
  // 학생: 자기 반이 대상인 프로세스 저널을 맨 위에 카드로 보여 준다 (교과마다 하나)
  const journals = await journalHome(me).catch(() => null);
  // 학생: 첫 화면 '내 뱃지' 버튼의 숫자 (받은 뱃지 / 모든 뱃지)
  const badges = await badgeCount(me).catch(() => null);
  // 방 순서와 중요 표시: 관리자가 정해 둔 대로. 순서에 없는 방은 기본 순서로 뒤에 붙는다
  const set = await api.roomOrder().catch(() => ({})), saved = Array.isArray(set?.order) ? set.order : [], hot = Array.isArray(set?.hot) ? set.hot : [];
  const sorted = (list) => { const rank = (r) => { const i = list.indexOf(r.id); return i < 0 ? 1000 + ROOMS.indexOf(r) : i; }; return [...ROOMS].sort((a, b) => rank(a) - rank(b)); };
  const move = (id, by) => { const o = ordering.order, i = o.indexOf(id), j = i + by; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; draw(); };
  const mark = (id) => { ordering.hot = ordering.hot.includes(id) ? ordering.hot.filter((x) => x !== id) : [...ordering.hot, id]; draw(); };
  if (startOrdering && ops) { startOrdering = false; ordering = { order: sorted(saved).map((r) => r.id), hot: [...hot] }; }
  // 선생님에게만: 네이버 웍스 학교 공용 폴더 바로가기 (주소는 온라인 교무실 [고치기]에서 정한 웍스 폴더 주소를 함께 쓴다)
  const worksUrl = me.kind === 'teacher' ? ((await rs.worksLink().catch(() => ({}))).url || WORKS_DRIVE_URL) : '';
  const seeNews = (x) => { markSeen(me, [x.id]); if (x.post) sessionStorage.setItem('nb_jump', x.post); if (x.tab) sessionStorage.setItem('sg_tab', x.tab); };
  return frame(me,
    h('section', { class: 'hero' },
      h('p', { class: 'date' }, today),
      h('h1', {}, me.name ? `${me.name}${me.kind === 'student' ? '' : ' 선생님'},` : '안녕하세요,', h('br'), '어디로 갈까요?'),
      h('div', { class: 'hero-go' },
        badges && h('a', { class: 'aiep badge', href: '#/room/badge' },
          h('span', { class: 'aiep-sub' }, '칭찬 뱃지', news.some((x) => x.id.startsWith('b:')) && h('span', { class: 'bd-new' }, '새 뱃지')),
          h('span', { class: 'aiep-main' }, `🏅 내 뱃지 ${badges.got}` + (badges.total ? ` / ${badges.total}` : ''))),
        worksUrl && h('a', { class: 'aiep works', href: worksUrl, target: '_blank', rel: 'noopener' },
          h('span', { class: 'aiep-sub' }, '네이버 웍스 드라이브'),
          h('span', { class: 'aiep-main' }, '학교 공용 바로가기 ↗')),
        h('a', { class: 'aiep', href: AIEP_URL, target: '_blank', rel: 'noopener' },
          h('span', { class: 'aiep-sub' }, '클래스룸 · 수업 도구'),
          h('span', { class: 'aiep-main' }, 'AIEP 바로가기 ↗')))),
    news.length > 0 && h('section', { class: 'news', 'aria-label': '새 소식' },
      h('div', { class: 'news-head' }, h('b', {}, `🔔 새 소식 ${news.length}건`),
        h('button', { class: 'link', onclick: () => { markSeen(me, news.map((x) => x.id)); document.querySelector('.news')?.remove(); } }, '모두 확인')),
      news.slice(0, 8).map((x, i) => h('a', { class: 'news-item' + (i >= 3 ? ' more' : ''), href: '#/room/' + x.room, onclick: () => seeNews(x) },
        h('span', { class: 'news-ico' }, x.icon), h('small', {}, x.label), h('b', {}, x.title), h('span', { class: 'news-sub' }, x.sub), h('span', { class: 'news-new' }, 'NEW'))),
      news.length > 3 && h('button', { class: 'link news-more', onclick: (e) => { document.querySelector('.news')?.classList.add('open'); e.currentTarget.remove(); } }, `${Math.min(news.length, 8) - 3}건 더 보기`),
      news.length > 8 && h('p', { class: 'muted news-item more' }, `외 ${news.length - 8}건은 학생 알림판에서 볼 수 있습니다.`)),
    journals,
    // 관리 칸은 관리 화면(#/admin)으로 옮겼다. 첫 화면에는 들어가는 카드와 알릴 것만 남긴다
    ops && h('a', { class: 'adm-card', href: '#/admin', onclick: () => { adminTab = 'ops'; sessionStorage.setItem('sr_admin_tab', 'ops'); } },
      h('div', {}, h('b', {}, admin ? '관리 화면' : '관리 화면 (부관리자)'),
        h('span', {}, admin ? '선생님 승인 · 명단 · 백업 · 네이버 웍스 · 학년도 정리 · 개인정보 보호' : '선생님 승인 · 방 순서 · 알림판 · 열람 기록')),
      waiting.length > 0 ? h('span', { class: 'tag hot' }, `승인 대기 ${waiting.length}명`) : h('span', { class: 'adm-go' }, '열기 →')),
    h('div', { class: 'section roomsbar' }, h('span', {}, ordering ? '방 순서 · 중요 표시 바꾸기 — 바꾼 뒤 저장해 주세요' : '방'),
      ops && (ordering
        ? h('span', { class: 'acts' },
            h('button', { class: 'btn small', onclick: (e) => run(e.target, async () => { await api.roomOrderSet(ordering); ordering = null; }) }, '저장'),
            h('button', { class: 'btn small ghost', onclick: () => { ordering = null; draw(); } }, '취소'))
        : h('button', { class: 'link', onclick: () => { ordering = { order: sorted(saved).map((r) => r.id), hot: [...hot] }; draw(); } }, '방 순서 · 중요 표시 바꾸기'))),
    ordering
      ? h('section', { class: 'rooms' }, sorted(ordering.order).map((r, i) => h('div', { class: 'room moving' + (ordering.hot.includes(r.id) ? ' hot' : '') },
          h('h3', {}, `${i + 1}. ${r.name}`, r.sub && h('small', {}, r.sub)),
          h('p', {}, r.who === 'all' ? '선생님 · 학생' : '선생님만'),
          h('div', { class: 'foot' },
            h('button', { class: 'btn small ghost', disabled: i === 0, 'aria-label': `${r.name} 앞으로`, onclick: () => move(r.id, -1) }, '← 앞'),
            h('button', { class: 'btn small ghost', disabled: i === ROOMS.length - 1, 'aria-label': `${r.name} 뒤로`, onclick: () => move(r.id, 1) }, '뒤 →'),
            h('button', { class: 'btn small ' + (ordering.hot.includes(r.id) ? '' : 'ghost'), onclick: () => mark(r.id) }, ordering.hot.includes(r.id) ? '⭐ 중요' : '☆ 중요 표시')))))
      : h('section', { class: 'rooms' }, sorted(saved).filter((r) => canEnter(r, me)).map((r) => h('a', { class: 'room' + (hot.includes(r.id) ? ' hot' : ''), href: '#/room/' + r.id },
          h('h3', {}, r.name, r.sub && h('small', {}, r.sub)),
          h('p', {}, r.desc),
          h('div', { class: 'foot' },
            hot.includes(r.id) && h('span', { class: 'tag hot' }, '⭐ 중요'),
            h('span', { class: 'tag gray' }, r.tag ?? { link: '기존 사이트로 연결', soon: '준비 중', app: '사용 가능' }[r.state]),
            me.kind === 'teacher' && r.who === 'all' && h('span', { class: 'tag gray' }, '학생도 사용'))))),
    installBox());
}

// ── 방 안 (지금은 자리만)
function roomView(me, room) {
  if (room.state === 'app') return frame(me,
    h('a', { class: 'back', href: '#/' }, '← 첫 화면'),
    h('div', { class: 'roomhead' },
      h('h1', {}, room.name),
      room.url && h('a', { class: 'link', href: room.url, target: '_blank', rel: 'noopener' }, '올해 자료가 있는 기존 사이트 열기')),
    h('div', { class: 'dy', id: 'room' }));
  return frame(me,
    h('a', { class: 'back', href: '#/' }, '← 첫 화면'),
    h('section', { class: 'hero', style: 'padding-top:24px' }, h('h1', {}, room.name, room.sub ? ` (${room.sub})` : '')),
    h('div', { class: 'place' },
      h('p', {}, room.state === 'link' ? room.note : '이 방은 자리만 준비해 두었습니다. 자료가 정해지면 여기에 화면을 넣습니다.'),
      room.state === 'link' && h('div', { class: 'row' },
        h('a', { class: 'btn', href: room.url, target: '_blank', rel: 'noopener' }, '지금 쓰는 사이트 열기'),
        room.next && h('a', { class: 'btn ghost', href: room.next.url + (DEMO ? '?demo' : ''), target: '_blank', rel: 'noopener' }, room.next.label)),
      room.state === 'link' && room.next?.note && h('p', { class: 'muted', style: 'margin-top:12px' }, room.next.note)));
}

async function draw() {
  // 방과후 출석 링크(#/att/토큰): 강사가 로그인 없이 여는 화면
  //   강사용 페이지(#/att): 링크 하나로 들어와 프로그램을 고르고 확인 번호를 넣는다
  const att = /^#\/att(?:\/([A-Za-z0-9]{32,}))?\/?$/.exec(location.hash);
  if (att) {
    app.replaceChildren(...frame({ kind: 'none' }, h('div', { class: 'dy', id: 'room' })).filter(Boolean));
    const room = document.getElementById('room');
    return att[1] ? mountAttend(room, att[1]) : mountAttendEntry(room);
  }
  // 로그인 없이 성적확인서에 서명하는 화면(#/sign/성적확인서 id): 학번 + 개인 확인번호로 연다
  const guest = /^#\/sign\/([\w-]{6,40})\/?$/.exec(location.hash);
  if (guest && !sessionStorage.getItem('gr_kiosk')) {
    app.replaceChildren(...frame({ kind: 'none' }, h('div', { class: 'dy', id: 'room' })).filter(Boolean));
    return mountGuest(document.getElementById('room'), guest[1]);
  }
  // 교실 서명받기 중에는 다른 화면으로 가지 못하게 한다 (선생님이 정한 숫자를 넣어 끝내야 풀린다)
  if (sessionStorage.getItem('gr_kiosk') && location.hash !== '#/room/grades') { location.hash = '#/room/grades'; return; }
  // 보호자가 로그인 없이 가정통신문 · 동의서에 서명하는 화면(#/form/열쇠)
  const form = /^#\/form\/(\w{32,80})\/?$/.exec(location.hash);
  if (form && !sessionStorage.getItem('gr_kiosk')) {
    app.replaceChildren(...frame({ kind: 'none' }, h('div', { class: 'dy', id: 'room' })).filter(Boolean));
    return mountLetters(document.getElementById('room'), { kind: 'none' }, form[1]);
  }
  // 가정통신문 · 동의서 하나로 바로 가는 주소(#/letter/문서 id): 단톡방에 올린 링크. 로그인한 뒤 그 문서가 바로 열린다
  const letter = /^#\/letter\/([\w-]{6,40})\/?$/.exec(location.hash);
  if (letter) { sessionStorage.setItem('sg_tab', 'letters'); sessionStorage.setItem('lt_jump', letter[1]); location.hash = '#/room/grades'; return; }
  // 개인정보 처리방침(#/privacy): 누구나 로그인 없이 읽는다
  if (location.hash === '#/privacy' && !sessionStorage.getItem('gr_kiosk')) {
    app.replaceChildren(...frame({ kind: 'none' }, h('div', { class: 'dy', id: 'room' })).filter(Boolean));
    return mountPrivacy(document.getElementById('room'));
  }
  let me;
  try { me = await api.whoami(); } catch (e) { me = { kind: 'none' }; console.warn(e); }
  worksNow = me.kind === 'teacher' || me.kind === 'student' ? await worksState().catch(() => 'off') : 'off';
  // 방 주소(예: 성적 확인 QR)로 들어왔는데 아직 로그인 전이면, 로그인을 마친 뒤 그 방으로 바로 데려간다
  const ready = me.kind === 'teacher' || me.kind === 'student', next = sessionStorage.getItem('sr_next');
  if (me.kind === 'none' && /^#\/room\/\w+$/.test(location.hash)) sessionStorage.setItem('sr_next', location.hash);
  else if (ready && next) { sessionStorage.removeItem('sr_next'); if (location.hash !== next) { location.hash = next; return; } }
  let view, room;
  if (me.kind === 'none') view = loginView(me);
  else if (me.kind === 'new') view = joinView(me);
  else if (me.kind === 'pending' || me.kind === 'rejected') view = waitView(me);
  else {
    room = ROOMS.find((r) => location.hash === '#/room/' + r.id && canEnter(r, me));
    view = room ? roomView(me, room) : location.hash === '#/admin' ? await adminView(me) : await homeView(me);
  }
  app.replaceChildren(...view.filter(Boolean));
  const mount = { dynamis: mountDynamis, club: mountClub, files: mountFiles, afterschool: mountAfter, grades: mountSign, notice: mountNotice, journal: mountJournal, badge: mountBadge }[room?.id];
  if (mount) mount(document.getElementById('room'), me);
}
addEventListener('hashchange', () => { draw(); scrollTo(0, 0); });
draw();
