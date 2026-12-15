// 프로세스 저널 ("훌륭한 실패") — IB 학습자상 '도전하는 사람'에 바탕을 둔다. 수업 아틀리에의 저널을 아고라에 같은 방식으로 옮긴 것
//   학생  : 로그인하면 첫 화면 맨 위에 교과별 저널 카드가 뜬다 → 양식의 칸에 그날 한 일을 적어 저장 → 선생님 피드백을 본다
//   선생님: 교과마다 저널을 만든다(교과 · 안내 글 · 양식의 칸 · 대상 반) → 반별로 학생 기록을 보고 피드백을 단다 → 학생별로 문서 파일로 내보낸다
//   기록은 그 저널을 만든 선생님과 총 관리자만 볼 수 있다. AI 와 대화하며 쓰는 방식은 넣지 않았다
//   사진 · 영상: 선생님이 구글 드라이브를 연결해 두면 학생이 그날 기록에 여러 개 올릴 수 있고, 그 선생님의 드라이브에 저장된다
import { jn, shift, clsOf, clsName, DEF_FIELDS, DEF_TITLE, driveBack, kindOf, sizeText, fileProblem, MAX_FILES } from './journal-api.js';
import { SUBJECTS } from './notice-api.js';
import { sure } from './ask.js';
import { un } from './unit-api.js';
import { mountUnit } from './unit.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dayLabel = (d) => { const [y, m, dd] = String(d).split('-').map(Number); return `${y}년 ${m}월 ${dd}일`; };
const itemsHtml = (items) => `<dl class="jn-items">${items.filter((x) => x.text).map((x) => `<dt>${esc(x.label)}</dt><dd>${esc(x.text)}</dd>`).join('')}</dl>`;
const KIND = { image: '사진', video: '영상 ▶', audio: '소리 ♪', pdf: 'PDF' };
// 기록에 붙은 사진 · 영상 줄. del 이면 지우기 단추도 붙인다
const filesHtml = (files, del) => (files?.length ? `<div class="jn-files">${files.map((f) => `<div class="jn-file"><button type="button" class="jn-thumb" data-jn="view" data-id="${esc(f.id)}" data-thumb="${esc(f.id)}" data-kind="${kindOf(f.mime)}" title="${esc(f.name)} · 눌러서 크게 보기"><span>${KIND[kindOf(f.mime)] ?? '파일'}</span></button>
    <small>${esc(f.name.replace(/^\d{4}-\d\d-\d\d /, ''))} · ${sizeText(f.size)}</small>${del ? `<button type="button" class="link" data-jn="delFile" data-id="${esc(f.id)}">지우기</button>` : ''}</div>`).join('')}</div>` : '');
const fbHtml = (e) => (e.feedback ? `<div class="jn-fb"><b>선생님 피드백${e.feedbackAt ? ' · ' + dayLabel(e.feedbackAt) : ''}</b><p>${esc(e.feedback)}</p></div>` : '');

// 첫 화면 맨 위의 카드 (학생만). 쓸 저널이 없거나 서버에 0030 을 아직 실행하지 않았으면 null
export async function journalHome(me) {
  if (me.kind !== 'student') return null;
  const B = await jn.boot(me).catch(() => null), books = (B?.books ?? []).filter((b) => b.can);
  if (!books.length) return null;
  const el = document.createElement('section'); el.className = 'jn-home'; el.setAttribute('aria-label', '프로세스 저널');
  el.innerHTML = books.map((b) => { const t = b.entries.find((e) => e.day === B.today), fb = b.entries.find((e) => e.feedback);
    return `<a class="jn-card" href="#/room/journal" data-book="${esc(b.id)}"><small>프로세스 저널 · ${esc(b.subject)}</small><b>${esc(b.title)}</b>
      <span class="jn-state${t ? ' done' : ''}">${t ? '오늘 기록 완료 ✔' : '오늘의 기록 쓰기 →'}</span>${fb ? `<span class="jn-last">선생님 피드백 · ${dayLabel(fb.day)}</span>` : ''}</a>`; }).join('');
  el.onclick = (e) => { const a = e.target.closest('[data-book]'); if (a) sessionStorage.setItem('jn_open', a.dataset.book); };
  return el;
}

