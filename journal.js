// 프로세스 저널 ("훌륭한 실패") — IB 학습자상 '도전하는 사람'에 바탕을 둔다. 수업 아틀리에의 저널을 아고라에 같은 방식으로 옮긴 것
//   학생  : 로그인하면 첫 화면 맨 위에 교과별 저널 카드가 뜬다 → 양식의 칸에 그날 한 일을 적어 저장 → 선생님 피드백을 본다
//   선생님: 교과마다 저널을 만든다(교과 · 안내 글 · 양식의 칸 · 대상 반) → 반별로 학생 기록을 보고 피드백을 단다 → 학생별로 문서 파일로 내보낸다
//   기록은 그 저널을 만든 선생님과 총 관리자만 볼 수 있다. AI 와 대화하며 쓰는 방식은 넣지 않았다
import { jn, shift, clsOf, clsName, DEF_FIELDS, DEF_TITLE } from './journal-api.js';
import { SUBJECTS } from './notice-api.js';
import { sure } from './ask.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dayLabel = (d) => { const [y, m, dd] = String(d).split('-').map(Number); return `${y}년 ${m}월 ${dd}일`; };
const itemsHtml = (items) => `<dl class="jn-items">${items.filter((x) => x.text).map((x) => `<dt>${esc(x.label)}</dt><dd>${esc(x.text)}</dd>`).join('')}</dl>`;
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
  let v = { at: 'list' };   // 학생: list | write { book, day }   선생님: list | book { id, data, cls } | student { id, sid, data }  (+ form: 고치는 저널 또는 {})
  let hist = null;          // 학생: 지난 기록을 펼친 저널 id
  const $ = (id) => root.querySelector('#' + id);
  const toast = (m) => { const t = $('jn-toast'); if (!t) return; t.textContent = String(m?.message ?? m); t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => (t.style.display = 'none'), 4000); };
  const load = async () => {
    B = await jn.boot(me);
    if (v.at === 'book' || v.at === 'student') { if (!B.books.some((b) => b.id === v.id)) v = { at: 'list' }; else v.data = v.at === 'book' ? await jn.book(me, v.id) : await jn.student(me, v.id, v.sid); }
  };
  const act = async (work, done) => { if (busy) return; busy = true; try { await work(); await load(); draw(); if (done) toast(done); } catch (e) { toast(e); } finally { busy = false; } };
  const bookOf = (id) => B.books.find((b) => b.id === id);

  root.innerHTML = '<div class="card">불러오는 중…</div>';
  try { await load(); }
  catch (e) { root.innerHTML = `<div class="card"><h2>프로세스 저널을 열 수 없어요</h2><p>${esc(e.message ?? e)}</p><p class="muted">서버에 0030_journal.sql 을 아직 실행하지 않았다면 먼저 실행해 주세요.</p></div>`; return; }
  // 첫 화면의 카드를 눌러 들어왔으면 그 저널의 오늘 쓰기 화면을 바로 연다
  const jump = sessionStorage.getItem('jn_open'); sessionStorage.removeItem('jn_open');
  if (jump && B.role === 'student' && bookOf(jump)?.can) v = { at: 'write', book: jump, day: B.today };

  // ── 학생
  const entryHtml = (b, e) => `<div class="jn-entry"><div class="jn-day"><b>${dayLabel(e.day)}</b>
      ${b.can && e.day >= shift(B.today, -14) ? `<button class="link" data-jn="write" data-id="${b.id}" data-day="${e.day}">고쳐 쓰기</button>` : ''}</div>${itemsHtml(e.items)}${fbHtml(e)}</div>`;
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
        ${b.fields.map((label, i) => `<label for="jn_t${i}">${esc(label)}</label><textarea id="jn_t${i}" class="jn-t" maxlength="2000" rows="4">${esc(e?.items.find((x) => x.label === label)?.text ?? '')}</textarea>`).join('')}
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
  function tList() {
    const groups = new Map(); for (const b of B.books) { if (!groups.has(b.subject)) groups.set(b.subject, []); groups.get(b.subject).push(b); }
    return `<div class="note">교과마다 프로세스 저널을 만들면, 대상 반 학생이 로그인했을 때 <b>첫 화면 맨 위</b>에 그 저널이 뜹니다. 학생은 양식의 칸에 그날 한 일을 적고, 선생님은 반별로 기록을 보고 피드백을 답니다. 기록은 <b>저널을 만든 선생님과 총 관리자만</b> 볼 수 있습니다.</div>
      <div class="dy-row rs-admin"><button class="btn small" data-jn="new">+ 새 프로세스 저널 만들기</button></div>
      ${v.form && !v.form.id ? formHtml() : ''}
      <div class="card"><h2>${me.role === 'admin' ? '프로세스 저널' : '내가 만든 프로세스 저널'}</h2>${[...groups].map(([subj, list]) => `<h3 class="gr-subj">${esc(subj)} <span class="muted">${list.length}개</span></h3>${list.map((b) => `<div class="line gr-item"><div><b>${esc(b.title)}</b> ${b.open ? '<span class="pill mint">학생에게 보임</span>' : '<span class="pill">숨김</span>'}
          ${b.waiting ? `<span class="pill st-수정">피드백 전 ${b.waiting}개</span>` : ''}<div class="muted">${esc(clsList(b))} · 쓴 학생 ${b.writers}명 · 기록 ${b.entries}개${b.mine ? '' : ` · ${esc(b.by)}`}</div></div>
          <button class="btn small" data-jn="open" data-id="${b.id}">열기</button></div>`).join('')}`).join('') || '<p class="muted">아직 만든 저널이 없어요.</p>'}</div>`;
  }
  function tBook() {
    const b = bookOf(v.id), all = v.data.students, keys = [...new Set(all.map((s) => clsOf(s.code)))].sort();
    const shown = keys.filter((k) => !v.cls || k === v.cls);
    const tab = (k, label) => `<button class="sg-tab${(v.cls ?? '') === k ? ' on' : ''}" data-jn="cls" data-id="${k}">${label}</button>`;
    return `<button class="btn small ghost" data-jn="home">← 저널 목록으로</button>
      <div class="card"><p class="jn-eyebrow">프로세스 저널 · ${esc(b.subject)}</p><h2>${esc(b.title)}</h2>
        <p class="muted">${esc(clsList(b))} · ${b.open ? '학생에게 보이는 중' : '학생에게 숨김'} · 쓴 학생 ${b.writers}명 · 기록 ${b.entries}개${b.waiting ? ` · 피드백 전 ${b.waiting}개` : ''}</p>
        <div class="dy-row"><button class="btn small ghost" data-jn="edit">교과 · 양식 · 대상 반 고치기</button><button class="btn small ghost" data-jn="toggle">${b.open ? '학생에게 숨기기' : '학생에게 보이기'}</button><button class="btn small danger" data-jn="remove">지우기</button></div></div>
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
      ${es.map((e) => `<div class="card jn-entry"><div class="jn-day"><b>${dayLabel(e.day)}</b> ${e.feedback ? '<span class="pill mint">피드백 함</span>' : '<span class="pill st-수정">피드백 전</span>'}</div>${itemsHtml(e.items)}
        <label for="jn_fb_${e.id}">선생님 피드백</label><textarea id="jn_fb_${e.id}" maxlength="2000" rows="3" placeholder="이 날의 기록에 피드백을 적어 주세요. 학생 화면에 바로 보입니다.">${esc(e.feedback)}</textarea>
        <div class="dy-row"><button class="btn small" data-jn="fb" data-id="${e.id}">피드백 저장</button></div></div>`).join('') || '<div class="card"><p class="muted">아직 쓴 기록이 없습니다.</p></div>'}`;
  }

  function draw() {
    const html = B.role === 'student' ? (v.at === 'write' ? sWrite() : sList()) : v.at === 'book' ? tBook() : v.at === 'student' ? tStudent() : tList();
    root.innerHTML = html + '<div class="dy-toast" id="jn-toast" role="status"></div>';
  }
  const readForm = () => ({ id: v.form.id, subject: $('jn_subj').value, title: $('jn_title').value, guide: $('jn_guide').value, fields: $('jn_fields').value.split('\n'),
    classes: [...root.querySelectorAll('.jn-cls:checked')].map((x) => x.value), open: $('jn_open').checked });

  const acts = {
    home: () => { v = { at: 'list' }; draw(); scrollTo(0, 0); },
    hist: (id) => { hist = hist === id ? null : id; draw(); },
    write: (id, el) => { v = { at: 'write', book: id, day: el.dataset.day || B.today }; draw(); scrollTo(0, 0); },
    save: () => { const texts = [...root.querySelectorAll('.jn-t')].map((x) => x.value), book = v.book; act(async () => { await jn.write(me, book, v.day, texts); hist = book; v = { at: 'list' }; }, '기록을 저장했어요. 선생님이 볼 수 있어요').then(() => scrollTo(0, 0)); },
    new: () => { v.form = v.form && !v.form.id ? null : {}; draw(); root.querySelector('.jn-form')?.scrollIntoView({ behavior: 'smooth' }); },
    edit: () => { v.form = v.form ? null : { ...bookOf(v.id) }; draw(); root.querySelector('.jn-form')?.scrollIntoView({ behavior: 'smooth' }); },
    cancel: () => { v.form = null; draw(); },
    saveBook: () => { const p = readForm(); act(async () => { const id = await jn.saveBook(me, p); v = { at: 'book', id: p.id ?? id }; }, p.id ? '저널을 고쳤어요' : '저널을 만들었어요. 대상 반 학생의 첫 화면에 뜹니다'); },
    open: (id) => act(async () => { v = { at: 'book', id }; }),
    cls: (id) => { v.cls = id || null; draw(); },
    toggle: () => { const b = bookOf(v.id); act(() => jn.saveBook(me, { ...b, open: !b.open }), b.open ? '학생에게 숨겼어요' : '학생에게 보이게 했어요'); },
    remove: () => { const b = bookOf(v.id); if (sure(`'${b.subject} · ${b.title}' 저널을 지울까요?\n학생이 쓴 기록 ${b.entries}개와 피드백이 모두 지워지고 되돌릴 수 없습니다.`)) act(async () => { await jn.removeBook(me, b.id); v = { at: 'list' }; }, '지웠어요'); },
    student: (sid) => act(async () => { v = { at: 'student', id: v.id, sid }; }).then(() => scrollTo(0, 0)),
    backBook: () => act(async () => { v = { at: 'book', id: v.id }; }),
    fb: (id) => { const text = $('jn_fb_' + id).value; act(() => jn.feedback(me, id, text), text.trim() ? '피드백을 남겼어요. 학생 화면에 바로 보입니다' : '피드백을 지웠어요'); },
    // 학생 한 명의 전체 기록을 워드 · 한글에서 열리는 문서 파일로 내려받는다 (서버에는 아무것도 남기지 않는다)
    export: () => {
      const b = bookOf(v.id), s = v.data.student, es = [...v.data.entries].reverse();
      const body = es.map((e) => `<h2>${dayLabel(e.day)}</h2>${e.items.filter((x) => x.text).map((x) => `<h3>${esc(x.label)}</h3><p>${esc(x.text).replace(/\n/g, '<br>')}</p>`).join('')}${e.feedback ? `<h3>선생님 피드백</h3><p>${esc(e.feedback).replace(/\n/g, '<br>')}</p>` : ''}`).join('<hr>');
      const html = `<html><head><meta charset="utf-8"><title>${esc(b.title)}</title></head><body><h1>${esc(b.subject)} 프로세스 저널 · ${esc(b.title)}</h1><p>${esc(s.code)} ${esc(s.name)} · 기록 ${es.length}일</p>${body}</body></html>`;
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿', html], { type: 'application/msword' })); a.download = `${b.subject}_프로세스저널_${s.code}_${s.name}.doc`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      toast('문서 파일을 내려받았어요. 학생 개인 기록이니 안전한 곳에만 보관해 주세요');
    },
  };
  root.onclick = (e) => { const el = e.target.closest('[data-jn]'); if (el) acts[el.dataset.jn](el.dataset.id, el); };
  root.onchange = (e) => { if (e.target.id === 'jn_day' && e.target.value && v.at === 'write') { v.day = e.target.value; draw(); } };
  draw();
}
