// ─────────────────────────────────────────────────────────────
// 유닛 플래너의 모든 칸을 정의하는 곳 (여기 한 곳만 고치면 된다)
//   화면(planner.js), 작성 현황, 빈 단원 만들기, 필수 칸 검사, AI 자동 채우기가 모두 이 목록을 읽는다.
//
//   칸 하나 = { key, label, type, … }
//     type    : text(한 줄) · textarea(여러 줄) · number · select(하나 고르기) · multi(여러 개 고르기)
//               objectives(IB 목표 고르기) · atl(ATL 기능 지표) · flows(차시별 수업 흐름)
//     required: 꼭 채워야 하는 칸 (* 표시)
//     save    : 이 칸이 비어 있으면 저장하지 못한다 (단원 제목 · 과목만)
//     options : select · multi 의 고를 거리. 함수면 지금 단원(u)을 보고 정한다
//     ai      : 이 칸을 AI 가 채워도 되면 AI 에게 줄 한 줄 설명. 없으면 AI 는 이 칸을 건드리지 않는다
//     redraw  : 바뀌면 화면을 다시 그린다 (다른 칸의 고를 거리가 바뀔 때)
//     clears  : 바뀌면 함께 비울 칸
//     ph      : 칸 안의 흐린 안내 글
//     wide    : 줄 전체를 쓴다
// ─────────────────────────────────────────────────────────────
import { SCHOOL, relatedFor, objectivesFor, globalContexts, examplesFor } from './school.js';

