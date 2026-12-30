// 성적 화면
//   #/growth  성장 추적: 한 반 · 한 과목에서 학생마다 기준별 점수가 과제를 거치며 어떻게 변했는지
//   #/final   과목별 성적: 최종 단계(A~D) 정하기 · 등급(1~7) · 과목 의견 · 과목별 성적표 인쇄
//   #/report  종합 성적표: 한 학생의 1년 모든 과목 최종 단계와 등급 · 담임 의견 (담임 · 관리자)
//   점수 · 이름은 AI 에 보내지 않는다. 의견은 선생님이 쓴다.
import { h, run, fill, subtabs, hashQuery } from './dom.js';
import { tell } from './ask.js';
import { api } from './api.js';
import { assess } from './assess-api.js';
import { SCHOOL } from './school.js';
import { CRITERIA, criterionTitle, ibGrade, suggestLevel, levelTone, classLabel, gradeLabel, fmtDay } from './assess-schema.js';

export const GRADE_TABS = [['#/growth', '성장 추적'], ['#/final', '과목별 성적'], ['#/report', '종합 성적표']];
const year = () => Number(sessionStorage.getItem('at_year') || SCHOOL.currentYear);
const byClass = (a, b) => a.grade - b.grade || String(a.cls).localeCompare(String(b.cls), 'ko', { numeric: true });

// 과목 · 반 고르기 (내 단원이 있는 과목을 먼저)
async function pickers(path, needSubject = true) {
  const q = hashQuery(), y = year();
  const [units, classes, homes] = await Promise.all([api.units(), assess.classes(), assess.myHomerooms(y).catch(() => [])]);
  const mySubj = [...new Set(units.filter((u) => u.mine && Number(u.year) === y).map((u) => u.subject))];
  const subjects = [...mySubj, ...SCHOOL.subjects.filter((s) => !mySubj.includes(s))];
  const subject = q.s || mySubj[0] || '';
  const cls = [...classes].sort(byClass);
  const homeFirst = homes[0] ? cls.find((c) => c.grade === homes[0].grade && String(c.cls) === String(homes[0].cls)) : null;
  const pick = cls.find((c) => String(c.grade) === q.g && String(c.cls) === q.c) || homeFirst || cls[0];
  const go = (o) => { location.hash = path + '?' + new URLSearchParams({ s: subject, g: pick?.grade ?? '', c: pick?.cls ?? '', ...o }); };
  const bar = h('div', { class: 'filters no-print', style: `grid-template-columns:${needSubject ? '2fr ' : ''}1fr 1fr` },
    needSubject && h('select', { 'aria-label': '과목', onchange: (e) => go({ s: e.target.value }) }, h('option', { value: '' }, '과목을 고르세요'),
      subjects.map((s) => h('option', { value: s, selected: s === subject }, s + (mySubj.includes(s) ? ' ★' : '')))),
    h('select', { 'aria-label': '반', onchange: (e) => { const [g, c] = e.target.value.split('|'); go({ g, c }); } },
      cls.map((c) => h('option', { value: `${c.grade}|${c.cls}`, selected: c === pick }, classLabel(c.grade, c.cls) + (homes.some((x) => x.grade === c.grade && String(x.cls) === String(c.cls)) ? ' (담임)' : '')))),
    h('select', { 'aria-label': '학년도', onchange: (e) => { sessionStorage.setItem('at_year', e.target.value); dispatchEvent(new HashChangeEvent('hashchange')); } }, SCHOOL.years.map((v) => h('option', { value: v, selected: v === y }, v + '학년도'))));
  return { y, subject, pick, bar, homes };
}
const noAccess = (e) => h('p', { class: 'note warn' }, e.message);

