// 네이버 웍스 연결 (총 관리자). 화면은 app.js 의 "네이버 웍스 연결" 칸.
//   연습 모드: 이 브라우저에만 꾸며 낸 연결 상태를 저장
//   실제 서버: db/0036_works.sql 의 sr_works_status, 서버 함수 works-drive (연결 열쇠는 서버에만 있다)
import { DEMO, rpc, client } from './api.js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

// 웍스 로그인을 마치고 돌아온 주소(?code=…&state=nw.…)를 기억해 두고, 주소를 깨끗이 한 뒤 첫 화면을 연다
{
  const q = new URLSearchParams(location.search), st = q.get('state') ?? '';
  if (st.startsWith('nw.')) {
    sessionStorage.setItem('nw_back', JSON.stringify({ code: q.get('code') ?? '', state: st, error: q.get('error') ?? '', why: q.get('error_description') ?? '' }));
    history.replaceState(null, '', location.pathname + '#/');
  }
}
const fail = (m) => { throw new Error(m); };
const back = () => location.origin + location.pathname;     // 웍스에서 돌아올 주소 (Developer Console 의 Redirect URL 과 같아야 한다)
// 학년도: 3월부터 이듬해 2월까지
export const schoolYear = (d = new Date()) => `${d.getFullYear() - (d.getMonth() < 2 ? 1 : 0)}학년도`;

// 서버 함수 works-drive 부르기. body 가 FormData 면 파일을 함께 보낸다. raw 면 응답을 그대로(파일 내용)
export async function worksCall(body, raw) {
  const { data } = await (await client()).auth.getSession();
  const form = body instanceof FormData;
  const res = await fetch(`${SUPABASE_URL}/functions/v1/works-drive`, { method: 'POST', body: form ? body : JSON.stringify(body),
    headers: { ...(form ? {} : { 'Content-Type': 'application/json' }), apikey: SUPABASE_KEY, Authorization: `Bearer ${data.session?.access_token ?? SUPABASE_KEY}` } }).catch(() => null);
  if (!res) fail('서버에 연결하지 못했습니다. 잠시 뒤 다시 해 주세요');
  if (!res.ok) {
    if (res.status === 409) stateAt = 0;        // 연결이 끊겼을 수 있다 → 다음 화면에서 상태를 다시 묻는다
    fail((await res.json().catch(() => ({}))).error || (res.status === 404 ? '서버 함수 works-drive 가 아직 설치되지 않았습니다' : '서버에서 문제가 생겼습니다. 잠시 뒤 다시 해 주세요'));
  }
  return raw ? res : res.json();
}
const call = (body) => worksCall(body);
// 웍스 연결 상태 (로그인한 누구나): 'off'(웍스를 아직 쓰지 않음) | 'ok' | 'broken'(끊김 → 파일을 올리거나 열 수 없음). 1분 동안 기억
let state = 'off', stateAt = 0;
export async function worksState() {
  if (DEMO) return localStorage.getItem('sr_works_broken') ? 'broken' : load()?.drive_id ? 'ok' : 'off';
  if (Date.now() - stateAt < 60000) return state;
  state = await rpc('sr_works_state').catch(() => 'off'); stateAt = Date.now();      // 0037 을 실행하기 전에는 'off'
  return state;
}
export const BROKEN_MSG = '학교 자료 저장소(네이버 웍스) 연결이 끊겨 지금은 파일을 올리거나 열 수 없습니다. 이미 적힌 글과 명단은 그대로 볼 수 있습니다. 총 관리자에게 알려 주세요.';

