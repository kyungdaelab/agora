// MYP 운영 화면
//   #/plc        전문적 학습 공동체: 협의 주제 → 회의 기록 → 다음 할 일 (AI: 주제 · 연결 단원으로 회의 안건 제안)
//   #/idu        통합교과 단원: 학년 · 교과 · 연결 단원 · 통합 탐구 진술 · 통합 평가 (AI: 연결한 단원 플래너를 이어받아 초안) · 의견
//   #/projects   공동체 프로젝트: 학생 · 지도교사 · 마감 · 진행 상태 · 할 일 (학생 정보: 지도교사 · 담임 · 관리자만, AI 없음)
//   #/analysis   학생 분석: 총괄평가 점수로 학생별 기준 평균 · 빠진 기준 · 흐름과 관찰 필요 후보 (화면에서만 계산, 저장 · AI 없음)
//   #/service    활동으로서의 봉사: 회현 아고라 "회현 다이나미스" 방으로 연결
//   #/checklist  운영 점검: 준비 상태 한눈에      #/docs  운영 문서 (네이버 웍스 · 드라이브 링크 모음)
import { h, run, fill, subtabs, hashQuery } from './dom.js';
import { sure, tell } from './ask.js';
import { api, DEMO } from './api.js';
import { assess } from './assess-api.js';
import { myp } from './myp-api.js';
import { AGORA_URL } from './config.js';
import { SCHOOL } from './school.js';
import { normalize } from './planner-schema.js';
import { CRITERIA, gradeNum, classLabel, levelTone, fmtDay, curSem, setSem, taskSem, semLabel } from './assess-schema.js';
import { aiAssist, unitContext } from './ai-assist.js';

export const MYP_TABS = [['#/plc', 'PLC'], ['#/idu', '통합교과 단원'], ['#/projects', '공동체 프로젝트'], ['#/analysis', '학생 분석'], ['#/service', '봉사'], ['#/checklist', '운영 점검'], ['#/docs', '운영 문서']];
const year = () => Number(sessionStorage.getItem('at_year') || SCHOOL.currentYear);
const subj = (s) => String(s || '').split(' / ')[1] || s || '';
const head = (title, sub, ...right) => h('div', { class: 'ed-head' }, h('div', {}, h('p', { class: 'eyebrow' }, sub), h('h1', {}, title)), right.length ? h('div', { class: 'row' }, ...right) : null);
const field = (label, input, wide) => h('div', { class: 'field' + (wide ? ' wide' : '') }, h('label', { class: 'f-label' }, label), input);
const grow = (el) => { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight + 2, 480) + 'px'; };
const area = (value, oninput, ph = '', ro = false) => { const t = h('textarea', { value: value || '', placeholder: ph, disabled: ro, oninput: (e) => { grow(e.target); oninput(e.target.value); } }); requestAnimationFrame(() => grow(t)); return t; };
const chipPick = (list, chosen, onToggle, ro) => h('div', { class: 'chips' }, list.map(([value, label]) => h('label', { class: 'chip' + (chosen.includes(value) ? ' on' : '') },
  h('input', { type: 'checkbox', checked: chosen.includes(value), disabled: ro, onchange: (e) => { e.target.parentElement.classList.toggle('on', e.target.checked); onToggle(value, e.target.checked); } }), label)));

