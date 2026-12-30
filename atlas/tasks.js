// 평가 과제 화면
//   #/tasks            단원별 총괄평가 과제 목록 (내 단원 · 공유받은 과제 · 학교 공개 과제)
//   점수 · TSC 는 총괄평가에만 쓴다(사용자 결정 2026-12-30). 형성평가 · 성찰은 유닛 플래너의 '형성평가 · 성찰 및 피드백' 칸에 적는다.
//   예전에 만든 형성 · 성찰 과제는 목록 아래 '정리할 과제'에 보이고 [유닛 플래너로 옮기기]로 옮긴 뒤 지운다.
//   #/task/new?unit=…  새 과제      #/task/<id>  과제 고치기 (기본 정보 · 과제 설명서 · TSC · 인쇄)
//   AI: 단원 플래너 → 과제 설명서, 단원 플래너 + 설명서 → TSC 로 내용을 이어받아 초안을 쓴다.
import { h, run, fill, subtabs, hashQuery } from './dom.js';
import { sure, tell } from './ask.js';
import { api } from './api.js';
import { assess } from './assess-api.js';
import { SCHOOL } from './school.js';
import { normalize } from './planner-schema.js';
import { semOfDate, semLabel, taskSem, CRITERIA, BANDS, BRIEF, CUSTOM_START, gradeNum, gradeLabel, criterionTitle, taskStrands, nextStrandKey, strandName, fmtDay } from './assess-schema.js';
import { aiAssist, unitContext } from './ai-assist.js';

export const ASSESS_TABS = [['#/tasks', '평가 과제'], ['#/scores', '점수 입력'], ['#/std', '내부 표준화']];
const year = () => Number(sessionStorage.getItem('at_year') || SCHOOL.currentYear);

