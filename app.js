// 화면을 그리는 곳. 자료는 store.js, 설정은 config.js.
import { SITE_NAME, SUBJECTS, PROGRAMMES, CATEGORIES, PROFILE, TOOLS, SERVER } from './config.js';
import { db, commit, reset, newId, art, MYP_CRITERIA, use } from './store.js';
import { sure } from './ask.js';

const app = document.getElementById('app');
// 인터넷에 올린 주소에서는 실제 서버(구글 로그인 + 데이터베이스)에 연결한다.
// 내 컴퓨터 미리보기(localhost)에서는 '연습 모드'로, 가상 예시를 가지고 모든 화면을 둘러본다.
// 확인용: 주소 끝에 ?live 를 붙이면 내 컴퓨터에서도 실제 서버로, ?demo 를 붙이면 올린 주소에서도 연습 모드로 본다.
const REAL = !!SERVER?.url && (location.search.includes('live') || (!['localhost', '127.0.0.1', ''].includes(location.hostname) && !location.search.includes('demo')));
// 서버에 연결되기 전(또는 연결에 실패했을 때)에는 홈·수업 도구·소개만 보여 준다
let LIVE = REAL;
let api = null;   // server.js (실제 서버를 쓸 때만 불러온다)
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const now = () => new Date().toISOString();
const day = (iso) => { const d = new Date(iso); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };
const me = () => db.users.find((u) => u.id === db.me) || null;
const user = (id) => db.users.find((u) => u.id === id);
const schoolName = (id) => db.schools.find((s) => s.id === id)?.name ?? '';
const who = (id) => { const u = user(id); return u ? `${u.name} · ${schoolName(u.schoolId)}` : '탈퇴한 회원'; };
const members = () => db.users.filter((u) => u.status === 'approved');
const waiting = () => db.users.filter((u) => u.status === 'pending');
const go = (path) => { location.hash = '#/' + path; };
const link = (v) => (/^https?:\/\//i.test(String(v || '').trim()) ? String(v).trim() : '');
// 수업자료 표지: 자료마다 늘 같은 그림이 나오게 id로 고른다 (나중에 실제 작품 사진으로 바꿀 자리)
const cover = (m) => m.img || art([...m.id].reduce((n, ch) => n + ch.charCodeAt(0), 0) % 12);
const F = { cat: '', subject: '', programme: '', by: '' };   // 목록 거르기 상태

// 누가 무엇을 볼 수 있는지
const seeMaterial = (m, u) => m.scope === 'public' || (!!u && (m.scope === 'all' || m.by === u.id || (m.scope === 'school' && user(m.by)?.schoolId === u.schoolId)));
const seeRoom = (r, u) => r.schools.includes(u.schoolId);
const seeNote = (n, u) => n.by === u.id || n.sharedWith.includes(u.id);
const SCOPE = { public: '누구나 (로그인 없이)', all: '회원만', school: '우리 학교만', me: '나만' };
const todo = (u) => db.rooms.filter((r) => seeRoom(r, u)).flatMap((r) => r.works.filter((w) => !w.scores[u.id] && !w.agreed).map((w) => ({ r, w })));

// 작은 조각들
const opts = (list, sel, blank) => (blank != null ? `<option value="">${esc(blank)}</option>` : '')
  + list.map((v) => `<option${v === sel ? ' selected' : ''}>${esc(v)}</option>`).join('');
const checks = (name, pairs, sel = []) => `<div class="checks">${pairs.map(([v, label]) =>
  `<label><input type="checkbox" name="${name}" value="${esc(v)}"${sel.includes(v) ? ' checked' : ''}>${esc(label)}</label>`).join('')}</div>`;
const same = (list) => list.map((v) => [v, v]);
const empty = (text) => `<p class="empty">${esc(text)}</p>`;

function toast(text) {
  document.querySelector('.toast')?.remove();
  const t = Object.assign(document.createElement('div'), { className: 'toast', textContent: text });
  t.setAttribute('role', 'status');
  document.body.append(t);
  setTimeout(() => t.remove(), 2800);
}

// ───────── 로그인 전 · 승인 전 ─────────
const viewLanding = () => {
  const pub = db.materials.filter((m) => m.scope === 'public').sort((a, b) => b.at.localeCompare(a.at));
  return `
<section class="wall" aria-label="공개 수업자료">${pub.slice(0, 3).map((m) => `<a class="hung" href="#/materials/${m.id}">
  <img src="${esc(cover(m))}" alt=""><span class="tag"><b>${esc(m.title)}</b>${esc(who(m.by))}</span></a>`).join('')}</section>
<div class="wrap">
  <section class="welcome">
    <h1 class="h1">수업과 평가를<br>함께 나누는 곳</h1>
    <div><p>IB 예술교사의 수업자료를 로그인 없이 보고 받아갈 수 있어요.</p><a class="btn" href="#/materials">공개 수업자료 보기</a></div>
  </section>
  <section class="section split">
    <div><h2 class="h2">누구나 보는 수업자료</h2><p class="sub">과목과 학년에 맞는 수업을 골라 자료를 받아가세요.</p><a class="more" href="#/materials">모두 보기 →</a></div>
    <div class="grid">${pub.slice(0, 4).map(materialCard).join('')}</div>
  </section>
  <section class="section split">
    <div><h2 class="h2">직접 만든 수업 도구</h2><p class="sub">수업에서 바로 쓸 수 있는 게임과 사이트입니다.</p><a class="more" href="#/tools">모두 보기 →</a></div>
    <div class="grid">${TOOLS.slice(0, 3).map(toolCard).join('')}</div>
  </section>
  <section class="band">
    <h2 class="h2">예술교사라면<br>함께해요</h2>
    <div><p>구글 계정으로 로그인하고 정보를 적으면, 관리자가 확인한 뒤 교류·표준화·내 공간이 열립니다.</p><button class="btn" data-act="login">로그인하고 가입 신청</button></div>
  </section>
  <section class="section features">
    <div><b>교류</b><span class="sub">질문과 경험, 연수 소식을 나눕니다.</span></div>
    <div><b>수업자료</b><span class="sub">내 수업을 올리고 다른 선생님의 수업을 가져갑니다.</span></div>
    <div><b>표준화</b><span class="sub">다른 사람 점수를 보지 않고 채점한 뒤, 차이를 보고 합의합니다.</span></div>
    <div><b>내 공간</b><span class="sub">나만 보는 기록을 남기고, 원하는 사람에게만 보여 줍니다.</span></div>
  </section>
</div>`;
};

const viewProfileForm = (u) => `
<div class="wrap page narrow">
  <h1 class="h1">가입 정보를 적어 주세요</h1>
  <p class="sub" style="margin:12px 0 32px">관리자가 이 내용을 보고 승인합니다. 승인 전에는 다른 화면이 보이지 않아요.</p>
  <form class="form" data-form="profile">
    <label class="field"><span>이름</span><input type="text" name="name" value="${esc(u.name)}" required maxlength="20" autocomplete="name"></label>
    <label class="field"><span>소속 학교</span><input type="text" name="schoolText" value="${esc(u.schoolText)}" required maxlength="40" placeholder="예: 가람중학교"></label>
    <div class="field"><span class="legend">담당 과목</span>${checks('subjects', same(SUBJECTS), u.subjects)}</div>
    <div class="field"><span class="legend">담당 프로그램</span>${checks('programmes', same(PROGRAMMES), u.programmes)}</div>
    <label class="field"><span>소개 또는 가입 경로 <span class="hint">누구 소개로 오셨는지 적어 주시면 승인이 빨라요</span></span>
      <textarea name="intro" required maxlength="300">${esc(u.intro)}</textarea></label>
    <div class="row"><button class="btn">승인 요청 보내기</button><button type="button" class="link" data-act="logout">로그아웃</button></div>
  </form>
</div>`;

const profileInfo = (u) => `
<dl class="info">
  <dt>이름</dt><dd>${esc(u.name)}</dd>
  <dt>소속 학교</dt><dd>${esc(u.schoolId ? schoolName(u.schoolId) : u.schoolText)}</dd>
  <dt>담당 과목</dt><dd>${esc(u.subjects.join(', '))}</dd>
  <dt>프로그램</dt><dd>${esc(u.programmes.join(', '))}</dd>
  <dt>구글 계정</dt><dd>${esc(u.email)}</dd>
  ${u.intro ? `<dt>소개</dt><dd class="pre">${esc(u.intro)}</dd>` : ''}
</dl>`;

const viewWaiting = (u) => `
<div class="wrap page narrow">
  <h1 class="h1">${u.status === 'rejected' ? '승인되지 않았어요' : '승인을 기다리고 있어요'}</h1>
  <p class="sub" style="margin:12px 0 32px">${u.status === 'rejected'
    ? `관리자가 남긴 말: ${esc(u.rejectNote || '따로 남긴 말이 없어요')}. 정보를 고쳐 다시 요청할 수 있어요.`
    : '관리자가 아래 정보를 확인하면 모든 공간이 열립니다.'}</p>
  <div class="card">${profileInfo(u)}</div>
  <div class="row" style="margin-top:24px"><a class="btn ghost" href="#/edit">정보 고치기</a><button class="link" data-act="logout">로그아웃</button></div>
</div>`;

// ───────── 공개 모드 첫 화면 (서버 연결 전, 인터넷에 올렸을 때) ─────────
const viewLandingLive = (open) => `
<section class="wall" aria-label="직접 만든 수업 도구">${TOOLS.filter((t) => link(t.link)).slice(0, 3).map((t) => `<a class="hung" href="${esc(link(t.link))}" target="_blank" rel="noopener">
  <img src="${esc(t.img || art(TOOLS.indexOf(t) + 7))}" alt=""><span class="tag"><b>${esc(t.title)}</b>${esc(t.kind)}</span></a>`).join('')}</section>
<div class="wrap">
  <section class="welcome">
    <h1 class="h1">수업과 평가를<br>함께 나누는 곳</h1>
    <div><p>IB 예술교사를 위한 수업 도구와 자료를 나눕니다.</p><a class="btn" href="#/tools">수업 도구 보기</a></div>
  </section>
  <section class="section split">
    <div><h2 class="h2">직접 만든 수업 도구</h2><p class="sub">수업에서 바로 쓸 수 있는 게임과 사이트입니다.</p><a class="more" href="#/tools">모두 보기 →</a></div>
    <div class="grid">${TOOLS.slice(0, 3).map(toolCard).join('')}</div>
  </section>
  ${open ? `<section class="band">
    <h2 class="h2">예술교사라면<br>함께해요</h2>
    <div><p>구글 계정으로 로그인하고 정보를 적으면, 관리자가 확인한 뒤 교류·수업자료·표준화·내 공간이 열립니다.</p><button class="btn" data-act="login">로그인하고 가입 신청</button></div>
  </section>` : `<section class="band">
    <h2 class="h2">교사 공간을<br>준비하고 있어요</h2>
    <div><p>수업자료 나눔, 교류 게시판, 여러 학교가 함께하는 표준화 공간이 곧 열립니다.</p><a class="btn" href="#/about">문의하기</a></div>
  </section>`}
  <section class="section features">
    <div><b>교류</b><span class="sub">질문과 경험, 연수 소식을 나눕니다.</span></div>
    <div><b>수업자료</b><span class="sub">내 수업을 올리고 다른 선생님의 수업을 가져갑니다.</span></div>
    <div><b>표준화</b><span class="sub">다른 사람 점수를 보지 않고 채점한 뒤, 차이를 보고 합의합니다.</span></div>
    <div><b>내 공간</b><span class="sub">나만 보는 기록을 남기고, 원하는 사람에게만 보여 줍니다.</span></div>
  </section>
</div>`;

// ───────── 수업 도구 · 소개 (로그인 없이 누구나) ─────────
const toolCard = (t, i) => {
  const inner = `<img class="thumb" src="${esc(t.img || art(i + 7))}" alt="" loading="lazy">
  <div class="meta" style="margin:0 0 6px"><span class="chip">${esc(t.kind)}</span>${t.link ? '' : '<span class="chip plain">준비 중</span>'}</div>
  <div class="h3">${esc(t.title)}</div><p class="sub small">${esc(t.desc)}</p>`;
  return link(t.link) ? `<a class="card" href="${esc(link(t.link))}" target="_blank" rel="noopener">${inner}</a>` : `<div class="card flat">${inner}</div>`;
};

const viewTools = () => `
<div class="head"><div><h1 class="h1">수업 도구</h1><p class="sub" style="margin-top:8px">직접 만든 게임과 사이트입니다. 누르면 새 창에서 열려요.</p></div></div>
<div class="grid">${TOOLS.map(toolCard).join('')}</div>`;

const viewAbout = () => `
<div class="narrow">
  <h1 class="h1">${esc(PROFILE.name)}</h1>
  <p style="margin-top:12px;font-weight:700">${esc([PROFILE.role, PROFILE.school].filter(Boolean).join(' · '))}</p>
  ${PROFILE.statement ? `<section class="section"><h2 class="h2">수업에서 중요하게 여기는 것</h2><p class="pre">${esc(PROFILE.statement)}</p></section>` : ''}
  ${PROFILE.history.length ? `<section class="section"><h2 class="h2">이력</h2><dl class="info">${PROFILE.history.map(([y, t]) => `<dt>${esc(y)}</dt><dd>${esc(t)}</dd>`).join('')}</dl></section>` : ''}
  ${Array.isArray(PROFILE.contact) ? `<section class="section"><h2 class="h2">연락</h2><p><button class="btn ghost" data-act="mail">이메일 주소 보기</button></p></section>`
    : PROFILE.contact ? `<section class="section"><h2 class="h2">연락</h2><p><a href="${esc(link(PROFILE.contact))}" target="_blank" rel="noopener">문의하기</a></p></section>` : ''}
</div>`;

// ───────── 승인된 회원 화면 틀 ─────────
function shell(u, seg, body) {
  const tabs = u ? [['', '홈'], ['board', '교류'], ['materials', '수업자료'], ['review', '표준화'], ['me', '내 공간'], ['tools', '수업 도구'], ['about', '소개']] : LIVE ? [['', '홈'], ['tools', '수업 도구'], ['about', '소개']] : [['', '홈'], ['materials', '수업자료'], ['tools', '수업 도구'], ['about', '소개']];
  const n = waiting().length;
  if (u?.role === 'admin') tabs.push(['admin', '가입 승인' + (n ? ` <span class="count">${n}</span>` : '')]);
  return `
<header class="top"><div class="wrap">
  <a class="brand" href="#/">${esc(SITE_NAME)}</a>
  <nav class="tabs" aria-label="주요 화면">${tabs.map(([k, label]) => `<a href="#/${k}"${k === seg ? ' class="on" aria-current="page"' : ''}>${label}</a>`).join('')}</nav>
  <div class="who">${u ? `<span>${esc(u.name)}</span><button class="link" data-act="logout">로그아웃</button>` : (LIVE ? '' : '<button class="btn sm go" data-act="login">로그인</button>')}</div>
</div></header>
<main class="${u || seg ? 'wrap page' : ''}">${body}</main>`;
}

// ───────── 홈 ─────────
function viewHome(u) {
  const mine = todo(u);
  const posts = [...db.posts].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 4);
  const mats = db.materials.filter((m) => seeMaterial(m, u) && m.scope !== 'me').sort((a, b) => b.at.localeCompare(a.at)).slice(0, 3);
  return `
<h1 class="h1">${esc(u.name)} 선생님, 안녕하세요</h1>
<p class="sub" style="margin-top:8px">${esc(schoolName(u.schoolId))} · ${esc(u.subjects.join(', '))}</p>
${u.role === 'admin' && waiting().length ? `<p class="notice" style="margin-top:24px">가입 승인을 기다리는 선생님이 ${waiting().length}명 있어요. <a href="#/admin">확인하기</a></p>` : ''}
<section class="section"><h2 class="h2">내 채점을 기다리는 작품</h2>
  ${mine.length ? `<div class="list">${mine.map(({ r, w }) => `<a href="#/review/${r.id}/${w.id}"><div class="h3">${esc(w.code)}</div><div class="meta">${esc(r.title)}</div></a>`).join('')}</div>` : empty('지금 채점할 작품이 없어요')}
</section>
<section class="section"><h2 class="h2">최근 글</h2><div class="list">${posts.map(postRow).join('')}</div></section>
<section class="section"><h2 class="h2">새 수업자료</h2><div class="grid">${mats.map(materialCard).join('')}</div></section>`;
}

