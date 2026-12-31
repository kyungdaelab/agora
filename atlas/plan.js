// 학기 가계획 (학기 시작 전 교과 협의에서 세우는 교육과정 재구성) · 교과(군)별 주요 ATL
//   #/plan?v=subject   교과별로 적기: 과목 · 학년별 줄(프로젝트 · 시작주 ~ 종료주 · 단원 · 활동 · 평가 · IB 기준 · 봉사 연계)
//   #/plan?v=grade     학년별 전체보기: 과목 × 주차 표, 프로젝트는 색으로
//   #/plan?v=themes    공동 프로젝트: 이름 · 색 · 학년, 프로젝트마다 참여 과목
//   가계획 한 줄 → [AI 초안으로 유닛 만들기]: 가계획 + 같은 프로젝트의 다른 과목 계획 + 주요 ATL 을 이어받아 유닛 플래너 초안을 만든다 (학생 정보 없음)
//   구글 시트(교육과정 재구성 취합 양식)는 [자료 · AI]에 연결해 두면 여기서 불러올 수 있고, 시트에서 복사해 붙여 넣어도 된다
//   atlFocusView(year): 교육과정 개요의 '교과(군)별 주요 ATL'
import { h, fill, run, hashQuery, subtabs } from './dom.js';
import { sure, tell } from './ask.js';
import { api } from './api.js';
import { plans } from './plan-api.js';
import { SCHOOL, subjectGroup, objectivesFor, atlCategories, atlIndicators, JOINT_GROUPS, groupSubjects } from './school.js';
import { FIELD, blankUnit, normalize, aiFields, cleanAiValue, unitBrief } from './planner-schema.js';

export const SEM_MONTHS = { 1: [3, 4, 5, 6, 7, 8], 2: [8, 9, 10, 11, 12, 1, 2] };
const WEEKS = [1, 2, 3, 4];
const GROUPS = [...new Set(SCHOOL.subjects.map(subjectGroup))];
const PALETTE = ['#2f7d4f', '#2f6fb0', '#7b4fb3', '#b0662f', '#a33a6a', '#2f8f8f', '#8a7a2f'];
const subj = (s) => String(s || '').split(' / ')[1] || s || '';
const gradeLabel = (n) => SCHOOL.grades[Number(n) - 1] || '';
const weekList = (sem) => SEM_MONTHS[sem].flatMap((m) => WEEKS.map((w) => ({ m, w, label: `${m}월 ${w}주` })));
const posOf = (sem, m, w) => { const i = weekList(sem).findIndex((x) => x.m === Number(m) && x.w === Number(w)); return i; };
const span = (sem, r) => { const a = posOf(sem, r.sm, r.sw), b = posOf(sem, r.em, r.ew); return a < 0 ? null : [a, Math.max(a, b < 0 ? a : b)]; };
const when = (r) => (r.sm ? `${r.sm}월 ${r.sw}주` + (r.em && (r.em !== r.sm || r.ew !== r.sw) ? ` ~ ${r.em}월 ${r.ew}주` : '') : '시기 미정');
const defaultSem = () => { const m = new Date().getMonth() + 1; return m >= 3 && m <= 7 ? 1 : m >= 8 ? (m === 12 ? 1 : 2) : 1; };
const f = JSON.parse(sessionStorage.getItem('at_plan') || 'null') ?? { year: SCHOOL.currentYear, sem: defaultSem(), subject: SCHOOL.subjects[0], grade: 1 };
const keep = () => sessionStorage.setItem('at_plan', JSON.stringify(f));
const PLAN_TABS = [['#/plan?v=subject', '교과별로 적기'], ['#/plan?v=grade', '학년별 전체보기'], ['#/plan?v=themes', '공동 프로젝트']];
const head = (title, sub) => h('div', { class: 'ed-head' }, h('div', {}, h('p', { class: 'eyebrow' }, sub), h('h1', {}, title)));
const colorOf = (themes, name) => (name ? themes.find((t) => t.name === name)?.color || '#8a857c' : '#9c988f');