// ── 성장 추적 ──
export async function mountGrowth(root) {
  const { y, subject, pick, bar } = await pickers('#/growth');
  let body;
  if (!subject || !pick) body = h('p', { class: 'note' }, '과목과 반을 고르세요.');
  else {
    try {
      const d = await assess.sheet(y, subject, pick.grade, pick.cls);
      d.tasks = d.tasks.filter((t) => (t.kind || '총괄평가') === '총괄평가');   // 성적은 총괄평가만
      const sc = (st, t, c) => d.scores.find((x) => x.student === st && x.task === t && x.criterion === c)?.score;
      const gl = gradeLabel(pick.grade);
      const used = CRITERIA.filter((c) => d.tasks.some((t) => t.criteria.includes(c)));
      body = !d.tasks.length ? h('p', { class: 'note' }, `${y}학년도 ${subject} 에서 ${pick.grade}학년 평가 과제가 없습니다.`)
        : h('div', {},
          h('p', { class: 'muted small', style: 'margin-bottom:10px' }, '과제 순서(날짜순)대로 점수가 이어집니다. ▲ 오름 · ▼ 내림은 처음과 마지막 점수를 비교한 것입니다.'),
          h('div', { class: 'table-wrap' }, h('table', { class: 'score-table growth' },
            h('thead', {}, h('tr', {}, h('th', { rowspan: 2 }, '번호'), h('th', { rowspan: 2 }, '이름'), used.map((c) => h('th', { colspan: d.tasks.filter((t) => t.criteria.includes(c)).length + 1, title: criterionTitle(subject, gl, c) }, `기준 ${c} ${criterionTitle(subject, gl, c)}`))),
              h('tr', {}, used.map((c) => [...d.tasks.filter((t) => t.criteria.includes(c)).map((t) => h('th', { class: 'small', title: t.title }, `${fmtDay(t.start) || ''} ${t.title.slice(0, 8)}`)), h('th', { class: 'small' }, '변화')]))),
            h('tbody', {}, d.students.map((s) => h('tr', {}, h('td', {}, s.num), h('td', {}, s.name),
              used.map((c) => {
                const ts = d.tasks.filter((t) => t.criteria.includes(c)), vals = ts.map((t) => sc(s.email, t.id, c));
                const got = vals.filter((v) => v != null), diff = got.length > 1 ? got[got.length - 1] - got[0] : null;
                return [...vals.map((v) => h('td', {}, v != null ? h('span', { class: 'lvpill ' + levelTone(v) }, v) : h('span', { class: 'muted' }, '·'))),
                  h('td', { class: diff > 0 ? 'up' : diff < 0 ? 'down' : '' }, diff == null ? '' : diff > 0 ? `▲${diff}` : diff < 0 ? `▼${-diff}` : '＝')];
              })))))));
    } catch (e) { body = noAccess(e); }
  }
  fill(root, subtabs(GRADE_TABS, '#/growth'), h('div', { class: 'ed-head' }, h('div', {}, h('p', { class: 'eyebrow' }, `${y}학년도`), h('h1', {}, '성장 추적'))), bar, body);
}