// ── PLC ──
export async function mountPlc(root, me) {
  const y = year();
  let topics = await myp.plc(y), teachers = await assess.teachers().catch(() => []), units = (await api.units()).filter((u) => Number(u.year) === y);
  let sel = hashQuery().t || topics[0]?.id || 'new', aiBox = null, draftTopic = null;
  const blank = { id: '', year: y, title: '', focus: '', status: '진행 중', members: [me.id], meetings: [], actions: [], canEdit: true };
  const reload = async () => { topics = await myp.plc(y); draw(); };
  const meeting = { title: '', date: '', unitId: '', agenda: '', notes: '' }, action = { task: '', owner: me.id, due: '' };
  function draw() {
    const t = sel === 'new' ? (draftTopic ??= { ...blank, members: [...blank.members] }) : topics.find((x) => x.id === sel) || (draftTopic ??= { ...blank, members: [...blank.members] });
    const ro = !t.canEdit, err = h('p', { class: 'err' });
    fill(root, subtabs(MYP_TABS, '#/plc'), head('전문적 학습 공동체 (PLC)', `${y}학년도 · 협의 주제 → 회의 → 다음 할 일`),
      h('div', { class: 'split' },
        h('aside', { class: 'card list-col' }, h('button', { type: 'button', class: 'btn small', style: 'width:100%', onclick: () => { sel = 'new'; draw(); } }, '+ 새 협의 주제'),
          topics.map((x) => h('button', { type: 'button', class: 'list-item' + (x.id === sel ? ' on' : ''), onclick: () => { sel = x.id; aiBox = null; draw(); } },
            h('b', {}, x.title || '제목 없음'), h('small', {}, `${x.status} · 회의 ${x.meetings.length} · 할 일 ${x.actions.filter((a) => !a.done).length}`)))),
        h('div', {},
          h('fieldset', { class: 'group' }, h('legend', {}, sel === 'new' ? '새 협의 주제' : '협의 주제'),
            h('div', { class: 'grid' },
              field('주제', h('input', { type: 'text', value: t.title, disabled: ro, placeholder: '예: 기준 C 채점 해석 맞추기', oninput: (e) => { t.title = e.target.value; } }), true),
              field('함께 살펴볼 초점', area(t.focus, (v) => { t.focus = v; }, '무엇을 알아보고 무엇을 바꾸고 싶은지', ro), true),
              field('상태', h('select', { disabled: ro, onchange: (e) => { t.status = e.target.value; } }, ['계획 중', '진행 중', '검토 중', '마침'].map((s) => h('option', { selected: s === t.status }, s)))),
              field('참여 선생님', chipPick(teachers.map((x) => [x.id, x.name]), t.members, (v, on) => { t.members = on ? [...t.members, v] : t.members.filter((k) => k !== v); }, ro), true)),
            !ro && h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn small', onclick: (e) => run(e.currentTarget, async () => { const id = await myp.savePlcTopic({ id: t.id, year: y, title: t.title, focus: t.focus, status: t.status, members: t.members }); sel = id; draftTopic = null; await reload(); }, err) }, sel === 'new' ? '주제 만들기' : '주제 저장'),
              t.id && h('button', { type: 'button', class: 'btn danger small', onclick: (e) => { if (sure('이 협의 주제를 지울까요? 회의 기록과 할 일도 함께 지워집니다.')) run(e.currentTarget, async () => { await myp.deletePlcTopic(t.id); sel = 'new'; await reload(); }, err); } }, '지우기')), err),
          t.id && h('section', { class: 'card' }, h('div', { class: 'ai-head' }, h('h2', {}, `회의 기록 · ${t.meetings.length}`),
              !ro && h('button', { type: 'button', class: 'btn ghost small', onclick: async () => {
                const u = meeting.unitId ? normalize(await api.unit(meeting.unitId).catch(() => ({}))) : null;
                aiBox = aiAssist({ title: 'AI 로 회의 안건 제안받기', unit: {}, context: [`협의 주제: ${t.title}`, `초점: ${t.focus}`, '지난 회의: ' + t.meetings.map((m) => `${m.date || ''} ${m.title}: ${m.agenda}`).join(' / '), unitContext(u)].join('\n'),
                  fields: [{ key: 'agenda', label: '회의 안건', hint: '다음 PLC 회의에서 다룰 안건 3~5개와 각 안건에서 확인할 질문 (줄바꿈으로 나눔). 학생 개인 이야기 없이', current: meeting.agenda }],
                  onApply: (v) => { meeting.agenda = v.agenda; aiBox = null; draw(); }, onClose: () => { aiBox = null; draw(); } });
                draw(); } }, '✦ AI 안건 제안')),
            aiBox,
            !ro && h('div', { class: 'grid sub-form' },
              field('회의 제목', h('input', { type: 'text', value: meeting.title, oninput: (e) => { meeting.title = e.target.value; } })),
              field('날짜', h('input', { type: 'date', value: meeting.date, oninput: (e) => { meeting.date = e.target.value; } })),
              field('연결 단원 (선택)', h('select', { onchange: (e) => { meeting.unitId = e.target.value; } }, h('option', { value: '' }, '연결하지 않음'), units.map((u) => h('option', { value: u.id, selected: u.id === meeting.unitId }, `${u.title} (${subj(u.subject)})`))), true),
              field('안건', area(meeting.agenda, (v) => { meeting.agenda = v; }), true),
              field('회의 내용 메모 (학생 이름은 쓰지 마세요)', area(meeting.notes, (v) => { meeting.notes = v; }), true),
              h('div', { class: 'field wide' }, h('button', { type: 'button', class: 'btn small', onclick: (e) => { if (!meeting.title.trim()) return tell('회의 제목을 적어 주세요'); run(e.currentTarget, async () => { await myp.saveMeeting({ ...meeting, topicId: t.id }); Object.assign(meeting, { title: '', date: '', unitId: '', agenda: '', notes: '' }); await reload(); }); } }, '회의 기록 저장'))),
            t.meetings.map((m) => h('details', { class: 'meet' }, h('summary', {}, h('b', {}, m.title), h('span', { class: 'muted small' }, ` ${m.date || ''}`)),
              m.agenda && h('p', { class: 'pre small' }, h('b', {}, '안건 '), m.agenda), m.notes && h('p', { class: 'pre small' }, h('b', {}, '메모 '), m.notes),
              !ro && h('button', { type: 'button', class: 'link danger', onclick: (e) => { if (sure('이 회의 기록을 지울까요?')) run(e.currentTarget, async () => { await myp.deleteMeeting(m.id); await reload(); }); } }, '지우기')))),
          t.id && h('section', { class: 'card' }, h('h2', {}, `다음 할 일 · 남은 것 ${t.actions.filter((a) => !a.done).length}`),
            t.actions.map((a) => h('div', { class: 'todo' + (a.done ? ' done' : '') },
              h('input', { type: 'checkbox', checked: a.done, 'aria-label': a.task + ' 마침', onchange: (e) => run(null, async () => { await myp.saveAction({ ...a, topicId: t.id, done: e.target.checked }); await reload(); }) }),
              h('span', {}, a.task), h('small', { class: 'muted' }, `${a.ownerName || ''}${a.due ? ' · ' + fmtDay(a.due) + '까지' : ''}`),
              !ro && h('button', { type: 'button', class: 'link danger', onclick: () => run(null, async () => { await myp.deleteAction(a.id); await reload(); }) }, '빼기'))),
            !ro && h('div', { class: 'grid sub-form' },
              field('할 일', h('input', { type: 'text', value: action.task, oninput: (e) => { action.task = e.target.value; } }), true),
              field('담당', h('select', { onchange: (e) => { action.owner = e.target.value; } }, teachers.map((x) => h('option', { value: x.id, selected: x.id === action.owner }, x.name)))),
              field('마감', h('input', { type: 'date', value: action.due, oninput: (e) => { action.due = e.target.value; } })),
              h('div', { class: 'field wide' }, h('button', { type: 'button', class: 'btn ghost small', onclick: (e) => { if (!action.task.trim()) return; run(e.currentTarget, async () => { await myp.saveAction({ ...action, topicId: t.id, done: false }); action.task = ''; action.due = ''; await reload(); }); } }, '+ 할 일 더하기')))))));
  }
  draw();
}

