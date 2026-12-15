// 프로세스 저널("훌륭한 실패")의 자료를 읽고 쓰는 곳. 화면(journal.js)은 여기 함수만 부른다.
//   연습 모드: 이 브라우저에만 저장 (꾸며 낸 예시 저널 · 학생)
//   실제 서버: db/0030_journal.sql · 0031_journal_files.sql 의 jn_… 함수
//   사진 · 영상: 저널을 만든 선생님의 구글 드라이브에 저장한다 (서버 함수 journal-drive 를 거친다. 브라우저는 드라이브 열쇠를 받지 않는다)
import { DEMO, rpc, client } from './api.js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

// 구글 드라이브 연결을 마치고 돌아온 주소(?code=…&state=jn.…)를 기억해 두고, 주소를 깨끗이 한 뒤 저널 방을 연다
{
  const q = new URLSearchParams(location.search), st = q.get('state') ?? '';
  if (st.startsWith('jn.')) {
    sessionStorage.setItem('jn_drive_back', JSON.stringify({ code: q.get('code') ?? '', state: st, error: q.get('error') ?? '' }));
    history.replaceState(null, '', location.pathname + '#/room/journal');
  }
}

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

// ───────── 사진 · 영상
const MB = 1048576, EXT = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', m4v: 'video/x-m4v', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', pdf: 'application/pdf' };
export const MAX_FILES = 10;
export const mimeOf = (file) => file.type || EXT[String(file.name).split('.').pop().toLowerCase()] || '';
export const kindOf = (mime) => (mime.startsWith('image/') ? 'image' : mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'audio' : mime === 'application/pdf' ? 'pdf' : '');
export const sizeText = (n) => (n >= MB ? `${(n / MB).toFixed(n >= 10 * MB ? 0 : 1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);
// 올릴 수 없는 파일이면 그 까닭을 돌려준다 (서버도 같은 것을 다시 확인한다)
export const fileProblem = (file) => {
  const k = kindOf(mimeOf(file)), max = { image: 25, video: 500, audio: 100, pdf: 25 }[k];
  if (!k) return '사진 · 영상 · 소리 · PDF 파일만 올릴 수 있어요';
  if (!file.size) return '빈 파일은 올릴 수 없어요';
  if (file.size > max * MB) return `파일이 너무 큽니다 (${{ image: '사진', video: '영상', audio: '소리', pdf: 'PDF' }[k]}은 ${max}MB 까지)`;
  return '';
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 서버 함수 journal-drive 부르기. raw 면 응답을 그대로 돌려준다(파일 내용)
export async function drive(body, raw) {
  const { data } = await (await client()).auth.getSession();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/journal-drive`, { method: 'POST', body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${data.session?.access_token ?? SUPABASE_KEY}` } }).catch(() => null);
  if (!res) fail('서버에 연결하지 못했어요. 잠시 뒤 다시 해 보세요');
  if (!res.ok) fail((await res.json().catch(() => ({}))).error || (res.status === 404 ? '사진 · 영상 기능이 아직 서버에 설치되지 않았어요 (서버 함수 journal-drive)' : '서버에서 문제가 생겼어요. 잠시 뒤 다시 해 보세요'));
  return raw ? res : res.json();
}
// 파일 하나를 구글 드라이브에 올린다: 서버가 올릴 자리를 만들어 주면 브라우저가 조각으로 나눠 직접 보내고, 끊기면 이어서 보낸다.
//   끝내 못 올리면 던지는 오류에 resume(이어 올릴 자리)이 붙는다. 그것을 넷째 인자로 다시 넘기면 올라간 데서부터 이어 올린다
export async function pushFile(startBody, file, onProgress = () => {}, resume = null) {
  let up = resume, offset = 0, driveId = '', stumbles = 0;
  if (up) { try { const st = await drive({ action: 'upload_status', upload_id: up.upload_id }); if (st.done) driveId = st.drive_id; else offset = st.next; } catch { up = null; } }
  if (!up) up = await drive(startBody);
  const { upload_id, url, chunk } = up;
  const stop = (m) => { const e = new Error(m); e.resume = up; throw e; };
  while (!driveId) {
    const end = Math.min(offset + chunk, file.size);
    let res = null;
    try { res = await fetch(url, { method: 'PUT', headers: { 'Content-Range': `bytes ${offset}-${end - 1}/${file.size}` }, body: file.slice(offset, end) }); } catch { /* 연결이 끊김: 아래에서 어디까지 올라갔는지 묻는다 */ }
    if (res?.status === 308) { offset = end; stumbles = 0; }
    else if (res?.ok) { driveId = (await res.json().catch(() => ({}))).id ?? ''; if (!driveId) break; }
    else if (res && res.status >= 400 && res.status < 500) fail('올리기 시간이 지났거나 거절되었어요. 처음부터 다시 올려 주세요');
    else {
      if (++stumbles > 6) stop('인터넷이 자꾸 끊겨 올리지 못했어요. 연결을 확인하고 [이어 올리기]를 눌러 주세요');
      await sleep(1000 * stumbles);
      let st = null; try { st = await drive({ action: 'upload_status', upload_id }); } catch { continue; }
      if (st.done) driveId = st.drive_id; else offset = st.next;
    }
    onProgress(Math.min(0.99, offset / file.size));
  }
  const saved = await drive({ action: 'upload_done', upload_id, drive_id: driveId });
  onProgress(1);
  return saved;
}
const redirectUri = () => location.origin + location.pathname.replace(/index\.html$/, '');
// 구글에서 돌아왔는지 (한 번 읽으면 지워진다)
export const driveBack = () => { const b = JSON.parse(sessionStorage.getItem('jn_drive_back') || 'null'); sessionStorage.removeItem('jn_drive_back'); return b; };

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
const DEMO_DRIVE = { email: 'teacher@example.com', folder: '' };
const load = () => { const s = JSON.parse(localStorage.getItem(KEY) || 'null') ?? seed(); if (!('drive' in s)) s.drive = DEMO_DRIVE; return s; };
const blobs = new Map();          // 연습 모드에서 올린 파일 (새로 고치면 사라진다)
const driveOn = (s, b) => (b.owner === 'me' ? !!s.drive : true);
const fileOf = (s, id) => { for (const e of s.entries) { const f = (e.files ?? []).find((x) => x.id === id); if (f) return { e, f }; } fail('파일을 찾을 수 없습니다'); };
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
const pub = ({ book, student, ...e }) => ({ ...e, files: e.files ?? [] });

const demo = {
  async boot(me) {
    const s = load();
    if (me.kind === 'teacher') {
      save(s);
      const keys = {}; for (const x of s.students) keys[clsOf(x.code)] = (keys[clsOf(x.code)] ?? 0) + 1;
      return { role: 'teacher', today: today(), drive: s.drive, classes: Object.keys(keys).sort().map((key) => ({ key, n: keys[key] })),
        books: s.books.filter((b) => me.role === 'admin' || b.owner === 'me').map(({ owner, ...b }) => { const es = s.entries.filter((e) => e.book === b.id);
          return { ...b, mine: owner === 'me', drive: driveOn(s, { owner }), entries: es.length, waiting: es.filter((e) => !e.feedback).length, writers: new Set(es.map((e) => e.student)).size }; }) };
    }
    const st = meStudent(s, me); save(s);
    return { role: 'student', today: today(), books: s.books.map(({ owner, classes, open, ...b }) => ({ ...b, can: open && targeted({ classes }, st.code), drive: driveOn(s, { owner }),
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
    const old = s.entries.find((e) => e.book === bookId && e.student === st.id && e.day === day);
    if (!items.some((x) => x.text) && !old?.files?.length) fail('한 칸 이상 적거나 사진 · 영상을 올려 주세요');
    if (old) old.items = items; else s.entries.push({ id: uid(), book: bookId, student: st.id, day, items, feedback: '', feedbackAt: null, feedbackBy: '' });
    save(s);
  },
  async driveOn(me) { if (me.kind !== 'teacher') fail('선생님만 연결할 수 있습니다'); const s = load(); s.drive = DEMO_DRIVE; save(s); return true; },
  async driveFinish() {},
  async driveOff() { const s = load(); s.drive = null; save(s); },
  async upload(me, bookId, day, file, onProgress = () => {}) {
    const s = load(), st = meStudent(s, me), b = find(s, bookId), t = today(), bad = fileProblem(file);
    if (!b.open || !targeted(b, st.code)) fail('지금은 이 저널을 쓸 수 없어요');
    if (!driveOn(s, b)) fail('선생님이 아직 구글 드라이브를 연결하지 않아 파일을 올릴 수 없어요');
    if (day > t || day < shift(t, -14)) fail('오늘부터 2주 전까지의 날짜만 쓸 수 있어요');
    if (bad) fail(bad);
    let e = s.entries.find((x) => x.book === bookId && x.student === st.id && x.day === day);
    if ((e?.files?.length ?? 0) >= MAX_FILES) fail(`하루 기록에는 파일을 ${MAX_FILES}개까지 올릴 수 있어요`);
    for (const p of [0.3, 0.7, 1]) { await sleep(150); onProgress(p); }
    if (!e) s.entries.push(e = { id: uid(), book: bookId, student: st.id, day, items: b.fields.map((label) => ({ label, text: '' })), feedback: '', feedbackAt: null, feedbackBy: '' });
    const f = { id: uid(), name: `${day} ${file.name}`, size: file.size, mime: mimeOf(file) };
    (e.files ??= []).push(f); blobs.set(f.id, file); save(s); return f;
  },
  async thumb(_, id) { const b = blobs.get(id); return b && kindOf(mimeOf(b)) === 'image' ? b : null; },
  async fileBlob(_, id) { const { f } = fileOf(load(), id), b = blobs.get(id) ?? fail('연습 모드에서는 화면을 새로 고치면 올린 파일이 사라져요. 다시 올려 보세요'); return { name: f.name, blob: b }; },
  async fileLink() { return ''; },
  async removeFile(me, id) {
    const s = load(), { e } = fileOf(s, id);
    if (!(can(me, find(s, e.book)) || (me.kind === 'student' && e.student === 'c' + me.code && e.day >= shift(today(), -14)))) fail('지울 수 없는 파일입니다');
    e.files = e.files.filter((x) => x.id !== id); blobs.delete(id); save(s);
  },
};

const real = {
  // 선생님: 구글 화면으로 갔다가 돌아온다 (돌아오면 driveBack → driveFinish)
  async driveOn() { const { url } = await drive({ action: 'auth_url', redirect_uri: redirectUri() }); location.href = url; return false; },
  driveFinish: (_, back) => drive({ action: 'connect', code: back.code, state: back.state, redirect_uri: redirectUri() }),
  driveOff: () => drive({ action: 'disconnect' }),
  // 올릴 자리를 서버가 만들어 주면 브라우저가 구글에 직접 올린다 (조각으로 나눠 보내고, 끊기면 이어서 보낸다)
  async upload(_, bookId, day, file, onProgress = () => {}) {
    const bad = fileProblem(file); if (bad) fail(bad);
    return pushFile({ action: 'upload_start', book_id: bookId, day, name: file.name, size: file.size, mime: mimeOf(file) }, file, onProgress);
  },
  async thumb(_, id) { try { return await (await drive({ action: 'thumb', file_id: id }, true)).blob(); } catch { return null; } },
  async fileBlob(_, id, onProgress = () => {}) {
    const res = await drive({ action: 'download', file_id: id }, true);
    const total = Number(res.headers.get('x-file-size')) || 0, name = decodeURIComponent(res.headers.get('x-file-name') || '파일');
    const reader = res.body.getReader(), parts = [];
    for (let got = 0; ;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; if (total) onProgress(Math.min(1, got / total)); }
    return { name, blob: new Blob(parts, { type: res.headers.get('content-type') || 'application/octet-stream' }) };
  },
  fileLink: async (_, id) => (await drive({ action: 'link', file_id: id })).url,
  removeFile: (_, id) => drive({ action: 'delete', file_id: id }),
  boot: () => rpc('jn_boot'),
  saveBook: (_, p) => { check(p); return rpc('jn_save_book', { p: { ...p, fields: p.fields.map((x) => x.trim()).filter(Boolean) } }); },
  removeBook: (_, id) => rpc('jn_delete_book', { p_id: id }),
  book: (_, id) => rpc('jn_book', { p_id: id }),
  student: (_, bookId, studentId) => rpc('jn_student', { p_book: bookId, p_student: studentId }),
  feedback: (_, entryId, text) => rpc('jn_feedback', { p_entry: entryId, p_text: text }),
  write: (_, bookId, day, texts) => rpc('jn_write', { p_book: bookId, p_day: day, p_texts: texts }),
};

export const jn = DEMO ? demo : real;