// ── 과목별 성적 (최종 단계 · 의견 · 성적표 인쇄) ──
export async function mountFinal(root) {
  const { y, subject, pick, bar } = await pickers('#/final');
  if (!subject || !pick) return fill(root, subtabs(GRADE_TABS, '#/final'), h('div', { class: 'ed-head' }, h('h1', {}, '과목별 성적')), bar, h('p', { class: 'note' }, '과목과 반을 고르세요.'));
  let d;
  try { d = await assess.sheet(y, subject, pick.grade, pick.cls); d.tasks = d.tasks.filter((t) => (t.kind || '총괄평가') === '총괄평가'); }
  catch (e) { return fill(root, subtabs(GRADE_TABS, '#/final'), h('div', { class: 'ed-head' }, h('h1', {}, '과목별 성적')), bar, noAccess(e)); }
  const gl = gradeLabel(pick.grade);
  const fin = {}, com = {}, changed = new Set(), comChanged = new Set();
  d.finals.forEach((f) => { fin[`${f.student}|${f.criterion}`] = f.level; });
  d.comments.forEach((c) => { com[c.student] = c.comment; });
  const taskScores = (st, c) => d.tasks.filter((t) => t.criteria.includes(c)).map((t) => d.scores.find((x) => x.student === st && x.task === t.id && x.criterion === c)?.score).filter((v) => v != null);
  const lv = (st, c) => fin[`${st}|${c}`] ?? '';
  let view = 'enter';

  async function save(btn) {
    const rows = [...changed].map((k) => { const [student, criterion] = k.split('|'); return { student, criterion, level: lv(student, criterion) }; });
    await run(btn, async () => {
      if (rows.length) await assess.saveFinals(y, subject, rows);
      for (const st of comChanged) await assess.saveComment(y, subject, st, com[st] || '');
      const n = rows.length + comChanged.size; changed.clear(); comChanged.clear();
      tell(n ? `${n}건 저장했습니다` : '바뀐 내용이 없습니다');
    });
  }
  function fillSuggest() {
    let n = 0;
    for (const s of d.students) for (const c of CRITERIA) { if (lv(s.email, c) !== '') continue; const v = suggestLevel(taskScores(s.email, c)); if (v !== '') { fin[`${s.email}|${c}`] = v; changed.add(`${s.email}|${c}`); n++; } }
    tell(n ? `빈 칸 ${n}개에 추천 단계를 넣었습니다. 확인하고 고친 뒤 저장해 주세요.` : '추천할 빈 칸이 없습니다 (과제 점수가 없거나 이미 다 채워짐)'); draw();
  }
  function enter() {
    return h('div', { class: 'table-wrap' }, h('table', { class: 'score-table final' },
      h('thead', {}, h('tr', {}, h('th', {}, '번호'), h('th', {}, '이름'), CRITERIA.map((c) => h('th', { title: criterionTitle(subject, gl, c) }, `기준 ${c}`)), h('th', {}, '합계'), h('th', {}, '등급'), h('th', {}, '과목 의견'))),
      h('tbody', {}, d.students.map((s) => {
        const g = ibGrade(Object.fromEntries(CRITERIA.map((c) => [c, lv(s.email, c)])));
        return h('tr', {}, h('td', {}, s.num), h('td', {}, h('b', {}, s.name)),
          CRITERIA.map((c) => { const ts = taskScores(s.email, c), sug = suggestLevel(ts);
            return h('td', {}, h('select', { class: 'lv ' + levelTone(lv(s.email, c)), disabled: !d.canEdit, 'aria-label': `${s.name} 기준 ${c} 최종 단계`,
              onchange: (e) => { fin[`${s.email}|${c}`] = e.target.value === '' ? '' : Number(e.target.value); changed.add(`${s.email}|${c}`); draw(); } },
              h('option', { value: '' }, '-'), [0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => h('option', { value: n, selected: String(lv(s.email, c)) === String(n) }, n))),
              h('div', { class: 'tiny muted' }, ts.length ? `과제 ${ts.join('·')}${sug !== '' ? ` → 추천 ${sug}` : ''}` : '과제 점수 없음')); }),
          h('td', {}, g.sum || ''), h('td', {}, g.grade ? h('b', { class: 'grade' }, g.grade) : h('span', { class: 'muted small' }, g.partial ? '기준 4개 필요' : '')),
          h('td', {}, h('textarea', { rows: 2, value: com[s.email] || '', disabled: !d.canEdit, placeholder: '성취와 다음 단계 (선생님이 씁니다)', 'aria-label': `${s.name} 과목 의견`,
            oninput: (e) => { com[s.email] = e.target.value; comChanged.add(s.email); } })));
      }))));
  }
  function cards() {
    return h('div', {}, d.students.map((s) => {
      const levels = Object.fromEntries(CRITERIA.map((c) => [c, lv(s.email, c)])), g = ibGrade(levels);
      return h('article', { class: 'report-card' },
        h('header', {}, h('p', { class: 'eyebrow' }, `${y}학년도 과목별 성적표`), h('h2', {}, `${s.name}`), h('p', { class: 'muted' }, `${classLabel(pick.grade, pick.cls)} ${s.num}번 · ${s.code} · ${subject}`)),
        h('table', { class: 'rc-table' }, h('thead', {}, h('tr', {}, h('th', {}, '기준'), h('th', {}, '내용'), h('th', {}, '최종 단계 (0~8)'))),
          h('tbody', {}, CRITERIA.map((c) => h('tr', {}, h('td', {}, c), h('td', {}, criterionTitle(subject, gl, c)), h('td', {}, levels[c] === '' ? '-' : levels[c]))),
            h('tr', { class: 'sum' }, h('td', { colspan: 2 }, '합계 · MYP 등급(1~7)'), h('td', {}, `${g.sum || '-'} · ${g.grade || '-'}`)))),
        h('section', {}, h('h3', {}, '선생님 의견'), h('p', { class: 'pre' }, com[s.email] || '')));
    }));
  }
  function draw() {
    fill(root, h('div', { class: 'no-print' }, subtabs(GRADE_TABS, '#/final')),
      h('div', { class: 'ed-head no-print' }, h('div', {}, h('p', { class: 'eyebrow' }, `${y}학년도 · ${classLabel(pick.grade, pick.cls)}`), h('h1', {}, subject)),
        h('div', { class: 'row' },
          view === 'enter' && d.canEdit && h('button', { type: 'button', class: 'btn ghost small', onclick: fillSuggest }, '빈 칸에 추천 단계 넣기'),
          h('button', { type: 'button', class: 'btn ghost small', onclick: () => { view = view === 'enter' ? 'cards' : 'enter'; draw(); } }, view === 'enter' ? '성적표 미리보기' : '입력 화면으로'),
          view === 'cards' && h('button', { type: 'button', class: 'btn ghost small', onclick: () => print() }, '인쇄 · PDF'),
          d.canEdit && h('button', { type: 'button', class: 'btn small', onclick: (e) => save(e.currentTarget) }, '저장'))),
      h('div', { class: 'no-print' }, bar),
      !d.canEdit && h('p', { class: 'note no-print' }, '담임으로 보는 중입니다. 최종 단계와 과목 의견은 과목 선생님이 정합니다.'),
      !d.tasks.length && h('p', { class: 'note no-print' }, '이 과목 · 학년의 평가 과제가 아직 없어 추천 단계가 나오지 않습니다. 직접 정할 수는 있습니다.'),
      h('p', { class: 'muted small no-print', style: 'margin-bottom:10px' }, '최종 단계는 IB 원칙대로 선생님이 학년 말 성취를 보고 정합니다. 추천은 같은 기준의 최근 두 과제 평균입니다. 등급(1~7)은 네 기준 합계로 저절로 계산됩니다.'),
      view === 'enter' ? enter() : cards());
  }
  draw();
}

