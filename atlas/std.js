// 내부 표준화 (#/std, #/std/<id>)
//   같은 과제의 학생 작품 샘플을 여러 선생님이 따로 채점하고, 점수 차이를 보며 합의한다.
//   샘플 이름은 학생 이름 대신 "샘플 1" 처럼 적는다. AI 는 TSC 를 바탕으로 논의 질문만 제안한다(샘플 · 점수는 보내지 않음).
import { h, run, fill, subtabs } from './dom.js';
import { sure, tell } from './ask.js';
import { api } from './api.js';
import { assess } from './assess-api.js';
import { SCHOOL } from './school.js';
import { normalize } from './planner-schema.js';
import { CRITERIA, BANDS, criterionTitle, taskStrands, strandName, levelTone } from './assess-schema.js';
import { ASSESS_TABS } from './tasks.js';
import { aiAssist, unitContext } from './ai-assist.js';

const year = () => Number(sessionStorage.getItem('at_year') || SCHOOL.currentYear);
const STATUS = { planned: '계획', sampling: '샘플 채점 중', done: '합의 완료' };

export async function mountStdList(root) {
  const list = await assess.stdList(year());
  fill(root, subtabs(ASSESS_TABS, '#/std'),
    h('div', { class: 'ed-head' }, h('div', {}, h('p', { class: 'eyebrow' }, `${year()}학년도`), h('h1', {}, '내부 표준화')),
      h('a', { class: 'btn small', href: '#/std/new' }, '+ 표준화 회의')),
    h('p', { class: 'muted small', style: 'margin-bottom:14px' }, '같은 과제의 샘플 작품을 선생님마다 따로 채점한 뒤, 점수 차이를 보고 TSC 해석을 맞춥니다.'),
    list.length ? h('div', { class: 'task-grid' }, list.map((s) => h('a', { class: 'task-card', href: '#/std/' + s.id },
      h('div', {}, h('span', { class: 'tag' + (s.status === 'done' ? '' : ' gray') }, STATUS[s.status]), ' ', h('b', {}, s.title || '제목 없는 회의')),
      h('p', { class: 'muted small' }, [s.date || '날짜 미정', `기준 ${s.criterion}`, s.taskTitle, `샘플 ${s.samples}개`].filter(Boolean).join(' · ')))))
      : h('p', { class: 'empty-msg' }, '아직 표준화 회의가 없습니다.'));
}