export async function mountJournal(root, me) {
  let B, busy = false;
  let U = [];               // 단원 제출 영역이 켜진 저널 [{ book, title, fresh }] (서버에 0033 을 아직 실행하지 않았으면 빈 목록)
  const unitOf = (id) => U.find((u) => u.book === id);
  let v = { at: 'list' };   // 학생: list | write { book, day }   선생님: list | book { id, data, cls } | student { id, sid, data }  (+ form: 고치는 저널 또는 {})
  let hist = null;          // 학생: 지난 기록을 펼친 저널 id
  const $ = (id) => root.querySelector('#' + id);
  const toast = (m) => { const t = $('jn-toast'); if (!t) return; t.textContent = String(m?.message ?? m); t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => (t.style.display = 'none'), 4000); };
  const load = async () => {
    B = await jn.boot(me);
    U = await un.list(me).catch(() => []);
    if (v.at === 'unit' && !B.books.some((b) => b.id === v.id)) v = { at: 'list' };
    if (v.at === 'book' || v.at === 'student') { if (!B.books.some((b) => b.id === v.id)) v = { at: 'list' }; else v.data = v.at === 'book' ? await jn.book(me, v.id) : await jn.student(me, v.id, v.sid); }
  };
  const act = async (work, done) => { if (busy) return; busy = true; try { await work(); await load(); draw(); if (done) toast(done); } catch (e) { toast(e); } finally { busy = false; } };
  const bookOf = (id) => B.books.find((b) => b.id === id);
  const fileOf = (id) => { for (const e of (B.role === 'student' ? B.books.flatMap((b) => b.entries) : v.data?.entries ?? [])) { const f = (e.files ?? []).find((x) => x.id === id); if (f) return f; } return null; };
  // 작은 미리 보기 그림을 한 번만 받아 둔다 (없으면 글자 그대로 둔다)
  const thumbs = new Map();
  const hydrate = () => root.querySelectorAll('[data-thumb]').forEach((el) => {
    const id = el.dataset.thumb;
    if (!thumbs.has(id)) thumbs.set(id, jn.thumb(me, id).then((b) => (b ? URL.createObjectURL(b) : null)).catch(() => null));
    thumbs.get(id).then((url) => { if (url && el.isConnected) { el.style.backgroundImage = `url("${url}")`; el.classList.add('has'); } });
  });
  // 크게 보기 창: 사진 · 소리 · PDF 는 바로 불러오고, 영상은 크기를 보여 주고 누르면 불러온다
  function view(id) {
    const f = fileOf(id); if (!f) return;
    const kind = kindOf(f.mime), d = document.createElement('dialog'); d.className = 'ask jn-view';
    d.innerHTML = `<p class="jn-vname"><b>${esc(f.name)}</b> <span class="muted">${sizeText(f.size)}</span></p><div class="jn-stage"></div><div class="ask-row"><span class="jn-vlink"></span><button type="button" class="btn ghost" data-x>닫기</button></div>`;
    const stage = d.querySelector('.jn-stage'); let url = '', closed = false;
    const close = () => { closed = true; d.close(); d.remove(); if (url) URL.revokeObjectURL(url); };
    d.querySelector('[data-x]').onclick = close; d.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    const fetchIt = async () => {
      stage.innerHTML = '<p class="muted jn-wait">불러오는 중…</p>';
      try {
        const { blob } = await jn.fileBlob(me, id, (p) => { const w = stage.querySelector('.jn-wait'); if (w) w.textContent = `불러오는 중… ${Math.round(p * 100)}%`; });
        if (closed) return; url = URL.createObjectURL(blob);
        stage.innerHTML = kind === 'image' ? `<img src="${url}" alt="">` : kind === 'video' ? `<video src="${url}" controls playsinline></video>` : kind === 'audio' ? `<audio src="${url}" controls></audio>`
          : `<a class="btn" href="${url}" target="_blank" rel="noopener">PDF 새 창에서 열기</a>`;
      } catch (e) { stage.innerHTML = `<p class="note">${esc(e.message ?? e)}</p>`; }
    };
    if (kind === 'video' && f.size > 30 * 1048576) { stage.innerHTML = `<p class="muted">큰 영상입니다 (${sizeText(f.size)}). 불러오는 데 시간이 걸리고 데이터를 많이 씁니다.</p><button type="button" class="btn" data-go>여기서 영상 보기</button>`; stage.querySelector('[data-go]').onclick = fetchIt; }
    else fetchIt();
    if (B.role === 'teacher') jn.fileLink(me, id).then((u) => { if (u && !closed) d.querySelector('.jn-vlink').innerHTML = `<a class="btn ghost" href="${esc(u)}" target="_blank" rel="noopener">구글 드라이브에서 열기</a>`; }).catch(() => {});
    document.body.append(d); d.showModal();
  }
  // 학생: 고른 파일을 차례로 올린다 (쓰던 글은 그대로 둔다)
  async function uploadAll(files) {
    if (busy || !files.length) return; busy = true;
    const book = v.book, day = v.day, bar = $('jn_up'), errs = []; let ok = 0;
    const have = bookOf(book).entries.find((e) => e.day === day)?.files?.length ?? 0;
    const list = files.slice(0, Math.max(0, MAX_FILES - have)); if (list.length < files.length) errs.push(`하루 기록에는 ${MAX_FILES}개까지 올릴 수 있어 ${files.length - list.length}개는 올리지 않았어요`);
    root.querySelectorAll('.jn-write button, .jn-write input[type=file]').forEach((x) => (x.disabled = true));
    for (const [i, file] of list.entries()) {
      const bad = fileProblem(file); if (bad) { errs.push(`${file.name}: ${bad}`); continue; }
      const say = (p) => { if (bar) bar.innerHTML = `<div class="jn-bar"><i style="width:${Math.round(p * 100)}%"></i></div><small>${i + 1} / ${list.length} · ${esc(file.name)} · ${Math.round(p * 100)}%</small>`; };
      say(0);
      try { await jn.upload(me, book, day, file, say); ok++; } catch (e) { errs.push(`${file.name}: ${e.message ?? e}`); }
    }
    try { await load(); } catch { /* 다음에 열 때 보인다 */ }
    busy = false; draw();
    toast(errs.length ? `${ok ? `${ok}개는 올렸어요. ` : ''}올리지 못한 것 — ${errs.join(' / ')}` : `${ok}개를 올렸어요. 선생님이 볼 수 있어요`);
  }

  root.innerHTML = '<div class="card">불러오는 중…</div>';
  try { await load(); }
  catch (e) { root.innerHTML = `<div class="card"><h2>프로세스 저널을 열 수 없어요</h2><p>${esc(e.message ?? e)}</p><p class="muted">서버에 0030_journal.sql 을 아직 실행하지 않았다면 먼저 실행해 주세요.</p></div>`; return; }
  // 구글 드라이브 연결을 마치고 돌아왔으면 연결을 마무리한다
  let hello = '';
  const back = driveBack();
  if (back && B.role === 'teacher') {
    if (back.error || !back.code) hello = '구글 드라이브 연결을 취소했어요';
    else { try { await jn.driveFinish(me, back); await load(); hello = '구글 드라이브를 연결했어요. 이제 학생이 사진 · 영상을 올릴 수 있습니다'; } catch (e) { hello = e.message ?? String(e); } }
  }
  // 첫 화면의 카드를 눌러 들어왔으면 그 저널의 오늘 쓰기 화면을 바로 연다
  const jump = sessionStorage.getItem('jn_open'); sessionStorage.removeItem('jn_open');
  if (jump && B.role === 'student' && bookOf(jump)?.can) v = { at: 'write', book: jump, day: B.today };

  // ── 학생
  const entryHtml = (b, e) => `<div class="jn-entry"><div class="jn-day"><b>${dayLabel(e.day)}</b>
      ${b.can && e.day >= shift(B.today, -14) ? `<button class="link" data-jn="write" data-id="${b.id}" data-day="${e.day}">고쳐 쓰기</button>` : ''}</div>${itemsHtml(e.items)}${filesHtml(e.files)}${fbHtml(e)}</div>`;
  function sList() {
    if (!B.books.length) return '<div class="card"><h2>프로세스 저널</h2><p class="muted">아직 열린 프로세스 저널이 없어요. 선생님이 만들면 여기에 나타납니다.</p></div>';
    return B.books.map((b) => { const t = b.entries.find((e) => e.day === B.today);
      return `<div class="card jn-book"><p class="jn-eyebrow">프로세스 저널 · ${esc(b.subject)}${b.by ? ` · ${esc(b.by)} 선생님` : ''}</p>
        <h2>${esc(b.title)} ${t ? '<span class="pill mint">오늘 기록 완료</span>' : ''}</h2>
        ${b.title === DEF_TITLE ? '<p>오늘 수업에서 생각대로 안 된 것, 그게 바로 <b>훌륭한 실패</b>예요. 오늘 한 일을 돌아보며 적어 보세요.</p>' : ''}
        ${b.guide ? `<p class="note jn-guide">${esc(b.guide)}</p>` : ''}
        ${b.can ? '' : '<p class="note">지금은 새 기록을 쓸 수 없어요. 지난 기록은 볼 수 있어요.</p>'}
        <div class="dy-row">${b.can ? `<button class="btn" data-jn="write" data-id="${b.id}" data-day="${B.today}">${t ? '오늘 기록 고쳐 쓰기' : '오늘의 기록 쓰기'}</button>` : ''}
          <button class="btn ghost" data-jn="hist" data-id="${b.id}">${hist === b.id ? '지난 기록 접기' : `지금까지 쓴 내 기록 (${b.entries.length})`}</button></div>
        ${unitOf(b.id) ? `<div class="un-door"><div><small>단원 제출 · 사진 · 영상 · 역할 분담</small><b>${esc(unitOf(b.id).title)}</b>${unitOf(b.id).fresh ? ` <span class="pill st-수정">새 피드백 ${unitOf(b.id).fresh}</span>` : ''}</div>
          <button class="btn" data-jn="unit" data-id="${b.id}">제출하러 가기 →</button></div>` : ''}
        ${hist === b.id ? (b.entries.map((e) => entryHtml(b, e)).join('') || '<p class="muted">아직 쓴 기록이 없어요.</p>') : ''}</div>`; }).join('');
  }
  function sWrite() {
    const b = bookOf(v.book), e = b.entries.find((x) => x.day === v.day);
    return `<button class="btn small ghost" data-jn="home">← 저널 목록으로</button>
      <div class="card rs-form jn-write"><p class="jn-eyebrow">프로세스 저널 · ${esc(b.subject)}</p><h2>${esc(b.title)}</h2>
        <label for="jn_day">날짜 <span class="muted">(지난 수업을 쓰려면 날짜를 바꾸세요. 2주 전까지)</span></label>
        <input id="jn_day" type="date" value="${v.day}" min="${shift(B.today, -14)}" max="${B.today}">
        <p class="note">여기에 쓴 내용은 <b>선생님이 볼 수 있습니다.</b> 잘된 것만 쓰지 않아도 돼요. 생각대로 안 된 것을 솔직하게 적어 보세요. 이름 · 연락처 같은 개인 정보는 적지 마세요.</p>
        ${b.guide ? `<p class="note mint jn-guide">${esc(b.guide)}</p>` : ''}
        ${b.fields.map((label, i) => `<label for="jn_t${i}">${esc(label)}</label><textarea id="jn_t${i}" class="jn-t" maxlength="2000" rows="4">${esc(v.texts?.[i] ?? e?.items.find((x) => x.label === label)?.text ?? '')}</textarea>`).join('')}
        ${b.drive ? `<label>사진 · 영상 <span class="muted">(${e?.files?.length ?? 0} / ${MAX_FILES}개 · 사진 25MB, 영상 500MB 까지)</span></label>
          ${filesHtml(e?.files, true)}
          ${(e?.files?.length ?? 0) < MAX_FILES ? `<div class="dy-row"><label class="btn ghost small jn-pick">+ 사진 · 영상 고르기<input type="file" id="jn_pick" multiple accept="image/*,video/*,audio/*,application/pdf"></label></div>` : ''}
          <div id="jn_up" class="jn-up" role="status"></div>
          <p class="muted jn-hint">여러 개를 한꺼번에 고를 수 있어요. 고르면 바로 올라가고 ${esc(b.by || '담당')} 선생님만 볼 수 있어요. <b>다른 친구의 얼굴이 나온 사진 · 영상은 올리지 마세요.</b></p>`
        : b.drive === false ? '<p class="muted jn-hint">사진 · 영상은 선생님이 구글 드라이브를 연결하면 올릴 수 있어요.</p>' : ''}
        ${e ? fbHtml(e) : ''}
        <div class="dy-row"><button class="btn" data-jn="save">${e ? '고친 내용 저장' : '저장하기'}</button><button class="btn ghost" data-jn="home">취소</button></div></div>`;
  }

  // ── 선생님
  const clsList = (b) => (b.classes.length ? b.classes.map(clsName).join(' · ') : '모든 학생');
  function formHtml() {
    const f = v.form, keys = [...new Set([...B.classes.map((c) => c.key), ...(f.classes ?? [])])].sort(), count = Object.fromEntries(B.classes.map((c) => [c.key, c.n]));
    const grades = [...new Set(keys.map((k) => k[0]))];
    return `<div class="card rs-form jn-form"><h3>${f.id ? '저널 고치기' : '새 프로세스 저널'}</h3>
      <div class="row2"><div><label for="jn_subj">교과</label><input id="jn_subj" list="jn_subjs" maxlength="30" placeholder="예: 미술" value="${esc(f.subject ?? '')}"><datalist id="jn_subjs">${SUBJECTS.map((s) => `<option value="${esc(s)}">`).join('')}</datalist></div>
        <div><label for="jn_title">저널 이름</label><input id="jn_title" maxlength="60" value="${esc(f.title ?? DEF_TITLE)}"></div></div>
      <label for="jn_guide">학생에게 보일 안내 글 <span class="muted">(비워 두어도 됩니다)</span></label>
      <textarea id="jn_guide" maxlength="2000" rows="3" placeholder="예: 이번 단원은 &quot;수채화 번지기&quot;입니다. 재료를 어떻게 썼는지, 어떤 효과를 내려고 했는지 적어 보세요.">${esc(f.guide ?? '')}</textarea>
      <label for="jn_fields">양식의 칸 <span class="muted">(한 줄에 한 칸, 8칸까지)</span></label>
      <textarea id="jn_fields" rows="5">${esc((f.fields ?? DEF_FIELDS).join('\n'))}</textarea>
      <label>대상 반 <span class="muted">(아무 반도 고르지 않으면 모든 학생에게 보입니다. 반은 가입한 학생의 학번으로 나눕니다)</span></label>
      ${keys.length ? grades.map((g) => `<div class="jn-classes"><b>${g}학년</b>${keys.filter((k) => k[0] === g).map((k) => `<label class="check"><input type="checkbox" class="jn-cls" value="${esc(k)}" ${(f.classes ?? []).includes(k) ? 'checked' : ''}> ${Number(k.slice(1)) || k}반 <span class="muted">${count[k] ?? 0}명</span></label>`).join('')}</div>`).join('') : '<p class="muted">아직 가입한 학생이 없어 반을 고를 수 없습니다. 지금은 모든 학생에게 보이는 저널로 만들어집니다.</p>'}
      <label class="check"><input type="checkbox" id="jn_open" ${f.open === false ? '' : 'checked'}> 학생 화면에 보이기</label>
      <div class="dy-row"><button class="btn" data-jn="saveBook">${f.id ? '저장' : '만들기'}</button><button class="btn ghost" data-jn="cancel">취소</button></div></div>`;
  }
  function driveHtml() {
    if (!('drive' in B)) return '<div class="card jn-drive"><h3>사진 · 영상 올리기</h3><p class="muted">서버에 0031_journal_files.sql 과 서버 함수 journal-drive 를 설치하면 학생이 사진 · 영상을 올릴 수 있습니다.</p></div>';
    const d = B.drive;
    return d ? `<div class="card jn-drive"><h3>사진 · 영상 저장 — 내 구글 드라이브 <span class="pill mint">연결됨</span></h3>
        <p><b>${esc(d.email)}</b> 의 드라이브에 저장됩니다. 내가 만든 저널에 학생이 올린 사진 · 영상이 <b>"회현 아고라 프로세스 저널"</b> 폴더 안에 <span class="muted">교과 · 저널 이름 / 반 / 학번 이름</span> 순서로 정리됩니다.</p>
        <div class="dy-row">${d.folder ? `<a class="btn small ghost" href="https://drive.google.com/drive/folders/${esc(d.folder)}" target="_blank" rel="noopener">드라이브 폴더 열기</a>` : ''}<button class="btn small ghost" data-jn="driveOn">다른 계정으로 다시 연결</button><button class="btn small ghost" data-jn="driveOff">연결 끊기</button></div></div>`
      : `<div class="card jn-drive"><h3>사진 · 영상 저장 — 내 구글 드라이브 <span class="pill">연결 안 됨</span></h3>
        <p>구글 드라이브를 연결하면 내가 만든 저널에 학생이 <b>사진 여러 장과 영상</b>을 올릴 수 있고, 그 파일은 선생님의 드라이브에 저장됩니다. 선생님마다 한 번만 연결하면 됩니다.</p>
        <p class="muted">이 사이트는 <b>이 사이트가 만든 파일만</b> 다룰 수 있습니다. 드라이브의 다른 파일은 볼 수 없습니다. 로그인한 계정과 다른 구글 계정의 드라이브를 연결해도 됩니다.</p>
        <div class="dy-row"><button class="btn small" data-jn="driveOn">구글 드라이브 연결</button></div></div>`;
  }
  function tList() {
    const groups = new Map(); for (const b of B.books) { if (!groups.has(b.subject)) groups.set(b.subject, []); groups.get(b.subject).push(b); }
    return `<div class="note">교과마다 프로세스 저널을 만들면, 대상 반 학생이 로그인했을 때 <b>첫 화면 맨 위</b>에 그 저널이 뜹니다. 학생은 양식의 칸에 그날 한 일을 적고, 선생님은 반별로 기록을 보고 피드백을 답니다. 기록은 <b>저널을 만든 선생님과 총 관리자만</b> 볼 수 있습니다.</div>
      ${driveHtml()}
      <div class="dy-row rs-admin"><button class="btn small" data-jn="new">+ 새 프로세스 저널 만들기</button></div>
      ${v.form && !v.form.id ? formHtml() : ''}
      <div class="card"><h2>${me.role === 'admin' ? '프로세스 저널' : '내가 만든 프로세스 저널'}</h2>${[...groups].map(([subj, list]) => `<h3 class="gr-subj">${esc(subj)} <span class="muted">${list.length}개</span></h3>${list.map((b) => `<div class="line gr-item"><div><b>${esc(b.title)}</b> ${b.open ? '<span class="pill mint">학생에게 보임</span>' : '<span class="pill">숨김</span>'}
          ${b.waiting ? `<span class="pill st-수정">피드백 전 ${b.waiting}개</span>` : ''}${b.drive === false ? '<span class="pill">사진 · 영상 꺼짐 (드라이브 연결 안 됨)</span>' : ''}<div class="muted">${esc(clsList(b))} · 쓴 학생 ${b.writers}명 · 기록 ${b.entries}개${b.mine ? '' : ` · ${esc(b.by)}`}</div></div>
          <button class="btn small" data-jn="open" data-id="${b.id}">열기</button></div>`).join('')}`).join('') || '<p class="muted">아직 만든 저널이 없어요.</p>'}</div>`;
  }
  function tBook() {
    const b = bookOf(v.id), all = v.data.students, keys = [...new Set(all.map((s) => clsOf(s.code)))].sort();
    const shown = keys.filter((k) => !v.cls || k === v.cls);
    const tab = (k, label) => `<button class="sg-tab${(v.cls ?? '') === k ? ' on' : ''}" data-jn="cls" data-id="${k}">${label}</button>`;
    return `<button class="btn small ghost" data-jn="home">← 저널 목록으로</button>
      <div class="card"><p class="jn-eyebrow">프로세스 저널 · ${esc(b.subject)}</p><h2>${esc(b.title)}</h2>
        <p class="muted">${esc(clsList(b))} · ${b.open ? '학생에게 보이는 중' : '학생에게 숨김'} · 쓴 학생 ${b.writers}명 · 기록 ${b.entries}개${b.waiting ? ` · 피드백 전 ${b.waiting}개` : ''}</p>
        <div class="dy-row"><button class="btn small ghost" data-jn="edit">교과 · 양식 · 대상 반 고치기</button><button class="btn small ghost" data-jn="toggle">${b.open ? '학생에게 숨기기' : '학생에게 보이기'}</button><button class="btn small danger" data-jn="remove">지우기</button></div>
        <div class="un-door"><div><small>단원 제출 영역 · 사진 · 영상 · 역할 분담 · 피드백 · 관찰 기록</small><b>${unitOf(b.id) ? esc(unitOf(b.id).title) : '아직 만들지 않았어요'}</b></div>
          <button class="btn small" data-jn="unit" data-id="${b.id}">${unitOf(b.id) ? '열기' : '만들기'}</button></div></div>
      ${v.form ? formHtml() : ''}
      ${keys.length > 1 ? `<div class="sg-tabs jn-tabs" role="tablist">${tab('', `모든 반 (${all.length}명)`)}${keys.map((k) => tab(k, `${clsName(k)} (${all.filter((s) => clsOf(s.code) === k).length}명)`)).join('')}</div>` : ''}
      ${shown.map((k) => { const list = all.filter((s) => clsOf(s.code) === k), wrote = list.filter((s) => s.entries).length, wait = list.reduce((n, s) => n + s.waiting, 0);
        return `<div class="card"><h3>${clsName(k)} <span class="muted">쓴 학생 ${wrote} / ${list.length}명${wait ? ` · 피드백 전 기록 ${wait}개` : ''}</span></h3>
          <div class="gr-scroll"><table><thead><tr><th>학번</th><th>이름</th><th>기록</th><th>피드백</th><th></th></tr></thead><tbody>${list.map((s) => `<tr><td>${esc(s.code)}</td><td>${esc(s.name)}</td>
            <td>${s.entries ? `${s.entries}일 · 최근 ${dayLabel(s.last)}` : '<span class="muted">아직 없음</span>'}</td>
            <td>${s.waiting ? `<span class="pill st-수정">피드백 전 ${s.waiting}</span>` : s.entries ? '<span class="pill mint">모두 확인</span>' : ''}</td>
            <td>${s.entries ? `<button class="link" data-jn="student" data-id="${esc(s.id)}">보기</button>` : ''}</td></tr>`).join('')}</tbody></table></div></div>`; }).join('') || '<div class="card"><p class="muted">대상 반에 가입한 학생이 아직 없습니다.</p></div>'}`;
  }
  function tStudent() {
    const b = bookOf(v.id), s = v.data.student, es = v.data.entries;
    return `<button class="btn small ghost" data-jn="backBook">← ${esc(b.subject)} · ${esc(b.title)}</button>
      <div class="card"><h2>${esc(s.code)} ${esc(s.name)}</h2><p class="muted">${clsName(clsOf(s.code))} · 기록 ${es.length}일</p>
        <div class="dy-row"><button class="btn small" data-jn="export">전체 기록 내보내기 (문서 파일)</button></div></div>
      ${es.map((e) => `<div class="card jn-entry"><div class="jn-day"><b>${dayLabel(e.day)}</b> ${e.feedback ? '<span class="pill mint">피드백 함</span>' : '<span class="pill st-수정">피드백 전</span>'}</div>${itemsHtml(e.items)}${filesHtml(e.files, true)}
        <label for="jn_fb_${e.id}">선생님 피드백</label><textarea id="jn_fb_${e.id}" maxlength="2000" rows="3" placeholder="이 날의 기록에 피드백을 적어 주세요. 학생 화면에 바로 보입니다.">${esc(e.feedback)}</textarea>
        <div class="dy-row"><button class="btn small" data-jn="fb" data-id="${e.id}">피드백 저장</button></div></div>`).join('') || '<div class="card"><p class="muted">아직 쓴 기록이 없습니다.</p></div>'}`;
  }

  function draw() {
    if (v.at === 'unit') {      // 단원 제출 영역은 unit.js 가 그린다
      root.innerHTML = `<button class="btn small ghost" data-jn="${B.role === 'student' ? 'home' : 'backBook'}">← ${B.role === 'student' ? '저널 목록으로' : esc(bookOf(v.id)?.title ?? '저널로')}</button><div id="jn-unit"></div><div class="dy-toast" id="jn-toast" role="status"></div>`;
      mountUnit($('jn-unit'), me, v.id, toast); return;
    }
    const html = B.role === 'student' ? (v.at === 'write' ? sWrite() : sList()) : v.at === 'book' ? tBook() : v.at === 'student' ? tStudent() : tList();
    root.innerHTML = html + '<div class="dy-toast" id="jn-toast" role="status"></div>';
    hydrate();
  }
  const readForm = () => ({ id: v.form.id, subject: $('jn_subj').value, title: $('jn_title').value, guide: $('jn_guide').value, fields: $('jn_fields').value.split('\n'),
    classes: [...root.querySelectorAll('.jn-cls:checked')].map((x) => x.value), open: $('jn_open').checked });

  const acts = {
    home: () => { v = { at: 'list' }; draw(); scrollTo(0, 0); },
    hist: (id) => { hist = hist === id ? null : id; draw(); },
    write: (id, el) => { v = { at: 'write', book: id, day: el.dataset.day || B.today }; draw(); scrollTo(0, 0); },
    view: (id) => view(id),
    delFile: (id) => { const f = fileOf(id); if (f && sure(`'${f.name}' 파일을 지울까요?\n되돌릴 수 없습니다.`)) act(() => jn.removeFile(me, id), '파일을 지웠어요'); },
    driveOn: () => act(() => jn.driveOn(me)).then(() => { if (B.drive && !busy) toast('구글 드라이브를 연결했어요 (연습 모드에서는 실제로 연결되지 않습니다)'); }),
    driveOff: () => { if (sure('구글 드라이브 연결을 끊을까요?\n이미 올라온 파일은 드라이브에 남지만, 다시 연결하기 전까지 학생이 사진 · 영상을 올리거나 열 수 없습니다.')) act(() => jn.driveOff(me), '연결을 끊었어요'); },
    save: () => { const texts = [...root.querySelectorAll('.jn-t')].map((x) => x.value), book = v.book; act(async () => { await jn.write(me, book, v.day, texts); hist = book; v = { at: 'list' }; }, '기록을 저장했어요. 선생님이 볼 수 있어요').then(() => scrollTo(0, 0)); },
    new: () => { v.form = v.form && !v.form.id ? null : {}; draw(); root.querySelector('.jn-form')?.scrollIntoView({ behavior: 'smooth' }); },
    edit: () => { v.form = v.form ? null : { ...bookOf(v.id) }; draw(); root.querySelector('.jn-form')?.scrollIntoView({ behavior: 'smooth' }); },
    cancel: () => { v.form = null; draw(); },
    saveBook: () => { const p = readForm(); act(async () => { const id = await jn.saveBook(me, p); v = { at: 'book', id: p.id ?? id }; }, p.id ? '저널을 고쳤어요' : '저널을 만들었어요. 대상 반 학생의 첫 화면에 뜹니다'); },
    open: (id) => act(async () => { v = { at: 'book', id }; }),
    unit: (id) => { v = { at: 'unit', id }; draw(); scrollTo(0, 0); },
    cls: (id) => { v.cls = id || null; draw(); },
    toggle: () => { const b = bookOf(v.id); act(() => jn.saveBook(me, { ...b, open: !b.open }), b.open ? '학생에게 숨겼어요' : '학생에게 보이게 했어요'); },
    remove: () => { const b = bookOf(v.id); if (sure(`'${b.subject} · ${b.title}' 저널을 지울까요?\n학생이 쓴 기록 ${b.entries}개와 피드백이 모두 지워지고 되돌릴 수 없습니다.`)) act(async () => { await jn.removeBook(me, b.id); v = { at: 'list' }; }, '지웠어요'); },
    student: (sid) => act(async () => { v = { at: 'student', id: v.id, sid }; }).then(() => scrollTo(0, 0)),
    backBook: () => act(async () => { v = { at: 'book', id: v.id }; }),
    fb: (id) => { const text = $('jn_fb_' + id).value; act(() => jn.feedback(me, id, text), text.trim() ? '피드백을 남겼어요. 학생 화면에 바로 보입니다' : '피드백을 지웠어요'); },
    // 학생 한 명의 전체 기록을 워드 · 한글에서 열리는 문서 파일로 내려받는다 (서버에는 아무것도 남기지 않는다)
    export: () => {
      const b = bookOf(v.id), s = v.data.student, es = [...v.data.entries].reverse();
      const body = es.map((e) => `<h2>${dayLabel(e.day)}</h2>${e.items.filter((x) => x.text).map((x) => `<h3>${esc(x.label)}</h3><p>${esc(x.text).replace(/\n/g, '<br>')}</p>`).join('')}${e.files?.length ? `<h3>사진 · 영상 (${e.files.length}개 · 구글 드라이브에 있음)</h3><p>${e.files.map((f) => esc(f.name)).join('<br>')}</p>` : ''}${e.feedback ? `<h3>선생님 피드백</h3><p>${esc(e.feedback).replace(/\n/g, '<br>')}</p>` : ''}`).join('<hr>');
      const html = `<html><head><meta charset="utf-8"><title>${esc(b.title)}</title></head><body><h1>${esc(b.subject)} 프로세스 저널 · ${esc(b.title)}</h1><p>${esc(s.code)} ${esc(s.name)} · 기록 ${es.length}일</p>${body}</body></html>`;
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿', html], { type: 'application/msword' })); a.download = `${b.subject}_프로세스저널_${s.code}_${s.name}.doc`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      toast('문서 파일을 내려받았어요. 학생 개인 기록이니 안전한 곳에만 보관해 주세요');
    },
  };
  root.onclick = (e) => { const el = e.target.closest('[data-jn]'); if (el) acts[el.dataset.jn](el.dataset.id, el); };
  root.onchange = (e) => {
    if (e.target.id === 'jn_day' && e.target.value && v.at === 'write') { v.day = e.target.value; v.texts = null; draw(); }
    if (e.target.id === 'jn_pick') uploadAll([...e.target.files]);
  };
  // 쓰던 글을 기억해 둔다 (사진을 올린 뒤 화면을 다시 그려도 남도록)
  root.oninput = (e) => { if (e.target.classList?.contains('jn-t') && v.at === 'write') v.texts = [...root.querySelectorAll('.jn-t')].map((x) => x.value); };
  draw();
  if (hello) toast(hello);
}
