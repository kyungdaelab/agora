// 프로세스 저널 · 단원 제출 영역의 자료를 읽고 쓰는 곳. 화면(unit.js)은 여기 함수만 부른다.
//   연습 모드: 이 브라우저에만 저장 (꾸며 낸 예시)
//   실제 서버: db/0033_journal_unit.sql 의 jn_unit_… 함수와 서버 함수 journal-drive
//   선생님 관찰 기록(obs)은 선생님 전용 함수로만 읽는다. 학생이 받는 자료(boot)에는 들어 있지 않다
import { DEMO, rpc } from './api.js';
import { jn, drive, pushFile, clsOf, clsName, today } from './journal-api.js';

const fail = (m) => { throw new Error(m); };
const MB = 1048576;
// 무엇을 낼지(칸 구성)는 선생님이 설정 화면에서 정한다. 아래는 처음 모양 (db/0034 의 jn_unit_default_cfg 와 같다)
//   사진 칸: team 이면 모둠이 함께 쓰는 칸, must 면 꼭 내야 하는 칸.  역할의 '기타'는 늘 맨 끝에 붙는다
export const DEFAULT_CFG = {
  photos: [
    { key: 'making', name: '제작 중 사진', tip: '내가 재료를 자르거나 붙이는 모습, 또는 작업 중인 내 담당 부분', team: false, must: true },
    { key: 'part', name: '내 담당 부분 클로즈업', tip: '완성 직후, 이름표를 옆에 두고 촬영', team: false, must: true },
    { key: 'front', name: '착용 전신 · 정면', tip: '모델이 의상을 입고 머리부터 발끝까지 나오게, 밝은 곳에서 촬영', team: true, must: true },
    { key: 'side', name: '착용 전신 · 측면', tip: '모델이 의상을 입고 머리부터 발끝까지 나오게, 밝은 곳에서 촬영', team: true, must: true },
    { key: 'back', name: '착용 전신 · 후면', tip: '모델이 의상을 입고 머리부터 발끝까지 나오게, 밝은 곳에서 촬영', team: true, must: true },
    { key: 'joint', name: '마감 · 결합 부위 클로즈업', tip: '바느질, 글루건, 연결 부위가 잘 보이게', team: false, must: false },
  ],
  videos: [
    { key: 'rehearsal', name: '리허설 영상', tip: '걷기 · 돌기 · 포즈 10~20초' },
    { key: 'show', name: '공연 영상', tip: '30~60초 패션 퍼포먼스 전체' },
  ],
  roles: ['모델', '내레이션', '음악', '동선·무대', '소품·의상 관리'],
};
export const MAX_PHOTO_SLOTS = 10, MAX_VIDEO_SLOTS = 4;
export const newKey = (prefix) => prefix + Math.random().toString(36).slice(2, 8);
export const VIDEO_MAX = 300 * MB;
const labelOf = (name) => String(name).replace(/[\\/:*?"<>|\s·]/g, '').slice(0, 30);
// 영상 칸에는 영상(mp4 · mov), 음악(mp3 · m4a · wav) 파일과 링크(유튜브 등)를 낼 수 있다
const MEDIA = ['video/mp4', 'video/quicktime', 'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/wav', 'audio/x-wav', 'audio/wave'];
export const MEDIA_ACCEPT = 'video/mp4,video/quicktime,audio/mpeg,audio/mp4,audio/x-m4a,audio/wav,.mp4,.mov,.mp3,.m4a,.wav';
export const videoMime = (file) => (MEDIA.includes(file.type) ? file.type : { mp4: 'video/mp4', mov: 'video/quicktime', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav' }[String(file.name).split('.').pop().toLowerCase()] || file.type || '');
export const isLink = (f) => f.mime === 'link';
export const isAudio = (f) => String(f.mime).startsWith('audio/');
export const urlProblem = (url) => (/^https:\/\/[^\s<>"'`]{4,490}$/.test(url) ? '' : 'https:// 로 시작하는 주소를 붙여 넣어 주세요');
// 유튜브 주소면 화면 안에서 바로 볼 수 있는 주소로 바꾼다 (아니면 빈 글자)
export const youtubeEmbed = (url) => { const m = /^https:\/\/(?:www\.|m\.)?(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/))([\w-]{11})/.exec(url); return m ? `https://www.youtube-nocookie.com/embed/${m[1]}` : ''; };
// 올릴 수 없는 파일이면 그 까닭 (서버도 같은 것을 다시 확인한다)
export const problem = (video, file) => {
  if (!file.size) return '빈 파일은 올릴 수 없어요';
  if (video) {
    if (!MEDIA.includes(videoMime(file))) return '영상(mp4 · mov)이나 음악(mp3 · m4a · wav) 파일만 올릴 수 있어요';
    if (file.size > VIDEO_MAX) return '한 파일은 300MB 까지 올릴 수 있어요. 720p 로 다시 찍거나 길이를 줄여 주세요';
  } else {
    if (!(file.type || '').startsWith('image/') && !/\.(jpe?g|png|webp|gif|heic|heif)$/i.test(file.name)) return '사진 파일만 올릴 수 있어요';
    if (file.size > 25 * MB) return '사진은 25MB 까지 올릴 수 있어요';
  }
  return '';
};

// ───────── 연습 모드
const KEY = 'sr_journal_unit', uid = () => 'u' + Math.random().toString(36).slice(2, 9);
const blobs = new Map();          // 연습 모드에서 올린 파일 (새로 고치면 사라진다)
const stamp = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };
const J = () => JSON.parse(localStorage.getItem('sr_journal') || 'null') ?? fail('프로세스 저널을 먼저 열어 주세요');
const load = () => {
  let s = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (!s) {      // 처음: 내가 만든 첫 저널에 제출 영역을 켜 두고 예시 모둠을 넣는다
    const j = J(), b = j.books.find((x) => x.owner === 'me');
    s = { units: {}, groups: {}, photos: [], videos: [], roles: [], notes: [], obs: [] };
    if (b) { s.units[b.id] = { title: '사라지는 생명을 입다', groups: 6, open: true }; s.groups[b.id] = { c3101: 1, c3102: 1, c3103: 2 };
      s.roles.push({ book: b.id, student: 'c3102', roles: ['모델', '음악'], etc: '', did: '런웨이 음악을 고르고 모델로 걸었다' }); }
  }
  return s;
};
const cfgOf = (s, bookId) => s.units[bookId]?.cfg ?? DEFAULT_CFG;
const withCfg = (u) => (u ? { ...u, cfg: u.cfg ?? DEFAULT_CFG } : u);
const save = (s) => localStorage.setItem(KEY, JSON.stringify(s));
const bookOf = (id) => J().books.find((b) => b.id === id) ?? fail('저널을 찾을 수 없습니다');
const staff = (me, b) => me.kind === 'teacher' && (me.role === 'admin' || b.owner === 'me');
const owner = (me, b) => me.kind === 'teacher' && b.owner === 'me';
const targeted = (b, code) => b.open && (!b.classes.length || b.classes.includes(clsOf(code)));
const stu = (me, s, bookId) => {
  if (me.kind !== 'student') fail('학생으로 로그인해 주세요');
  const b = bookOf(bookId), u = s.units[bookId];
  if (!u || !u.open || !targeted(b, me.code)) fail('지금은 이 제출 영역을 열 수 없어요');
  return { id: 'c' + me.code, code: String(me.code), name: me.name, cls: clsOf(me.code), grp: s.groups[bookId]?.['c' + me.code] ?? null, b, u };
};
const canSee = (me, s, kindT, f) => {
  const b = bookOf(f.book); if (staff(me, b)) return true;
  if (me.kind !== 'student') return false;
  const grp = s.groups[f.book]?.['c' + me.code], same = grp != null && f.cls === clsOf(me.code) && f.grp === grp;
  return kindT === 'video' ? same : f.student === 'c' + me.code || (f.team && same);
};
const fileOf = (s, kindT, id) => (kindT === 'video' ? s.videos : s.photos).find((x) => x.id === id) ?? fail('파일을 찾을 수 없습니다');

const demo = {
  async list(me) {
    await jn.boot(me); const s = load(), j = J(); save(s);
    return j.books.filter((b) => s.units[b.id]).filter((b) => (me.kind === 'teacher' ? staff(me, b) : s.units[b.id].open && targeted(b, me.code)))
      .map((b) => ({ book: b.id, ...s.units[b.id], fresh: s.notes.filter((n) => n.book === b.id && n.student === 'c' + me.code && n.fresh).length }));
  },
  async boot(me, bookId) {
    await jn.boot(me); const s = load(), j = J(), b = bookOf(bookId), u = withCfg(s.units[bookId] ?? null);
    if (staff(me, b)) {
      return { role: 'teacher', today: today(), owner: owner(me, b), drive: true, unit: u,
        students: j.students.filter((x) => !b.classes.length || b.classes.includes(clsOf(x.code)) || s.groups[bookId]?.[x.id]).sort((a, c) => a.code.localeCompare(c.code)).map((x) => ({ ...x, cls: clsOf(x.code), grp: s.groups[bookId]?.[x.id] ?? null })),
        photos: s.photos.filter((p) => p.book === bookId), videos: s.videos.filter((x) => x.book === bookId).reverse(),
        roles: s.roles.filter((r) => r.book === bookId), notes: s.notes.filter((n) => n.book === bookId) };
    }
    const m = stu(me, s, bookId), g = s.groups[bookId] ?? {};
    const mates = [...j.students.filter((x) => x.id !== m.id), m].filter((x) => m.grp != null && g[x.id] === m.grp && clsOf(x.code) === m.cls).sort((a, c) => a.code.localeCompare(c.code));
    return { role: 'student', today: today(), drive: true, unit: { title: u.title, groups: u.groups, by: b.by, cfg: u.cfg }, me: { id: m.id, code: m.code, name: m.name, cls: m.cls, grp: m.grp },
      members: mates.map((x) => { const r = s.roles.find((y) => y.book === bookId && y.student === x.id); return { name: x.name, mine: x.id === m.id, roles: r?.roles ?? [], etc: r?.etc ?? '', did: r?.did ?? '' }; }),
      photos: s.photos.filter((p) => p.book === bookId && canSee(me, s, 'photo', p)).map(({ student, ...p }) => ({ ...p, mine: student === m.id })),
      videos: s.videos.filter((x) => x.book === bookId && canSee(me, s, 'video', x)).reverse(),
      notes: s.notes.filter((n) => n.book === bookId && n.student === m.id).map(({ student, book, ...n }) => n) };
  },
  async save(me, bookId, p) {
    const s = load(); if (!staff(me, bookOf(bookId))) fail('저널을 만든 선생님만 고칠 수 있습니다');
    const title = (p.title ?? '').trim(); if (!title || title.length > 60) fail('단원 이름을 1 ~ 60자로 적어 주세요');
    if (!(p.groups >= 1 && p.groups <= 12)) fail('모둠 수는 1 ~ 12 로 정해 주세요');
    const c = p.cfg ?? s.units[bookId]?.cfg ?? null;
    if (c) {
      if (c.photos.length > MAX_PHOTO_SLOTS) fail('사진 칸은 10개까지 만들 수 있습니다'); if (c.videos.length > MAX_VIDEO_SLOTS) fail('영상 칸은 4개까지 만들 수 있습니다');
      if (!c.photos.length && !c.videos.length) fail('사진 칸이나 영상 칸을 하나 이상 만들어 주세요');
      if ([...c.photos, ...c.videos].some((x) => !x.name.trim() || x.name.trim().length > 30)) fail('칸 이름을 1 ~ 30자로 적어 주세요');
    }
    s.units[bookId] = { title, groups: Number(p.groups), open: p.open !== false, ...(c ? { cfg: c } : {}) }; save(s);
  },
  async setGroup(me, bookId, sid, grp) {
    const s = load(); if (!staff(me, bookOf(bookId))) fail('저널을 만든 선생님만 고칠 수 있습니다');
    s.groups[bookId] ??= {}; if (!grp) delete s.groups[bookId][sid]; else s.groups[bookId][sid] = Number(grp); save(s);
  },
  async join(me, bookId, grp) {
    const s = load(), m = stu(me, s, bookId);
    if (!(grp >= 1 && grp <= m.u.groups)) fail(`모둠 번호는 1 ~ ${m.u.groups} 입니다`);
    if (m.grp != null) fail('모둠은 한 번만 고를 수 있어요. 바꾸려면 선생님께 말씀드려요');
    (s.groups[bookId] ??= {})[m.id] = Number(grp); save(s);
  },
  async upload(me, bookId, kind, file, onProgress = () => {}, at = {}) {
    const s = load(), b = bookOf(bookId), c = cfgOf(s, bookId), vslot = c.videos.find((x) => x.key === kind), slot = vslot ?? c.photos.find((x) => x.key === kind);
    if (!slot) fail('없어진 칸입니다. 화면을 새로 고쳐 주세요');
    const isVideo = () => !!vslot, bad = problem(!!vslot, file); if (bad) fail(bad);
    let cls, grp, by, student = null, code = '';
    if (staff(me, b)) { if (!isVideo(kind)) fail('선생님은 영상만 올릴 수 있습니다'); if (!at.cls || !at.grp) fail('반과 모둠을 골라 주세요'); cls = at.cls; grp = Number(at.grp); by = me.name + ' 선생님'; }
    else { const m = stu(me, s, bookId); if (m.grp == null) fail('먼저 모둠을 골라 주세요'); cls = m.cls; grp = m.grp; by = m.name; student = m.id; code = m.code; }
    for (const p of [0.25, 0.6, 1]) { await new Promise((r) => setTimeout(r, 200)); onProgress(p); }
    const ext = String(file.name).split('.').pop().toLowerCase();
    const row = { id: uid(), book: bookId, kind, cls, grp, by, size: file.size, mime: isVideo(kind) ? videoMime(file) : file.type || 'image/jpeg',
      name: isVideo(kind) ? `${clsName(cls).replace(' ', '')}_${grp}모둠_${labelOf(slot.name)}_${stamp()}.${ext}` : `${code}_${by}_${labelOf(slot.name)}_${stamp()}.${ext}` };
    if (isVideo(kind)) s.videos.push({ ...row, at: today() + ' ' + new Date().toTimeString().slice(0, 5) }); else s.photos.push({ ...row, team: !!slot.team, student, note: '', at: today() });
    blobs.set(row.id, file); save(s); return row;
  },
  async thumb(me, id) { const s = load(), f = fileOf(s, 'photo', id); return canSee(me, s, 'photo', f) ? blobs.get(id) ?? null : null; },
  async blob(me, kindT, id) {
    const s = load(), f = fileOf(s, kindT, id); if (!canSee(me, s, kindT, f)) fail('볼 수 없는 파일입니다');
    return { name: f.name, blob: blobs.get(id) ?? fail('연습 모드에서는 화면을 새로 고치면 올린 파일이 사라져요. 다시 올려 보세요') };
  },
  async play() { return { url: '', why: '' }; },        // 연습 모드: 화면 안에서 바로 재생
  async addLink(me, bookId, kind, url, at = {}) {
    const s = load(), b = bookOf(bookId), bad = urlProblem(url.trim()); if (bad) fail(bad);
    if (!cfgOf(s, bookId).videos.some((x) => x.key === kind)) fail('링크는 영상 칸에만 붙일 수 있어요');
    let cls, grp, by;
    if (staff(me, b)) { if (!at.cls || !at.grp) fail('반과 모둠을 골라 주세요'); cls = at.cls; grp = Number(at.grp); by = me.name + ' 선생님'; }
    else { const m = stu(me, s, bookId); if (m.grp == null) fail('먼저 모둠을 골라 주세요'); cls = m.cls; grp = m.grp; by = m.name; }
    s.videos.push({ id: uid(), book: bookId, kind, cls, grp, by, size: 0, mime: 'link', name: url.trim(), at: today() + ' ' + new Date().toTimeString().slice(0, 5) }); save(s);
  },
  async removeLink(me, id) { const s = load(), f = fileOf(s, 'video', id); if (!staff(me, bookOf(f.book))) fail('링크는 선생님만 지울 수 있습니다'); s.videos = s.videos.filter((x) => x.id !== id); save(s); },
  async link() { return ''; },
  async remove(me, kindT, id) {
    const s = load(), f = fileOf(s, kindT, id), b = bookOf(f.book);
    if (kindT === 'video') { if (!staff(me, b)) fail('영상은 선생님만 지울 수 있습니다'); s.videos = s.videos.filter((x) => x.id !== id); }
    else { if (!(staff(me, b) || f.student === 'c' + me.code)) fail('지울 수 없는 사진입니다'); s.photos = s.photos.filter((x) => x.id !== id); }
    blobs.delete(id); save(s);
  },
  async photoNote(me, id, note) { const s = load(), f = fileOf(s, 'photo', id); if (f.student !== 'c' + me.code) fail('내가 올린 사진만 고칠 수 있어요'); f.note = note.trim().slice(0, 200); save(s); },
  async role(me, bookId, roles, etc, did) {
    const s = load(), m = stu(me, s, bookId); if (m.grp == null) fail('먼저 모둠을 골라 주세요');
    const row = { book: bookId, student: m.id, roles: roles.filter((r) => r === '기타' || cfgOf(s, bookId).roles.includes(r)), etc: etc.trim().slice(0, 40), did: did.trim().slice(0, 300) };
    s.roles = [...s.roles.filter((r) => !(r.book === bookId && r.student === m.id)), row]; save(s);
  },
  async note(me, bookId, sid, target, text) {
    const s = load(); if (!staff(me, bookOf(bookId))) fail('저널을 만든 선생님만 피드백을 달 수 있습니다');
    s.notes = s.notes.filter((n) => !(n.book === bookId && n.student === sid && n.target === target));
    if (text.trim()) s.notes.push({ book: bookId, student: sid, target, text: text.trim().slice(0, 2000), by: me.name, at: today(), fresh: true });
    save(s);
  },
  async seen(me, bookId) { const s = load(); for (const n of s.notes) if (n.book === bookId && n.student === 'c' + me.code) n.fresh = false; save(s); },
  async obs(me, bookId) { const s = load(); if (!owner(me, bookOf(bookId))) fail('저널을 만든 선생님만 볼 수 있습니다'); return s.obs.filter((o) => o.book === bookId).sort((a, c) => a.day.localeCompare(c.day)); },
  async obsSave(me, bookId, sid, day, o) {
    const s = load(); if (!owner(me, bookOf(bookId))) fail('저널을 만든 선생님만 적을 수 있습니다');
    s.obs = s.obs.filter((x) => !(x.book === bookId && x.student === sid && x.day === day));
    if (o.part || o.skill || o.safe || o.memo?.trim()) s.obs.push({ book: bookId, student: sid, day, part: o.part ?? '', skill: o.skill ?? '', safe: o.safe ?? '', memo: (o.memo ?? '').trim().slice(0, 500) });
    save(s);
  },
};

const real = {
  list: () => rpc('jn_unit_list'),
  boot: (_, bookId) => rpc('jn_unit_boot', { p_book: bookId }),
  save: (_, bookId, p) => rpc('jn_unit_save', { p_book: bookId, p_title: p.title, p_groups: Number(p.groups), p_open: p.open !== false, p_cfg: p.cfg ?? null })
    .catch((e) => { throw /p_cfg|schema cache|jn_unit_save/.test(e?.message ?? '') ? new Error('서버에 0034_journal_unit_cfg.sql 을 아직 실행하지 않아 저장할 수 없습니다. 먼저 실행해 주세요') : e; }),
  setGroup: (_, bookId, sid, grp) => rpc('jn_unit_set_group', { p_book: bookId, p_student: sid, p_grp: Number(grp) || 0 }),
  join: (_, bookId, grp) => rpc('jn_unit_join', { p_book: bookId, p_grp: Number(grp) }),
  // 선생님의 드라이브 열쇠는 서버에만 있다. 브라우저는 "그 파일 하나를 올릴 주소"만 받는다. resume 은 끊긴 올리기를 이어 갈 때 넘긴다
  async upload(_, bookId, kind, file, onProgress = () => {}, at = {}, resume = null) {
    const bad = problem(!!at.video, file); if (bad) fail(bad);
    return pushFile({ action: 'unit_upload_start', book_id: bookId, kind, name: file.name, size: file.size, mime: at.video ? videoMime(file) : file.type || 'image/jpeg', cls: at.cls ?? null, grp: at.grp ? Number(at.grp) : null }, file, onProgress, resume);
  },
  async thumb(_, id) { try { return await (await drive({ action: 'thumb', unit: 'photo', file_id: id }, true)).blob(); } catch { return null; } },
  async blob(_, kindT, id, onProgress = () => {}) {
    const res = await drive({ action: 'download', unit: kindT, file_id: id }, true);
    const total = Number(res.headers.get('x-file-size')) || 0, name = decodeURIComponent(res.headers.get('x-file-name') || '파일');
    const reader = res.body.getReader(), parts = [];
    for (let got = 0; ;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; if (total) onProgress(Math.min(1, got / total)); }
    return { name, blob: new Blob(parts, { type: res.headers.get('content-type') || 'application/octet-stream' }) };
  },
  play: (_, id) => drive({ action: 'unit_play', file_id: id }),
  addLink: (_, bookId, kind, url, at = {}) => rpc('jn_unit_link', { p_book: bookId, p_kind: kind, p_url: url.trim(), p_cls: at.cls ?? null, p_grp: at.grp ? Number(at.grp) : null })
    .catch((e) => { throw /schema cache|jn_unit_link/.test(e?.message ?? '') ? new Error('서버에 0035_journal_unit_link.sql 을 아직 실행하지 않아 링크를 붙일 수 없습니다') : e; }),
  removeLink: (_, id) => rpc('jn_unit_link_delete', { p_id: id }),
  link: async (_, kindT, id) => (await drive({ action: 'link', unit: kindT, file_id: id })).url,
  remove: (_, kindT, id) => drive({ action: 'delete', unit: kindT, file_id: id }),
  photoNote: (_, id, note) => rpc('jn_unit_photo_note', { p_id: id, p_note: note }),
  role: (_, bookId, roles, etc, did) => rpc('jn_unit_role', { p_book: bookId, p_roles: roles, p_etc: etc, p_did: did }),
  note: (_, bookId, sid, target, text) => rpc('jn_unit_note', { p_book: bookId, p_student: sid, p_target: target, p_text: text }),
  seen: (_, bookId) => rpc('jn_unit_seen', { p_book: bookId }),
  obs: (_, bookId) => rpc('jn_unit_obs', { p_book: bookId }),
  obsSave: (_, bookId, sid, day, o) => rpc('jn_unit_obs_save', { p_book: bookId, p_student: sid, p_day: day, p_part: o.part ?? '', p_skill: o.skill ?? '', p_safe: o.safe ?? '', p_memo: o.memo ?? '' }),
};

export const un = DEMO ? demo : real;

// 사진을 올리기 전에 브라우저에서 줄인다 (긴 변 1600px, JPEG). 줄일 수 없는 형식이면 그대로 돌려준다
export async function shrink(file, max = 1600) {
  try {
    const bmp = await createImageBitmap(file), k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    if (k === 1 && file.size < 1.5 * MB && /jpe?g$/i.test(file.type)) return file;
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], String(file.name).replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch { return file; }
}
