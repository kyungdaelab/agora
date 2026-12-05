// 방과후 출석 체크 — 강사가 로그인 없이 "출석 링크"(#/att/토큰)로 들어오는 화면
//   날짜를 고르고, 학생마다 시간별로 ○(출석) / ／(결석)을 눌러 고친 뒤 지도 내용을 적고 저장한다
//   처음 여는 날은 모두 출석으로 시작한다. 이미 저장한 날을 고르면 그날 것을 고칠 수 있다
import { aft } from './after-api.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const DOW = '일월화수목금토';
const label = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${m}월 ${d}일(${DOW[new Date(y, m - 1, d).getDay()]})`; };

export async function mountAttend(root, token) {
  let B, day = today(), marks = {}, topic = '', dirty = false;
  const $ = (id) => root.querySelector('#' + id);
  const toast = (m) => { const t = $('at-toast'); if (!t) return; t.textContent = String(m?.message ?? m); t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => (t.style.display = 'none'), 3500); };

  root.innerHTML = '<div class="card">불러오는 중…</div>';
  try { B = await aft.open(token); }
  catch (e) { root.innerHTML = `<div class="card"><h2>출석부를 열 수 없어요</h2><p>${esc(e.message ?? e)}</p></div>`; return; }

  const full = () => (1 << B.program.hours) - 1;
  const session = (d) => B.sessions.find((x) => x.day === d);
  // 고른 날의 출석을 불러온다. 저장한 적 없는 날은 모두 출석
  function pick(d) {
    day = d; const s = session(d); topic = s?.topic ?? '';
    marks = Object.fromEntries(B.students.map((st) => [st.id, s ? (s.marks[st.id] ?? 0) : full()]));
    dirty = false;
  }
  pick(day);

  function draw() {
    const p = B.program, hours = [...Array(p.hours).keys()], saved = !!session(day);
    const absent = B.students.filter((st) => marks[st.id] !== full()).length;
    root.innerHTML = `<div class="card at-head"><h2>${esc(p.name)} 출석부</h2>
        <p class="muted">${esc([p.teacher && p.teacher + ' 선생님', p.place, p.time, `하루 ${p.hours}시간`].filter(Boolean).join(' · '))}</p>
        <label for="at_day">수업한 날</label><input id="at_day" type="date" value="${day}" max="${today()}">
        ${B.sessions.length ? `<div class="at-days"><span class="muted">저장한 날</span>${B.sessions.slice(-12).map((s) => `<button class="${s.day === day ? 'on' : ''}" data-at="day" data-id="${s.day}">${label(s.day)}</button>`).join('')}</div>` : ''}</div>
      <div class="card"><div class="at-top"><h3>${label(day)} <span class="pill ${saved ? 'mint' : ''}">${saved ? '저장됨' : '아직 저장 안 함'}</span></h3>
          <span class="muted">출석 ${B.students.length - absent}명 · 결석(일부 포함) ${absent}명</span></div>
        <p class="muted">이름 옆 칸을 누르면 ○(출석)과 ／(결석)이 바뀝니다.${p.hours > 1 ? ' 칸 하나가 한 시간입니다.' : ''}</p>
        <div class="dy-row"><button class="btn small ghost" data-at="all" data-id="1">모두 출석</button><button class="btn small ghost" data-at="all" data-id="0">모두 결석</button></div>
        ${B.students.map((st, n) => `<div class="line at-row"><span class="at-no">${n + 1}</span><span class="at-code">${esc(st.code)}</span><b class="at-name">${esc(st.name)}</b>
          <span class="at-marks">${hours.map((h) => { const on = (marks[st.id] >> h) & 1; return `<button class="at-mark ${on ? 'on' : 'off'}" data-at="mark" data-id="${st.id}" data-h="${h}" aria-label="${esc(st.name)} ${h + 1}교시 ${on ? '출석' : '결석'}">${on ? '○' : '／'}</button>`; }).join('')}</span></div>`).join('')
          || '<p class="muted">아직 학생 명단이 없어요. 담당 선생님께 알려 주세요.</p>'}
        <label for="at_topic">지도 내용 및 특기사항</label><textarea id="at_topic" rows="3" maxlength="500" placeholder="예: 기본기 연습 및 연습 경기">${esc(topic)}</textarea>
        <div class="dy-row"><button class="btn" data-at="save">${saved ? '고친 내용 저장' : '출석 저장'}</button></div></div>
      <div class="note">이 주소는 ${esc(p.name)} 강사 선생님만 쓰는 주소입니다. 학생 이름이 보이니 다른 사람에게 알려 주지 말아 주세요.</div>
      <div class="dy-toast" id="at-toast" role="status"></div>`;
  }

  const keep = () => { topic = $('at_topic')?.value ?? topic; };
  const acts = {
    mark: (id, el) => { keep(); marks[id] ^= 1 << Number(el.dataset.h); dirty = true; draw(); },
    all: (v) => { keep(); for (const st of B.students) marks[st.id] = v === '1' ? full() : 0; dirty = true; draw(); },
    day: (d) => { pick(d); draw(); },
    save: async (_, el) => {
      keep(); el.disabled = true;
      try { await aft.save(token, day, topic, marks); B = await aft.open(token); pick(day); draw(); toast('저장했어요'); }
      catch (e) { el.disabled = false; toast(e); }
    },
  };
  root.onclick = (e) => { const el = e.target.closest('[data-at]'); if (el) acts[el.dataset.at](el.dataset.id, el); };
  root.onchange = (e) => { if (e.target.id === 'at_day' && e.target.value) { pick(e.target.value); draw(); } };
  addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });
  draw();
}
