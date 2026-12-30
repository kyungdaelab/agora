// 지난 학년도 기록 정리 (총 관리자 첫 화면). db/0038_privacy_yearend.sql
//   ① 보관하기: 끝난(또는 지금) 학년도의 학생 관련 기록을 zip 파일 하나로 내려받는다 (영역마다 엑셀 + 원본 json, 서명 그림, 통신문 · 알림판 첨부 파일)
//      내려받은 파일은 학교 네이버 웍스 공용 드라이브 "회현 아고라 / ○○학년도 / 학년도 보관" 에 올려 둔다
//   ② 정리하기: 보관한 지 7일 안에, 끝난 학년도만, 확인 문구를 적어야 서버에서 지운다 (서버가 다시 확인한다)
//   그대로 두는 것: 선생님 · 학생 명단, 온라인 교무실 자료, 주간업무계획, 이수증, 방 설정
import { DEMO, rpc, client } from './api.js';
import { zip, makeXlsx } from './xlsx.js';
import { saveBlob } from './backup.js';
import { sure, tell } from './ask.js';

export const AREAS = [
  ['gr', '성적확인서 · 서명', '장', '명'],
  ['lt', '가정통신문 · 동의서', '건', '명 제출'],
  ['nb', '학생 알림판', '글', '첨부'],
  ['jn', '프로세스 저널', '권', '글'],
  ['as', '자율동아리 출석', '반', '명'],
  ['dy', '다이나미스(SA)', '계획', '성찰'],
  ['at', '회현 아틀라스 성적 · 프로젝트', '명', '칸'],   // db/0043_yearend_atlas.sql
];
const label = (k) => AREAS.find((a) => a[0] === k)?.[1] ?? k;
const PAGE = 10, MAX_FILES = 300 * 1024 * 1024;
const two = (n) => String(n).padStart(2, '0');
const stamp = (d = new Date()) => `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`;
const safe = (s) => String(s ?? '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(0, 60) || '_';
const day = (s) => (s ? String(s).replace('T', ' ').slice(0, 16) : '');

function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e) e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...kids.flat(2).filter((x) => x != null && x !== false));
  return e;
}

