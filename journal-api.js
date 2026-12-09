// 프로세스 저널("훌륭한 실패")의 자료를 읽고 쓰는 곳. 화면(journal.js)은 여기 함수만 부른다.
//   연습 모드: 이 브라우저에만 저장 (꾸며 낸 예시 저널 · 학생)
//   실제 서버: db/0030_journal.sql 의 jn_… 함수
import { DEMO, rpc } from './api.js';

const KEY = 'sr_journal';
const fail = (m) => { throw new Error(m); };
const uid = () => 'j' + Math.random().toString(36).slice(2, 9);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => iso(new Date());
export const shift = (day, n) => { const d = new Date(day + 'T00:00:00'); d.setDate(d.getDate() + n); return iso(d); };
export const DEF_FIELDS = ['오늘 한 일', '시도해 본 것', '잘 안 된 것 (훌륭한 실패)', '다음에 해 볼 것'];
export const DEF_TITLE = '훌륭한 실패';
// 학번 → 반: 번호 두 자리를 뺀 앞부분 (3학년 3반 1번 = 3301 → '33')
export const clsOf = (code) => { const c = String(code ?? ''); return c.slice(0, Math.max(c.length - 2, 1)); };
export const clsName = (k) => (String(k).length >= 2 ? `${String(k)[0]}학년 ${Number(String(k).slice(1))}반` : `${k}학년`);

const check = (p) => {
  if (!p.subject?.trim() || p.subject.trim().length > 30) fail('교과를 1 ~ 30자로 적어 주세요');
  if ((p.title ?? '').trim().length > 60) fail('저널 이름이 너무 깁니다 (60자까지)');
  const f = (p.fields ?? []).map((x) => x.trim()).filter(Boolean);
  if (f.length < 1 || f.length > 8 || f.some((x) => x.length > 40)) fail('양식의 칸은 1 ~ 8개, 칸 이름은 40자까지로 정해 주세요');
};

// ───────── 연습 모드 (모두 꾸며 낸 예시)
const seed = () => {
  const t = today(), students = [['3101', '김하늘'], ['3102', '박누리'], ['3103', '이바다'], ['3201', '최가람'], ['3202', '정나래'], ['2101', '한마루'], ['2102', '윤다솜']].map(([code, name]) => ({ id: 'c' + code, code, name }));
  const art = { id: uid(), owner: 'me', by: '홍길동', subject: '미술', title: DEF_TITLE, guide: '이번 단원은 "나의 질문, 나의 작업"입니다. 재료를 어떻게 썼는지, 무엇이 생각대로 안 됐는지 적어 보세요.', fields: DEF_FIELDS, classes: ['31', '32'], open: true };
  const sci = { id: uid(), owner: 'other', by: '이바다', subject: '과학', title: '탐구 일지', guide: '', fields: ['오늘 실험한 것', '예상과 달랐던 것', '다음 시간에 확인할 것'], classes: [], open: true };
  const items = (b, texts) => b.fields.map((label, i) => ({ label, text: texts[i] ?? '' }));
  return { students, books: [art, sci], entries: [
    { id: uid(), book: art.id, student: 'c3101', day: shift(t, -7), items: items(art, ['자료 조사를 하고 스케치를 세 장 그렸다', '색연필 대신 수채화로 바꿔 봤다', '물 조절이 안 돼서 종이가 울었다', '두꺼운 종이로 다시 해 보기']), feedback: '물 조절이 어려웠던 까닭을 스스로 찾은 점이 좋아요. 다음 시간에 300g 종이를 써 봅시다.', feedbackAt: shift(t, -6), feedbackBy: '홍길동' },
    { id: uid(), book: art.id, student: 'c3101', day: shift(t, -2), items: items(art, ['두꺼운 종이에 다시 채색했다', '마스킹 테이프로 가장자리를 남겼다', '테이프를 떼다가 종이가 찢어졌다', '테이프를 덜 붙이고 천천히 떼기']), feedback: '', feedbackAt: null, feedbackBy: '' },
    { id: uid(), book: art.id, student: 'c3201', day: shift(t, -1), items: items(art, ['작가 노트를 썼다', '', '글이 너무 짧게 끝났다', '친구에게 읽어 달라고 하기']), feedback: '', feedbackAt: null, feedbackBy: '' },
  ] };
};
const load = () => JSON.parse(localStorage.getItem(KEY) || 'null') ?? seed();
const save = (s) => localStorage.setItem(KEY, JSON.stringify(s));
const can = (me, b) => me.kind === 'teacher' && (me.role === 'admin' || b.owner === 'me');
const find = (s, id) => s.books.find((b) => b.id === id) ?? fail('저널을 찾을 수 없습니다');
const meStudent = (s, me) => {   // 연습 학생을 명단에 넣어 둔다
  if (me.kind !== 'student') fail('학생으로 로그인해 주세요');
  let st = s.students.find((x) => x.code === String(me.code));
  if (!st) s.students.push(st = { id: 'c' + me.code, code: String(me.code), name: me.name });
  return st;
};
const targeted = (b, code) => !b.classes.length || b.classes.includes(clsOf(code));
const pub = ({ book, student, ...e }) => e;

