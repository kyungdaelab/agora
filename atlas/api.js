// 자료를 읽고 쓰는 곳. 화면 파일은 여기의 api 만 부른다.
//   config.js 에 Supabase 값이 있으면 실제 서버(회현 아고라와 같은 프로젝트, 표 이름 at_…)를 쓰고,
//   값이 없거나 주소 끝에 ?demo 가 있으면 연습 모드(이 브라우저에만 저장)로 동작한다.
//
//   me()                         → { kind: 'none' | 'teacher' | 'other', name, email, id, note? }
//   signIn() · signOut()
//   units()                      → [{ id, title, subject, grade, year, visibility, startMonth, startWeek, ownerName, mine, updatedAt }]
//   unit(id) · saveUnit(u) → id · deleteUnit(id)
//   unitsFull(year)              → 그 학년도의 공개 단원 + 내 단원, 플래너 내용 전체 (교육과정 화면용, db/0005)
//   sources()                    → [{ id, kind, title, chars, fetchedAt, url, note }]   (내가 연결한 자료. 다른 선생님은 볼 수 없다)
//   sourceText(id)               → AI 가 읽는 글 그대로 (개인정보를 걸러 낸 뒤)
//   addText(title, text)         → 붙여 넣은 글을 자료로
//   importFiles([{ id, kind }])  → 구글 드라이브에서 고른 파일을 자료로 (문서 · 시트 · 슬라이드 · 글 파일)
//   refreshSource(id) · deleteSource(id)
//   status()                     → { google: { email } | null, myKey: bool, serverKey: bool }
//   googleConnect() · googleDisconnect() · googleFinish()   (구글 드라이브 연결: drive.file 권한)
//   pickerToken()                → { token, key, appId }  (드라이브에서 고르기 창용, 잠깐 쓰는 열쇠)
//   setSchoolKey(key) · clearSchoolKey()   (총 관리자: 학교 공용 열쇠. 모든 선생님이 기본으로 씀)
//   setAiKey(key) · clearAiKey() (선생님 본인의 Gemini API 열쇠. 서버에만 저장, 다시 보여 주지 않음)
//   fill({ unit, fields, sourceIds, note, context }) → { values: { 칸: 값 }, model }   (context: 앞 단계에서 이어받은 단원 · 과제 내용, 학생 정보 없음)
import { SUPABASE_URL, SUPABASE_KEY, ALLOWED_DOMAIN, AI_FUNCTION } from './config.js';
import { DEMO_ME, demoUnits, DEMO_DRIVE, scrubRows, scrubText, rowsToText, demoFill } from './demo-data.js';

export const DEMO = !(SUPABASE_URL && SUPABASE_KEY) || new URLSearchParams(location.search).has('demo');

// 구글 드라이브 연결에서 돌아온 주소(?code=…&state=at.…)는 Supabase 로그인이 읽기 전에 따로 받아 두고 주소에서 지운다
{
  const q = new URLSearchParams(location.search);
  if (String(q.get('state') || '').startsWith('at.')) {
    sessionStorage.setItem('at_google_back', JSON.stringify({ code: q.get('code') || '', state: q.get('state'), error: q.get('error') || '' }));
    q.delete('code'); q.delete('state'); q.delete('scope'); q.delete('authuser'); q.delete('prompt'); q.delete('hd'); q.delete('error');
    history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
  }
}
export const redirectUri = () => location.origin + location.pathname;

// ───────── 연습 모드 ─────────
const KEY = 'at_demo_v1';
const load = () => JSON.parse(localStorage.getItem(KEY) || 'null') ?? { me: null, units: demoUnits(), sources: [], google: null, myKey: false };
const save = (s) => localStorage.setItem(KEY, JSON.stringify(s));
const uid = () => 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const summary = (u, me) => ({ id: u.id, title: u.title, subject: u.subject, grade: u.grade, year: u.year, visibility: u.visibility,
  startMonth: u.startMonth, startWeek: u.startWeek, ownerName: u.ownerName, mine: u.owner === me, updatedAt: u.updatedAt });