// ───────── 서버 · 연습 모드
const call = (name, args) => rpc(name, args).catch((e) => {
  if (/sr_year_|schema cache|does not exist/i.test(e.message)) throw new Error('서버에 0038_privacy_yearend.sql 을 아직 실행하지 않았습니다.');
  throw e;
});
const thisYear = (d = new Date()) => d.getFullYear() - (d.getMonth() < 2 ? 1 : 0);
const DKEY = 'sr_year_demo';
const dload = () => JSON.parse(localStorage.getItem(DKEY) || '{"log":[],"gone":{}}');
const dsave = (v) => localStorage.setItem(DKEY, JSON.stringify(v));
// 연습 모드: 꾸며 낸 지난 학년도 자료
const dcounts = (y, gone) => Object.fromEntries(AREAS.map(([k], i) => [k, gone[`${y}.${k}`] ? [0, 0] : y === thisYear() ? [i + 1, (i + 1) * 12] : [i + 2, (i + 2) * 25]]));
const DEMO_ROWS = {
  gr: (y) => [{ title: `${y} 1학기 미술 수행평가`, subtitle: '조형 요소', owner_name: '홍길동', rows: [{ code: '3101', name: '김하늘', team: '1', items: [['표현', 'A']], boxes: [], sign: null, signed_at: null }] }],
  lt: (y) => [{ title: `${y} 현장체험학습 동의서`, target: 'student', by_name: '홍길동', created_at: `${y}-04-02`, paths: [], subs: [{ code: '3101', name: '김하늘', marks: [], at: `${y}-04-03` }] }],
  nb: (y) => [{ kind: '공지', subject: '', title: '1학기 안내', grades: [3], by_name: '홍길동', created_at: `${y}-03-05`, files: [] }],
  jn: (y) => [{ subject: '미술', title: '훌륭한 실패', by_name: '홍길동', entries: [{ code: '3101', name: '김하늘', day: `${y}-05-01`, items: [{ label: '오늘 한 일', text: '스케치' }], feedback: '좋아요', files: [] }] }],
  as: () => [{ name: '축구', teacher: '김강사', students: [{ code: '3101', name: '김하늘' }], sessions: [{ day: '2025-04-01', topic: '기초', marks: { 3101: 3 } }] }],
  dy: (y) => [{ code: '3101', name: '김하늘', status: '승인', submitted_at: `${y}-04-10`, menu: { subject: '사회', unit: '환경' }, refl: { final: true } }],
  at: (y) => [{ email: 's3101@example.com', code: '3101', name: '김하늘', finals: [['A', 6], ['B', 5], ['C', 6], ['D', 5]].map(([c, l]) => ({ subject: '예술 / 미술', criterion: c, level: l })),
    comments: [{ subject: '예술 / 미술', comment: '재료 실험을 꾸준히 기록함' }, { subject: '', comment: '한 해 동안 성실함' }],
    scores: [{ subject: '예술 / 미술', unit: '재료가 말을 걸 때', task: '추상 조형물', date: `${y}-04-12`, criterion: 'A', score: 6, note: '' }], projects: [] }],
};
const yes = {
  status: async () => {
    if (!DEMO) return call('sr_year_status');
    const s = dload(), now = thisYear();
    return { current: now, years: [now, now - 1].map((y) => {
      const a = s.log.filter((x) => x.year === y && x.kind === 'archive').at(-1), c = s.log.filter((x) => x.year === y && x.kind === 'close').at(-1);
      return { year: y, counts: dcounts(y, s.gone), archived: a && { ...a, fresh: true }, closed: c ?? null };
    }) };
  },
  page: async (y, k, from) => (DEMO ? (from ? [] : DEMO_ROWS[k](y)) : call('sr_year_export', { p_year: y, p_area: k, p_from: from, p_count: PAGE })),
  archived: async (y, areas, place) => {
    if (!DEMO) return call('sr_year_archived', { p_year: y, p_areas: areas, p_place: place });
    const s = dload(); s.log.push({ year: y, kind: 'archive', areas, place, by: '연습', at: new Date().toLocaleString('sv-SE').slice(0, 16) }); dsave(s);
  },
  close: async (y, areas, confirm) => {
    if (!DEMO) return call('sr_year_close', { p_year: y, p_areas: areas, p_confirm: confirm });
    if (y >= thisYear()) throw new Error(`${y}학년도는 아직 끝나지 않아 정리할 수 없습니다. 학년도가 끝난 뒤(3월 1일부터) 정리합니다`);
    if (confirm !== `${y}학년도 정리`) throw new Error(`확인 문구가 맞지 않습니다. "${y}학년도 정리" 라고 적어 주세요`);
    const s = dload();
    if (!s.log.some((x) => x.year === y && x.kind === 'archive' && areas.every((a) => x.areas.includes(a)))) throw new Error(`먼저 [보관하기]로 ${y}학년도 기록을 파일로 보관해 주세요`);
    const counts = dcounts(y, s.gone);
    areas.forEach((a) => { s.gone[`${y}.${a}`] = true; });
    s.log.push({ year: y, kind: 'close', areas, by: '연습', at: new Date().toLocaleString('sv-SE').slice(0, 16), counts }); dsave(s);
    return { counts: Object.fromEntries(areas.map((a) => [a, counts[a]])), files: [] };
  },
};