// ── 통합교과 단원 ──
const IDU_FIELDS = [
  { key: 'purpose', label: '통합적 목적', ai: '이 통합교과 단원에서 학생이 여러 교과를 엮어 이해하게 될 목적 2~3문장' },
  { key: 'soi', label: '통합 탐구 진술', ai: '참여 교과의 개념을 잇는 통합 탐구 진술 한 문장' },
  { key: 'questions', label: '탐구 질문', ai: '사실적 · 개념적 · 논쟁적 탐구 질문 각 1개 (줄바꿈으로 나눔)' },
  { key: 'disciplinary', label: '교과별 기여', ai: '참여 교과마다 이 단원에 기여하는 지식 · 기능 (교과 이름: 내용, 줄바꿈)' },
  { key: 'assessment', label: '통합적 평가 과제 · 기준', ai: '통합교과 평가 기준(A 교과 기반 · B 종합 · C 성찰)에 맞춘 평가 과제 개요' },
  { key: 'reflection', label: '성찰 (운영 후)', ai: '' },
];
export async function mountIdu(root, me) {
  const y = year();
  let idus = await myp.idus(y), teachers = await assess.teachers().catch(() => []), units = (await api.unitsFull(y).catch(() => [])).map(normalize);
  let sel = hashQuery().i || '', aiBox = null, comment = '', draft = null;
  const reload = async () => { idus = await myp.idus(y); draw(); };
  function editor(i) {
    const ro = !i.canEdit, err = h('p', { class: 'err' });
    const linkable = units.filter((u) => gradeNum(u.grade) === Number(i.grade) && (!i.subjects.length || i.subjects.includes(u.subject)));
    const ctx = () => [`통합교과 단원: ${i.title}`, `학년: ${i.grade}학년`, `참여 교과: ${i.subjects.join(', ')}`, ...units.filter((u) => i.unitIds.includes(u.id)).map((u) => '--- 연결 단원\n' + unitContext(u))].join('\n');
    return h('div', {},
      aiBox,
      h('fieldset', { class: 'group' }, h('legend', {}, i.id ? '통합교과 단원' : '새 통합교과 단원'),
        h('div', { class: 'grid' },
          field('단원 제목', h('input', { type: 'text', value: i.title, disabled: ro, placeholder: '예: 지속 가능한 공동체 설계하기', oninput: (e) => { i.title = e.target.value; } }), true),
          field('학년', h('select', { disabled: ro, onchange: (e) => { i.grade = Number(e.target.value); draw(); } }, [1, 2, 3].map((g) => h('option', { value: g, selected: g === Number(i.grade) }, g + '학년')))),
          field('상태', h('select', { disabled: ro, onchange: (e) => { i.status = e.target.value; } }, ['초안', '계획 완료', '운영 중', '운영 완료'].map((s) => h('option', { selected: s === i.status }, s)))),
          field('시작 월', h('select', { disabled: ro, onchange: (e) => { i.startMonth = Number(e.target.value); } }, SCHOOL.months.map((m) => h('option', { value: m, selected: m === Number(i.startMonth) }, m + '월')))),
          field('기간', h('select', { disabled: ro, onchange: (e) => { i.weeks = Number(e.target.value); } }, SCHOOL.durations.map((d) => h('option', { value: d, selected: d === Number(i.weeks) }, d + '주')))),
          field('참여 교과 (두 교과 이상)', chipPick(SCHOOL.subjects.map((s) => [s, subj(s)]), i.subjects, (v, on) => { i.subjects = on ? [...i.subjects, v] : i.subjects.filter((k) => k !== v); draw(); }, ro), true),
          field('참여 선생님', chipPick(teachers.map((x) => [x.id, x.name]), i.teachers, (v, on) => { i.teachers = on ? [...i.teachers, v] : i.teachers.filter((k) => k !== v); }, ro), true),
          field('연결할 일반 단원 (각 교과의 유닛 플래너)', linkable.length ? chipPick(linkable.map((u) => [u.id, `${subj(u.subject)} · ${u.title}`]), i.unitIds, (v, on) => { i.unitIds = on ? [...i.unitIds, v] : i.unitIds.filter((k) => k !== v); }, ro) : h('p', { class: 'muted small' }, '이 학년 · 교과의 공개 단원이 없습니다.'), true))),
      h('fieldset', { class: 'group' }, h('legend', {}, '통합 단원 계획'),
        !ro && h('div', { class: 'row', style: 'margin:0 0 10px' }, h('button', { type: 'button', class: 'btn ghost small', onclick: () => {
          if (!i.unitIds.length) return tell('연결할 일반 단원을 먼저 고르면 AI 가 그 단원 플래너를 이어받아 씁니다');
          aiBox = aiAssist({ title: 'AI 로 통합 단원 계획 채우기', unit: { title: i.title }, context: ctx(), fields: IDU_FIELDS.filter((x) => x.ai).map((x) => ({ key: x.key, label: x.label, hint: x.ai, current: i.data[x.key] || '' })),
            onApply: (v) => { i.data = { ...i.data, ...v }; aiBox = null; draw(); }, onClose: () => { aiBox = null; draw(); } });
          draw(); scrollTo(0, 0); } }, '✦ AI 로 채우기 (연결 단원에서 이어받기)')),
        h('div', { class: 'grid' }, IDU_FIELDS.map((x) => field(x.label, area(i.data[x.key], (v) => { i.data[x.key] = v; }, '', ro), true)))),
      !ro && h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: (e) => { if (!i.title.trim()) return tell('단원 제목을 적어 주세요'); if (i.subjects.length < 2) return tell('참여 교과를 두 개 이상 고르세요'); run(e.currentTarget, async () => { sel = await myp.saveIdu({ ...i, year: y }); draft = null; await reload(); }, err); } }, '저장'),
        i.id && h('button', { type: 'button', class: 'btn danger small', onclick: (e) => { if (sure('이 통합교과 단원을 지울까요?')) run(e.currentTarget, async () => { await myp.deleteIdu(i.id); sel = ''; await reload(); }, err); } }, '지우기')), err,
      i.id && h('section', { class: 'card' }, h('h2', {}, `의견 · ${(i.comments || []).length}`),
        (i.comments || []).map((c) => h('p', { class: 'small' }, h('b', {}, c.by + ' '), c.body)),
        h('div', { class: 'row' }, h('input', { type: 'text', value: comment, placeholder: '의견 남기기', oninput: (e) => { comment = e.target.value; }, style: 'flex:1' }),
          h('button', { type: 'button', class: 'btn ghost small', onclick: (e) => run(e.currentTarget, async () => { await myp.iduComment(i.id, comment); comment = ''; await reload(); }) }, '남기기'))));
  }
  function draw() {
    const planned = [1, 2, 3].map((g) => [g, idus.filter((i) => Number(i.grade) === g)]);
    const cur = sel === 'new' ? (draft ??= { id: '', year: y, grade: 1, title: '', startMonth: 9, weeks: 4, subjects: [], teachers: [me.id], unitIds: [], status: '초안', data: {}, canEdit: true, comments: [] }) : idus.find((i) => i.id === sel);
    fill(root, subtabs(MYP_TABS, '#/idu'), head('통합교과 단원', `${y}학년도 · MYP 는 학년마다 통합교과 단원을 1개 이상 운영합니다`, h('button', { type: 'button', class: 'btn small', onclick: () => { sel = 'new'; aiBox = null; draw(); } }, '+ 통합교과 단원')),
      h('div', { class: 'stat-row' }, planned.map(([g, list]) => h('div', { class: 'stat' + (list.length ? '' : ' warn') }, h('span', {}, `${g}학년`), h('b', {}, list.length ? `${list.length}개` : '없음'),
        h('small', {}, list.length ? list.map((i) => i.title).join(', ') : '아직 계획한 통합교과 단원이 없습니다')))),
      idus.length > 0 && h('div', { class: 'task-grid', style: 'margin-bottom:14px' }, idus.map((i) => h('button', { type: 'button', class: 'task-card' + (i.id === sel ? ' on' : ''), style: 'text-align:left', onclick: () => { sel = i.id; aiBox = null; draw(); } },
        h('div', {}, h('span', { class: 'tag' + (i.status === '초안' ? ' gray' : '') }, i.status), ' ', h('b', {}, i.title)),
        h('p', { class: 'muted small' }, `${i.grade}학년 · ${i.startMonth}월부터 ${i.weeks}주 · ${i.subjects.map(subj).join(' + ')}`)))),
      cur ? editor(cur) : h('p', { class: 'muted' }, idus.length ? '위에서 단원을 고르세요.' : '아직 통합교과 단원이 없습니다. [+ 통합교과 단원]으로 시작하세요.'));
  }
  draw();
}

