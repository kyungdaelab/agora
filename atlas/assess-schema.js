// ─────────────────────────────────────────────────────────────
// 평가 · 성적에 쓰는 정의를 한곳에 모은 곳
//   과제 설명서의 칸(BRIEF), TSC 를 만드는 IB 단계 기술어, 최종 등급(1~7) 경계, 학년 이름 바꾸기.
//   화면(tasks.js · scores.js · reports.js …)과 AI 자동 채우기가 모두 이 파일을 읽는다.
// ─────────────────────────────────────────────────────────────
import { SCHOOL, objectivesFor } from './school.js';

export const KINDS = ['총괄평가', '형성평가', '수행평가', '성찰'];
export const CRITERIA = ['A', 'B', 'C', 'D'];
export const BANDS = ['1-2', '3-4', '5-6', '7-8'];

// 과제 설명서 칸 (학생에게 나눠 주는 글). ai 가 있으면 AI 가 단원 플래너 내용을 이어받아 초안을 쓸 수 있다
export const BRIEF = [
  { key: 'overview', label: '과제 개요', ai: '이 평가 과제가 무엇인지 학생에게 설명하는 2~3문장' },
  { key: 'goal', label: '목표 (Goal)', ai: '학생이 이 과제에서 이루어야 할 목표 한두 문장' },
  { key: 'role', label: '학생의 역할 (Role)', ai: '학생이 맡는 실제 세계의 역할 (예: 큐레이터, 기자)' },
  { key: 'audience', label: '대상 (Audience)', ai: '결과물을 보거나 듣는 대상' },
  { key: 'situation', label: '상황 (Situation)', ai: '과제가 놓인 실제 상황 설명 2~3문장' },
  { key: 'product', label: '결과물 (Product)', ai: '학생이 만들어 낼 결과물과 분량 · 형식' },
  { key: 'procedure', label: '수행 절차', ai: '학생이 따라갈 단계 3~6개 (줄바꿈으로 나눔)' },
  { key: 'submission', label: '제출 방법 · 기한', ai: '제출 방법과 기한 안내 (날짜는 과제 기간을 따름)' },
  { key: 'resources', label: '활용 자료', ai: '학생이 쓸 수 있는 자료 · 도구' },
  { key: 'notes', label: '유의 사항 (학업 윤리 등)', ai: '학업 윤리 · 출처 표기 · 안전 등 유의 사항' },
];

// '직접 만들기' 형식을 처음 고를 때 들어가는 항목 (선생님이 이름을 바꾸고 더하고 뺄 수 있다). from: GRASPS 칸에서 내용을 옮겨 올 칸
export const CUSTOM_START = [
  { title: '과제 개요', from: 'overview' }, { title: '수행 내용', from: 'procedure' }, { title: '결과물', from: 'product' },
  { title: '제출 방법 · 기한', from: 'submission' }, { title: '유의 사항', from: 'notes' },
];

// 점수 · TSC · 성적은 총괄평가에만 (형성평가 · 성찰은 유닛 플래너에 적는다)
export const isSummative = (t) => (t?.kind || '총괄평가') === '총괄평가';

// 학년 이름 ↔ 숫자 ('1학년 / MYP 2' ↔ 1)
export const gradeNum = (label) => Number(String(label || '').match(/^(\d)/)?.[1] || 0);
export const gradeLabel = (n) => SCHOOL.grades.find((g) => gradeNum(g) === Number(n)) || `${n}학년`;
export const classLabel = (g, c) => `${g}학년 ${c}반`;

// 기준 이름 (과목 · 학년의 IB 목표에서)
export function criterionTitle(subject, grade, c) {
  const o = objectivesFor({ subject, grade }).find((x) => x.code === c);
  return o ? o.title : '';
}
// 기준의 세부 항목(i, ii …)과 단계별 기술어: [{ strand: 'i', bands: { '1-2': '…', … } }]
export function strandsFor(subject, grade, c) {
  const lv = ((window.REF?.levels || {})[subject] || {})[SCHOOL.gradeObjectiveYear[grade]] || {};
  return Object.entries(lv[c] || {}).map(([strand, bands]) => ({ strand, bands }));
}

