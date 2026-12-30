// AI 자동 채우기 창 (평가 과제 · 과제 설명서 · TSC · 표준화 등에서 함께 쓴다)
//   앞 단계 내용(context: 단원 플래너 → 과제 → 설명서 …)을 이어받아 칸 초안을 받고, 검토 창에서 고르고 고친 뒤에만 넣는다.
//   학생 이름 · 점수는 context 에 넣지 않는다 (부르는 쪽이 지킨다).
//
//   aiAssist({ title, fields: [{ key, label, hint, current }], context, unit, onApply(values), onClose })  → <section>
import { h, run } from './dom.js';
import { tell } from './ask.js';
import { api, DEMO } from './api.js';

const grow = (t) => { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight + 2, 520) + 'px'; };

export function aiAssist({ title, fields, context, unit = {}, onApply, onClose }) {
  const box = h('section', { class: 'ai-panel', 'aria-label': title });
  let sources = null, picked = new Set(), note = '', onlyEmpty = true, review = null;

  async function loadSources() {
    sources = await api.sources().catch(() => []);
    const saved = JSON.parse(localStorage.getItem('at_ai_pick') || 'null');
    picked = new Set((saved || []).filter((x) => sources.some((s) => s.id === x)));
    draw();
  }
  async function ask(btn, err) {
    const list = fields.filter((f) => !onlyEmpty || !String(f.current ?? '').trim());
    if (!list.length) return tell('채울 빈 칸이 없습니다. "이미 쓴 칸도 다시 제안받기"를 켜 보세요');
    localStorage.setItem('at_ai_pick', JSON.stringify([...picked]));
    await run(btn, async () => {
      btn.textContent = 'AI 가 읽는 중… (보통 10~40초)';
      try {
        const r = await api.fill({ unit, fields: list.map((f) => ({ key: f.key, label: f.label, type: 'textarea', hint: f.hint, free: true })), sourceIds: [...picked], note: note.trim().slice(0, 500), context });
        const items = list.map((f) => {
          const v = r.values?.[f.key]; const s = (Array.isArray(v) ? v.join('\n') : String(v ?? '')).trim().slice(0, 4000);
          return s ? { f, value: s, use: !String(f.current ?? '').trim() } : null;
        }).filter(Boolean);
        if (!items.length) throw new Error('AI 가 쓸 만한 제안을 만들지 못했습니다. 자료를 고르거나 덧붙일 말을 적어 다시 해 보세요');
        review = { items, model: r.model }; draw();
      } finally { btn.textContent = 'AI 로 채우기'; }
    }, err);
  }
  function draw() {
    if (review) {
      box.className = 'review';
      return box.replaceChildren(
        h('div', { class: 'ai-head' }, h('h3', {}, `AI 제안 검토 · ${review.items.length}칸`), h('span', { class: 'muted small' }, review.model)),
        h('p', { class: 'muted small' }, '넣을 칸만 체크하고, 내용은 여기서 바로 고칠 수 있습니다. [고른 칸 넣기]를 눌러야 들어갑니다.'),
        review.items.map((x) => {
          const t = h('textarea', { value: x.value, 'aria-label': x.f.label + ' 제안', oninput: (e) => { grow(e.target); x.value = e.target.value; } });
          requestAnimationFrame(() => grow(t));
          return h('div', { class: 'rv-item' + (x.use ? ' on' : '') },
            h('label', { class: 'chk rv-head' }, h('input', { type: 'checkbox', checked: x.use, onchange: (e) => { x.use = e.target.checked; e.target.closest('.rv-item').classList.toggle('on', x.use); } }), h('b', {}, x.f.label)),
            String(x.f.current ?? '').trim() && h('details', { class: 'rv-cur' }, h('summary', {}, '지금 들어 있는 내용 보기'), h('pre', {}, String(x.f.current))),
            t);
        }),
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'btn', onclick: () => { const ch = review.items.filter((x) => x.use); if (!ch.length) return tell('넣을 칸을 하나 이상 고르세요'); onApply(Object.fromEntries(ch.map((x) => [x.f.key, x.value]))); } }, '고른 칸 넣기'),
          h('button', { type: 'button', class: 'btn ghost', onclick: () => onClose?.() }, '모두 버리기')));
    }
    box.className = 'ai-panel';
    const err = h('p', { class: 'err', role: 'alert' });
    box.replaceChildren(
      h('div', { class: 'ai-head' }, h('h3', {}, title), h('button', { type: 'button', class: 'link', onclick: () => onClose?.() }, '닫기')),
      h('p', { class: 'muted small' }, '앞 단계(단원 플래너 · 과제)의 내용을 이어받아 초안을 만듭니다. 학생 이름 · 점수는 보내지 않습니다.'),
      context && h('details', { class: 'rv-cur' }, h('summary', {}, 'AI 에게 함께 보내는 앞 단계 내용 보기'), h('pre', {}, context)),
      h('fieldset', { class: 'ai-src' }, h('legend', {}, '함께 읽을 자료 (선택)'),
        sources == null ? h('p', { class: 'small muted' }, '불러오는 중…')
          : sources.length ? sources.map((s) => h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: picked.has(s.id), onchange: (e) => { e.target.checked ? picked.add(s.id) : picked.delete(s.id); } }), h('span', {}, s.title)))
          : h('p', { class: 'small muted' }, '연결한 자료가 없습니다. 앞 단계 내용만으로 씁니다. (', h('a', { href: '#/sources' }, '자료 연결'), ')')),
      h('label', { class: 'chk', style: 'margin-top:10px' }, h('input', { type: 'checkbox', checked: !onlyEmpty, onchange: (e) => { onlyEmpty = !e.target.checked; } }), '이미 쓴 칸도 다시 제안받기'),
      h('label', { class: 'f-label', style: 'margin-top:10px' }, 'AI 에게 덧붙일 말 (선택)'),
      h('input', { type: 'text', maxLength: 500, value: note, placeholder: '예: 1학년 수준의 쉬운 말로', oninput: (e) => { note = e.target.value; } }),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: (e) => ask(e.currentTarget, err) }, 'AI 로 채우기'),
        DEMO && h('span', { class: 'muted small' }, '연습 모드: 실제 AI 대신 흉내 낸 초안이 나옵니다')),
      err);
  }
  draw(); loadSources();
  return box;
}

// 단원 플래너 → AI 에게 줄 앞 단계 글 (학생 정보는 플래너에 없다)
export function unitContext(u) {
  if (!u) return '';
  const line = (k, v) => (v && String(v).trim() ? `${k}: ${Array.isArray(v) ? v.join(', ') : v}` : '');
  return [
    line('단원 제목', u.title), line('과목', u.subject), line('학년', u.grade), line('핵심 개념', u.keyConcept), line('관련 개념', u.relatedConcepts),
    line('세계적 맥락', u.globalContext), line('탐구 진술', u.soi), line('사실적 질문', u.qFactual), line('개념적 질문', u.qConceptual), line('논쟁적 질문', u.qDebatable),
    line('평가 기준', u.objectives), line('총괄평가 주제', u.summativeTitle), line('총괄평가 개요', u.summativeOutline), line('총괄평가와 탐구 진술의 관계', u.summativeRelation),
    line('학습 내용', u.content),
  ].filter(Boolean).join('\n');
}
