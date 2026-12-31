// 교육과정 화면 (학교에 공개된 단원 + 내 단원을 바탕으로. 학생 정보 없음)
//   #/overview   교육과정 개요: 수평(한 학년 · 과목 × 월) · 수직(학년도) · 수직(입학년도 = 한 학년 집단이 3년 동안 배우는 단원)
//   #/analytics  교육과정 분석: 핵심 개념 · 관련 개념 · 세계적 맥락 · ATL · 기준(총괄평가) 분포와 빠진 것 · AI 균형 의견
//   #/unit-mgmt  단원 관리: 학년 · 교과군 · 과목 · 작성자별 단원 수, 단원별 작성률 · 총괄평가 · TSC 현황
//   #/archive    교육과정 자료집: 학년을 고르고 단원을 골라 플래너 요약 + 총괄평가 설명서 + TSC 를 한 묶음으로 인쇄
import { h, fill, subtabs, hashQuery } from './dom.js';
import { api } from './api.js';
import { assess } from './assess-api.js';
import { SCHOOL, subjectGroup, globalContexts, atlCategories, relatedFor } from './school.js';
import { FIELDS, normalize, filled } from './planner-schema.js';
import { CRITERIA, BANDS, BRIEF, criterionTitle, taskStrands, strandName, gradeNum, fmtDay } from './assess-schema.js';
import { aiAssist } from './ai-assist.js';
import { atlFocusView, focusFor } from './plan.js';
import { plans } from './plan-api.js';

export const CURR_TABS = [['#/plan', '학기 가계획'], ['#/overview', '교육과정 개요'], ['#/analytics', '교육과정 분석'], ['#/unit-mgmt', '단원 관리'], ['#/archive', '교육과정 자료집']];
const f = JSON.parse(sessionStorage.getItem('at_curr') || 'null') ?? { year: SCHOOL.currentYear, group: '', grade: '', subject: '', author: '', entry: SCHOOL.currentYear - 2 };
const keep = () => sessionStorage.setItem('at_curr', JSON.stringify(f));
const GROUPS = [...new Set(SCHOOL.subjects.map(subjectGroup))];
const subj = (s) => String(s || '').split(' / ')[1] || s || '';
const authorOf = (u) => u.ownerName || String(u.teachers || '').split(',')[0] || '';
const isSum = (t) => (t.kind || '총괄평가') === '총괄평가';
async function load(year) { return (await api.unitsFull(year)).map((u) => normalize(u)); }
const yearSel = (onchange) => h('select', { 'aria-label': '학년도', onchange }, SCHOOL.years.map((v) => h('option', { value: v, selected: Number(f.year) === v }, v + '학년도')));
const head = (title, sub) => h('div', { class: 'ed-head' }, h('div', {}, h('p', { class: 'eyebrow' }, sub), h('h1', {}, title)));
const empty = (msg) => h('p', { class: 'empty-msg' }, msg);

// 가로 막대 (긴 이름도 읽기 쉽게). zero: 0인 것도 "아직 없음"으로 보여 줄 때
function bars(data, { zero = false } = {}) {
  const rows = zero ? data : data.filter((d) => d[1] > 0);
  if (!rows.length) return empty('조건에 맞는 단원이 없습니다.');
  const max = Math.max(1, ...rows.map((d) => d[1]));
  return h('div', { class: 'hbars' }, rows.map(([label, n]) => h('div', { class: 'hbar' + (n === 0 ? ' zero' : '') },
    h('span', { class: 'hbar-l', title: label }, label), h('span', { class: 'hbar-t' }, h('i', { style: `width:${Math.round((n / max) * 100)}%` })), h('b', {}, n === 0 ? '아직 없음' : n))));
}
const countBy = (items, order) => { const m = new Map(order ? order.map((k) => [k, 0]) : []); items.forEach((k) => m.set(k || '미지정', (m.get(k || '미지정') || 0) + 1)); return [...m.entries()]; };

