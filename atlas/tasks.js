// 평가 과제 화면
//   #/tasks            단원별 평가 과제 목록 (내 단원 · 공유받은 과제 · 학교 공개 과제)
//   #/task/new?unit=…  새 과제      #/task/<id>  과제 고치기 (기본 정보 · 과제 설명서 · TSC · 인쇄)
//   AI: 단원 플래너 → 과제 설명서, 단원 플래너 + 설명서 → TSC 로 내용을 이어받아 초안을 쓴다.
import { h, run, fill, subtabs, hashQuery } from './dom.js';
import { sure, tell } from './ask.js';
import { api } from './api.js';
import { assess } from './assess-api.js';
import { SCHOOL } from './school.js';
import { normalize } from './planner-schema.js';
import { KINDS, CRITERIA, BANDS, BRIEF, gradeNum, gradeLabel, criterionTitle, strandsFor, fmtDay } from './assess-schema.js';
import { aiAssist, unitContext } from './ai-assist.js';

export const ASSESS_TABS = [['#/tasks', '평가 과제'], ['#/scores', '점수 입력'], ['#/std', '내부 표준화']];
const year = () => Number(sessionStorage.getItem('at_year') || SCHOOL.currentYear);

export async function mountTasks(root) {
  const y = year();
  const [units, tasks] = await Promise.all([api.units(), assess.tasks(y)]);
  const mineU = units.filter((u) => u.mine && Number(u.year) === y);
  const only = hashQuery().unit;
  const shared = tasks.filter((t) => !t.mine && t.canScore);
  const others = tasks.filter((t) => !t.mine && !t.canScore);
  const card = (t) => h('a', { class: 'task-card', href: '#/task/' + t.id },
    h('div', {}, h('span', { class: 'tag' + (t.kind === '총괄평가' ? '' : ' gray') }, t.kind), ' ', h('b', {}, t.title)),
    h('p', { class: 'muted small' }, [t.start ? `${fmtDay(t.start)} ~ ${fmtDay(t.end)}` : '기간 미정', `기준 ${t.criteria.join(' · ')}`, t.grades.map((g) => g + '학년').join(', ') || '학년 미정',
      Object.keys(t.tsc || {}).length ? 'TSC 있음' : 'TSC 없음'].join(' · ')),
    !t.mine && h('p', { class: 'muted small' }, `${t.subject} · ${t.ownerName || ''}${t.canScore ? ' · 함께 점수 입력' : ''}`));
  fill(root,
    subtabs(ASSESS_TABS, '#/tasks'),
    h('div', { class: 'ed-head' }, h('div', {}, h('p', { class: 'eyebrow' }, `${y}학년도`), h('h1', {}, '단원별 평가 과제')),
      h('select', { 'aria-label': '학년도', onchange: (e) => { sessionStorage.setItem('at_year', e.target.value); mountTasks(root); } }, SCHOOL.years.map((v) => h('option', { value: v, selected: v === y }, v + '학년도')))),
    mineU.length === 0 && h('p', { class: 'note' }, '이 학년도에 내 단원이 없습니다. 유닛 플래너를 먼저 만들면 그 단원에 평가 과제를 붙일 수 있습니다. ', h('a', { href: '#/unit/new' }, '새 유닛 플래너')),
    mineU.filter((u) => !only || u.id === only).map((u) => {
      const list = tasks.filter((t) => t.unitId === u.id);
      return h('section', { class: 'card' },
        h('div', { class: 'ai-head' }, h('div', {}, h('p', { class: 'eyebrow' }, `${u.subject} · ${u.grade}`), h('h2', {}, u.title)),
          h('div', { class: 'row', style: 'margin:0' }, h('a', { class: 'btn ghost small', href: '#/unit/' + u.id }, '유닛 플래너'), h('a', { class: 'btn small', href: '#/task/new?unit=' + u.id }, '+ 평가 과제'))),
        list.length ? h('div', { class: 'task-grid' }, list.map(card)) : h('p', { class: 'muted small' }, '아직 평가 과제가 없습니다.'));
    }),
    shared.length > 0 && h('section', { class: 'card' }, h('h2', {}, '함께 점수를 입력하는 과제'), h('div', { class: 'task-grid' }, shared.map(card))),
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
  let tab = sessionStorage.getItem('at_task_tab') || 'basic', dirty = false, aiBox = null;
  if (isNew) tab = 'basic';
  const setTab = (k) => { tab = k; sessionStorage.setItem('at_task_tab', k); aiBox = null; draw(); scrollTo(0, 0); };
  const touch = () => { dirty = true; };
  const subject = () => unit?.subject || t.subject || '';
  const gradeL = () => unit?.grade || t.unitGrade || SCHOOL.grades[0];

  async function save(btn) {
    await run(btn, async () => {
      const nid = await assess.saveTask({ id: t.id, unitId: t.unitId, title: t.title, kind: t.kind, criteria: t.criteria, grades: t.grades, start: t.start, end: t.end, shared: t.shared, brief: t.brief, tsc: t.tsc });
      dirty = false;
      if (!t.id) { t.id = nid; history.replaceState(null, '', '#/task/' + nid); }
      const m = root.querySelector('.saved-msg'); if (m) { m.textContent = '저장했습니다'; setTimeout(() => { m.textContent = ''; }, 2500); }
    });
  }
  const taskContext = () => [unitContext(unit), `평가 과제 제목: ${t.title}`, `평가 유형: ${t.kind}`, `평가 기준: ${t.criteria.map((c) => `${c} ${criterionTitle(subject(), gradeL(), c)}`).join(', ')}`,
    t.start ? `기간: ${t.start} ~ ${t.end || t.start}` : ''].filter(Boolean).join('\n');
  const briefText = () => BRIEF.map((b) => (t.brief[b.key] ? `${b.label}: ${t.brief[b.key]}` : '')).filter(Boolean).join('\n');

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
          h('div', { class: 'field' }, h('label', { class: 'f-label' }, '평가 유형'), h('select', { disabled: ro, onchange: (e) => { t.kind = e.target.value; touch(); } }, KINDS.map((k) => h('option', { selected: k === t.kind }, k)))),
          h('div', { class: 'field' }, h('label', { class: 'f-label' }, '점수를 입력할 학년'),
            h('div', { class: 'chips' }, [1, 2, 3].map((g) => h('label', { class: 'chip' + (t.grades.includes(g) ? ' on' : '') }, h('input', { type: 'checkbox', checked: t.grades.includes(g), disabled: ro,
              onchange: (e) => { t.grades = e.target.checked ? [...t.grades, g].sort() : t.grades.filter((x) => x !== g); e.target.parentElement.classList.toggle('on', e.target.checked); touch(); } }), gradeLabel(g))))),
          h('div', { class: 'field' }, h('label', { class: 'f-label' }, '평가 시작일'), h('input', { type: 'date', value: t.start || '', disabled: ro, oninput: (e) => { t.start = e.target.value; touch(); } })),
          h('div', { class: 'field' }, h('label', { class: 'f-label' }, '평가 종료일'), h('input', { type: 'date', value: t.end || '', disabled: ro, oninput: (e) => { t.end = e.target.value; touch(); } })))),
      h('fieldset', { class: 'group' }, h('legend', {}, '평가 기준 ', h('b', { class: 'req' }, '*')), h('div', { class: 'objs two' }, CRITERIA.map(crit))),
      h('fieldset', { class: 'group' }, h('legend', {}, '점수를 함께 입력할 선생님'),
        h('p', { class: 'muted small' }, '고른 선생님은 이 과제의 점수를 입력할 수 있습니다. 과제를 고치거나 지울 수는 없습니다.'),
        h('div', { class: 'chips' }, teachers.filter((x) => x.id !== me.id).map((x) => h('label', { class: 'chip' + (t.shared.includes(x.id) ? ' on' : '') },
          h('input', { type: 'checkbox', checked: t.shared.includes(x.id), disabled: ro, onchange: (e) => { t.shared = e.target.checked ? [...t.shared, x.id] : t.shared.filter((k) => k !== x.id); e.target.parentElement.classList.toggle('on', e.target.checked); touch(); } }),
          x.name)))));
  }

  // ── 과제 설명서 ──
  function brief() {
    const grow = (el) => { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight + 2, 520) + 'px'; };
    return h('div', {},
      !ro && h('div', { class: 'row', style: 'margin:0 0 12px' }, h('button', { type: 'button', class: 'btn ghost small', onclick: () => {
        aiBox = aiAssist({ title: 'AI 로 과제 설명서 채우기', unit: { title: unit?.title, subject: subject(), grade: gradeL() }, context: taskContext(),
          fields: BRIEF.map((b) => ({ key: b.key, label: b.label, hint: b.ai, current: t.brief[b.key] || '' })),
          onApply: (v) => { t.brief = { ...t.brief, ...v }; t.aiBrief = Object.keys(v); touch(); aiBox = null; draw(); }, onClose: () => { aiBox = null; draw(); } });
        draw(); } }, '✦ AI 로 채우기 (단원 플래너에서 이어받기)')),
      aiBox,
      h('fieldset', { class: 'group' }, h('legend', {}, '학생에게 나눠 줄 과제 설명서'),
        h('div', { class: 'grid' }, BRIEF.map((b) => {
          const ta = h('textarea', { value: t.brief[b.key] || '', disabled: ro, oninput: (e) => { grow(e.target); t.brief[b.key] = e.target.value; touch(); } });
          requestAnimationFrame(() => grow(ta));
          return h('div', { class: 'field' + (['overview', 'situation', 'procedure', 'notes'].includes(b.key) ? ' wide' : '') + (t.aiBrief?.includes(b.key) ? ' is-ai' : '') },
            h('label', { class: 'f-label' }, b.label, t.aiBrief?.includes(b.key) && h('span', { class: 'ai-mark' }, 'AI 초안')), ta);
        }))));
  }

  // ── TSC ──
  function tsc() {
    if (!t.criteria.length) return h('p', { class: 'note' }, '기본 정보에서 평가 기준을 먼저 고르세요.');
    const grow = (el) => { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight + 2, 400) + 'px'; };
    return h('div', {},
      h('p', { class: 'muted small' }, 'IB 단계 기술어(회색)를 이 과제에 맞는 말로 바꿔 적습니다. 학생이 무엇을 해야 그 단계인지 알 수 있게 씁니다.'),
      aiBox,
      t.criteria.map((c) => {
        const strands = strandsFor(subject(), gradeL(), c);
        t.tsc[c] = t.tsc[c] || {};
        return h('section', { class: 'card tsc' },
          h('div', { class: 'ai-head' }, h('h2', {}, `기준 ${c}: ${criterionTitle(subject(), gradeL(), c)}`),
            !ro && strands.length > 0 && h('button', { type: 'button', class: 'btn ghost small', onclick: () => {
              const fields = strands.flatMap((s) => BANDS.map((b) => ({ key: `tsc_${c}_${s.strand}_${b.replace('-', '')}`, label: `${c}-${s.strand} ${b}단계`,
                hint: `이 과제에 맞춘 기준 ${c}-${s.strand} 의 ${b}단계 TSC 한두 문장. IB 기술어: ${s.bands[b] || ''}`, current: (t.tsc[c][s.strand] || {})[b] || '' })));
              aiBox = aiAssist({ title: `AI 로 기준 ${c} TSC 채우기`, unit: { title: unit?.title, subject: subject(), grade: gradeL() }, context: taskContext() + '\n' + briefText(), fields,
                onApply: (v) => { for (const [k, val] of Object.entries(v)) { const [, cc, st, bb] = k.split('_'); const band = bb.slice(0, 1) + '-' + bb.slice(1); t.tsc[cc][st] = { ...(t.tsc[cc][st] || {}), [band]: val }; } touch(); aiBox = null; draw(); },
                onClose: () => { aiBox = null; draw(); } });
              draw(); scrollTo(0, 0); } }, `✦ AI 로 기준 ${c} 채우기`)),
          strands.length ? h('div', { class: 'tsc-wrap' }, h('table', { class: 'tsc-table' },
            h('thead', {}, h('tr', {}, h('th', {}, '단계'), strands.map((s) => h('th', {}, `${c}-${s.strand}`)))),
            h('tbody', {}, ['0', ...BANDS].reverse().map((b) => h('tr', {}, h('th', {}, b),
              strands.map((s) => {
                if (b === '0') return h('td', { class: 'muted small' }, '아래 기술 중 어느 것에도 이르지 못함');
                const ta = h('textarea', { value: (t.tsc[c][s.strand] || {})[b] || '', disabled: ro, 'aria-label': `기준 ${c}-${s.strand} ${b}단계 TSC`,
                  oninput: (e) => { grow(e.target); t.tsc[c][s.strand] = { ...(t.tsc[c][s.strand] || {}), [b]: e.target.value }; touch(); } });
                requestAnimationFrame(() => grow(ta));
                return h('td', {}, h('p', { class: 'ib-desc' }, s.bands[b] || ''), ta);
              })))))) : h('p', { class: 'muted small' }, '이 과목 · 학년의 IB 단계 기술어가 없습니다.'));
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
        BRIEF.filter((b) => t.brief[b.key]).map((b) => h('section', {}, h('h3', {}, b.label), h('p', { class: 'pre' }, t.brief[b.key]))),
        t.criteria.map((c) => {
          const strands = strandsFor(subject(), gradeL(), c).filter((s) => Object.values(t.tsc?.[c]?.[s.strand] || {}).some((v) => v));
          return strands.length > 0 && h('section', {}, h('h3', {}, `기준 ${c}: ${criterionTitle(subject(), gradeL(), c)} — 과제별 평가 기준(TSC)`),
            h('table', { class: 'tsc-table print' }, h('thead', {}, h('tr', {}, h('th', {}, '단계'), strands.map((s) => h('th', {}, `${c}-${s.strand}`)))),
              h('tbody', {}, [...BANDS].reverse().map((b) => h('tr', {}, h('th', {}, b), strands.map((s) => h('td', {}, t.tsc[c][s.strand]?.[b] || '')))))));
        })));
  }

  function draw() {
    const tabs = [['basic', '① 기본 정보'], ['brief', '② 과제 설명서'], ['tsc', '③ TSC'], ['sheet', '④ 인쇄 미리보기']];
    fill(root,
      h('div', { class: 'no-print' }, subtabs(ASSESS_TABS, '#/tasks')),
      h('div', { class: 'ed-head no-print' },
        h('div', {}, h('p', { class: 'eyebrow' }, ro ? `${t.ownerName || ''} 선생님의 과제 · 보기만 가능` : isNew && !t.id ? '새 평가 과제' : '평가 과제 고치기'), h('h1', {}, t.title || '제목 없는 과제'),
          unit && h('p', { class: 'muted small' }, `${unit.subject} · ${unit.title}`)),
        h('div', { class: 'row' },
          h('a', { class: 'btn ghost small', href: '#/tasks' }, '목록으로'),
          t.id && t.canScore !== false && h('a', { class: 'btn ghost small', href: `#/scores?task=${t.id}` }, '점수 입력'),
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