export async function mountPlan(root, me, CURR_TABS) {
  const v = hashQuery().v || 'subject';
  let data = await plans.data(f.year, f.sem), atl = await plans.atl(f.year).catch(() => []);
  let editing = null, importOpen = false;
  const reload = async () => { data = await plans.data(f.year, f.sem); draw(); };
  const set = (k, num) => async (e) => { f[k] = num ? Number(e.target.value) : e.target.value; keep(); editing = null; if (k === 'year' || k === 'sem') { data = await plans.data(f.year, f.sem); atl = await plans.atl(f.year).catch(() => []); } draw(); };
  const bar = (...extra) => h('div', { class: 'filters', style: `grid-template-columns: repeat(${2 + extra.length}, minmax(0, 220px))` },
    h('select', { 'aria-label': '학년도', onchange: set('year', true) }, SCHOOL.years.map((y) => h('option', { value: y, selected: y === Number(f.year) }, y + '학년도'))),
    h('select', { 'aria-label': '학기', onchange: set('sem', true) }, [1, 2].map((s) => h('option', { value: s, selected: s === Number(f.sem) }, s + '학기'))), ...extra);

  function draw() {
    let body;
    if (v === 'grade') body = gradeView();
    else if (v === 'themes') body = themesView();
    else body = subjectView();
    fill(root, subtabs(CURR_TABS, '#/plan'), head('학기 가계획', `${f.year}학년도 ${f.sem}학기 · 학기 시작 전 교과 협의`),
      h('div', { class: 'seg', style: 'margin-bottom:14px', role: 'tablist' }, PLAN_TABS.map(([href, label]) => h('button', { type: 'button', role: 'tab', class: href.endsWith('=' + v) ? 'on' : '', onclick: () => { location.hash = href; } }, label))),
      body);
  }

  // ── 교과별로 적기 ──
  function subjectView() {
    const mine = data.rows.filter((r) => r.subject === f.subject);
    return h('div', {},
      bar(h('select', { 'aria-label': '과목', onchange: set('subject') }, GROUPS.map((g) => h('optgroup', { label: g }, groupSubjects(g).map((s) => h('option', { value: s, selected: s === f.subject }, subj(s))))))),
      h('div', { class: 'row', style: 'margin:0 0 14px' },
        h('button', { type: 'button', class: 'btn ghost small' + (importOpen ? ' on' : ''), onclick: () => { importOpen = !importOpen; draw(); } }, '구글 시트에서 불러오기'),
        h('span', { class: 'muted small' }, '줄마다 [AI 초안으로 유닛 만들기]를 누르면 유닛 플래너 초안이 만들어집니다. 같은 프로젝트의 다른 과목 계획과 교과(군)의 주요 ATL 도 함께 읽습니다.')),
      importOpen && importBox(),
      [1, 2, 3].map((g) => {
        const rows = mine.filter((r) => Number(r.grade) === g).sort((a, b) => (posOf(f.sem, a.sm, a.sw) - posOf(f.sem, b.sm, b.sw)));
        return h('section', { class: 'card' }, h('h2', {}, `${g}학년`, h('small', { class: 'muted' }, ` · ${rows.length}줄`)),
          rows.map((r) => (editing === r.id ? rowForm(r) : rowCard(r))),
          editing === 'new-' + g ? rowForm({ id: '', subject: f.subject, grade: g, theme: '', sm: null, sw: null, em: null, ew: null, title: '', activity: '', assessment: '', criteria: [], service: false, note: '' })
            : h('button', { type: 'button', class: 'btn ghost small', style: 'margin-top:8px', onclick: () => { editing = 'new-' + g; draw(); } }, '+ 줄 더하기'));
      }));
  }

  function rowCard(r) {
    const err = h('p', { class: 'err' });
    const obj = objectivesFor({ subject: r.subject, grade: gradeLabel(r.grade) });
    return h('article', { class: 'pl-row', style: `--pc:${colorOf(data.themes, r.theme)}` },
      h('div', { class: 'pl-row-main' },
        h('p', { class: 'eyebrow' }, when(r), ' · ', r.theme || '일반 수업', r.ownerName && ` · ${r.ownerName}`),
        h('b', {}, r.title || '(단원 · 활동명 없음)'),
        r.activity && h('p', { class: 'small' }, r.activity),
        h('div', { class: 'chips', style: 'margin-top:6px' },
          r.assessment && h('span', { class: 'tag gray' }, '평가: ' + r.assessment),
          (r.criteria || []).map((c) => h('span', { class: 'tag', title: obj.find((o) => o.code === c)?.title || '' }, '기준 ' + c + (obj.find((o) => o.code === c) ? ' ' + obj.find((o) => o.code === c).title : ''))),
          r.service && h('span', { class: 'tag warn' }, '봉사 연계'),
          r.note && h('span', { class: 'tag gray' }, r.note))),
      h('div', { class: 'pl-row-act' },
        r.unitId ? h('a', { class: 'btn small', href: '#/unit/' + r.unitId }, '유닛 플래너 열기')
          : [h('button', { type: 'button', class: 'btn small ai', onclick: (e) => run(e.currentTarget, () => makeUnit(r, true, e.currentTarget), err) }, 'AI 초안으로 유닛 만들기'),
            h('button', { type: 'button', class: 'link small', onclick: (e) => run(e.currentTarget, () => makeUnit(r, false), err) }, '빈 유닛으로 만들기')],
        r.mine && h('button', { type: 'button', class: 'link small', onclick: () => { editing = r.id; draw(); } }, '고치기'),
        err));
  }

  function rowForm(r0) {
    const r = { ...r0, criteria: [...(r0.criteria || [])] }, err = h('p', { class: 'err' });
    const weeks = weekList(f.sem), obj = objectivesFor({ subject: r.subject, grade: gradeLabel(r.grade) });
    const wkSel = (mk, wk, label) => h('label', {}, h('span', { class: 'small muted' }, label),
      h('select', { onchange: (e) => { const [m, w] = e.target.value.split('-').map(Number); r[mk] = m || null; r[wk] = w || null; } },
        h('option', { value: '' }, '고르세요'), weeks.map((x) => h('option', { value: `${x.m}-${x.w}`, selected: r[mk] === x.m && r[wk] === x.w }, x.label))));
    const txt = (k, label, ph, area) => h('label', { class: area ? 'wide' : '' }, h('span', { class: 'small muted' }, label),
      h(area ? 'textarea' : 'input', { value: r[k] || '', placeholder: ph || '', rows: area ? 3 : null, oninput: (e) => { r[k] = e.target.value; } }));
    return h('form', { class: 'pl-form', onsubmit: (e) => { e.preventDefault(); run(e.submitter, async () => {
      if (!r.title.trim() && !r.activity.trim()) throw new Error('단원 · 활동명이나 핵심 활동을 적어 주세요');
      if (r.sm && r.em && posOf(f.sem, r.em, r.ew) < posOf(f.sem, r.sm, r.sw)) throw new Error('종료주가 시작주보다 앞입니다');
      if (r.sm && !r.em) { r.em = r.sm; r.ew = r.sw; }
      await plans.save({ ...r, year: f.year, semester: f.sem }); editing = null; await reload(); }, err); } },
      h('label', {}, h('span', { class: 'small muted' }, '수업 구분'),
        h('select', { onchange: (e) => { r.theme = e.target.value; } }, h('option', { value: '' }, '일반 수업 (프로젝트 아님)'),
          data.themes.filter((t) => !t.grades?.length || t.grades.includes(Number(r.grade))).map((t) => h('option', { value: t.name, selected: t.name === r.theme }, t.name)),
          r.theme && !data.themes.some((t) => t.name === r.theme) && h('option', { value: r.theme, selected: true }, r.theme))),
      wkSel('sm', 'sw', '시작주'), wkSel('em', 'ew', '종료주 (한 주면 같게)'),
      txt('title', '단원 · 활동명', '예: 함께 사는 공간, 함께 지는 책임'),
      txt('activity', '핵심 활동 내용', '무엇을 배우고 어떤 활동을 하는지', true),
      txt('assessment', '평가 (산출물 · 수행 내용)', '예: 캠페인 기획서와 실행 보고'),
      h('div', {}, h('span', { class: 'small muted' }, 'IB 평가기준'),
        h('div', { class: 'chips' }, ['A', 'B', 'C', 'D'].map((c) => h('label', { class: 'pl-check' }, h('input', { type: 'checkbox', checked: r.criteria.includes(c), onchange: (e) => { r.criteria = e.target.checked ? [...r.criteria, c] : r.criteria.filter((x) => x !== c); } }),
          ' ' + c + (obj.find((o) => o.code === c) ? ' ' + obj.find((o) => o.code === c).title : ''))))),
      h('label', { class: 'pl-check' }, h('input', { type: 'checkbox', checked: !!r.service, onchange: (e) => { r.service = e.target.checked; } }), ' 활동으로서의 봉사와 연계'),
      txt('note', '비고', ''),
      h('div', { class: 'row wide' }, h('button', { class: 'btn small' }, '저장'), h('button', { type: 'button', class: 'btn ghost small', onclick: () => { editing = null; draw(); } }, '취소'),
        r.id && h('button', { type: 'button', class: 'btn danger small', onclick: (e) => { if (sure(`'${r.title || '이 줄'}' 가계획을 지울까요?`)) run(e.currentTarget, async () => { await plans.remove(r.id); editing = null; await reload(); }, err); } }, '지우기')),
      h('div', { class: 'wide' }, err));
  }

  // ── 구글 시트 · 붙여넣기에서 불러오기 ──
  function importBox() {
    const err = h('p', { class: 'err' }), out = h('div');
    let parsed = [];
    const preview = () => {
      const bySub = {}; parsed.forEach((p) => { bySub[p.subject] = (bySub[p.subject] || 0) + 1; });
      fill(out, parsed.length ? [h('p', { class: 'small', style: 'margin-top:10px' }, `찾은 줄 ${parsed.length}개: `, Object.entries(bySub).map(([s, n]) => `${subj(s)} ${n}`).join(' · ')),
        h('button', { type: 'button', class: 'btn small', style: 'margin-top:8px', onclick: (e) => run(e.currentTarget, async () => {
          const have = new Set(data.rows.map((r) => [r.subject, r.grade, r.title, r.sm, r.sw].join('|')));
          const themes = [...new Set(parsed.map((p) => p.theme).filter(Boolean))].filter((n) => !data.themes.some((t) => t.name === n));
          for (const [i, name] of themes.entries()) {
            const grades = [...new Set(parsed.filter((p) => p.theme === name).map((p) => p.grade))];
            await plans.saveTheme({ id: '', year: f.year, semester: f.sem, name, color: PALETTE[(data.themes.length + i) % PALETTE.length], grades });
          }
          let n = 0;
          for (const p of parsed) { if (have.has([p.subject, p.grade, p.title, p.sm, p.sw].join('|'))) continue; await plans.save({ ...p, id: '', year: f.year, semester: f.sem }); n++; }
          importOpen = false; await reload(); tell(`${n}줄을 불러왔습니다${parsed.length - n ? ` (이미 있는 ${parsed.length - n}줄은 건너뜀)` : ''}${themes.length ? `. 프로젝트 ${themes.length}개도 만들었습니다` : ''}`);
        }, err) }, `${f.year}학년도 ${f.sem}학기 가계획으로 불러오기`)] : h('p', { class: 'muted small', style: 'margin-top:10px' }, '불러올 줄을 찾지 못했습니다. 첫 줄(학년 · 수업 구분 · 시작주 …)이 있는지 확인해 주세요.'));
    };
    const srcSel = h('select', { 'aria-label': '연결된 자료' }, h('option', { value: '' }, '연결된 구글 시트 고르기'));
    api.sources().then((list) => list.filter((s) => /sheet|spreadsheet|시트/i.test(String(s.kind || s.mimeType || '')) || /교육과정|재구성|가계획/.test(s.title || '')).forEach((s) => srcSel.append(h('option', { value: s.id }, s.title)))).catch(() => {});
    const paste = h('textarea', { rows: 5, placeholder: '구글 시트에서 첫 줄(학년 · 수업 구분 · 시작주 · 종료주 · 단원·활동명 …)부터 복사해 여기에 붙여 넣기. 지금 고른 과목으로 들어갑니다.' });
    return h('section', { class: 'card soft' }, h('h2', {}, '구글 시트에서 불러오기'),
      h('p', { class: 'small muted' }, '"교육과정 재구성 취합 양식"처럼 교과별 탭에 학년 · 수업 구분 · 시작주 · 종료주 · 단원·활동명 · 핵심 활동 · 평가 · IB 평가기준 · 봉사 연계 · 비고 열이 있는 시트를 읽습니다. 탭 이름이 과목 이름(국어, 사회, 기술가정 …)이면 과목을 저절로 나눕니다. 학년별 전체보기 탭은 읽지 않습니다.'),
      h('div', { class: 'row' }, srcSel, h('button', { type: 'button', class: 'btn ghost small', onclick: (e) => run(e.currentTarget, async () => {
        if (!srcSel.value) throw new Error('[자료 · AI]에서 먼저 구글 시트를 연결한 뒤 골라 주세요');
        parsed = parseSheetText(await api.sourceText(srcSel.value)); preview(); }, err) }, '시트 읽기'), h('a', { class: 'link small', href: '#/sources' }, '시트 연결하러 가기')),
      paste, h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn ghost small', onclick: () => { parsed = parseRows(paste.value.split(/\r?\n/).map((l) => l.split('\t')), f.subject); preview(); } }, `붙여 넣은 줄 읽기 (${subj(f.subject)})`)),
      out, err);
  }

  // ── AI 초안으로 유닛 만들기 ──
  async function makeUnit(r, withAi, btn) {
    const u = normalize(blankUnit());
    const a = posOf(f.sem, r.sm, r.sw), b = posOf(f.sem, r.em, r.ew);
    const weeks = a >= 0 ? Math.max(1, (b >= a ? b : a) - a + 1) : 4;
    Object.assign(u, { title: r.title || '(제목 없음)', subject: r.subject, grade: gradeLabel(r.grade), year: Number(f.year), startMonth: r.sm || u.startMonth, startWeek: r.sw || 1,
      durationWeeks: Math.min(Math.max(weeks, SCHOOL.durations[0]), SCHOOL.durations.at(-1)), visibility: 'draft',
      description: [r.activity, r.assessment && '평가: ' + r.assessment, r.theme && '학기 공동 프로젝트: ' + r.theme].filter(Boolean).join('\n') });
    const codes = objectivesFor(u).map((o) => o.code);
    u.objectives = (r.criteria || []).filter((c) => codes.includes(c));
    const focus = focusFor(atl, r.subject, r.grade);
    u.atl = focus.flatMap((x) => x.items).filter((i) => i.indicator).map((i) => ({ category: i.category, cluster: i.cluster, indicator: i.indicator, connection: '' }));
    if (withAi) {
      const fields = aiFields(u, { onlyEmpty: true });
      const srcs = await api.sources().catch(() => []), saved = JSON.parse(localStorage.getItem('at_ai_pick') || 'null');
      const sourceIds = (saved || []).filter((id) => srcs.some((s) => s.id === id));
      const old = btn.textContent; btn.textContent = 'AI 가 초안을 쓰는 중… (보통 20~60초)';
      try {
        const res = await api.fill({ unit: unitBrief(u), fields, sourceIds, note: '학기 가계획(교과 협의 내용)을 바탕으로 유닛 플래너 초안을 씁니다. 가계획의 활동 · 평가 · IB 기준을 지키고, 같은 프로젝트의 다른 과목과 이어지게 씁니다.', context: planContext(r, data, focus) });
        for (const d of fields) { const v = cleanAiValue(FIELD[d.key], u, res.values?.[d.key]); if (v !== undefined) { u[d.key] = v; u.ai[d.key] = true; } }
      } finally { btn.textContent = old; }
    }
    const id = await api.saveUnit(u);
    await plans.link(r.id, id);
    location.hash = '#/unit/' + id;
  }

  // ── 학년별 전체보기 ──
  function gradeView() {
    const g = Number(f.grade) || 1, weeks = weekList(f.sem), rows = data.rows.filter((r) => Number(r.grade) === g);
    const cols = `150px repeat(${weeks.length}, minmax(34px, 1fr))`;
    const legend = h('div', { class: 'chips', style: 'margin-bottom:10px' }, [{ name: '', color: colorOf(data.themes, '') }, ...data.themes.filter((t) => !t.grades?.length || t.grades.includes(g))]
      .map((t) => h('span', { class: 'pl-legend', style: `--pc:${t.color}` }, t.name || '일반 수업')));
    const lines = [];
    for (const grp of GROUPS) for (const s of groupSubjects(grp)) {
      const rs = rows.filter((r) => r.subject === s).map((r) => ({ r, sp: span(f.sem, r) })).filter((x) => x.sp).sort((a, b) => a.sp[0] - b.sp[0]);
      const lanes = [];
      rs.forEach((x) => { const lane = lanes.find((l) => l.at(-1).sp[1] < x.sp[0]); if (lane) lane.push(x); else lanes.push([x]); });
      (lanes.length ? lanes : [[]]).forEach((lane, i) => lines.push(h('div', { class: 'pl-line', style: `grid-template-columns:${cols}` },
        h('div', { class: 'pl-sub' }, i === 0 && [h('small', {}, grp), ' ', subj(s)]),
        lane.map(({ r, sp }) => h('button', { type: 'button', class: 'pl-bar', style: `grid-column:${sp[0] + 2} / ${sp[1] + 3}; --pc:${colorOf(data.themes, r.theme)}`, title: `${when(r)} · ${r.theme || '일반 수업'}\n${r.title}\n${r.activity || ''}\n평가: ${r.assessment || '-'}${r.criteria?.length ? '\nIB: ' + r.criteria.join(', ') : ''}${r.service ? '\n봉사 연계' : ''}`,
          onclick: () => { f.subject = s; keep(); editing = r.id; location.hash = '#/plan?v=subject'; } },
          h('b', {}, r.title || '(제목 없음)'), r.criteria?.length > 0 && h('small', {}, r.criteria.join('')), r.service && h('small', {}, ' · 봉사'))))));
    }
    const mHead = h('div', { class: 'pl-line pl-head', style: `grid-template-columns:${cols}` }, h('div', {}), SEM_MONTHS[f.sem].map((m) => h('div', { style: `grid-column: span ${WEEKS.length}` }, m + '월')));
    const wHead = h('div', { class: 'pl-line pl-head', style: `grid-template-columns:${cols}` }, h('div', {}), weeks.map((x) => h('div', { class: 'small muted' }, x.w)));
    return h('div', {},
      bar(h('select', { 'aria-label': '학년', onchange: set('grade', true) }, [1, 2, 3].map((n) => h('option', { value: n, selected: n === g }, n + '학년')))),
      h('p', { class: 'muted small', style: 'margin-bottom:10px' }, '교과별로 적은 가계획이 주차별로 모입니다. 막대를 누르면 그 줄을 고칠 수 있습니다. 같은 색이 같은 시기에 모이면 교과 간 연계가 잘 된 것입니다.'),
      legend, rows.length ? h('div', { class: 'table-wrap' }, h('div', { class: 'pl-grid', style: `min-width:${150 + weeks.length * 40}px` }, mHead, wHead, lines)) : h('p', { class: 'empty-msg' }, '이 학년의 가계획이 아직 없습니다. [교과별로 적기]에서 시작해 보세요.'));
  }

  // ── 공동 프로젝트 ──
  function themesView() {
    const err = h('p', { class: 'err' });
    const form = (t0) => {
      const t = { ...t0, grades: [...(t0.grades || [1, 2, 3])] };
      return h('form', { class: 'pl-form', onsubmit: (e) => { e.preventDefault(); run(e.submitter, async () => { if (!t.name.trim()) throw new Error('프로젝트 이름을 적어 주세요'); await plans.saveTheme({ ...t, year: f.year, semester: f.sem }); editing = null; await reload(); }, err); } },
        h('label', { class: 'wide' }, h('span', { class: 'small muted' }, '프로젝트 이름'), h('input', { value: t.name, placeholder: '예: 나의 삶은 내가 책임진다', oninput: (e) => { t.name = e.target.value; } })),
        h('label', {}, h('span', { class: 'small muted' }, '색'), h('input', { type: 'color', value: t.color || PALETTE[0], oninput: (e) => { t.color = e.target.value; } })),
        h('div', {}, h('span', { class: 'small muted' }, '학년'), h('div', { class: 'chips' }, [1, 2, 3].map((g) => h('label', { class: 'pl-check' }, h('input', { type: 'checkbox', checked: t.grades.includes(g), onchange: (e) => { t.grades = e.target.checked ? [...t.grades, g] : t.grades.filter((x) => x !== g); } }), ` ${g}학년`)))),
        h('div', { class: 'row wide' }, h('button', { class: 'btn small' }, '저장'), h('button', { type: 'button', class: 'btn ghost small', onclick: () => { editing = null; draw(); } }, '취소'),
          t.id && t.mine && h('button', { type: 'button', class: 'btn danger small', onclick: (e) => { if (sure(`'${t.name}' 프로젝트를 지울까요? 가계획 줄은 남고 '수업 구분'만 그대로 적혀 있습니다.`)) run(e.currentTarget, async () => { await plans.removeTheme(t.id); editing = null; await reload(); }, err); } }, '지우기')));
    };
    return h('div', {}, bar(),
      h('p', { class: 'muted small', style: 'margin-bottom:10px' }, '이번 학기에 여러 교과가 함께하는 프로젝트를 정해 두면, 교과별로 적을 때 "수업 구분"에서 고를 수 있고 전체보기에서 같은 색으로 보입니다.'),
      data.themes.map((t) => editing === t.id ? h('section', { class: 'card' }, form(t)) : h('section', { class: 'card pl-theme', style: `--pc:${t.color}` },
        h('div', { class: 'row', style: 'margin:0;justify-content:space-between' }, h('h2', {}, t.name), t.mine && h('button', { type: 'button', class: 'link small', onclick: () => { editing = t.id; draw(); } }, '고치기')),
        h('p', { class: 'small muted' }, (t.grades || []).map((g) => g + '학년').join(' · ')),
        (t.grades?.length ? t.grades : [1, 2, 3]).map((g) => { const rs = data.rows.filter((r) => r.theme === t.name && Number(r.grade) === g);
          return h('div', { style: 'margin-top:8px' }, h('b', { class: 'small' }, `${g}학년 · ${rs.length}과목`), h('div', { class: 'chips', style: 'margin-top:4px' },
            rs.length ? rs.sort((a, b) => posOf(f.sem, a.sm, a.sw) - posOf(f.sem, b.sm, b.sw)).map((r) => h('span', { class: 'tag gray', title: r.activity }, `${subj(r.subject)} · ${when(r)} · ${r.title}`)) : h('span', { class: 'muted small' }, '아직 참여한 과목이 없습니다'))); }))),
      editing === 'new-theme' ? h('section', { class: 'card' }, form({ id: '', name: '', color: PALETTE[data.themes.length % PALETTE.length], grades: [1, 2, 3] }))
        : h('button', { type: 'button', class: 'btn ghost small', onclick: () => { editing = 'new-theme'; draw(); } }, '+ 프로젝트 더하기'),
      err);
  }

  draw();
}