export async function mountTasks(root) {
  const y = year();
  const [units, tasks] = await Promise.all([api.units(), assess.tasks(y)]);
  const mineU = units.filter((u) => u.mine && Number(u.year) === y);
  const only = hashQuery().unit;
  const isSum = (t) => t.kind === '총괄평가';
  const shared = tasks.filter((t) => !t.mine && t.canScore && isSum(t));
  const others = tasks.filter((t) => !t.mine && !t.canScore && isSum(t));
  const legacy = tasks.filter((t) => t.mine && !isSum(t));
  // 형성 · 성찰 과제 → 유닛 플래너 '형성평가 · 성찰 및 피드백' 칸 끝에 붙이고 과제는 지운다 (점수가 있었다면 함께 지워진다)
  const moveToPlanner = async (t) => {
    const u = await api.unit(t.unitId); const b = t.brief || {};
    const text = [`[${t.kind}] ${t.title}${t.start ? ` (${t.start} ~ ${t.end || t.start})` : ''}`, b.overview, b.procedure, b.product].filter(Boolean).join('\n');
    await api.saveUnit({ ...u, formative: [u.formative, text].filter((x) => String(x || '').trim()).join('\n\n') });
    await assess.deleteTask(t.id);
  };
  const card = (t) => h('a', { class: 'task-card', href: '#/task/' + t.id },
    h('div', {}, h('span', { class: 'tag' + (t.kind === '총괄평가' ? '' : ' gray') }, t.kind), ' ', h('b', {}, t.title)),
    h('p', { class: 'muted small' }, [taskSem(t) ? semLabel(taskSem(t)) : '학기 미정', t.start ? `${fmtDay(t.start)} ~ ${fmtDay(t.end)}` : '기간 미정', `기준 ${t.criteria.join(' · ')}`, t.grades.map((g) => g + '학년').join(', ') || '학년 미정',
      Object.keys(t.tsc || {}).length ? 'TSC 있음' : 'TSC 없음'].join(' · ')),
    !t.mine && h('p', { class: 'muted small' }, `${t.subject} · ${t.ownerName || ''}${t.canScore ? ' · 함께 점수 입력' : ''}`));
  fill(root,
    subtabs(ASSESS_TABS, '#/tasks'),
    h('div', { class: 'ed-head' }, h('div', {}, h('p', { class: 'eyebrow' }, `${y}학년도`), h('h1', {}, '단원별 총괄평가 과제')),
      h('select', { 'aria-label': '학년도', onchange: (e) => { sessionStorage.setItem('at_year', e.target.value); mountTasks(root); } }, SCHOOL.years.map((v) => h('option', { value: v, selected: v === y }, v + '학년도')))),
    mineU.length === 0 && h('p', { class: 'note' }, '이 학년도에 내 단원이 없습니다. 유닛 플래너를 먼저 만들면 그 단원에 평가 과제를 붙일 수 있습니다. ', h('a', { href: '#/unit/new' }, '새 유닛 플래너')),
    mineU.filter((u) => !only || u.id === only).map((u) => {
      const list = tasks.filter((t) => t.unitId === u.id && isSum(t));
      return h('section', { class: 'card' },
        h('div', { class: 'ai-head' }, h('div', {}, h('p', { class: 'eyebrow' }, `${u.subject} · ${u.grade}`), h('h2', {}, u.title)),
          h('div', { class: 'row', style: 'margin:0' }, h('a', { class: 'btn ghost small', href: '#/unit/' + u.id }, '유닛 플래너'), h('a', { class: 'btn small', href: '#/task/new?unit=' + u.id }, '+ 총괄평가 과제'))),
        list.length ? h('div', { class: 'task-grid' }, list.map(card)) : h('p', { class: 'muted small' }, '아직 총괄평가 과제가 없습니다. 형성평가 · 성찰은 유닛 플래너의 \'형성평가 · 성찰 및 피드백\' 칸에 적습니다.'));
    }),
    shared.length > 0 && h('section', { class: 'card' }, h('h2', {}, '함께 점수를 입력하는 과제'), h('div', { class: 'task-grid' }, shared.map(card))),
    legacy.length > 0 && h('section', { class: 'card soft' }, h('h2', {}, `정리할 과제 · ${legacy.length}개`),
      h('p', { class: 'muted small' }, '점수와 TSC 는 이제 총괄평가에만 씁니다. 형성평가 · 성찰 과제는 [유닛 플래너로 옮기기]를 누르면 그 단원의 \'형성평가 · 성찰 및 피드백\' 칸 끝에 내용이 붙고 과제는 지워집니다.'),
      h('ul', { class: 'src-list' }, legacy.map((t) => h('li', {}, h('div', {}, h('span', { class: 'tag gray' }, t.kind), ' ', h('b', {}, t.title), h('p', { class: 'muted small' }, ` · ${t.start ? fmtDay(t.start) + ' ~ ' + fmtDay(t.end) : '기간 미정'}`)),
        h('div', { class: 'row' }, h('a', { class: 'btn ghost small', href: '#/task/' + t.id }, '보기'),
          h('button', { type: 'button', class: 'btn small', onclick: (e) => { if (sure(`'${t.title}' 내용을 유닛 플래너 '형성평가 · 성찰 및 피드백' 칸으로 옮기고 이 과제를 지울까요? 이 과제에 입력한 점수가 있다면 함께 지워집니다.`)) run(e.currentTarget, async () => { await moveToPlanner(t); mountTasks(root); }); } }, '유닛 플래너로 옮기기')))))),
    others.length > 0 && h('details', { class: 'card' }, h('summary', {}, h('b', {}, `다른 선생님의 공개 과제 ${others.length}개`)), h('div', { class: 'task-grid', style: 'margin-top:12px' }, others.map(card))));
}

