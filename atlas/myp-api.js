// MYP 운영 자료 (db/0006_myp_ops.sql). DEMO ? demo : real.
//   plc(year) · savePlcTopic(t) · deletePlcTopic(id) · saveMeeting(m) · deleteMeeting(id) · saveAction(a) · deleteAction(id)
//   idus(year) · saveIdu(i) · deleteIdu(id) · iduComment(id, body)
//   projects(year) · saveProject(p) · deleteProject(id)       (학생 정보: 지도교사 · 담임 · 관리자만)
//   docs() · saveDoc(d) · deleteDoc(id)
//   counts(year) → 운영 점검 숫자
import { DEMO, rpc } from './api.js';
import { DEMO_ME } from './demo-data.js';

const KEY = 'at_myp_demo_v1';
const NAMES = { [DEMO_ME.id]: '예시교사 미술', 'demo-other': '예시교사 국어', 'demo-t3': '예시교사 과학' };
const load = () => JSON.parse(localStorage.getItem(KEY) || 'null') ?? {
  plc: [{ id: 'p1', year: 2027, title: '(예시) 기준 C 채점 해석 맞추기', focus: '예술 · 디자인 과목의 기준 C 경계(4와 5) 사례 모으기', status: '진행 중', members: [DEMO_ME.id, 'demo-t3'], createdBy: DEMO_ME.id,
    meetings: [{ id: 'm1', title: '1차 협의', date: '2027-03-18', unitId: '', agenda: '샘플 두 개 함께 보기', notes: '경계 사례를 TSC 문장에 더 구체적으로 쓰기로 함' }],
    actions: [{ id: 'a1', task: 'TSC 문장 고쳐 공유하기', owner: DEMO_ME.id, due: '2027-03-25', done: false }] }],
  idus: [], projects: [], docs: [{ id: 'd1', title: '(예시) MYP 운영 계획', url: 'https://example.com/', category: '운영', note: '학교 공용 드라이브 링크를 넣는 곳', createdBy: DEMO_ME.id }],
};
const save = (s) => localStorage.setItem(KEY, JSON.stringify(s));
const uid = () => 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const upsert = (list, row) => { const i = list.findIndex((x) => x.id === row.id); if (i >= 0) list[i] = { ...list[i], ...row }; else list.push(row); return row.id; };

