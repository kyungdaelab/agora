// 교원 이수증 제출 — 온라인 교무실 방의 "이수증 제출" 칸 (files.js 가 불러 쓴다)
//   선생님: 목록의 이수증마다 PDF · 사진 파일을 올리고, 자기가 낸 파일을 다시 받거나 지운다
//   이수증관리자 · 총 관리자: "목록 관리"에서 내야 할 이수증을 넣고 고치고 지우고,
//                            "제출 현황"에서 누가 냈는지 보고 파일을 하나씩 또는 한꺼번에(zip) 받는다
import { ct, MAX_FILES } from './certs-api.js';
import { zip, makeXlsx } from './xlsx.js';
import { sure } from './ask.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const size = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(n / 1024)) + 'KB');
const safe = (s) => String(s).replace(/[\\/:*?"<>|]/g, '_').trim() || '이름없음';
const ext = (name) => (/\.([a-z0-9]{1,5})$/i.exec(name)?.[1] ?? 'pdf').toLowerCase();
const day = (d) => { const [, m, dd] = /^\d+-(\d+)-(\d+)/.exec(d ?? '') ?? []; return m ? `${+m}월 ${+dd}일까지` : ''; };
function saveBlob(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }

export async function mountCerts(root, me) {
  let B, view = 'mine', cur = null, form = null, busy = false;
  const $ = (id) => root.querySelector('#' + id);
  const toast = (m, keep) => { const t = $('ct-toast'); if (!t) return; t.textContent = String(m?.message ?? m); t.style.display = 'block'; clearTimeout(toast.t); if (!keep) toast.t = setTimeout(() => (t.style.display = 'none'), 3500); };
  const act = async (work, done) => { if (busy) return; busy = true; try { await work(); form = null; B = await ct.boot(me); draw(); if (done) toast(done); } catch (e) { try { B = await ct.boot(me); draw(); } catch {} toast(e); } finally { busy = false; } };

  root.innerHTML = '<div class="card">불러오는 중…</div>';
  try { B = await ct.boot(me); }
  catch (e) { root.innerHTML = `<div class="card"><h2>이수증 제출을 열 수 없어요</h2><p>${esc(e.message ?? e)}</p><p class="muted">서버에 0010_certs.sql 을 아직 실행하지 않았다면 먼저 실행해 주세요.</p></div>`; return; }

  const item = (id) => B.items.find((x) => x.id === id);
  const all = () => B.files ?? B.mine;
  const fileRow = (f, who) => `<div class="line rs-item">
      <button class="link rs-link" data-ct="get" data-id="${f.id}">${esc(f.name)}</button>
      <span class="muted">${size(f.size)} · ${esc(f.at)}</span>
      <span class="rs-tools"><button class="btn small danger" data-ct="del" data-id="${f.id}">${who ? '돌려보내기(지우기)' : '지우기'}</button></span></div>`;

  function mineHtml() {
    if (!B.items.length) return `<div class="card muted">아직 내야 할 이수증이 없어요.${B.canManage ? ' "목록 관리"에서 넣을 수 있습니다.' : ''}</div>`;
    const left = B.items.filter((i) => !B.mine.some((f) => f.item === i.id)).length;
    return `<div class="note ${left ? '' : 'mint'}">${left ? `내야 할 이수증 ${B.items.length}개 가운데 <b>${left}개</b>가 남았어요.` : '이수증을 모두 냈어요.'}
        PDF 나 사진(JPG · PNG) 파일을 올릴 수 있고, 파일 하나는 5MB 까지입니다.</div>`
      + B.items.map((i) => {
        const mine = B.mine.filter((f) => f.item === i.id);
        return `<div class="card"><h3>${esc(i.title)} <span class="pill ${mine.length ? 'mint' : ''}">${mine.length ? '제출함' : '미제출'}</span></h3>
          ${i.due || i.note ? `<p class="muted">${esc([day(i.due), i.note].filter(Boolean).join(' · '))}</p>` : ''}
          ${mine.map((f) => fileRow(f)).join('')}
          <div class="dy-row">${mine.length >= MAX_FILES ? `<span class="muted">파일은 ${MAX_FILES}개까지 올릴 수 있어요</span>`
            : `<label class="btn small ${mine.length ? 'ghost' : ''} ct-pick">${mine.length ? '파일 더 올리기' : '이수증 올리기'}<input type="file" data-item="${i.id}" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" multiple hidden></label>`}</div></div>`;
      }).join('');
  }

  function statusHtml() {
    if (!B.items.length) return '<div class="card muted">아직 내야 할 이수증이 없어요. "목록 관리"에서 먼저 넣어 주세요.</div>';
    if (!item(cur)) cur = B.items[0].id;
    const files = B.files.filter((f) => f.item === cur), done = B.staff.filter((t) => files.some((f) => f.user === t.id)).length;
    const count = (id) => new Set(B.files.filter((f) => f.item === id).map((f) => f.user)).size;
    return `<nav class="dy-nav rs-sub">${B.items.map((i) => `<button data-ct="pick" data-id="${i.id}" class="${i.id === cur ? 'on' : ''}">${esc(i.title)} ${count(i.id)}/${B.staff.length}</button>`).join('')}</nav>
      <div class="card"><h3>${esc(item(cur).title)} <span class="pill ${done === B.staff.length ? 'mint' : ''}">제출 ${done}명 / 전체 ${B.staff.length}명</span></h3>
        <p class="muted">파일 이름을 누르면 그 파일을 받습니다. 잘못 낸 파일은 "돌려보내기(지우기)"로 지우고 다시 내 달라고 알려 주세요.</p>
        <div class="dy-row"><button class="btn small" data-ct="zip" ${files.length ? '' : 'disabled'}>이 이수증 파일 모두 받기 (zip)</button>
          <button class="btn small ghost" data-ct="zipAll" ${B.files.length ? '' : 'disabled'}>모든 이수증 한꺼번에 받기 (zip)</button>
          <button class="btn small ghost" data-ct="excel">제출 현황 엑셀로 받기</button></div>
        ${B.staff.map((t) => { const fs = files.filter((f) => f.user === t.id); return `<div class="line"><b>${esc(t.name)}</b>${t.duty ? ` <span class="muted">${esc(t.duty)}</span>` : ''}
          <span class="pill ${fs.length ? 'mint' : 'gray'}">${fs.length ? '제출함' : '미제출'}</span>${fs.map((f) => fileRow(f, true)).join('')}</div>`; }).join('')}</div>`;
  }

  function manageHtml() {
    const f = form;
    return `<div class="note">여기에 넣은 이수증이 모든 선생님의 "내 제출"에 보입니다. 이수증을 지우면 선생님들이 낸 파일도 함께 지워집니다.</div>
      ${f ? `<div class="card rs-form"><h3>${f.id ? '이수증 고치기' : '이수증 넣기'}</h3>
        <label for="ct_title">이수증 이름</label><input id="ct_title" maxlength="80" value="${esc(f.title)}" placeholder="예: 청렴 교육">
        <label for="ct_note">안내 (비워도 됩니다)</label><input id="ct_note" maxlength="300" value="${esc(f.note)}" placeholder="예: 2시간 이상, 이수 기간 3월 ~ 11월">
        <div class="row2"><div><label for="ct_due">마감일 (비워도 됩니다)</label><input id="ct_due" type="date" value="${esc(f.due ?? '')}"></div>
        <div><label for="ct_sort">순서 (작은 수가 앞)</label><input id="ct_sort" type="number" value="${f.sort ?? 0}"></div></div>
        <div class="dy-row"><button class="btn" data-ct="save">저장</button><button class="btn ghost" data-ct="cancel">취소</button></div></div>`
        : '<div class="dy-row rs-admin"><button class="btn small" data-ct="new">이수증 넣기</button></div>'}
      <div class="card">${B.items.map((i) => `<div class="line rs-item"><b>${esc(i.title)}</b> <span class="muted">${esc([day(i.due), i.note].filter(Boolean).join(' · '))}</span>
        <span class="rs-tools"><button class="btn small ghost" data-ct="edit" data-id="${i.id}">고치기</button><button class="btn small danger" data-ct="delItem" data-id="${i.id}">지우기</button></span></div>`).join('')
        || '<span class="muted">아직 넣은 이수증이 없어요</span>'}</div>`;
  }

  function draw() {
    if (!B.canManage) view = 'mine';
    const tab = (v, label) => `<button data-ct="view" data-id="${v}" class="${view === v ? 'on' : ''}">${label}</button>`;
    root.innerHTML = `<div class="note">이수증 파일은 올린 본인과 이수증관리자만 볼 수 있습니다.</div>
      ${B.canManage ? `<nav class="dy-nav rs-sub">${tab('mine', '내 제출')}${tab('status', '제출 현황')}${tab('manage', '목록 관리')}</nav>` : ''}
      ${view === 'status' ? statusHtml() : view === 'manage' ? manageHtml() : mineHtml()}
      <div class="dy-toast" id="ct-toast" role="status"></div>`;
  }

  const who = (f) => B.staff?.find((t) => t.id === f.user)?.name ?? me.name;
  // 여러 파일을 zip 하나로: 폴더는 이수증 이름, 파일은 "선생님 이름.pdf" (여러 개면 _2, _3)
  async function download(files, name, folders) {
    if (busy) return; busy = true;
    try {
      const out = {}, seen = {};
      for (const [n, f] of files.entries()) {
        toast(`받는 중… ${n + 1} / ${files.length}`, true);
        const base = (folders ? safe(item(f.item).title) + '/' : '') + safe(who(f)), k = (seen[base] = (seen[base] ?? 0) + 1);
        out[`${base}${k > 1 ? '_' + k : ''}.${ext(f.name)}`] = new Uint8Array(await (await ct.fetch(me, f)).arrayBuffer());
      }
      saveBlob(new Blob([await zip(out)], { type: 'application/zip' }), safe(name) + '.zip');
      toast(`파일 ${files.length}개를 받았어요`);
    } catch (e) { toast(e); } finally { busy = false; }
  }

  const acts = {
    view: (v) => { view = v; form = null; draw(); },
    pick: (id) => { cur = id; draw(); },
    cancel: () => { form = null; draw(); },
    get: async (id) => { const f = all().find((x) => x.id === id); try { saveBlob(await ct.fetch(me, f), view === 'status' ? `${safe(who(f))}_${safe(f.name)}` : f.name); } catch (e) { toast(e); } },
    del: (id) => {
      const f = all().find((x) => x.id === id), other = view === 'status' && f.user !== me.id && f.user !== 'me';
      if (sure(other ? `${who(f)} 님이 낸 '${f.name}' 파일을 지울까요?\n되돌릴 수 없고, 선생님이 다시 올려야 합니다.` : `'${f.name}' 파일을 지울까요?`)) act(() => ct.remove(me, f), '지웠어요');
    },
    new: () => { form = { title: '', note: '', due: '', sort: B.items.length }; draw(); },
    edit: (id) => { form = { ...item(id) }; draw(); },
    save: () => {
      const p = { id: form.id, title: $('ct_title').value.trim(), note: $('ct_note').value.trim(), due: $('ct_due').value || null, sort: Number($('ct_sort').value) || 0 };
      if (!p.title) return toast('이수증 이름을 적어 주세요');
      act(() => ct.saveItem(me, p), '저장했어요');
    },
    delItem: (id) => {
      const fs = B.files.filter((f) => f.item === id);
      if (sure(`'${item(id).title}' 을 목록에서 지울까요?\n${fs.length ? `선생님들이 낸 파일 ${fs.length}개도 함께 지워지고 되돌릴 수 없습니다. 필요하면 먼저 "제출 현황"에서 받아 두세요.` : '아직 낸 파일은 없습니다.'}`)) act(() => ct.deleteItem(me, id, fs), '지웠어요');
    },
    zip: () => download(B.files.filter((f) => f.item === cur), `${item(cur).title} 이수증`, false),
    zipAll: () => download(B.files, '교원 이수증 모음', true),
    excel: async () => {
      const rows = [['이름', '담당', ...B.items.map((i) => i.title)], ...B.staff.map((t) => [t.name, t.duty, ...B.items.map((i) => {
        const n = B.files.filter((f) => f.item === i.id && f.user === t.id).length; return n ? `제출 (${n})` : '미제출'; })])];
      saveBlob(await makeXlsx(rows, [12, 12, ...B.items.map(() => 20)]), '교원 이수증 제출 현황.xlsx');
    },
  };

  root.onclick = (e) => { const el = e.target.closest('[data-ct]'); if (el && !el.disabled) acts[el.dataset.ct](el.dataset.id); };
  root.onchange = (e) => {
    const inp = e.target.closest('input[type=file][data-item]'); if (!inp || !inp.files.length) return;
    const files = [...inp.files], id = inp.dataset.item;
    act(async () => { for (const [n, f] of files.entries()) { toast(`올리는 중… ${n + 1} / ${files.length}`, true); await ct.upload(me, id, f); } }, files.length > 1 ? `파일 ${files.length}개를 올렸어요` : '올렸어요');
  };
  draw();
}
