// 유닛 플래너 화면 (#/unit/<id>, #/unit/new)
//   칸은 모두 planner-schema.js 에서 온다. 이 파일은 단계 탭 · 저장 · AI 자동 채우기 · 검토 창만 맡는다.
import { h, run, fmtDate, fill } from './dom.js';
import { sure, tell } from './ask.js';
import { api, DEMO } from './api.js';
import { SECTIONS, FIELD, blankUnit, normalize, sectionStatus, statusOf, STATUS_LABEL, missingRequired, missingStarred, aiFields, cleanAiValue, unitBrief } from './planner-schema.js';
import { drawField, drawSuggestion, plain } from './fields.js';

export async function mountPlanner(root, id, me) {
  let u = id === 'new' ? blankUnit() : normalize(await api.unit(id));
  if (id === 'new') { u.teachers = me.name || ''; }
  const readOnly = id !== 'new' && !u.mine;
  let active = sessionStorage.getItem('at_step') || 'summary';
  if (!SECTIONS.some((s) => s.key === active)) active = 'summary';
  let dirty = false, review = null, aiOpen = false, sources = null, picked = null;
  const ui = { atlCategory: '', atlCluster: '' };
  const aiForm = { scope: 'section', note: '' };

  const ctx = {
    readOnly, ui,
    set(key, value, opt = {}) {
      u[key] = value; dirty = true;
      if (u.ai?.[key]) { delete u.ai[key]; opt.redraw = true; }   // 선생님이 고치면 'AI 초안' 표시를 뗀다
      for (const k of opt.clears || []) u[k] = Array.isArray(u[k]) ? [] : '';
      if (opt.redraw || opt.clears?.length) draw(); else drawStatus();
    },
    confirmAi(key) { delete u.ai[key]; dirty = true; draw(); },
    redraw: () => draw(),
  };
  addEventListener('beforeunload', (e) => { if (dirty && document.body.contains(root)) e.preventDefault(); });

  async function save(btn) {
    const miss = missingRequired(u);
    if (miss.length) return tell('꼭 적어야 하는 칸이 비어 있습니다: ' + miss.join(', '));
    const aiLeft = Object.keys(u.ai || {}).length;
    if (aiLeft && !sure(`아직 확인하지 않은 AI 초안 칸이 ${aiLeft}개 있습니다. 그대로 저장할까요? (저장한 뒤에도 'AI 초안' 표시는 남습니다)`)) return;
    await run(btn, async () => {
      const newId = await api.saveUnit(u);
      dirty = false;
      if (!u.id) { u.id = newId; history.replaceState(null, '', '#/unit/' + newId); }
      flash('저장했습니다');
    });
  }
  const flash = (msg) => { const el = root.querySelector('.saved-msg'); if (el) { el.textContent = msg; setTimeout(() => { el.textContent = ''; }, 2500); } };

  // ── AI 자동 채우기 ──
  async function openAi() {
    aiOpen = !aiOpen;
    if (aiOpen && !sources) {
      sources = await api.sources().catch((e) => { tell(e.message); return []; });
      const saved = JSON.parse(localStorage.getItem('at_ai_pick') || 'null');
      picked = new Set((saved || sources.map((s) => s.id)).filter((x) => sources.some((s) => s.id === x)));
    }
    draw();
  }
  async function askAi(btn, errBox) {
    const section = aiForm.scope === 'all' ? null : active;
    const fields = aiFields(u, { section, onlyEmpty: aiForm.scope !== 'redo' });
    if (!fields.length) return tell(aiForm.scope === 'redo' ? '이 단계에는 AI 가 채울 수 있는 칸이 없습니다' : 'AI 가 채울 빈 칸이 없습니다. "이 단계 다시 제안받기"를 고르면 이미 쓴 칸도 새 제안을 받습니다');
    if (!picked.size) return tell('AI 가 읽을 자료를 하나 이상 골라 주세요');
    localStorage.setItem('at_ai_pick', JSON.stringify([...picked]));
    await run(btn, async () => {
      btn.textContent = 'AI 가 자료를 읽는 중… (보통 20~60초)';
      try {
        const r = await api.fill({ unit: unitBrief(u), fields, sourceIds: [...picked], note: aiForm.note.trim().slice(0, 500) });
        const items = [];
        for (const d of fields) {
          const f = FIELD[d.key], v = cleanAiValue(f, u, r.values?.[d.key]);
          if (v !== undefined) items.push({ f, value: v, use: !String(plain(f, u[d.key])).trim() });
        }
        if (!items.length) throw new Error('AI 가 쓸 만한 제안을 만들지 못했습니다. 자료를 더 고르거나 덧붙일 말을 적어 다시 해 보세요');
        review = { items, model: r.model };
        aiOpen = false; draw();
        root.querySelector('.review')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } finally { btn.textContent = 'AI 로 채우기'; }
    }, errBox);
  }
  function applyReview() {
    const chosen = review.items.filter((x) => x.use);
    if (!chosen.length) return tell('적용할 칸을 하나 이상 고르세요');
    for (const x of chosen) { u[x.f.key] = x.value; u.ai[x.f.key] = true; }
    dirty = true; review = null; draw(); flash(`${chosen.length}칸에 AI 초안을 넣었습니다. 'AI 초안' 표시가 붙은 칸을 읽고 고쳐 주세요`);
  }

  // ── 그리기 ──
  const tabsEl = () => h('div', { class: 'steps', role: 'tablist' }, SECTIONS.map((s, i) => {
    const st = sectionStatus(u, s);
    return h('button', { type: 'button', role: 'tab', class: 'step ' + st + (s.key === active ? ' on' : ''), 'aria-selected': s.key === active,
      onclick: () => { active = s.key; sessionStorage.setItem('at_step', active); review = null; draw(); scrollTo(0, 0); } },
      h('span', { class: 'step-no' }, i + 1), h('span', { class: 'step-txt' }, h('b', {}, s.label), h('small', {}, STATUS_LABEL[st])));
  }));
  function drawStatus() {
    root.querySelector('.steps')?.replaceWith(tabsEl());
    const side = root.querySelector('.side-status'); if (side) side.replaceWith(sideEl());
  }
  const sideEl = () => h('aside', { class: 'side-status' }, h('p', { class: 'eyebrow' }, '작성 현황'),
    SECTIONS.map((s) => h('div', { class: 'side-sec' + (s.key === active ? ' on' : '') }, h('b', {}, s.label),
      s.groups.map((g) => { const st = statusOf(u, g.fields); return h('p', {}, h('span', {}, g.title), h('span', { class: 'dot ' + st, title: STATUS_LABEL[st] })); }))),
    missingStarred(u).length > 0 && h('p', { class: 'muted small', style: 'margin-top:14px' }, '아직 비어 있는 * 칸: ' + missingStarred(u).join(', ')),
    Object.keys(u.ai || {}).length > 0 && h('p', { class: 'ai-left' }, `확인할 AI 초안 ${Object.keys(u.ai).length}칸`));

  function aiPanel() {
    const err = h('p', { class: 'err', role: 'alert' });
    const sec = SECTIONS.find((s) => s.key === active);
    const btn = h('button', { type: 'button', class: 'btn', onclick: (e) => askAi(e.currentTarget, err) }, 'AI 로 채우기');
    return h('section', { class: 'ai-panel', 'aria-label': 'AI 자동 채우기' },
      h('div', { class: 'ai-head' }, h('h3', {}, 'AI 자동 채우기'), h('button', { type: 'button', class: 'link', onclick: openAi }, '닫기')),
      h('p', { class: 'muted small' }, '미리 연결해 둔 자료를 AI 가 읽고 칸에 넣을 초안을 만듭니다. 바로 들어가지 않고, 검토 창에서 고르고 고친 뒤에 넣습니다. 학생 이름 · 학번 · 연락처는 서버에서 걸러 내고 보냅니다.'),
      h('fieldset', { class: 'ai-src' }, h('legend', {}, 'AI 가 읽을 자료'),
        sources.length
          ? sources.map((s) => h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: picked.has(s.id), onchange: (e) => { e.target.checked ? picked.add(s.id) : picked.delete(s.id); } }),
              h('span', {}, s.title, h('small', {}, ` ${{ doc: '문서', sheet: '시트', slides: '슬라이드', file: '파일', text: '붙여 넣은 글' }[s.kind] || ''} · ${s.chars.toLocaleString()}자`))))
          : h('p', { class: 'small' }, '아직 연결한 자료가 없습니다. ', h('a', { href: '#/sources' }, '자료 연결 화면'), '에서 구글 문서 · 시트를 연결하거나 글을 붙여 넣어 주세요.')),
      h('fieldset', { class: 'ai-scope' }, h('legend', {}, '채울 칸'),
        [['section', `이 단계(${sec.label})의 빈 칸`], ['all', '모든 단계의 빈 칸'], ['redo', `이 단계 다시 제안받기 (이미 쓴 칸 포함)`]].map(([v, t]) =>
          h('label', { class: 'chk' }, h('input', { type: 'radio', name: 'scope', value: v, checked: aiForm.scope === v, onchange: () => { aiForm.scope = v; } }), t))),
      h('label', { class: 'f-label', for: 'ai-note' }, 'AI 에게 덧붙일 말 (선택)'),
      h('input', { id: 'ai-note', type: 'text', maxLength: 500, value: aiForm.note, placeholder: '예: 2학년 수준으로, 모둠 활동 중심으로', oninput: (e) => { aiForm.note = e.target.value; } }),
      h('div', { class: 'row' }, btn, DEMO && h('span', { class: 'muted small' }, '연습 모드: 실제 AI 대신 예시 자료로 흉내 낸 초안이 나옵니다')),
      err);
  }

  function reviewPanel() {
    return h('section', { class: 'review', 'aria-label': 'AI 제안 검토' },
      h('div', { class: 'ai-head' }, h('h3', {}, `AI 제안 검토 · ${review.items.length}칸`), h('span', { class: 'muted small' }, review.model)),
      h('p', { class: 'muted small' }, '넣을 칸만 체크하고, 제안 내용은 여기서 바로 고칠 수 있습니다. 이미 내용이 있는 칸은 처음에 체크가 꺼져 있습니다. [고른 칸 넣기]를 눌러야 단원에 들어갑니다.'),
      review.items.map((x) => {
        const cur = plain(x.f, u[x.f.key]);
        return h('div', { class: 'rv-item' + (x.use ? ' on' : '') },
          h('label', { class: 'chk rv-head' }, h('input', { type: 'checkbox', checked: x.use, onchange: (e) => { x.use = e.target.checked; e.target.closest('.rv-item').classList.toggle('on', x.use); } }),
            h('b', {}, x.f.label), h('small', { class: 'muted' }, ' · ' + SECTIONS.find((s) => s.key === x.f.section).label)),
          cur && h('details', { class: 'rv-cur' }, h('summary', {}, '지금 들어 있는 내용 보기'), h('pre', {}, cur)),
          drawSuggestion(x.f, u, x.value, (v) => { x.value = v; }));
      }),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'btn', onclick: applyReview }, '고른 칸 넣기'),
        h('button', { type: 'button', class: 'btn ghost', onclick: () => { review = null; draw(); } }, '모두 버리기')));
  }

  function draw() {
    const sec = SECTIONS.find((s) => s.key === active);
    const y = scrollY;
    fill(root, 
      h('div', { class: 'ed-head' },
        h('div', {}, h('p', { class: 'eyebrow' }, readOnly ? `${u.ownerName || ''} 선생님의 단원 · 보기만 가능` : u.id ? '유닛 플래너 고치기' : '새 유닛 플래너'),
          h('h1', {}, u.title || '제목 없는 단원'),
          u.updatedAt && h('p', { class: 'muted small' }, '마지막 저장 ' + fmtDate(u.updatedAt))),
        h('div', { class: 'row' },
          h('a', { class: 'btn ghost small', href: '#/units' }, '목록으로'),
          u.id && !readOnly && h('a', { class: 'btn ghost small', href: '#/tasks?unit=' + u.id }, '평가 과제'),
          !readOnly && h('button', { type: 'button', class: 'btn ghost small' + (aiOpen ? ' on' : ''), onclick: openAi }, '✦ AI 자동 채우기'),
          !readOnly && h('button', { type: 'button', class: 'btn small', onclick: (e) => save(e.currentTarget) }, '저장'),
          h('span', { class: 'saved-msg', role: 'status' }))),
      tabsEl(),
      !readOnly && aiOpen && aiPanel(),
      review && reviewPanel(),
      h('div', { class: 'ed-body' },
        h('form', { class: 'planner', onsubmit: (e) => e.preventDefault() },
          h('h2', { class: 'sec-title' }, sec.title),
          sec.groups.map((g) => h('fieldset', { class: 'group' }, h('legend', {}, g.title), h('div', { class: 'grid' }, g.fields.map((f) => drawField(f, u, ctx))))),
          !readOnly && h('div', { class: 'row end' },
            SECTIONS.indexOf(sec) < SECTIONS.length - 1 && h('button', { type: 'button', class: 'btn ghost', onclick: () => { active = SECTIONS[SECTIONS.indexOf(sec) + 1].key; sessionStorage.setItem('at_step', active); draw(); scrollTo(0, 0); } }, '다음 단계 →'),
            h('button', { type: 'button', class: 'btn', onclick: (e) => save(e.currentTarget) }, '저장'))),
        sideEl()));
    scrollTo(0, y);
  }
  draw();
}