// ───────── 교류 게시판 ─────────
const postRow = (p) => `<a href="#/board/${p.id}"><div class="h3">${esc(p.title)}</div>
  <div class="meta"><span class="chip">${esc(p.cat)}</span><span>${esc(who(p.by))}</span><span>${day(p.at)}</span><span>댓글 ${p.comments.length}</span></div></a>`;

function viewBoard() {
  const list = db.posts.filter((p) => !F.cat || p.cat === F.cat).sort((a, b) => b.at.localeCompare(a.at));
  return `
<div class="head"><h1 class="h1">교류</h1><a class="btn" href="#/board/new">글쓰기</a></div>
<div class="filters"><select data-filter="cat" aria-label="말머리">${opts(CATEGORIES, F.cat, '모든 말머리')}</select></div>
${list.length ? `<div class="list">${list.map(postRow).join('')}</div>` : empty('아직 글이 없어요')}`;
}

const viewPostNew = () => `
<a class="back" href="#/board">← 교류</a>
<div class="narrow"><h1 class="h2" style="margin-bottom:24px">글쓰기</h1>
<form class="form" data-form="post">
  <label class="field"><span>말머리</span><select name="cat">${opts(CATEGORIES, CATEGORIES[0])}</select></label>
  <label class="field"><span>제목</span><input type="text" name="title" required maxlength="80"></label>
  <label class="field"><span>내용</span><textarea name="body" required style="min-height:200px"></textarea></label>
  <div><button class="btn">올리기</button></div>
</form></div>`;