// ── 공동체 프로젝트 ──
const P_STATUS = ['시작 전', '순조로움', '우려', '우수', '완료'];
export async function mountProjects(root) {
  const y = year();
  let list = await myp.projects(y), teachers = await assess.teachers().catch(() => []), classes = (await assess.classes()).sort((a, b) => a.grade - b.grade || String(a.cls).localeCompare(String(b.cls), 'ko', { numeric: true }));
  let open = '', form = { g: '', c: '', student: '', title: '', supervisor: '', due: '' }, roster = [];
  const reload = async () => { list = await myp.projects(y); draw(); };
  function card(p) {
    const err = h('p', { class: 'err' }), done = p.todos.filter((x) => x.done).length;
    let todo = '';
    return h('section', { class: 'card' },
      h('div', { class: 'ai-head' }, h('div', {}, h('b', {}, `${p.studentName || '(명단에 없음)'} `), h('small', { class: 'muted' }, p.code || ''), h('p', {}, p.title || '제목 없음')),
        h('div', { class: 'row', style: 'margin:0' }, h('span', { class: 'tag' + (p.status === '우려' ? ' warn' : p.status === '시작 전' ? ' gray' : '') }, p.status),
          h('button', { type: 'button', class: 'link', onclick: () => { open = open === p.id ? '' : p.id; draw(); } }, open === p.id ? '접기' : '열기'))),
      h('p', { class: 'muted small' }, `지도교사 ${p.supervisorName || '미정'} · ${p.due ? fmtDay(p.due) + ' 마감' : '마감 미정'} · 할 일 ${done}/${p.todos.length}`),
      open === p.id && h('div', {},
        h('div', { class: 'grid', style: 'margin-top:10px' },
          p.canManage && field('제목', h('input', { type: 'text', value: p.title, oninput: (e) => { p.title = e.target.value; } }), true),
          p.canManage && field('지도교사', h('select', { onchange: (e) => { p.supervisor = e.target.value; } }, h('option', { value: '' }, '미정'), teachers.map((x) => h('option', { value: x.id, selected: x.id === p.supervisor }, x.name)))),
          p.canManage && field('마감', h('input', { type: 'date', value: p.due || '', oninput: (e) => { p.due = e.target.value; } })),
          field('진행 상태', h('select', { onchange: (e) => { p.status = e.target.value; } }, P_STATUS.map((s) => h('option', { selected: s === p.status }, s)))),
          field('지도 메모', area(p.notes, (v) => { p.notes = v; }), true)),
        h('div', { class: 'todos' }, p.todos.map((x, k) => h('div', { class: 'todo' + (x.done ? ' done' : '') }, h('input', { type: 'checkbox', checked: x.done, onchange: (e) => { x.done = e.target.checked; draw(); } }), h('span', {}, x.text),
          h('button', { type: 'button', class: 'link danger', onclick: () => { p.todos.splice(k, 1); draw(); } }, '빼기'))),
          h('div', { class: 'row' }, h('input', { type: 'text', placeholder: '할 일 (예: 연구 질문 정하기)', oninput: (e) => { todo = e.target.value; }, style: 'flex:1' }), h('button', { type: 'button', class: 'btn ghost small', onclick: () => { if (todo.trim()) { p.todos.push({ text: todo.trim(), done: false }); draw(); } } }, '+'))),
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn small', onclick: (e) => run(e.currentTarget, async () => { await myp.saveProject(p); await reload(); }, err) }, '저장'),
          p.canManage && h('button', { type: 'button', class: 'btn danger small', onclick: (e) => { if (sure('이 프로젝트를 지울까요?')) run(e.currentTarget, async () => { await myp.deleteProject(p.id); await reload(); }, err); } }, '지우기')), err));
  }
  function draw() {
    const err = h('p', { class: 'err' });
    fill(root, subtabs(MYP_TABS, '#/projects'), head('공동체 프로젝트', `${y}학년도 · 지도교사 · 담임 · 관리자만 봅니다`),
      h('div', { class: 'stat-row' }, P_STATUS.map((s) => h('div', { class: 'stat' }, h('span', {}, s), h('b', {}, list.filter((p) => p.status === s).length)))),
      h('details', { class: 'card' }, h('summary', {}, h('b', {}, '+ 프로젝트 등록 (관리자 · 담임)')),
        h('div', { class: 'grid', style: 'margin-top:10px' },
          field('반', h('select', { onchange: async (e) => { const [g, c] = e.target.value.split('|'); form.g = g; form.c = c; roster = g ? await assess.roster(y, g, c).catch((er) => { tell(er.message); return []; }) : []; draw(); root.querySelector('details.card').open = true; } },
            h('option', { value: '' }, '반 고르기'), classes.map((c) => h('option', { value: `${c.grade}|${c.cls}`, selected: String(c.grade) === form.g && String(c.cls) === form.c }, classLabel(c.grade, c.cls))))),
          field('학생', h('select', { onchange: (e) => { form.student = e.target.value; } }, h('option', { value: '' }, roster.length ? '학생 고르기' : '반을 먼저 고르세요'), roster.map((s) => h('option', { value: s.email, selected: s.email === form.student }, `${s.num}. ${s.name}`)))),
          field('프로젝트 제목', h('input', { type: 'text', value: form.title, oninput: (e) => { form.title = e.target.value; } }), true),
          field('지도교사', h('select', { onchange: (e) => { form.supervisor = e.target.value; } }, h('option', { value: '' }, '미정'), teachers.map((x) => h('option', { value: x.id, selected: x.id === form.supervisor }, x.name)))),
          field('마감', h('input', { type: 'date', value: form.due, oninput: (e) => { form.due = e.target.value; } }))),
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn small', onclick: (e) => { if (!form.student) return tell('학생을 고르세요'); run(e.currentTarget, async () => { const who = roster.find((s) => s.email === form.student) || {};
          await myp.saveProject({ year: y, student: form.student, studentName: who.name, code: who.code, title: form.title, supervisor: form.supervisor, due: form.due, status: '시작 전', todos: [], notes: '' }); form = { g: form.g, c: form.c, student: '', title: '', supervisor: '', due: '' }; await reload(); }, err); } }, '등록')), err),
      list.length ? list.map(card) : h('p', { class: 'empty-msg' }, '볼 수 있는 프로젝트가 없습니다.'));
  }
  draw();
}

