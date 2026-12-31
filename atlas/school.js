// 학교 설정값. 학년도 · 과목 · 학년이 바뀌면 여기만 고친다.
export const SCHOOL = {
  years: [2027, 2026, 2025],
  currentYear: 2027,
  grades: ['1학년 / MYP 2', '2학년 / MYP 3', '3학년 / MYP 4'],
  // 학년 → IB 목표(Objectives) 연차 (ib-ref.js 의 objectives 열쇠와 같아야 한다)
  gradeObjectiveYear: { '1학년 / MYP 2': '1년차', '2학년 / MYP 3': '3년차', '3학년 / MYP 4': '3년차' },
  subjects: [
    '언어와 문학 / 국어', '개인과 사회 / 도덕', '개인과 사회 / 사회', '개인과 사회 / 역사',
    '수학 / 수학', '과학 / 과학', '디자인 / 기술·가정', '디자인 / 정보',
    '체육과 보건 / 체육', '예술 / 음악', '예술 / 미술', '언어습득 / 영어',
  ],
  months: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2],
  weeks: [1, 2, 3, 4],
  durations: Array.from({ length: 19 }, (_, i) => i + 2),
  keyConcepts: ['미학', '변화', '의사소통', '공동체', '연결', '창의성', '문화', '개발', '형식',
    '세계적 상호작용', '정체성', '논리', '관점', '관계', '시스템', '시간, 장소, 공간'],
};
export const subjectGroup = (s) => String(s || '').split(' / ')[0];

// IB 참조 자료(원본 사이트에서 옮긴 것). ib-ref.js 가 window.REF 로 내놓는다
const REF = () => window.REF || {};
export const relatedFor = (subject) => { const v = (REF().relatedConcepts || {})[subject]; return !v ? [] : Array.isArray(v) ? v : String(v).split('.').map((s) => s.trim()).filter(Boolean); };
export const objectivesFor = (u) => ((REF().objectives || {})[u.subject] || {})[SCHOOL.gradeObjectiveYear[u.grade]] || [];
export const globalContexts = () => Object.keys(REF().globalContexts || {});
export const examplesFor = (gc) => (REF().globalContexts || {})[gc] || [];
export const atlCategories = () => REF().atlCategories || [];
export const atlIndicators = (cluster) => (REF().atlIndicators || {})[cluster] || [];

// 학년 종합 성적을 교과군 하나로 내는 교과군 (그 교과군의 과목 선생님들이 협의해서 정한다)
//   과목이 둘 이상인 교과군 모두: 개인과 사회(도덕 · 사회 · 역사), 디자인(기술·가정 · 정보), 예술(음악 · 미술)
//   서버 db/0008_joint_group.sql 의 at_joint_groups() 와 같게 둔다 (과목 목록을 바꾸면 그쪽도 고친다)
export const JOINT_GROUPS = [...new Set(SCHOOL.subjects.map(subjectGroup))].filter((g) => SCHOOL.subjects.filter((s) => subjectGroup(s) === g).length > 1);
export const jointGroupOf = (subject) => { const g = subjectGroup(subject); return JOINT_GROUPS.includes(g) ? g : null; };
export const groupSubjects = (g) => SCHOOL.subjects.filter((s) => subjectGroup(s) === g);