function commentsBlock(kind, item, canWrite = true) {
  return `
<section class="section"><h2 class="h3" style="margin-bottom:8px">댓글 ${item.comments.length}</h2>
  <div class="list">${item.comments.map((c) => `<div><div class="pre">${esc(c.body)}</div><div class="meta"><span>${esc(who(c.by))}</span><span>${day(c.at)}</span></div></div>`).join('')}</div>
  ${canWrite ? `<form class="form" data-form="comment" data-kind="${kind}" data-id="${item.id}" style="margin-top:16px">
    <label class="field"><span>댓글 쓰기</span><textarea name="body" required style="min-height:80px"></textarea></label>
    <div><button class="btn sm">댓글 남기기</button></div>
  </form>` : '<p class="sub small" style="margin-top:16px">댓글은 로그인한 선생님만 쓸 수 있어요.</p>'}
</section>`;
}

function viewPost(u, id) {
  const p = db.posts.find((x) => x.id === id);
  if (!p) return empty('글을 찾을 수 없어요');
  return `
<a class="back" href="#/board">← 교류</a>
<article class="narrow">
  <span class="chip">${esc(p.cat)}</span>
  <h1 class="h2" style="margin-top:8px">${esc(p.title)}</h1>
  <div class="meta"><span>${esc(who(p.by))}</span><span>${day(p.at)}</span>${p.by === u.id || u.role === 'admin' ? `<button class="link" data-act="del" data-kind="posts" data-id="${p.id}" data-back="board">지우기</button>` : ''}</div>
  <p class="pre" style="margin-top:24px">${esc(p.body)}</p>
  ${commentsBlock('posts', p)}
</article>`;
}

// ───────── 수업자료실 ─────────
const materialInner = (m) => `
  <img class="thumb" src="${esc(cover(m))}" alt="" loading="lazy">
  <div class="meta" style="margin:0 0 8px"><span class="chip">${esc(m.subject)}</span><span>${esc(m.programme)} ${esc(m.grade)}</span>${m.scope !== 'all' ? `<span class="chip plain">${SCOPE[m.scope]}</span>` : ''}</div>
  <div class="h3">${esc(m.title)}</div>
  <div class="sub small">${esc(m.unit)}</div>
  <div class="meta"><span>${esc(who(m.by))}</span>${m.taken.length ? `<span>가져감 ${m.taken.length}</span>` : ''}</div>`;
const materialCard = (m) => `<a class="card" href="#/materials/${m.id}">${materialInner(m)}</a>`;

function viewMaterials(u) {
  const all = db.materials.filter((m) => seeMaterial(m, u));
  const authors = [...new Set(all.map((m) => m.by))];
  const list = all.filter((m) => (!F.subject || m.subject === F.subject) && (!F.programme || m.programme === F.programme) && (!F.by || m.by === F.by))
    .sort((a, b) => b.at.localeCompare(a.at));
  return `
<div class="head"><div><h1 class="h1">수업자료</h1>${u ? '' : '<p class="sub" style="margin-top:8px">로그인 없이 볼 수 있는 공개 자료예요. 로그인하면 회원끼리 나누는 자료도 보여요.</p>'}</div>${u ? '<a class="btn" href="#/materials/new">자료 올리기</a>' : ''}</div>
<div class="filters">
  <select data-filter="subject" aria-label="과목">${opts(SUBJECTS, F.subject, '모든 과목')}</select>
  <select data-filter="programme" aria-label="프로그램">${opts(PROGRAMMES, F.programme, '모든 프로그램')}</select>
  <select data-filter="by" aria-label="올린 선생님"><option value="">모든 선생님</option>${authors.map((id) => `<option value="${id}"${F.by === id ? ' selected' : ''}>${esc(user(id)?.name)}</option>`).join('')}</select>
</div>
${list.length ? `<div class="grid">${list.map(materialCard).join('')}</div>` : empty('조건에 맞는 자료가 없어요')}`;
}