const demo = {
  async plc(year) { return load().plc.filter((t) => t.year === Number(year)).map((t) => ({ ...t, by: NAMES[t.createdBy], canEdit: true, actions: t.actions.map((a) => ({ ...a, ownerName: NAMES[a.owner] || '' })) })); },
  async savePlcTopic(t) { const s = load(); const old = s.plc.find((x) => x.id === t.id); const id = upsert(s.plc, { meetings: [], actions: [], createdBy: DEMO_ME.id, ...old, ...t, id: t.id || uid(), year: Number(t.year) }); save(s); return id; },
  async deletePlcTopic(id) { const s = load(); s.plc = s.plc.filter((x) => x.id !== id); save(s); },
  async saveMeeting(m) { const s = load(), t = s.plc.find((x) => x.id === m.topicId); const id = upsert(t.meetings, { ...m, id: m.id || uid() }); save(s); return id; },
  async deleteMeeting(id) { const s = load(); s.plc.forEach((t) => { t.meetings = t.meetings.filter((m) => m.id !== id); }); save(s); },
  async saveAction(a) { const s = load(), t = s.plc.find((x) => x.id === a.topicId); const id = upsert(t.actions, { ...a, id: a.id || uid() }); save(s); return id; },
  async deleteAction(id) { const s = load(); s.plc.forEach((t) => { t.actions = t.actions.filter((a) => a.id !== id); }); save(s); },
  async idus(year) { return load().idus.filter((i) => i.year === Number(year)).map((i) => ({ ...i, teacherNames: i.teachers.map((x) => NAMES[x] || ''), by: NAMES[i.createdBy], canEdit: true })); },
  async saveIdu(i) { const s = load(); const id = upsert(s.idus, { comments: [], createdBy: DEMO_ME.id, ...i, id: i.id || uid(), year: Number(i.year) }); save(s); return id; },
  async deleteIdu(id) { const s = load(); s.idus = s.idus.filter((x) => x.id !== id); save(s); },
  async iduComment(id, body) { const s = load(), i = s.idus.find((x) => x.id === id); i.comments = [...(i.comments || []), { id: uid(), body, by: NAMES[DEMO_ME.id], at: new Date().toISOString() }]; save(s); },
  async projects(year) {
    const roster = JSON.parse(localStorage.getItem('at_assess_demo_v1') || 'null')?.roster || [];
    return load().projects.filter((p) => p.year === Number(year)).map((p) => { const r = roster.find((x) => x.email === p.student) || {}; return { ...p, studentName: r.name || p.studentName, code: r.code || p.code, supervisorName: NAMES[p.supervisor] || '', canManage: true }; });
  },
  async saveProject(p) { const s = load(); const id = upsert(s.projects, { todos: [], status: '시작 전', ...p, id: p.id || uid(), year: Number(p.year) }); save(s); return id; },
  async deleteProject(id) { const s = load(); s.projects = s.projects.filter((x) => x.id !== id); save(s); },
  async docs() { return load().docs.map((d) => ({ ...d, by: NAMES[d.createdBy], mine: true })); },
  async saveDoc(d) { if (!/^https:\/\//.test(d.url || '')) throw new Error('링크는 https:// 로 시작해야 합니다'); const s = load(); const id = upsert(s.docs, { createdBy: DEMO_ME.id, ...d, id: d.id || uid() }); save(s); return id; },
  async deleteDoc(id) { const s = load(); s.docs = s.docs.filter((x) => x.id !== id); save(s); },
  async counts(year) {
    const s = load(), a = JSON.parse(localStorage.getItem('at_assess_demo_v1') || 'null') || { tasks: [], scores: [], roster: [], std: [], finals: [] };
    const units = JSON.parse(localStorage.getItem('at_demo_v1') || 'null')?.units || [];
    const us = units.filter((u) => Number(u.year) === Number(year)), sum = a.tasks.filter((t) => t.kind === '총괄평가');
    return { teachers: 3, students: a.roster.length, units: us.length, tasks: sum.length, unitsNoTask: us.filter((u) => !sum.some((t) => t.unitId === u.id)).length, scores: a.scores.length,
      std: a.std.length, idus: [...new Set(s.idus.filter((i) => i.year === Number(year)).map((i) => i.grade))], plcTopics: s.plc.length, plcMeetings: s.plc.reduce((n, t) => n + t.meetings.length, 0),
      projects: s.projects.length, finals: a.finals.length };
  },
};

const real = {
  plc: (year) => rpc('at_plc_list', { p_year: Number(year) }),
  savePlcTopic: (t) => rpc('at_plc_topic_save', { p: t }), deletePlcTopic: (id) => rpc('at_plc_topic_delete', { p_id: id }),
  saveMeeting: (m) => rpc('at_plc_meeting_save', { p: m }), deleteMeeting: (id) => rpc('at_plc_meeting_delete', { p_id: id }),
  saveAction: (a) => rpc('at_plc_action_save', { p: a }), deleteAction: (id) => rpc('at_plc_action_delete', { p_id: id }),
  idus: (year) => rpc('at_idu_list', { p_year: Number(year) }), saveIdu: (i) => rpc('at_idu_save', { p: i }), deleteIdu: (id) => rpc('at_idu_delete', { p_id: id }),
  iduComment: (id, body) => rpc('at_idu_comment', { p_idu: id, p_body: body }),
  projects: (year) => rpc('at_projects', { p_year: Number(year) }), saveProject: (p) => rpc('at_project_save', { p }), deleteProject: (id) => rpc('at_project_delete', { p_id: id }),
  docs: () => rpc('at_docs'), saveDoc: (d) => rpc('at_doc_save', { p: d }), deleteDoc: (id) => rpc('at_doc_delete', { p_id: id }),
  counts: (year) => rpc('at_ops_counts', { p_year: Number(year) }),
};

export const myp = DEMO ? demo : real;
export const resetMypDemo = () => localStorage.removeItem(KEY);