// ── 교육과정 개요 ──
export async function mountOverview(root) {
  const v = hashQuery().v || 'horizontal';
  const go = (o) => { location.hash = '#/overview?' + new URLSearchParams({ v, ...o }); };
  const views = [['horizontal', '수평적 연계 (한 학년)'], ['vertical', '수직적 연계 (학년도)'], ['cohort', '수직적 연계 (입학년도)'], ['atl', '교과(군)별 주요 ATL']];
  let body;
  if (v === 'atl') {
    const us = await load(f.year);
    body = h('div', {}, h('div', { class: 'filters', style: 'grid-template-columns: 220px' }, yearSel((e) => { f.year = Number(e.target.value); keep(); mountOverview(root); })),
      await atlFocusView(f.year, us, () => mountOverview(root)));
  } else if (v === 'cohort') {
    const entry = Number(f.entry);
    const per = await Promise.all([1, 2, 3].map((g) => load(entry + g - 1).then((us) => us.filter((u) => gradeNum(u.grade) === g)).catch(() => [])));
    const list = per.flat().filter((u) => !f.group || subjectGroup(u.subject) === f.group);
    body = h('div', {},
      h('div', { class: 'filters', style: 'grid-template-columns: 1fr 1fr' },
        h('select', { 'aria-label': '입학년도', onchange: (e) => { f.entry = Number(e.target.value); keep(); go({}); } }, [SCHOOL.currentYear - 2, SCHOOL.currentYear - 1, SCHOOL.currentYear].map((y) => h('option', { value: y, selected: y === entry }, `${y}학년도 입학 (${y}~${y + 2})`))),
        h('select', { 'aria-label': '교과군', onchange: (e) => { f.group = e.target.value; keep(); go({}); } }, h('option', { value: '' }, '모든 교과군'), GROUPS.map((g) => h('option', { value: g, selected: g === f.group }, g)))),
      h('p', { class: 'muted small', style: 'margin-bottom:10px' }, '한 학년 집단이 1학년 → 3학년 동안 만나는 단원입니다. 개념과 맥락이 고르게 이어지는지 봅니다.'),
      verticalTable(list, (g) => `${g}학년 (${entry + g - 1}학년도)`));
  } else {
    const us = await load(f.year);
    if (v === 'horizontal') {
      const g = Number(f.grade) || 1;
      const list = us.filter((u) => gradeNum(u.grade) === g && (!f.group || subjectGroup(u.subject) === f.group));
      const subjects = SCHOOL.subjects.filter((s) => list.some((u) => u.subject === s));
      const atl = await plans.atl(f.year).catch(() => []);
      body = h('div', {},
        h('div', { class: 'filters', style: 'grid-template-columns: 1fr 1fr 1fr' }, yearSel((e) => { f.year = Number(e.target.value); keep(); go({}); }),
          h('select', { 'aria-label': '학년', onchange: (e) => { f.grade = e.target.value; keep(); go({}); } }, [1, 2, 3].map((n) => h('option', { value: n, selected: n === g }, n + '학년'))),
          h('select', { 'aria-label': '교과군', onchange: (e) => { f.group = e.target.value; keep(); go({}); } }, h('option', { value: '' }, '모든 교과군'), GROUPS.map((x) => h('option', { value: x, selected: x === f.group }, x)))),
        h('p', { class: 'muted small', style: 'margin-bottom:10px' }, '같은 시기에 여러 과목이 무엇을 배우는지 봅니다. 같은 달의 핵심 개념이 겹치면 교과 간 연계(통합교과)를 생각해 볼 수 있습니다.'),
        subjects.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'ov-table' },
          h('thead', {}, h('tr', {}, h('th', {}, '과목'), SCHOOL.months.map((m) => h('th', {}, m + '월')))),
          h('tbody', {}, subjects.map((s) => h('tr', {}, h('th', {}, subj(s), focusFor(atl, s, g).length > 0 && h('small', { class: 'ov-atl', title: '교과(군) 주요 ATL' }, focusFor(atl, s, g).flatMap((x) => x.items.map((i) => i.cluster)).filter((c, i, a) => a.indexOf(c) === i).join(' · '))), SCHOOL.months.map((m) => h('td', {},
            list.filter((u) => u.subject === s && spans(u, m)).map((u) => h('a', { class: 'ov-chip', href: '#/unit/' + u.id, title: `${u.title} · ${u.keyConcept || ''}` }, u.title, u.keyConcept && h('small', {}, u.keyConcept)))))))))) : empty('이 학년의 단원이 없습니다.'));
    } else {
      const list = us.filter((u) => !f.group || subjectGroup(u.subject) === f.group);
      body = h('div', {},
        h('div', { class: 'filters', style: 'grid-template-columns: 1fr 1fr' }, yearSel((e) => { f.year = Number(e.target.value); keep(); go({}); }),
          h('select', { 'aria-label': '교과군', onchange: (e) => { f.group = e.target.value; keep(); go({}); } }, h('option', { value: '' }, '모든 교과군'), GROUPS.map((x) => h('option', { value: x, selected: x === f.group }, x)))),
        verticalTable(list, (g) => `${g}학년`));
    }
  }
  fill(root, subtabs(CURR_TABS, '#/overview'), head('교육과정 개요', '학교에 공개된 유닛 플래너 기준'),
    h('div', { class: 'seg', style: 'margin-bottom:14px', role: 'tablist' }, views.map(([k, label]) => h('button', { type: 'button', role: 'tab', class: k === v ? 'on' : '', onclick: () => { location.hash = '#/overview?v=' + k; } }, label))),
    body);
}
// 단원이 그 달에 걸쳐 있는가 (시작 월 + 기간)
function spans(u, m) {
  const start = SCHOOL.months.indexOf(Number(u.startMonth)), idx = SCHOOL.months.indexOf(m);
  if (start < 0 || idx < 0) return false;
  const weeks = Number(u.durationWeeks) || 4, endIdx = start + Math.floor(((Number(u.startWeek) || 1) - 1 + weeks - 1) / 4);
  return idx >= start && idx <= endIdx;
}
function verticalTable(list, gradeName) {
  if (!list.length) return empty('조건에 맞는 단원이 없습니다.');
  return h('div', { class: 'vert' }, [1, 2, 3].map((g) => {
    const us = list.filter((u) => gradeNum(u.grade) === g).sort((a, b) => SCHOOL.months.indexOf(+a.startMonth) - SCHOOL.months.indexOf(+b.startMonth));
    return h('section', { class: 'card' }, h('h2', {}, gradeName(g), h('small', { class: 'muted' }, ` · ${us.length}개 단원`)),
      us.length ? h('div', { class: 'vert-grid' }, us.map((u) => h('a', { class: 'task-card', href: '#/unit/' + u.id },
        h('p', { class: 'eyebrow' }, `${subj(u.subject)} · ${u.startMonth}월 ${u.startWeek}주차`), h('b', {}, u.title),
        h('div', { class: 'chips', style: 'margin:6px 0' }, u.keyConcept && h('span', { class: 'tag' }, u.keyConcept), u.globalContext && h('span', { class: 'tag gray' }, u.globalContext),
          u.objectives?.length > 0 && h('span', { class: 'tag gray' }, '기준 ' + u.objectives.join(''))),
        u.soi && h('p', { class: 'small muted' }, u.soi)))) : h('p', { class: 'muted small' }, '단원이 없습니다.'));
  }));
}