// ───────── 연습 모드
const KEY = 'sr_works_demo';
const load = () => JSON.parse(localStorage.getItem(KEY) || 'null');
const save = (v) => localStorage.setItem(KEY, JSON.stringify(v));
const now = () => new Date().toLocaleString('sv-SE', { hour12: false }).slice(0, 16);
const DRIVES = [{ id: 'sd1', name: '회현중 교무 자료', write: true }, { id: 'sd2', name: '전체 공지(읽기 전용)', write: false }];
const demo = {
  async status() {
    const w = load();
    if (!w) return { connected: false, year: schoolYear() };
    return { connected: true, year: schoolYear(), broken: !!localStorage.getItem('sr_works_broken'), certs_left: 0, archived_at: w.archived_at ?? '', drive: w.drive, drive_id: w.drive_id, ready: !!w.drive_id, by: w.by, at: w.at, days_left: 90, direct_ok: w.direct_ok ?? null, tested_at: w.tested_at ?? '', files: w.files ?? 0, recent: w.recent ?? [] };
  },
  // 연습 모드에서는 웍스 화면으로 가지 않고 바로 연결된 것으로 친다
  async start(me) { save({ by: me?.name ?? '', at: now() }); return null; },
  async finish() {},
  async drives() { if (!load()) fail('네이버 웍스가 아직 연결되지 않았습니다'); return DRIVES; },
  async pick(id) { const w = load(), d = DRIVES.find((x) => x.id === id); if (!d) fail('그 공용 드라이브를 찾지 못했습니다'); if (!d.write) fail('연결한 계정은 이 공용 드라이브에 읽기 권한만 있습니다. 쓰기 권한이 있는 드라이브를 골라 주세요'); save({ ...w, drive: d.name, drive_id: d.id, direct_ok: null, tested_at: '' }); },
  async test() {
    const w = load(); if (!w?.drive_id) fail('자료를 모을 공용 드라이브를 먼저 골라 주세요');
    const name = `연결시험_${now().replace(' ', '-').replace(':', '')}.txt`, path = `회현 아고라 / ${schoolYear()} / 연결 시험`;
    save({ ...w, direct_ok: false, tested_at: now(), files: (w.files ?? 0) + 1, recent: [{ path: path.replaceAll(' / ', '/'), name, by: w.by, at: now() }, ...(w.recent ?? [])].slice(0, 5) });
    return { path: `${w.drive} / ${path}`, name, direct: false };
  },
  async disconnect() { localStorage.removeItem(KEY); },
  async moveCerts() { return { moved: 0, failed: [], left: 0 }; },
  async filesLeft() { return { files: 0, google: 2, google_private: 1, works: 0 }; },
  async moveFiles() { return { moved: 0, failed: [], left: 0 }; },
  async putFile(file, { year, folders } = {}) { const w = load(); if (!w?.drive_id) fail('자료를 모을 공용 드라이브를 먼저 골라 주세요'); return { ok: true, name: file.name, path: `${w.drive} / 회현 아고라 / ${year || schoolYear()} / ${(folders?.length ? folders : ['기록 보관']).join(' / ')}` }; },
  async archive(from) { const w = load(); if (!w?.drive_id) fail('자료를 모을 공용 드라이브를 먼저 골라 주세요'); save({ ...w, archived_at: now(), files: (w.files ?? 0) + 1 }); return { done: 1, total: 1, next: null, path: `${w.drive} / 회현 아고라 / ${schoolYear()} / 기록 보관 / ${now().slice(0, 10)}` }; },
};

// ───────── 실제 서버
const real = {
  status: () => rpc('sr_works_status').catch((e) => { throw /sr_works_status|schema cache|does not exist/i.test(e.message) ? new Error('서버에 0036_works.sql 을 아직 실행하지 않았습니다 (설치 안내 2단계)') : e; }),
  // 웍스 로그인 화면으로 보낸다 (돌아오면 첫 화면이 finish 를 부른다)
  async start() { const { url } = await call({ action: 'auth_url', redirect_uri: back() }); location.href = url; return url; },
  async finish(b) {
    if (b.error) fail(`웍스에서 연결을 마치지 못했습니다 (${b.error}${b.why ? ' · ' + b.why : ''})`);
    await call({ action: 'connect', code: b.code, state: b.state, redirect_uri: back() });
  },
  drives: () => call({ action: 'drives' }),
  pick: (id) => call({ action: 'pick', sharedrive_id: id }),
  test: () => call({ action: 'test' }),
  disconnect: () => call({ action: 'disconnect' }),
  moveCerts: () => call({ action: 'ct_move' }),
  // 온라인 교무실: 아직 이 서버에 있는 파일 · 구글 링크 개수 (0039 실행 전에는 null), 서버의 교무실 파일을 웍스로 10개씩 옮기기
  filesLeft: () => rpc('rs_works_left').catch(() => null),
  moveFiles: () => call({ action: 'rs_move' }),
  archive: (from = 0) => call({ action: 'archive', from }),
  // 파일 하나를 웍스 "학년도 / folders…" 에 넣는다 (총 관리자). year 예: '2026학년도' (없으면 이번 학년도), folders 없으면 ['기록 보관']
  putFile(file, { year, folders } = {}) {
    const fd = new FormData(); fd.append('action', 'admin_put'); if (year) fd.append('year', year); if (folders) fd.append('folders', JSON.stringify(folders)); fd.append('file', file, file.name);
    return worksCall(fd);
  },
};

export const works = DEMO ? demo : real;
