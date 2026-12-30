// 연습 모드에서만 쓰는 예시 자료와 "흉내 AI".
//   실제 학생 · 선생님 정보가 아니다. 이름은 모두 꾸며 낸 것이다.
//   실제 서버에서는 이 파일 대신 서버 함수(atlas-ai)가 구글 드라이브를 읽고 Gemini 에게 묻는다.
import { FIELD, cleanAiValue } from './planner-schema.js';

export const DEMO_ME = { kind: 'teacher', name: '예시교사 미술', email: 'example@ai.jbedu.kr', id: 'demo-me' };

export function demoUnits() {
  const now = new Date().toISOString();
  const base = { ai: {}, year: 2027, visibility: 'published', teachers: '', startWeek: 1, durationWeeks: 4, periods: '', relatedConcepts: [], globalExamples: [],
    objectives: [], atl: [], flows: [{ range: '', text: '' }], createdAt: now, updatedAt: now };
  return [
    { ...base, id: 'u-demo-1', owner: 'demo-me', ownerName: '예시교사 미술', title: '재료가 말을 걸 때', subject: '예술 / 미술', grade: '1학년 / MYP 2', startMonth: 3,
      keyConcept: '창의성', globalContext: '개인적·문화적 표현', objectives: ['A', 'C'], description: '여러 재료를 만져 보고 실험하며 재료가 가진 성질을 작품의 언어로 바꾸어 보는 단원.' },
    { ...base, id: 'u-demo-2', owner: 'demo-me', ownerName: '예시교사 미술', title: '우리 동네 공공 미술', subject: '예술 / 미술', grade: '2학년 / MYP 3', startMonth: 9, visibility: 'draft' },
    { ...base, id: 'u-demo-3', owner: 'demo-other', ownerName: '예시교사 국어', title: '(예시) 주장하는 글쓰기', subject: '언어와 문학 / 국어', grade: '1학년 / MYP 2', startMonth: 10,
      keyConcept: '의사소통', globalContext: '세계화와 지속 가능성', objectives: ['C'] },
    // 교육과정 화면(개요 · 분석)을 보여 주려고 더한 예시 단원 (꾸며 낸 것)
    { ...base, id: 'u-demo-4', owner: 'demo-t3', ownerName: '예시교사 과학', title: '(예시) 우리 곁의 생명', subject: '과학 / 과학', grade: '1학년 / MYP 2', startMonth: 4, durationWeeks: 6,
      keyConcept: '시스템', globalContext: '세계화와 지속 가능성', objectives: ['A', 'B', 'D'], soi: '생물과 환경은 서로 영향을 주고받는 시스템을 이룬다.' },
    { ...base, id: 'u-demo-5', owner: 'demo-t4', ownerName: '예시교사 수학', title: '(예시) 통계로 읽는 우리 학교', subject: '수학 / 수학', grade: '1학년 / MYP 2', startMonth: 4, startWeek: 3,
      keyConcept: '관계', globalContext: '공정과 발전', objectives: ['A', 'C'] },
    { ...base, id: 'u-demo-6', owner: 'demo-other', ownerName: '예시교사 국어', title: '(예시) 나를 소개하는 글', subject: '언어와 문학 / 국어', grade: '1학년 / MYP 2', startMonth: 3,
      keyConcept: '정체성', globalContext: '정체성과 관계', objectives: ['B', 'D'] },
    { ...base, id: 'u-demo-7', owner: 'demo-t5', ownerName: '예시교사 영어', title: '(예시) What Should We Do?', subject: '언어습득 / 영어', grade: '2학년 / MYP 3', startMonth: 5,
      keyConcept: '연결', globalContext: '정체성과 관계', objectives: ['D'] },
  ];
}

