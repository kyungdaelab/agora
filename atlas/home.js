// 홈: 평가 달력 (#/)
//   모든 선생님의 평가 과제 기간을 한 달 달력과 "다가오는 평가" 목록으로 보여 준다 (학생 정보 없음).
//   학년 · 내 과제만 거르기. 과제를 누르면 그 과제로 간다.
//   #/admin  담임 정하기 (총 관리자만)
import { h, run, fill } from './dom.js';
import { assess } from './assess-api.js';
import { SCHOOL, subjectGroup } from './school.js';
import { ymd, fmtDay, classLabel } from './assess-schema.js';

const st = JSON.parse(sessionStorage.getItem('at_cal') || 'null') ?? { month: '', grade: '', mine: false };
const keep = () => sessionStorage.setItem('at_cal', JSON.stringify(st));
const COLORS = ['#1d5c48', '#6b4fb3', '#b5561c', '#1f6fb2', '#a33a7a', '#3d7a1f', '#8a6d00', '#4a5568'];
const colorOf = (subject) => COLORS[[...new Set(SCHOOL.subjects.map(subjectGroup))].indexOf(subjectGroup(subject)) % COLORS.length] || COLORS[7];

export async function mountHome(root, me) {
  const y = Number(sessionStorage.getItem('at_year') || SCHOOL.currentYear);
  const all = (await assess.tasks(y)).filter((t) => t.start && t.kind === '총괄평가');   // 달력에는 총괄평가만
  const today = ymd(new Date());
  if (!st.month) st.month = today.slice(0, 7);

  function draw() {
    keep();
    const shown = all.filter((t) => (!st.grade || t.grades.includes(Number(st.grade))) && (!st.mine || t.mine || t.canScore));
    const [yy, mm] = st.month.split('-').map(Number);
    const first = new Date(yy, mm - 1, 1), startDay = new Date(first); startDay.setDate(1 - first.getDay());
    const days = Array.from({ length: 42 }, (_, i) => { const d = new Date(startDay); d.setDate(startDay.getDate() + i); return d; });
    const on = (d) => { const s = ymd(d); return shown.filter((t) => t.start <= s && (t.end || t.start) >= s); };
    const move = (n) => { const d = new Date(yy, mm - 1 + n, 1); st.month = ymd(d).slice(0, 7); draw(); };
    const soon = shown.filter((t) => (t.end || t.start) >= today).sort((a, b) => a.start.localeCompare(b.start)).slice(0, 8);
    const chip = (t) => h('a', { class: 'cal-chip', href: '#/task/' + t.id, style: `--c:${colorOf(t.subject)}`, title: `${t.subject} · ${t.title} (${t.start} ~ ${t.end})` },
      (t.subject.split(' / ')[1] || t.subject) + ' ' + t.title);
    fill(root,
      h('section', { class: 'hero small' }, h('p', { class: 'date' }, new Date().toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })),
        h('h1', {}, `${me.name} 선생님,`, h('br'), '이번 달 평가 일정입니다'),
        h('div', { class: 'row' }, h('a', { class: 'btn', href: '#/units' }, '유닛 플래너'), h('a', { class: 'btn ghost', href: '#/tasks' }, '평가 과제'), h('a', { class: 'btn ghost', href: '#/scores' }, '점수 입력'), h('a', { class: 'btn ghost', href: '#/final' }, '성적'))),
      h('div', { class: 'cal-layout' },
        h('section', { class: 'card cal' },
          h('div', { class: 'ai-head' },
            h('div', { class: 'row', style: 'margin:0' }, h('button', { type: 'button', class: 'btn ghost small', 'aria-label': '이전 달', onclick: () => move(-1) }, '←'),
              h('h2', { style: 'margin:0 6px' }, `${yy}년 ${mm}월`), h('button', { type: 'button', class: 'btn ghost small', 'aria-label': '다음 달', onclick: () => move(1) }, '→'),
              h('button', { type: 'button', class: 'link', onclick: () => { st.month = today.slice(0, 7); draw(); } }, '오늘')),
            h('div', { class: 'row', style: 'margin:0' },
              h('select', { 'aria-label': '학년', onchange: (e) => { st.grade = e.target.value; draw(); } }, h('option', { value: '' }, '모든 학년'), [1, 2, 3].map((g) => h('option', { value: g, selected: String(g) === String(st.grade) }, g + '학년'))),
              h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: st.mine, onchange: (e) => { st.mine = e.target.checked; draw(); } }), '내 과제만'))),
          h('div', { class: 'cal-grid', role: 'grid' },
            ['일', '월', '화', '수', '목', '금', '토'].map((w, i) => h('div', { class: 'cal-w' + (i === 0 ? ' sun' : i === 6 ? ' sat' : '') }, w)),
            days.map((d) => { const list = on(d), s = ymd(d);
              return h('div', { class: 'cal-d' + (d.getMonth() !== mm - 1 ? ' out' : '') + (s === today ? ' today' : ''), role: 'gridcell' },
                h('span', { class: 'cal-n' }, d.getDate()), list.slice(0, 3).map(chip), list.length > 3 && h('span', { class: 'tiny muted' }, `+${list.length - 3}`)); }))),
        h('aside', { class: 'card' }, h('h2', {}, '다가오는 평가'),
          soon.length ? h('ul', { class: 'soon' }, soon.map((t) => h('li', {}, h('a', { href: '#/task/' + t.id },
            h('span', { class: 'dotc', style: `background:${colorOf(t.subject)}` }), h('b', {}, t.title),
            h('span', { class: 'muted small' }, ` ${fmtDay(t.start)}~${fmtDay(t.end)} · ${t.subject.split(' / ')[1] || t.subject} · ${t.grades.map((g) => g + '학년').join(',')}`)))))
            : h('p', { class: 'muted small' }, '예정된 평가가 없습니다.'),
          h('p', { class: 'muted small', style: 'margin-top:12px' }, '달력에는 학교에 공개된 단원의 평가 과제가 모두 보입니다.'))));
  }
  draw();
}