export async function mountTask(root, id, me) {
  const isNew = id === 'new';
  let t = isNew ? { id: '', unitId: hashQuery().unit || '', title: '', kind: '총괄평가', criteria: [], grades: [], start: '', end: '', shared: [], brief: {}, tsc: {}, mine: true } : await assess.task(id);
  const units = (await api.units()).filter((u) => u.mine);
  if (isNew && !t.unitId && units[0]) t.unitId = units[0].id;
  let unit = t.unitId ? normalize(await api.unit(t.unitId).catch(() => ({}))) : null;
  const teachers = await assess.teachers().catch(() => []);
  const ro = !isNew && !t.mine;
  const summative = t.kind === '총괄평가';
  // 저장된 학기가 날짜로 정해지는 학기와 다를 때만 "선생님이 고른 학기"로 본다 (같으면 날짜로 자동)
  t.semesterPick = t.semester && Number(t.semester) !== semOfDate(t.start) ? Number(t.semester) : null;
  let tab = sessionStorage.getItem('at_task_tab') || 'basic', dirty = false, aiBox = null;
  if (isNew) tab = 'basic';
  const setTab = (k) => { tab = k; sessionStorage.setItem('at_task_tab', k); aiBox = null; draw(); scrollTo(0, 0); };
  const touch = () => { dirty = true; };
  const subject = () => unit?.subject || t.subject || '';
  const gradeL = () => unit?.grade || t.unitGrade || SCHOOL.grades[0];

  async function save(btn) {
    await run(btn, async () => {
      const nid = await assess.saveTask({ id: t.id, unitId: t.unitId, title: t.title, kind: t.kind, criteria: t.criteria, grades: t.grades, start: t.start, end: t.end, semester: t.semesterPick || null, shared: t.shared, brief: t.brief, tsc: t.tsc });
      dirty = false;
      if (!t.id) { t.id = nid; history.replaceState(null, '', '#/task/' + nid); }
      const m = root.querySelector('.saved-msg'); if (m) { m.textContent = '저장했습니다'; setTimeout(() => { m.textContent = ''; }, 2500); }
    });
  }
  const taskContext = () => [unitContext(unit), `평가 과제 제목: ${t.title}`, `평가 유형: ${t.kind}`, `평가 기준: ${t.criteria.map((c) => `${c} ${criterionTitle(subject(), gradeL(), c)}`).join(', ')}`,
    t.start ? `기간: ${t.start} ~ ${t.end || t.start}` : ''].filter(Boolean).join('\n');
  const briefText = () => briefItems().filter((it) => it.text).map((it) => `${it.label}: ${it.text}`).join('\n');

  // ── 기본 정보 ──
  function basic() {
    const crit = (c) => h('label', { class: 'obj' + (t.criteria.includes(c) ? ' on' : '') },
      h('input', { type: 'checkbox', checked: t.criteria.includes(c), disabled: ro, onchange: (e) => { t.criteria = e.target.checked ? [...t.criteria, c].sort() : t.criteria.filter((x) => x !== c); touch(); draw(); } }),
      h('div', {}, h('b', {}, `기준 ${c}`), h('p', {}, criterionTitle(subject(), gradeL(), c) || '과목 · 학년을 정하면 기준 이름이 나옵니다')));
    return h('div', {},
      h('fieldset', { class: 'group' }, h('legend', {}, '과제'),
        h('div', { class: 'grid' },
          h('div', { class: 'field wide' }, h('label', { class: 'f-label' }, '단원 ', h('b', { class: 'req' }, '*')),
            h('select', { disabled: ro || !isNew && t.id, onchange: async (e) => { t.unitId = e.target.value; unit = normalize(await api.unit(t.unitId)); if (!t.grades.length) t.grades = [gradeNum(unit.grade)].filter(Boolean); touch(); draw(); } },
              h('option', { value: '' }, '단원을 고르세요'), (ro ? [{ id: t.unitId, title: t.unitTitle }] : units).map((u) => h('option', { value: u.id, selected: u.id === t.unitId }, u.title + (u.subject ? ` (${u.subject})` : ''))))),
          h('div', { class: 'field wide' }, h('label', { class: 'f-label' }, '과제 제목 ', h('b', { class: 'req' }, '*'),
              !ro && unit?.summativeTitle && h('button', { type: 'button', class: 'link', onclick: () => { t.title = unit.summativeTitle; if (!t.brief.overview && unit.summativeOutline) t.brief.overview = unit.summativeOutline; touch(); draw(); } }, '단원의 총괄평가 주제 가져오기')),
            h('input', { type: 'text', value: t.title, disabled: ro, placeholder: '예: 재료 실험 기록과 추상 조형물', oninput: (e) => { t.title = e.target.value; touch(); } })),
          h('div', { class: 'field' }, h('label', { class: 'f-label' }, '평가 유형'), h('p', {}, h('span', { class: 'tag' + (summative ? '' : ' gray') }, t.kind), summative ? '' : ' (점수 · TSC 는 총괄평가에만 씁니다)')),
          h('div', { class: 'field' }, h('label', { class: 'f-label' }, '점수를 입력할 학년'),
            h('div', { class: 'chips' }, [1, 2, 3].map((g) => h('label', { class: 'chip' + (t.grades.includes(g) ? ' on' : '') }, h('input', { type: 'checkbox', checked: t.grades.includes(g), disabled: ro,
              onchange: (e) => { t.grades = e.target.checked ? [...t.grades, g].sort() : t.grades.filter((x) => x !== g); e.target.parentElement.classList.toggle('on', e.target.checked); touch(); } }), gradeLabel(g))))),
          h('div', { class: 'field' }, h('label', { class: 'f-label' }, '평가 시작일'), h('input', { type: 'date', value: t.start || '', disabled: ro, oninput: (e) => { t.start = e.target.value; touch(); } })),
          h('div', { class: 'field' }, h('label', { class: 'f-label' }, '평가 종료일'), h('input', { type: 'date', value: t.end || '', disabled: ro, oninput: (e) => { t.end = e.target.value; touch(); } })),
          h('div', { class: 'field' }, h('label', { class: 'f-label' }, '학기'),
            h('select', { disabled: ro, onchange: (e) => { t.semesterPick = Number(e.target.value) || null; touch(); draw(); } },
              h('option', { value: '', selected: !t.semesterPick }, `날짜로 자동 (${semOfDate(t.start) ? semLabel(semOfDate(t.start)) : '시작일을 넣으면 정해짐'})`),
              [1, 2].map((n) => h('option', { value: n, selected: t.semesterPick === n }, semLabel(n)))),
            h('p', { class: 'muted small' }, '성적은 학기별로 냅니다. 3~8월은 1학기, 9~2월은 2학기로 저절로 정하고, 다르면 여기서 바꿉니다.')))),
      h('fieldset', { class: 'group' }, h('legend', {}, '평가 기준 ', h('b', { class: 'req' }, '*')), h('div', { class: 'objs two' }, CRITERIA.map(crit))),
      h('fieldset', { class: 'group' }, h('legend', {}, '점수를 함께 입력할 선생님'),
        h('p', { class: 'muted small' }, '고른 선생님은 이 과제의 점수를 입력할 수 있습니다. 과제를 고치거나 지울 수는 없습니다.'),
        h('div', { class: 'chips' }, teachers.filter((x) => x.id !== me.id).map((x) => h('label', { class: 'chip' + (t.shared.includes(x.id) ? ' on' : '') },
          h('input', { type: 'checkbox', checked: t.shared.includes(x.id), disabled: ro, onchange: (e) => { t.shared = e.target.checked ? [...t.shared, x.id] : t.shared.filter((k) => k !== x.id); e.target.parentElement.classList.toggle('on', e.target.checked); touch(); } }),
          x.name)))));
  }

  // ── 과제 설명서: GRASPS(기본) 또는 선생님이 직접 만드는 형식 ──
  function brief() {
    const grow = (el) => { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight + 2, 520) + 'px'; };
    const custom = t.brief.format === 'custom';
    const items = briefItems();
    const setFormat = (f) => {
      if (f === 'custom' && !(t.brief.sections || []).length) t.brief.sections = CUSTOM_START.map((s) => ({ title: s.title, text: t.brief[s.from] || '' }));
      t.brief = { ...t.brief, format: f }; t.aiBrief = []; touch(); draw();
    };
    const setText = (it, v) => { if (custom) t.brief.sections[it.i].text = v; else t.brief[it.key] = v; touch(); };
    return h('div', {},
      h('div', { class: 'fmt-row' },
        h('span', { class: 'f-label', style: 'margin:0' }, '설명서 형식'),
        h('div', { class: 'seg', role: 'radiogroup', 'aria-label': '설명서 형식' },
          [['grasps', 'GRASPS (기본)'], ['custom', '직접 만들기']].map(([k, label]) => h('button', { type: 'button', role: 'radio', 'aria-checked': (custom ? 'custom' : 'grasps') === k, class: (custom ? 'custom' : 'grasps') === k ? 'on' : '', disabled: ro, onclick: () => setFormat(k) }, label))),
        h('span', { class: 'muted small' }, custom ? '항목 이름을 바꾸거나 더하고 뺄 수 있습니다. GRASPS 로 돌아가도 그쪽 내용은 남아 있습니다.' : '목표 · 역할 · 대상 · 상황 · 결과물 · 기준 순서의 기본 형식입니다.')),
      !ro && h('div', { class: 'row', style: 'margin:0 0 12px' }, h('button', { type: 'button', class: 'btn ghost small', onclick: () => {
        aiBox = aiAssist({ title: 'AI 로 과제 설명서 채우기', unit: { title: unit?.title, subject: subject(), grade: gradeL() }, context: taskContext(),
          fields: items.filter((it) => it.label.trim()).map((it) => ({ key: it.key, label: it.label, hint: it.ai, current: it.text })),
          onApply: (v) => { for (const it of items) if (v[it.key] != null) setText(it, v[it.key]); t.aiBrief = Object.keys(v); aiBox = null; draw(); }, onClose: () => { aiBox = null; draw(); } });
        draw(); } }, '✦ AI 로 채우기 (단원 플래너에서 이어받기)')),
      aiBox,
      h('fieldset', { class: 'group' }, h('legend', {}, '학생에게 나눠 줄 과제 설명서'),
        h('div', { class: 'grid' }, items.map((it) => {
          const ta = h('textarea', { value: it.text, disabled: ro, 'aria-label': it.label || '항목 내용', oninput: (e) => { grow(e.target); setText(it, e.target.value); } });
          requestAnimationFrame(() => grow(ta));
          const mark = t.aiBrief?.includes(it.key) && h('span', { class: 'ai-mark' }, 'AI 초안');
          return h('div', { class: 'field' + (custom || it.wide ? ' wide' : '') + (mark ? ' is-ai' : '') },
            custom
              ? h('div', { class: 'sec-head' },
                  h('input', { type: 'text', value: it.label, disabled: ro, placeholder: '항목 이름 (예: 탐구 질문, 발표 방법)', 'aria-label': `항목 ${it.i + 1} 이름`, oninput: (e) => { t.brief.sections[it.i].title = e.target.value; touch(); } }),
                  mark,
                  !ro && h('button', { type: 'button', class: 'link', 'aria-label': `항목 ${it.i + 1} 위로`, disabled: it.i === 0, onclick: () => { const a = t.brief.sections; [a[it.i - 1], a[it.i]] = [a[it.i], a[it.i - 1]]; touch(); draw(); } }, '↑'),
                  !ro && h('button', { type: 'button', class: 'link danger', onclick: () => { t.brief.sections.splice(it.i, 1); touch(); draw(); } }, '빼기'))
              : h('label', { class: 'f-label' }, it.label, mark),
            ta);
        })),
        custom && !ro && h('button', { type: 'button', class: 'btn ghost small', style: 'margin-top:12px', onclick: () => { t.brief.sections.push({ title: '', text: '' }); touch(); draw(); } }, '+ 항목 더하기')));
  }
  // 지금 형식의 설명서 항목: [{ key, label, text, ai, i? }]
  function briefItems() {
    if (t.brief.format === 'custom') return (t.brief.sections || []).map((s, i) => ({ key: 'sec' + i, i, label: s.title || '', text: s.text || '', ai: `'${s.title || '항목'}' 에 들어갈 과제 설명 (학생에게 나눠 주는 글, 2~5문장 또는 목록)` }));
    return BRIEF.map((b) => ({ key: b.key, label: b.label, text: t.brief[b.key] || '', ai: b.ai, wide: ['overview', 'situation', 'procedure', 'notes'].includes(b.key) }));
  }
  // ── TSC ── IB 세부 항목(i, ii …)을 이 과제에서 빼거나, 선생님이 평가 요소(iii, iv …)를 더할 수 있다
  function tsc() {
    if (!t.criteria.length) return h('p', { class: 'note' }, '기본 정보에서 평가 기준을 먼저 고르세요.');
    const grow = (el) => { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight + 2, 400) + 'px'; };
    const showIb = sessionStorage.getItem('at_ibdesc') !== 'off';
    return h('div', {},
      h('div', { class: 'fmt-row' },
        h('p', { class: 'muted small', style: 'flex:1' }, 'IB 단계 기술어(회색)를 이 과제에 맞는 말로 바꿔 적습니다. 이 과제에서 평가하지 않는 세부 항목은 [빼기], 더 보고 싶은 평가 요소는 [+ 평가 요소 더하기]로 늘립니다.'),
        h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: showIb, onchange: (e) => { sessionStorage.setItem('at_ibdesc', e.target.checked ? 'on' : 'off'); draw(); } }), 'IB 기술어 보기')),
      aiBox,
      t.criteria.map((c) => {
        t.tsc[c] = t.tsc[c] || {};
        const C = t.tsc[c];
        const all = taskStrands(subject(), gradeL(), c, C, { withHidden: true });
        const strands = all.filter((s) => !s.hidden), hiddenIb = all.filter((s) => s.hidden);
        const setHidden = (s, hide) => { const set = new Set(C._hidden || []); if (hide) set.add(s.strand); else set.delete(s.strand); C._hidden = [...set]; touch(); draw(); };
        const addCustom = () => { const key = nextStrandKey(subject(), gradeL(), c, C); C._custom = [...(C._custom || []), { key, label: '' }]; touch(); draw(); };
        const removeCustom = (s) => { if (!sure(`${c}-${s.strand} 평가 요소와 적은 내용을 지울까요?`)) return; C._custom = (C._custom || []).filter((x) => x.key !== s.strand); delete C[s.strand]; touch(); draw(); };
        const head = (s) => h('th', {}, h('div', { class: 'strand-head' },
          h('b', {}, `${c}-${s.strand}`),
          s.custom ? h('input', { type: 'text', value: s.label, disabled: ro, placeholder: '평가 요소 이름 (예: 재료 실험 기록)', 'aria-label': `${c}-${s.strand} 평가 요소 이름`,
            oninput: (e) => { const x = (C._custom || []).find((k) => k.key === s.strand); if (x) { x.label = e.target.value; touch(); } } }) : h('span', { class: 'tiny muted' }, 'IB'),
          !ro && (s.custom ? h('button', { type: 'button', class: 'link danger', onclick: () => removeCustom(s) }, '지우기')
            : h('button', { type: 'button', class: 'link', title: '이 과제에서는 이 세부 항목을 평가하지 않음', onclick: () => setHidden(s, true) }, '빼기'))));
        return h('section', { class: 'card tsc' },
          h('div', { class: 'ai-head' }, h('h2', {}, `기준 ${c}: ${criterionTitle(subject(), gradeL(), c)}`),
            h('div', { class: 'row', style: 'margin:0' },
              !ro && h('button', { type: 'button', class: 'btn ghost small', onclick: addCustom }, `+ 평가 요소 더하기 (${c}-${nextStrandKey(subject(), gradeL(), c, C)})`),
              !ro && strands.length > 0 && h('button', { type: 'button', class: 'btn ghost small', onclick: () => {
                const fields = strands.flatMap((s) => BANDS.map((b) => ({ key: `tsc_${c}_${s.strand}_${b.replace('-', '')}`, label: `${strandName(c, s)} ${b}단계`,
                  hint: s.custom ? `이 과제에서 선생님이 더한 평가 요소 '${s.label || c + '-' + s.strand}' 의 ${b}단계 TSC 한두 문장 (기준 ${c} ${criterionTitle(subject(), gradeL(), c)} 안에서, 단계마다 수준 차이가 분명하게)`
                    : `이 과제에 맞춘 기준 ${c}-${s.strand} 의 ${b}단계 TSC 한두 문장. IB 기술어: ${s.bands[b] || ''}`, current: (C[s.strand] || {})[b] || '' })));
                aiBox = aiAssist({ title: `AI 로 기준 ${c} TSC 채우기`, unit: { title: unit?.title, subject: subject(), grade: gradeL() }, context: taskContext() + '\n' + briefText(), fields,
                  onApply: (v) => { for (const [k, val] of Object.entries(v)) { const [, cc, st, bb] = k.split('_'); const band = bb.slice(0, 1) + '-' + bb.slice(1); t.tsc[cc][st] = { ...(t.tsc[cc][st] || {}), [band]: val }; } touch(); aiBox = null; draw(); },
                  onClose: () => { aiBox = null; draw(); } });
                draw(); scrollTo(0, 0); } }, `✦ AI 로 기준 ${c} 채우기`))),
          hiddenIb.length > 0 && h('p', { class: 'small muted', style: 'margin-bottom:8px' }, '이 과제에서 뺀 IB 항목: ',
            hiddenIb.map((s) => h('span', { class: 'tag gray', style: 'margin-right:6px' }, `${c}-${s.strand} `, !ro && h('button', { type: 'button', class: 'link', style: 'padding:0', onclick: () => setHidden(s, false) }, '다시 넣기')))),
          strands.length ? h('div', { class: 'tsc-wrap' }, h('table', { class: 'tsc-table' },
            h('thead', {}, h('tr', {}, h('th', {}, '단계'), strands.map(head))),
            h('tbody', {}, ['0', ...BANDS].reverse().map((b) => h('tr', {}, h('th', {}, b),
              strands.map((s) => {
                if (b === '0') return h('td', { class: 'muted small' }, '아래 기술 중 어느 것에도 이르지 못함');
                const ta = h('textarea', { value: (C[s.strand] || {})[b] || '', disabled: ro, 'aria-label': `${strandName(c, s)} ${b}단계 TSC`, placeholder: s.custom ? `${b}단계에서 학생이 보여 주는 것` : '',
                  oninput: (e) => { grow(e.target); C[s.strand] = { ...(C[s.strand] || {}), [b]: e.target.value }; touch(); } });
                requestAnimationFrame(() => grow(ta));
                return h('td', {}, showIb && !s.custom && h('p', { class: 'ib-desc' }, s.bands[b] || ''), ta);
              })))))) : h('p', { class: 'muted small' }, '평가할 세부 항목이 없습니다. [+ 평가 요소 더하기] 또는 뺀 항목을 [다시 넣기] 하세요.'));
      }));
  }
  // ── 인쇄 미리보기 ──
  function sheet() {
    return h('div', {},
      h('div', { class: 'row no-print', style: 'margin:0 0 12px' }, h('button', { type: 'button', class: 'btn', onclick: () => print() }, '인쇄 · PDF 저장')),
      h('article', { class: 'print-sheet' },
        h('p', { class: 'eyebrow' }, `${subject()} · ${gradeL()} · ${t.kind}`),
        h('h1', {}, t.title || '제목 없는 과제'),
        h('p', { class: 'muted' }, `단원: ${unit?.title || t.unitTitle || ''}${t.start ? ` · 기간 ${t.start} ~ ${t.end || t.start}` : ''} · 평가 기준 ${t.criteria.join(', ')}`),
        unit?.soi && h('p', { class: 'soi' }, h('b', {}, '탐구 진술 '), unit.soi),
        briefItems().filter((it) => it.text).map((it) => h('section', {}, h('h3', {}, it.label), h('p', { class: 'pre' }, it.text))),
        t.criteria.map((c) => {
          const strands = taskStrands(subject(), gradeL(), c, t.tsc?.[c]).filter((s) => Object.values(t.tsc?.[c]?.[s.strand] || {}).some((v) => v));
          return strands.length > 0 && h('section', {}, h('h3', {}, `기준 ${c}: ${criterionTitle(subject(), gradeL(), c)} — 과제별 평가 기준(TSC)`),
            h('table', { class: 'tsc-table print' }, h('thead', {}, h('tr', {}, h('th', {}, '단계'), strands.map((s) => h('th', {}, strandName(c, s))))),
              h('tbody', {}, [...BANDS].reverse().map((b) => h('tr', {}, h('th', {}, b), strands.map((s) => h('td', {}, t.tsc[c][s.strand]?.[b] || '')))))));
        })));
  }

  function draw() {
    const tabs = summative ? [['basic', '① 기본 정보'], ['brief', '② 과제 설명서'], ['tsc', '③ TSC'], ['sheet', '④ 인쇄 미리보기']] : [['basic', '① 기본 정보'], ['brief', '② 과제 설명서'], ['sheet', '③ 인쇄 미리보기']];
    if (!summative && tab === 'tsc') tab = 'basic';
    fill(root,
      h('div', { class: 'no-print' }, subtabs(ASSESS_TABS, '#/tasks')),
      h('div', { class: 'ed-head no-print' },
        h('div', {}, h('p', { class: 'eyebrow' }, ro ? `${t.ownerName || ''} 선생님의 과제 · 보기만 가능` : isNew && !t.id ? '새 총괄평가 과제' : summative ? '총괄평가 과제 고치기' : t.kind + ' 과제 (정리할 과제)'), h('h1', {}, t.title || '제목 없는 과제'),
          unit && h('p', { class: 'muted small' }, `${unit.subject} · ${unit.title}`)),
        h('div', { class: 'row' },
          h('a', { class: 'btn ghost small', href: '#/tasks' }, '목록으로'),
          t.id && summative && t.canScore !== false && h('a', { class: 'btn ghost small', href: `#/scores?task=${t.id}` }, '점수 입력'),
          !ro && t.id && h('button', { type: 'button', class: 'btn danger small', onclick: (e) => { if (sure(`'${t.title}' 과제를 지울까요? 입력된 점수도 함께 지워지고 되돌릴 수 없습니다.`)) run(e.currentTarget, async () => { await assess.deleteTask(t.id); location.hash = '#/tasks'; }); } }, '지우기'),
          !ro && h('button', { type: 'button', class: 'btn small', onclick: (e) => save(e.currentTarget) }, '저장'),
          h('span', { class: 'saved-msg', role: 'status' }))),
      h('div', { class: 'steps four no-print', role: 'tablist' }, tabs.map(([k, label]) => h('button', { type: 'button', role: 'tab', class: 'step' + (k === tab ? ' on' : ''), 'aria-selected': k === tab,
        onclick: () => (k !== 'basic' && !t.unitId ? tell('단원을 먼저 고르세요') : setTab(k)) }, h('span', { class: 'step-txt' }, h('b', {}, label))))),
      { basic, brief, tsc, sheet }[tab]());
  }
  addEventListener('beforeunload', (e) => { if (dirty && document.body.contains(root)) e.preventDefault(); });
  draw();
}