// 자료 올리기 · 고치기. 오른쪽(휴대폰에서는 아래)에 미리보기가 따라온다
function viewMaterialForm(u, id) {
  const m = id ? db.materials.find((x) => x.id === id) : null;
  if (id && (!m || m.by !== u.id)) return empty('고칠 수 없는 자료예요');
  const v = m || { title: '', subject: u.subjects[0], programme: u.programmes[0], grade: '', unit: '', desc: '', link: '', scope: 'all' };
  return `
<a class="back" href="#/materials${m ? '/' + m.id : ''}">← ${m ? '자료로 돌아가기' : '수업자료'}</a>
<h1 class="h2" style="margin-bottom:24px">${m ? '자료 고치기' : '자료 올리기'}</h1>
<div class="edit-two">
<form class="form" data-form="material"${m ? ` data-id="${m.id}"` : ''}>
  <label class="field"><span>수업 제목</span><input type="text" name="title" required maxlength="80" value="${esc(v.title)}"></label>
  <div class="cols">
    <label class="field"><span>과목</span><select name="subject">${opts(SUBJECTS, v.subject)}</select></label>
    <label class="field"><span>프로그램</span><select name="programme">${opts(PROGRAMMES, v.programme)}</select></label>
    <label class="field"><span>학년</span><input type="text" name="grade" maxlength="20" placeholder="예: 2학년" value="${esc(v.grade)}"></label>
  </div>
  <label class="field"><span>단원 주제</span><input type="text" name="unit" maxlength="60" placeholder="예: 정체성" value="${esc(v.unit)}"></label>
  <label class="field"><span>설명</span><textarea name="desc" required>${esc(v.desc)}</textarea></label>
  <label class="field"><span>표지 사진 <span class="hint">${m ? '새 사진을 고르면 바뀌고, 비워 두면 지금 사진 그대로예요' : '목록에 보이는 사진 한 장. 학생 이름과 얼굴이 보이지 않는 사진으로 골라 주세요. 비워 두면 도형 그림이 들어가요'}</span></span><input type="file" name="img" accept="image/*"></label>
  <label class="field"><span>자료 링크 <span class="hint">활동지·발표 자료는 구글 드라이브에 올린 뒤 공유 링크를 붙여 주세요</span></span><input type="url" name="link" placeholder="https://" value="${esc(v.link)}"></label>
  <label class="field"><span>누가 볼 수 있나요</span><select name="scope">${Object.entries(SCOPE).map(([k, s]) => `<option value="${k}"${k === v.scope ? ' selected' : ''}>${s}</option>`).join('')}</select></label>
  <div><button class="btn">${m ? '고친 내용 저장' : '올리기'}</button></div>
</form>
<aside class="preview" aria-label="미리보기"><div class="preview-label">미리보기 · 적는 대로 바뀌어요</div><div id="preview" aria-live="off"></div></aside>
</div>`;
}

// 미리보기: 지금 적고 있는 내용을 목록 카드와 본문 모양으로 보여 준다
let pv = { key: '', url: '' };
function drawPreview(f) {
  const box = document.getElementById('preview');
  if (!box) return;
  const d = new FormData(f), old = db.materials.find((x) => x.id === f.dataset.id);
  const file = d.get('img'), key = file && file.size ? `${file.name}/${file.size}/${file.lastModified}` : '';
  if (key !== pv.key) { if (pv.url) URL.revokeObjectURL(pv.url); pv = { key, url: key ? URL.createObjectURL(file) : '' }; }
  const m = { id: old?.id || 'preview', title: d.get('title').trim() || '수업 제목', subject: d.get('subject'), programme: d.get('programme'), grade: d.get('grade').trim(),
    unit: d.get('unit').trim(), scope: d.get('scope'), img: pv.url || old?.img || '', by: db.me, taken: old?.taken || [] };
  const desc = d.get('desc').trim(), url = d.get('link').trim();
  box.innerHTML = `<div class="card flat">${materialInner(m)}</div>
  <p class="pre" style="margin-top:20px">${desc ? esc(desc) : '<span class="sub">설명이 여기에 보여요</span>'}</p>
  <p class="sub small" style="margin-top:12px">${!url ? '링크 없음: "자료 열기" 단추가 보이지 않아요' : link(url) ? '"자료 열기" 단추가 이 링크로 연결돼요' : '링크는 https:// 로 시작해야 해요'}</p>`;
}
function viewMaterial(u, id) {
  const m = db.materials.find((x) => x.id === id);
  if (!m || !seeMaterial(m, u)) return empty('볼 수 없는 자료예요');
  const took = !!u && m.taken.includes(u.id);
  return `
<a class="back" href="#/materials">← 수업자료</a>
<article class="narrow">
  <img class="thumb" src="${esc(cover(m))}" alt="" style="margin-bottom:24px">
  <div class="meta"><span class="chip">${esc(m.subject)}</span><span class="chip plain">${SCOPE[m.scope]}</span></div>
  <h1 class="h2" style="margin-top:8px">${esc(m.title)}</h1>
  <div class="meta"><span>${esc(who(m.by))}</span><span>${day(m.at)}</span>${m.by === u?.id ? `<a href="#/materials/${m.id}/edit">고치기</a>` : ''}${u && (m.by === u.id || u.role === 'admin') ? `<button class="link" data-act="del" data-kind="materials" data-id="${m.id}" data-back="materials">지우기</button>` : ''}</div>
  <div class="card" style="margin:24px 0"><dl class="info">
    <dt>프로그램</dt><dd>${esc(m.programme)} ${esc(m.grade)}</dd>
    <dt>단원 주제</dt><dd>${esc(m.unit || '없음')}</dd>
    <dt>가져간 사람</dt><dd>${m.taken.length ? esc(m.taken.map((t) => user(t)?.name).join(', ')) : '아직 없어요'}</dd>
  </dl></div>
  <p class="pre">${esc(m.desc)}</p>
  <div class="row" style="margin-top:24px">
    ${m.link ? `<a class="btn" href="${esc(m.link)}" target="_blank" rel="noopener">자료 열기</a>` : '<span class="sub small">연결된 링크가 없어요</span>'}
    ${u && m.by !== u.id ? `<button class="btn ghost" data-act="take" data-id="${m.id}">${took ? '가져갔어요 표시 지우기' : '가져갔어요'}</button>` : ''}
  </div>
  ${commentsBlock('materials', m, !!u)}
</article>`;
}

// ───────── 표준화 ─────────
const roomSchools = (r) => r.schools.map(schoolName).join(', ');

function viewRooms(u) {
  const list = db.rooms.filter((r) => seeRoom(r, u)).sort((a, b) => b.at.localeCompare(a.at));
  return `
<div class="head"><div><h1 class="h1">표준화</h1><p class="sub" style="margin-top:8px">참여하는 학교의 선생님에게만 보여요.</p></div><a class="btn" href="#/review/new">검토 방 만들기</a></div>
${list.length ? `<div class="grid">${list.map((r) => {
    const left = r.works.filter((w) => !w.scores[u.id] && !w.agreed).length;
    return `<a class="card box" href="#/review/${r.id}">
  <div class="meta" style="margin:0 0 8px"><span class="chip">${r.kind === 'cross' ? '교차 검토' : '학교 내부'}</span><span>${esc(r.subject)} · ${esc(r.programme)}</span></div>
  <div class="h3">${esc(r.title)}</div>
  <div class="sub small">${esc(roomSchools(r))}</div>
  <div class="meta"><span>작품 ${r.works.length}</span>${left ? `<span class="chip warn">내 채점 ${left}개 남음</span>` : ''}</div></a>`;
  }).join('')}</div>` : empty('참여 중인 검토 방이 없어요')}`;
}

const viewRoomNew = (u) => `
<a class="back" href="#/review">← 표준화</a>
<div class="narrow"><h1 class="h2" style="margin-bottom:24px">검토 방 만들기</h1>
<form class="form" data-form="room">
  <label class="field"><span>방 이름</span><input type="text" name="title" required maxlength="60" placeholder="예: MYP 2학년 판화 단원 교차 검토"></label>
  <div class="cols">
    <label class="field"><span>과목</span><select name="subject">${opts(SUBJECTS, u.subjects[0])}</select></label>
    <label class="field"><span>프로그램</span><select name="programme">${opts(PROGRAMMES, u.programmes[0])}</select></label>
  </div>
  <div class="field"><span class="legend">함께할 학교 <span class="hint">고르지 않으면 우리 학교(${esc(schoolName(u.schoolId))}) 안에서만 진행해요</span></span>
    ${checks('schools', db.schools.filter((s) => s.id !== u.schoolId).map((s) => [s.id, s.name]))}</div>
  <label class="field"><span>평가기준</span><select name="preset"><option value="myp">MYP 예술 기준 A~D (각 0~8점)</option><option value="custom">직접 적기</option></select></label>
  <label class="field"><span>직접 적는 기준 <span class="hint">"직접 적기"를 골랐을 때만 씁니다. 한 줄에 하나씩 "이름, 최고점"</span></span>
    <textarea name="custom" style="min-height:96px" placeholder="탐구, 12&#10;과정, 9"></textarea></label>
  <div><button class="btn">방 만들기</button></div>
</form></div>`;