// ───────── ① 보관 파일 만들기
const dataUrlBytes = (u) => { const m = /^data:image\/\w+;base64,(.+)$/.exec(String(u ?? '')); if (!m) return null; const b = atob(m[1]); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };
async function sheetsOf(k, list, out, dir) {
  const rows = [];
  if (k === 'gr') {
    rows.push(['성적확인서', '작은 제목', '올린 선생님', '학번', '이름', '모둠', '서명', '서명 시각']);
    for (const g of list) for (const r of g.rows ?? []) {
      rows.push([g.title, g.subtitle ?? '', g.owner_name ?? '', r.code, r.name, r.team ?? '', r.sign ? '함' : '', day(r.signed_at)]);
      const png = dataUrlBytes(r.sign); if (png) out[`${dir}/서명_${safe(g.title)}/${safe(r.code)}_${safe(r.name)}.png`] = png;
    }
  } else if (k === 'lt') {
    rows.push(['문서', '대상', '올린 선생님', '올린 날', '학번', '이름', '제출 시각']);
    for (const d of list) for (const s of d.subs ?? []) {
      rows.push([d.title, d.target === 'teacher' ? '선생님' : '학생', d.by_name ?? '', day(d.created_at), s.code ?? '', s.name ?? '', day(s.at)]);
      for (const m of s.marks ?? []) { const png = dataUrlBytes(m.png); if (png) out[`${dir}/서명_${safe(d.title)}/${safe(s.code || s.name)}_${safe(s.name)}_${(m.page ?? 0) + 1}쪽.png`] = png; }
    }
  } else if (k === 'nb') {
    rows.push(['종류', '과목', '제목', '대상 학년', '올린 사람', '올린 날', '첨부']);
    for (const p of list) rows.push([p.kind, p.subject ?? '', p.title, (p.grades ?? []).join(', '), p.by_name ?? '', day(p.created_at), (p.files ?? []).map((f) => f.name).join(', ')]);
  } else if (k === 'jn') {
    rows.push(['저널', '교과', '선생님', '학번', '이름', '날짜', '쓴 글', '피드백', '사진 · 영상']);
    for (const b of list) for (const e of b.entries ?? []) rows.push([b.title, b.subject, b.by_name ?? '', e.code ?? '', e.name ?? '', e.day, (e.items ?? []).map((x) => `[${x.label}] ${x.text}`).join('\n'), e.feedback ?? '', (e.files ?? []).map((f) => f.name).join(', ')]);
  } else if (k === 'as') {
    rows.push(['프로그램', '강사', '학번', '이름', '출석한 날 수', '수업한 날 수']);
    for (const p of list) for (const s of p.students ?? []) rows.push([p.name, p.teacher ?? '', s.code, s.name, String((p.sessions ?? []).filter((x) => Number(x.marks?.[s.code] ?? 0) > 0).length), String((p.sessions ?? []).length)]);
  } else if (k === 'dy') {
    rows.push(['학번', '이름', '활동', '상태', '제출일', '성찰 제출', '최종 확인']);
    for (const p of list) rows.push([p.code ?? '', p.name ?? '', [p.menu?.subject, p.menu?.unit].filter(Boolean).join(' · '), p.status ?? '', day(p.submitted_at), p.refl ? '함' : '', p.refl?.final ? '확인' : '']);
  } else if (k === 'at') {
    // 회현 아틀라스: 과목별 최종 단계 · 등급 · 의견 (한 줄에 한 과목), 총괄평가 점수와 공동체 프로젝트는 따로
    const BOUNDS = [[1, 5, 1], [6, 9, 2], [10, 14, 3], [15, 18, 4], [19, 23, 5], [24, 27, 6], [28, 32, 7]];
    const grade = (lv) => { const v = ['A', 'B', 'C', 'D'].map((c) => lv[c]).filter((x) => x != null); if (v.length < 4) return ''; const s = v.reduce((a, b) => a + b, 0); return String((BOUNDS.find(([lo, hi]) => s >= lo && s <= hi) || [0, 0, ''])[2]); };
    // 학기: 1 · 2 = 그 학기, 0(또는 없음) = 학년 종합 (아틀라스 db/0007)
    const SEM = { 0: '학년 종합', 1: '1학기', 2: '2학기' }, semOf = (x) => Number(x?.semester) || 0;
    rows.push(['학번', '이름', '학기', '과목', 'A', 'B', 'C', 'D', '합계', 'MYP 등급', '과목 의견', '담임 의견']);
    const sc = [['학번', '이름', '학기', '과목', '단원', '총괄평가 과제', '날짜', '기준', '점수', '메모']], pj = [['학번', '이름', '프로젝트', '지도교사', '마감', '진행 상태', '할 일', '메모']];
    for (const s of list) {
      const keys = [...new Set([...(s.finals ?? []).map((f) => `${semOf(f)}|${f.subject}`), ...(s.comments ?? []).map((c) => `${semOf(c)}|${c.subject}`)])]
        .map((k) => { const i = k.indexOf('|'); return [Number(k.slice(0, i)), k.slice(i + 1)]; })
        .sort((a, b) => (a[0] || 9) - (b[0] || 9) || a[1].localeCompare(b[1]));
      const sems = [...new Set(keys.map(([m]) => m))];
      if (!keys.length) rows.push([s.code, s.name, '', '', '', '', '', '', '', '', '', '']);
      for (const m of sems) {
        const home = (s.comments ?? []).find((c) => !c.subject && semOf(c) === m)?.comment ?? '';
        const subs = keys.filter(([k, sub]) => k === m && sub).map(([, sub]) => sub);
        if (!subs.length) rows.push([s.code, s.name, SEM[m], '', '', '', '', '', '', '', '', home]);
        for (const sub of subs) {
          const lv = Object.fromEntries((s.finals ?? []).filter((f) => f.subject === sub && semOf(f) === m).map((f) => [f.criterion, f.level]));
          const sum = ['A', 'B', 'C', 'D'].reduce((n, c) => n + (lv[c] ?? 0), 0);
          rows.push([s.code, s.name, SEM[m], sub, ...['A', 'B', 'C', 'D'].map((c) => String(lv[c] ?? '')), String(sum || ''), grade(lv), (s.comments ?? []).find((c) => c.subject === sub && semOf(c) === m)?.comment ?? '', home]);
        }
      }
      for (const x of s.scores ?? []) sc.push([s.code, s.name, SEM[semOf(x)] ?? '', x.subject, x.unit, x.task, day(x.date), x.criterion, String(x.score), x.note ?? '']);
      for (const p of s.projects ?? []) pj.push([s.code, s.name, p.title ?? '', p.supervisor ?? '', day(p.due), p.status ?? '', (p.todos ?? []).map((d) => (d.done ? '[완료] ' : '[ ] ') + d.text).join('\n'), p.notes ?? '']);
    }
    out[`${dir}/총괄평가_점수.xlsx`] = new Uint8Array(await (await makeXlsx(sc, sc[0].map(() => 16))).arrayBuffer());
    if (pj.length > 1) out[`${dir}/공동체_프로젝트.xlsx`] = new Uint8Array(await (await makeXlsx(pj, pj[0].map(() => 16))).arrayBuffer());
  }
  out[`${dir}/${safe(label(k))}.xlsx`] = new Uint8Array(await (await makeXlsx(rows, rows[0].map(() => 16))).arrayBuffer());
  out[`${dir}/원본_서버기록_${k}.json`] = JSON.stringify(list, null, 1);
}