export async function mountStd(root, id, me) {
  const isNew = id === 'new';
  const tasks = (await assess.tasks(year())).filter((t) => t.kind === '총괄평가');
  const teachers = await assess.teachers().catch(() => []);
  let s = isNew ? { id: '', taskId: tasks.find((t) => t.mine)?.id || '', title: '', criterion: 'A', date: '', status: 'planned', summary: '', participants: [{ id: me.id, name: me.name }], samples: [], canEdit: true, me: me.id } : await assess.std(id);
  let aiBox = null;
  const pIds = () => s.participants.map((p) => p.id);
  const task = () => tasks.find((t) => t.id === s.taskId);

  async function saveMeta(btn) {
    await run(btn, async () => {
      const nid = await assess.saveStd({ id: s.id, taskId: s.taskId, title: s.title || `${task()?.title || ''} 기준 ${s.criterion} 표준화`, criterion: s.criterion, date: s.date, status: s.status, summary: s.summary, participants: pIds() });
      if (!s.id) { location.hash = '#/std/' + nid; return; }
      s = await assess.std(nid); draw();
    });
  }
  async function reload() { s = await assess.std(s.id); draw(); }

  function tscOf() {
    const t = task(); if (!t) return '';
    const strands = taskStrands(t.subject, t.unitGrade, s.criterion, t.tsc?.[s.criterion]);
    return strands.map((st) => BANDS.map((b) => `${strandName(s.criterion, st)} ${b}: ${t.tsc?.[s.criterion]?.[st.strand]?.[b] || st.bands[b] || ''}`).join('\n')).join('\n');
  }
  async function aiQuestions() {
    const t = task(); const unit = t ? normalize(await api.unit(t.unitId).catch(() => ({}))) : null;
    aiBox = aiAssist({ title: 'AI 로 표준화 논의 질문 만들기', unit: { title: unit?.title, subject: t?.subject }, context: [unitContext(unit), `평가 과제: ${t?.title || ''}`, `표준화 기준: ${s.criterion}`, 'TSC:', tscOf()].join('\n'),
      fields: [{ key: 'questions', label: '논의 질문', hint: '선생님들이 샘플을 채점하며 TSC 해석을 맞추기 위해 이야기할 질문 4~6개 (줄바꿈으로 나눔). 단계 경계(예: 4와 5)를 가르는 근거에 집중', current: '' }],
      onApply: (v) => { s.summary = (s.summary ? s.summary + '\n\n' : '') + '[논의 질문]\n' + v.questions; aiBox = null; draw(); }, onClose: () => { aiBox = null; draw(); } });
    draw();
  }

  function sampleCard(x) {
    const mineScore = x.scores.find((c) => c.teacher === s.me);
    const vals = x.scores.map((c) => c.score);
    const spread = vals.length ? Math.max(...vals) - Math.min(...vals) : 0;
    let my = mineScore?.score ?? '', why = mineScore?.rationale || '';
    return h('div', { class: 'sample' },
      h('div', { class: 'ai-head' }, h('div', {}, h('b', {}, x.label || '샘플'), x.link && h('a', { href: x.link, target: '_blank', rel: 'noopener', class: 'link', style: 'margin-left:8px' }, '작품 열기 ↗')),
        h('div', { class: 'row', style: 'margin:0' },
          vals.length > 1 && h('span', { class: 'tag' + (spread >= 2 ? ' warn' : '') }, spread >= 2 ? `점수 차이 ${spread} · 논의 필요` : `점수 차이 ${spread}`),
          s.canEdit && h('button', { type: 'button', class: 'link danger', onclick: (e) => { if (sure(`'${x.label}' 샘플을 지울까요?`)) run(e.currentTarget, async () => { await assess.deleteSample(x.id); reload(); }); } }, '지우기'))),
      x.note && h('p', { class: 'small muted' }, x.note),
      h('div', { class: 'std-scores' }, x.scores.map((c) => h('span', { class: 'lvpill ' + levelTone(c.score), title: c.rationale }, `${c.name} ${c.score}`))),
      s.canEdit && h('div', { class: 'grid', style: 'margin-top:10px' },
        h('div', { class: 'field' }, h('label', { class: 'f-label' }, '내 점수'), h('select', { onchange: (e) => { my = e.target.value; } }, h('option', { value: '' }, '-'), [0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => h('option', { value: n, selected: String(my) === String(n) }, n)))),
        h('div', { class: 'field' }, h('label', { class: 'f-label' }, '합의 점수'), h('select', { onchange: (e) => run(null, async () => { await assess.saveSample({ ...x, sessionId: s.id, agreed: e.target.value }); }) },
          h('option', { value: '' }, '-'), [0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => h('option', { value: n, selected: String(x.agreed ?? '') === String(n) }, n)))),
        h('div', { class: 'field wide' }, h('label', { class: 'f-label' }, '근거 (TSC 어느 문장에 해당하는지)'), h('input', { type: 'text', value: why, oninput: (e) => { why = e.target.value; } })),
        h('div', { class: 'field wide' }, h('button', { type: 'button', class: 'btn small', onclick: (e) => run(e.currentTarget, async () => { await assess.saveStdScore(x.id, my, why); reload(); }) }, '내 채점 저장'))));
  }

  function draw() {
    const t = task();
    const label = h('input', { type: 'text', placeholder: '샘플 이름 (예: 샘플 1 · 상 수준) — 학생 이름은 쓰지 마세요', 'aria-label': '샘플 이름' });
    const link = h('input', { type: 'url', placeholder: 'https:// 작품 사진 · 파일 링크 (선택)', 'aria-label': '샘플 링크' });
    fill(root, subtabs(ASSESS_TABS, '#/std'),
      h('div', { class: 'ed-head' }, h('div', {}, h('p', { class: 'eyebrow' }, isNew ? '새 표준화 회의' : STATUS[s.status]), h('h1', {}, s.title || '표준화 회의')),
        h('div', { class: 'row' }, h('a', { class: 'btn ghost small', href: '#/std' }, '목록으로'),
          !isNew && s.canEdit && h('button', { type: 'button', class: 'btn danger small', onclick: (e) => { if (sure('이 표준화 회의를 지울까요? 샘플과 채점도 함께 지워집니다.')) run(e.currentTarget, async () => { await assess.deleteStd(s.id); location.hash = '#/std'; }); } }, '지우기'))),
      aiBox,
      h('fieldset', { class: 'group' }, h('legend', {}, '회의'),
        h('div', { class: 'grid' },
          h('div', { class: 'field wide' }, h('label', { class: 'f-label' }, '평가 과제'), h('select', { disabled: !s.canEdit, onchange: (e) => { s.taskId = e.target.value; draw(); } },
            h('option', { value: '' }, '과제를 고르세요'), tasks.map((x) => h('option', { value: x.id, selected: x.id === s.taskId }, `${x.title} (${x.subject})`)))),
          h('div', { class: 'field' }, h('label', { class: 'f-label' }, '회의 이름'), h('input', { type: 'text', value: s.title, disabled: !s.canEdit, placeholder: '비우면 과제 이름으로', oninput: (e) => { s.title = e.target.value; } })),
          h('div', { class: 'field' }, h('label', { class: 'f-label' }, '기준'), h('select', { disabled: !s.canEdit, onchange: (e) => { s.criterion = e.target.value; draw(); } },
            (t?.criteria?.length ? t.criteria : CRITERIA).map((c) => h('option', { value: c, selected: c === s.criterion }, `기준 ${c} ${t ? criterionTitle(t.subject, t.unitGrade, c) : ''}`)))),
          h('div', { class: 'field' }, h('label', { class: 'f-label' }, '회의 날짜'), h('input', { type: 'date', value: s.date || '', disabled: !s.canEdit, oninput: (e) => { s.date = e.target.value; } })),
          h('div', { class: 'field' }, h('label', { class: 'f-label' }, '진행 상태'), h('select', { disabled: !s.canEdit, onchange: (e) => { s.status = e.target.value; } }, Object.entries(STATUS).map(([k, v]) => h('option', { value: k, selected: k === s.status }, v)))),
          h('div', { class: 'field wide' }, h('label', { class: 'f-label' }, '참여 선생님'),
            h('div', { class: 'chips' }, teachers.map((x) => h('label', { class: 'chip' + (pIds().includes(x.id) ? ' on' : '') }, h('input', { type: 'checkbox', checked: pIds().includes(x.id), disabled: !s.canEdit || x.id === me.id,
              onchange: (e) => { s.participants = e.target.checked ? [...s.participants, { id: x.id, name: x.name }] : s.participants.filter((p) => p.id !== x.id); e.target.parentElement.classList.toggle('on', e.target.checked); } }), x.name)))),
          h('div', { class: 'field wide' }, h('label', { class: 'f-label' }, '합의 내용 · 다음에 바꿀 점',
              s.canEdit && h('button', { type: 'button', class: 'link', onclick: aiQuestions }, '✦ AI 로 논의 질문 만들기')),
            h('textarea', { value: s.summary, disabled: !s.canEdit, rows: 5, oninput: (e) => { s.summary = e.target.value; } }))),
        s.canEdit && h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: (e) => saveMeta(e.currentTarget) }, isNew ? '회의 만들기' : '회의 저장'))),
      !isNew && h('section', { class: 'card' }, h('h2', {}, `샘플 · ${s.samples.length}개`),
        t && h('details', { class: 'rv-cur' }, h('summary', {}, `기준 ${s.criterion} TSC 보기`), h('pre', {}, tscOf())),
        s.samples.map(sampleCard),
        s.canEdit && h('div', { class: 'grid', style: 'margin-top:12px' }, h('div', { class: 'field' }, label), h('div', { class: 'field' }, link),
          h('div', { class: 'field wide' }, h('button', { type: 'button', class: 'btn ghost small', onclick: (e) => { if (!label.value.trim()) return tell('샘플 이름을 적어 주세요'); run(e.currentTarget, async () => { await assess.saveSample({ sessionId: s.id, label: label.value.trim(), link: link.value.trim() }); reload(); }); } }, '+ 샘플 더하기')))));
  }
  draw();
}