function viewRoom(u, id) {
  const r = db.rooms.find((x) => x.id === id);
  if (!r || !seeRoom(r, u)) return empty('참여하지 않는 검토 방이에요');
  return `
<a class="back" href="#/review">← 표준화</a>
<div class="meta"><span class="chip">${r.kind === 'cross' ? '교차 검토' : '학교 내부'}</span><span>${esc(r.subject)} · ${esc(r.programme)}</span></div>
<h1 class="h2" style="margin-top:8px">${esc(r.title)}</h1>
<p class="sub small" style="margin-top:8px">참여 학교: ${esc(roomSchools(r))} · 평가기준: ${esc(r.criteria.map((c) => `${c.key} ${c.name}(${c.max})`).join(', '))}</p>
<section class="section"><h2 class="h2">작품</h2>
${r.works.length ? `<div class="grid">${r.works.map((w) => `<a class="card" href="#/review/${r.id}/${w.id}">
  ${w.img ? `<img class="thumb" src="${esc(w.img)}" alt="${esc(w.code)}">` : ''}
  <div class="h3">${esc(w.code)}</div>
  <div class="meta"><span>채점 ${w.n ?? Object.keys(w.scores).length}명</span>
    ${w.agreed ? '<span class="chip ok">합의 완료</span>' : w.scores[u.id] ? '<span class="chip plain">내 채점 끝</span>' : '<span class="chip warn">채점 필요</span>'}
    ${w.by === u.id ? '<span class="chip plain">내가 올림</span>' : ''}</div></a>`).join('')}</div>` : empty('아직 올라온 작품이 없어요')}
</section>
<section class="section"><div class="card"><details><summary>작품 올리기</summary>
  <form class="form" data-form="work" data-id="${r.id}">
    <p class="notice">학생 이름·학번·얼굴이 보이지 않게 가린 뒤 올려 주세요. 작품은 번호로만 표시되고, 누가 올렸는지는 다른 선생님에게 보이지 않아요.</p>
    <label class="field"><span>작품 사진</span><input type="file" name="img" accept="image/*"></label>
    <label class="field"><span>링크 <span class="hint">영상이나 과정 기록은 구글 드라이브 링크로</span></span><input type="url" name="link" placeholder="https://"></label>
    <label class="field"><span>설명 <span class="hint">재료, 과제 조건 등</span></span><input type="text" name="note" maxlength="120"></label>
    <div><button class="btn">올리기</button></div>
  </form></details></div></section>`;
}