// 연습용 "구글 드라이브" 파일 (드라이브에서 고르기 창에 보인다)
export const DEMO_DRIVE = [
  { id: 'd-1', kind: 'doc', title: '(예시) 미술과 성취기준 발췌', text:
`[중학교 미술 성취기준 예시 – 연습용으로 꾸민 글]
· 표현: 주제에 맞는 재료와 용구의 특성을 탐색하여 표현 방법을 다양하게 계획할 수 있다.
· 표현: 조형 요소와 원리를 활용하여 자신의 생각과 느낌을 창의적으로 나타낼 수 있다.
· 체험: 생활 속 미술이 지닌 의미와 역할을 탐색하고 공동체와 연결할 수 있다.
· 감상: 작품을 맥락 속에서 해석하고 근거를 들어 비평할 수 있다.
핵심 어휘: 물성, 질감, 실험, 조형 요소, 조형 원리, 설치, 비평` },
  { id: 'd-2', kind: 'doc', title: '(예시) 작년 단원 메모 – 재료 실험', text:
`작년 1학년 재료 실험 단원 메모 (연습용)
- 1~2차시: 종이·점토·철사·천 등 재료를 손으로 만져 보며 물성 사전 만들기. 학생들이 "소리 나는 재료"에 흥미가 컸음.
- 3~4차시: 한 재료를 골라 접기·찢기·꼬기 등 변형 실험. 실험 기록지에 사진과 메모.
- 5~7차시: 실험 결과를 바탕으로 추상 조형물 제작. 개인적·문화적 표현 맥락과 연결함.
- 8차시: 작은 전시와 동료 비평. 비평 문장 틀 제공이 도움이 됨.
다음에는: 지원이 필요한 학생에게 재료 선택지를 줄이고, 빠른 학생에게는 두 재료 결합 과제를 줄 것.
봉사 연계 아이디어: 버려지는 재료를 모아 학교 공간을 꾸미는 작은 설치.` },
  { id: 'd-3', kind: 'sheet', title: '(예시) 수업 자원 목록 · 모둠표', rows: [
    ['자료명', '종류', '메모', '학생 이름', '학번'],
    ['재료 물성 사전 활동지', '활동지', '1~2차시', '예시학생가', '10101'],
    ['현대 재료 미술 작가 슬라이드', '슬라이드', '감상 도입', '예시학생나', '10102'],
    ['실험 기록지', '활동지', '3~4차시', '예시학생다', '10103'],
    ['동료 비평 문장 틀', '활동지', '8차시', '', ''],
  ] },
];

// 개인정보로 보이는 것을 걸러 낸다 (실제 서버 함수에도 같은 규칙이 있다: db/functions/atlas-ai/index.ts 의 scrubText · scrubRows)
export const PERSONAL_HEADER = /이름|성명|학번|학생|번호|name|student|e-?mail|메일|연락처|전화|phone|주소|생년|보호자/i;
export function scrubRows(rows) {
  const head = rows[0] || [];
  const drop = head.map((c, i) => (PERSONAL_HEADER.test(String(c)) ? i : -1)).filter((i) => i >= 0);
  const keep = (r) => r.filter((_, i) => !drop.includes(i));
  return { rows: rows.map(keep), dropped: drop.map((i) => head[i]) };
}
export function scrubText(t) {
  return String(t)
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '(메일 지움)')
    .replace(/\b01[016789][-. ]?\d{3,4}[-. ]?\d{4}\b/g, '(전화 지움)')
    .replace(/\b\d{6}[- ]?[1-4]\d{6}\b/g, '(번호 지움)');
}
export const rowsToText = (rows) => rows.map((r) => r.join(' | ')).join('\n');