// 담임 정하기 (총 관리자)
export async function mountAdmin(root) {
  const y = Number(sessionStorage.getItem('at_year') || SCHOOL.currentYear);
  const [list, teachers, classes] = await Promise.all([assess.homerooms(y), assess.teachers(), assess.classes()]);
  const tSel = h('select', { 'aria-label': '선생님' }, teachers.map((t) => h('option', { value: t.id }, t.name)));
  const cSel = h('select', { 'aria-label': '반' }, classes.sort((a, b) => a.grade - b.grade || String(a.cls).localeCompare(String(b.cls), 'ko', { numeric: true })).map((c) => h('option', { value: `${c.grade}|${c.cls}` }, classLabel(c.grade, c.cls))));
  const err = h('p', { class: 'err' });
  fill(root, h('div', { class: 'ed-head' }, h('div', {}, h('p', { class: 'eyebrow' }, `${y}학년도 · 관리자`), h('h1', {}, '담임 정하기'))),
    h('p', { class: 'muted small', style: 'margin-bottom:12px' }, '담임 선생님은 자기 반 학생의 모든 과목 성적을 보고, 종합 성적표와 담임 의견을 씁니다.'),
    h('section', { class: 'card' }, h('div', { class: 'filters', style: 'grid-template-columns: 1fr 1fr auto' }, tSel, cSel,
      h('button', { type: 'button', class: 'btn small', onclick: (e) => run(e.currentTarget, async () => { const [g, c] = cSel.value.split('|'); await assess.setHomeroom(tSel.value, y, g, c, true); mountAdmin(root); }, err) }, '담임으로 정하기')), err,
      list.length ? h('ul', { class: 'src-list' }, list.map((x) => h('li', {}, h('span', {}, `${classLabel(x.grade, x.cls)} · ${x.name}`),
        h('button', { type: 'button', class: 'btn danger small', onclick: (e) => run(e.currentTarget, async () => { await assess.setHomeroom(x.teacher, y, x.grade, x.cls, false); mountAdmin(root); }, err) }, '빼기'))))
        : h('p', { class: 'muted small' }, '아직 정한 담임이 없습니다.')));
}