// 거르기 줄 (분석 · 단원 관리 공용)
function filterBar(all, redraw) {
  const set = (k) => (e) => { f[k] = k === 'year' ? Number(e.target.value) : e.target.value; keep(); redraw(k === 'year'); };
  return h('div', { class: 'filters', style: 'grid-template-columns: repeat(5, 1fr) auto' },
    yearSel(set('year')),
    h('select', { 'aria-label': '교과군', onchange: set('group') }, h('option', { value: '' }, '모든 교과군'), GROUPS.map((x) => h('option', { value: x, selected: x === f.group }, x))),
    h('select', { 'aria-label': '학년', onchange: set('grade') }, h('option', { value: '' }, '모든 학년'), [1, 2, 3].map((n) => h('option', { value: n, selected: String(n) === String(f.grade) }, n + '학년'))),
    h('select', { 'aria-label': '과목', onchange: set('subject') }, h('option', { value: '' }, '모든 과목'), SCHOOL.subjects.map((s) => h('option', { value: s, selected: s === f.subject }, subj(s)))),
    h('select', { 'aria-label': '작성자', onchange: set('author') }, h('option', { value: '' }, '모든 작성자'), [...new Set(all.map(authorOf))].filter(Boolean).sort().map((a) => h('option', { value: a, selected: a === f.author }, a))),
    h('button', { type: 'button', class: 'btn ghost small', onclick: () => { Object.assign(f, { group: '', grade: '', subject: '', author: '' }); keep(); redraw(false); } }, '초기화'));
}
const pick = (all) => all.filter((u) => (!f.group || subjectGroup(u.subject) === f.group) && (!f.grade || gradeNum(u.grade) === Number(f.grade)) && (!f.subject || u.subject === f.subject) && (!f.author || authorOf(u) === f.author));