// AI 에게 함께 보내는 가계획 내용 (학생 정보 없음)
function planContext(r, data, focus) {
  const line = (k, v) => (v ? `- ${k}: ${v}` : '');
  const others = r.theme ? data.rows.filter((x) => x.id !== r.id && x.theme === r.theme && Number(x.grade) === Number(r.grade)) : [];
  const near = data.rows.filter((x) => x.id !== r.id && Number(x.grade) === Number(r.grade) && x.subject !== r.subject && !others.includes(x) && x.sm === r.sm).slice(0, 8);
  return [
    '## 학기 가계획 (학기 시작 전 교과 협의에서 정한 것)',
    line('과목', r.subject), line('학년', gradeLabel(r.grade)), line('학기', `${f.year}학년도 ${f.sem}학기`), line('기간', when(r)), line('수업 구분', r.theme || '일반 수업'),
    line('단원 · 활동명', r.title), line('핵심 활동', r.activity), line('평가 (산출물 · 수행 내용)', r.assessment), line('IB 평가기준', (r.criteria || []).join(', ')), r.service ? '- 활동으로서의 봉사와 연계함' : '', line('비고', r.note),
    others.length ? `\n## 같은 프로젝트(${r.theme})의 다른 과목 계획 (교과 간 연계에 쓰기)\n` + others.map((x) => `- ${subj(x.subject)} (${when(x)}): ${x.title} — ${x.activity || ''}${x.assessment ? ' / 평가: ' + x.assessment : ''}`).join('\n') : '',
    near.length ? '\n## 같은 시기 같은 학년의 다른 과목 계획\n' + near.map((x) => `- ${subj(x.subject)} (${when(x)}): ${x.title}`).join('\n') : '',
    focus.length ? '\n## 이 교과(군)가 중요하게 보는 ATL (단원의 ATL · 수업 흐름에 반영)\n' + focus.map((x) => `- ${x.target}: ${x.items.map((i) => i.indicator ? `${i.cluster} — ${i.indicator}` : i.cluster).join(', ')}${x.note ? ' (' + x.note + ')' : ''}`).join('\n') : '',
  ].filter(Boolean).join('\n');
}
// 과목 · 교과군에 맞는 주요 ATL (과목 이름 → 교과군 이름 순)
export function focusFor(atl, subject, grade) {
  return (atl || []).filter((a) => (a.target === subject || a.target === subjectGroup(subject)) && (!grade || !a.grades?.length || a.grades.includes(Number(grade))));
}

