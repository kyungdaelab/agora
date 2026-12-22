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

async function call(body) {
  const { data } = await (await client()).auth.getSession();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/works-drive`, { method: 'POST', body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${data.session?.access_token ?? SUPABASE_KEY}` } }).catch(() => null);
  if (!res) fail('서버에 연결하지 못했습니다. 잠시 뒤 다시 해 주세요');
  if (!res.ok) fail((await res.json().catch(() => ({}))).error || (res.status === 404 ? '서버 함수 works-drive 가 아직 설치되지 않았습니다 (설치 안내 3단계)' : '서버에서 문제가 생겼습니다. 잠시 뒤 다시 해 주세요'));
  return res.json();
}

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
    return { connected: true, year: schoolYear(), drive: w.drive, drive_id: w.drive_id, ready: !!w.drive_id, by: w.by, at: w.at, days_left: 90, direct_ok: w.direct_ok ?? null, tested_at: w.tested_at ?? '', files: w.files ?? 0, recent: w.recent ?? [] };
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
};

export const works = DEMO ? demo : real;