// 보관할 파일들을 모은다: { "폴더/…/파일 이름": 내용 }. 폴더는 영역 폴더와 그 아래 한 단계까지 (웍스에 그대로 펼쳐 넣을 수 있게)
async function collect(year, areas, withFiles, say) {
  const out = {}, counts = {}, failed = [];
  let files = [];
  for (const [i, k] of areas.entries()) {
    const list = [];
    for (;;) {
      say(`${label(k)} 받는 중… (${i + 1} / ${areas.length}) ${list.length}개`);
      const part = await yes.page(year, k, list.length);
      list.push(...part);
      if (part.length < PAGE) break;
    }
    counts[k] = list.length;
    const dir = `${two(i + 1)}_${safe(label(k))}`;
    await sheetsOf(k, list, out, dir);
    if (k === 'lt') for (const d of list) for (const [n, p] of (d.paths ?? []).entries()) files.push({ bucket: 'letters', path: p, to: `${dir}/문서_${safe(d.title)}/${n + 1}쪽.jpg` });
    if (k === 'nb') for (const p of list) for (const f of p.files ?? []) files.push({ bucket: 'notice', path: f.path, to: `${dir}/첨부_${safe(p.title)}/${safe(f.name)}`, size: f.size });
  }
  let got = 0;
  if (withFiles && files.length && !DEMO) {
    const total = files.reduce((n, f) => n + (f.size || 300000), 0);
    if (total > MAX_FILES) throw new Error('첨부 파일이 너무 많아 한꺼번에 묶을 수 없습니다. "첨부 파일도 함께"를 끄고 다시 해 주세요.');
    const c = await client();
    for (const [i, f] of files.entries()) {
      say(`첨부 파일 받는 중 ${i + 1} / ${files.length}`);
      const { data, error } = await c.storage.from(f.bucket).download(f.path);
      if (error || !data) { failed.push(f.to); continue; }
      out[f.to] = new Uint8Array(await data.arrayBuffer()); got++;
    }
  }
  out['읽어보세요.txt'] = [
    `회현 아고라 ${year}학년도 기록 보관` + (DEMO ? ' (연습 모드 — 꾸며 낸 자료)' : ''),
    `만든 때: ${new Date().toLocaleString('ko-KR')}`,
    '',
    '■ 조심할 점',
    '학생 이름 · 학번 · 성적 · 서명이 들어 있습니다. 학교 네이버 웍스 공용 드라이브의',
    `"회현 아고라 / ${year}학년도 / 학년도 정리" 처럼 접근이 제한된 곳에만 두고, 메신저 · 메일로 보내지 마세요.`,
    '이 컴퓨터에 zip 으로 받았다면 웍스에 올린 뒤 지워 주세요.',
    '',
    '■ 들어 있는 것 (영역마다 폴더 하나: 엑셀 = 보기 쉬운 표, 서명_… = 서명 그림, 문서_… · 첨부_… = 원래 파일, 원본_서버기록 = 서버 기록 그대로)',
    ...areas.map((k) => `  ${label(k)}: ${counts[k]}개`),
    withFiles ? `  첨부 파일(통신문 쪽 그림 · 알림판 첨부): ${got}개` : '  첨부 파일은 넣지 않았습니다',
    ...(failed.length ? ['', `■ 받지 못한 첨부 파일 ${failed.length}개`, ...failed.map((x) => '  ' + x)] : []),
    '',
    '■ 프로세스 저널의 사진 · 영상은 담당 선생님의 구글 드라이브에 그대로 있습니다(이 파일에는 이름만 들어 있습니다).',
    '■ 회현 아틀라스는 학생 기록(점수 · 최종 단계 · 의견 · 공동체 프로젝트)만 담았습니다. 단원 · 과제 · TSC 같은 수업 설계 자료는 아틀라스에 그대로 남습니다.',
  ].join('\r\n');
  return { out, counts, failed: failed.length };
}
async function buildArchive(year, areas, withFiles, say) {
  const r = await collect(year, areas, withFiles, say);
  say('파일 하나로 묶는 중…');
  const name = `회현아고라_${year}학년도_기록보관_${stamp()}.zip`;
  return { name, blob: new Blob([await zip(r.out)], { type: 'application/zip' }), counts: r.counts, failed: r.failed };
}

