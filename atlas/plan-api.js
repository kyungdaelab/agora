// 학기 가계획 · 교과(군)별 주요 ATL (db/0009_plan_atl.sql). DEMO ? demo : real. 학생 정보 없음.
//   data(year, semester) → { themes: [{ id, name, color, grades, mine }], rows: [{ id, subject, grade, theme, sm, sw, em, ew, title, activity, assessment, criteria, service, note, unitId, ownerName, mine }] }
//   save(row) → id · remove(id) · link(id, unitId) · saveTheme(t) → id · removeTheme(id)
//   atl(year) → [{ target, grades, items: [{ category, cluster, indicator }], note, by, at }] · saveAtl(year, target, grades, items, note)
import { DEMO, rpc } from './api.js';
import { DEMO_ME } from './demo-data.js';

const KEY = 'at_plan_demo_v1';
const load = () => JSON.parse(localStorage.getItem(KEY) || 'null') ?? {
  themes: [
    { id: 'th1', year: 2027, semester: 1, name: '(예시) 나의 삶은 내가 책임진다', color: '#2f7d4f', grades: [1, 2, 3] },
    { id: 'th2', year: 2027, semester: 1, name: '(예시) 환경 프로젝트', color: '#2f6fb0', grades: [1] },
  ],
  rows: [
    { id: 'pl1', year: 2027, semester: 1, subject: '예술 / 미술', grade: 1, theme: '(예시) 환경 프로젝트', sm: 4, sw: 2, em: 5, ew: 2, title: '(예시) 멸종위기 동물을 알리는 포스터',
      activity: '멸종위기 동물을 조사하고 알리는 포스터를 기획 · 제작', assessment: '조사 계획, 프로세스 저널, 포스터', criteria: ['A', 'C'], service: true, note: '', unitId: null, owner: DEMO_ME.id },
    { id: 'pl2', year: 2027, semester: 1, subject: '과학 / 과학', grade: 1, theme: '(예시) 환경 프로젝트', sm: 4, sw: 1, em: 4, ew: 4, title: '(예시) 생물 다양성',
      activity: '생물 다양성의 의미와 감소 원인을 사례로 탐구', assessment: '멸종위기종 도감', criteria: ['A', 'D'], service: false, note: '', unitId: null, owner: 'demo-t3' },
    { id: 'pl3', year: 2027, semester: 1, subject: '언어와 문학 / 국어', grade: 1, theme: '', sm: 3, sw: 1, em: 3, ew: 4, title: '(예시) 토의하기',
      activity: '토의 방법을 배우고 모둠별로 토의한 뒤 협의록 쓰기', assessment: '토의 협의록', criteria: ['B'], service: false, note: '', unitId: null, owner: 'demo-other' },
  ],
  atl: [{ year: 2027, target: '예술', grades: [1, 2, 3], items: [{ category: '사고 기능', cluster: 'IX. 창의적 사고', indicator: '' }, { category: '자기 관리 기능', cluster: 'V. 성찰', indicator: '' }],
    note: '(예시) 프로세스 저널로 생각을 넓히고 돌아보는 힘', by: '예시교사 미술', at: '2027-02-20T00:00:00Z' }],
};
const NAMES = { [DEMO_ME.id]: '예시교사 미술', 'demo-other': '예시교사 국어', 'demo-t3': '예시교사 과학' };
const save = (s) => localStorage.setItem(KEY, JSON.stringify(s));
const uid = () => 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const demo = {
  async data(year, semester) {
    const s = load(), y = Number(year), m = Number(semester);
    return { themes: s.themes.filter((t) => t.year === y && t.semester === m).map((t) => ({ ...t, mine: true })),
      rows: s.rows.filter((r) => r.year === y && r.semester === m).map((r) => ({ ...r, ownerName: NAMES[r.owner] || '', mine: true })) };
  },
  async save(p) {
    const s = load(), row = { ...p, year: Number(p.year), semester: Number(p.semester), grade: Number(p.grade), criteria: [...new Set(p.criteria || [])].filter((c) => /^[A-D]$/.test(c)).sort() };
    delete row.mine; delete row.ownerName;
    const i = s.rows.findIndex((r) => r.id === p.id);
    if (i >= 0) s.rows[i] = { ...s.rows[i], ...row }; else s.rows.push({ ...row, id: uid(), owner: DEMO_ME.id, unitId: null });
    save(s); return i >= 0 ? p.id : s.rows[s.rows.length - 1].id;
  },
  async remove(id) { const s = load(); s.rows = s.rows.filter((r) => r.id !== id); save(s); },
  async link(id, unitId) { const s = load(), r = s.rows.find((x) => x.id === id); if (r) r.unitId = unitId; save(s); },
  async saveTheme(t) {
    const s = load(), i = s.themes.findIndex((x) => x.id === t.id), row = { ...t, year: Number(t.year), semester: Number(t.semester), grades: (t.grades || []).map(Number) };
    delete row.mine;
    if (i >= 0) s.themes[i] = { ...s.themes[i], ...row }; else s.themes.push({ ...row, id: uid() });
    save(s); return i >= 0 ? t.id : s.themes[s.themes.length - 1].id;
  },
  async removeTheme(id) { const s = load(); s.themes = s.themes.filter((t) => t.id !== id); save(s); },
  async atl(year) { return load().atl.filter((a) => a.year === Number(year)); },
  async saveAtl(year, target, grades, items, note) {
    const s = load(); s.atl = s.atl.filter((a) => !(a.year === Number(year) && a.target === target));
    if (items.length || String(note || '').trim()) s.atl.push({ year: Number(year), target, grades: grades.map(Number), items, note, by: NAMES[DEMO_ME.id], at: new Date().toISOString() });
    save(s);
  },
};

const real = {
  data: (year, semester) => rpc('at_plan_data', { p_year: Number(year), p_semester: Number(semester) }),
  save: (p) => { const { mine, ownerName, unitId, ...rest } = p; return rpc('at_plan_save', { p: rest }); },
  remove: (id) => rpc('at_plan_delete', { p_id: id }),
  link: (id, unitId) => rpc('at_plan_link', { p_id: id, p_unit: unitId }),
  saveTheme: (t) => { const { mine, ...rest } = t; return rpc('at_plan_theme_save', { p: rest }); },
  removeTheme: (id) => rpc('at_plan_theme_delete', { p_id: id }),
  atl: (year) => rpc('at_atl_focus', { p_year: Number(year) }),
  saveAtl: (year, target, grades, items, note) => rpc('at_atl_focus_save', { p_year: Number(year), p_target: target, p_grades: grades, p_items: items, p_note: note || '' }),
};

export const plans = DEMO ? demo : real;
export const resetPlanDemo = () => localStorage.removeItem(KEY);
