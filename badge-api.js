// 칭찬 뱃지의 자료를 읽고 쓰는 곳. 화면(badge.js)은 여기 함수만 부른다.
//   연습 모드: 이 브라우저에만 저장 (예시 뱃지 · 예시 학생 포함)
//   실제 서버: db/0042_badges.sql 의 bd_… 함수
import { DEMO, rpc } from './api.js';

const KEY = 'sr_badge';
const fail = (m) => { throw new Error(m); };
const uid = () => 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const IMG_RE = /^data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/=]+$/;
export const IMG_MAX = 200000;   // 서버가 받는 그림 글자 수 (약 150KB)

const NAMES = ['홍길동', '김하늘', '이바다', '박누리', '최가람', '정다온', '한별', '윤슬', '서준', '하윤'];
function seed() {
  const students = [];
  for (const g of [1, 2, 3]) for (const c of [1, 2]) for (let n = 1; n <= 10; n++) students.push({ id: `s${g}${c}${n}`, code: `${g}${c}${String(n).padStart(2, '0')}`, name: NAMES[n - 1] });
  const b = (id, name, kind, subject, about, emoji, secret = false, by = kind === 'school' ? '' : 't-other') => ({ id, name, kind, subject, about, emoji, secret, image: null, archived: false, creator: kind === 'school' ? '학교' : by === 't-me' ? '나' : '김미술', by });
  return {
    badges: [
      b('b1', '큰사람상 · 배려', 'school', '', '친구를 먼저 생각하고 돕는 모습을 담임 선생님이 추천하면 받을 수 있어요', '💛'),
      b('b2', '큰사람상 · 책임', 'school', '', '맡은 일을 끝까지 해내는 모습을 담임 선생님이 추천하면 받을 수 있어요', '🛡️'),
      b('b3', '큰사람상 · 협력', 'school', '', '모둠 · 학급 활동에서 함께 힘을 모은 모습을 담임 선생님이 추천하면 받을 수 있어요', '🤝'),
      b('b6', '체육대회 MVP', 'school', '', '체육대회에서 반을 위해 가장 열심히 뛴 학생 (반별 투표)', '🏃'),
      b('b4', '훌륭한 실패', 'subject', '미술', '프로세스 저널에 실패와 다시 도전한 과정을 세 번 이상 기록하면 받을 수 있어요', '🎨', false, 't-me'),
      b('b5', '탐구왕', 'subject', '과학', '실험 보고서에 스스로 세운 질문을 세 개 이상 탐구하면 받을 수 있어요', '🔬'),
      b('b7', '숨은 별', 'activity', '도서실', '도서실 책 정리를 한 학기 동안 도운 학생', '⭐', true),
    ],
    students,
    awards: [
      { id: 'a1', badge: 'b1', student: 'me', note: '모둠 친구를 끝까지 도왔어요', giver: '김담임', by: 't-other', at: new Date(Date.now() - 2 * 864e5).toISOString() },
      { id: 'a2', badge: 'b4', student: 'me', note: '세 번 다시 그린 과정이 멋졌어요', giver: '김미술', by: 't-other', at: new Date(Date.now() - 20 * 864e5).toISOString() },
      { id: 'a3', badge: 'b1', student: 's1101', note: '', giver: '김담임', by: 't-other', at: new Date(Date.now() - 5 * 864e5).toISOString() },
    ],
  };
}
const load = () => JSON.parse(localStorage.getItem(KEY) || 'null') ?? seed();
const save = (s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { fail('이 브라우저에 저장할 공간이 모자랍니다 (연습 모드). 그림을 지우거나 연습 자료를 비워 주세요.'); } };
const ops = (me) => me.role === 'admin' || (me.roles ?? []).includes('deputy');
const canEdit = (me, b) => ops(me) || (b.kind !== 'school' && b.by === 't-me');
const pub = (b) => ({ id: b.id, name: b.name, kind: b.kind, subject: b.subject, about: b.about, emoji: b.emoji, image: b.image, secret: !!b.secret });
function check(p) {
  if (!['school', 'subject', 'activity'].includes(p.kind)) fail('뱃지 종류가 올바르지 않습니다');
  const name = (p.name ?? '').trim(); if (!name) fail('뱃지 이름을 적어 주세요');
  if (name.length > 30) fail('뱃지 이름은 30자까지 적을 수 있습니다');
  if (p.image && (p.image.length > IMG_MAX || !IMG_RE.test(p.image))) fail('뱃지 그림이 너무 크거나 올바르지 않습니다');
  return name;
}

