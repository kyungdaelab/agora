// 성적 화면 (학기별 + 학년 종합)
//   #/growth  성장 추적: 한 반 · 한 과목에서 학생마다 기준별 점수가 과제를 거치며 어떻게 변했는지 (모든 학기 · 1학기 · 2학기)
//   #/final   과목별 성적: 최종 단계(A~D) · 등급(1~7) · 과목 의견 · 과목별 성적표 인쇄 — 1학기 · 2학기 · 학년 종합을 따로 정한다
//   #/report  종합 성적표: 한 학생의 모든 과목 최종 단계 · 등급 · 담임 의견 (담임 · 관리자) — 1학기 · 2학기 · 학년 종합
//   학기 추천: 그 학기의 총괄평가 점수(최근 두 번 평균). 학년 종합 추천: 1 · 2학기 최종 단계의 평균(없으면 1년 과제 점수).
//   점수 · 이름은 AI 에 보내지 않는다. 의견은 선생님이 쓴다.
import { h, run, fill, subtabs, hashQuery } from './dom.js';
import { tell } from './ask.js';
import { api } from './api.js';
import { assess } from './assess-api.js';
import { SCHOOL, jointGroupOf, groupSubjects } from './school.js';
import { CRITERIA, criterionTitle, ibGrade, suggestLevel, levelTone, classLabel, gradeLabel, fmtDay, curSem, setSem, taskSem, semLabel } from './assess-schema.js';

export const GRADE_TABS = [['#/growth', '성장 추적'], ['#/final', '과목별 성적'], ['#/report', '종합 성적표']];
const year = () => Number(sessionStorage.getItem('at_year') || SCHOOL.currentYear);
const byClass = (a, b) => a.grade - b.grade || String(a.cls).localeCompare(String(b.cls), 'ko', { numeric: true });
const isSum = (t) => (t.kind || '총괄평가') === '총괄평가';
const semOf = (x) => Number(x?.semester) || 0;

// 과목 · 반 · 학기 고르기 (내 단원이 있는 과목을 먼저). semMode: 'filter' = 모든 학기 · 1 · 2, 'report' = 1 · 2 · 학년 종합
async function pickers(path, needSubject, semMode) {
  const q = hashQuery(), y = year(), sem = curSem();
  const [units, classes, homes] = await Promise.all([api.units(), assess.classes(), assess.myHomerooms(y).catch(() => [])]);
  const mySubj = [...new Set(units.filter((u) => u.mine && Number(u.year) === y).map((u) => u.subject))];
  const subjects = [...mySubj, ...SCHOOL.subjects.filter((s) => !mySubj.includes(s))];
  const subject = q.s || mySubj[0] || '';
  const cls = [...classes].sort(byClass);
  const homeFirst = homes[0] ? cls.find((c) => c.grade === homes[0].grade && String(c.cls) === String(homes[0].cls)) : null;
  const pick = cls.find((c) => String(c.grade) === q.g && String(c.cls) === q.c) || homeFirst || cls[0];
  const go = (o) => { location.hash = path + '?' + new URLSearchParams({ s: subject, g: pick?.grade ?? '', c: pick?.cls ?? '', ...o }); };
  const semOpts = semMode === 'filter' ? [[0, '모든 학기'], [1, '1학기'], [2, '2학기']] : [[1, '1학기'], [2, '2학기'], [0, '학년 종합 (1년)']];
  const bar = h('div', { class: 'filters no-print', style: `grid-template-columns:${needSubject ? '2fr ' : ''}1fr 1fr 1fr` },
    needSubject && h('select', { 'aria-label': '과목', onchange: (e) => go({ s: e.target.value }) }, h('option', { value: '' }, '과목을 고르세요'),
      subjects.map((s) => h('option', { value: s, selected: s === subject }, s + (mySubj.includes(s) ? ' ★' : '')))),
    h('select', { 'aria-label': '반', onchange: (e) => { const [g, c] = e.target.value.split('|'); go({ g, c }); } },
      cls.map((c) => h('option', { value: `${c.grade}|${c.cls}`, selected: c === pick }, classLabel(c.grade, c.cls) + (homes.some((x) => x.grade === c.grade && String(x.cls) === String(c.cls)) ? ' (담임)' : '')))),
    h('select', { 'aria-label': '학기', class: 'sem-pick', onchange: (e) => { setSem(e.target.value); dispatchEvent(new HashChangeEvent('hashchange')); } },
      semOpts.map(([v, l]) => h('option', { value: v, selected: v === sem }, l))),
    h('select', { 'aria-label': '학년도', onchange: (e) => { sessionStorage.setItem('at_year', e.target.value); dispatchEvent(new HashChangeEvent('hashchange')); } }, SCHOOL.years.map((v) => h('option', { value: v, selected: v === y }, v + '학년도'))));
  return { y, sem, subject, pick, bar, homes };
}
const noAccess = (e) => h('p', { class: 'note warn' }, e.message);