// ── 학생 분석 (총괄평가 점수로 화면에서만 계산) ──
export async function mountAnalysis(root) {
  const q = hashQuery(), y = year(), sem = curSem();   // 0 = 모든 학기
  const [units, classes, homes] = await Promise.all([api.units(), assess.classes(), assess.myHomerooms(y).catch(() => [])]);
  const mySubj = [...new Set(units.filter((u) => u.mine && Number(u.year) === y).map((u) => u.subject))];
  const scope = q.s || (homes.length ? 'home' : mySubj[0] || '');
  const cls = [...classes].sort((a, b) => a.grade - b.grade || String(a.cls).localeCompare(String(b.cls), 'ko', { numeric: true }));
  const pick = cls.find((c) => String(c.grade) === q.g && String(c.cls) === q.c) || (homes[0] && cls.find((c) => c.grade === homes[0].grade && String(c.cls) === String(homes[0].cls))) || cls[0];
  const go = (o) => { location.hash = '#/analysis?' + new URLSearchParams({ s: scope, g: pick?.grade ?? '', c: pick?.cls ?? '', ...o }); };
  let body;
  if (!pick || !scope) body = h('p', { class: 'note' }, '범위와 반을 고르세요.');
  else {
    try {
      const subjects = scope === 'home' ? SCHOOL.subjects : [scope];
      const sheets = (await Promise.all(subjects.map((s) => assess.sheet(y, s, pick.grade, pick.cls).then((d) => ({ s, d })).catch((e) => (scope === 'home' ? null : Promise.reject(e)))))).filter(Boolean);
      const students = sheets[0]?.d.students || await assess.roster(y, pick.grade, pick.cls);
      const rows = students.map((st) => {
        const per = { A: [], B: [], C: [], D: [] }; let expected = 0, got = 0; const missing = new Set();
        for (const { s, d } of sheets) for (const t of d.tasks.filter((t) => (t.kind || '총괄평가') === '총괄평가' && (!sem || taskSem(t) === sem)).sort((a, b) => String(a.start).localeCompare(String(b.start)))) for (const c of t.criteria) {
          expected++; const v = d.scores.find((x) => x.student === st.email && x.task === t.id && x.criterion === c)?.score;
          if (v != null) { got++; per[c].push(v); } else missing.add(`${subj(s)} ${c}`);
        }
        const all = CRITERIA.flatMap((c) => per[c]); const avg = all.length ? all.reduce((a, b) => a + b, 0) / all.length : null;
        const trend = all.length > 1 ? all[all.length - 1] - all[0] : 0;
        const flags = [avg != null && avg < 3 && '평균 3 미만', CRITERIA.some((c) => per[c].length && per[c].reduce((a, b) => a + b, 0) / per[c].length < 3) && '낮은 기준 있음', trend <= -2 && '내림세', missing.size > 0 && '빠진 점수'].filter(Boolean);
        return { st, per, expected, got, missing: [...missing], avg, trend, flags };
      });
      const watch = rows.filter((r) => r.flags.some((f) => f !== '빠진 점수'));
      body = h('div', {},
        h('div', { class: 'stat-row' }, h('div', { class: 'stat' }, h('span', {}, '학생'), h('b', {}, rows.length)), h('div', { class: 'stat' + (watch.length ? ' warn' : '') }, h('span', {}, '관찰 필요 후보'), h('b', {}, watch.length), h('small', {}, '평균 3 미만 · 낮은 기준 · 내림세')),
          h('div', { class: 'stat' }, h('span', {}, '점수 입력'), h('b', {}, rows.reduce((n, r) => n + r.got, 0)), h('small', {}, `예상 ${rows.reduce((n, r) => n + r.expected, 0)}칸`))),
        h('p', { class: 'muted small', style: 'margin-bottom:10px' }, '총괄평가 점수로 화면에서만 계산합니다(저장 · AI 없음). 표시는 관찰을 돕는 자동 신호이고, 판단은 선생님이 합니다.'),
        h('div', { class: 'table-wrap' }, h('table', { class: 'score-table' },
          h('thead', {}, h('tr', {}, ['번호', '이름', '입력/예상', 'A', 'B', 'C', 'D', '평균', '흐름', '자동 신호'].map((x) => h('th', {}, x)))),
          h('tbody', {}, rows.map((r) => h('tr', {}, h('td', {}, r.st.num), h('td', {}, h('b', {}, r.st.name)), h('td', {}, `${r.got}/${r.expected}`),
            CRITERIA.map((c) => { const v = r.per[c]; const a = v.length ? Math.round((v.reduce((x, y) => x + y, 0) / v.length) * 10) / 10 : ''; return h('td', {}, a === '' ? h('span', { class: 'muted' }, '·') : h('span', { class: 'lvpill ' + levelTone(Math.round(a)) }, a)); }),
            h('td', {}, r.avg == null ? '' : r.avg.toFixed(1)), h('td', { class: r.trend > 0 ? 'up' : r.trend < 0 ? 'down' : '' }, r.trend > 0 ? `▲${r.trend}` : r.trend < 0 ? `▼${-r.trend}` : '＝'),
            h('td', { style: 'text-align:left' }, r.flags.map((f) => h('span', { class: 'tag' + (f === '빠진 점수' ? ' gray' : ' warn'), title: f === '빠진 점수' ? r.missing.join(', ') : '' }, f)))))))));
    } catch (e) { body = h('p', { class: 'note warn' }, e.message); }
  }
  fill(root, subtabs(MYP_TABS, '#/analysis'), head('학생 분석', `${y}학년도 · ${sem ? semLabel(sem) : '모든 학기'} · 총괄평가 점수 기준`),
    h('div', { class: 'filters', style: 'grid-template-columns: 140px 2fr 1fr' },
      h('select', { 'aria-label': '학기', onchange: (e) => { setSem(e.target.value); dispatchEvent(new HashChangeEvent('hashchange')); } },
        [[0, '모든 학기'], [1, '1학기'], [2, '2학기']].map(([v, l]) => h('option', { value: v, selected: v === sem }, l))),
      h('select', { 'aria-label': '분석 범위', onchange: (e) => go({ s: e.target.value }) },
        homes.length > 0 && h('option', { value: 'home', selected: scope === 'home' }, '담임 반: 모든 과목'),
        mySubj.map((s) => h('option', { value: s, selected: s === scope }, '내 과목: ' + s)), !homes.length && !mySubj.length && h('option', { value: '' }, '내 과목 · 담임 반이 없습니다')),
      h('select', { 'aria-label': '반', onchange: (e) => { const [g, c] = e.target.value.split('|'); go({ g, c }); } }, cls.map((c) => h('option', { value: `${c.grade}|${c.cls}`, selected: c === pick }, classLabel(c.grade, c.cls))))),
    body);
}