const demo = {
  async boot(me) {
    const s = load();
    if (me.kind === 'student') {
      const mine = s.awards.filter((a) => a.student === 'me');
      return { me: { role: 'student', name: me.name },
        badges: s.badges.filter((b) => mine.some((a) => a.badge === b.id) || !b.archived).map((b) => mine.some((a) => a.badge === b.id) || !b.secret ? pub(b) : { id: b.id, name: b.name, kind: b.kind, subject: b.subject, secret: true }),
        mine: mine.map((a) => ({ id: a.id, badge: a.badge, note: a.note, giver: a.giver, at: a.at })) };
    }
    const students = [{ id: 'me', code: '1103', name: '홍길동(연습 학생)' }, ...s.students];
    return { me: { role: ops(me) ? 'ops' : 'teacher', name: me.name },
      badges: s.badges.map((b) => ({ ...pub(b), archived: b.archived, creator: b.creator, canEdit: canEdit(me, b) })),
      students: students.map((t) => ({ ...t, grade: t.code.charAt(0) + '학년', cls: String(Number(t.code.slice(1, -2))) })).sort((a, b) => a.code.localeCompare(b.code)),
      awards: s.awards.filter((a) => ops(me) || a.by === 't-me' || s.badges.find((b) => b.id === a.badge)?.by === 't-me')
        .map((a) => ({ id: a.id, badge: a.badge, student: a.student, note: a.note, giver: a.giver, mine: a.by === 't-me', at: a.at })) };
  },
  async saveBadge(me, p) {
    if (me.kind === 'student') fail('선생님만 뱃지를 만들 수 있습니다');
    if (p.kind === 'school' && !ops(me)) fail('학교상 뱃지는 관리자 · 부관리자만 만들고 고칠 수 있습니다');
    const name = check(p), s = load();
    const fields = { name, kind: p.kind, subject: p.kind === 'school' ? '' : (p.subject ?? '').trim().slice(0, 20), about: (p.about ?? '').trim().slice(0, 200), emoji: (p.emoji ?? '').trim() || '🏅', image: p.image || null, secret: !!p.secret };
    if (!p.id) { const id = uid(); s.badges.push({ id, ...fields, archived: false, creator: me.name, by: 't-me' }); save(s); return id; }
    const b = s.badges.find((x) => x.id === p.id) ?? fail('뱃지를 찾을 수 없습니다');
    if (!canEdit(me, b)) fail('이 뱃지를 고칠 수 없습니다 (만든 선생님이나 관리자만)');
    Object.assign(b, fields); save(s); return b.id;
  },
  async archive(me, id, on) { const s = load(), b = s.badges.find((x) => x.id === id) ?? fail('뱃지를 찾을 수 없습니다'); if (!canEdit(me, b)) fail('이 뱃지를 고칠 수 없습니다'); b.archived = on; save(s); },
  async remove(me, id) { const s = load(), b = s.badges.find((x) => x.id === id); if (!b) return; if (!canEdit(me, b)) fail('이 뱃지를 지울 수 없습니다'); s.badges = s.badges.filter((x) => x.id !== id); s.awards = s.awards.filter((a) => a.badge !== id); save(s); },
  async give(me, badge, students, note) {
    if (me.kind === 'student') fail('선생님만 뱃지를 줄 수 있습니다');
    const s = load(), b = s.badges.find((x) => x.id === badge) ?? fail('뱃지를 찾을 수 없습니다');
    if (!canEdit(me, b)) fail(b.kind === 'school' ? '학교상 · 행사 뱃지는 관리자 · 부관리자만 줄 수 있습니다' : '이 뱃지를 만든 선생님만 줄 수 있습니다');
    if (b.archived) fail('그만 주기로 한 뱃지는 줄 수 없습니다');
    if (!students.length) fail('학생을 한 명 이상 골라 주세요');
    let n = 0;
    for (const st of students) if (!s.awards.some((a) => a.badge === badge && a.student === st)) { s.awards.unshift({ id: uid(), badge, student: st, note: (note ?? '').trim().slice(0, 100), giver: me.name, by: 't-me', at: new Date().toISOString() }); n++; }
    save(s); return n;
  },
  async revoke(me, id) { const s = load(), a = s.awards.find((x) => x.id === id) ?? fail('기록을 찾을 수 없습니다'); if (a.by !== 't-me' && !ops(me)) fail('뱃지를 준 선생님이나 관리자만 거둘 수 있습니다'); s.awards = s.awards.filter((x) => x.id !== id); save(s); },
};

// 실제 서버: 누구인지는 서버가 로그인으로 판단하므로 me 는 쓰지 않는다
const nice = (e) => { if (/bd_boot|schema cache|does not exist/i.test(e.message ?? '')) throw new Error('서버에 칭찬 뱃지 기능이 아직 없습니다. db 폴더의 0042_badges.sql 을 Supabase 에서 한 번 실행해 주세요.'); throw e; };
const real = {
  boot: () => rpc('bd_boot').catch(nice),
  saveBadge: (_, p) => { check(p); return rpc('bd_save_badge', { p }); },
  archive: (_, id, on) => rpc('bd_archive_badge', { p_id: id, p_on: on }),
  remove: (_, id) => rpc('bd_remove_badge', { p_id: id }),
  give: (_, badge, students, note) => rpc('bd_give', { p_badge: badge, p_students: students, p_note: note ?? '' }),
  revoke: (_, id) => rpc('bd_revoke', { p_award: id }),
};

export const bd = DEMO ? demo : real;