// ───────── 화면 (첫 화면의 접히는 칸)
let opened = false, note = '', picked = {}, typed = {}, withFiles = true;
export function yearPanel() {
  const body = h('div', { class: 'pad yr' });
  const say = (t) => { note = t; const n = body.querySelector('.yr-note'); if (n) n.textContent = t; };
  async function load() {
    body.replaceChildren(h('p', { class: 'hint' }, '불러오는 중…'));
    let st;
    try { st = await yes.status(); } catch (e) { body.replaceChildren(h('p', { class: 'hint' }, e?.message || String(e))); return; }
    body.replaceChildren(
      h('p', { class: 'hint' }, `학년도가 끝나면 그 학년도의 학생 관련 기록을 먼저 파일로 보관(학교 네이버 웍스)한 뒤 서버에서 지웁니다. 지금은 ${st.current}학년도입니다. 끝난 학년도만 지울 수 있고, 보관한 지 7일 안에만 지울 수 있습니다.`),
      h('p', { class: 'hint' }, '그대로 두는 것: 선생님 · 학생 명단, 온라인 교무실 자료, 주간업무계획, 이수증, 방 설정.'),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: withFiles, onchange: (e) => { withFiles = e.target.checked; } }), ' 보관할 때 통신문 쪽 그림 · 알림판 첨부 파일도 함께'),
      ...st.years.map((y) => yearBox(y, st.current)),
      h('p', { class: 'hint yr-note', role: 'status' }, note));
  }
  function yearBox(y, current) {
    const total = AREAS.reduce((n, [k]) => n + (y.counts[k]?.[0] ?? 0), 0), done = y.year < current;
    const pick = (picked[y.year] ??= Object.fromEntries(AREAS.map(([k]) => [k, (y.counts[k]?.[0] ?? 0) > 0])));
    const areas = () => AREAS.map(([k]) => k).filter((k) => pick[k]);
    const fresh = y.archived?.fresh && areas().length > 0 && areas().every((k) => y.archived.areas.includes(k));
    return h('div', { class: 'yr-year' },
      h('h4', {}, `${y.year}학년도`, ' ', h('span', { class: 'tag' + (done ? '' : ' gray') }, done ? '끝난 학년도' : '지금 학년도')),
      h('div', { class: 'yr-areas' }, AREAS.map(([k, name, u1, u2]) => h('label', { class: 'check' },
        h('input', { type: 'checkbox', checked: pick[k], disabled: !(y.counts[k]?.[0] > 0), onchange: (e) => { pick[k] = e.target.checked; load(); } }),
        ` ${name} `, h('small', {}, `${y.counts[k]?.[0] ?? 0}${u1} · ${y.counts[k]?.[1] ?? 0}${u2}`)))),
      y.archived && h('p', { class: 'hint' }, `마지막 보관: ${y.archived.at} · ${y.archived.by || ''} · ${(y.archived.areas ?? []).map(label).join(', ')}${y.archived.place ? ' · ' + y.archived.place : ''}${y.archived.fresh ? '' : ' (7일이 지나 정리하려면 다시 보관해야 합니다)'}`),
      y.closed && h('p', { class: 'hint' }, `정리함: ${y.closed.at} · ${y.closed.by || ''} · ${(y.closed.areas ?? []).map(label).join(', ')}`),
      total === 0 ? h('p', { class: 'hint' }, '정리할 기록이 없습니다.') : h('div', { class: 'acts' },
        h('button', { class: 'btn small', onclick: (e) => archive(e.currentTarget, y.year, areas()) }, '① 보관하기 (zip 내려받기)'),
        h('button', { class: 'btn small ghost', onclick: (e) => toWorks(e.currentTarget, y.year, areas()) }, '① 웍스에 바로 보관하기'),
        done && h('span', { class: 'yr-close' },
          h('input', { class: 'yr-typed', placeholder: `${y.year}학년도 정리`, value: typed[y.year] ?? '', oninput: (e) => { typed[y.year] = e.target.value; } }),
          h('button', { class: 'btn small danger', disabled: !fresh, title: fresh ? '' : '먼저 고른 영역을 모두 보관해 주세요', onclick: (e) => close(e.currentTarget, y.year, areas()) }, '② 서버에서 지우기'))),
      done && !fresh && total > 0 && h('p', { class: 'hint' }, '② 는 고른 영역을 7일 안에 ① 로 보관한 뒤에 누를 수 있습니다.'));
  }
  async function archive(btn, year, areas) {
    if (!areas.length) return tell('보관할 영역을 골라 주세요.');
    if (!sure(`${year}학년도 ${areas.map(label).join(', ')} 기록을 zip 파일로 내려받습니다.\n학생 이름 · 성적 · 서명이 들어 있으니 공용 컴퓨터라면 받지 마세요. 계속할까요?`)) return;
    btn.disabled = true;
    try {
      const r = await buildArchive(year, areas, withFiles, say);
      saveBlob(r.blob, r.name);
      await yes.archived(year, areas, `내려받기: ${r.name}`);
      note = `보관 파일을 내려받았습니다: ${r.name}${r.failed ? ` (받지 못한 첨부 ${r.failed}개 — 파일 안의 읽어보세요.txt)` : ''}. 학교 네이버 웍스 공용 드라이브 "회현 아고라 / ${year}학년도 / 학년도 보관" 에 올리고, 이 컴퓨터의 파일은 지워 주세요.`;
      await load();
    } catch (e) { note = ''; tell(e?.message || String(e)); await load(); }
  }
  // 웍스에 바로 보관: zip 으로 묶지 않고, 웍스 공용 드라이브 "회현 아고라 / ○○학년도 / 학년도 정리" 아래에 폴더째 펼쳐 넣는다
  //   예) 학년도 정리 / 01_성적확인서 · 서명 / 성적확인서 · 서명.xlsx,  학년도 정리 / 01_성적확인서 · 서명 / 서명_1학기 미술 / 3101_김하늘.png
  //   파일마다 works-api.js 의 works.putFile 을 부른다 (폴더는 3단계까지 → 학년도 정리 / 영역 / 그 아래 한 단계)
  async function toWorks(btn, year, areas) {
    if (!areas.length) return tell('보관할 영역을 골라 주세요.');
    if (!sure(`${year}학년도 ${areas.map(label).join(', ')} 기록을 학교 네이버 웍스 공용 드라이브\n"회현 아고라 / ${year}학년도 / 학년도 정리" 에 폴더별로 바로 넣습니다.\n파일이 많으면 몇 분 걸리니 이 화면을 닫지 마세요. 계속할까요?`)) return;
    btn.disabled = true;
    try {
      const mod = await import('./works-api.js').catch(() => null);
      if (typeof mod?.works?.putFile !== 'function') throw new Error('네이버 웍스 보관 기능이 아직 설치되지 않았습니다. [보관하기 (zip 내려받기)]를 써 주세요.');
      const r = await collect(year, areas, withFiles, say);
      const MIME = { xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', json: 'application/json', txt: 'text/plain', png: 'image/png', jpg: 'image/jpeg' };
      // 폴더마다 묶는다: 폴더의 첫 파일을 먼저 넣어 폴더를 만든 뒤, 나머지는 4개씩 함께 넣는다 (같은 폴더가 두 번 생기지 않게)
      const byDir = new Map();
      for (const [path, data] of Object.entries(r.out)) {
        const parts = path.split('/'), name = parts.pop(), key = parts.join('/');
        if (!byDir.has(key)) byDir.set(key, []);
        byDir.get(key).push({ name, data, folders: ['학년도 정리', ...parts], core: !/\/(서명|문서|첨부)_/.test('/' + path) });
      }
      const all = [...byDir.values()].flat(), failed = [];
      let done = 0;
      const put = async (x) => {
        const type = MIME[x.name.split('.').pop().toLowerCase()] ?? 'application/octet-stream';
        try { await mod.works.putFile(new File([x.data], x.name, { type }), { year: `${year}학년도`, folders: x.folders }); }
        catch (e) { if (x.core || /409|끊겼|연결/.test(e?.message ?? '')) throw e; failed.push(`${x.folders.slice(1).join('/')}/${x.name}`); }
        say(`웍스에 넣는 중… ${++done} / ${all.length}`);
      };
      for (const list of byDir.values()) {
        await put(list[0]);
        for (let i = 1; i < list.length; i += 4) await Promise.all(list.slice(i, i + 4).map(put));
      }
      const place = `네이버 웍스: 회현 아고라 / ${year}학년도 / 학년도 정리 (파일 ${done - failed.length}개)`;
      await yes.archived(year, areas, place);
      note = `웍스에 보관했습니다 (${place})${failed.length ? ` · 넣지 못한 그림 · 첨부 ${failed.length}개: ${failed.slice(0, 5).join(', ')}${failed.length > 5 ? ' …' : ''}` : ''}${r.failed ? ` · 서버에서 받지 못한 첨부 ${r.failed}개` : ''}. 같은 학년도를 다시 보관하면 같은 폴더에 이름 뒤 번호가 붙은 파일이 더 생깁니다.`;
      await load();
    } catch (e) { note = ''; tell(`웍스에 다 넣지 못했습니다. 넣은 파일은 웍스에 남아 있고, 보관 기록은 남기지 않았습니다.\n${e?.message || String(e)}`); await load(); }
  }
  async function close(btn, year, areas) {
    const text = (typed[year] ?? '').trim();
    if (text !== `${year}학년도 정리`) return tell(`확인 칸에 "${year}학년도 정리" 라고 적어 주세요.`);
    if (!sure(`${year}학년도의 ${areas.map(label).join(', ')} 기록을 서버에서 지웁니다.\n지운 기록은 홈페이지에서 되살릴 수 없고, 보관한 zip 파일에만 남습니다.\n웍스에 보관 파일을 올린 것을 확인했나요?`)) return;
    btn.disabled = true;
    try {
      const r = await yes.close(year, areas, text);
      let removed = 0, left = 0;
      if (!DEMO && r.files?.length) {          // 통신문 쪽 그림 · 알림판 첨부를 보관함에서도 지운다
        const c = await client(), by = {};
        for (const f of r.files) (by[f.bucket] ??= []).push(f.path);
        for (const [bucket, paths] of Object.entries(by)) for (let i = 0; i < paths.length; i += 100) {
          const part = paths.slice(i, i + 100), { error } = await c.storage.from(bucket).remove(part);
          if (error) left += part.length; else removed += part.length;
        }
      }
      typed[year] = '';
      note = `${year}학년도 정리를 마쳤습니다: ${Object.entries(r.counts ?? {}).map(([k, v]) => `${label(k)} ${v?.[0] ?? 0}개`).join(', ')}${removed ? ` · 첨부 파일 ${removed}개` : ''}${left ? ` · 지우지 못한 첨부 ${left}개(다시 정리할 필요는 없고, 백업에서 보입니다)` : ''}.`;
      await load();
    } catch (e) { tell(e?.message || String(e)); await load(); }
  }
  const box = h('details', { class: 'panel fold', open: opened, ontoggle: (e) => { opened = e.target.open; if (opened) load(); } },
    h('summary', {}, '지난 학년도 기록 정리', h('span', {}, '끝난 학년도의 학생 기록을 보관한 뒤 서버에서 지웁니다')), body);
  if (opened) load();
  return box;
}