// 기준 점수 합(0~32) → MYP 최종 등급 1~7 (IB 일반 경계)
const BOUNDS = [[1, 5, 1], [6, 9, 2], [10, 14, 3], [15, 18, 4], [19, 23, 5], [24, 27, 6], [28, 32, 7]];
export function ibGrade(levels) {
  const vals = CRITERIA.map((c) => levels[c]).filter((v) => v !== '' && v != null).map(Number);
  if (vals.length < 4) return { sum: vals.reduce((a, b) => a + b, 0), grade: '', partial: vals.length > 0 };
  const sum = vals.reduce((a, b) => a + b, 0);
  return { sum, grade: (BOUNDS.find(([lo, hi]) => sum >= lo && sum <= hi) || [0, 0, sum === 0 ? '' : 1])[2] };
}

// 최종 단계 추천: 같은 기준의 과제 점수 중 가장 최근 두 번(날짜순)의 평균을 반올림. 선생님이 고친다 (IB 는 최종 판단을 교사에게 맡김)
export function suggestLevel(scores) {
  const v = scores.filter((x) => x !== '' && x != null).map(Number);
  if (!v.length) return '';
  const last = v.slice(-2);
  return Math.round(last.reduce((a, b) => a + b, 0) / last.length);
}

// 점수 색 (읽기 쉽게: 낮음 · 중간 · 높음)
export const levelTone = (v) => (v === '' || v == null ? '' : v <= 2 ? 't1' : v <= 4 ? 't2' : v <= 6 ? 't3' : 't4');

// 날짜 도우미
export const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const fmtDay = (s) => { if (!s) return ''; const d = new Date(s + 'T00:00:00'); return `${d.getMonth() + 1}/${d.getDate()}`; };

// ── 학기 ── 1 = 1학기(3~8월), 2 = 2학기(9~2월), 0 = 학년 종합(1년 전체)
export const SEMS = [[1, '1학기'], [2, '2학기'], [0, '학년 종합']];
export const semLabel = (s) => (SEMS.find(([k]) => k === Number(s)) || [0, '학년 종합'])[1];
export const semOfDate = (s) => { if (!s) return null; const m = Number(String(s).slice(5, 7)); return m >= 3 && m <= 8 ? 1 : 2; };
export const taskSem = (t) => Number(t?.semester) || semOfDate(t?.start) || 0;
// 화면마다 같은 학기를 기억한다 (처음에는 오늘 날짜의 학기)
export const curSem = (allowAll = true) => { const v = sessionStorage.getItem('at_sem'); const n = v == null ? semOfDate(ymd(new Date())) : Number(v); return !allowAll && n === 0 ? 0 : n; };
export const setSem = (v) => sessionStorage.setItem('at_sem', String(v));
// ── 과제별 TSC 세부 항목 ── IB 항목(i, ii …) 중 이 과제에서 뺄 것과 선생님이 더한 항목(iii, iv …)
//   저장 모양: tsc[기준] = { i: { '1-2': '…' }, …, _hidden: ['i'], _custom: [{ key: 'iii', label: '재료 실험 기록' }] }  ('_' 로 시작하면 설정)
const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'];
export function taskStrands(subject, grade, c, tscC = {}, { withHidden = false } = {}) {
  const hidden = tscC?._hidden || [];
  const ib = strandsFor(subject, grade, c).map((s) => ({ ...s, custom: false, hidden: hidden.includes(s.strand), label: '' }));
  const cu = (tscC?._custom || []).map((x) => ({ strand: x.key, bands: {}, custom: true, hidden: false, label: x.label || '' }));
  const all = [...ib, ...cu];
  return withHidden ? all : all.filter((s) => !s.hidden);
}
export function nextStrandKey(subject, grade, c, tscC = {}) {
  const used = new Set(taskStrands(subject, grade, c, tscC, { withHidden: true }).map((s) => s.strand));
  return ROMAN.find((r) => !used.has(r)) || 'x' + used.size;
}
// 세부 항목의 이름 (예: "B-iii 재료 실험 기록")
export const strandName = (c, s) => `${c}-${s.strand}${s.label ? ' ' + s.label : ''}`;