// ── 시트 글자 읽기 ──
// 연결된 시트의 글자: "## 탭 이름\n칸 | 칸 | …" 묶음. 탭 이름이 과목 이름인 것만 읽는다
export function parseSheetText(text) {
  const out = [];
  for (const part of String(text || '').split(/^## /m).slice(1)) {
    const nl = part.indexOf('\n'), title = part.slice(0, nl < 0 ? undefined : nl).trim(), body = nl < 0 ? '' : part.slice(nl + 1);
    const key = (s) => String(s).replace(/[·\s]/g, '');
    const subject = SCHOOL.subjects.find((s) => key(subj(s)) === key(title));
    if (!subject) continue;
    out.push(...parseRows(body.split('\n').map((l) => l.split(' | ')), subject));
  }
  return out;
}
const COLS = { grade: /^학년$/, theme: /수업\s*구분/, start: /시작주/, end: /종료주/, title: /단원|활동명/, activity: /핵심\s*활동/, assessment: /^평가/, criteria: /IB|평가기준/, service: /봉사/, note: /비고/ };
export function parseRows(rows, subject) {
  let map = null; const out = [];
  for (const raw of rows) {
    const cells = raw.map((c) => String(c ?? '').trim());
    if (!map) {
      if (cells.some((c) => COLS.grade.test(c)) && cells.some((c) => COLS.start.test(c))) {
        map = {}; for (const [k, re] of Object.entries(COLS)) { const i = cells.findIndex((c, j) => re.test(c) && !Object.values(map).includes(j)); if (i >= 0) map[k] = i; }
        if (map.criteria === map.assessment) delete map.criteria;
      }
      continue;
    }
    const g = (k) => (map[k] == null ? '' : cells[map[k]] || '');
    const grade = Number((/([123])\s*학년/.exec(g('grade')) || [])[1]);
    if (!grade || (!g('title') && !g('activity'))) continue;
    const wk = (s) => { const m = /(\d{1,2})\s*월\s*(\d)\s*주/.exec(s); return m ? [Number(m[1]), Math.min(4, Number(m[2]))] : [null, null]; };
    const [sm, sw] = wk(g('start')), [em0, ew0] = wk(g('end'));
    const theme = /일반\s*수업/.test(g('theme')) ? '' : g('theme').replace(/\s*\[\s*\d\s*학년\s*\]\s*$/, '').trim();
    const crit = [...new Set([...g('criteria').matchAll(/(?:^|[\s,\/·])([A-D])(?=$|[\s,:.)\-]|[가-힣])/g)].map((m) => m[1]))].sort();
    out.push({ subject, grade, theme, sm, sw, em: em0 || sm, ew: ew0 || sw, title: g('title').slice(0, 200), activity: g('activity').slice(0, 3000),
      assessment: g('assessment').replace(/^-$/, '').slice(0, 1000), criteria: crit, service: /해당|예|o|✓|true/i.test(g('service')), note: g('note').slice(0, 1000) });
  }
  return out;
}