const median = (a) => { const s = [...a].sort((x, y) => x - y); return Math.round((s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2); };
const pick = (name, c, val) => `<label class="field"><span>${esc(c.key)} ${esc(c.name)}</span>
  <select name="${name}_${esc(c.key)}" required><option value="">고르기</option>${Array.from({ length: c.max + 1 }, (_, i) => `<option${val === i ? ' selected' : ''}>${i}</option>`).join('')}</select></label>`;

function viewWork(u, rid, wid) {
  const r = db.rooms.find((x) => x.id === rid);
  const w = r?.works.find((x) => x.id === wid);
  if (!r || !w || !seeRoom(r, u)) return empty('참여하지 않는 검토 방이에요');
  const my = w.scores[u.id];
  const entries = Object.entries(w.scores);
  const range = (c) => { const v = entries.map(([, s]) => s.vals[c.key]); return { min: Math.min(...v), max: Math.max(...v), mid: median(v) }; };

  const mine = `<div class="card"><h2 class="h3" style="margin-bottom:16px">${my ? '내 점수' : '내 점수 매기기'}</h2>
  <form class="form" data-form="score" data-room="${r.id}" data-id="${w.id}">
    <div class="score-pick">${r.criteria.map((c) => pick('s', c, my?.vals[c.key])).join('')}</div>
    <label class="field"><span>근거 메모</span><textarea name="memo" style="min-height:80px">${esc(my?.memo)}</textarea></label>
    <div><button class="btn">${my ? '점수 고치기' : '점수 제출'}</button></div>
  </form></div>`;

  const results = !my
    ? `<p class="notice" style="margin-top:16px">${w.n ?? entries.length}명이 채점했어요. 다른 선생님의 점수는 내 점수를 제출한 뒤에 보여요.</p>`
    : `<section class="section"><h2 class="h2">채점 비교</h2><div class="table-scroll"><table class="scores">
  <thead><tr><th>선생님</th>${r.criteria.map((c) => `<th>${esc(c.key)}</th>`).join('')}<th>근거</th></tr></thead>
  <tbody>${entries.map(([id, s]) => `<tr><td>${esc(who(id))}</td>${r.criteria.map((c) => `<td>${s.vals[c.key]}</td>`).join('')}<td class="small sub" style="text-align:left">${esc(s.memo)}</td></tr>`).join('')}</tbody>
  <tfoot><tr><td>점수 범위</td>${r.criteria.map((c) => { const g = range(c); return `<td${g.max - g.min >= 2 ? ' class="gap"' : ''}>${g.min === g.max ? g.min : `${g.min}~${g.max}`}</td>`; }).join('')}<td></td></tr></tfoot>
</table></div>
<p class="sub small" style="margin-top:8px">2점 이상 벌어진 기준은 색으로 표시돼요. 그 기준부터 이야기해 보세요.</p></section>
<section class="section"><h2 class="h2">합의</h2>
${w.agreed ? `<div class="card"><div class="row">${r.criteria.map((c) => `<span class="chip ok">${esc(c.key)} ${w.agreed.vals[c.key]}</span>`).join('')}</div>
  <p class="pre" style="margin-top:12px">${esc(w.agreed.memo)}</p><div class="meta"><span>${esc(who(w.agreed.by))} 기록</span><span>${day(w.agreed.at)}</span></div></div>` : ''}
<div class="card" style="margin-top:16px"><details${w.agreed ? '' : ' open'}><summary>${w.agreed ? '합의 고치기' : '합의 점수 기록하기'}</summary>
  <form class="form" data-form="agree" data-room="${r.id}" data-id="${w.id}">
    <div class="score-pick">${r.criteria.map((c) => pick('a', c, w.agreed ? w.agreed.vals[c.key] : range(c).mid)).join('')}</div>
    <label class="field"><span>합의 근거</span><textarea name="memo" required style="min-height:80px">${esc(w.agreed?.memo)}</textarea></label>
    <div><button class="btn">합의 저장</button></div>
  </form></details></div></section>`;

  return `
<a class="back" href="#/review/${r.id}">← ${esc(r.title)}</a>
<div class="head"><h1 class="h2">${esc(w.code)}</h1>${w.by === u.id ? `<button class="link" data-act="del-work" data-room="${r.id}" data-id="${w.id}">내가 올린 작품 지우기</button>` : ''}</div>
<div class="two">
  <div>${w.img ? `<img class="work-img" src="${esc(w.img)}" alt="${esc(w.code)}">` : ''}
    ${w.note ? `<p class="sub" style="margin-top:12px">${esc(w.note)}</p>` : ''}
    ${w.link ? `<p style="margin-top:8px"><a href="${esc(w.link)}" target="_blank" rel="noopener">연결된 자료 열기</a></p>` : ''}</div>
  <div>${mine}</div>
</div>
${results}`;
}

// ───────── 내 공간 ─────────
function viewMe(u) {
  const mine = db.notes.filter((n) => n.by === u.id).sort((a, b) => b.at.localeCompare(a.at));
  const shared = db.notes.filter((n) => n.by !== u.id && n.sharedWith.includes(u.id));
  const priv = db.materials.filter((m) => m.by === u.id);
  const row = (n) => `<a href="#/me/${n.id}"><div class="h3">${esc(n.title)}</div><div class="meta"><span>${day(n.at)}</span>
    ${n.by !== u.id ? `<span>${esc(who(n.by))}</span>` : n.sharedWith.length ? `<span class="chip plain">${n.sharedWith.length}명에게 보임</span>` : '<span class="chip plain">나만 봄</span>'}</div></a>`;
  return `
<div class="head"><div><h1 class="h1">내 공간</h1><p class="sub" style="margin-top:8px">여기 적은 글은 나만 봅니다. 고른 선생님에게만 따로 보여 줄 수 있어요.</p></div><a class="btn" href="#/me/new">새 기록</a></div>
<section><h2 class="h2" style="margin-bottom:16px">내 기록</h2>${mine.length ? `<div class="list">${mine.map(row).join('')}</div>` : empty('아직 기록이 없어요')}</section>
${shared.length ? `<section class="section"><h2 class="h2">나에게 보여 준 기록</h2><div class="list">${shared.map(row).join('')}</div></section>` : ''}
<section class="section"><h2 class="h2">내가 올린 수업자료</h2>${priv.length ? `<div class="grid">${priv.map(materialCard).join('')}</div>` : empty('올린 자료가 없어요')}</section>
<section class="section"><h2 class="h2">내 정보</h2><div class="card">${profileInfo(u)}</div></section>`;
}

const viewNoteNew = (u) => `
<a class="back" href="#/me">← 내 공간</a>
<div class="narrow"><h1 class="h2" style="margin-bottom:24px">새 기록</h1>
<form class="form" data-form="note">
  <label class="field"><span>제목</span><input type="text" name="title" required maxlength="80"></label>
  <label class="field"><span>내용</span><textarea name="body" required style="min-height:220px"></textarea></label>
  <div class="field"><span class="legend">보여 줄 선생님 <span class="hint">고르지 않으면 나만 봅니다</span></span>
    ${checks('sharedWith', members().filter((m) => m.id !== u.id).map((m) => [m.id, `${m.name} · ${schoolName(m.schoolId)}`]))}</div>
  <div><button class="btn">저장</button></div>
</form></div>`;

function viewNote(u, id) {
  const n = db.notes.find((x) => x.id === id);
  if (!n || !seeNote(n, u)) return empty('볼 수 없는 기록이에요');
  return `
<a class="back" href="#/me">← 내 공간</a>
<article class="narrow">
  <h1 class="h2">${esc(n.title)}</h1>
  <div class="meta"><span>${esc(who(n.by))}</span><span>${day(n.at)}</span>
    <span class="chip plain">${n.sharedWith.length ? esc(n.sharedWith.map((s) => user(s)?.name).join(', ')) + '에게 보임' : '나만 봄'}</span>
    ${n.by === u.id ? `<button class="link" data-act="del" data-kind="notes" data-id="${n.id}" data-back="me">지우기</button>` : ''}</div>
  <p class="pre" style="margin-top:24px">${esc(n.body)}</p>
</article>`;
}

// ───────── 관리자: 가입 승인 ─────────
function viewAdmin(u) {
  if (u.role !== 'admin') return empty('관리자만 볼 수 있어요');
  const list = waiting();
  return `
<h1 class="h1">가입 승인</h1>
<section class="section" style="margin-top:32px"><h2 class="h2">기다리는 선생님 ${list.length}명</h2>
${list.length ? list.map((p) => {
    const match = db.schools.find((s) => s.name === p.schoolText.trim());
    return `<div class="card" style="margin-bottom:16px">${profileInfo(p)}
  <form class="form" data-form="decide" data-id="${p.id}" style="margin-top:20px;padding-top:20px;border-top:1px solid var(--line)">
    <div class="cols">
      <label class="field"><span>소속 학교 확정</span><select name="school">
        ${db.schools.map((s) => `<option value="${s.id}"${match?.id === s.id ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}
        <option value="__new"${match ? '' : ' selected'}>새 학교로 등록</option></select></label>
      <label class="field"><span>새 학교 이름 <span class="hint">새로 등록할 때만</span></span><input type="text" name="newSchool" value="${match ? '' : esc(p.schoolText)}" maxlength="40"></label>
    </div>
    <label class="field"><span>돌려보낼 때 남길 말 <span class="hint">선택</span></span><input type="text" name="note" maxlength="120"></label>
    <div class="row"><button class="btn" name="ok" value="1">승인</button><button class="btn ghost" name="ok" value="0">돌려보내기</button></div>
  </form></div>`;
  }).join('') : empty('기다리는 선생님이 없어요')}
</section>
<section class="section"><h2 class="h2">회원 ${members().length}명</h2><div class="list">${members().map((m) => `<div><div class="h3">${esc(m.name)}${m.role === 'admin' ? ' <span class="chip">관리자</span>' : ''}</div>
  <div class="meta"><span>${esc(schoolName(m.schoolId))}</span><span>${esc(m.subjects.join(', '))}</span><span>${esc(m.programmes.join(', '))}</span><span>${esc(m.email)}</span></div></div>`).join('')}</div></section>`;
}

// ───────── 맨 아래 검은 줄: 만든 사람 + 연습 모드 조작 ─────────
function demoBar() {
  if (REAL) return `<div class="demo"><div class="wrap"><span class="by">made by <a href="#/about">${esc(PROFILE.name)}</a></span></div></div>`;
  const people = [['', '로그인 안 한 손님'], ['u_new', '새로 가입하는 사람'], ['u_admin', '관리자(나) · 가람중'], ['u_b', '이서연 · 나래중'], ['u_c', '한지우 · 다온고']];
  return `<div class="demo"><div class="wrap"><span>연습 모드 · 이 브라우저에만 저장돼요</span>
  <label class="row" style="gap:6px">지금 보는 사람 <select id="persona">${people.map(([v, l]) => `<option value="${v}"${(db.me || '') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
  <button class="link" data-act="reset">처음 상태로</button>
  <span class="by">made by <a href="#/about">${esc(PROFILE.name)}</a></span></div></div>`;
}

// ───────── 주소에 맞는 화면 고르기 ─────────
function route(u, [a = '', b, c]) {
  if (a === '') return viewHome(u);
  if (a === 'board') return !b ? viewBoard() : b === 'new' ? viewPostNew() : viewPost(u, b);
  if (a === 'materials') return !b ? viewMaterials(u) : b === 'new' ? viewMaterialForm(u) : c === 'edit' ? viewMaterialForm(u, b) : viewMaterial(u, b);
  if (a === 'review') return !b ? viewRooms(u) : b === 'new' ? viewRoomNew(u) : c ? viewWork(u, b, c) : viewRoom(u, b);
  if (a === 'me') return !b ? viewMe(u) : b === 'new' ? viewNoteNew(u) : viewNote(u, b);
  if (a === 'admin') return viewAdmin(u);
  if (a === 'tools') return viewTools();
  if (a === 'about') return viewAbout();
  return empty('없는 화면이에요');
}

function render() {
  const u = LIVE ? null : me();
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  let html;
  if (!u) {   // 로그인 안 한 손님: 홈, 공개 수업자료, 수업 도구, 소개만 본다
    const a = (LIVE ? ['tools', 'about'] : ['materials', 'tools', 'about']).includes(parts[0]) ? parts[0] : '';
    html = shell(null, a, a === 'materials' ? (parts[1] && parts[1] !== 'new' ? viewMaterial(null, parts[1]) : viewMaterials(null))
      : a === 'tools' ? viewTools() : a === 'about' ? viewAbout()
      : LIVE ? viewLandingLive(false) : REAL && !db.materials.some((m) => m.scope === 'public') ? viewLandingLive(true) : viewLanding());
  }
  else if (u.status === 'new' || (u.status !== 'approved' && parts[0] === 'edit')) html = viewProfileForm(u);
  else if (u.status !== 'approved') html = viewWaiting(u);
  else html = shell(u, parts[0], route(u, parts));
  app.innerHTML = html + demoBar();
  const f = app.querySelector('form[data-form="material"]');
  if (f) drawPreview(f);
}

// ───────── 적어서 보내는 것들 ─────────
async function shrink(file, max = 900) {   // 사진을 작게 줄인다
  const img = new Image();
  const url = URL.createObjectURL(file);
  try { await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; }); }
  catch { URL.revokeObjectURL(url); throw new Error('사진을 읽지 못했어요. 다른 파일로 해 보세요'); }
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const cv = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
  URL.revokeObjectURL(url);
  return cv;
}
const asData = (cv) => cv.toDataURL('image/jpeg', 0.72);                                   // 연습 모드: 글자로 바꿔 브라우저에 저장
const asBlob = (cv) => new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.8));              // 실제 서버: 파일로 올린다
const picked = (d) => { const f = d.get('img'); return f && f.size ? f : null; };
const readVals = (d, prefix, criteria) => Object.fromEntries(criteria.map((c) => [c.key, Number(d.get(`${prefix}_${c.key}`))]));
const fail = (text) => { throw new Error(text); };
function readCriteria(d) {
  if (d.get('preset') !== 'custom') return MYP_CRITERIA;
  const list = d.get('custom').split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 8).map((line, i) => {
    const [name, max] = line.split(',').map((s) => s.trim());
    return { key: 'ABCDEFGH'[i], name, max: Math.min(20, Math.max(1, parseInt(max, 10) || 8)) };
  });
  return list.length ? list : fail('평가기준을 한 줄 이상 적어 주세요');
}
function readProfile(d) {
  const subjects = d.getAll('subjects'), programmes = d.getAll('programmes');
  if (!subjects.length || !programmes.length) fail('담당 과목과 프로그램을 하나 이상 골라 주세요');
  return { name: d.get('name').trim(), schoolText: d.get('schoolText').trim(), subjects, programmes, intro: d.get('intro').trim() };
}