// ── 교육과정 분석 ──
export async function mountAnalytics(root) {
  let all = await load(f.year), tasks = (await assess.tasks(f.year).catch(() => [])).filter(isSum), aiNote = '', aiBox = null;
  const v = hashQuery().v || 'balance';
  const views = [['balance', '균형 한눈에'], ['key', '핵심 개념'], ['related', '관련 개념'], ['gc', '세계적 맥락'], ['atl', 'ATL 기능군'], ['atlPlan', '단원별 ATL 수'], ['crit', '평가 기준']];
  async function draw(reload) {
    if (reload) { all = await load(f.year); tasks = (await assess.tasks(f.year).catch(() => [])).filter(isSum); }
    const us = pick(all), ids = new Set(us.map((u) => u.id)), ts = tasks.filter((t) => ids.has(t.unitId));
    const keyData = countBy(us.map((u) => u.keyConcept).filter(Boolean), SCHOOL.keyConcepts);
    const gcData = countBy(us.map((u) => u.globalContext).filter(Boolean), globalContexts());
    const atlData = countBy(us.flatMap((u) => [...new Set((u.atl || []).map((a) => a.category))]).filter(Boolean), atlCategories().map((c) => c.name));
    const relData = countBy(us.flatMap((u) => u.relatedConcepts || []), f.subject ? relatedFor(f.subject) : null).sort((a, b) => b[1] - a[1]);
    // 과목별 · 기준별 총괄평가 횟수 (MYP: 학년마다 네 기준을 각각 두 번 이상 평가)
    const subjects = SCHOOL.subjects.filter((s) => us.some((u) => u.subject === s));
    const critRows = subjects.flatMap((s) => [1, 2, 3].filter((g) => !f.grade || g === Number(f.grade)).map((g) => {
      const list = ts.filter((t) => t.subject === s && t.grades.includes(g));
      return { s, g, n: CRITERIA.map((c) => list.filter((t) => t.criteria.includes(c)).length), units: us.filter((u) => u.subject === s && gradeNum(u.grade) === g).length };
    })).filter((r) => r.units > 0);
    const body = {
      balance: () => h('div', { class: 'cards2' },
        h('section', { class: 'card' }, h('h2', {}, '아직 다루지 않은 것'),
          h('p', { class: 'muted small' }, `거른 단원 ${us.length}개 기준`),
          h('h3', { class: 'mini' }, '핵심 개념'), h('div', { class: 'chips' }, keyData.filter((d) => !d[1]).map((d) => h('span', { class: 'tag warn' }, d[0])), keyData.every((d) => d[1]) && h('span', { class: 'tag' }, '모두 다룸')),
          h('h3', { class: 'mini' }, '세계적 맥락'), h('div', { class: 'chips' }, gcData.filter((d) => !d[1]).map((d) => h('span', { class: 'tag warn' }, d[0])), gcData.every((d) => d[1]) && h('span', { class: 'tag' }, '모두 다룸')),
          h('h3', { class: 'mini' }, 'ATL 기능군'), h('div', { class: 'chips' }, atlData.filter((d) => !d[1]).map((d) => h('span', { class: 'tag warn' }, d[0])), atlData.every((d) => d[1]) && h('span', { class: 'tag' }, '모두 다룸'))),
        h('section', { class: 'card' }, h('h2', {}, '기준별 총괄평가 횟수'),
          h('p', { class: 'muted small' }, 'MYP 는 학년마다 과목의 네 기준(A~D)을 각각 두 번 이상 평가합니다. 2번보다 적으면 빨간색입니다.'),
          critRows.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'score-table' }, h('thead', {}, h('tr', {}, h('th', {}, '학년'), h('th', {}, '과목'), CRITERIA.map((c) => h('th', {}, c)))),
            h('tbody', {}, critRows.map((r) => h('tr', {}, h('td', {}, r.g + '학년'), h('td', {}, subj(r.s)), r.n.map((n) => h('td', {}, h('span', { class: 'lvpill ' + (n >= 2 ? 't4' : n === 1 ? 't2' : 't1') }, n)))))))) : h('p', { class: 'muted small' }, '총괄평가 과제가 없습니다.'))),
      key: () => h('section', { class: 'card' }, h('h2', {}, '핵심 개념'), bars(keyData, { zero: true })),
      related: () => h('section', { class: 'card' }, h('h2', {}, '관련 개념'), !f.subject && h('p', { class: 'muted small' }, '과목을 고르면 그 과목의 관련 개념 중 아직 안 쓴 것도 함께 보입니다.'), bars(relData, { zero: !!f.subject })),
      gc: () => h('section', { class: 'card' }, h('h2', {}, '세계적 맥락'), bars(gcData, { zero: true })),
      atl: () => h('section', { class: 'card' }, h('h2', {}, 'ATL 기능군'), bars(atlData, { zero: true })),
      atlPlan: () => h('section', { class: 'card' }, h('h2', {}, '단원별 ATL 기능 지표 수'), bars(us.map((u) => [`${subj(u.subject)} · ${u.title}`, (u.atl || []).length]), { zero: true })),
      crit: () => h('section', { class: 'card' }, h('h2', {}, '단원 플래너의 평가 기준'), bars(CRITERIA.map((c) => ['기준 ' + c, us.filter((u) => (u.objectives || []).includes(c)).length]), { zero: true })),
    }[v]();
    const summary = () => [`거른 범위: ${f.year}학년도 ${f.grade ? f.grade + '학년' : '전체 학년'} ${f.subject || f.group || '전체 과목'} · 단원 ${us.length}개`,
      '핵심 개념: ' + keyData.map((d) => `${d[0]} ${d[1]}`).join(', '), '세계적 맥락: ' + gcData.map((d) => `${d[0]} ${d[1]}`).join(', '),
      'ATL 기능군: ' + atlData.map((d) => `${d[0]} ${d[1]}`).join(', '),
      '기준별 총괄평가 횟수: ' + critRows.map((r) => `${r.g}학년 ${subj(r.s)} A${r.n[0]} B${r.n[1]} C${r.n[2]} D${r.n[3]}`).join('; '),
      '단원: ' + us.map((u) => `${gradeNum(u.grade)}학년 ${subj(u.subject)} '${u.title}' (${u.keyConcept || '-'}, ${u.globalContext || '-'})`).join('; ')].join('\n');
    fill(root, subtabs(CURR_TABS, '#/analytics'),
      h('div', { class: 'ed-head' }, h('div', {}, h('p', { class: 'eyebrow' }, '학교에 공개된 단원 + 내 단원'), h('h1', {}, '교육과정 분석')),
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn ghost small', onclick: () => {
          aiBox = aiAssist({ title: 'AI 로 교육과정 균형 의견 받기', unit: {}, context: summary(),
            fields: [{ key: 'analysis', label: '균형 분석 의견', hint: '위 분포를 보고 잘 된 점 2가지, 고르게 하기 위해 다음 학기에 고려할 점 3~4가지 (구체적인 개념 · 맥락 · 기준 이름으로). 학생 정보 없음', current: '' }],
            onApply: (val) => { aiNote = val.analysis; aiBox = null; draw(); }, onClose: () => { aiBox = null; draw(); } });
          draw(); } }, '✦ AI 균형 의견'), h('button', { type: 'button', class: 'btn ghost small', onclick: () => print() }, '인쇄 · PDF'))),
      h('div', { class: 'no-print' }, filterBar(all, draw)),
      aiBox, aiNote && h('section', { class: 'card ai-note' }, h('div', { class: 'ai-head' }, h('h2', {}, 'AI 균형 의견 (초안)'), h('button', { type: 'button', class: 'link', onclick: () => { aiNote = ''; draw(); } }, '닫기')), h('p', { class: 'pre' }, aiNote)),
      h('div', { class: 'seg no-print', style: 'margin:4px 0 14px; flex-wrap:wrap', role: 'tablist' }, views.map(([k, label]) => h('button', { type: 'button', role: 'tab', class: k === v ? 'on' : '', onclick: () => { location.hash = '#/analytics?v=' + k; } }, label))),
      body);
  }
  draw();
}

