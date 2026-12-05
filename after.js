// 자율동아리(방과후) — 방과후관리자의 방
//   프로그램(동아리)을 넣고, 학생 명단을 넣고, 강사에게 줄 "출석 링크"를 복사한다
//   강사가 링크에서 적은 출석과 지도 내용은, 달을 골라 학교 양식(출석부 및 강의확인서 + 지도안)으로 인쇄한다
import { aft, schoolYear } from './after-api.js';
import { DEMO } from './api.js';
import { makeXlsx } from './xlsx.js';
import { sure } from './ask.js';

// 인쇄 양식 맨 위에 들어가는 글 (학교 양식이 바뀌면 여기만 고친다)
const MOTTO = '나를 가꾸고 남을 배려하는 세움.나눔 인간 육성', SCHOOL = '회현중학교', KIND = '방과 후 학교 동아리 활동(특기 적성 교육)';
const COLS = 16, ROWS = 24, PLAN_ROWS = 8;   // 출석부 한 장의 날짜 칸 · 학생 줄, 지도안 한 장의 줄

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const md = (iso) => { const [, m, d] = iso.split('-').map(Number); return [m, d]; };
const chunk = (list, n) => { const out = []; for (let i = 0; i < Math.max(list.length, 1); i += n) out.push(list.slice(i, i + n)); return out; };
const linkOf = (token) => `${location.origin}${location.pathname}${DEMO ? '?demo' : ''}#/att/${token}`;
function saveBlob(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }

// ───────── 인쇄 양식: 한 프로그램의 한 달 치 (출석부 장들 + 지도안 장들)
function sheets(D, ym) {
  const p = D.program, [y, m] = ym.split('-').map(Number), list = D.sessions.filter((s) => s.day.startsWith(ym));
  if (!list.length) return '';
  const cols = list.flatMap((s) => [...Array(p.hours).keys()].map((h) => ({ s, h })));
  const first = md(list[0].day), last = md(list[list.length - 1].day);
  const period = `${y}년 ${first[0]}월 ${first[1]}일 ~ ${last[0]}월 ${last[1]}일`;
  const colParts = chunk(cols, COLS), rowParts = chunk(D.students, ROWS), pages = colParts.length * rowParts.length;
  const fill = (arr, n, blank) => [...arr, ...Array(Math.max(0, n - arr.length)).fill(blank)];
  let n = 0;
  const attend = rowParts.flatMap((rows, ri) => colParts.map((cs) => `<section class="sheet">
      <div class="sh-top"><span>${esc(MOTTO)}</span><b>${esc(SCHOOL)}</b></div>
      <p class="sh-kind">${esc(KIND)}</p>
      <h1 class="sh-title">[ ${esc(p.name)} ] 부 &nbsp; &lt; ${m} &gt;월 출석부</h1>
      <table class="sh-sign"><tr><td rowspan="2" class="v">결<br>재</td><th>계</th><th>교 무</th><th>교 감</th></tr><tr><td></td><td><span>전결</span></td><td><span>전결</span></td></tr></table>
      <div class="sh-box"><h2>출석부 및 강의확인서 &lt; ${m} 월 &gt;</h2>
      <table class="sh-main"><colgroup><col style="width:4.5%"><col style="width:9%"><col style="width:12%">${'<col>'.repeat(COLS)}<col style="width:7.5%"></colgroup>
        <tr><th colspan="3">프로그램명</th><td colspan="${COLS - 6}">${esc(p.name)}</td><th colspan="3">확인자</th><td colspan="4" class="r">${esc(p.teacher)} &nbsp;(인)</td></tr>
        <tr><th colspan="3">장 &nbsp; &nbsp; 소</th><td colspan="${COLS + 1}">${esc(p.place)}</td></tr>
        <tr><th colspan="3">운 영 기 간</th><td colspan="${COLS + 1}">${period}</td></tr>
        <tr><th colspan="3">수업시간</th><td colspan="${COLS}">${esc(p.time)} (${p.hours}시간)</td><th rowspan="2">비고</th></tr>
        <tr class="days"><th colspan="3">수업일자 (월/일)</th>${fill(cs.map((c) => { const [mm, dd] = md(c.s.day); return `<td><i>${mm}</i><b>${dd}</b></td>`; }), COLS, `<td><i>${m}</i></td>`).join('')}</tr>
        <tr><th>순</th><th>학번</th><th>이름</th><td colspan="${COLS}"></td><td></td></tr>
        ${fill(rows, ROWS, null).map((st, i) => `<tr><td>${ri * ROWS + i + 1}</td><td>${esc(st?.code ?? '')}</td><td>${esc(st?.name ?? '')}</td>${fill(cs.map((c) => `<td class="mk">${st ? (((c.s.marks[st.id] ?? 0) >> c.h) & 1 ? '○' : '／') : ''}</td>`), COLS, '<td></td>').join('')}<td></td></tr>`).join('')}
        <tr class="sig"><th colspan="3">강사확인(서명)</th>${'<td></td>'.repeat(COLS)}<td>${++n}/${pages}쪽</td></tr></table>
      <div class="sh-note"><p>※ 출석부의 작성 시 유의 사항 ※</p><p>1) 출석- ○, &nbsp; 결석- ／</p><p>2) 강사확인(서명)은 강사가 반드시 직접 서명할 것</p><p>3) 프로그램 시간대별로 작성 (1시간에 1칸씩, 2시간이면 2칸)</p></div></div></section>`));
  const plan = chunk(list, PLAN_ROWS).map((part) => `<section class="sheet">
      <div class="sh-top"><span>${esc(MOTTO)}</span><b>${esc(SCHOOL)}</b></div>
      <table class="sh-plan"><tr><th colspan="3" class="name">${esc(p.name)}</th></tr><tr><th style="width:16%">날짜</th><th>지도내용 및 특기사항</th><th style="width:10%">서명란</th></tr>
        ${fill(part, PLAN_ROWS, null).map((s) => `<tr><td>${s ? md(s.day).join('. ') : ''}</td><td class="l">${esc(s?.topic ?? '')}</td><td>(인)</td></tr>`).join('')}</table></section>`);
  return attend.join('') + plan.join('');
}

