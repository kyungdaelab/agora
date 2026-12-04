// 온라인 교무실(자료실) — 학사 · 업무 자료와 IB 자료로 가는 링크 모음 (선생님 전용)
//   선생님: 묶음을 골라 링크를 연다. "개인정보" 표시가 있는 자료는 누를 때 서버가 주소를 주고 열람 기록을 남긴다
//   관리자: "고치기"를 켜면 묶음 · 링크를 넣고 고치고 지울 수 있고, 열람 기록을 볼 수 있다
import { rs } from './files-api.js';
import { sure } from './ask.js';
import { mountCerts } from './certs.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (id) => document.getElementById(id);
const CERT = 'cert';   // 묶음 줄 맨 끝의 "이수증 제출" 칸 (certs.js 가 그린다)
const bySort = (a, b) => a.sort - b.sort || a.title.localeCompare(b.title, 'ko');

export async function mountFiles(root, me) {
  let B, top = null, sub = null, editing = false, form = null;   // form: 지금 열려 있는 입력 칸 { kind: 'link' | 'page', … }
  const toast = (m) => { const t = $('rs-toast'); if (!t) return; t.textContent = String(m?.message ?? m); t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => (t.style.display = 'none'), 3000); };
  const act = async (work, done) => { try { await work(); form = null; B = await rs.boot(me); draw(); if (done) toast(done); } catch (e) { toast(e); } };

  root.innerHTML = '<div class="card">불러오는 중…</div>';
  try { B = await rs.boot(me); }
  catch (e) { root.innerHTML = `<div class="card"><h2>들어올 수 없어요</h2><p>${esc(e.message ?? e)}</p></div>`; return; }

  const kids = (id) => B.pages.filter((p) => (p.parent ?? null) === id).sort(bySort);
  const page = (id) => B.pages.find((p) => p.id === id);
  const link = (id) => B.links.find((l) => l.id === id);

  function draw() {
    const tops = kids(null);
    const nav = `<nav class="dy-nav rs-top">${tops.map((p) => `<button data-top="${p.id}" class="${p.id === top ? 'on' : ''}">${esc(p.title)}</button>`).join('')}<button data-top="${CERT}" class="${top === CERT ? 'on' : ''}">이수증 제출</button></nav>`;
    if (top === CERT) { $('rs-main').innerHTML = nav + '<div id="rs-cert"></div>'; return mountCerts($('rs-cert'), me); }
    if (!page(top)) top = tops[0]?.id ?? null;
    const subs = top ? kids(top) : [];
    if (!subs.some((p) => p.id === sub)) sub = null;
    const own = B.links.filter((l) => l.page === top);
    if (!sub && !own.length && subs.length) sub = subs[0].id;      // 맨 위 묶음에 링크가 없으면 첫 작은 묶음을 편다
    const cur = sub ?? top, links = B.links.filter((l) => l.page === cur).sort(bySort);

    // 같은 제목끼리 한 카드
    const groups = [];
    for (const l of links) { let g = groups.find((x) => x.h === l.heading); if (!g) groups.push(g = { h: l.heading, items: [] }); g.items.push(l); }
    const item = (l) => `<div class="line rs-item">
        ${l.private ? `<button class="link rs-link" data-act="open" data-id="${l.id}">${esc(l.title)}</button> <span class="pill st-수정">개인정보</span>`
          : `<a class="link rs-link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.title)}</a>`}
        ${editing ? `<span class="rs-tools"><button class="btn small ghost" data-act="editLink" data-id="${l.id}">고치기</button><button class="btn small danger" data-act="delLink" data-id="${l.id}">지우기</button></span>` : ''}
        ${l.embed && !l.private ? `<iframe class="rs-embed" src="${esc(l.url)}" title="${esc(l.title)}" loading="lazy" referrerpolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-popups"></iframe>` : ''}
      </div>`;
    const body = groups.map((g) => `<div class="card">${g.h ? `<h3>${esc(g.h)}</h3>` : ''}${g.items.map(item).join('')}</div>`).join('')
      || `<div class="card muted">${top ? '이 묶음에는 아직 자료가 없어요' : '아직 자료가 없어요. 관리자가 "고치기"에서 묶음과 링크를 넣을 수 있습니다'}</div>`;

    const tools = B.canEdit ? `<div class="dy-row rs-admin">
        <button class="btn small ${editing ? '' : 'ghost'}" data-act="toggle">${editing ? '고치기 끝내기' : '고치기'}</button>
        ${B.canLog ?? B.canEdit ? '<button class="btn small ghost" data-act="log">열람 기록</button>' : ''}
        ${editing ? `<button class="btn small ghost" data-act="newLink">링크 넣기</button><button class="btn small ghost" data-act="newTop">큰 묶음 넣기</button>
          ${top ? '<button class="btn small ghost" data-act="newSub">작은 묶음 넣기</button>' : ''}
          ${cur ? `<button class="btn small ghost" data-act="editPage">'${esc(page(cur).title)}' 이름 고치기</button><button class="btn small danger" data-act="delPage">'${esc(page(cur).title)}' 지우기</button>` : ''}` : ''}
      </div>` : '';

    $('rs-main').innerHTML = `
      <div class="note">선생님만 볼 수 있는 방입니다. <b>개인정보</b> 표시가 있는 자료는 열 때마다 누가 열었는지 기록됩니다. 화면을 찍거나 주소를 밖으로 옮기지 말아 주세요.</div>
      ${tools}${formHtml()}
      ${nav}
      ${subs.length ? `<nav class="dy-nav rs-sub">${own.length ? `<button data-sub="" class="${sub ? '' : 'on'}">전체</button>` : ''}${subs.map((p) => `<button data-sub="${p.id}" class="${p.id === sub ? 'on' : ''}">${esc(p.title)}</button>`).join('')}</nav>` : ''}
      ${body}`;
  }

  function formHtml() {
    if (!form) return '';
    if (form.kind === 'page') return `<div class="card rs-form"><h3>${form.id ? '묶음 이름 고치기' : form.parent ? '작은 묶음 넣기' : '큰 묶음 넣기'}</h3>
      <div class="row2"><div><label for="rs_title">이름</label><input id="rs_title" maxlength="40" value="${esc(form.title)}"></div>
      <div><label for="rs_sort">순서 (작은 수가 앞)</label><input id="rs_sort" type="number" value="${form.sort ?? 0}"></div></div>
      <div class="dy-row"><button class="btn" data-act="savePage">저장</button><button class="btn ghost" data-act="cancel">취소</button></div></div>`;
    return `<div class="card rs-form"><h3>${form.id ? '링크 고치기' : '링크 넣기'}</h3>
      <label for="rs_title">이름</label><input id="rs_title" maxlength="80" value="${esc(form.title)}">
      <label for="rs_url">주소 (https:// 로 시작)${form.id && form.private ? ' — 그대로 두려면 비워 두세요' : ''}</label><input id="rs_url" maxlength="600" value="${esc(form.url)}" placeholder="https://">
      <div class="row2"><div><label for="rs_heading">제목 (같은 제목끼리 묶여 보입니다. 비워도 됩니다)</label><input id="rs_heading" maxlength="60" value="${esc(form.heading)}"></div>
      <div><label for="rs_sort">순서 (작은 수가 앞)</label><input id="rs_sort" type="number" value="${form.sort ?? 0}"></div></div>
      <div class="chk gap"><label><input type="checkbox" id="rs_private" ${form.private ? 'checked' : ''}> 개인정보가 든 자료 (열 때마다 기록)</label>
        <label><input type="checkbox" id="rs_embed" ${form.embed ? 'checked' : ''}> 화면에 끼워 보여 주기 (구글 문서 · 시트)</label></div>
      <div class="dy-row"><button class="btn" data-act="saveLink">저장</button><button class="btn ghost" data-act="cancel">취소</button></div></div>`;
  }

  const acts = {
    toggle: () => { editing = !editing; form = null; draw(); },
    cancel: () => { form = null; draw(); },
    // 개인정보 링크: 창을 먼저 열어 두고(브라우저가 막지 않게) 서버가 준 주소로 보낸다
    open: async (id) => {
      const w = window.open('', '_blank');
      try { const url = await rs.open(me, id); if (w) { w.opener = null; w.location.replace(url); } else location.href = url; }
      catch (e) { w?.close(); toast(e); }
    },
    newLink: () => { const cur = sub ?? top; if (!cur) return toast('먼저 묶음을 만들어 주세요'); form = { kind: 'link', page: cur, title: '', url: '', heading: '', sort: 0 }; draw(); },
    editLink: (id) => { form = { kind: 'link', ...link(id), url: link(id).url ?? '' }; draw(); },
    delLink: (id) => { if (sure(`'${link(id).title}' 링크를 지울까요?\n드라이브의 파일은 지워지지 않습니다.`)) act(() => rs.deleteLink(me, id), '지웠어요'); },
    saveLink: async () => {
      const p = { id: form.id, page: form.page, title: $('rs_title').value.trim(), url: $('rs_url').value.trim(), heading: $('rs_heading').value.trim(),
        sort: Number($('rs_sort').value) || 0, private: $('rs_private').checked, embed: $('rs_embed').checked };
      if (!p.title) return toast('이름을 적어 주세요');
      try { if (!p.url && form.id && form.private) p.url = await rs.open(me, form.id); } catch (e) { return toast(e); }   // 주소를 비워 두면 전의 주소 그대로
      act(() => rs.saveLink(me, p), '저장했어요');
    },
    newTop: () => { form = { kind: 'page', parent: null, title: '', sort: kids(null).length }; draw(); },
    newSub: () => { form = { kind: 'page', parent: top, title: '', sort: kids(top).length }; draw(); },
    editPage: () => { form = { kind: 'page', ...page(sub ?? top) }; draw(); },
    savePage: () => { const title = $('rs_title').value.trim(); if (!title) return toast('이름을 적어 주세요'); act(() => rs.savePage(me, { id: form.id, parent: form.parent, title, sort: Number($('rs_sort').value) || 0 }), '저장했어요'); },
    delPage: () => {
      const p = page(sub ?? top), ids = [p.id, ...kids(p.id).map((x) => x.id)], n = B.links.filter((l) => ids.includes(l.page)).length;
      if (sure(`'${p.title}' 묶음을 지울까요?\n안에 든 링크 ${n}개도 함께 지워지고 되돌릴 수 없습니다. (드라이브의 파일은 지워지지 않습니다)`)) act(() => rs.deletePage(me, p.id), '지웠어요');
    },
    log: async () => {
      try {
        const rows = await rs.logList(me);
        $('rs-main').innerHTML = `<div class="dy-row rs-admin"><button class="btn small ghost" data-act="cancel">← 온라인 교무실로</button></div>
          <div class="card"><h2>개인정보 자료 열람 기록</h2><p class="muted">최근 200건까지 보입니다.</p>
          <div class="scroll"><table><tr><th>때</th><th>누가</th><th>자료</th></tr>${rows.map((r) => `<tr><td class="nowrap">${esc(r.at)}</td><td>${esc(r.name)} <span class="muted">${esc(r.email)}</span></td><td>${esc(r.title)}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">아직 기록이 없어요</td></tr>'}</table></div></div>`;
      } catch (e) { toast(e); }
    },
  };

  root.innerHTML = '<div id="rs-main"></div><div class="dy-toast" id="rs-toast" role="status"></div>';
  root.onclick = (e) => {
    const t = e.target.closest('[data-top]'); if (t) { top = t.dataset.top; sub = null; form = null; return draw(); }
    const s = e.target.closest('[data-sub]'); if (s) { sub = s.dataset.sub || null; form = null; return draw(); }
    const el = e.target.closest('[data-act]'); if (el) acts[el.dataset.act](el.dataset.id);
  };
  draw();
}