// ── 성장 추적 ──
export async function mountGrowth(root) {
  const { y, sem, subject, pick, bar } = await pickers('#/growth', true, 'filter');
  let body;
  if (!subject || !pick) body = h('p', { class: 'note' }, '과목과 반을 고르세요.');
  else {
    try {
      const d = await assess.sheet(y, subject, pick.grade, pick.cls);
      d.tasks = d.tasks.filter((t) => isSum(t) && (!sem || taskSem(t) === sem));   // 성적은 총괄평가만, 고른 학기만
      const sc = (st, t, c) => d.scores.find((x) => x.student === st && x.task === t && x.criterion === c)?.score;
      const gl = gradeLabel(pick.grade);
      const used = CRITERIA.filter((c) => d.tasks.some((t) => t.criteria.includes(c)));
      body = !d.tasks.length ? h('p', { class: 'note' }, `${y}학년도 ${sem ? semLabel(sem) + ' ' : ''}${subject} 에서 ${pick.grade}학년 총괄평가 과제가 없습니다.`)
        : h('div', {},
          h('p', { class: 'muted small', style: 'margin-bottom:10px' }, '과제 순서(날짜순)대로 점수가 이어집니다. ▲ 오름 · ▼ 내림은 처음과 마지막 점수를 비교한 것입니다.'),
          h('div', { class: 'table-wrap' }, h('table', { class: 'score-table growth' },
            h('thead', {}, h('tr', {}, h('th', { rowspan: 2 }, '번호'), h('th', { rowspan: 2 }, '이름'), used.map((c) => h('th', { colspan: d.tasks.filter((t) => t.criteria.includes(c)).length + 1, title: criterionTitle(subject, gl, c) }, `기준 ${c} ${criterionTitle(subject, gl, c)}`))),
              h('tr', {}, used.map((c) => [...d.tasks.filter((t) => t.criteria.includes(c)).map((t) => h('th', { class: 'small', title: `${semLabel(taskSem(t))} · ${t.title}` }, `${fmtDay(t.start) || ''} ${t.title.slice(0, 8)}`)), h('th', { class: 'small' }, '변화')]))),
            h('tbody', {}, d.students.map((s) => h('tr', {}, h('td', {}, s.num), h('td', {}, s.name),
              used.map((c) => {
                const ts = d.tasks.filter((t) => t.criteria.includes(c)), vals = ts.map((t) => sc(s.email, t.id, c));
                const got = vals.filter((v) => v != null), diff = got.length > 1 ? got[got.length - 1] - got[0] : null;
                return [...vals.map((v) => h('td', {}, v != null ? h('span', { class: 'lvpill ' + levelTone(v) }, v) : h('span', { class: 'muted' }, '·'))),
                  h('td', { class: diff > 0 ? 'up' : diff < 0 ? 'down' : '' }, diff == null ? '' : diff > 0 ? `▲${diff}` : diff < 0 ? `▼${-diff}` : '＝')];
              })))))));
    } catch (e) { body = noAccess(e); }
  }
  fill(root, subtabs(GRADE_TABS, '#/growth'), h('div', { class: 'ed-head' }, h('div', {}, h('p', { class: 'eyebrow' }, `${y}학년도 · ${sem ? semLabel(sem) : '모든 학기'}`), h('h1', {}, '성장 추적'))), bar, body);
}

