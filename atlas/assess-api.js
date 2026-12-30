// 평가 · 성적 자료를 읽고 쓰는 곳 (db/0003_atlas_assessment.sql). 화면은 여기의 assess 만 부른다.
//   api.js 와 같이 DEMO ? demo : real 두 벌이다. 연습 모드의 학생은 모두 꾸며 낸 이름이다.
//
//   tasks(year) · task(id) · saveTask(t) → id · deleteTask(id)
//   teachers() → [{ id, name }]          classes() → [{ grade, cls }]
//   roster(year, grade, cls) → [{ email, code, name, num }]
//   scores(taskId, grade, cls) → [{ student, criterion, score, note }]   saveScores(taskId, rows)
//   sheet(year, subject, grade, cls) → { students, tasks, scores, finals, comments, canEdit }
//   saveFinals(year, semester, subject, rows) · saveComment(year, semester, subject, student, comment)   (semester 1 · 2 · 0=학년 종합, subject '' = 담임 의견)
//   classReport(year, grade, cls) → { students, finals, comments }
//   myHomerooms(year) → [{ grade, cls }]   homerooms(year) · setHomeroom(teacherId, year, grade, cls, on)   (관리자)
//   stdList(year) · std(id) · saveStd(s) · deleteStd(id) · saveSample(x) · deleteSample(id) · saveStdScore(sampleId, score, rationale)
import { DEMO, rpc, api } from './api.js';
import { DEMO_ME } from './demo-data.js';
import { semOfDate } from './assess-schema.js';

// ───────── 연습 모드 ─────────
const KEY = 'at_assess_demo_v1';
const FAM = ['김', '이', '박', '최', '정', '강', '조', '윤'], GIV = ['하늘', '바다', '나무', '보리', '가람', '다솔', '마루', '소리'];
function seed() {
  const roster = [];
  [[1, '1'], [1, '2'], [2, '1']].forEach(([g, c], k) => { for (let n = 1; n <= 8; n++) {
    const code = `${g}${c}${String(n).padStart(2, '0')}`;
    roster.push({ email: `s${code}@example.com`, code, name: FAM[(n + k) % 8] + GIV[(n * 3 + k) % 8], grade: g, cls: c, num: n });
  } });
  const tsc = { A: { i: { '1-2': '재료의 성질을 한두 가지 말한다.', '3-4': '재료의 성질을 몇 가지 설명한다.', '5-6': '재료의 성질을 실험 기록과 함께 설명한다.', '7-8': '재료의 성질을 실험 근거로 깊이 있게 설명하고 작품과 연결한다.' } } };
  const tasks = [
    { id: 't-demo-1', unitId: 'u-demo-1', owner: DEMO_ME.id, title: '재료 실험 기록과 추상 조형물', kind: '총괄평가', criteria: ['A', 'C'], grades: [1], start: '2027-04-12', end: '2027-04-23', shared: [], tsc,
      brief: { overview: '여러 재료를 실험해 발견한 성질을 살려 추상 조형물을 만듭니다.', role: '신진 예술가', audience: '학교 구성원', product: '조형물 1점과 실험 기록지' } },
    { id: 't-demo-2', unitId: 'u-demo-1', owner: DEMO_ME.id, title: '재료 물성 사전 (형성)', kind: '형성평가', criteria: ['A'], grades: [1], start: '2027-03-22', end: '2027-03-26', shared: [], brief: {}, tsc: {} },
    { id: 't-demo-3', unitId: 'u-demo-3', owner: 'demo-other', title: '(예시) 주장하는 글쓰기', kind: '총괄평가', criteria: ['C', 'D'], grades: [1], start: '2027-10-18', end: '2027-10-29', shared: [], brief: {}, tsc: {} },
  ];
  const scores = [];
  roster.filter((r) => r.grade === 1).forEach((r, i) => {
    scores.push({ task: 't-demo-2', student: r.email, criterion: 'A', score: 3 + (i % 4), note: '' });
    if (i % 3 !== 2) { scores.push({ task: 't-demo-1', student: r.email, criterion: 'A', score: 4 + (i % 5), note: '' }); scores.push({ task: 't-demo-1', student: r.email, criterion: 'C', score: 3 + (i % 5), note: '' }); }
  });
  return { roster, tasks, scores, finals: [], comments: [], homerooms: [{ teacher: DEMO_ME.id, year: 2027, grade: 1, cls: '1' }], std: [], samples: [], stdScores: [] };
}
const load = () => JSON.parse(localStorage.getItem(KEY) || 'null') ?? seed();
const save = (s) => localStorage.setItem(KEY, JSON.stringify(s));
const uid = () => 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const TEACHERS = [{ id: DEMO_ME.id, name: '예시교사 미술' }, { id: 'demo-other', name: '예시교사 국어' }, { id: 'demo-t3', name: '예시교사 과학' }];
async function units() { return (await api.units()); }
async function unitOf(id) { return (await units()).find((u) => u.id === id); }
async function taskJson(t) {
  const u = await unitOf(t.unitId) || {};
  return { ...t, semester: Number(t.semester) || semOfDate(t.start) || null, unitTitle: u.title, subject: u.subject, unitGrade: u.grade, year: u.year, ownerName: u.ownerName, mine: t.owner === DEMO_ME.id, canScore: t.owner === DEMO_ME.id || t.shared.includes(DEMO_ME.id) };
}
const inClass = (s, g, c) => s.roster.filter((r) => r.grade === Number(g) && r.cls === String(c)).map((r) => r.email);