// ── 종합 성적표 (담임 · 관리자) ──
export async function mountReport(root) {
  const { y, pick, bar, homes } = await pickers('#/report', false);
  const head = h('div', { class: 'ed-head no-print' }, h('div', {}, h('p', { class: 'eyebrow' }, `${y}학년도`), h('h1', {}, '최종 종합 성적표')),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn ghost small', onclick: () => print() }, '인쇄 · PDF')));
  if (!pick) return fill(root, subtabs(GRADE_TABS, '#/report'), head, bar, h('p', { class: 'note' }, '반이 없습니다.'));
  let d;
  try { d = await assess.classReport(y, pick.grade, pick.cls); }
  catch (e) { return fill(root, subtabs(GRADE_TABS, '#/report'), head, bar, noAccess(e), !homes.length && h('p', { class: 'muted small' }, '담임 지정은 회현 아고라 총 관리자가 새 아틀라스의 [담임 정하기] 화면에서 합니다.')); }
  const subjects = [...new Set(d.finals.map((f) => f.subject))].sort((a, b) => SCHOOL.subjects.indexOf(a) - SCHOOL.subjects.indexOf(b));
  const gl = gradeLabel(pick.grade);
  const lv = (st, sub, c) => d.finals.find((f) => f.student === st && f.subject === sub && f.criterion === c)?.level ?? '';
  const home = {}; d.comments.filter((c) => c.subject === '').forEach((c) => { home[c.student] = c.comment; });
  fill(root, h('div', { class: 'no-print' }, subtabs(GRADE_TABS, '#/report')), head, h('div', { class: 'no-print' }, bar),
    h('p', { class: 'muted small no-print', style: 'margin-bottom:12px' }, '과목 선생님이 정한 최종 단계를 모아 보여 줍니다. 담임 의견은 여기서 씁니다. 한 학생이 한 쪽으로 인쇄됩니다.'),
    !subjects.length && h('p', { class: 'note' }, '아직 최종 단계를 정한 과목이 없습니다.'),
    d.students.map((s) => {
      const err = h('p', { class: 'err' });
      const ta = h('textarea', { rows: 3, value: home[s.email] || '', placeholder: '담임 종합 의견', 'aria-label': `${s.name} 담임 의견` });
      const grades = subjects.map((sub) => ibGrade(Object.fromEntries(CRITERIA.map((c) => [c, lv(s.email, sub, c)]))).grade).filter(Boolean);
      return h('article', { class: 'report-card' },
        h('header', {}, h('p', { class: 'eyebrow' }, `${y}학년도 MYP 종합 성적표`), h('h2', {}, s.name), h('p', { class: 'muted' }, `${classLabel(pick.grade, pick.cls)} ${s.num}번 · ${s.code}`)),
        h('table', { class: 'rc-table' },
          h('thead', {}, h('tr', {}, h('th', {}, '과목'), CRITERIA.map((c) => h('th', {}, c)), h('th', {}, '합계'), h('th', {}, '등급'))),
          h('tbody', {}, subjects.map((sub) => { const g = ibGrade(Object.fromEntries(CRITERIA.map((c) => [c, lv(s.email, sub, c)])));
            return h('tr', {}, h('td', {}, sub.split(' / ')[1] || sub), CRITERIA.map((c) => h('td', { title: criterionTitle(sub, gl, c) }, lv(s.email, sub, c) === '' ? '-' : lv(s.email, sub, c))), h('td', {}, g.sum || '-'), h('td', {}, h('b', {}, g.grade || '-'))); }),
            grades.length > 0 && h('tr', { class: 'sum' }, h('td', { colspan: 5 }, `과목 ${grades.length}개 등급 합`), h('td', { colspan: 2 }, grades.reduce((a, b) => a + b, 0))))),
        d.comments.filter((c) => c.student === s.email && c.subject && c.comment).map((c) => h('section', {}, h('h3', {}, (c.subject.split(' / ')[1] || c.subject) + ' 의견'), h('p', { class: 'pre' }, c.comment))),
        h('section', {}, h('h3', {}, '담임 의견'), h('p', { class: 'pre print-only' }, home[s.email] || ''),
          h('div', { class: 'no-print' }, ta, h('div', { class: 'row', style: 'margin-top:6px' }, h('button', { type: 'button', class: 'btn ghost small', onclick: (e) => run(e.currentTarget, async () => { await assess.saveComment(y, '', s.email, ta.value); home[s.email] = ta.value; e.target.textContent = '저장함'; }, err) }, '담임 의견 저장')), err)));
    }));
}