const demo = {
  async boot(me) {
    const s = load();
    if (me.kind === 'teacher') {
      save(s);
      const keys = {}; for (const x of s.students) keys[clsOf(x.code)] = (keys[clsOf(x.code)] ?? 0) + 1;
      return { role: 'teacher', today: today(), classes: Object.keys(keys).sort().map((key) => ({ key, n: keys[key] })),
        books: s.books.filter((b) => me.role === 'admin' || b.owner === 'me').map(({ owner, ...b }) => { const es = s.entries.filter((e) => e.book === b.id);
          return { ...b, mine: owner === 'me', entries: es.length, waiting: es.filter((e) => !e.feedback).length, writers: new Set(es.map((e) => e.student)).size }; }) };
    }
    const st = meStudent(s, me); save(s);
    return { role: 'student', today: today(), books: s.books.map(({ owner, classes, open, ...b }) => ({ ...b, can: open && targeted({ classes }, st.code),
      entries: s.entries.filter((e) => e.book === b.id && e.student === st.id).sort((a, c) => c.day.localeCompare(a.day)).map(pub) })).filter((b) => b.can || b.entries.length) };
  },
  async saveBook(me, p) {
    if (me.kind !== 'teacher') fail('선생님만 만들 수 있습니다'); check(p); const s = load();
    const row = { subject: p.subject.trim(), title: (p.title ?? '').trim() || DEF_TITLE, guide: (p.guide ?? '').trim(), fields: p.fields.map((x) => x.trim()).filter(Boolean), classes: [...new Set(p.classes ?? [])].sort(), open: p.open !== false };
    if (p.id) { const b = find(s, p.id); if (!can(me, b)) fail('만든 선생님만 고칠 수 있습니다'); Object.assign(b, row); save(s); return p.id; }
    const id = uid(); s.books.push({ id, owner: 'me', by: me.name, ...row }); save(s); return id;
  },
  async removeBook(me, id) { const s = load(); if (!can(me, find(s, id))) fail('만든 선생님만 지울 수 있습니다'); s.books = s.books.filter((b) => b.id !== id); s.entries = s.entries.filter((e) => e.book !== id); save(s); },
  async book(me, id) {
    const s = load(), b = find(s, id); if (!can(me, b)) fail('만든 선생님만 볼 수 있습니다');
    return { students: s.students.filter((x) => targeted(b, x.code) || s.entries.some((e) => e.book === id && e.student === x.id)).sort((a, c) => a.code.localeCompare(c.code)).map((x) => {
      const es = s.entries.filter((e) => e.book === id && e.student === x.id);
      return { ...x, entries: es.length, waiting: es.filter((e) => !e.feedback).length, last: es.map((e) => e.day).sort().at(-1) ?? null }; }) };
  },
  async student(me, bookId, studentId) {
    const s = load(); if (!can(me, find(s, bookId))) fail('만든 선생님만 볼 수 있습니다');
    return { student: s.students.find((x) => x.id === studentId) ?? fail('학생을 찾을 수 없습니다'), entries: s.entries.filter((e) => e.book === bookId && e.student === studentId).sort((a, c) => c.day.localeCompare(a.day)).map(pub) };
  },
  async feedback(me, entryId, text) {
    const s = load(), e = s.entries.find((x) => x.id === entryId) ?? fail('기록을 찾을 수 없습니다');
    if (!can(me, find(s, e.book))) fail('만든 선생님만 피드백을 달 수 있습니다');
    const t = text.trim(); if (t.length > 2000) fail('피드백은 2000자까지 적을 수 있습니다');
    Object.assign(e, { feedback: t, feedbackAt: t ? today() : null, feedbackBy: t ? me.name : '' }); save(s);
  },
  async write(me, bookId, day, texts) {
    const s = load(), st = meStudent(s, me), b = find(s, bookId), t = today();
    if (!b.open || !targeted(b, st.code)) fail('지금은 이 저널을 쓸 수 없어요');
    if (day > t || day < shift(t, -14)) fail('오늘부터 2주 전까지의 날짜만 쓸 수 있어요');
    const items = b.fields.map((label, i) => ({ label, text: (texts[i] ?? '').trim().slice(0, 2000) }));
    if (!items.some((x) => x.text)) fail('한 칸 이상 적어 주세요');
    const old = s.entries.find((e) => e.book === bookId && e.student === st.id && e.day === day);
    if (old) old.items = items; else s.entries.push({ id: uid(), book: bookId, student: st.id, day, items, feedback: '', feedbackAt: null, feedbackBy: '' });
    save(s);
  },
};

const real = {
  boot: () => rpc('jn_boot'),
  saveBook: (_, p) => { check(p); return rpc('jn_save_book', { p: { ...p, fields: p.fields.map((x) => x.trim()).filter(Boolean) } }); },
  removeBook: (_, id) => rpc('jn_delete_book', { p_id: id }),
  book: (_, id) => rpc('jn_book', { p_id: id }),
  student: (_, bookId, studentId) => rpc('jn_student', { p_book: bookId, p_student: studentId }),
  feedback: (_, entryId, text) => rpc('jn_feedback', { p_entry: entryId, p_text: text }),
  write: (_, bookId, day, texts) => rpc('jn_write', { p_book: bookId, p_day: day, p_texts: texts }),
};

export const jn = DEMO ? demo : real;