// ── 과목별 성적 (학기 · 학년 종합 따로) ──
export async function mountFinal(root) {
  const { y, sem, subject, pick, bar } = await pickers('#/final', true, 'report');
  const title = h('div', { class: 'ed-head' }, h('div', {}, h('p', { class: 'eyebrow' }, `${y}학년도 · ${semLabel(sem)}`), h('h1', {}, '과목별 성적')));
  if (!subject || !pick) return fill(root, subtabs(GRADE_TABS, '#/final'), title, bar, h('p', { class: 'note' }, '과목과 반을 고르세요.'));
  if (sem === 0 && jointGroupOf(subject)) return mountJointFinal(root, { y, subject, pick, bar, title });
  let d;
  try { d = await assess.sheet(y, subject, pick.grade, pick.cls); d.tasks = d.tasks.filter(isSum); }
  catch (e) { return fill(root, subtabs(GRADE_TABS, '#/final'), title, bar, noAccess(e)); }
  const gl = gradeLabel(pick.grade);
  const semTasks = d.tasks.filter((t) => !sem || taskSem(t) === sem);
  // 학기 성적은 그 학기 총괄평가에서 평가한 기준만 (예: B · C · D). 학년 종합은 네 기준 모두
  const used = sem ? CRITERIA.filter((c) => semTasks.some((t) => t.criteria.includes(c))) : CRITERIA;
  const COLS = used.length ? used : CRITERIA;
  const gradeOf = (levels) => (COLS.length === 4 ? ibGrade(levels) : { sum: COLS.reduce((n, c) => n + (Number(levels[c]) || 0), 0), grade: '', partial: true, semOnly: true });
  const fin = {}, com = {}, changed = new Set(), comChanged = new Set();
  const other = {};   // 학년 종합을 정할 때 참고하는 1 · 2학기 최종 단계
  d.finals.forEach((f) => { if (semOf(f) === sem) fin[`${f.student}|${f.criterion}`] = f.level; else if (sem === 0) other[`${f.student}|${f.criterion}|${semOf(f)}`] = f.level; });
  d.comments.forEach((c) => { if (semOf(c) === sem) com[c.student] = c.comment; });
  const taskScores = (st, c, list = semTasks) => list.filter((t) => t.criteria.includes(c)).map((t) => d.scores.find((x) => x.student === st && x.task === t.id && x.criterion === c)?.score).filter((v) => v != null);
  const lv = (st, c) => fin[`${st}|${c}`] ?? '';
  // 추천: 학기 = 그 학기 과제 점수 · 학년 종합 = 1 · 2학기 최종 단계 평균(둘 다 없으면 1년 과제 점수)
  const suggest = (st, c) => {
    if (sem) { const ts = taskScores(st, c); return { v: suggestLevel(ts), why: ts.length ? `과제 ${ts.join('·')}` : '이 학기 과제 점수 없음' }; }
    const s1 = other[`${st}|${c}|1`], s2 = other[`${st}|${c}|2`], have = [s1, s2].filter((x) => x != null);
    if (have.length) return { v: Math.round(have.reduce((a, b) => a + b, 0) / have.length), why: `1학기 ${s1 ?? '-'} · 2학기 ${s2 ?? '-'}` };
    const ts = taskScores(st, c, d.tasks); return { v: suggestLevel(ts), why: ts.length ? `1년 과제 ${ts.join('·')}` : '점수 없음' };
  };
  let view = 'enter';

  async function save(btn) {
    const rows = [...changed].map((k) => { const [student, criterion] = k.split('|'); return { student, criterion, level: lv(student, criterion) }; });
    await run(btn, async () => {
      if (rows.length) await assess.saveFinals(y, sem, subject, rows);
      for (const st of comChanged) await assess.saveComment(y, sem, subject, st, com[st] || '');
      const n = rows.length + comChanged.size; changed.clear(); comChanged.clear();
      tell(n ? `${semLabel(sem)} ${n}건 저장했습니다` : '바뀐 내용이 없습니다');
    });
  }
  function fillSuggest() {
    let n = 0;
    for (const s of d.students) for (const c of COLS) { if (lv(s.email, c) !== '') continue; const { v } = suggest(s.email, c); if (v !== '') { fin[`${s.email}|${c}`] = v; changed.add(`${s.email}|${c}`); n++; } }
    tell(n ? `빈 칸 ${n}개에 추천 단계를 넣었습니다. 확인하고 고친 뒤 저장해 주세요.` : '추천할 빈 칸이 없습니다 (점수가 없거나 이미 다 채워짐)'); draw();
  }
  const gradeCell = (g) => (g.grade ? h('b', { class: 'grade' }, g.grade) : h('span', { class: 'muted small' }, g.semOnly ? `기준 ${COLS.length}개 (등급은 학년 종합)` : g.partial ? '기준 4개 필요' : ''));
  function enter() {
    return h('div', { class: 'table-wrap' }, h('table', { class: 'score-table final' },
      h('thead', {}, h('tr', {}, h('th', {}, '번호'), h('th', {}, '이름'), COLS.map((c) => h('th', { title: criterionTitle(subject, gl, c) }, `기준 ${c}`)), h('th', {}, '합계'), h('th', {}, '등급'), h('th', {}, `${semLabel(sem)} 과목 의견`))),
      h('tbody', {}, d.students.map((s) => {
        const g = gradeOf(Object.fromEntries(COLS.map((c) => [c, lv(s.email, c)])));
        return h('tr', {}, h('td', {}, s.num), h('td', {}, h('b', {}, s.name)),
          COLS.map((c) => { const sg = suggest(s.email, c);
            return h('td', {}, h('select', { class: 'lv ' + levelTone(lv(s.email, c)), disabled: !d.canEdit, 'aria-label': `${s.name} 기준 ${c} ${semLabel(sem)} 최종 단계`,
              onchange: (e) => { fin[`${s.email}|${c}`] = e.target.value === '' ? '' : Number(e.target.value); changed.add(`${s.email}|${c}`); draw(); } },
              h('option', { value: '' }, '-'), [0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => h('option', { value: n, selected: String(lv(s.email, c)) === String(n) }, n))),
              h('div', { class: 'tiny muted' }, sg.why + (sg.v !== '' ? ` → 추천 ${sg.v}` : ''))); }),
          h('td', {}, g.sum || ''), h('td', {}, gradeCell(g)),
          h('td', {}, h('textarea', { rows: 2, value: com[s.email] || '', disabled: !d.canEdit, placeholder: '성취와 다음 단계 (선생님이 씁니다)', 'aria-label': `${s.name} ${semLabel(sem)} 과목 의견`,
            oninput: (e) => { com[s.email] = e.target.value; comChanged.add(s.email); } })));
      }))));
  }
  function cards() {
    return h('div', {}, d.students.map((s) => {
      const levels = Object.fromEntries(COLS.map((c) => [c, lv(s.email, c)])), g = gradeOf(levels);
      return h('article', { class: 'report-card' },
        h('header', {}, h('p', { class: 'eyebrow' }, `${y}학년도 ${semLabel(sem)} 과목별 성적표`), h('h2', {}, `${s.name}`), h('p', { class: 'muted' }, `${classLabel(pick.grade, pick.cls)} ${s.num}번 · ${s.code} · ${subject}`)),
        h('table', { class: 'rc-table' }, h('thead', {}, h('tr', {}, h('th', {}, '기준'), h('th', {}, '내용'), h('th', {}, '최종 단계 (0~8)'))),
          h('tbody', {}, COLS.map((c) => h('tr', {}, h('td', {}, c), h('td', {}, criterionTitle(subject, gl, c)), h('td', {}, levels[c] === '' ? '-' : levels[c]))),
            h('tr', { class: 'sum' }, h('td', { colspan: 2 }, COLS.length === 4 ? '합계 · MYP 등급(1~7)' : `합계 (이번 학기 평가 기준 ${COLS.join(' · ')})`), h('td', {}, COLS.length === 4 ? `${g.sum || '-'} · ${g.grade || '-'}` : `${g.sum || '-'}`)))),
        h('section', {}, h('h3', {}, '선생님 의견'), h('p', { class: 'pre' }, com[s.email] || '')));
    }));
  }  function draw() {
    fill(root, h('div', { class: 'no-print' }, subtabs(GRADE_TABS, '#/final')),
      h('div', { class: 'ed-head no-print' }, h('div', {}, h('p', { class: 'eyebrow' }, `${y}학년도 · ${classLabel(pick.grade, pick.cls)}`), h('h1', {}, subject, h('span', { class: 'sem-badge' }, semLabel(sem)))),
        h('div', { class: 'row' },
          view === 'enter' && d.canEdit && h('button', { type: 'button', class: 'btn ghost small', onclick: fillSuggest }, '빈 칸에 추천 단계 넣기'),
          h('button', { type: 'button', class: 'btn ghost small', onclick: () => { view = view === 'enter' ? 'cards' : 'enter'; draw(); } }, view === 'enter' ? '성적표 미리보기' : '입력 화면으로'),
          view === 'cards' && h('button', { type: 'button', class: 'btn ghost small', onclick: () => print() }, '인쇄 · PDF'),
          d.canEdit && h('button', { type: 'button', class: 'btn small', onclick: (e) => save(e.currentTarget) }, '저장'))),
      h('div', { class: 'no-print' }, bar),
      !d.canEdit && h('p', { class: 'note no-print' }, '담임으로 보는 중입니다. 최종 단계와 과목 의견은 과목 선생님이 정합니다.'),
      sem && !semTasks.length && h('p', { class: 'note no-print' }, `${semLabel(sem)}에 이 과목 · 학년의 총괄평가 과제가 없어 추천 단계가 나오지 않습니다. 직접 정할 수는 있습니다.`),
      h('p', { class: 'muted small no-print', style: 'margin-bottom:10px' }, sem
        ? `${semLabel(sem)} 평가 기준: ${COLS.join(' · ')} (그 학기 총괄평가에서 평가한 기준만). 최종 단계는 그 학기 총괄평가를 보고 선생님이 정합니다. 추천은 같은 기준의 최근 두 과제 평균입니다.`
        : '학년 종합은 1년 전체의 성취를 보고 정합니다. 추천은 1 · 2학기 최종 단계의 평균(없으면 1년 과제 점수)입니다. 등급(1~7)은 네 기준 합계로 저절로 계산됩니다.'),
      view === 'enter' ? enter() : cards());
  }
  draw();
}