let after = null;   // 저장이 끝난 뒤 옮겨 갈 화면

// 연습 모드: 이 브라우저에만 적는다
const forms = {
  profile(d) {
    Object.assign(me(), readProfile(d), { status: 'pending', rejectNote: '', at: now() });
    after = '';
    return '승인 요청을 보냈어요';
  },
  post(d) {
    const p = { id: newId('p'), cat: d.get('cat'), title: d.get('title').trim(), body: d.get('body').trim(), by: db.me, at: now(), comments: [] };
    db.posts.push(p); after = 'board/' + p.id;
  },
  comment(d, f) {
    db[f.dataset.kind].find((x) => x.id === f.dataset.id)?.comments.push({ by: db.me, body: d.get('body').trim(), at: now() });
  },
  async material(d, f) {
    const file = picked(d);
    const fields = { title: d.get('title').trim(), subject: d.get('subject'), programme: d.get('programme'), grade: d.get('grade').trim(), unit: d.get('unit').trim(),
      desc: d.get('desc').trim(), link: link(d.get('link')), scope: d.get('scope') };
    if (f.dataset.id) {   // 고치기
      const old = db.materials.find((x) => x.id === f.dataset.id && x.by === db.me) || fail('고칠 수 없는 자료예요');
      Object.assign(old, fields, file ? { img: asData(await shrink(file)) } : {});
      after = 'materials/' + old.id; return '고쳤어요';
    }
    const m = { id: newId('m'), ...fields, img: file ? asData(await shrink(file)) : '', by: db.me, at: now(), taken: [], comments: [] };
    db.materials.push(m); after = 'materials/' + m.id;
  },
  room(d) {
    const u = me();
    const others = d.getAll('schools');
    const r = { id: newId('r'), title: d.get('title').trim(), kind: others.length ? 'cross' : 'school', schools: [u.schoolId, ...others],
      subject: d.get('subject'), programme: d.get('programme'), criteria: readCriteria(d), by: u.id, at: now(), works: [] };
    db.rooms.push(r); after = 'review/' + r.id;
  },
  async work(d, f) {
    const r = db.rooms.find((x) => x.id === f.dataset.id);
    const file = picked(d), url = link(d.get('link'));
    if (!file && !url) fail('작품 사진이나 링크 중 하나는 넣어 주세요');
    const no = r.works.reduce((n, w) => Math.max(n, parseInt(w.code.replace(/\D/g, ''), 10) || 0), 0) + 1;
    r.works.push({ id: newId('w'), code: '작품 ' + String(no).padStart(2, '0'), img: file ? asData(await shrink(file)) : '', link: url, note: d.get('note').trim(), by: db.me, at: now(), scores: {}, agreed: null });
    return '작품을 올렸어요';
  },
  score(d, f) {
    const r = db.rooms.find((x) => x.id === f.dataset.room);
    const w = r.works.find((x) => x.id === f.dataset.id);
    w.scores[db.me] = { vals: readVals(d, 's', r.criteria), memo: d.get('memo').trim(), at: now() };
    return '점수를 저장했어요. 이제 다른 선생님의 점수가 보여요';
  },
  agree(d, f) {
    const r = db.rooms.find((x) => x.id === f.dataset.room);
    const w = r.works.find((x) => x.id === f.dataset.id);
    w.agreed = { vals: readVals(d, 'a', r.criteria), memo: d.get('memo').trim(), by: db.me, at: now() };
    return '합의를 기록했어요';
  },
  note(d) {
    const n = { id: newId('n'), title: d.get('title').trim(), body: d.get('body').trim(), by: db.me, at: now(), sharedWith: d.getAll('sharedWith') };
    db.notes.push(n); after = 'me/' + n.id;
  },
  decide(d, f, btn) {
    const p = user(f.dataset.id);
    if (btn?.value !== '1') { Object.assign(p, { status: 'rejected', rejectNote: d.get('note').trim() }); return `${p.name} 선생님을 돌려보냈어요`; }
    let sid = d.get('school');
    if (sid === '__new') {
      const name = d.get('newSchool').trim();
      if (!name) fail('새 학교 이름을 적어 주세요');
      const found = db.schools.find((s) => s.name === name);
      sid = found ? found.id : (db.schools.push({ id: newId('s'), name }), db.schools.at(-1).id);
    }
    Object.assign(p, { status: 'approved', schoolId: sid });
    return `${p.name} 선생님을 승인했어요`;
  },
};

