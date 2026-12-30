// 점수 입력 (#/scores?task=…&g=…&c=…)
//   과제를 만든 선생님 · 함께 입력하는 선생님이 반별로 기준 점수(0~8)와 근거 메모를 적는다.
//   학생 이름 · 점수는 이 화면과 서버에만 있고 AI 에는 보내지 않는다.
import { h, run, fill, subtabs, hashQuery, download } from './dom.js';
import { sure, tell } from './ask.js';
import { assess } from './assess-api.js';
import { SCHOOL } from './school.js';
import { criterionTitle, levelTone, classLabel, fmtDay, curSem, setSem, taskSem, semLabel } from './assess-schema.js';
import { ASSESS_TABS } from './tasks.js';

const year = () => Number(sessionStorage.getItem('at_year') || SCHOOL.currentYear);

export async function mountScores(root) {
  const q = hashQuery(), y = year();
  const [tasks, classes] = await Promise.all([assess.tasks(y), assess.classes()]);
  const sem = curSem();   // 0 = 모든 학기
  const mine = tasks.filter((t) => t.canScore && t.kind === '총괄평가' && (!sem || taskSem(t) === sem || t.id === q.task));
  const task = mine.find((t) => t.id === q.task) || mine[0];
  const cls = task ? classes.filter((c) => task.grades.includes(Number(c.grade))).sort((a, b) => a.grade - b.grade || String(a.cls).localeCompare(String(b.cls), 'ko', { numeric: true })) : [];
  const pick = cls.find((c) => String(c.grade) === q.g && String(c.cls) === q.c) || cls[0];
  const go = (o) => { const p = new URLSearchParams({ task: task?.id || '', g: pick?.grade ?? '', c: pick?.cls ?? '', ...o }); location.hash = '#/scores?' + p; };

  let students = [], data = {}, notes = {}, changed = new Set();
  if (task && pick) {
    const [ros, sc] = await Promise.all([assess.roster(y, pick.grade, pick.cls), assess.scores(task.id, pick.grade, pick.cls)]);
    students = ros;
    for (const s of sc) { data[`${s.student}|${s.criterion}`] = s.score; if (s.note) notes[s.student] = s.note; }
  }
  const crit = task?.criteria || [];
  const val = (st, c) => data[`${st}|${c}`] ?? '';

  function summary() {
    return h('div', { class: 'stat-row' }, crit.map((c) => {
      const v = students.map((s) => val(s.email, c)).filter((x) => x !== '').map(Number);
      const avg = v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : '-';
      const dist = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => v.filter((x) => x === n).length), max = Math.max(1, ...dist);
      return h('div', { class: 'stat' }, h('span', {}, `기준 ${c} · ${criterionTitle(task.subject, task.unitGrade, c)}`), h('b', {}, avg), h('small', {}, `${v.length}/${students.length}명 입력`),
        h('div', { class: 'bars', 'aria-label': `기준 ${c} 점수 분포` }, dist.map((n, i) => h('i', { style: `height:${Math.round((n / max) * 100)}%`, title: `${i}점 ${n}명` }))));
    }));
  }
  async function saveAll(btn) {
    if (!changed.size) return tell('바뀐 점수가 없습니다');
    const rows = [];
    for (const key of changed) { const [student, c] = key.split('|'); rows.push({ student, criterion: c, score: val(student, c), note: notes[student] || '' }); }
    await run(btn, async () => { await assess.saveScores(task.id, rows); changed.clear(); draw(); const m = root.querySelector('.saved-msg'); if (m) m.textContent = `${rows.length}칸 저장했습니다`; });
  }
  function csv() {
    const head = ['번호', '학번', '이름', ...crit.map((c) => '기준 ' + c), '메모'];
    const lines = [head.join(','), ...students.map((s) => [s.num, s.code, s.name, ...crit.map((c) => val(s.email, c)), `"${String(notes[s.email] || '').replaceAll('"', '""')}"`].join(','))];
    download(`${task.title}_${classLabel(pick.grade, pick.cls)}.csv`, lines.join('\n'));
  }

  function draw() {
    fill(root,
      h('div', { class: 'no-print' }, subtabs(ASSESS_TABS, '#/scores')),
      h('div', { class: 'ed-head no-print' }, h('div', {}, h('p', { class: 'eyebrow' }, `${y}학년도 · 점수 입력`), h('h1', {}, task ? task.title : '점수를 입력할 과제가 없습니다'),
        task && h('p', { class: 'muted small' }, `${task.subject} · ${task.unitTitle} · ${task.kind}${task.start ? ` · ${fmtDay(task.start)} ~ ${fmtDay(task.end)}` : ''}`)),
        task && h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn ghost small', onclick: csv }, 'CSV 내려받기'), h('button', { type: 'button', class: 'btn ghost small', onclick: () => print() }, '평가표 인쇄'),
          h('button', { type: 'button', class: 'btn small', onclick: (e) => saveAll(e.currentTarget) }, `저장${changed.size ? ` (${changed.size})` : ''}`), h('span', { class: 'saved-msg', role: 'status' }))),
      !task ? h('p', { class: 'note' }, `${sem ? semLabel(sem) + '에 ' : ''}내가 만들었거나 함께 입력하도록 공유받은 총괄평가 과제가 없습니다. `, h('a', { href: '#/tasks' }, '평가 과제 만들기'),
          sem ? h('button', { type: 'button', class: 'link', style: 'margin-left:10px', onclick: () => { setSem(0); go({ task: '', g: '', c: '' }); } }, '모든 학기 보기') : null)
      : h('div', {},
        h('div', { class: 'filters no-print', style: 'grid-template-columns: 140px 2fr 1fr' },
          h('select', { 'aria-label': '학기', onchange: (e) => { setSem(e.target.value); go({ task: '', g: '', c: '' }); } },
            [[0, '모든 학기'], [1, '1학기'], [2, '2학기']].map(([v, l]) => h('option', { value: v, selected: v === sem }, l))),
          h('select', { 'aria-label': '평가 과제', onchange: (e) => { if (changed.size && !sure('저장하지 않은 점수가 있습니다. 그래도 다른 과제로 갈까요?')) { e.target.value = task.id; return; } go({ task: e.target.value, g: '', c: '' }); } },
            mine.map((t) => h('option', { value: t.id, selected: t.id === task.id }, `${t.title} (${t.subject} · ${semLabel(taskSem(t))})`))),
          h('select', { 'aria-label': '반', onchange: (e) => { const [g, c] = e.target.value.split('|'); go({ g, c }); } },
            cls.length ? cls.map((c) => h('option', { value: `${c.grade}|${c.cls}`, selected: c === pick }, classLabel(c.grade, c.cls))) : h('option', {}, '이 학년의 반이 없습니다'))),
        !task.grades.length && h('p', { class: 'note warn' }, '이 과제에 "점수를 입력할 학년"이 없습니다. 평가 과제의 기본 정보에서 학년을 골라 주세요.'),
        pick && h('h2', { class: 'print-only' }, `${task.title} · ${classLabel(pick.grade, pick.cls)}`),
        students.length > 0 && summary(),
        pick && h('div', { class: 'table-wrap' }, h('table', { class: 'score-table' },
          h('thead', {}, h('tr', {}, h('th', {}, '번호'), h('th', {}, '이름'), crit.map((c) => h('th', { title: criterionTitle(task.subject, task.unitGrade, c) }, `기준 ${c}`)), h('th', {}, '근거 메모'))),
          h('tbody', {}, students.length ? students.map((s) => h('tr', {},
            h('td', {}, s.num), h('td', {}, h('b', {}, s.name), h('small', { class: 'muted' }, ' ' + s.code)),
            crit.map((c) => h('td', {}, h('select', { class: 'lv ' + levelTone(val(s.email, c)), 'aria-label': `${s.name} 기준 ${c}`,
              onchange: (e) => { data[`${s.email}|${c}`] = e.target.value === '' ? '' : Number(e.target.value); changed.add(`${s.email}|${c}`); e.target.className = 'lv ' + levelTone(data[`${s.email}|${c}`]); root.querySelector('.ed-head .btn:not(.ghost)').textContent = `저장 (${changed.size})`; } },
              h('option', { value: '' }, '-'), [0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => h('option', { value: n, selected: String(val(s.email, c)) === String(n) }, n))))),
            h('td', {}, h('input', { type: 'text', value: notes[s.email] || '', placeholder: '관찰 근거 (선택)', 'aria-label': `${s.name} 근거 메모`,
              oninput: (e) => { notes[s.email] = e.target.value; crit.forEach((c) => { if (val(s.email, c) !== '') changed.add(`${s.email}|${c}`); }); } }))))
            : h('tr', {}, h('td', { colspan: crit.length + 3 }, '이 반의 학생 명단이 없습니다. 회현 아고라 관리자가 학생 명단(학번 · 이름)을 올리면 나타납니다.')))))));
  }
  draw();
}
