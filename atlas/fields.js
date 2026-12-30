// planner-schema.js 의 칸 정의 → 화면의 입력 칸
//   draw(f, u, ctx) 가 칸 하나를 만든다. 값이 바뀌면 ctx.set(key, value, { redraw }) 를 부른다.
import { h } from './dom.js';
import { optionsOf } from './planner-schema.js';
import { objectivesFor, atlCategories, atlIndicators } from './school.js';

const grow = (t) => { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight + 2, 640) + 'px'; };

export function drawField(f, u, ctx) {
  const ro = ctx.readOnly;
  const aiMark = u.ai?.[f.key] && h('span', { class: 'ai-mark', title: 'AI 가 채운 초안입니다. 읽고 고친 뒤 [확인]을 눌러 주세요' }, 'AI 초안',
    !ro && h('button', { type: 'button', class: 'ai-ok', onclick: () => ctx.confirmAi(f.key) }, '확인'));
  const label = h('label', { class: 'f-label', for: 'f-' + f.key }, f.label, f.required && h('b', { class: 'req', 'aria-label': '필수' }, ' *'), aiMark);
  const box = (input, extra) => h('div', { class: 'field' + (f.wide ? ' wide' : '') + (u.ai?.[f.key] ? ' is-ai' : '') }, label, input, extra);
  const set = (v, opt) => ctx.set(f.key, v, { redraw: f.redraw, clears: f.clears, ...opt });

  switch (f.type) {
    case 'text': case 'number':
      return box(h('input', { id: 'f-' + f.key, type: f.type === 'number' ? 'number' : 'text', min: f.type === 'number' ? 0 : null, value: u[f.key] ?? '', placeholder: f.ph || '', disabled: ro,
        oninput: (e) => set(e.target.value) }));
    case 'textarea': {
      const t = h('textarea', { id: 'f-' + f.key, placeholder: f.ph || '', disabled: ro, value: u[f.key] ?? '', oninput: (e) => { grow(e.target); set(e.target.value); } });
      requestAnimationFrame(() => grow(t));
      return box(t);
    }
    case 'select': {
      const opts = optionsOf(f, u);
      return box(h('select', { id: 'f-' + f.key, disabled: ro, onchange: (e) => set(f.num ? Number(e.target.value) : e.target.value, { redraw: f.redraw }) },
        (f.empty || !opts.length) && h('option', { value: '' }, f.empty || '고를 것이 없습니다'),
        opts.map((o) => h('option', { value: o.value, selected: String(o.value) === String(u[f.key]) }, o.label))));
    }
    case 'multi': {
      const opts = optionsOf(f, u), cur = u[f.key] || [];
      if (!opts.length) return box(h('p', { class: 'muted small' }, f.needs || '고를 것이 없습니다'));
      const toggle = (v, on) => set(on ? [...cur.filter((x) => x !== v), v] : cur.filter((x) => x !== v));
      return box(h('div', { class: 'chips', role: 'group', 'aria-label': f.label },
        opts.map((o) => h('label', { class: 'chip' + (cur.includes(String(o.value)) ? ' on' : '') },
          h('input', { type: 'checkbox', checked: cur.includes(String(o.value)), disabled: ro, onchange: (e) => { e.target.parentElement.classList.toggle('on', e.target.checked); toggle(String(o.value), e.target.checked); } }),
          o.label))));
    }
    case 'objectives': {
      const list = objectivesFor(u), cur = u[f.key] || [];
      if (!list.length) return box(h('p', { class: 'muted small' }, '과목과 학년을 고르면 IB 목표가 나옵니다'));
      return box(h('div', { class: 'objs' }, list.map((o) => h('label', { class: 'obj' + (cur.includes(o.code) ? ' on' : '') },
        h('input', { type: 'checkbox', checked: cur.includes(o.code), disabled: ro, onchange: (e) => { e.target.parentElement.classList.toggle('on', e.target.checked); set(e.target.checked ? [...cur.filter((x) => x !== o.code), o.code].sort() : cur.filter((x) => x !== o.code)); } }),
        h('div', {}, h('b', {}, `기준 ${o.code}: ${o.title}`), h('p', {}, String(o.description || '').split('\n').slice(1).join(' ')))))));
    }
    case 'flows': {
      const rows = u[f.key]?.length ? u[f.key] : [{ range: '', text: '' }];
      const put = (next) => set(next, { redraw: true });
      return box(h('div', { class: 'flows' },
        rows.map((r, i) => h('div', { class: 'flow' },
          h('div', { class: 'flow-head' }, h('b', {}, `수업 흐름 ${i + 1}`),
            !ro && h('button', { type: 'button', class: 'link', onclick: () => put(rows.length > 1 ? rows.filter((_, j) => j !== i) : [{ range: '', text: '' }]) }, rows.length > 1 ? '빼기' : '비우기')),
          h('input', { type: 'text', placeholder: '차시 범위 (예: 1~3차시)', value: r.range, disabled: ro, 'aria-label': `수업 흐름 ${i + 1} 차시 범위`,
            oninput: (e) => { rows[i] = { ...rows[i], range: e.target.value }; set([...rows]); } }),
          (() => { const t = h('textarea', { placeholder: '[탐구 질문] [학습 활동] [교수 전략] [ATL 활동]', value: r.text, disabled: ro, 'aria-label': `수업 흐름 ${i + 1} 내용`,
            oninput: (e) => { grow(e.target); rows[i] = { ...rows[i], text: e.target.value }; set([...rows]); } }); requestAnimationFrame(() => grow(t)); return t; })())),
        !ro && h('button', { type: 'button', class: 'btn small ghost', onclick: () => put([...rows, { range: '', text: '' }]) }, '+ 흐름 더하기')));
    }
    case 'atl': {
      const cur = u[f.key] || [], st = ctx.ui;
      const cats = atlCategories(), clusters = (cats.find((c) => c.name === st.atlCategory) || { clusters: [] }).clusters, inds = atlIndicators(st.atlCluster);
      const pick = !ro && h('div', { class: 'atl-pick' },
        h('select', { 'aria-label': '기능 카테고리', onchange: (e) => { st.atlCategory = e.target.value; st.atlCluster = ''; ctx.redraw(); } },
          h('option', { value: '' }, '기능 카테고리'), cats.map((c) => h('option', { value: c.name, selected: c.name === st.atlCategory }, c.name))),
        h('select', { 'aria-label': '기능 집합', disabled: !st.atlCategory, onchange: (e) => { st.atlCluster = e.target.value; ctx.redraw(); } },
          h('option', { value: '' }, '기능 집합'), clusters.map((c) => h('option', { value: c, selected: c === st.atlCluster }, c))),
        inds.length > 0 && h('div', { class: 'atl-list' }, inds.map((v) => {
          const has = cur.some((a) => a.indicator === v);
          return h('div', { class: 'atl-row' }, h('span', {}, v), h('button', { type: 'button', class: 'btn small ghost', disabled: has,
            onclick: () => set([...cur, { category: st.atlCategory, cluster: st.atlCluster, indicator: v, connection: '' }], { redraw: true }) }, has ? '더함' : '더하기'));
        })));
      return box(h('div', {}, pick,
        cur.length ? h('div', { class: 'atl-chosen' }, cur.map((a, i) => h('div', { class: 'atl-card' },
          h('div', { class: 'flow-head' }, h('b', {}, `${a.cluster} · ${a.indicator}`),
            !ro && h('button', { type: 'button', class: 'link', onclick: () => set(cur.filter((_, j) => j !== i), { redraw: true }) }, '빼기')),
          h('textarea', { placeholder: '이 기능을 어떤 수업 활동과 평가에서 가르치고 확인할지', value: a.connection || '', disabled: ro, 'aria-label': `${a.indicator} 수업 연계`,
            oninput: (e) => { cur[i] = { ...cur[i], connection: e.target.value }; set([...cur]); } }))))
          : h('p', { class: 'muted small' }, ro ? '고른 기능 지표가 없습니다' : '카테고리 → 집합을 고른 뒤 기능 지표를 더하세요')));
    }
    default: return box(h('p', {}, '알 수 없는 칸'));
  }
}