// ── 단원 관리 ──
export async function mountUnitMgmt(root) {
  let all = await load(f.year), tasks = await assess.tasks(f.year).catch(() => []);
  const v = hashQuery().v || 'list';
  const views = [['list', '단원 목록'], ['grade', '학년별'], ['group', '교과군별'], ['subject', '과목별'], ['author', '작성자별']];
  const rate = (u) => Math.round((FIELDS.filter((x) => filled(u, x)).length / FIELDS.length) * 100);
  async function draw(reload) {
    if (reload) { all = await load(f.year); tasks = await assess.tasks(f.year).catch(() => []); }
    const us = pick(all);
    const body = v === 'list'
      ? h('div', { class: 'table-wrap' }, h('table', { class: 'score-table mgmt' },
          h('thead', {}, h('tr', {}, ['학년', '단원', '과목', '작성자', '시작', '작성률', '총괄평가', 'TSC', '공개'].map((x) => h('th', {}, x)))),
          h('tbody', {}, us.map((u) => { const ts = tasks.filter((t) => t.unitId === u.id && isSum(t)), r = rate(u);
            return h('tr', {}, h('td', {}, gradeNum(u.grade) + '학년'), h('td', {}, h('a', { href: '#/unit/' + u.id }, h('b', {}, u.title))), h('td', {}, subj(u.subject)), h('td', {}, authorOf(u)),
              h('td', {}, `${u.startMonth}월 ${u.startWeek}주`), h('td', {}, h('span', { class: 'meter' }, h('i', { style: `width:${r}%` })), ` ${r}%`),
              h('td', {}, ts.length ? h('a', { href: '#/tasks?unit=' + u.id }, `${ts.length}개`) : h('span', { class: 'tag warn' }, '없음')),
              h('td', {}, ts.length ? (ts.every((t) => Object.keys(t.tsc || {}).length) ? '있음' : h('span', { class: 'tag warn' }, '일부 없음')) : '-'),
              h('td', {}, u.visibility === 'published' ? '공개' : '나만'));
          }))))
      : h('section', { class: 'card' }, bars({ grade: countBy(us.map((u) => gradeNum(u.grade) + '학년')), group: countBy(us.map((u) => subjectGroup(u.subject))), subject: countBy(us.map((u) => subj(u.subject))), author: countBy(us.map(authorOf)) }[v].sort((a, b) => b[1] - a[1])));
    fill(root, subtabs(CURR_TABS, '#/unit-mgmt'), head('단원 관리', `${f.year}학년도 · 거른 단원 ${us.length}개`), filterBar(all, draw),
      h('div', { class: 'seg', style: 'margin:4px 0 14px', role: 'tablist' }, views.map(([k, label]) => h('button', { type: 'button', role: 'tab', class: k === v ? 'on' : '', onclick: () => { location.hash = '#/unit-mgmt?v=' + k; } }, label))),
      us.length ? body : empty('조건에 맞는 단원이 없습니다.'));
  }
  draw();
}