const demo = {
  async tasks(year) { const s = load(), out = []; for (const t of s.tasks) { const j = await taskJson(t); if (Number(j.year) === Number(year)) out.push(j); } return out.sort((a, b) => String(a.start).localeCompare(String(b.start))); },
  async task(id) { const t = load().tasks.find((x) => x.id === id); if (!t) throw new Error('평가 과제를 찾지 못했습니다'); return taskJson(t); },
  async saveTask(t) {
    const u = await unitOf(t.unitId); if (!u?.mine) throw new Error('내 단원에만 평가 과제를 만들 수 있습니다');
    if (!String(t.title || '').trim()) throw new Error('과제 제목을 적어 주세요');
    if (!t.criteria?.length) throw new Error('평가 기준을 하나 이상 골라 주세요');
    const s = load(), row = { id: t.id || uid(), unitId: t.unitId, owner: DEMO_ME.id, title: t.title.trim(), kind: t.kind, criteria: [...t.criteria].sort(), grades: t.grades || [],
      start: t.start || '', end: t.end || t.start || '', semester: [1, 2].includes(Number(t.semester)) ? Number(t.semester) : semOfDate(t.start), shared: t.shared || [], brief: t.brief || {}, tsc: t.tsc || {} };
    const i = s.tasks.findIndex((x) => x.id === row.id);
    if (i >= 0) { if (s.tasks[i].owner !== DEMO_ME.id) throw new Error('내가 만든 과제만 고칠 수 있습니다'); s.tasks[i] = row; } else s.tasks.push(row);
    save(s); return row.id;
  },
  async deleteTask(id) { const s = load(); s.tasks = s.tasks.filter((t) => !(t.id === id && t.owner === DEMO_ME.id)); s.scores = s.scores.filter((x) => x.task !== id); save(s); },
  async teachers() { return TEACHERS; },
  async classes() { const s = load(); return [...new Map(s.roster.map((r) => [`${r.grade}-${r.cls}`, { grade: r.grade, cls: r.cls }])).values()]; },
  async roster(year, g, c) { return load().roster.filter((r) => r.grade === Number(g) && r.cls === String(c)).map(({ email, code, name, num }) => ({ email, code, name, num })); },
  async scores(taskId, g, c) { const s = load(), who = inClass(s, g, c); return s.scores.filter((x) => x.task === taskId && who.includes(x.student)).map(({ student, criterion, score, note }) => ({ student, criterion, score, note })); },
  async saveScores(taskId, rows) {
    const s = load(), t = s.tasks.find((x) => x.id === taskId);
    if (!t || !(t.owner === DEMO_ME.id || t.shared.includes(DEMO_ME.id))) throw new Error('이 과제의 점수를 입력할 수 없습니다');
    for (const r of rows) {
      if (!t.criteria.includes(r.criterion)) continue;
      s.scores = s.scores.filter((x) => !(x.task === taskId && x.student === r.student && x.criterion === r.criterion));
      if (r.score !== '' && r.score != null) s.scores.push({ task: taskId, student: r.student, criterion: r.criterion, score: Number(r.score), note: r.note || '' });
    }
    save(s); return rows.length;
  },
  async sheet(year, subject, g, c) {
    const s = load(), who = inClass(s, g, c), tasks = [];
    for (const t of s.tasks) { const j = await taskJson(t); if (Number(j.year) === Number(year) && j.subject === subject && t.grades.includes(Number(g))) tasks.push(j); }
    tasks.sort((a, b) => String(a.start).localeCompare(String(b.start)));
    const ids = tasks.map((t) => t.id);
    return { students: await demo.roster(year, g, c), tasks: tasks.map(({ id, title, kind, criteria, start, end, semester, unitTitle }) => ({ id, title, kind, criteria, start, end, semester, unitTitle })),
      scores: s.scores.filter((x) => ids.includes(x.task) && who.includes(x.student)),
      finals: s.finals.filter((f) => f.year === Number(year) && f.subject === subject && who.includes(f.student)).map((f) => ({ ...f, semester: f.semester ?? 0 })),
      comments: s.comments.filter((x) => x.year === Number(year) && x.subject === subject && who.includes(x.student)).map((x) => ({ ...x, semester: x.semester ?? 0 })), canEdit: true };
  },
  async saveFinals(year, semester, subject, rows) {
    const s = load(), sem = Number(semester) || 0;
    for (const r of rows) {
      s.finals = s.finals.filter((f) => !(f.year === Number(year) && (f.semester ?? 0) === sem && f.subject === subject && f.student === r.student && f.criterion === r.criterion));
      if (r.level !== '' && r.level != null) s.finals.push({ year: Number(year), semester: sem, subject, student: r.student, criterion: r.criterion, level: Number(r.level) });
    }
    save(s); return rows.length;
  },
  async saveComment(year, semester, subject, student, comment) {
    const s = load(), sem = Number(semester) || 0; s.comments = s.comments.filter((x) => !(x.year === Number(year) && (x.semester ?? 0) === sem && x.subject === subject && x.student === student));
    s.comments.push({ year: Number(year), semester: sem, subject, student, comment }); save(s);
  },  async classReport(year, g, c) {
    const s = load(), who = inClass(s, g, c);
    if (!s.homerooms.some((h) => h.teacher === DEMO_ME.id && h.year === Number(year) && h.grade === Number(g) && h.cls === String(c))) throw new Error('종합 성적표는 그 반 담임 선생님과 관리자만 볼 수 있습니다');
    return { students: await demo.roster(year, g, c), finals: s.finals.filter((f) => f.year === Number(year) && who.includes(f.student)).map((f) => ({ ...f, semester: f.semester ?? 0 })),
      comments: s.comments.filter((x) => x.year === Number(year) && who.includes(x.student)).map((x) => ({ ...x, semester: x.semester ?? 0 })) };
  },
  async myHomerooms(year) { return load().homerooms.filter((h) => h.teacher === DEMO_ME.id && h.year === Number(year)).map(({ grade, cls }) => ({ grade, cls })); },
  async homerooms(year) { return load().homerooms.filter((x) => x.year === Number(year)).map((x) => ({ ...x, name: TEACHERS.find((t) => t.id === x.teacher)?.name || '' })); },
  async setHomeroom(teacher, year, g, c, on) { const s = load(); s.homerooms = s.homerooms.filter((x) => !(x.teacher === teacher && x.year === Number(year) && x.grade === Number(g) && x.cls === String(c))); if (on) s.homerooms.push({ teacher, year: Number(year), grade: Number(g), cls: String(c) }); save(s); },
  async stdList() {
    const s = load(), out = [];
    for (const x of s.std) { const t = s.tasks.find((k) => k.id === x.taskId); const j = t ? await taskJson(t) : {}; out.push({ ...x, taskTitle: j.title || '', subject: j.subject || '', mine: true, samples: s.samples.filter((m) => m.sessionId === x.id).length }); }
    return out;
  },
  async std(id) {
    const s = load(), x = s.std.find((k) => k.id === id); if (!x) throw new Error('표준화 회의를 찾지 못했습니다');
    return { ...x, canEdit: true, me: DEMO_ME.id, participants: TEACHERS.filter((t) => x.participants.includes(t.id)),
      samples: s.samples.filter((m) => m.sessionId === id).map((m) => ({ ...m, scores: s.stdScores.filter((c) => c.sample === m.id).map((c) => ({ ...c, name: TEACHERS.find((t) => t.id === c.teacher)?.name || '' })) })) };
  },
  async saveStd(x) {
    const s = load(), row = { id: x.id || uid(), taskId: x.taskId || '', title: x.title || '', criterion: x.criterion || 'A', date: x.date || '', status: x.status || 'planned', summary: x.summary || '',
      participants: [...new Set([...(x.participants || []), DEMO_ME.id])] };
    const i = s.std.findIndex((k) => k.id === row.id); if (i >= 0) s.std[i] = row; else s.std.push(row); save(s); return row.id;
  },
  async deleteStd(id) { const s = load(); s.std = s.std.filter((k) => k.id !== id); s.samples = s.samples.filter((m) => m.sessionId !== id); save(s); },
  async saveSample(x) {
    if (x.link && !/^https:\/\//.test(x.link)) throw new Error('링크는 https:// 로 시작해야 합니다');
    const s = load(), row = { id: x.id || uid(), sessionId: x.sessionId, label: x.label || '', note: x.note || '', link: x.link || '', agreed: x.agreed === '' || x.agreed == null ? null : Number(x.agreed) };
    const i = s.samples.findIndex((k) => k.id === row.id); if (i >= 0) s.samples[i] = { ...s.samples[i], ...row }; else s.samples.push(row); save(s); return row.id;
  },
  async deleteSample(id) { const s = load(); s.samples = s.samples.filter((m) => m.id !== id); s.stdScores = s.stdScores.filter((c) => c.sample !== id); save(s); },
  async saveStdScore(sample, score, rationale) {
    const s = load(); s.stdScores = s.stdScores.filter((c) => !(c.sample === sample && c.teacher === DEMO_ME.id));
    if (score !== '' && score != null) s.stdScores.push({ sample, teacher: DEMO_ME.id, score: Number(score), rationale: rationale || '' });
    // 연습 모드: 다른 선생님 채점도 하나 흉내 낸다 (일치 정도를 보여 주려고)
    if (!s.stdScores.some((c) => c.sample === sample && c.teacher === 'demo-other') && score !== '') s.stdScores.push({ sample, teacher: 'demo-other', score: Math.max(0, Math.min(8, Number(score) + (sample.length % 3) - 1)), rationale: '(예시) 근거 서술이 조금 부족함' });
    save(s);
  },
};

// ───────── 실제 서버 ─────────
const real = {
  tasks: (year) => rpc('at_tasks', { p_year: Number(year) }),
  task: (id) => rpc('at_task', { p_id: id }),
  saveTask: (t) => rpc('at_task_save', { p_task: t }),
  deleteTask: (id) => rpc('at_task_delete', { p_id: id }),
  teachers: () => rpc('at_teachers'),
  classes: () => rpc('at_classes'),
  roster: (year, g, c) => rpc('at_roster', { p_year: Number(year), p_grade: Number(g), p_cls: String(c) }),
  scores: (taskId, g, c) => rpc('at_scores', { p_task: taskId, p_grade: Number(g), p_cls: String(c) }),
  saveScores: (taskId, rows) => rpc('at_scores_save', { p_task: taskId, p_rows: rows }),
  sheet: (year, subject, g, c) => rpc('at_subject_sheet', { p_year: Number(year), p_subject: subject, p_grade: Number(g), p_cls: String(c) }),
  saveFinals: (year, semester, subject, rows) => rpc('at_finals_save', { p_year: Number(year), p_semester: Number(semester) || 0, p_subject: subject, p_rows: rows }),
  saveComment: (year, semester, subject, student, comment) => rpc('at_comment_save', { p_year: Number(year), p_semester: Number(semester) || 0, p_subject: subject, p_student: student, p_comment: comment }),
  classReport: (year, g, c) => rpc('at_class_report', { p_year: Number(year), p_grade: Number(g), p_cls: String(c) }),
  myHomerooms: (year) => rpc('at_my_homerooms', { p_year: Number(year) }),
  homerooms: (year) => rpc('at_homerooms', { p_year: Number(year) }),
  setHomeroom: (teacher, year, g, c, on) => rpc('at_homeroom_set', { p_teacher: teacher, p_year: Number(year), p_grade: Number(g), p_cls: String(c), p_on: on }),
  stdList: (year) => rpc('at_std_list', { p_year: Number(year) }),
  std: (id) => rpc('at_std', { p_id: id }),
  saveStd: (s) => rpc('at_std_save', { p_s: s }),
  deleteStd: (id) => rpc('at_std_delete', { p_id: id }),
  saveSample: (x) => rpc('at_std_sample_save', { p_x: x }),
  deleteSample: (id) => rpc('at_std_sample_delete', { p_id: id }),
  saveStdScore: (sample, score, rationale) => rpc('at_std_score_save', { p_sample: sample, p_score: score === '' ? null : Number(score), p_rationale: rationale || '' }),
};

export const assess = DEMO ? demo : real;
export const resetAssessDemo = () => localStorage.removeItem(KEY);