// ── 봉사 (아고라 다이나미스로) ──
export function mountService(root) {
  fill(root, subtabs(MYP_TABS, '#/service'), head('활동으로서의 봉사 (Service as Action)', '회현 아고라와 함께 씁니다'),
    h('section', { class: 'card' }, h('h2', {}, '봉사 기록은 회현 아고라 "회현 다이나미스" 방에서'),
      h('p', {}, '학생의 봉사 활동 계획 · 기록 · 성찰과 학습 성과(LO1~LO7)는 이미 회현 아고라의 다이나미스 방에서 학생과 선생님이 함께 씁니다. 같은 일을 두 곳에 적지 않도록 아틀라스에는 따로 만들지 않았습니다.'),
      h('ul', { class: 'small' }, ['LO1 자신의 강점과 성장 영역 인식', 'LO2 새로운 도전 과제 수행', 'LO3 활동 계획 및 실행', 'LO4 노력과 끈기', 'LO5 협력', 'LO6 국제적으로 의미 있는 사안 참여', 'LO7 윤리적 문제 고려'].map((x) => h('li', {}, x))),
      h('div', { class: 'row' }, h('a', { class: 'btn', href: AGORA_URL + (DEMO ? '?demo' : '') + '#/room/dynamis', target: '_blank', rel: 'noopener' }, '회현 다이나미스 열기 ↗'))));
}