// 실제 서버: 같은 일을 서버 함수(ia_…)에 맡긴다
const remote = {
  async profile(d) {
    const p = readProfile(d);
    await api.call('ia_apply', { p_name: p.name, p_school: p.schoolText, p_subjects: p.subjects, p_programmes: p.programmes, p_intro: p.intro });
    after = '';
    return '승인 요청을 보냈어요';
  },
  async post(d) {
    after = 'board/' + await api.call('ia_post_add', { p_cat: d.get('cat'), p_title: d.get('title'), p_body: d.get('body') });
  },
  async comment(d, f) {
    await api.call('ia_comment_add', { p_kind: f.dataset.kind, p_parent: f.dataset.id, p_body: d.get('body') });
  },
  async material(d, f) {
    const file = picked(d);
    const img = file ? await api.upload('ia-covers', db.me, await asBlob(await shrink(file, 1200))) : '';
    if (f.dataset.id) {   // 고치기: 사진을 새로 고르지 않았으면 지금 사진 그대로
      const old = db.materials.find((x) => x.id === f.dataset.id);
      try {
        await api.call('ia_material_update', { p_id: f.dataset.id, p_title: d.get('title'), p_subject: d.get('subject'), p_programme: d.get('programme'), p_grade: d.get('grade'),
          p_unit: d.get('unit'), p_desc: d.get('desc'), p_link: link(d.get('link')), p_img: img || null, p_scope: d.get('scope') });
      } catch (e) { if (img) api.remove('ia-covers', img); throw e; }
      if (img && old?.imgPath) api.remove('ia-covers', old.imgPath);
      after = 'materials/' + f.dataset.id; return '고쳤어요';
    }
    try {
      after = 'materials/' + await api.call('ia_material_add', { p_title: d.get('title'), p_subject: d.get('subject'), p_programme: d.get('programme'), p_grade: d.get('grade'),
        p_unit: d.get('unit'), p_desc: d.get('desc'), p_link: link(d.get('link')), p_img: img, p_scope: d.get('scope') });
    } catch (e) { if (img) api.remove('ia-covers', img); throw e; }
  },
  async room(d) {
    after = 'review/' + await api.call('ia_room_add', { p_title: d.get('title'), p_subject: d.get('subject'), p_programme: d.get('programme'), p_criteria: readCriteria(d), p_schools: d.getAll('schools') });
  },
  async work(d, f) {
    const file = picked(d), url = link(d.get('link'));
    if (!file && !url) fail('작품 사진이나 링크 중 하나는 넣어 주세요');
    const img = file ? await api.upload('ia-works', f.dataset.id, await asBlob(await shrink(file, 1200))) : '';
    try { await api.call('ia_work_add', { p_room: f.dataset.id, p_img: img, p_link: url, p_note: d.get('note') }); }
    catch (e) { if (img) api.remove('ia-works', img); throw e; }
    return '작품을 올렸어요';
  },
  async score(d, f) {
    const r = db.rooms.find((x) => x.id === f.dataset.room);
    await api.call('ia_score', { p_work: f.dataset.id, p_vals: readVals(d, 's', r.criteria), p_memo: d.get('memo') });
    return '점수를 저장했어요. 이제 다른 선생님의 점수가 보여요';
  },
  async agree(d, f) {
    const r = db.rooms.find((x) => x.id === f.dataset.room);
    await api.call('ia_agree', { p_work: f.dataset.id, p_vals: readVals(d, 'a', r.criteria), p_memo: d.get('memo') });
    return '합의를 기록했어요';
  },
  async note(d) {
    after = 'me/' + await api.call('ia_note_add', { p_title: d.get('title'), p_body: d.get('body'), p_shared: d.getAll('sharedWith') });
  },
  async decide(d, f, btn) {
    const p = user(f.dataset.id), ok = btn?.value === '1', sid = d.get('school');
    await api.call('ia_decide', { p_user: p.id, p_ok: ok, p_school: sid === '__new' ? null : sid, p_new_school: d.get('newSchool'), p_note: d.get('note') });
    return `${p.name} 선생님을 ${ok ? '승인했어요' : '돌려보냈어요'}`;
  },
};

// 단추로 하는 일
const acts = {
  login() { db.me = 'u_new'; after = ''; },   // 연습 모드: 새로 가입하는 사람으로 들어간다
  logout() { db.me = null; after = ''; },
  take({ id }) {
    const m = db.materials.find((x) => x.id === id);
    m.taken = m.taken.includes(db.me) ? m.taken.filter((t) => t !== db.me) : [...m.taken, db.me];
  },
  del({ kind, id, back }) {
    db[kind] = db[kind].filter((x) => x.id !== id || (x.by !== db.me && (kind === 'notes' || me().role !== 'admin')));
    after = back; return '지웠어요';
  },
  'del-work'({ room, id }) {
    const r = db.rooms.find((x) => x.id === room);
    r.works = r.works.filter((w) => w.id !== id || w.by !== db.me);
    after = 'review/' + room; return '지웠어요';
  },
};
const remoteActs = {
  async login() { await api.signIn(); },   // 구글 화면으로 넘어간다
  async logout() { await api.signOut(); after = ''; },
  async take({ id }) { await api.call('ia_take', { p_material: id }); },
  async del({ kind, id, back }) {
    const path = kind === 'materials' ? db.materials.find((x) => x.id === id && x.by === db.me)?.imgPath : '';
    await api.call('ia_delete', { p_kind: kind, p_id: id });
    if (path) api.remove('ia-covers', path);
    after = back; return '지웠어요';
  },
  async 'del-work'({ room, id }) {
    const path = db.rooms.find((x) => x.id === room)?.works.find((w) => w.id === id)?.imgPath;
    await api.call('ia_work_delete', { p_work: id });
    if (path) api.remove('ia-works', path);
    after = 'review/' + room; return '지웠어요';
  },
};
const ASK = { del: '지우면 되돌릴 수 없어요. 지울까요?', 'del-work': '이 작품과 여기에 매긴 점수가 모두 지워져요. 지울까요?' };

// 일을 하고, 저장하고, 화면을 다시 그린다
let busy = false;
async function run(job, btn) {
  if (busy) return;
  busy = true; after = null;
  if (btn) btn.disabled = true;
  let msg, failed = false;
  try {
    msg = await job();
    if (REAL) use(await api.snapshot());
    else if (!commit()) msg = '저장 공간이 가득 찼어요. 사진 크기를 줄이거나 "처음 상태로"를 눌러 주세요';
  } catch (e) { msg = e?.message || '잠시 뒤에 다시 해 주세요'; after = null; failed = true; }
  busy = false;
  if (btn) btn.disabled = false;
  if (msg) toast(msg);
  if (after != null && location.hash !== '#/' + after) go(after);   // 주소가 바뀌면 hashchange 가 화면을 그린다
  else if (!failed) render();
}

for (const type of ['input', 'change']) document.addEventListener(type, (e) => {
  const f = e.target.closest?.('form[data-form="material"]');
  if (f) drawPreview(f);
});

document.addEventListener('submit', (e) => {
  const f = e.target.closest('form[data-form]');
  if (!f) return;
  e.preventDefault();
  const d = new FormData(f);
  run(() => (REAL ? remote : forms)[f.dataset.form](d, f, e.submitter), e.submitter);
});

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  if (act === 'mail') {   // 누른 사람에게만 주소를 조립해 보여 준다
    const addr = PROFILE.contact.join('@');
    el.outerHTML = `<a href="mailto:${esc(addr)}">${esc(addr)}</a>`;
    return;
  }
  if (act === 'reset') { if (sure('연습으로 적은 내용을 모두 지우고 처음 상태로 돌릴까요?')) { reset(); go(''); render(); } return; }
  if (ASK[act] && !sure(ASK[act])) return;
  const job = (REAL ? remoteActs : acts)[act];
  if (job) run(() => job(el.dataset));
});

document.addEventListener('change', (e) => {
  if (e.target.id === 'persona') { db.me = e.target.value || null; commit(); if (location.hash.length > 2) go(''); else render(); return; }
  const key = e.target.dataset?.filter;
  if (key) { F[key] = e.target.value; render(); }
});

addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
render();

// 실제 서버에 연결한다. 연결이 안 되면(설치 전이거나 인터넷이 끊겼을 때) 홈·수업 도구·소개만 보이는 채로 둔다.
if (REAL) (async () => {
  try {
    api = await import('./server.js');
    await api.connect();
    use(await api.snapshot());
    LIVE = false;
    render();
  } catch (err) { console.warn('서버에 연결하지 못했어요:', err?.message); }
})();
