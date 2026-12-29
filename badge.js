// 칭찬 뱃지 (#/room/badge)
//   학생      : 내 뱃지 보관함. 받은 뱃지는 색으로, 아직 못 받은 뱃지는 점선 칸과 획득 조건으로, '숨김' 뱃지는 물음표로 보인다.
//               다른 학생의 뱃지 · 순위는 볼 수 없다.
//   선생님    : 내 교과 · 활동 뱃지를 만들고(그림을 올리면 256×256 으로 자동으로 맞춤) 학생을 골라 준다. 자기 뱃지의 기록만 본다.
//   관리자 · 부관리자: 학교상 · 행사 뱃지(큰사람상, 체육대회 등)를 만들고 준다. 모든 학생의 기록을 학생별로 본다.
import { bd, IMG_MAX } from './badge-api.js';
import { markSeen } from './news.js';
import { sure } from './ask.js';

export const BADGE_SIZE = 256;                       // 뱃지 그림 규격: 정사각형 256×256 픽셀
const MAX_FILE = 10 * 1024 * 1024;                   // 올릴 수 있는 원본 그림 크기
const KIND = { school: '학교상 · 행사', subject: '교과', activity: '활동 · 동아리' };
const KIND_ORDER = ['school', 'subject', 'activity'];
const EMOJIS = ['🏅', '🏆', '⭐', '💛', '🛡️', '🤝', '🏃', '🎨', '🔬', '📚', '🎵', '⚽', '✏️', '🌱', '💡', '🧩'];
const IMG_RE = /^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (id) => document.getElementById(id);
const day = (iso) => { const d = new Date(iso); return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`; };

// ───────── 그림을 뱃지 규격(256×256)으로 맞추기
//   mode 'contain' = 그림 전체가 보이게 (남는 곳은 투명), 'cover' = 칸을 꽉 채우게 (가운데를 남기고 자름)
//   큰 그림은 반씩 여러 번 줄여서 글자 · 선이 뭉개지지 않게 한다. WEBP → (안 되면) PNG → (그래도 크면) JPEG 순서로 서버 한도 안에 맞춘다
export async function fitImage(file, mode = 'contain') {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file?.type ?? '')) throw new Error('그림 파일(PNG · JPG · WEBP · GIF)만 올릴 수 있어요');
  if (file.size > MAX_FILE) throw new Error('10MB보다 작은 그림을 올려 주세요');
  const url = URL.createObjectURL(file), img = new Image();
  try { img.src = url; await img.decode(); } catch { throw new Error('그림을 읽지 못했어요. 다른 파일로 해 보세요'); } finally { URL.revokeObjectURL(url); }
  const w = img.naturalWidth, hgt = img.naturalHeight;
  if (!w || !hgt) throw new Error('그림 크기를 알 수 없어요');
  const S = BADGE_SIZE, scale = mode === 'cover' ? Math.max(S / w, S / hgt) : Math.min(S / w, S / hgt);
  const dw = Math.round(w * scale), dh = Math.round(hgt * scale);
  // 반씩 줄이기: 목표 크기의 2배가 될 때까지
  let src = img, sw = w, sh = hgt;
  while (sw / 2 >= dw * 2 && sh / 2 >= dh * 2) {
    const c = document.createElement('canvas'); c.width = Math.round(sw / 2); c.height = Math.round(sh / 2);
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height);
    src = c; sw = c.width; sh = c.height;
  }
  const draw = (bg) => {
    const c = document.createElement('canvas'); c.width = S; c.height = S;
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
    if (bg) { x.fillStyle = bg; x.fillRect(0, 0, S, S); }
    x.drawImage(src, Math.round((S - dw) / 2), Math.round((S - dh) / 2), dw, dh);
    return c;
  };
  const clear = draw(null);
  for (const q of [0.92, 0.8, 0.65]) { const d = clear.toDataURL('image/webp', q); if (d.startsWith('data:image/webp') && d.length <= IMG_MAX) return { url: d, w, h: hgt }; }
  const png = clear.toDataURL('image/png'); if (png.length <= IMG_MAX) return { url: png, w, h: hgt };
  const white = draw('#ffffff');
  for (const q of [0.88, 0.75, 0.6]) { const d = white.toDataURL('image/jpeg', q); if (d.length <= IMG_MAX) return { url: d, w, h: hgt }; }
  throw new Error('그림을 규격에 맞게 줄이지 못했어요. 더 단순한 그림으로 해 보세요');
}

// 뱃지 동그라미 하나. state: 'got' 받음 / 'lock' 아직 (점선) / 'secret' 숨김 (물음표)
function seal(b, state = 'got', size = 72) {
  const st = `style="--bd:${size}px"`, cls = `bd-seal bd-${b.kind ?? 'subject'} bd-${state}`;
  if (state === 'secret') return `<span class="${cls}" ${st} aria-hidden="true">?</span>`;
  const inner = b.image && IMG_RE.test(b.image) ? `<img src="${esc(b.image)}" alt="">` : `<span class="bd-emo">${esc(b.emoji || '🏅')}</span>`;
  return `<span class="${cls}${b.image ? ' bd-pic' : ''}" ${st} aria-hidden="true">${inner}</span>`;
}

export async function mountBadge(root, me) {
  let B, tab, main, giveSel = { badge: null, grade: '', cls: '', picked: new Set() }, form = null, who = { grade: '', cls: '', id: '' };
  const toast = (m) => { const t = $('bd-toast'); if (!t) return; t.textContent = String(m?.message ?? m); t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => (t.style.display = 'none'), 3500); };
  const act = async (work, done, next) => { try { const r = await work(); await reload(next ?? tab); if (done) toast(typeof done === 'function' ? done(r) : done); } catch (e) { toast(e); } };

  root.innerHTML = '<div class="card">불러오는 중…</div>';
  try { B = await bd.boot(me); }
  catch (e) { root.innerHTML = `<div class="card"><h2>들어올 수 없어요</h2><p>${esc(e.message ?? e)}</p></div>`; return; }
  const role = B.me.role, staff = role !== 'student';
  const tabs = staff ? [['give', '뱃지 주기'], ['manage', '뱃지 만들기 · 관리'], ['log', role === 'ops' ? '전체 기록' : '내 뱃지 기록'], ...(role === 'ops' ? [['who', '학생별 보기']] : [])] : [];
  root.innerHTML = `${staff ? `<nav class="dy-nav">${tabs.map((t) => `<button data-tab="${t[0]}">${t[1]}</button>`).join('')}</nav>` : ''}
    <div id="bd-main"></div><div class="dy-toast" id="bd-toast" role="status"></div>`;
  main = $('bd-main');
  // 학생이 보관함을 열면 받은 뱃지 소식은 확인한 것으로
  if (!staff) markSeen(me, B.mine.map((a) => 'b:' + a.id));

  const badge = (id) => B.badges.find((b) => b.id === id);
  const student = (id) => B.students?.find((s) => s.id === id);
  const views = { shelf, give, manage, log, who: whoView };
  function go(t) { tab = t; root.querySelectorAll('.dy-nav button').forEach((x) => x.classList.toggle('on', x.dataset.tab === t)); views[t](); }
  async function reload(t) { B = await bd.boot(me); go(t); }

  // ───────── 학생: 내 뱃지 보관함 (관리자 학생별 보기에서도 같은 모양을 쓴다)
  function shelfHtml(badges, mine, forStaff) {
    const got = new Map(mine.map((a) => [a.badge, a]));
    const rows = KIND_ORDER.map((k) => {
      const list = badges.filter((b) => b.kind === k && (!forStaff || got.has(b.id)));
      if (!list.length) return '';
      return `<h3 class="bd-h">${KIND[k]} <small>${list.filter((b) => got.has(b.id)).length} / ${list.length}</small></h3>
        <div class="bd-grid">${list.map((b) => {
          const a = got.get(b.id), state = a ? 'got' : b.secret ? 'secret' : 'lock';
          return `<button class="bd-cell bd-c-${state}" data-act="open" data-id="${b.id}" aria-label="${esc(b.name)} ${a ? '받음' : '아직 못 받음'}">
            ${seal(b, state)}<b>${esc(b.name)}</b>
            <small>${a ? `${day(a.at)} · ${esc(a.giver)}` : state === 'secret' ? '받으면 공개돼요' : esc(b.subject || '획득 조건 보기')}</small></button>`;
        }).join('')}</div>`;
    }).join('');
    return rows || `<p class="muted">${forStaff ? '아직 받은 뱃지가 없어요.' : '아직 뱃지가 없어요.'}</p>`;
  }
  function shelf() {
    const n = B.mine.length;
    main.innerHTML = `<div class="card bd-shelf"><div class="bd-top"><h2>내 뱃지 <span class="bd-count">${n}</span></h2>
        <span class="muted">점선 칸은 아직 받지 않은 뱃지예요. 눌러서 받는 방법을 볼 수 있어요.</span></div>
      ${shelfHtml(B.badges, B.mine, false)}
      <div id="bd-detail"></div>
      <p class="hint bd-foot">내 뱃지는 나와 선생님만 볼 수 있어요. 학교생활기록부의 수상 기록과는 별개입니다.</p></div>`;
  }
  function detail(id, mine) {
    const b = badge(id), a = mine.find((x) => x.badge === id), state = a ? 'got' : b.secret ? 'secret' : 'lock';
    $('bd-detail').innerHTML = `<div class="bd-detail bd-d-${state}">${seal(b, state, 112)}<div>
      <p class="bd-kind">${KIND[b.kind]}${b.subject ? ' · ' + esc(b.subject) : ''}</p><h3>${esc(b.name)}</h3>
      ${a ? `<p><b>받은 날</b> ${day(a.at)} · <b>주신 선생님</b> ${esc(a.giver)}</p>${a.note ? `<p class="bd-note">“${esc(a.note)}”</p>` : ''}` : ''}
      ${state === 'secret' ? '<p class="muted">숨겨진 뱃지예요. 받으면 그림과 받는 방법이 공개돼요.</p>'
        : `<p class="bd-how"><b>${a ? '받는 방법' : '이렇게 하면 받을 수 있어요'}</b><br>${esc(b.about || '선생님이 정한 때에 줍니다')}</p>`}
      <button class="btn small ghost" data-act="closeDetail">닫기</button></div></div>`;
    $('bd-detail').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // ───────── 선생님: 뱃지 주기
  const grades = () => [...new Set(B.students.map((s) => s.grade))];
  const classes = (g) => [...new Set(B.students.filter((s) => !g || s.grade === g).map((s) => s.cls))].sort((a, b) => a - b);
  const hasBadge = (badgeId, sid) => B.awards.some((a) => a.badge === badgeId && a.student === sid);
  function give() {
    const mine = B.badges.filter((b) => b.canEdit && !b.archived);
    if (!mine.length) { main.innerHTML = `<div class="card"><h3>줄 수 있는 뱃지가 없어요</h3><p class="muted">${role === 'ops' ? '' : '교과 선생님은 직접 만든 뱃지를 줄 수 있어요. 학교상 · 행사 뱃지는 관리자가 줍니다. '}[뱃지 만들기 · 관리]에서 먼저 뱃지를 만들어 주세요.</p></div>`; return; }
    if (!mine.some((b) => b.id === giveSel.badge)) giveSel.badge = mine[0].id;
    const g = giveSel.grade || grades()[0] || '', c = giveSel.cls || classes(g)[0] || '';
    giveSel.grade = g; giveSel.cls = c;
    const list = B.students.filter((s) => s.grade === g && s.cls === c);
    main.innerHTML = `<div class="card bd-give">
      <h3>1. 뱃지 고르기</h3>
      <div class="bd-pick">${mine.map((b) => `<button class="bd-chip${b.id === giveSel.badge ? ' on' : ''}" data-act="pickBadge" data-id="${b.id}">${seal(b, 'got', 28)}<span>${esc(b.name)}</span></button>`).join('')}</div>
      <p class="muted bd-cond">획득 조건: ${esc(badge(giveSel.badge).about || '(적지 않음)')}</p>
      <h3>2. 학생 고르기</h3>
      <div class="dy-row bd-filter">
        <select id="bd_g" aria-label="학년">${grades().map((x) => `<option ${x === g ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
        <select id="bd_c" aria-label="반">${classes(g).map((x) => `<option value="${esc(x)}" ${x === c ? 'selected' : ''}>${esc(x)}반</option>`).join('')}</select>
        <button class="btn small ghost" data-act="allIn">이 반 모두 고르기</button><button class="btn small ghost" data-act="noneIn">고른 것 비우기</button>
      </div>
      <div class="bd-students">${list.map((s) => { const had = hasBadge(giveSel.badge, s.id);
        return `<label class="bd-st${had ? ' had' : ''}"><input type="checkbox" data-sid="${s.id}" ${had ? 'disabled' : giveSel.picked.has(s.id) ? 'checked' : ''}> ${esc(s.code)} ${esc(s.name)}${had ? ' <small>받음</small>' : ''}</label>`; }).join('') || '<p class="muted">이 반에 가입한 학생이 없어요.</p>'}</div>
      <h3>3. 한마디 <small class="muted">(적지 않아도 돼요 · 학생에게 보여요)</small></h3>
      <input id="bd_note" maxlength="100" placeholder="예: 모둠 친구를 끝까지 도왔어요">
      <div class="dy-row bd-go"><span class="muted" id="bd_n">${giveSel.picked.size}명 골랐어요</span><button class="btn" data-act="give">뱃지 주기</button></div></div>`;
    $('bd_g').onchange = (e) => { giveSel.grade = e.target.value; giveSel.cls = ''; give(); };
    $('bd_c').onchange = (e) => { giveSel.cls = e.target.value; give(); };
    main.querySelectorAll('[data-sid]').forEach((x) => { x.onchange = () => { x.checked ? giveSel.picked.add(x.dataset.sid) : giveSel.picked.delete(x.dataset.sid); $('bd_n').textContent = `${giveSel.picked.size}명 골랐어요`; }; });
  }

  // ───────── 뱃지 만들기 · 관리
  const blank = () => ({ id: '', name: '', kind: role === 'ops' ? 'school' : 'subject', subject: '', about: '', emoji: '🏅', image: null, secret: false, mode: 'contain', file: null });
  function manage() {
    const counts = (id) => B.awards.filter((a) => a.badge === id).length;
    const row = (b) => `<div class="item bd-row${b.archived ? ' bd-off' : ''}">${seal(b, 'got', 48)}
      <div><div class="bd-tags"><b>${esc(b.name)}</b><span class="pill gray">${KIND[b.kind]}${b.subject ? ' · ' + esc(b.subject) : ''}</span>${b.secret ? '<span class="pill gray">숨김</span>' : ''}${b.archived ? '<span class="pill st-수정">그만 줌</span>' : ''}</div>
        <span>${esc(b.about || '획득 조건을 적지 않았어요')}</span><span class="muted">만든 사람: ${esc(b.creator || '-')}${b.canEdit ? ` · 준 학생 ${counts(b.id)}명` : ''}</span></div>
      <div class="acts">${b.canEdit ? `<button class="btn small ghost" data-act="edit" data-id="${b.id}">고치기</button>
        <button class="btn small ghost" data-act="archive" data-id="${b.id}">${b.archived ? '다시 주기' : '그만 주기'}</button>
        <button class="btn small danger" data-act="remove" data-id="${b.id}">지우기</button>` : '<span class="muted">보기만</span>'}</div></div>`;
    const groups = KIND_ORDER.map((k) => { const l = B.badges.filter((b) => b.kind === k); return l.length ? `<h3 class="bd-h">${KIND[k]}</h3>${l.map(row).join('')}` : ''; }).join('');
    main.innerHTML = `<div id="bd-form"></div><div class="card"><div class="bd-top"><h3>모든 뱃지</h3><button class="btn small" data-act="newBadge">+ 새 뱃지 만들기</button></div>
      <p class="hint">${role === 'ops' ? '학교상 · 행사 뱃지(큰사람상, 체육대회 등)는 관리자 · 부관리자만 만들고 줍니다.' : '선생님은 교과 · 활동 뱃지를 직접 만들고 줄 수 있어요. 학교상 · 행사 뱃지는 관리자가 정해서 줍니다.'} 학생에게는 아직 받지 않은 뱃지도 점선 칸과 획득 조건으로 보여요.</p>${groups}</div>`;
    if (form) drawForm();
  }
  function drawForm() {
    const f = form, prev = { ...f, kind: f.kind };
    $('bd-form').innerHTML = `<div class="card bd-form"><h3>${f.id ? '뱃지 고치기' : '새 뱃지 만들기'}</h3>
      <div class="bd-form-grid"><div>
        <label for="bd_name">뱃지 이름</label><input id="bd_name" maxlength="30" value="${esc(f.name)}" placeholder="예: 체육대회 MVP, 훌륭한 실패">
        <label for="bd_kind">종류</label><select id="bd_kind">${KIND_ORDER.filter((k) => k !== 'school' || role === 'ops').map((k) => `<option value="${k}" ${k === f.kind ? 'selected' : ''}>${KIND[k]}</option>`).join('')}</select>
        ${f.kind === 'school' ? '' : `<label for="bd_sub">교과 · 동아리 이름</label><input id="bd_sub" maxlength="20" value="${esc(f.subject)}" placeholder="예: 미술">`}
        <label for="bd_about">획득 조건 <small class="muted">(학생에게 점선 칸과 함께 보여요)</small></label>
        <textarea id="bd_about" rows="3" maxlength="200" placeholder="예: 프로세스 저널에 실패와 다시 도전한 과정을 세 번 이상 기록하면 받을 수 있어요">${esc(f.about)}</textarea>
        <label class="bd-check"><input type="checkbox" id="bd_secret" ${f.secret ? 'checked' : ''}> 숨김 뱃지 — 받기 전까지 그림과 조건을 가리고 물음표로 보여 줘요</label>
      </div><div>
        <label>뱃지 그림</label>
        <div class="bd-up"><button class="btn small" data-act="pickImg">그림 올리기</button><input type="file" id="bd_file" accept="image/png,image/jpeg,image/webp,image/gif" hidden>
          ${f.image ? '<button class="btn small ghost" data-act="dropImg">그림 빼기</button>' : ''}</div>
        <p class="hint">PNG · JPG · WEBP · GIF, 10MB까지. 올리면 <b>정사각형 ${BADGE_SIZE}×${BADGE_SIZE}</b>으로 자동으로 맞춰요. 배경이 투명한 PNG가 가장 깔끔해요.</p>
        <div class="bd-mode" role="radiogroup" aria-label="맞추는 방법">
          <label><input type="radio" name="bd_mode" value="contain" ${f.mode === 'contain' ? 'checked' : ''}> 전체 보이기 <small>(잘리지 않음)</small></label>
          <label><input type="radio" name="bd_mode" value="cover" ${f.mode === 'cover' ? 'checked' : ''}> 꽉 채우기 <small>(가운데만 남김)</small></label></div>
        ${f.image ? '' : `<label>그림이 없을 때 쓸 표시</label><div class="bd-emojis">${EMOJIS.map((e) => `<button class="bd-e${e === f.emoji ? ' on' : ''}" data-act="emoji" data-id="${e}">${e}</button>`).join('')}</div>`}
        <div class="bd-preview" aria-label="미리 보기">
          <div>${seal(prev, 'got', 112)}<small>받은 뱃지</small></div>
          <div>${seal(prev, 'got', 48)}<small>작게</small></div>
          <div>${seal(prev, f.secret ? 'secret' : 'lock', 72)}<small>${f.secret ? '숨김(받기 전)' : '아직 못 받음'}</small></div>
        </div>
        <p class="muted" id="bd_imginfo">${f.info ?? ''}</p>
      </div></div>
      <div class="dy-row"><button class="btn" data-act="saveBadge">저장</button><button class="btn ghost" data-act="cancelForm">취소</button></div></div>`;
    const keep = () => { f.name = $('bd_name').value; f.subject = $('bd_sub')?.value ?? f.subject; f.about = $('bd_about').value; f.secret = $('bd_secret').checked; };
    $('bd_kind').onchange = (e) => { keep(); f.kind = e.target.value; drawForm(); };
    $('bd_secret').onchange = () => { keep(); drawForm(); };
    for (const id of ['bd_name', 'bd_sub', 'bd_about']) if ($(id)) $(id).oninput = keep;
    main.querySelectorAll('[name=bd_mode]').forEach((r) => { r.onchange = async () => { keep(); f.mode = r.value; if (f.file) await useFile(f.file); else drawForm(); }; });
    $('bd_file').onchange = async (e) => { keep(); const file = e.target.files[0]; e.target.value = ''; if (file) await useFile(file); };
    form.keep = keep;
    $('bd-form').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  async function useFile(file) {
    try {
      const r = await fitImage(file, form.mode);
      Object.assign(form, { file, image: r.url, info: `원본 ${r.w}×${r.h} → ${BADGE_SIZE}×${BADGE_SIZE} (${Math.round(r.url.length * 0.75 / 1024)}KB)으로 맞췄어요` });
    } catch (e) { toast(e); }
    drawForm();
  }

  // ───────── 기록
  function log() {
    const list = B.awards;
    main.innerHTML = `<div class="card"><div class="bd-top"><h3>${role === 'ops' ? '전체 뱃지 기록' : '내 뱃지 기록'} <small class="muted">${list.length}건</small></h3></div>
      <p class="hint">${role === 'ops' ? '모든 학생의 뱃지 기록입니다.' : '선생님이 만든 뱃지와 선생님이 준 기록만 보여요.'} 잘못 준 뱃지는 [거두기]로 되돌립니다.</p>
      ${list.map((a) => { const b = badge(a.badge), s = student(a.student);
        return `<div class="item bd-row">${b ? seal(b, 'got', 36) : ''}<div><b>${esc(s ? `${s.code} ${s.name}` : '(지운 학생)')}</b> · ${esc(b?.name ?? '')}
          <span>${day(a.at)} · ${esc(a.giver)}${a.note ? ` · “${esc(a.note)}”` : ''}</span></div>
          <div class="acts">${a.mine || role === 'ops' ? `<button class="btn small danger" data-act="revoke" data-id="${a.id}">거두기</button>` : ''}</div></div>`; }).join('') || '<p class="muted">아직 준 뱃지가 없어요.</p>'}</div>`;
  }

  // ───────── 관리자: 학생별 보기
  function whoView() {
    const g = who.grade || grades()[0] || '', c = who.cls || classes(g)[0] || '';
    who.grade = g; who.cls = c;
    const list = B.students.filter((s) => s.grade === g && s.cls === c);
    const n = (sid) => B.awards.filter((a) => a.student === sid).length;
    const sel = student(who.id);
    main.innerHTML = `<div class="card"><h3>학생별 뱃지 기록</h3>
      <div class="dy-row bd-filter"><select id="bw_g" aria-label="학년">${grades().map((x) => `<option ${x === g ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>
        <select id="bw_c" aria-label="반">${classes(g).map((x) => `<option value="${esc(x)}" ${x === c ? 'selected' : ''}>${esc(x)}반</option>`).join('')}</select></div>
      <div class="bd-students">${list.map((s) => `<button class="bd-st bd-stbtn${s.id === who.id ? ' on' : ''}" data-act="whoPick" data-id="${s.id}">${esc(s.code)} ${esc(s.name)} <small>${n(s.id)}개</small></button>`).join('') || '<p class="muted">이 반에 가입한 학생이 없어요.</p>'}</div></div>
      ${sel ? `<div class="card bd-shelf"><div class="bd-top"><h3>${esc(sel.code)} ${esc(sel.name)}의 뱃지 <span class="bd-count">${n(sel.id)}</span></h3></div>
        ${shelfHtml(B.badges, B.awards.filter((a) => a.student === sel.id), true)}
        ${B.awards.filter((a) => a.student === sel.id).map((a) => `<div class="item bd-row"><div><b>${esc(badge(a.badge)?.name ?? '')}</b><span>${day(a.at)} · ${esc(a.giver)}${a.note ? ` · “${esc(a.note)}”` : ''}</span></div>
          <div class="acts"><button class="btn small danger" data-act="revoke" data-id="${a.id}">거두기</button></div></div>`).join('')}</div>` : ''}`;
    $('bw_g').onchange = (e) => { who.grade = e.target.value; who.cls = ''; who.id = ''; whoView(); };
    $('bw_c').onchange = (e) => { who.cls = e.target.value; who.id = ''; whoView(); };
  }

  const acts = {
    open: (id) => { if (staff) return; detail(id, B.mine); },
    closeDetail: () => { $('bd-detail').innerHTML = ''; },
    pickBadge: (id) => { giveSel.badge = id; give(); },
    allIn: () => { B.students.filter((s) => s.grade === giveSel.grade && s.cls === giveSel.cls && !hasBadge(giveSel.badge, s.id)).forEach((s) => giveSel.picked.add(s.id)); give(); },
    noneIn: () => { giveSel.picked.clear(); give(); },
    give: () => {
      const ids = [...giveSel.picked].filter((sid) => !hasBadge(giveSel.badge, sid)), b = badge(giveSel.badge), note = $('bd_note').value.trim();
      if (!ids.length) return toast('뱃지를 줄 학생을 골라 주세요');
      const names = ids.map((sid) => student(sid)).filter(Boolean).map((s) => s.name);
      if (!sure(`'${b.name}' 뱃지를 ${ids.length}명에게 줄까요?\n\n${names.slice(0, 8).join(', ')}${names.length > 8 ? ` 외 ${names.length - 8}명` : ''}${note ? `\n\n한마디: ${note}` : ''}`, () => acts.give())) return;
      act(() => bd.give(me, b.id, ids, note), (n) => { giveSel.picked.clear(); return `${n}명에게 '${b.name}' 뱃지를 줬어요`; });
    },
    newBadge: () => { form = blank(); drawForm(); },
    edit: (id) => { const b = badge(id); form = { ...blank(), ...b, mode: 'contain', file: null, info: b.image ? `지금 그림: ${BADGE_SIZE}×${BADGE_SIZE}` : '' }; drawForm(); },
    cancelForm: () => { form = null; $('bd-form').innerHTML = ''; },
    pickImg: () => $('bd_file').click(),
    dropImg: () => { form.keep(); Object.assign(form, { image: null, file: null, info: '' }); drawForm(); },
    emoji: (e) => { form.keep(); form.emoji = e; drawForm(); },
    saveBadge: () => {
      form.keep();
      const p = { id: form.id || undefined, name: form.name.trim(), kind: form.kind, subject: form.subject.trim(), about: form.about.trim(), emoji: form.emoji, image: form.image, secret: form.secret };
      if (!p.name) return toast('뱃지 이름을 적어 주세요');
      if (!p.about && !sure('획득 조건을 적지 않았어요. 학생에게는 "선생님이 정한 때에 줍니다"로 보여요. 그대로 저장할까요?', () => acts.saveBadge())) return;
      act(async () => { await bd.saveBadge(me, p); form = null; }, form.id ? '뱃지를 고쳤어요' : '새 뱃지를 만들었어요');
    },
    archive: (id) => { const b = badge(id); act(() => bd.archive(me, id, !b.archived), b.archived ? '다시 줄 수 있게 했어요' : '그만 주기로 했어요. 이미 받은 학생에게는 그대로 남아요'); },
    remove: (id) => { const b = badge(id), n = B.awards.filter((a) => a.badge === id).length;
      if (sure(`'${b.name}' 뱃지를 지울까요?${n ? `\n이 뱃지를 받은 학생 ${n}명의 기록도 함께 지워지고 되돌릴 수 없습니다.\n더 주지 않으려면 [그만 주기]를 쓰세요.` : ''}`, () => acts.remove(id))) act(() => bd.remove(me, id), '지웠어요'); },
    revoke: (id) => { const a = B.awards.find((x) => x.id === id), s = student(a.student), b = badge(a.badge);
      if (sure(`${s ? s.name : '이 학생'}의 '${b?.name ?? ''}' 뱃지를 거둘까요?`, () => acts.revoke(id))) act(() => bd.revoke(me, id), '거뒀어요'); },
    whoPick: (id) => { who.id = id; whoView(); },
  };
  root.onclick = (e) => {
    const t = e.target.closest('[data-tab]'); if (t) return go(t.dataset.tab);
    const el = e.target.closest('[data-act]'); if (el) { e.preventDefault(); acts[el.dataset.act](el.dataset.id, el); }
  };
  go(staff ? 'give' : 'shelf');
}

// 첫 화면 '내 뱃지' 버튼에 쓸 숫자 (학생만): { got, total }
export async function badgeCount(me) {
  if (me.kind !== 'student') return null;
  const r = await bd.boot(me).catch(() => null);
  return r ? { got: r.mine.length, total: r.badges.length } : null;
}