// ── 운영 점검 ──
export async function mountChecklist(root) {
  const y = year(), n = await myp.counts(y);
  const items = [
    [n.teachers && n.students ? 'ready' : 'attention', '기본 자료', '선생님 · 학생 명단', `선생님 ${n.teachers}명 · 학생 ${n.students}명`, n.students ? '' : '회현 아고라 관리자가 학생 명단(학번 · 이름)을 올려야 합니다', '#/'],
    [n.units ? (n.unitsNoTask ? 'attention' : 'ready') : 'empty', '단원 · 평가', '단원마다 총괄평가 과제', `단원 ${n.units}개 · 총괄평가 ${n.tasks}개`, n.unitsNoTask ? `${n.unitsNoTask}개 단원에 총괄평가가 없습니다` : '', '#/unit-mgmt'],
    [n.scores ? 'ready' : 'empty', '점수', '총괄평가 점수 입력', `입력한 점수 ${n.scores}칸`, '', '#/scores'],
    [n.std ? 'ready' : 'empty', '내부 표준화', '과제별 표준화 회의', `회의 ${n.std}개`, '', '#/std'],
    [n.idus.length >= 3 ? 'ready' : n.idus.length ? 'attention' : 'empty', '통합교과', '학년마다 통합교과 단원 1개 이상', `계획한 학년: ${n.idus.length ? n.idus.map((g) => g + '학년').join(', ') : '없음'}`, n.idus.length < 3 ? '빠진 학년이 있습니다' : '', '#/idu'],
    [n.plcMeetings ? 'ready' : n.plcTopics ? 'attention' : 'empty', '교사 협의', 'PLC 주제 · 회의 기록', `주제 ${n.plcTopics}개 · 회의 ${n.plcMeetings}개`, '', '#/plc'],
    [n.projects ? 'ready' : 'empty', '공동체 프로젝트', '프로젝트 지도 현황', `프로젝트 ${n.projects}건`, '', '#/projects'],
    [n.finals ? 'ready' : 'empty', '성적', '과목별 최종 단계', `입력한 최종 단계 ${n.finals}칸`, '', '#/final'],
  ];
  const cnt = (k) => items.filter((i) => i[0] === k).length, label = { ready: '준비됨', attention: '확인 필요', empty: '시작 전' };
  fill(root, subtabs(MYP_TABS, '#/checklist'), head('운영 점검', `${y}학년도 · 인증 방문 · 학기 점검 전에`, h('button', { type: 'button', class: 'btn ghost small', onclick: () => print() }, '인쇄 · PDF')),
    h('div', { class: 'stat-row' }, ['ready', 'attention', 'empty'].map((k) => h('div', { class: 'stat ' + k }, h('span', {}, label[k]), h('b', {}, cnt(k))))),
    h('div', { class: 'check-list' }, items.map(([k, small, title, detail, warn, href]) => h('a', { class: 'check-item ' + k, href },
      h('span', { class: 'check-badge' }, label[k]), h('div', {}, h('p', { class: 'eyebrow' }, small), h('b', {}, title), h('p', { class: 'small muted' }, detail), warn && h('p', { class: 'small warn-text' }, warn)), h('span', { class: 'adm-go' }, '→')))));
}