const demo = {
  async me() { return load().me ?? { kind: 'none' }; },
  async signIn() { const s = load(); s.me = DEMO_ME; save(s); },
  async signOut() { const s = load(); s.me = null; save(s); },
  async units() { const s = load(); return s.units.filter((u) => u.owner === DEMO_ME.id || u.visibility === 'published').map((u) => summary(u, DEMO_ME.id)); },
  async unitsFull(year) { const s = load(); return s.units.filter((u) => Number(u.year) === Number(year) && (u.owner === DEMO_ME.id || u.visibility === 'published')).map((u) => ({ ...u, mine: u.owner === DEMO_ME.id })); },
  async unit(id) { const u = load().units.find((x) => x.id === id); if (!u) throw new Error('단원을 찾지 못했습니다'); return { ...u, mine: u.owner === DEMO_ME.id }; },
  async saveUnit(u) {
    const s = load(), now = new Date().toISOString(), i = s.units.findIndex((x) => x.id === u.id);
    if (i >= 0 && s.units[i].owner !== DEMO_ME.id) throw new Error('다른 선생님의 단원은 고칠 수 없습니다');
    const row = { ...u, id: u.id || uid(), owner: DEMO_ME.id, ownerName: DEMO_ME.name, updatedAt: now, createdAt: u.createdAt || now };
    delete row.mine;
    if (i >= 0) s.units[i] = row; else s.units.push(row);
    save(s); return row.id;
  },
  async deleteUnit(id) { const s = load(); s.units = s.units.filter((u) => !(u.id === id && u.owner === DEMO_ME.id)); save(s); },
  async sources() { return load().sources.map(({ text, ...rest }) => rest); },
  async sourceText(id) { return load().sources.find((x) => x.id === id)?.text ?? ''; },
  async addText(title, text) {
    title = String(title || '').trim().slice(0, 120); text = scrubText(String(text || '').trim()).slice(0, 60000);
    if (!title || !text) throw new Error('제목과 내용을 적어 주세요');
    const s = load(); s.sources.push({ id: uid(), kind: 'text', title, text, chars: text.length, fetchedAt: new Date().toISOString(), note: '' }); save(s);
  },
  async importFiles(files) {
    const s = load(); if (!s.google) throw new Error('먼저 구글 드라이브를 연결해 주세요');
    await wait(500);
    for (const f of files) {
      const d = DEMO_DRIVE.find((x) => x.id === f.id); if (!d) continue;
      let text = d.text ?? '', note = '';
      if (d.rows) { const r = scrubRows(d.rows); text = rowsToText(r.rows); if (r.dropped.length) note = `개인정보로 보이는 열(${r.dropped.join(', ')})을 빼고 가져왔습니다`; }
      text = scrubText(text);
      const old = s.sources.find((x) => x.googleId === d.id);
      const row = { id: old?.id ?? uid(), googleId: d.id, kind: d.kind, title: d.title, text, chars: text.length, fetchedAt: new Date().toISOString(), note, url: '' };
      if (old) Object.assign(old, row); else s.sources.push(row);
    }
    save(s);
  },
  async refreshSource(id) { const x = load().sources.find((s) => s.id === id); if (x?.googleId) await demo.importFiles([{ id: x.googleId }]); },
  async deleteSource(id) { const s = load(); s.sources = s.sources.filter((x) => x.id !== id); save(s); },
  async status() { const s = load(); return { google: s.google, myKey: s.myKey, schoolKey: !!s.schoolKey, serverKey: !!s.schoolKey, demo: true }; },
  async googleConnect() { await wait(300); const s = load(); s.google = { email: 'example@gmail.com' }; save(s); },
  async googleFinish() { return null; },
  async googleDisconnect() { const s = load(); s.google = null; save(s); },
  async pickerToken() { return { demo: true, files: DEMO_DRIVE.map(({ id, kind, title }) => ({ id, kind, title })) }; },
  async setAiKey(key) { if (!/^(AIza[\w-]{30,}|AQ\.[\w.-]{20,})$/.test(String(key).trim())) throw new Error('Gemini API 열쇠 모양이 아닙니다. aistudio.google.com 에서 만든 열쇠(AIza… 또는 AQ.… 로 시작)를 그대로 붙여 넣어 주세요'); const s = load(); s.myKey = true; save(s); },
  async clearAiKey() { const s = load(); s.myKey = false; save(s); },
  async setSchoolKey(key) { if (!(await demo.me()).admin) throw new Error('총 관리자만 학교 공용 열쇠를 넣을 수 있습니다'); if (!/^(AIza[\w-]{30,}|AQ\.[\w.-]{20,})$/.test(String(key).trim())) throw new Error('Gemini API 열쇠 모양이 아닙니다 (AIza… 또는 AQ.… 로 시작)'); const s = load(); s.schoolKey = true; save(s); },
  async clearSchoolKey() { const s = load(); s.schoolKey = false; save(s); },
  async fill({ unit, fields, sourceIds, context = '' }) {
    const s = load(), srcs = s.sources.filter((x) => (sourceIds || []).includes(x.id));
    if (!srcs.length && !String(context).trim()) throw new Error('AI 가 읽을 자료를 하나 이상 골라 주세요');
    await wait(1200);
    return { values: demoFill(unit, fields, srcs, context), model: '연습 모드 (흉내 AI · 실제 AI 아님)' };
  },
};