export async function mountAfter(root, me) {
  const now = new Date();
  let B, year = schoolYear(), form = null, view = 'list', ym = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`, printing = null, busy = false;
  const $ = (id) => root.querySelector('#' + id);
  const toast = (m) => { const t = $('as-toast'); if (!t) return; t.textContent = String(m?.message ?? m); t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => (t.style.display = 'none'), 3500); };
  const act = async (work, done) => { if (busy) return; busy = true; try { const msg = await work(); form = null; B = await aft.boot(me, year); draw(); toast(done ?? msg); } catch (e) { toast(e); } finally { busy = false; } };

  root.innerHTML = '<div class="card">불러오는 중…</div>';
  try { B = await aft.boot(me, year); }
  catch (e) { root.innerHTML = `<div class="card"><h2>들어올 수 없어요</h2><p>${esc(e.message ?? e)}</p><p class="muted">서버에 0014_afterschool.sql 을 아직 실행하지 않았다면 먼저 실행해 주세요.</p></div>`; return; }
  const prog = (id) => B.programs.find((p) => p.id === id);

  const programForm = (f) => `<div class="rs-form rs-inline"><h3>${f.id ? '프로그램 고치기' : '프로그램 넣기'}</h3>
      <div class="row2"><div><label for="as_name">프로그램 이름</label><input id="as_name" maxlength="40" value="${esc(f.name)}" placeholder="예: 축구"></div>
      <div><label for="as_teacher">강사 이름</label><input id="as_teacher" maxlength="40" value="${esc(f.teacher)}" placeholder="예: 홍길동"></div></div>
      <div class="row2"><div><label for="as_place">장소</label><input id="as_place" maxlength="40" value="${esc(f.place)}" placeholder="예: 운동장"></div>
      <div><label for="as_time">수업시간</label><input id="as_time" maxlength="40" value="${esc(f.time)}" placeholder="예: 16:30 ~ 18:00"></div></div>
      <label for="as_hours">하루 수업 시간 수 (출석부에 1시간마다 한 칸)</label>
      <select id="as_hours">${[1, 2, 3, 4].map((n) => `<option value="${n}" ${n === (f.hours ?? 2) ? 'selected' : ''}>${n}시간</option>`).join('')}</select>
      <div class="dy-row"><button class="btn" data-as="saveProgram">${f.id ? '저장' : '넣기'}</button><button class="btn ghost" data-as="cancel">취소</button></div></div>`;
  const studentForm = (f) => `<div class="rs-form rs-inline"><h3>'${esc(prog(f.id).name)}' 학생 명단</h3>
      <label for="as_list">한 줄에 한 명씩 "학번 이름". 엑셀에서 학번 · 이름 두 칸을 복사해 붙여도 됩니다. 여기 적힌 대로 명단이 맞춰집니다 (빠진 학생은 출석 기록도 지워집니다)</label>
      <textarea id="as_list" rows="10" placeholder="1219 홍길동&#10;1312 김하늘">${esc(f.text)}</textarea>
      <div class="dy-row"><button class="btn" data-as="saveStudents">명단 저장</button><button class="btn ghost" data-as="cancel">취소</button></div></div>`;

  function listHtml() {
    const card = (p) => `<div class="card as-card"><div class="as-head"><h3>${esc(p.name)}</h3><span class="pill ${p.students ? 'mint' : ''}">학생 ${p.students}명</span><span class="pill gray">수업 ${p.sessions}회</span></div>
        <p class="muted">${esc([p.teacher && '강사 ' + p.teacher, p.place, p.time, `하루 ${p.hours}시간`].filter(Boolean).join(' · '))}</p>
        ${form?.kind === 'program' && form.id === p.id ? programForm(form) : form?.kind === 'students' && form.id === p.id ? studentForm(form) : `<div class="dy-row">
          <button class="btn small" data-as="copy" data-id="${p.id}">출석 링크 복사</button>
          <a class="btn small ghost" href="${esc(linkOf(p.token))}" target="_blank" rel="noopener">출석부 열기</a>
          <button class="btn small ghost" data-as="students" data-id="${p.id}">학생 명단</button>
          <button class="btn small ghost" data-as="print" data-id="${p.id}">출석부 인쇄</button>
          <button class="btn small ghost" data-as="edit" data-id="${p.id}">고치기</button>
          <button class="btn small ghost" data-as="reset" data-id="${p.id}">링크 다시 만들기</button>
          <button class="btn small danger" data-as="del" data-id="${p.id}">지우기</button></div>`}</div>`;
    return `<div class="note"><b>쓰는 순서</b> ① 프로그램 넣기 → ② 학생 명단 넣기 → ③ <b>출석 링크 복사</b>해서 강사에게 보내기 → ④ 달이 끝나면 <b>출석부 인쇄</b>.<br>
        강사는 로그인 없이 링크로 들어옵니다. 링크를 아는 사람은 그 프로그램 학생의 학번 · 이름을 볼 수 있으니 강사에게만 보내 주세요.</div>
      <div class="as-bar"><b>${year}학년도</b>
        <label class="as-month">인쇄할 달 <input id="as_ym" type="month" value="${ym}"></label>
        <button class="btn small" data-as="printAll" ${B.programs.length ? '' : 'disabled'}>모든 프로그램 출석부 인쇄</button>
        <button class="btn small ghost" data-as="excel" ${B.programs.length ? '' : 'disabled'}>명단 · 출석 현황 엑셀</button></div>
      ${B.programs.map(card).join('') || '<div class="card muted">아직 프로그램이 없어요. 아래 버튼으로 넣어 주세요.</div>'}
      ${form?.kind === 'program' && !form.id ? `<div class="card">${programForm(form)}</div>` : '<button class="rs-add big" data-as="new">+ 프로그램 넣기</button>'}`;
  }
  const printHtml = () => `<div class="dy-row rs-admin as-noprint"><button class="btn small ghost" data-as="back">← 목록으로</button><button class="btn" data-as="doPrint">인쇄하기</button>
      <span class="muted">${printing.count}장 · A4 세로. 인쇄 창에서 "머리글/바닥글"을 끄면 양식만 나옵니다. 서명 · 도장 칸은 비워 두었습니다.</span></div>
    <div class="sheets">${printing.html}</div>`;

  function draw() {
    root.innerHTML = (view === 'print' ? printHtml() : listHtml()) + '<div class="dy-toast" id="as-toast" role="status"></div>';
  }

  async function showPrint(ids) {
    if (busy) return; busy = true;
    try {
      let html = ''; const skipped = [];
      for (const id of ids) { const h = sheets(await aft.detail(me, id), ym); if (h) html += h; else skipped.push(prog(id).name); }
      if (!html) return toast(`${ym.replace('-', '년 ')}월에 저장된 출석이 없어요. 위의 "인쇄할 달"을 확인해 주세요`);
      printing = { html, count: (html.match(/<section class="sheet"/g) ?? []).length }; view = 'print'; draw(); scrollTo(0, 0);
      if (skipped.length) toast(`이 달에 출석이 없어 뺀 프로그램: ${skipped.join(', ')}`);
    } catch (e) { toast(e); } finally { busy = false; }
  }

  function parseStudents(text) {
    const rows = [], seen = new Set();
    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const m = /^\s*(\d{3,6})[\s,]+(.+?)\s*$/.exec(line);
      if (!m) throw new Error(`"학번 이름" 꼴이 아닌 줄이 있어요: ${line.trim()}`);
      if (seen.has(m[1])) throw new Error(`학번이 두 번 나와요: ${m[1]}`);
      seen.add(m[1]); rows.push({ code: m[1], name: m[2].replace(/[\s,]+/g, ' ') });
    }
    return rows;
  }

  const acts = {
    cancel: () => { form = null; draw(); },
    new: () => { form = { kind: 'program', name: '', teacher: '', place: '', time: '16:30 ~ 18:00', hours: 2, sort: B.programs.length }; draw(); $('as_name')?.focus(); },
    edit: (id) => { form = { kind: 'program', ...prog(id) }; draw(); },
    saveProgram: () => {
      const p = { id: form.id, year, sort: form.sort ?? 0, name: $('as_name').value.trim(), teacher: $('as_teacher').value.trim(), place: $('as_place').value.trim(), time: $('as_time').value.trim(), hours: Number($('as_hours').value) };
      if (!p.name) return toast('프로그램 이름을 적어 주세요');
      act(() => aft.saveProgram(me, p), form.id ? '저장했어요' : '넣었어요. 이제 학생 명단을 넣어 주세요');
    },
    del: (id) => { const p = prog(id); if (sure(`'${p.name}' 프로그램을 지울까요?\n학생 명단 ${p.students}명과 출석 기록 ${p.sessions}회가 모두 지워지고 되돌릴 수 없습니다.`)) act(() => aft.deleteProgram(me, id), '지웠어요'); },
    students: async (id) => { try { const d = await aft.detail(me, id); form = { kind: 'students', id, text: d.students.map((s) => `${s.code} ${s.name}`).join('\n') }; draw(); } catch (e) { toast(e); } },
    saveStudents: () => {
      let rows; try { rows = parseStudents($('as_list').value); } catch (e) { return toast(e); }
      const id = form.id, gone = prog(id).students - rows.length;
      const go = () => act(async () => { const r = await aft.setStudents(me, id, rows); return `명단을 저장했어요 (새로 ${r.added}명, 뺀 학생 ${r.removed}명)`; });
      if (gone > 0 && prog(id).sessions > 0) { if (sure(`명단이 ${gone}명 줄어듭니다. 빠진 학생의 출석 기록도 지워집니다. 계속할까요?`, go)) go(); } else go();
    },
    copy: async (id) => {
      const url = linkOf(prog(id).token);
      try { await navigator.clipboard.writeText(url); toast(`'${prog(id).name}' 출석 링크를 복사했어요. 강사에게 붙여 넣어 보내 주세요`); }
      catch { form = null; draw(); window.prompt?.('아래 주소를 복사해 강사에게 보내 주세요', url); }
    },
    reset: (id) => { if (sure(`'${prog(id).name}' 의 출석 링크를 새로 만들까요?\n지금 링크는 더 이상 열리지 않습니다. 강사에게 새 링크를 다시 보내야 합니다.`)) act(() => aft.resetToken(me, id), '링크를 새로 만들었어요. "출석 링크 복사"로 다시 보내 주세요'); },
    print: (id) => showPrint([id]),
    printAll: () => showPrint(B.programs.map((p) => p.id)),
    back: () => { view = 'list'; printing = null; draw(); },
    doPrint: () => window.print(),
    excel: async () => {
      try {
        const rows = [['프로그램', '강사', '학번', '이름', '출석한 시간', '수업한 시간', '수업한 날']];
        for (const p of B.programs) {
          const d = await aft.detail(me, p.id), total = d.sessions.length * p.hours;
          for (const s of d.students) rows.push([p.name, p.teacher, s.code, s.name, d.sessions.reduce((n, x) => n + [...Array(p.hours).keys()].filter((h) => ((x.marks[s.id] ?? 0) >> h) & 1).length, 0), total, d.sessions.length]);
        }
        saveBlob(await makeXlsx(rows, [16, 10, 8, 10, 12, 12, 10]), `${year}학년도 방과후 명단 및 출석 현황.xlsx`);
      } catch (e) { toast(e); }
    },
  };
  root.onclick = (e) => { const el = e.target.closest('[data-as]'); if (el && !el.disabled) acts[el.dataset.as](el.dataset.id); };
  root.onchange = (e) => { if (e.target.id === 'as_ym' && e.target.value) ym = e.target.value; };
  draw();
}