// ── 교과(군)별 주요 ATL (교육과정 개요 안) ──
export async function atlFocusView(year, units, redraw) {
  const list = await plans.atl(year).catch(() => []);
  const box = h('div');
  let editing = null;
  const clusters = atlCategories().flatMap((c) => c.clusters.map((cl) => ({ category: c.name, cluster: cl })));
  const targets = GROUPS.flatMap((g) => (JOINT_GROUPS.includes(g) ? [g, ...groupSubjects(g)] : [g]));
  const used = (t) => { const us = units.filter((u) => u.subject === t || subjectGroup(u.subject) === t); const m = {}; us.forEach((u) => (u.atl || []).forEach((a) => { m[a.cluster] = (m[a.cluster] || 0) + 1; })); return { m, n: us.length }; };
  const paint = () => fill(box,
    h('p', { class: 'muted small', style: 'margin-bottom:10px' }, '교과 또는 교과군이 3년 동안 특히 길러 주려는 ATL 을 적어 둡니다. ● 는 주요 ATL, 숫자는 이 학년도 유닛 플래너에서 실제로 그 기능 집합을 고른 단원 수입니다. 주요 ATL 인데 0 이면 단원에 아직 반영되지 않은 것입니다. 가계획으로 유닛 초안을 만들 때 AI 도 이 내용을 읽습니다.'),
    h('div', { class: 'table-wrap' }, h('table', { class: 'ov-table atl-mx' },
      h('thead', {}, h('tr', {}, h('th', {}, 'ATL 기능 집합'), targets.map((t) => h('th', {}, String(t).includes(' / ') ? subj(t) : t)))),
      h('tbody', {}, clusters.map((c) => h('tr', {}, h('th', {}, h('small', { class: 'muted' }, c.category), h('br'), c.cluster),
        targets.map((t) => { const fo = list.find((a) => a.target === t), on = fo?.items.some((i) => i.cluster === c.cluster), n = used(t).m[c.cluster] || 0;
          return h('td', { class: on ? (n ? 'atl-on' : 'atl-gap') : '' }, on ? '● ' : '', n ? String(n) : on ? '0' : ''); })))))),
    h('div', { class: 'vert-grid', style: 'margin-top:14px' }, targets.map((t) => {
      const fo = list.find((a) => a.target === t);
      if (editing === t) return editor(t, fo);
      return h('section', { class: 'card', style: 'margin:0' }, h('div', { class: 'row', style: 'margin:0;justify-content:space-between' }, h('h2', {}, String(t).includes(' / ') ? subj(t) : t,
        JOINT_GROUPS.includes(t) && h('small', { class: 'muted' }, ' (교과군)')), h('button', { type: 'button', class: 'link small', onclick: () => { editing = t; paint(); } }, fo ? '고치기' : '적기')),
        fo ? [h('p', { class: 'small muted' }, (fo.grades || []).map((g) => g + '학년').join(' · '), fo.by && ` · ${fo.by}`),
          h('div', { class: 'chips', style: 'margin:6px 0' }, fo.items.map((i) => h('span', { class: 'tag', title: i.category }, i.indicator ? `${i.cluster}: ${i.indicator}` : i.cluster))), fo.note && h('p', { class: 'small' }, fo.note)]
          : h('p', { class: 'muted small' }, '아직 적지 않았습니다.'));
    })));
  function editor(t, fo) {
    const st = { grades: [...(fo?.grades || [1, 2, 3])], items: [...(fo?.items || [])].map((i) => ({ ...i })), note: fo?.note || '' }, err = h('p', { class: 'err' });
    const has = (cl, ind = '') => st.items.some((i) => i.cluster === cl && (i.indicator || '') === ind);
    const toggle = (c, ind = '') => { st.items = has(c.cluster, ind) ? st.items.filter((i) => !(i.cluster === c.cluster && (i.indicator || '') === ind)) : [...st.items, { category: c.category, cluster: c.cluster, indicator: ind }]; };
    const card = h('section', { class: 'card', style: 'margin:0; grid-column: 1 / -1' });
    const draw = () => fill(card, h('h2', {}, String(t).includes(' / ') ? subj(t) : t, ' 주요 ATL'),
      h('div', { class: 'chips', style: 'margin-bottom:8px' }, [1, 2, 3].map((g) => h('label', { class: 'pl-check' }, h('input', { type: 'checkbox', checked: st.grades.includes(g), onchange: (e) => { st.grades = e.target.checked ? [...st.grades, g] : st.grades.filter((x) => x !== g); } }), ` ${g}학년`))),
      clusters.map((c) => h('div', { class: 'atl-focus-row' },
        h('label', { class: 'pl-check' }, h('input', { type: 'checkbox', checked: has(c.cluster), onchange: () => { toggle(c); draw(); } }), ` ${c.cluster}`, h('small', { class: 'muted' }, ` · ${c.category}`)),
        (has(c.cluster) || st.items.some((i) => i.cluster === c.cluster && i.indicator)) && h('details', { open: st.items.some((i) => i.cluster === c.cluster && i.indicator) }, h('summary', { class: 'small' }, '구체적인 지표도 고르기 (고르면 유닛 초안의 ATL 칸에 들어갑니다)'),
          atlIndicators(c.cluster).map((ind) => h('label', { class: 'pl-check small', style: 'display:block' }, h('input', { type: 'checkbox', checked: has(c.cluster, ind), onchange: () => { toggle(c, ind); } }), ' ' + ind))))),
      h('label', { style: 'display:block;margin-top:8px' }, h('span', { class: 'small muted' }, '왜 이 ATL 인지 (협의 내용)'), h('textarea', { rows: 3, value: st.note, oninput: (e) => { st.note = e.target.value; } })),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn small', onclick: (e) => run(e.currentTarget, async () => { await plans.saveAtl(year, t, st.grades, st.items, st.note); redraw(); }, err) }, '저장'),
        h('button', { type: 'button', class: 'btn ghost small', onclick: () => { editing = null; paint(); } }, '취소')), err);
    draw();
    return card;
  }
  paint();
  return box;
}
