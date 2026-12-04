// 자료실의 자료를 읽고 쓰는 곳. 화면(files.js)은 여기 함수만 부른다.
//   연습 모드: 이 브라우저에만 저장 (꾸며 낸 예시 링크만 들어 있다)
//   실제 서버: db/0007_files.sql 의 rs_… 함수. 링크 주소는 서버에만 있고 이 파일에는 하나도 없다
import { DEMO, rpc } from './api.js';

const KEY = 'sr_files';
const fail = (m) => { throw new Error(m); };
const uid = () => 'f' + Math.random().toString(36).slice(2, 9);

function seed() {
  const pages = [
    { id: 'p0', parent: null, title: '바로가기', sort: 0 },
    { id: 'p1', parent: null, title: '학사 및 업무 자료실', sort: 1 },
    { id: 'p11', parent: 'p1', title: '업무 자료실', sort: 0 },
    { id: 'p12', parent: 'p1', title: '각종 대장', sort: 1 },
    { id: 'p2', parent: null, title: 'IB', sort: 2 },
  ];
  const link = (page, heading, title, extra = {}) => ({ id: uid(), page, heading, title, url: 'https://example.com/' + encodeURIComponent(title), private: false, embed: false, sort: 0, ...extra });
  return { pages, log: [], links: [
    link('p0', '', '학교 홈페이지'), link('p0', '', '주간업무계획'),
    link('p11', '학사일정', '학사일정표 (예시)'), link('p11', '시간표', '전체 교사 시간표 (예시)'),
    link('p11', '각종 명단', '교직원 명단 (예시)', { private: true }), link('p11', '각종 명단', '학생 명렬표 (예시)', { private: true }),
    link('p12', '', '교무회의록 (예시)'), link('p12', '', '생활교육 기록 (예시)', { private: true }),
    link('p2', '교육과정 개요', '수평적 단원 개요 (예시)'), link('p2', '단원계획서', '예술 (예시)'),
  ] };
}
const load = () => JSON.parse(localStorage.getItem(KEY) || 'null') ?? seed();
const save = (s) => localStorage.setItem(KEY, JSON.stringify(s));
const isAdmin = (me) => me.role === 'admin';
const canEdit = (me) => isAdmin(me) || (me.roles ?? []).includes('files');
const admin = (me) => { if (!canEdit(me)) fail('관리자나 자료관리자만 할 수 있습니다'); };
const checkUrl = (p) => {
  if (!/^https:\/\/\S+$/.test(p.url ?? '')) fail('주소는 https:// 로 시작해야 합니다');
  if (p.embed && !p.url.startsWith('https://docs.google.com/')) fail('화면에 끼워 넣기는 구글 문서 · 시트 주소만 됩니다');
  if (p.embed && p.private) fail('개인정보 자료는 화면에 끼워 넣을 수 없습니다');
};

const demo = {
  async boot(me) {
    if (me.kind !== 'teacher') fail('선생님만 볼 수 있습니다');
    const s = load(); save(s);      // 예시 자료의 id 가 다시 열 때마다 바뀌지 않게 처음에 한 번 저장한다
    return { canEdit: canEdit(me), canLog: isAdmin(me), pages: s.pages, links: s.links.map((l) => (l.private ? { ...l, url: null } : l)) };
  },
  async open(me, id) {
    const s = load(), l = s.links.find((x) => x.id === id) ?? fail('자료를 찾을 수 없습니다');
    if (l.private) { s.log.unshift({ name: me.name, email: me.email ?? '', title: l.title, at: new Date().toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }) }); save(s); }
    return l.url;
  },
  async logList(me) { if (!isAdmin(me)) fail('관리자만 볼 수 있습니다'); return load().log; },
  async savePage(me, p) {
    admin(me); if (!p.title?.trim()) fail('이름을 적어 주세요');
    const s = load();
    if (p.id) Object.assign(s.pages.find((x) => x.id === p.id), { title: p.title.trim(), sort: p.sort ?? 0 });
    else s.pages.push({ id: uid(), parent: p.parent || null, title: p.title.trim(), sort: p.sort ?? 0 });
    save(s);
  },
  async deletePage(me, id) {
    admin(me); const s = load(), gone = new Set([id, ...s.pages.filter((x) => x.parent === id).map((x) => x.id)]);
    s.pages = s.pages.filter((x) => !gone.has(x.id)); s.links = s.links.filter((l) => !gone.has(l.page)); save(s);
  },
  async saveLink(me, p) {
    admin(me); if (!p.title?.trim()) fail('이름을 적어 주세요'); checkUrl(p);
    const s = load(), row = { page: p.page, heading: (p.heading ?? '').trim(), title: p.title.trim(), url: p.url, private: !!p.private, embed: !!p.embed, sort: p.sort ?? 0 };
    if (p.id) Object.assign(s.links.find((x) => x.id === p.id), row); else s.links.push({ id: uid(), ...row });
    save(s);
  },
  async deleteLink(me, id) { admin(me); const s = load(); s.links = s.links.filter((l) => l.id !== id); save(s); },
};

const real = {
  boot: () => rpc('rs_boot'),
  open: (_, id) => rpc('rs_open', { p_link: id }),
  logList: () => rpc('rs_log_list'),
  savePage: (_, p) => rpc('rs_save_page', { p }),
  deletePage: (_, id) => rpc('rs_delete_page', { p_id: id }),
  saveLink: (_, p) => rpc('rs_save_link', { p }),
  deleteLink: (_, id) => rpc('rs_delete_link', { p_id: id }),
};

export const rs = DEMO ? demo : real;