export const SECTIONS = [
  {
    key: 'summary', label: '단원 요약', title: '단원 요약',
    groups: [
      { title: '단원 기본 정보', fields: [
        { key: 'title', label: '단원 제목', type: 'text', required: true, save: true, wide: true },
        { key: 'year', label: '학년도', type: 'select', num: true, required: true, default: SCHOOL.currentYear, options: () => SCHOOL.years.map((y) => ({ value: y, label: y + '학년도' })) },
        { key: 'subject', label: '과목', type: 'select', required: true, save: true, redraw: true, clears: ['relatedConcepts', 'objectives'], options: () => SCHOOL.subjects, empty: '과목을 고르세요' },
        { key: 'grade', label: '학년', type: 'select', default: SCHOOL.grades[0], redraw: true, clears: ['objectives'], options: () => SCHOOL.grades },
        { key: 'visibility', label: '공개 범위', type: 'select', default: 'published', options: () => [{ value: 'published', label: '학교에 공개' }, { value: 'draft', label: '나만 보기 (임시 저장)' }] },
        { key: 'teachers', label: '함께 가르치는 선생님', type: 'text', ph: '예: 김하늘, 박누리 (쉼표로 나눠 적기)', wide: true },
      ] },
      { title: '일정 및 차시', fields: [
        { key: 'startMonth', label: '시작 월', type: 'select', num: true, required: true, default: 3, options: () => SCHOOL.months.map((m) => ({ value: m, label: m + '월' })) },
        { key: 'startWeek', label: '시작 주차', type: 'select', num: true, required: true, default: 1, options: () => SCHOOL.weeks.map((w) => ({ value: w, label: w + '주차' })) },
        { key: 'durationWeeks', label: '기간', type: 'select', num: true, required: true, default: 4, options: () => SCHOOL.durations.map((d) => ({ value: d, label: d + '주' })) },
        { key: 'periods', label: '차시', type: 'number', ph: '예: 12' },
      ] },
      { title: '단원 설명', fields: [
        { key: 'description', label: '단원 설명', type: 'textarea', wide: true, ph: '이 단원에서 다룰 주제, 학습 상황, 수업의 큰 방향',
          ai: '이 단원에서 다룰 주제, 학습 상황, 수업의 큰 방향을 3~5문장으로' },
      ] },
    ],
  },
  {
    key: 'inquiry', label: '탐구', title: '탐구: 단원의 목적 설정하기',
    groups: [
      { title: '개념과 맥락', fields: [
        { key: 'keyConcept', label: '핵심 개념', type: 'select', required: true, options: () => SCHOOL.keyConcepts, empty: '핵심 개념을 고르세요',
          ai: 'MYP 핵심 개념 하나 (고를 거리 중에서)' },
        { key: 'relatedConcepts', label: '관련 개념', type: 'multi', options: (u) => relatedFor(u.subject), needs: '과목을 먼저 고르세요',
          ai: '이 과목의 MYP 관련 개념 2~3개 (고를 거리 중에서)' },
        { key: 'globalContext', label: '세계적 맥락', type: 'select', required: true, redraw: true, clears: ['globalExamples'], options: () => globalContexts(), empty: '세계적 맥락을 고르세요',
          ai: 'MYP 세계적 맥락 하나 (고를 거리 중에서)' },
        { key: 'globalExamples', label: '탐구 예시', type: 'multi', options: (u) => examplesFor(u.globalContext), needs: '세계적 맥락을 먼저 고르세요' },
      ] },
      { title: '탐구 진술과 질문', fields: [
        { key: 'soi', label: '탐구 진술(SOI)', type: 'textarea', required: true, wide: true,
          ai: '핵심 개념 · 관련 개념 · 세계적 맥락을 잇는 탐구 진술 한 문장' },
        { key: 'qFactual', label: '사실적 질문', type: 'textarea', ai: '사실적 탐구 질문 2개 (줄바꿈으로 나눔)' },
        { key: 'qConceptual', label: '개념적 질문', type: 'textarea', ai: '개념적 탐구 질문 2개 (줄바꿈으로 나눔)' },
        { key: 'qDebatable', label: '논쟁적 질문', type: 'textarea', ai: '논쟁적 탐구 질문 1~2개 (줄바꿈으로 나눔)' },
      ] },
      { title: '목표와 총괄평가', fields: [
        { key: 'objectives', label: '목표', type: 'objectives', ai: '이 단원에서 평가할 목표 기준의 글자(A~D) 1~3개 (고를 거리 중에서)' },
        { key: 'summativeTitle', label: '총괄평가 주제', type: 'text', wide: true, ph: '예: 문화 소개 발표', ai: '총괄평가 과제의 짧은 제목' },
        { key: 'summativeOutline', label: '평가 기준을 포함한 총괄평가 개요', type: 'textarea', wide: true, ph: 'GRASPS 또는 과제 상황, 학생 역할, 산출물, 적용 평가 기준',
          ai: 'GRASPS(목표 · 역할 · 대상 · 상황 · 산출물 · 기준) 형식의 총괄평가 개요' },
        { key: 'summativeRelation', label: '총괄평가와 탐구 진술의 관계', type: 'textarea', wide: true, ai: '이 평가가 탐구 진술의 이해를 어떻게 보여 주는지 2~3문장' },
      ] },
      { title: 'ATL', fields: [
        { key: 'atl', label: '학습접근방법(ATL) 기능 지표', type: 'atl', wide: true },
      ] },
    ],
  },
  {
    key: 'action', label: '행동', title: '행동: 탐구를 통한 학습 및 교수',
    groups: [
      { title: '내용', fields: [
        { key: 'content', label: '교과 성취 기준 및 학습 내용', type: 'textarea', wide: true, ph: '성취 기준, 핵심 지식, 어휘, 기능',
          ai: '연결된 자료에 있는 성취 기준과 핵심 지식 · 기능을 목록으로' },
        { key: 'serviceMemo', label: '봉사 활동 아이디어 (활동으로서의 봉사)', type: 'textarea', wide: true, ai: '이 단원과 이을 수 있는 봉사 활동 아이디어 1~2개' },
      ] },
      { title: '차시별 수업 흐름', fields: [
        { key: 'flows', label: '수업 흐름', type: 'flows', wide: true, ai: '차시 범위(예: 1~2차시)와 그 차시의 탐구 질문 · 학습 활동 · 교수 전략 · ATL 활동을 담은 흐름 4~6개' },
      ] },
      { title: '형성평가 · 성찰과 차별화', fields: [
        { key: 'formative', label: '형성평가 · 성찰 및 피드백', type: 'textarea', wide: true, ph: '형성평가 · 성찰 활동의 내용, 시기, 피드백 방법 (점수는 매기지 않음. 점수 · TSC 는 총괄평가 과제에만)',
          ai: '단원 중의 형성평가 · 학생 성찰 활동과 피드백 방법 (시기와 함께, 점수 없이)' },
        { key: 'differentiation', label: '차별화', type: 'textarea', wide: true, ai: '지원이 필요한 학생과 확장이 필요한 학생을 위한 내용 · 과정 · 결과물 조정' },
      ] },
      { title: '참고자료 및 자원', fields: [
        { key: 'resources', label: '수업 자료, 도구, 링크, 참고문헌', type: 'textarea', wide: true, ai: '연결된 자료 이름을 포함한 수업 자료 · 도구 목록' },
      ] },
    ],
  },
  {
    key: 'reflection', label: '성찰', title: '성찰: 탐구에 대한 계획, 과정 및 영향 고려하기',
    groups: [
      { title: '단원 교수 전', fields: [{ key: 'reflBefore', label: '교수 전 고려할 점', type: 'textarea', wide: true,
        ph: '학생의 선지식, 흥미, 교과 간 연계, 학습자상 개발 기회', ai: '교수 전에 고려할 학생의 선지식 · 흥미 · 교과 간 연계 (학생 개인 이야기 없이)' }] },
      { title: '단원 교수 중', fields: [{ key: 'reflDuring', label: '교수 중 조정 및 관찰', type: 'textarea', wide: true, ph: '수업을 하면서 선생님이 적습니다' }] },
      { title: '단원 교수 후', fields: [{ key: 'reflAfter', label: '교수 후 성찰', type: 'textarea', wide: true, ph: '수업을 마친 뒤 선생님이 적습니다' }] },
    ],
  },
];