// ───────── 실제 서버 (Supabase + 구글 로그인) ─────────
let clientPromise = null;
const client = () => (clientPromise ??= import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm')
  .then(({ createClient }) => createClient(SUPABASE_URL, SUPABASE_KEY)));
export async function rpc(name, args) {
  const { data, error } = await (await client()).rpc(name, args);
  if (error) {
    if (/Could not find the function|does not exist/i.test(error.message)) throw new Error('서버 준비가 아직 끝나지 않았습니다 (db/0001_atlas.sql 실행 필요)');
    throw new Error(error.message || '서버와 연결하지 못했어요. 잠시 뒤 다시 해 보세요');
  }
  return data;
}
// 서버 함수 atlas-ai 부르기
export async function fn(action, body = {}) {
  const c = await client(), { data: { session } } = await c.auth.getSession();
  if (!session) throw new Error('로그인이 필요합니다');
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/${AI_FUNCTION}`, { method: 'POST', body: JSON.stringify({ action, ...body }),
      headers: { Authorization: `Bearer ${session.access_token}`, apikey: SUPABASE_KEY, 'Content-Type': 'application/json' } });
  } catch { throw new Error('서버 함수(atlas-ai)에 닿지 못했습니다. 관리자가 서버 함수를 배포했는지 확인해 주세요'); }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || (res.status === 404 ? '서버 함수(atlas-ai)가 아직 배포되지 않았습니다' : `서버 함수 오류 (${res.status})`));
  return j;
}

const real = {
  async me() {
    const c = await client(), { data } = await c.auth.getSession();
    if (!data.session) return { kind: 'none' };
    try { return await rpc('at_me'); }
    catch (e) { if (/계정/.test(e.message)) { await c.auth.signOut(); return { kind: 'none', note: e.message }; } throw e; }
  },
  async signIn() {
    const c = await client();
    const { error } = await c.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: redirectUri(), queryParams: { hd: ALLOWED_DOMAIN, prompt: 'select_account' } } });
    if (error) throw new Error('구글 로그인 화면을 열지 못했어요. 잠시 뒤 다시 해 보세요');
  },
  async signOut() { await (await client()).auth.signOut(); },
  units: () => rpc('at_units'),
  unitsFull: (year) => rpc('at_units_full', { p_year: Number(year) }),
  unit: (id) => rpc('at_unit', { p_id: id }),
  saveUnit: (u) => { const { mine, ...rest } = u; return rpc('at_unit_save', { p_unit: rest }); },
  deleteUnit: (id) => rpc('at_unit_delete', { p_id: id }),
  sources: () => rpc('at_sources'),
  sourceText: (id) => rpc('at_source_text', { p_id: id }),
  addText: (title, text) => fn('source_text', { title, text }),
  importFiles: (files) => fn('import', { files }),
  refreshSource: (id) => fn('refresh', { id }),
  deleteSource: (id) => rpc('at_source_delete', { p_id: id }),
  status: () => fn('status'),
  async googleConnect() { const { url } = await fn('google_auth_url', { redirect_uri: redirectUri() }); location.href = url; },
  // 구글에서 돌아왔으면 연결을 마무리한다 → { email } 또는 null
  async googleFinish() {
    const back = JSON.parse(sessionStorage.getItem('at_google_back') || 'null'); if (!back) return null;
    sessionStorage.removeItem('at_google_back');
    if (back.error) throw new Error('구글 드라이브 연결을 취소했거나 허용하지 않았습니다');
    return fn('google_connect', { code: back.code, state: back.state, redirect_uri: redirectUri() });
  },
  googleDisconnect: () => fn('google_disconnect'),
  pickerToken: () => fn('picker'),
  setAiKey: (key) => rpc('at_ai_key_set', { p_key: String(key).trim() }),
  clearAiKey: () => rpc('at_ai_key_clear'),
  setSchoolKey: (key) => rpc('at_school_key_set', { p_key: String(key).trim() }),
  clearSchoolKey: () => rpc('at_school_key_clear'),
  fill: ({ unit, fields, sourceIds, note, context }) => fn('fill', { unit, fields, source_ids: sourceIds || [], note, context: context || '' }),
};

export const api = DEMO ? demo : real;
export const resetDemo = () => localStorage.removeItem(KEY);