// ── 흉내 AI: 자료의 글을 엮어 칸마다 그럴듯한 초안을 만든다 (연습 모드에서 화면 흐름을 보여 주는 용도) ──
export function demoFill(unit, fields, sources, context = '') {
  const all = sources.map((s) => s.text).join('\n') + '\n' + context;
  const lines = all.split('\n').map((x) => x.trim()).filter(Boolean);
  const std = lines.filter((x) => x.startsWith('·')).map((x) => x.replace(/^·\s*/, ''));
  const memo = lines.filter((x) => /^- /.test(x)).map((x) => x.slice(2));
  const topic = unit.title || '이 단원';
  const pickIn = (opts, n) => { const hit = opts.filter((o) => all.includes(o)); return (hit.length ? hit : opts).slice(0, n); };
  const out = {};
  for (const f of fields) {
    let v;
    switch (f.key) {
      case 'description': v = `${topic} 단원에서는 학생들이 여러 재료를 직접 탐색하고 실험하며 재료의 물성을 조형 언어로 바꾸어 본다. 실험 기록을 바탕으로 작품을 만들고, 작은 전시와 동료 비평으로 마무리한다.`; break;
      case 'keyConcept': v = pickIn(f.options, 1)[0]; break;
      case 'globalContext': v = pickIn(f.options, 1)[0]; break;
      case 'relatedConcepts': v = pickIn(f.options, 2); break;
      case 'objectives': v = f.options.slice(0, 2); break;
      case 'soi': v = `예술가는 재료를 실험하며 발견한 성질을 창의적으로 조합하여 개인적·문화적 정체성을 표현한다.`; break;
      case 'qFactual': v = '재료마다 어떤 물성(질감 · 무게 · 소리)을 가지고 있는가?\n재료를 변형하는 방법에는 무엇이 있는가?'; break;
      case 'qConceptual': v = '재료의 성질은 작품의 의미를 어떻게 바꾸는가?\n실험은 창작 과정에서 어떤 역할을 하는가?'; break;
      case 'qDebatable': v = '작품에서 재료가 주제보다 더 중요할 수 있는가?'; break;
      case 'summativeTitle': v = '재료의 물성을 살린 추상 조형물 제작과 작은 전시'; break;
      case 'summativeOutline': v = '목표: 재료 실험 결과를 바탕으로 자신의 생각을 담은 추상 조형물을 만든다.\n역할: 신진 예술가\n대상: 학교 구성원 관람객\n상황: 교내 작은 전시\n산출물: 조형물 1점, 실험 기록지, 작가 노트\n기준: A(탐구) · C(사고)'; break;
      case 'summativeRelation': v = '학생은 실험 기록과 작가 노트로 재료의 성질을 어떻게 창의적으로 조합했는지 보여 주며, 이는 탐구 진술의 "실험을 통한 창의적 표현"에 대한 이해를 드러낸다.'; break;
      case 'content': v = (std.length ? std : ['자료에서 성취 기준을 찾지 못했습니다']).map((x) => '- ' + x).join('\n'); break;
      case 'serviceMemo': v = lines.find((x) => x.includes('봉사')) || '버려지는 재료를 모아 학교 공간을 꾸미는 작은 설치'; break;
      case 'flows': v = (memo.length ? memo.filter((m) => /차시/.test(m)) : []).map((m) => { const [range, ...rest] = m.split(':'); return { range: range.trim(), text: rest.join(':').trim() + '\n[ATL] 기록하기 · 성찰하기' }; }); break;
      case 'formative': v = '차시마다 실험 기록지에 짧은 출구 메모를 쓰고, 5차시에 중간 동료 피드백(두 가지 칭찬 · 한 가지 제안)을 한다.'; break;
      case 'differentiation': v = (lines.find((x) => x.startsWith('다음에는')) || '').replace(/^다음에는:\s*/, '') || '지원이 필요한 학생에게는 선택지를 줄이고, 확장이 필요한 학생에게는 결합 과제를 준다.'; break;
      case 'resources': v = sources.map((s) => '- ' + s.title).join('\n') + (all.includes('활동지') ? '\n' + lines.filter((x) => x.includes('활동지')).map((x) => '- ' + x.split(' | ')[0]).join('\n') : ''); break;
      case 'reflBefore': v = '학생들은 초등학교에서 기본 재료를 다뤄 보았으나 물성을 의도적으로 실험한 경험은 적다. 과학의 물질 단원과 연계할 수 있다.'; break;
      // 평가 과제 · 과제 설명서 · TSC (앞 단계 내용을 이어받는 흉내)
      case 'title': v = (context.match(/총괄평가 주제: (.+)/) || [])[1] || `${topic} 총괄평가`; break;
      case 'overview': v = `이 과제에서 여러분은 '${topic}' 단원에서 탐구한 내용을 바탕으로 결과물을 만들고 발표합니다. 탐구 진술과 연결해 생각을 보여 주세요.`; break;
      case 'goal': v = '실험으로 발견한 재료의 성질을 살려 나만의 생각을 담은 작품을 만든다.'; break;
      case 'role': v = '신진 예술가'; break;
      case 'audience': v = '교내 작은 전시를 찾는 학생 · 선생님'; break;
      case 'situation': v = '학교 공간에서 열리는 작은 전시에 작품을 출품하게 되었습니다. 관람객이 재료의 새로운 모습을 발견하도록 돕는 작품이 필요합니다.'; break;
      case 'product': v = '조형물 1점, 실험 기록지, 작가 노트(300자 내외)'; break;
      case 'procedure': v = '1. 재료 실험 기록하기\n2. 실험 결과에서 표현할 성질 고르기\n3. 아이디어 스케치와 계획\n4. 작품 제작\n5. 작가 노트 쓰기와 전시'; break;
      case 'submission': v = '과제 기간 마지막 수업 시간에 작품과 실험 기록지를 제출합니다.'; break;
      case 'resources': v = '실험 기록지, 재료 물성 사전, 현대 재료 미술 작가 슬라이드'; break;
      case 'notes': v = '다른 사람의 작품 · 이미지를 참고했다면 출처를 밝힙니다. 공구는 안전 수칙을 지켜 사용합니다.'; break;
      default:
        if (f.key.startsWith('tsc_')) { v = `[${topic}] ` + String(f.hint || '').replace(/^.*?기술어:\s*/, '').replace(/합니다\./g, '합니다(이 과제의 결과물로).'); break; }
        v = `${f.label}: ${topic}에 맞춰 자료를 바탕으로 적은 초안입니다.`;
    }
    const c = cleanAiValue(FIELD[f.key] && !f.free ? FIELD[f.key] : { ...f, type: f.type || 'textarea' }, unit, v);
    if (c !== undefined) out[f.key] = c;
  }
  return out;
}