// ── 운영 문서 ──
const D_CAT = ['운영', '인증', '교육과정', '평가', '기타'];
export async function mountDocs(root) {
  let docs = await myp.docs(); const form = { title: '', url: '', category: '운영', note: '' };
  const reload = async () => { docs = await myp.docs(); draw(); };
  function draw() {
    const err = h('p', { class: 'err' });
    fill(root, subtabs(MYP_TABS, '#/docs'), head('운영 문서', '학교 운영 문서 링크 모음 (파일은 네이버 웍스 · 구글 드라이브에 두고 링크만)'),
      h('section', { class: 'card' }, h('div', { class: 'grid' },
        field('문서 이름', h('input', { type: 'text', value: form.title, oninput: (e) => { form.title = e.target.value; } })),
        field('분류', h('select', { onchange: (e) => { form.category = e.target.value; } }, D_CAT.map((c) => h('option', { selected: c === form.category }, c)))),
        field('링크 (https://)', h('input', { type: 'url', value: form.url, placeholder: '네이버 웍스 · 구글 드라이브 공유 링크', oninput: (e) => { form.url = e.target.value; } }), true),
        field('메모 (선택)', h('input', { type: 'text', value: form.note, oninput: (e) => { form.note = e.target.value; } }), true)),
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn small', onclick: (e) => { if (!form.title.trim()) return tell('문서 이름을 적어 주세요'); run(e.currentTarget, async () => { await myp.saveDoc(form); Object.assign(form, { title: '', url: '', note: '' }); await reload(); }, err); } }, '링크 더하기')), err),
      D_CAT.filter((c) => docs.some((d) => d.category === c)).map((c) => h('section', { class: 'card' }, h('h2', {}, c),
        h('ul', { class: 'src-list' }, docs.filter((d) => d.category === c).map((d) => h('li', {}, h('div', {}, h('a', { href: d.url, target: '_blank', rel: 'noopener' }, h('b', {}, d.title + ' ↗')), h('p', { class: 'muted small' }, [d.note, d.by].filter(Boolean).join(' · '))),
          d.mine && h('button', { type: 'button', class: 'btn danger small', onclick: (e) => { if (sure(`'${d.title}' 링크를 뺄까요? (원본 문서는 그대로)`)) run(e.currentTarget, async () => { await myp.deleteDoc(d.id); await reload(); }); } }, '빼기')))))),
      !docs.length && h('p', { class: 'empty-msg' }, '아직 링크가 없습니다.'));
  }
  draw();
}