// ── 교육과정 자료집 ──
export async function mountArchive(root) {
  const all = await load(f.year), tasks = (await assess.tasks(f.year).catch(() => [])).filter(isSum);
  let grade = Number(sessionStorage.getItem('at_arch_g') || 1), chosen = new Set(), view = 'pick';
  function unitBlock(u) {
    const ts = tasks.filter((t) => t.unitId === u.id);
    const row = (k, v) => v && String(Array.isArray(v) ? v.join(', ') : v).trim() && h('tr', {}, h('th', {}, k), h('td', { class: 'pre' }, Array.isArray(v) ? v.join(', ') : v));
    return h('article', { class: 'report-card' },
      h('header', {}, h('p', { class: 'eyebrow' }, `${f.year}학년도 · ${u.grade} · ${u.subject}`), h('h2', {}, u.title), h('p', { class: 'muted' }, `${u.startMonth}월 ${u.startWeek}주차부터 ${u.durationWeeks}주 · ${authorOf(u)}`)),
      h('table', { class: 'rc-table arch' }, h('tbody', {}, row('핵심 개념', u.keyConcept), row('관련 개념', u.relatedConcepts), row('세계적 맥락', u.globalContext), row('탐구 진술', u.soi),
        row('사실적 질문', u.qFactual), row('개념적 질문', u.qConceptual), row('논쟁적 질문', u.qDebatable), row('평가 기준', (u.objectives || []).map((c) => `${c} ${criterionTitle(u.subject, u.grade, c)}`)),
        row('ATL', (u.atl || []).map((a) => a.indicator)), row('학습 내용', u.content), row('형성평가 · 성찰', u.formative))),
      ts.map((t) => {
        const b = t.brief || {}, items = b.format === 'custom' ? (b.sections || []).map((s) => [s.title, s.text]) : BRIEF.map((x) => [x.label, b[x.key]]);
        return h('section', {}, h('h3', {}, `총괄평가: ${t.title}`), h('p', { class: 'muted small' }, `${t.start ? fmtDay(t.start) + ' ~ ' + fmtDay(t.end) + ' · ' : ''}기준 ${t.criteria.join(', ')}`),
          items.filter(([, x]) => x).map(([k, x]) => h('p', { class: 'pre small' }, h('b', {}, k + ' '), x)),
          t.criteria.map((c) => { const st = taskStrands(u.subject, u.grade, c, t.tsc?.[c]).filter((s) => Object.values(t.tsc?.[c]?.[s.strand] || {}).some(Boolean));
            return st.length > 0 && h('table', { class: 'tsc-table print', style: 'margin-top:8px' }, h('thead', {}, h('tr', {}, h('th', {}, `기준 ${c}`), st.map((s) => h('th', {}, strandName(c, s))))),
              h('tbody', {}, [...BANDS].reverse().map((bd) => h('tr', {}, h('th', {}, bd), st.map((s) => h('td', {}, t.tsc[c][s.strand]?.[bd] || ''))))));
          }));
      }));
  }
  function draw() {
    const us = all.filter((u) => gradeNum(u.grade) === grade);
    const subjects = SCHOOL.subjects.filter((s) => us.some((u) => u.subject === s));
    if (view === 'book') {
      const picked = us.filter((u) => chosen.has(u.id));
      return fill(root, h('div', { class: 'no-print' }, subtabs(CURR_TABS, '#/archive')),
        h('div', { class: 'ed-head no-print' }, h('div', {}, h('p', { class: 'eyebrow' }, '교육과정 자료집 미리보기'), h('h1', {}, `${f.year}학년도 ${grade}학년`)),
          h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn ghost small', onclick: () => { view = 'pick'; draw(); } }, '고르기로'), h('button', { type: 'button', class: 'btn small', onclick: () => print() }, '인쇄 · PDF'))),
        h('article', { class: 'report-card' }, h('header', {}, h('p', { class: 'eyebrow' }, 'MYP 교육과정 자료집'), h('h2', {}, `${f.year}학년도 ${grade}학년`)),
          h('table', { class: 'rc-table' }, h('thead', {}, h('tr', {}, h('th', {}, '과목'), h('th', {}, '단원'), h('th', {}, '시기'), h('th', {}, '핵심 개념'), h('th', {}, '세계적 맥락'))),
            h('tbody', {}, picked.map((u) => h('tr', {}, h('td', {}, subj(u.subject)), h('td', {}, u.title), h('td', {}, `${u.startMonth}월`), h('td', {}, u.keyConcept), h('td', {}, u.globalContext)))))),
        picked.map(unitBlock));
    }
    fill(root, subtabs(CURR_TABS, '#/archive'), head('교육과정 자료집', '학년을 고르고, 담을 단원을 체크하세요'),
      h('div', { class: 'filters', style: 'grid-template-columns: 1fr 1fr auto auto' }, yearSel(async (e) => { f.year = Number(e.target.value); keep(); mountArchive(root); }),
        h('select', { 'aria-label': '학년', onchange: (e) => { grade = Number(e.target.value); sessionStorage.setItem('at_arch_g', grade); chosen = new Set(); draw(); } }, [1, 2, 3].map((n) => h('option', { value: n, selected: n === grade }, n + '학년'))),
        h('button', { type: 'button', class: 'btn ghost small', onclick: () => { chosen = new Set(us.map((u) => u.id)); draw(); } }, '모두 고르기'),
        h('button', { type: 'button', class: 'btn small', onclick: () => { if (chosen.size) { view = 'book'; draw(); } } }, `자료집 만들기 (${chosen.size})`)),
      h('p', { class: 'muted small', style: 'margin-bottom:10px' }, '단원마다 플래너 요약, 총괄평가 과제 설명서, TSC 가 한 묶음으로 들어갑니다. 인증 준비 · 학부모 안내 · 학년 협의에 씁니다.'),
      subjects.length ? subjects.map((s) => h('section', { class: 'card' }, h('h2', {}, s),
        us.filter((u) => u.subject === s).map((u) => { const n = tasks.filter((t) => t.unitId === u.id).length;
          return h('label', { class: 'chk', style: 'padding:6px 0' }, h('input', { type: 'checkbox', checked: chosen.has(u.id), onchange: (e) => { e.target.checked ? chosen.add(u.id) : chosen.delete(u.id); root.querySelector('.filters .btn:not(.ghost)').textContent = `자료집 만들기 (${chosen.size})`; } }),
            h('span', {}, h('b', {}, u.title), h('small', {}, ` · ${u.startMonth}월 · 총괄평가 ${n}개 · ${authorOf(u)}`))); })))
        : empty('이 학년의 단원이 없습니다.'));
  }
  draw();
}