// ── 교과군 학년 종합 (예: 예술 = 미술 + 음악). 그 교과군 선생님들이 협의해 한 번에 정한다. 저장은 subject = 교과군 이름, semester 0 ──
async function mountJointFinal(root, { y, subject, pick, bar, title }) {
  const g = jointGroupOf(subject), subs = groupSubjects(g), gl = gradeLabel(pick.grade);
  const [group, ...parts] = await Promise.all([assess.sheet(y, g, pick.grade, pick.cls).catch((e) => ({ error: e })), ...subs.map((s) => assess.sheet(y, s, pick.grade, pick.cls).catch(() => null))]);
  if (group.error) return fill(root, subtabs(GRADE_TABS, '#/final'), title, bar, noAccess(group.error));
  const sheets = subs.map((s, i) => ({ s, d: parts[i] })).filter((x) => x.d);
  const students = group.students?.length ? group.students : sheets[0]?.d.students || [];
  const fin = {}, com = {}, changed = new Set(), comChanged = new Set();
  (group.finals || []).filter((f) => semOf(f) === 0).forEach((f) => { fin[`${f.student}|${f.criterion}`] = f.level; });
  (group.comments || []).filter((c) => semOf(c) === 0).forEach((c) => { com[c.student] = c.comment; });
  const lv = (st, c) => fin[`${st}|${c}`] ?? '';
  const short = (s) => s.split(' / ')[1] || s;
  // 과목별 1 · 2학기 최종 단계 (협의 자료)
  const semLv = (d, st, c, m) => (d.finals || []).find((f) => f.student === st && f.criterion === c && semOf(f) === m)?.level;
  const refs = (st, c) => sheets.map(({ s, d }) => ({ s, a: semLv(d, st, c, 1), b: semLv(d, st, c, 2) }));
  const suggest = (st, c) => {
    const r = refs(st, c), vals = r.flatMap((x) => [x.a, x.b]).filter((v) => v != null);
    const why = r.map((x) => `${short(x.s)} ${x.a ?? '-'}·${x.b ?? '-'}`).join(' / ');
    if (vals.length) return { v: Math.round(vals.reduce((p, q) => p + q, 0) / vals.length), why };
    const ts = sheets.flatMap(({ d }) => d.tasks.filter((t) => isSum(t) && t.criteria.includes(c)).map((t) => d.scores.find((x) => x.student === st && x.task === t.id && x.criterion === c)?.score)).filter((v) => v != null);
    return { v: suggestLevel(ts), why: ts.length ? `${why} (과제 ${ts.join('·')})` : why };
  };
  const ctitle = (c) => criterionTitle(subs[0], gl, c);
  let view = 'enter';
  async function save(btn) {
    const rows = [...changed].map((k) => { const [student, criterion] = k.split('|'); return { student, criterion, level: lv(student, criterion) }; });
    await run(btn, async () => {
      if (rows.length) await assess.saveFinals(y, 0, g, rows);
      for (const st of comChanged) await assess.saveComment(y, 0, g, st, com[st] || '');
      const n = rows.length + comChanged.size; changed.clear(); comChanged.clear();
      tell(n ? `${g} 학년 종합 ${n}건 저장했습니다` : '바뀐 내용이 없습니다');
    });
  }
  function fillSuggest() {
    let n = 0;
    for (const s of students) for (const c of CRITERIA) { if (lv(s.email, c) !== '') continue; const { v } = suggest(s.email, c); if (v !== '') { fin[`${s.email}|${c}`] = v; changed.add(`${s.email}|${c}`); n++; } }
    tell(n ? `빈 칸 ${n}개에 추천 단계를 넣었습니다. 협의한 뒤 고쳐서 저장해 주세요.` : '추천할 빈 칸이 없습니다'); draw();
  }
  function enter() {
    return h('div', { class: 'table-wrap' }, h('table', { class: 'score-table final' },
      h('thead', {}, h('tr', {}, h('th', {}, '번호'), h('th', {}, '이름'), CRITERIA.map((c) => h('th', { title: ctitle(c) }, `기준 ${c}`)), h('th', {}, '합계'), h('th', {}, '등급'), h('th', {}, `${g} 종합 의견 (협의)`))),
      h('tbody', {}, students.map((s) => {
        const gr = ibGrade(Object.fromEntries(CRITERIA.map((c) => [c, lv(s.email, c)])));
        return h('tr', {}, h('td', {}, s.num), h('td', {}, h('b', {}, s.name)),
          CRITERIA.map((c) => { const sg = suggest(s.email, c);
            return h('td', {}, h('select', { class: 'lv ' + levelTone(lv(s.email, c)), 'aria-label': `${s.name} ${g} 기준 ${c} 학년 종합`,
              onchange: (e) => { fin[`${s.email}|${c}`] = e.target.value === '' ? '' : Number(e.target.value); changed.add(`${s.email}|${c}`); draw(); } },
              h('option', { value: '' }, '-'), [0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => h('option', { value: n, selected: String(lv(s.email, c)) === String(n) }, n))),
              h('div', { class: 'tiny muted' }, sg.why + (sg.v !== '' ? ` → 추천 ${sg.v}` : ''))); }),
          h('td', {}, gr.sum || ''), h('td', {}, gr.grade ? h('b', { class: 'grade' }, gr.grade) : h('span', { class: 'muted small' }, gr.partial ? '기준 4개 필요' : '')),
          h('td', {}, h('textarea', { rows: 2, value: com[s.email] || '', placeholder: `${subs.map(short).join(' · ')} 선생님이 협의한 종합 의견`, 'aria-label': `${s.name} ${g} 종합 의견`,
            oninput: (e) => { com[s.email] = e.target.value; comChanged.add(s.email); } })));
      }))));
  }
  function cards() {
    return h('div', {}, students.map((s) => {
      const levels = Object.fromEntries(CRITERIA.map((c) => [c, lv(s.email, c)])), gr = ibGrade(levels);
      return h('article', { class: 'report-card' },
        h('header', {}, h('p', { class: 'eyebrow' }, `${y}학년도 학년 종합 ${g} 성적표 (${subs.map(short).join(' · ')})`), h('h2', {}, s.name), h('p', { class: 'muted' }, `${classLabel(pick.grade, pick.cls)} ${s.num}번 · ${s.code}`)),
        h('table', { class: 'rc-table' }, h('thead', {}, h('tr', {}, h('th', {}, '기준'), h('th', {}, '내용'), h('th', {}, '최종 단계 (0~8)'))),
          h('tbody', {}, CRITERIA.map((c) => h('tr', {}, h('td', {}, c), h('td', {}, ctitle(c)), h('td', {}, levels[c] === '' ? '-' : levels[c]))),
            h('tr', { class: 'sum' }, h('td', { colspan: 2 }, '합계 · MYP 등급(1~7)'), h('td', {}, `${gr.sum || '-'} · ${gr.grade || '-'}`)))),
        h('section', {}, h('h3', {}, `${g} 종합 의견`), h('p', { class: 'pre' }, com[s.email] || '')));
    }));
  }
  function draw() {
    fill(root, h('div', { class: 'no-print' }, subtabs(GRADE_TABS, '#/final')),
      h('div', { class: 'ed-head no-print' }, h('div', {}, h('p', { class: 'eyebrow' }, `${y}학년도 · ${classLabel(pick.grade, pick.cls)}`), h('h1', {}, `${g} (${subs.map(short).join(' + ')})`, h('span', { class: 'sem-badge' }, '학년 종합'))),
        h('div', { class: 'row' },
          view === 'enter' && h('button', { type: 'button', class: 'btn ghost small', onclick: fillSuggest }, '빈 칸에 추천 단계 넣기'),
          h('button', { type: 'button', class: 'btn ghost small', onclick: () => { view = view === 'enter' ? 'cards' : 'enter'; draw(); } }, view === 'enter' ? '성적표 미리보기' : '입력 화면으로'),
          view === 'cards' && h('button', { type: 'button', class: 'btn ghost small', onclick: () => print() }, '인쇄 · PDF'),
          h('button', { type: 'button', class: 'btn small', onclick: (e) => save(e.currentTarget) }, '저장'))),
      h('div', { class: 'no-print' }, bar),
      h('p', { class: 'note no-print' }, `${g}의 학년 종합 성적은 ${subs.map(short).join(' · ')} 선생님이 협의해 교과군 하나로 정합니다. 칸 아래에 과목별 1학기 · 2학기 최종 단계(예: 미술 5·6 / 음악 4·-)가 보이고, 추천은 그 평균입니다. 같은 화면을 두 과목 선생님이 함께 열어 고칠 수 있습니다.`),
      view === 'enter' ? enter() : cards());
  }
  draw();
}

