// 프로세스 저널 · 단원 제출 영역 화면 ("사라지는 생명을 입다" 같은 모둠 프로젝트)
//   학생  : 모둠 고르기 → 사진 칸마다 올리기(촬영 안내 · 한 줄 설명) → 영상 올리기 → 역할 분담표(자기 줄만) → 선생님 피드백 읽기
//   선생님: 설정(단원 이름 · 모둠 수 · 무엇을 낼지) · 모둠 구성 / 제출물 보기 · 피드백 · 영상 올리기 / 관찰 기록(저널을 만든 선생님만, 학생에게 보이지 않음)
//   무엇을 낼지(사진 칸 · 영상 칸 · 역할 목록)는 선생님이 정한다: D.unit.cfg (db/0034)
//   저널 화면(journal.js)이 mountUnit 을 불러 자기 화면 안에 그린다. 기존 저널 기록은 건드리지 않는다
import { un, shrink, problem, DEFAULT_CFG, MAX_PHOTO_SLOTS, MAX_VIDEO_SLOTS, newKey, VIDEO_MAX, MEDIA_ACCEPT, isLink, isAudio, urlProblem, youtubeEmbed } from './unit-api.js';
import { clsName, sizeText } from './journal-api.js';
import { sure } from './ask.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MARK = { o: '○', t: '△', x: '×' }, OBS = [['part', '참여'], ['skill', '기능 · 기법'], ['safe', '안전']];
const clone = (x) => JSON.parse(JSON.stringify(x));