// AI 제안을 검토 창에서 고칠 수 있게 보여 주는 칸 (값만 다루고 바로 단원에 넣지 않는다)
export function drawSuggestion(f, u, value, onChange) {
  if (f.type === 'select') {
    const opts = optionsOf(f, u);
    return h('select', { onchange: (e) => onChange(f.num ? Number(e.target.value) : e.target.value), 'aria-label': f.label + ' 제안' },
      opts.map((o) => h('option', { value: o.value, selected: String(o.value) === String(value) }, o.label)));
  }
  if (f.type === 'multi' || f.type === 'objectives') {
    const opts = f.type === 'objectives' ? objectivesFor(u).map((o) => ({ value: o.code, label: `${o.code} ${o.title}` })) : optionsOf(f, u);
    let cur = [...value];
    return h('div', { class: 'chips' }, opts.map((o) => h('label', { class: 'chip' + (cur.includes(String(o.value)) ? ' on' : '') },
      h('input', { type: 'checkbox', checked: cur.includes(String(o.value)), onchange: (e) => { e.target.parentElement.classList.toggle('on', e.target.checked);
        cur = e.target.checked ? [...cur, String(o.value)] : cur.filter((x) => x !== String(o.value)); onChange(cur); } }), o.label)));
  }
  if (f.type === 'flows') {
    let rows = value.map((r) => ({ ...r }));
    return h('div', { class: 'flows' }, rows.map((r, i) => h('div', { class: 'flow' },
      h('input', { type: 'text', value: r.range, 'aria-label': `흐름 ${i + 1} 차시`, oninput: (e) => { rows[i].range = e.target.value; onChange(rows); } }),
      (() => { const t = h('textarea', { value: r.text, 'aria-label': `흐름 ${i + 1} 내용`, oninput: (e) => { grow(e.target); rows[i].text = e.target.value; onChange(rows); } }); requestAnimationFrame(() => grow(t)); return t; })())));
  }
  const t = h('textarea', { value: String(value), 'aria-label': f.label + ' 제안', oninput: (e) => { grow(e.target); onChange(e.target.value); } });
  requestAnimationFrame(() => grow(t));
  return t;
}

// 지금 칸에 들어 있는 값을 짧은 글로 (검토 창의 "지금 내용")
export function plain(f, v) {
  if (v == null) return '';
  if (f.type === 'flows') return (v || []).filter((r) => r.text).map((r) => `${r.range} ${r.text}`).join('\n');
  if (Array.isArray(v)) return v.join(', ');
  return String(v);
}