// ── 종합 성적표 (담임 · 관리자) ──
export async function mountReport(root) {
  const { y, sem, pick, bar, homes } = await pickers('#/report', false, 'report');
  const head = h('div', { class: 'ed-head no-print' }, h('div', {}, h('p', { class: 'eyebrow' }, `${y}학년도 · ${semLabel(sem)}`), h('h1', {}, sem ? `${semLabel(sem)} 종합 성적표` : '학년 종합 성적표')),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn ghost small', onclick: () => print() }, '인쇄 · PDF')));
  if (!pick) return fill(root, subtabs(GRADE_TABS, '#/report'), head, bar, h('p', { class: 'note' }, '반이 없습니다.'));
  let d;
  try { d = await assess.classReport(y, pick.grade, pick.cls); }
  catch (e) { return fill(root, subtabs(GRADE_TABS, '#/report'), head, bar, noAccess(e), !homes.length && h('p', { class: 'muted small' }, '담임 지정은 회현 아고라 총 관리자가 새 아틀라스의 [담임 정하기] 화면에서 합니다.')); }
  const finals = d.finals.filter((f) => semOf(f) === sem), comments = d.comments.filter((c) => semOf(c) === sem);
  // 학년 종합에서 교과군 종합(예: 예술)이 있으면 그 교과군의 과목 줄(미술 · 음악)은 빼고 교과군 한 줄로 보인다
  const order = (s) => { const i = SCHOOL.subjects.indexOf(s); return i >= 0 ? i : SCHOOL.subjects.indexOf(groupSubjects(s)[0]); };
  const keyOf = (s) => (sem === 0 && jointGroupOf(s) ? jointGroupOf(s) : s);
  let subjects = [...new Set(finals.map((f) => f.subject))];
  if (sem === 0) subjects = subjects.filter((s) => !(jointGroupOf(s) && s.includes(' / ') && subjects.includes(jointGroupOf(s))));
  subjects.sort((a, b) => order(a) - order(b));
  const missing = sem === 0 ? [...new Set(d.finals.filter((f) => semOf(f) !== 0).map((f) => keyOf(f.subject)))].filter((s) => !subjects.includes(s) && !subjects.some((x) => x.includes(' / ') && keyOf(x) === s && !jointGroupOf(x))) : [];
  const gl = gradeLabel(pick.grade);
  const ctitle = (sub, c) => criterionTitle(sub.includes(' / ') ? sub : groupSubjects(sub)[0], gl, c);
  const lv = (st, sub, c) => finals.find((f) => f.student === st && f.subject === sub && f.criterion === c)?.level ?? '';
  const home = {}; comments.filter((c) => c.subject === '').forEach((c) => { home[c.student] = c.comment; });
  fill(root, h('div', { class: 'no-print' }, subtabs(GRADE_TABS, '#/report')), head, h('div', { class: 'no-print' }, bar),
    h('p', { class: 'muted small no-print', style: 'margin-bottom:12px' }, `과목 선생님이 정한 ${semLabel(sem)} 최종 단계를 모아 보여 줍니다. 담임 의견도 ${semLabel(sem)} 것을 따로 씁니다. 한 학생이 한 쪽으로 인쇄됩니다.`),
    missing.length > 0 && h('p', { class: 'note no-print' }, `학기 성적은 있지만 학년 종합 최종 단계를 아직 정하지 않은 과목: ${missing.map((s) => s.split(' / ')[1] || s).join(', ')} (과목 선생님이 [과목별 성적] → 학년 종합에서 정합니다)`),
    !subjects.length && h('p', { class: 'note' }, `아직 ${semLabel(sem)} 최종 단계를 정한 과목이 없습니다.`),
    d.students.map((s) => {
      const err = h('p', { class: 'err' });
      const ta = h('textarea', { rows: 3, value: home[s.email] || '', placeholder: `${semLabel(sem)} 담임 의견`, 'aria-label': `${s.name} ${semLabel(sem)} 담임 의견` });
      const grades = subjects.map((sub) => ibGrade(Object.fromEntries(CRITERIA.map((c) => [c, lv(s.email, sub, c)]))).grade).filter(Boolean);
      return h('article', { class: 'report-card' },
        h('header', {}, h('p', { class: 'eyebrow' }, `${y}학년도 ${semLabel(sem)} MYP 종합 성적표`), h('h2', {}, s.name), h('p', { class: 'muted' }, `${classLabel(pick.grade, pick.cls)} ${s.num}번 · ${s.code}`)),
        h('table', { class: 'rc-table' },
          h('thead', {}, h('tr', {}, h('th', {}, '과목'), CRITERIA.map((c) => h('th', {}, c)), h('th', {}, '합계'), h('th', {}, '등급'))),
          h('tbody', {}, subjects.map((sub) => { const g = ibGrade(Object.fromEntries(CRITERIA.map((c) => [c, lv(s.email, sub, c)])));
            return h('tr', {}, h('td', {}, (sub.split(' / ')[1] || sub) + (sub.includes(' / ') ? '' : ` (${groupSubjects(sub).map((x) => x.split(' / ')[1]).join(' · ')})`)), CRITERIA.map((c) => h('td', { title: ctitle(sub, c) }, lv(s.email, sub, c) === '' ? '-' : lv(s.email, sub, c))), h('td', {}, g.sum || '-'), h('td', {}, h('b', {}, g.grade || '-'))); }),
            grades.length > 0 && h('tr', { class: 'sum' }, h('td', { colspan: 5 }, `과목 ${grades.length}개 등급 합`), h('td', { colspan: 2 }, grades.reduce((a, b) => a + b, 0))))),
        comments.filter((c) => c.student === s.email && c.subject && c.comment).map((c) => h('section', {}, h('h3', {}, (c.subject.split(' / ')[1] || c.subject) + ' 의견'), h('p', { class: 'pre' }, c.comment))),
        h('section', {}, h('h3', {}, '담임 의견'), h('p', { class: 'pre print-only' }, home[s.email] || ''),
          h('div', { class: 'no-print' }, ta, h('div', { class: 'row', style: 'margin-top:6px' }, h('button', { type: 'button', class: 'btn ghost small', onclick: (e) => run(e.currentTarget, async () => { await assess.saveComment(y, sem, '', s.email, ta.value); home[s.email] = ta.value; e.target.textContent = '저장함'; }, err) }, `${semLabel(sem)} 담임 의견 저장`)), err)));
    }));
}