// ── 목록에서 바로 꺼내 쓰는 도우미 ──
export const FIELDS = SECTIONS.flatMap((s) => s.groups.flatMap((g) => g.fields.map((f) => ({ ...f, section: s.key, group: g.title }))));
export const FIELD = Object.fromEntries(FIELDS.map((f) => [f.key, f]));
const ARRAYS = new Set(['multi', 'objectives', 'atl', 'flows']);

// 빈 단원 (칸마다 기본값)
export function blankUnit() {
  const u = { id: '', ai: {} };
  for (const f of FIELDS) u[f.key] = f.type === 'flows' ? [{ range: '', text: '' }] : ARRAYS.has(f.type) ? [] : (f.default ?? '');
  return u;
}
// 예전에 저장한 단원에 새로 생긴 칸이 없으면 기본값을 채운다
export function normalize(raw) { const u = { ...blankUnit(), ...raw }; u.ai = u.ai || {}; return u; }

// 칸이 채워졌는가
export function filled(u, f) {
  const v = u[f.key];
  if (f.type === 'flows') return (v || []).some((x) => String(x.text || '').trim());
  if (Array.isArray(v)) return v.length > 0;
  return String(v ?? '').trim() !== '';
}
// 작성 현황: empty(작성 전) · progress(작성 중) · complete(작성 완료)
export function statusOf(u, fields) {
  const n = fields.filter((f) => filled(u, f)).length;
  return n === 0 ? 'empty' : n === fields.length ? 'complete' : 'progress';
}
export const sectionStatus = (u, s) => statusOf(u, s.groups.flatMap((g) => g.fields));
export const STATUS_LABEL = { empty: '작성 전', progress: '작성 중', complete: '작성 완료' };

// 저장을 막는 빈 칸 (save) · 아직 비어 있는 * 칸 (required)
export const missingRequired = (u) => FIELDS.filter((f) => f.save && !filled(u, f)).map((f) => f.label);
export const missingStarred = (u) => FIELDS.filter((f) => f.required && !f.save && !filled(u, f)).map((f) => f.label);

// 고를 거리 → [{ value, label }]
export function optionsOf(f, u) {
  const list = typeof f.options === 'function' ? f.options(u) : f.options || [];
  return list.map((o) => (typeof o === 'object' ? o : { value: o, label: o }));
}

// ── AI 자동 채우기에 보내는 칸 설명 ──
//   scope: 'section' 이면 그 단계만, 'all' 이면 전체. onlyEmpty 면 빈 칸만
export function aiFields(u, { section, onlyEmpty = true } = {}) {
  return FIELDS.filter((f) => f.ai && (!section || f.section === section) && (!onlyEmpty || !filled(u, f))).map((f) => {
    const d = { key: f.key, label: f.label, type: f.type, hint: f.ai };
    if (f.type === 'select' || f.type === 'multi') d.options = optionsOf(f, u).map((o) => String(o.value));
    if (f.type === 'objectives') d.options = objectivesFor(u).map((o) => o.code);
    return d;
  }).filter((d) => !d.options || d.options.length);
}

// AI 가 돌려준 값을 칸 모양에 맞게 고친다. 고를 거리에 없는 값은 버린다. 맞지 않으면 undefined
export function cleanAiValue(f, u, v) {
  if (v == null) return undefined;
  if (f.type === 'flows') {
    if (!Array.isArray(v)) return undefined;
    const rows = v.map((x) => ({ range: String(x?.range ?? '').slice(0, 40), text: String(x?.text ?? '').slice(0, 2000) })).filter((x) => x.text.trim());
    return rows.length ? rows.slice(0, 12) : undefined;
  }
  if (f.type === 'multi' || f.type === 'objectives') {
    const ok = new Set(f.type === 'objectives' ? objectivesFor(u).map((o) => o.code) : optionsOf(f, u).map((o) => String(o.value)));
    const arr = (Array.isArray(v) ? v : String(v).split(/[,\n]/)).map((x) => String(x).trim()).filter((x) => ok.has(x));
    return arr.length ? [...new Set(arr)] : undefined;
  }
  if (f.type === 'select') {
    const s = String(v).trim();
    return optionsOf(f, u).some((o) => String(o.value) === s) ? s : undefined;
  }
  const s = (Array.isArray(v) ? v.join('\n') : String(v)).trim();
  return s ? s.slice(0, 4000) : undefined;
}

// AI 에게 함께 알려 줄 단원 기본 정보 (학생 정보는 플래너에 없다)
export const unitBrief = (u) => ({ title: u.title, subject: u.subject, grade: u.grade, periods: u.periods, durationWeeks: u.durationWeeks,
  keyConcept: u.keyConcept, globalContext: u.globalContext, soi: u.soi });