export async function mountUnit(el, me, bookId, toast) {
  let D, C = DEFAULT_CFG, busy = false;
  let tab = 'work';                 // 선생님: set | work | obs
  let pick = { cls: '', grp: 1 };   // 선생님: 보고 있는 반 · 모둠
  let obs = null, obsDay = '', obsOne = '';      // 관찰 기록 (선생님만)
  let draft = null;                 // 선생님: 설정 화면에서 고치는 중인 값 { title, groups, open, cfg }
  const ups = {};                   // 칸마다 올리는 중인 상태 { text, pct, retry }
  const thumbs = new Map();
  const $$ = (sel) => [...el.querySelectorAll(sel)];
  const isVideoKey = (k) => C.videos.some((x) => x.key === k);
  const load = async () => {
    D = await un.boot(me, bookId);
    C = D.unit?.cfg ?? DEFAULT_CFG;
    if (D.role === 'teacher') {
      const keys = [...new Set(D.students.map((s) => s.cls))].sort();
      if (!keys.includes(pick.cls)) pick.cls = keys[0] ?? '';
      if (!obsDay) obsDay = D.today;
      if (tab === 'obs' && D.owner) obs = await un.obs(me, bookId);
      if (!D.unit) tab = 'set';
    }
  };
  const act = async (work, done) => { if (busy) return; busy = true; try { await work(); await load(); draw(); if (done) toast(done); } catch (e) { toast(e); } finally { busy = false; } };
  const hydrate = () => $$('[data-uthumb]').forEach((b) => {
    const id = b.dataset.uthumb;
    if (!thumbs.has(id)) thumbs.set(id, un.thumb(me, id).then((x) => (x ? URL.createObjectURL(x) : null)).catch(() => null));
    thumbs.get(id).then((url) => { if (url && b.isConnected) { b.style.backgroundImage = `url("${url}")`; b.classList.add('has'); } });
  });

  // ── 크게 보기 · 재생
  function dialog(title) {
    const d = document.createElement('dialog'); d.className = 'ask jn-view';
    d.innerHTML = `<p class="jn-vname"><b>${esc(title)}</b></p><div class="jn-stage"><p class="muted jn-wait">불러오는 중…</p></div><div class="ask-row"><span class="jn-vlink"></span><button type="button" class="btn ghost" data-x>닫기</button></div>`;
    const st = { d, stage: d.querySelector('.jn-stage'), closed: false, url: '' };
    const close = () => { st.closed = true; d.close(); d.remove(); if (st.url) URL.revokeObjectURL(st.url); };
    d.querySelector('[data-x]').onclick = close; d.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    document.body.append(d); d.showModal(); return st;
  }
  async function inPage(st, kindT, id) {      // 화면 안으로 파일을 받아 와서 보여 준다
    try {
      const { blob } = await un.blob(me, kindT, id, (p) => { const w = st.stage.querySelector('.jn-wait'); if (w) w.textContent = `불러오는 중… ${Math.round(p * 100)}%`; });
      if (st.closed) return; st.url = URL.createObjectURL(blob);
      st.stage.innerHTML = kindT !== 'video' ? `<img src="${st.url}" alt="">` : blob.type.startsWith('audio/') ? `<audio src="${st.url}" controls autoplay></audio>` : `<video src="${st.url}" controls playsinline autoplay></video>`;
    } catch (e) { st.stage.innerHTML = `<p class="note">${esc(e.message ?? e)}</p>`; }
  }
  function viewPhoto(id) { const f = D.photos.find((x) => x.id === id); if (f) inPage(dialog(f.name), 'photo', id); }
  async function playVideo(id) {
    const f = D.videos.find((x) => x.id === id); if (!f) return;
    if (isLink(f)) {      // 링크: 유튜브는 화면 안에서, 그 밖에는 새 창으로
      const st = dialog('참고 링크 · 음악'), yt = youtubeEmbed(f.name);
      st.stage.innerHTML = `${yt ? `<iframe class="un-player" src="${esc(yt)}" allow="autoplay; encrypted-media; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>` : ''}
        <p class="un-url">${esc(f.name)}</p><a class="btn small ghost" href="${esc(f.name)}" target="_blank" rel="noopener noreferrer">새 창에서 열기 ↗</a>`;
      return;
    }
    const st = dialog(`${f.name} · ${sizeText(f.size)}`);
    let r = { url: '', why: '' }; try { r = await un.play(me, id); } catch (e) { r = { url: '', why: e.message ?? String(e) }; }
    if (st.closed) return;
    if (r.url) {
      st.stage.innerHTML = `<iframe class="un-player" src="${esc(r.url)}" allow="autoplay; fullscreen" allowfullscreen></iframe>
        <p class="muted">구글 드라이브에서 재생합니다. 화면이 안 나오면 이 브라우저에 <b>학교 구글 계정</b>으로 로그인했는지 확인해 주세요. 방금 올린 영상은 구글이 준비하는 데 몇 분 걸릴 수 있어요.</p>
        <button type="button" class="btn small ghost" data-here>그래도 안 나오면 여기서 받아서 보기 (${sizeText(f.size)})</button>`;
      st.stage.querySelector('[data-here]').onclick = () => { st.stage.innerHTML = '<p class="muted jn-wait">불러오는 중…</p>'; inPage(st, 'video', id); };
    } else {
      if (r.why) st.stage.innerHTML = `<p class="note">${esc(r.why)}</p><p class="muted jn-wait">대신 여기로 받아 와서 재생합니다…</p>`;
      inPage(st, 'video', id);
    }
  }

  // ── 올리기 (slot: 진행 상태를 보여 줄 칸 이름)
  async function send(slot, kind, files, at = {}, replaceId = '') {
    if (busy || !files.length) return; busy = true;
    const errs = []; let ok = 0; const video = isVideoKey(kind);
    const show = () => { const box = el.querySelector(`[data-up="${slot}"]`); if (box) box.innerHTML = upHtml(slot); };
    for (const [i, raw] of files.entries()) {
      const bad = problem(video, raw); if (bad) { errs.push(`${raw.name}: ${bad}`); continue; }
      const file = video ? raw : await shrink(raw);
      const say = (p) => { ups[slot] = { pct: Math.round(p * 100), text: `${files.length > 1 ? `${i + 1} / ${files.length} · ` : ''}${raw.name} · ${sizeText(file.size)}` }; show(); };
      const resume = ups[slot]?.resume ?? null;
      say(0);
      try {
        await un.upload(me, bookId, kind, file, say, { ...at, video }, resume); ok++; delete ups[slot];
        if (replaceId) { try { await un.remove(me, 'photo', replaceId); } catch { /* 새 사진은 올라갔다 */ } }
      } catch (e) {
        errs.push(`${raw.name}: ${e.message ?? e}`);
        // 영상은 [이어 올리기]로 끊긴 데서부터 다시 보낼 수 있게 파일을 기억해 둔다
        if (video) { ups[slot] = { fail: e.message ?? String(e), retry: () => { const r = ups[slot]; ups[slot] = { resume: r.resume }; send(slot, kind, [raw], at); }, resume: e.resume ?? null }; }
        else delete ups[slot];
      }
    }
    try { await load(); } catch { /* 다음에 열 때 보인다 */ }
    busy = false; draw();
    toast(errs.length ? `${ok ? `${ok}개는 올렸어요. ` : ''}올리지 못한 것 — ${errs.join(' / ')}` : `${ok}개를 올렸어요`);
  }
  const upHtml = (slot) => { const u = ups[slot]; if (!u) return '';
    return u.fail ? `<p class="note">${esc(u.fail)}</p><button type="button" class="btn small" data-un="retry" data-id="${esc(slot)}">${u.resume ? '이어 올리기' : '다시 시도'}</button>`
      : `<div class="jn-bar"><i style="width:${u.pct ?? 0}%"></i></div><small>${esc(u.text ?? '')} · ${u.pct ?? 0}%</small>`; };
  const upBox = (slot) => `<div class="jn-up" data-up="${esc(slot)}" role="status">${upHtml(slot)}</div>`;

  // ── 함께 쓰는 조각
  const noteHtml = (n) => (n ? `<div class="jn-fb${n.fresh ? ' un-new' : ''}"><b>선생님 피드백${n.at ? ' · ' + esc(n.at) : ''}${n.fresh ? ' <span class="pill st-수정">새 피드백</span>' : ''}</b><p>${esc(n.text)}</p></div>` : '');
  const photoHtml = (p, mine, staff) => `<div class="un-photo"><button type="button" class="jn-thumb" data-un="photo" data-id="${esc(p.id)}" data-uthumb="${esc(p.id)}" title="눌러서 크게 보기"><span>사진</span></button>
      <div class="un-pmeta">${mine ? `<input class="un-note" data-id="${esc(p.id)}" maxlength="200" value="${esc(p.note)}" placeholder="이 사진에서 내가 만든 부분과 쓴 재료 · 기법">`
        : `<p>${p.note ? esc(p.note) : '<span class="muted">설명 없음</span>'}</p>`}
        <small class="muted">${esc(p.by)} · ${esc(p.at)} · ${sizeText(p.size)}</small>
        ${mine ? `<span class="un-pbtn"><label class="link un-swap">교체<input type="file" accept="image/*" data-swap="${esc(p.id)}" data-kind="${esc(p.kind)}"></label><button type="button" class="link" data-un="delPhoto" data-id="${esc(p.id)}">지우기</button></span>`
          : staff ? `<span class="un-pbtn"><button type="button" class="link" data-un="delPhoto" data-id="${esc(p.id)}">지우기</button></span>` : ''}</div></div>`;
  // 영상 칸에 낸 것 한 줄: 영상 · 음악 파일은 재생, 링크는 열기
  const mediaRow = (x, first, staff) => `<div class="un-video"><button type="button" class="btn small${first ? '' : ' ghost'}" data-un="play" data-id="${esc(x.id)}">${isLink(x) ? '🔗 링크 열기' : isAudio(x) ? '♪ 음악 듣기' : first ? '▶ 대표 영상 재생' : '▶ 재생'}</button>
      <small class="muted un-url">${isLink(x) ? esc(x.name) : `${esc(x.name)} · ${sizeText(x.size)}`} · ${esc(x.by)} · ${esc(x.at)}</small>${staff ? `<button type="button" class="link" data-un="delVideo" data-id="${esc(x.id)}">지우기</button>` : ''}</div>`;
  // 올린 파일은 가장 최근 것이 대표(이전 것은 '이전 버전'). 링크는 참고 자료라 따로 모아 보여 준다
  const videoBlock = (k, list, staff, slot, canUp) => { const [top, ...old] = list.filter((x) => !isLink(x)), links = list.filter(isLink);
    return `<div class="un-kind"><h3>${esc(k.name)} <span class="pill">모둠</span></h3>${k.tip ? `<p class="muted">${esc(k.tip)}</p>` : ''}
      ${top ? mediaRow(top, true, staff) : '<p class="muted">아직 올린 파일이 없어요.</p>'}
      ${old.length ? `<details class="un-old"><summary>이전 버전 ${old.length}개</summary>${old.map((x) => mediaRow(x, false, staff)).join('')}</details>` : ''}
      ${links.length ? `<p class="un-sub"><b>참고 링크 · 음악</b> <span class="muted">${links.length}개</span></p>${links.map((x) => mediaRow(x, false, staff)).join('')}` : ''}
      <div class="dy-row un-add">${canUp ? `<label class="btn ghost small jn-pick">${top ? '새 파일로 다시 올리기' : '+ 영상 · 음악 파일 고르기'}<input type="file" accept="${MEDIA_ACCEPT}" data-pick="${esc(k.key)}" data-slot="${esc(slot)}"></label>` : ''}
        <button type="button" class="btn ghost small" data-un="link" data-id="${esc(k.key)}">🔗 참고 링크 · 음악 붙이기</button></div>
      ${upBox(slot)}</div>`; };
  const VIDEO_HINT = `<p class="note">우리 모둠이 찍은 <b>영상</b>(mp4 · mov)이나 <b>음악</b>(mp3 · m4a · wav)은 <b>파일로</b> 올려요. 한 개에 <b>${Math.round(VIDEO_MAX / 1048576)}MB</b> 까지. <b>가로로 세워 720p로 찍으면 빨리 올라가요.</b> 올리는 동안 이 화면을 닫지 마세요. 다시 올려도 이전 것은 '이전 버전'으로 남아요.<br><b>참고한 유튜브 영상</b>이나 <b>공연에 쓸 음악</b>은 [참고 링크 · 음악 붙이기]로 주소만 붙여요.</p>`;
  // 링크를 적는 창 (브라우저 기본 입력 창은 쓰지 않는다)
  function askLink(kind) {
    const d = document.createElement('dialog'); d.className = 'ask';
    d.innerHTML = `<p><b>참고 링크 · 음악 붙이기</b></p><p class="muted">참고한 유튜브 영상이나 공연에 쓸 음악의 주소를 붙여요. 유튜브에서 [공유] → [링크 복사]를 한 뒤 아래에 붙여 넣으면 돼요. 우리 모둠이 직접 찍은 영상은 링크가 아니라 파일로 올려요.</p>
      <input type="url" class="un-linkin" placeholder="https://" maxlength="500" style="width:100%; box-sizing:border-box"><p class="note un-linkerr" hidden></p>
      <div class="ask-row"><button type="button" class="btn ghost" data-x>취소</button><button type="button" class="btn" data-ok>붙이기</button></div>`;
    const close = () => { d.close(); d.remove(); }, input = d.querySelector('.un-linkin'), err = d.querySelector('.un-linkerr');
    const ok = () => { const url = input.value.trim(), bad = urlProblem(url); if (bad) { err.textContent = bad; err.hidden = false; return; }
      close(); const at = D.role === 'teacher' ? { cls: pick.cls, grp: pick.grp } : {}; act(() => un.addLink(me, bookId, kind, url, at), '참고 링크를 붙였어요'); };
    d.querySelector('[data-x]').onclick = close; d.querySelector('[data-ok]').onclick = ok; input.onkeydown = (e) => { if (e.key === 'Enter') ok(); };
    d.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
    document.body.append(d); d.showModal(); input.focus();
  }
  const rolesText = (r) => [...(r.roles ?? []).filter((x) => x !== '기타'), ...((r.roles ?? []).includes('기타') ? [r.etc ? `기타(${r.etc})` : '기타'] : [])].join(', ');

  // ── 학생
  function sHtml() {
    const m = D.me, note = (t) => noteHtml(D.notes.find((n) => n.target === t));
    const head = `<div class="card"><p class="jn-eyebrow">단원 제출 · ${esc(D.unit.by || '담당')} 선생님</p><h2>${esc(D.unit.title)}</h2>
      <p>${esc(m.code)} ${esc(m.name)} · ${clsName(m.cls)}${m.grp ? ` · <b>${m.grp}모둠</b>` : ''}</p>
      <p class="note">여기에 올린 사진 · 영상은 <b>선생님이 볼 수 있고</b>, 모둠 칸에 올린 것은 <b>같은 모둠 친구</b>에게도 보여요. 다른 모둠에게는 보이지 않아요.</p></div>`;
    if (!m.grp) return `${head}<div class="card"><h3>먼저 우리 모둠을 골라요</h3><p class="muted">반은 학번으로 정해져요(${clsName(m.cls)}). 모둠은 <b>한 번만</b> 고를 수 있어요. 잘못 골랐으면 선생님께 말씀드려요.</p>
      <div class="dy-row un-groups">${Array.from({ length: D.unit.groups }, (_, i) => `<button type="button" class="btn ghost" data-un="join" data-id="${i + 1}">${i + 1}모둠</button>`).join('')}</div></div>`;
    if (!D.drive) return `${head}<div class="card"><p class="note">선생님이 아직 구글 드라이브를 연결하지 않아 사진 · 영상을 올릴 수 없어요. 선생님께 말씀드려요.</p></div>`;
    const lastTeam = [...C.photos].reverse().find((k) => k.team)?.key;      // 모둠 사진 피드백은 마지막 모둠 칸 아래에 보인다
    const photos = C.photos.map((k) => { const list = D.photos.filter((p) => p.kind === k.key);
      return `<div class="un-kind"><h3>${esc(k.name)} <span class="pill">${k.team ? '모둠' : '개인'}</span> <span class="pill ${k.must ? 'st-수정' : ''}">${k.must ? '필수' : '선택'}</span>${list.length ? ' <span class="pill mint">올림</span>' : ''}</h3>
        <p class="muted">${k.tip ? '📷 ' + esc(k.tip) : ''}${k.team ? `${k.tip ? ' · ' : ''}모둠원 중 한 명이 올리면 같은 모둠 모두에게 보여요` : ''}</p>
        ${list.map((p) => photoHtml(p, p.mine, false)).join('')}
        <div class="dy-row"><label class="btn ghost small jn-pick">+ 사진 고르기<input type="file" accept="image/*" multiple data-pick="${esc(k.key)}" data-slot="${esc(k.key)}"></label></div>${upBox(k.key)}
        ${k.team ? (k.key === lastTeam ? note('team') : '') : note(k.key)}</div>`; }).join('');
    const videos = C.videos.map((k) => videoBlock(k, D.videos.filter((x) => x.kind === k.key), false, k.key, true) + note(k.key)).join('');
    const mine = D.members.find((x) => x.mine) ?? { roles: [], etc: '', did: '' };
    const roles = `<div class="un-rlist">${D.members.map((r) => (r.mine
      ? `<div class="un-ritem un-me"><p><b>${esc(r.name)}</b> <span class="pill mint">나</span></p>
          <p class="un-lab">맡은 역할 (여러 개 가능)</p><div class="un-checks">${[...C.roles, '기타'].map((x) => `<label class="check"><input type="checkbox" class="un-role" value="${esc(x)}" ${mine.roles.includes(x) ? 'checked' : ''}> ${esc(x)}</label>`).join('')}</div>
          <input id="un_etc" maxlength="40" placeholder="기타를 골랐으면 직접 적기" value="${esc(mine.etc)}">
          <p class="un-lab">내가 한 일 (한두 줄)</p><textarea id="un_did" maxlength="300" rows="3" placeholder="예: 내레이션 대본을 쓰고 발표 때 읽었다">${esc(mine.did)}</textarea>
          <button type="button" class="btn small" data-un="saveRole">내 줄 저장</button></div>`
      : `<div class="un-ritem"><p><b>${esc(r.name)}</b></p><p>${esc(rolesText(r)) || '<span class="muted">역할 아직 없음</span>'}</p><p class="muted">${esc(r.did) || '한 일 아직 없음'}</p></div>`)).join('')}</div>`;
    let n = 0;
    return `${head}
      ${C.photos.length ? `<div class="card"><h2>${++n}. 사진</h2><p class="muted">사진마다 <b>한 줄 설명</b>을 적어요: 이 사진에서 내가 만든 부분과 쓴 재료 · 기법. 사진은 올릴 때 자동으로 알맞은 크기로 줄어들어요.</p>${photos}</div>` : ''}
      ${C.videos.length ? `<div class="card"><h2>${++n}. 영상 <span class="pill">모둠</span></h2>${VIDEO_HINT}${videos}</div>` : ''}
      <div class="card"><h2>${++n}. 역할 분담표 <span class="pill">${m.grp}모둠</span></h2><p class="muted">내 줄만 고칠 수 있어요. 역할은 여러 개 골라도 돼요.</p>${roles}${note('roles')}</div>`;
  }

  // ── 선생님: 설정에서 "무엇을 낼지" 고치기
  const startDraft = () => (draft ??= { title: D.unit?.title ?? '사라지는 생명을 입다', groups: D.unit?.groups ?? 6, open: D.unit?.open !== false, cfg: clone(C) });
  // 화면에 적어 둔 값을 draft 로 옮긴다 (칸을 더하거나 빼느라 화면을 다시 그려도 남도록)
  const keep = () => {
    if (!draft || !el.querySelector('#un_title')) return;
    draft.title = el.querySelector('#un_title').value; draft.groups = Number(el.querySelector('#un_groups').value); draft.open = el.querySelector('#un_open').checked;
    const rows = (sel) => $$(sel).map((r) => ({ key: r.dataset.key, name: r.querySelector('.un-cname').value.trim(), tip: r.querySelector('.un-ctip').value.trim(),
      team: r.querySelector('.un-cteam')?.value === '1', must: r.querySelector('.un-cmust')?.value === '1' }));
    draft.cfg = { photos: rows('.un-crow[data-c="p"]'), videos: rows('.un-crow[data-c="v"]').map(({ key, name, tip }) => ({ key, name, tip })),
      roles: [...new Set(el.querySelector('#un_roles').value.split('\n').map((x) => x.trim()).filter((x) => x && x !== '기타'))] };
  };
  function cfgHtml() {
    const c = draft.cfg, has = (k) => D.photos?.some((p) => p.kind === k) || D.videos?.some((v) => v.kind === k);
    const row = (k, i, t) => `<div class="un-crow" data-c="${t}" data-key="${esc(k.key)}">
        <label>칸 이름<input class="un-cname" maxlength="30" value="${esc(k.name)}" placeholder="${t === 'p' ? '예: 스케치 사진' : '예: 발표 영상'}"></label>
        <label>안내 문구<input class="un-ctip" maxlength="120" value="${esc(k.tip)}" placeholder="${t === 'p' ? '어떻게 찍을지 한 줄로' : '무엇을 낼지 (영상 · 음악 · 링크)'}"></label>
        ${t === 'p' ? `<label>누가<select class="un-cteam"><option value="0" ${k.team ? '' : 'selected'}>개인</option><option value="1" ${k.team ? 'selected' : ''}>모둠</option></select></label>
          <label>필수<select class="un-cmust"><option value="1" ${k.must ? 'selected' : ''}>필수</option><option value="0" ${k.must ? '' : 'selected'}>선택</option></select></label>` : ''}
        <span class="un-cbtn"><button type="button" class="link" data-un="cfgUp" data-id="${t}:${i}" ${i ? '' : 'disabled'}>위로</button><button type="button" class="link" data-un="cfgDel" data-id="${t}:${i}">빼기${has(k.key) ? ' (올린 파일 있음)' : ''}</button></span></div>`;
    return `<h3>무엇을 낼지</h3><p class="muted">칸 이름과 안내 문구는 학생 화면에 그대로 보입니다. <b>개인</b> 칸은 올린 학생과 선생님만, <b>모둠</b> 칸은 같은 모둠 학생도 봅니다. 칸 이름은 파일 이름에도 들어갑니다.</p>
      <p class="un-lab">사진 칸 <span class="muted">${c.photos.length} / ${MAX_PHOTO_SLOTS}</span></p>${c.photos.map((k, i) => row(k, i, 'p')).join('') || '<p class="muted">사진 칸이 없습니다.</p>'}
      ${c.photos.length < MAX_PHOTO_SLOTS ? '<div class="dy-row"><button type="button" class="btn small ghost" data-un="cfgAdd" data-id="p">+ 사진 칸 더하기</button></div>' : ''}
      <p class="un-lab">영상 칸 <span class="muted">${c.videos.length} / ${MAX_VIDEO_SLOTS} · 모둠이 함께 냅니다. 영상 · 음악 파일이나 유튜브 같은 링크를 낼 수 있습니다</span></p>${c.videos.map((k, i) => row(k, i, 'v')).join('') || '<p class="muted">영상 칸이 없습니다.</p>'}
      ${c.videos.length < MAX_VIDEO_SLOTS ? '<div class="dy-row"><button type="button" class="btn small ghost" data-un="cfgAdd" data-id="v">+ 영상 칸 더하기</button></div>' : ''}
      <label for="un_roles" class="un-lab">역할 분담표의 역할 <span class="muted">한 줄에 하나씩. '기타(직접 적기)'는 늘 맨 끝에 붙습니다</span></label>
      <textarea id="un_roles" rows="${Math.max(4, c.roles.length + 1)}">${esc(c.roles.join('\n'))}</textarea>
      <p class="muted">칸을 빼도 이미 올라온 파일은 지워지지 않습니다(화면에서만 안 보이고 드라이브에는 그대로 있습니다).</p>`;
  }

  // ── 선생님
  function tHtml() {
    const u = D.unit, tabBtn = (k, label) => `<button class="sg-tab${tab === k ? ' on' : ''}" data-un="tab" data-id="${k}">${label}</button>`;
    const keys = [...new Set(D.students.map((s) => s.cls))].sort();
    const clsSel = `<select data-pick-cls>${keys.map((k) => `<option value="${esc(k)}" ${pick.cls === k ? 'selected' : ''}>${clsName(k)}</option>`).join('')}</select>`;
    const top = `<div class="card"><p class="jn-eyebrow">단원 제출 영역</p><h2>${esc(u?.title ?? '아직 만들지 않았습니다')} ${u ? (u.open ? '<span class="pill mint">학생에게 보임</span>' : '<span class="pill">숨김</span>') : ''}</h2>
      ${D.drive ? '' : '<p class="note">구글 드라이브가 연결되어 있지 않아 학생이 사진 · 영상을 올릴 수 없습니다. 저널 목록 화면에서 먼저 연결해 주세요.</p>'}</div>
      ${u ? `<div class="sg-tabs un-tabs" role="tablist">${tabBtn('work', '제출물')}${tabBtn('set', '설정 · 모둠')}${D.owner ? tabBtn('obs', '관찰 기록') : ''}</div>` : ''}`;
    if (tab === 'set' || !u) {
      startDraft();
      return `${top}<div class="card rs-form un-set"><h3>${u ? '설정' : '단원 제출 영역 만들기'}</h3>
        <label for="un_title">단원 이름 <span class="muted">(학생 화면의 제목이자 드라이브 폴더 이름)</span></label><input id="un_title" maxlength="60" value="${esc(draft.title)}">
        <label for="un_groups">반마다 모둠 수 <span class="muted">(1 ~ 12)</span></label><input id="un_groups" type="number" min="1" max="12" value="${esc(draft.groups)}">
        <label class="check"><input type="checkbox" id="un_open" ${draft.open ? 'checked' : ''}> 학생 화면에 보이기</label>
        ${cfgHtml()}
        <p class="muted">파일은 내 구글 드라이브의 <b>회현 아고라 프로세스 저널 › 단원 이름 › 반 › 모둠 › 사진 / 영상</b> 폴더에 저장됩니다. 폴더는 처음 올릴 때 자동으로 만들어집니다.${u ? ' 단원 이름을 바꾸면 그 뒤에 올리는 파일은 새 이름의 폴더에 쌓입니다.' : ''}</p>
        <div class="dy-row"><button class="btn" data-un="saveUnit">${u ? '저장' : '만들기'}</button>${u ? '<button class="btn ghost" data-un="resetUnit">고치기 전으로</button>' : ''}</div></div>
        ${u ? `<div class="card"><h3>모둠 구성</h3><div class="un-two"><label>반${clsSel}</label></div><p class="muted">학생이 모둠을 한 번 고르면 여기 나타납니다. 잘못 골랐으면 여기서 바꿔 주세요.</p>
          <div class="gr-scroll"><table><thead><tr><th>학번</th><th>이름</th><th>모둠</th></tr></thead><tbody>${D.students.filter((s) => s.cls === pick.cls).map((s) => `<tr><td>${esc(s.code)}</td><td>${esc(s.name)}</td>
            <td><select data-setgrp="${esc(s.id)}"><option value="0">아직 없음</option>${Array.from({ length: Math.max(u.groups, s.grp ?? 0) }, (_, i) => `<option value="${i + 1}" ${s.grp === i + 1 ? 'selected' : ''}>${i + 1}모둠</option>`).join('')}</select></td></tr>`).join('')}</tbody></table></div></div>` : ''}`;
    }
    if (tab === 'obs') return top + obsHtml(keys, clsSel);
    // 제출물 · 피드백
    const solo = C.photos.filter((k) => !k.team), team = C.photos.filter((k) => k.team), must = solo.filter((k) => k.must);
    const grpSel = `<select data-pick-grp>${Array.from({ length: u.groups }, (_, i) => `<option value="${i + 1}" ${pick.grp === i + 1 ? 'selected' : ''}>${i + 1}모둠</option>`).join('')}</select>`;
    const mates = D.students.filter((s) => s.cls === pick.cls && s.grp === pick.grp);
    const inGrp = (x) => x.cls === pick.cls && x.grp === pick.grp, slot = (k) => `t-${k}`;
    const fb = (s, t, label) => { const n = D.notes.find((x) => x.student === s.id && x.target === t);
      return `<div class="un-fbrow"><label for="un_fb_${esc(s.id)}_${t}">${esc(label)} 피드백${n ? ` <span class="muted">· ${esc(n.at)}</span>` : ''}</label>
        <textarea id="un_fb_${esc(s.id)}_${t}" rows="2" maxlength="2000" placeholder="학생 화면에 '선생님 피드백'으로 보입니다">${esc(n?.text ?? '')}</textarea>
        <button type="button" class="btn small ghost" data-un="fb" data-id="${esc(s.id)}" data-t="${t}">저장</button></div>`; };
    const stats = `<div class="gr-scroll"><table><thead><tr><th>모둠</th><th>인원</th>${must.length ? '<th>개인 필수</th>' : ''}${team.length ? '<th>모둠 사진</th>' : ''}${C.videos.map((v) => `<th>${esc(v.name)}</th>`).join('')}</tr></thead><tbody>${Array.from({ length: u.groups }, (_, i) => { const g = i + 1, ms = D.students.filter((s) => s.cls === pick.cls && s.grp === g);
      const has = (k) => D.videos.some((x) => x.cls === pick.cls && x.grp === g && x.kind === k && !isLink(x)), teamN = D.photos.filter((p) => p.cls === pick.cls && p.grp === g && team.some((k) => k.key === p.kind)).length;
      const done = ms.filter((s) => must.every((k) => D.photos.some((p) => p.student === s.id && p.kind === k.key))).length;
      return `<tr><td><button class="link" data-un="grp" data-id="${g}">${g}모둠</button></td><td>${ms.length}</td>${must.length ? `<td>${done}/${ms.length}명</td>` : ''}${team.length ? `<td>${teamN}장</td>` : ''}${C.videos.map((v) => `<td>${has(v.key) ? '○' : '–'}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div>`;
    return `${top}<div class="card"><div class="un-two"><label>반${clsSel}</label><label>모둠${grpSel}</label></div>${must.length ? '<p class="muted">개인 필수 = 필수인 개인 사진 칸을 모두 낸 학생 수</p>' : ''}<div class="un-stats">${stats}</div>
        <div class="dy-row un-pdf"><b>제출물 묶어 보기 · 인쇄 · PDF</b><button type="button" class="btn small ghost" data-un="pdf" data-id="grp">${pick.grp}모둠만</button><button type="button" class="btn small ghost" data-un="pdf" data-id="cls">${clsName(pick.cls)} 전체</button>${keys.length > 1 ? '<button type="button" class="btn small ghost" data-un="pdf" data-id="all">모든 반</button>' : ''}</div>
        <p class="muted">올린 사진과 설명, 역할 분담표, 피드백을 한 묶음으로 봅니다. 영상 · 음악 · 링크는 이름만 실립니다. 관찰 기록은 실리지 않습니다.</p></div>
      <div class="card"><h2>${clsName(pick.cls)} ${pick.grp}모둠 <span class="muted">${mates.length}명</span></h2>
        ${team.length ? `<h3>모둠 사진 <span class="pill">모둠</span></h3>${team.map((k) => { const list = D.photos.filter((p) => inGrp(p) && p.kind === k.key);
          return `<p class="un-sub"><b>${esc(k.name)}</b></p>${list.map((p) => photoHtml(p, false, true)).join('') || '<p class="muted">아직 없음</p>'}`; }).join('')}` : ''}
        ${C.videos.length ? `<h3>영상</h3>${VIDEO_HINT}${C.videos.map((k) => videoBlock(k, D.videos.filter((x) => inGrp(x) && x.kind === k.key), true, slot(k.key), D.drive)).join('')}` : ''}
        <h3>역할 분담표</h3><div class="gr-scroll"><table><thead><tr><th>이름</th><th>맡은 역할</th><th>내가 한 일</th></tr></thead><tbody>${mates.map((s) => { const r = D.roles.find((x) => x.student === s.id) ?? {};
          return `<tr><td>${esc(s.code)} ${esc(s.name)}</td><td>${esc(rolesText(r)) || '<span class="muted">–</span>'}</td><td>${esc(r.did ?? '') || '<span class="muted">–</span>'}</td></tr>`; }).join('') || '<tr><td colspan="3" class="muted">이 모둠을 고른 학생이 아직 없습니다.</td></tr>'}</tbody></table></div></div>
      ${mates.map((s) => `<details class="card un-stu"><summary><b>${esc(s.code)} ${esc(s.name)}</b> <span class="muted">개인 사진 ${D.photos.filter((p) => p.student === s.id && solo.some((k) => k.key === p.kind)).length}장 · 피드백 ${D.notes.filter((n) => n.student === s.id).length}개</span></summary>
        ${solo.map((k) => `<p class="un-sub"><b>${esc(k.name)}</b> <span class="muted">${k.must ? '필수' : '선택'}</span></p>
          ${D.photos.filter((p) => p.student === s.id && p.kind === k.key).map((p) => photoHtml(p, false, true)).join('') || '<p class="muted">아직 없음</p>'}${fb(s, k.key, k.name)}`).join('')}
        ${[...(team.length ? [['team', '모둠 사진']] : []), ...C.videos.map((v) => [v.key, v.name]), ['roles', '역할 분담']].map(([t, label]) => fb(s, t, label)).join('')}</details>`).join('')}`;
  }
  // 관찰 기록: 날짜를 고르고 학생 줄마다 기호를 눌러 바로 저장한다
  function obsHtml(keys, clsSel) {
    const list = D.students.filter((s) => s.cls === pick.cls).sort((a, b) => (a.grp ?? 99) - (b.grp ?? 99) || a.code.localeCompare(b.code));
    const row = (sid) => (obs ?? []).find((o) => o.student === sid && o.day === obsDay) ?? { part: '', skill: '', safe: '', memo: '' };
    const one = obsOne ? (obs ?? []).filter((o) => o.student === obsOne) : [], who = D.students.find((s) => s.id === obsOne);
    return `<div class="card"><h3>관찰 기록 <span class="pill">학생에게 보이지 않음</span></h3>
      <p class="note">이 기록은 <b>저널을 만든 선생님만</b> 볼 수 있습니다. 학생 화면 · 학생 내보내기 어디에도 나가지 않습니다. 기호를 누르면 바로 저장됩니다(한 번 더 누르면 지워짐).</p>
      <div class="un-two"><label>날짜(차시)<input type="date" id="un_obsday" value="${esc(obsDay)}"></label><label>반${clsSel}</label></div>
      <div class="un-olist">${list.map((s) => { const o = row(s.id);
        return `<div class="un-orow"><div class="un-owho"><small class="muted">${s.grp ? s.grp + '모둠' : '모둠 없음'} · ${esc(s.code)}</small><button class="link" data-un="obsOne" data-id="${esc(s.id)}">${esc(s.name)}</button></div>
          ${OBS.map(([f, n]) => `<div class="un-ofield"><span>${n}</span><span class="un-marks">${Object.entries(MARK).map(([v, ch]) => `<button type="button" class="un-mark${o[f] === v ? ' on' : ''}" data-un="mark" data-id="${esc(s.id)}" data-f="${f}" data-v="${v}" aria-pressed="${o[f] === v}" aria-label="${n} ${ch}">${ch}</button>`).join('')}</span></div>`).join('')}
          <input class="un-memo" data-id="${esc(s.id)}" maxlength="500" value="${esc(o.memo)}" placeholder="메모" aria-label="메모"></div>`; }).join('') || '<p class="muted">이 반에 가입한 학생이 아직 없습니다.</p>'}</div></div>
      ${who ? `<div class="card"><h3>${esc(who.code)} ${esc(who.name)} — 날짜순 모아 보기</h3>
        <div class="gr-scroll"><table><thead><tr><th>날짜</th>${OBS.map(([, n]) => `<th>${n}</th>`).join('')}<th>메모</th></tr></thead><tbody>${one.map((o) => `<tr><td>${esc(o.day)}</td>${OBS.map(([f]) => `<td>${MARK[o[f]] ?? ''}</td>`).join('')}<td>${esc(o.memo)}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">아직 기록이 없습니다.</td></tr>'}</tbody></table></div></div>` : '<p class="muted">학생 이름을 누르면 그 학생의 기록을 날짜순으로 모아 봅니다.</p>'}`;
  }

  // ── 선생님: 제출물을 한 묶음으로 보기 → 인쇄 · PDF 로 저장.  scope: 'grp'(보고 있는 모둠) | 'cls'(보고 있는 반) | 'all'(모든 반)
  //   사진은 그대로 싣고, 영상 · 음악 · 링크는 이름만 싣는다. 관찰 기록은 싣지 않는다
  async function printOut(scope) {
    if (busy) return;
    const u = D.unit, groups = [];
    for (const c of (scope === 'all' ? [...new Set(D.students.map((s) => s.cls))].sort() : [pick.cls]))
      for (let g = 1; g <= u.groups; g++) if ((scope !== 'grp' || g === pick.grp) && D.students.some((s) => s.cls === c && s.grp === g)) groups.push({ cls: c, grp: g });
    if (!groups.length) return toast('모둠을 고른 학생이 아직 없어서 묶을 것이 없습니다');
    const inG = (x, g) => x.cls === g.cls && x.grp === g.grp, slotOk = (p) => C.photos.some((k) => k.key === p.kind);
    const need = D.photos.filter((p) => slotOk(p) && groups.some((g) => inG(p, g)));
    const box = document.createElement('div'); box.className = 'un-print';
    box.innerHTML = `<div class="un-pbar"><b>${esc(u.title)} · 제출물 묶음</b><span class="un-pmsg">사진 불러오는 중… 0 / ${need.length}</span></div><div class="un-psheet"><p class="muted">사진을 불러오고 있습니다. 사진이 많으면 조금 걸립니다.</p></div>`;
    document.body.append(box); document.body.classList.add('un-printing');
    const urls = new Map(); let closed = false, done = 0;
    const close = () => { closed = true; box.remove(); document.body.classList.remove('un-printing'); for (const x of urls.values()) URL.revokeObjectURL(x); };
    busy = true;
    const queue = [...need];
    await Promise.all(Array.from({ length: 4 }, async () => { for (;;) { const p = queue.shift(); if (!p || closed) break;
      try { const { blob } = await un.blob(me, 'photo', p.id); urls.set(p.id, URL.createObjectURL(blob)); } catch { /* 못 불러온 사진은 빈칸으로 */ }
      done++; const m = box.querySelector('.un-pmsg'); if (m) m.textContent = `사진 불러오는 중… ${done} / ${need.length}`; } }));
    busy = false; if (closed) return;
    const fig = (p, k) => `<figure class="un-pfig">${urls.has(p.id) ? `<img src="${urls.get(p.id)}" alt="">` : '<div class="un-pmiss">사진을 불러오지 못했습니다</div>'}<figcaption><b>${esc(k.name)}</b><br>${p.note ? esc(p.note) : '<i>설명 없음</i>'}<br><small>${esc(p.by)} · ${esc(p.at)}</small></figcaption></figure>`;
    // 칸 순서대로 사진을 한 격자에 모으고, 아무것도 안 낸 칸은 아래에 적는다
    const grid = (slots, mine) => { const figs = [], none = [];
      for (const k of slots) { const list = D.photos.filter((p) => p.kind === k.key && mine(p)); if (list.length) figs.push(...list.map((p) => fig(p, k))); else none.push(`${esc(k.name)}${k.must ? ' (필수)' : ''}`); }
      return `${figs.length ? `<div class="un-pgrid">${figs.join('')}</div>` : ''}${none.length ? `<p class="un-pnone">제출 없음: ${none.join(', ')}</p>` : ''}`; };
    const solo = C.photos.filter((k) => !k.team), team = C.photos.filter((k) => k.team);
    const labelOf = (t) => (t === 'team' ? '모둠 사진' : t === 'roles' ? '역할 분담' : [...C.photos, ...C.videos].find((k) => k.key === t)?.name ?? t);
    const html = groups.map((g) => { const mates = D.students.filter((s) => s.cls === g.cls && s.grp === g.grp);
      return `<section class="un-pg"><p class="un-phead">${esc(u.title)} · 뽑은 날 ${esc(D.today)}</p><h2>${clsName(g.cls)} ${g.grp}모둠</h2>
        <p>모둠원 ${mates.length}명: ${mates.map((s) => `${esc(s.code)} ${esc(s.name)}`).join(', ')}</p>
        ${team.length ? `<h3>모둠 사진</h3>${grid(team, (p) => inG(p, g))}` : ''}
        ${C.videos.length ? `<h3>영상 · 음악 · 참고 링크 <small>(파일 이름과 주소만 싣습니다. 재생은 화면에서)</small></h3>${C.videos.map((k) => { const list = D.videos.filter((x) => inG(x, g) && x.kind === k.key);
          return `<h4>${esc(k.name)}</h4>${list.length ? `<ul class="un-plist">${list.map((x, i) => `<li>${isLink(x) ? '링크' : isAudio(x) ? '음악' : '영상'}${!isLink(x) && x === list.find((y) => !isLink(y)) ? ' (대표)' : ''}: <span class="un-url">${esc(x.name)}</span> — ${esc(x.by)} · ${esc(x.at)}</li>`).join('')}</ul>` : '<p class="un-pnone">제출 없음</p>'}`; }).join('')}` : ''}
        <h3>역할 분담표</h3><table class="un-ptable"><thead><tr><th>이름</th><th>맡은 역할</th><th>내가 한 일</th></tr></thead><tbody>${mates.map((s) => { const r = D.roles.find((x) => x.student === s.id) ?? {};
          return `<tr><td>${esc(s.code)} ${esc(s.name)}</td><td>${esc(rolesText(r)) || '–'}</td><td>${esc(r.did ?? '') || '–'}</td></tr>`; }).join('')}</tbody></table>
        ${mates.map((s) => { const notes = D.notes.filter((n) => n.student === s.id);
          return `<div class="un-pstu"><h3>${esc(s.code)} ${esc(s.name)}</h3>
            ${grid(solo, (p) => p.student === s.id)}
            ${notes.length ? `<h4>선생님 피드백</h4><ul class="un-plist">${notes.map((n) => `<li><b>${esc(labelOf(n.target))}</b> (${esc(n.at)}): ${esc(n.text)}</li>`).join('')}</ul>` : ''}</div>`; }).join('')}</section>`; }).join('');
    const missing = need.length - urls.size;
    box.querySelector('.un-pbar').innerHTML = `<b>${esc(u.title)} · 제출물 묶음</b><span class="muted">모둠 ${groups.length}개 · 사진 ${urls.size}장${missing ? ` (못 불러온 사진 ${missing}장)` : ''}</span>
      <button type="button" class="btn small" data-p="print">인쇄 · PDF로 저장</button><button type="button" class="btn small ghost" data-p="close">닫기</button>
      <small class="muted">인쇄 창에서 프린터를 <b>「PDF로 저장」</b>으로 고르면 PDF 파일이 됩니다. 모둠마다 새 쪽에서 시작합니다. 학생 개인 자료이니 안전한 곳에만 보관해 주세요.</small>`;
    box.querySelector('.un-psheet').innerHTML = html;
    box.onclick = (e) => { const p = e.target.closest('[data-p]')?.dataset.p; if (p === 'close') close(); else if (p === 'print') window.print(); };
    // 사진이 다 그려진 뒤에 인쇄해야 빈칸이 안 생긴다
    await Promise.all([...box.querySelectorAll('img')].map((im) => (im.complete ? null : new Promise((r) => { im.onload = im.onerror = r; }))));
  }

  function draw() { el.innerHTML = D.role === 'student' ? sHtml() : tHtml(); hydrate(); }
  const obsPut = (sid, change) => { const cur = (obs ?? []).find((o) => o.student === sid && o.day === obsDay) ?? { part: '', skill: '', safe: '', memo: '' };
    return act(() => un.obsSave(me, bookId, sid, obsDay, { ...cur, ...change })); };
  const listOf = (id) => { const [t, i] = id.split(':'); return [t === 'p' ? draft.cfg.photos : draft.cfg.videos, Number(i)]; };
  const acts = {
    join: (g) => { if (sure(`${g}모둠으로 정할까요?\n모둠은 한 번만 고를 수 있어요.`)) act(() => un.join(me, bookId, Number(g)), `${g}모둠으로 정했어요`); },
    photo: (id) => viewPhoto(id),
    play: (id) => playVideo(id),
    delPhoto: (id) => { if (sure('이 사진을 지울까요?\n되돌릴 수 없습니다.')) act(() => un.remove(me, 'photo', id), '사진을 지웠어요'); },
    delVideo: (id) => { const f = D.videos.find((x) => x.id === id); if (!f) return;
      if (isLink(f)) { if (sure('이 링크를 지울까요?\n학생 화면에서 사라집니다.')) act(() => un.removeLink(me, id), '링크를 지웠어요'); }
      else if (sure('이 파일을 지울까요?\n드라이브에서도 휴지통으로 가고 학생 화면에서 사라집니다.')) act(() => un.remove(me, 'video', id), '지웠어요'); },
    link: (kind) => askLink(kind),
    pdf: (scope) => printOut(scope).catch((e) => { busy = false; toast(e); }),
    retry: (slot) => ups[slot]?.retry?.(),
    saveRole: () => { const roles = $$('.un-role:checked').map((x) => x.value), etc = el.querySelector('#un_etc').value, did = el.querySelector('#un_did').value; act(() => un.role(me, bookId, roles, etc, did), '내 역할을 저장했어요'); },
    tab: (k) => { keep(); tab = k; act(async () => {}); },
    grp: (g) => { pick.grp = Number(g); draw(); },
    cfgAdd: (t) => { keep(); (t === 'p' ? draft.cfg.photos : draft.cfg.videos).push(t === 'p' ? { key: newKey('p'), name: '', tip: '', team: false, must: true } : { key: newKey('v'), name: '', tip: '' }); draw(); $$(`.un-crow[data-c="${t}"]`).pop()?.querySelector('.un-cname').focus(); },
    cfgDel: (id) => { keep(); const [list, i] = listOf(id); list.splice(i, 1); draw(); },
    cfgUp: (id) => { keep(); const [list, i] = listOf(id); if (i > 0) [list[i - 1], list[i]] = [list[i], list[i - 1]]; draw(); },
    resetUnit: () => { draft = null; draw(); },
    saveUnit: () => { keep(); const p = clone(draft);
      if ([...p.cfg.photos, ...p.cfg.videos].some((x) => !x.name)) return toast('이름이 비어 있는 칸이 있어요. 이름을 적거나 [빼기]를 눌러 주세요');
      act(async () => { await un.save(me, bookId, p); draft = null; tab = 'set'; }, '저장했어요. 학생 화면에 바로 반영됩니다'); },
    fb: (sid, b) => { const t = b.dataset.t, text = el.querySelector(`#un_fb_${CSS.escape(sid)}_${t}`).value; const open = $$('details.un-stu[open] summary b').map((x) => x.textContent);
      act(() => un.note(me, bookId, sid, t, text), text.trim() ? '피드백을 남겼어요. 학생 화면에 보입니다' : '피드백을 지웠어요').then(() => $$('details.un-stu').forEach((d) => { if (open.includes(d.querySelector('summary b').textContent)) d.open = true; })); },
    mark: (sid, b) => { const cur = (obs ?? []).find((o) => o.student === sid && o.day === obsDay); obsPut(sid, { [b.dataset.f]: cur?.[b.dataset.f] === b.dataset.v ? '' : b.dataset.v }); },
    obsOne: (sid) => { obsOne = obsOne === sid ? '' : sid; draw(); },
  };
  el.onclick = (e) => { const b = e.target.closest('[data-un]'); if (b && !b.disabled) acts[b.dataset.un](b.dataset.id, b); };
  el.onchange = (e) => {
    const t = e.target;
    keep();
    if (t.dataset.pick) { const at = D.role === 'teacher' ? { cls: pick.cls, grp: pick.grp } : {}; send(t.dataset.slot, t.dataset.pick, [...t.files], at); }
    else if (t.dataset.swap) send(t.dataset.kind, t.dataset.kind, [...t.files].slice(0, 1), {}, t.dataset.swap);
    else if (t.classList.contains('un-note')) act(() => un.photoNote(me, t.dataset.id, t.value), '설명을 저장했어요');
    else if (t.dataset.setgrp) act(() => un.setGroup(me, bookId, t.dataset.setgrp, Number(t.value)), '모둠을 바꿨어요');
    else if ('pickCls' in t.dataset) { pick.cls = t.value; draw(); }
    else if ('pickGrp' in t.dataset) { pick.grp = Number(t.value); draw(); }
    else if (t.id === 'un_obsday' && t.value) { obsDay = t.value; draw(); }
    else if (t.classList.contains('un-memo')) obsPut(t.dataset.id, { memo: t.value });
  };

  el.innerHTML = '<div class="card">불러오는 중…</div>';
  try { await load(); } catch (e) { el.innerHTML = `<div class="card"><h2>단원 제출 영역을 열 수 없어요</h2><p>${esc(e.message ?? e)}</p><p class="muted">서버에 0033_journal_unit.sql 을 아직 실행하지 않았다면 먼저 실행해 주세요.</p></div>`; return; }
  draw();
  // 학생이 열어 보면 새 피드백 표시를 끈다 (이번 화면에는 '새 피드백'이 그대로 보인다)
  if (D.role === 'student' && D.notes.some((n) => n.fresh)) un.seen(me, bookId).catch(() => {});
}
