// 총 관리자 첫 화면의 개인정보 관리 칸 세 개 (db/0040_privacy_checklist.sql)
//   accountsPanel(): 계정 정리 — 졸업 · 전출 학생, 전출 · 퇴직 선생님 계정을 골라 지운다 (학운위 체크리스트 1-3, 3-1)
//   logsPanel():     이용 기록 점검 — 개인정보 자료 열람 · 관리 기록을 보고 [점검했습니다]. 보관 기간이 지난 기록은 열 때 지워진다 (2-1)
//   consentPanel():  사진 · 영상 보호자 동의 — 켜면 동의 명단의 학생만 저널에 사진 · 영상 · 소리 파일을 올린다 (4-1)
import { DEMO, rpc, client } from './api.js';
import { sure, tell } from './ask.js';

function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e) e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...kids.flat(2).filter((x) => x != null && x !== false));
  return e;
}
const call = (name, args) => rpc(name, args).catch((e) => {
  if (/sr_accounts|sr_logs|sr_photo|schema cache|does not exist/i.test(e.message)) throw new Error('서버에 0040_privacy_checklist.sql 을 아직 실행하지 않았습니다.');
  throw e;
});
const now = () => new Date().toLocaleString('sv-SE').slice(0, 16);
function fold(title, sub, load) {
  let opened = false;
  const body = h('div', { class: 'pad pa' });
  const box = h('details', { class: 'panel fold', ontoggle: (e) => { opened = e.target.open; if (opened) load(body); } },
    h('summary', {}, title, h('span', {}, sub)), body);
  return box;
}

// ───────── 연습 모드 자료 (꾸며 낸 이름)
const DK = 'sr_padmin_demo';
const dget = () => JSON.parse(localStorage.getItem(DK) || 'null') ?? {
  students: [
    { id: 's1', email: 's3101@demo.school', code: '3101', name: '김하늘', created: '2025-03-04', listed: false },
    { id: 's2', email: 's3102@demo.school', code: '3102', name: '이바다', created: '2025-03-04', listed: false },
    { id: 's3', email: 's2101@demo.school', code: '2101', name: '박구름', created: '2026-03-03', listed: true },
    { id: 's4', email: 's2102@demo.school', code: '2102', name: '최나무', created: '2026-03-03', listed: true },
  ],
  teachers: [
    { id: 't0', email: 'me@demo.school', name: '연습 관리자', duty: '정보부', status: 'approved', admin: true, me: true, created: '2025-03-01', listed: true },
    { id: 't1', email: 't1@demo.school', name: '홍길동', duty: '미술', status: 'approved', admin: false, me: false, created: '2025-03-01', listed: false },
    { id: 't2', email: 't2@demo.school', name: '성춘향', duty: '국어', status: 'approved', admin: false, me: false, created: '2026-03-02', listed: true },
  ],
  log: [], check: null, consent: { on: false, ok: ['s2101@demo.school'] },
  opens: [{ name: '홍길동', email: 't1@demo.school', title: '2학년 학생 명렬표', at: '2026-12-01 09:10' }],
};
const dput = (v) => localStorage.setItem(DK, JSON.stringify(v));

const srv = {
  accounts: async (kind) => {
    if (!DEMO) return call('sr_accounts', { p_kind: kind });
    const d = dget(); return kind === 'student' ? d.students : d.teachers;
  },
  remove: async (ids, confirm) => {
    if (!DEMO) return call('sr_accounts_delete', { p_ids: ids, p_confirm: confirm });
    if (confirm !== `계정 ${ids.length}개 삭제`) throw new Error(`확인 문구가 맞지 않습니다. "계정 ${ids.length}개 삭제" 라고 적어 주세요`);
    const d = dget();
    if (d.teachers.some((t) => ids.includes(t.id) && (t.admin || t.me))) throw new Error('관리자 계정은 지울 수 없습니다. 먼저 관리자에서 빼 주세요');
    const st = d.students.filter((s) => ids.includes(s.id)).length, te = d.teachers.filter((t) => ids.includes(t.id)).length;
    d.students = d.students.filter((s) => !ids.includes(s.id)); d.teachers = d.teachers.filter((t) => !ids.includes(t.id));
    if (st) d.log.unshift({ kind: 'student', n: st, by_name: '연습 관리자', at: now() });
    if (te) d.log.unshift({ kind: 'teacher', n: te, by_name: '연습 관리자', at: now() });
    dput(d);
    return { students: st, teachers: te, drive_left: st * 2, cert_paths: [] };
  },
  logs: async (check) => {
    if (!DEMO) return call('sr_logs', { p_check: !!check });
    const d = dget();
    if (check) { d.check = { at: now(), by: '연습 관리자' }; dput(d); }
    return { purged: 0, check: d.check, opens: d.opens, opens_30: d.opens.length, grades_30: { open: 12, pdf: 3 }, backups: [], years: [], accounts: d.log };
  },
  consent: async () => {
    if (!DEMO) return call('sr_photo_consent');
    const d = dget();
    return { on: d.consent.on, list: [...d.students].sort((a, b) => a.code.localeCompare(b.code)).map((s) => ({ email: s.email, code: s.code, name: s.name, ok: d.consent.ok.includes(s.email) })) };
  },
  consentSet: async (on, emails, ok, clear = false) => {
    if (!DEMO) return call('sr_photo_consent_set', { p_on: on, p_emails: emails, p_ok: ok, p_clear: clear });
    const d = dget();
    if (on != null) d.consent.on = on;
    if (clear) d.consent.ok = [];
    if (emails?.length) d.consent.ok = ok ? [...new Set([...d.consent.ok, ...emails])] : d.consent.ok.filter((e) => !emails.includes(e));
    dput(d);
  },
};

// ───────── 계정 정리
export function accountsPanel() {
  let kind = 'student', onlyOut = true, q = '', typed = '', list = [], note = '';
  const picked = new Set();
  return fold('계정 정리', '졸업 · 전출 학생, 전출 · 퇴직 선생님 계정을 지웁니다', async function load(body) {
    body.replaceChildren(h('p', { class: 'hint' }, '불러오는 중…'));
    try { list = await srv.accounts(kind); } catch (e) { body.replaceChildren(h('p', { class: 'hint' }, e?.message || String(e))); return; }
    draw();
    function draw() {
      const ql = q.trim().toLowerCase();
      const shown = list.filter((a) => (!onlyOut || !a.listed) && (!ql || [a.code, a.name, a.email, a.duty].some((x) => String(x ?? '').toLowerCase().includes(ql))));
      const can = (a) => !(a.admin || a.me);
      for (const id of [...picked]) if (!list.some((a) => a.id === id)) picked.delete(id);
      const n = picked.size, need = `계정 ${n}개 삭제`;
      body.replaceChildren(
        h('div', { class: 'acts pa-tabs' },
          ['student', 'teacher'].map((k) => h('button', { class: 'btn small' + (k === kind ? '' : ' ghost'), onclick: () => { kind = k; picked.clear(); typed = ''; load(body); } }, k === 'student' ? '학생 계정' : '선생님 계정'))),
        h('p', { class: 'hint' }, kind === 'student'
          ? '지우면 계정과 그 학생의 기록이 모두 지워집니다: 저널 글 · 사진 기록, 성적확인서 줄, 통신문 제출, SA 계획 · 성찰, 동아리 신청, 방과후 출석, 사진 동의. 학년도 정리를 하기 전이라면 먼저 [지난 학년도 기록 정리 → ① 보관하기]로 보관하세요. 학생 아이디 명단에서도 빠집니다.'
          : '지우면 계정 · 권한 · 이수증 · 구글 드라이브 연결이 지워집니다. 그 선생님이 만든 성적확인서 · 통신문 · 저널 · 알림판은 학교 기록이라 남습니다. 관리자 계정과 자기 계정은 지울 수 없습니다.'),
        h('div', { class: 'acts' },
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: onlyOut, onchange: (e) => { onlyOut = e.target.checked; draw(); } }),
            kind === 'student' ? ' 학생 아이디 명단에서 뺀 계정만 (졸업 · 전출)' : ' 허용 명단에서 뺀 계정만 (전출 · 퇴직)'),
          h('input', { class: 'pa-q', placeholder: '학번 · 이름 · 메일 찾기', value: q, oninput: (e) => { q = e.target.value; draw(); body.querySelector('.pa-q')?.focus(); } })),
        shown.length === 0 ? h('p', { class: 'hint' }, onlyOut ? '명단에서 뺀 계정이 없습니다.' : '계정이 없습니다.') : h('div', { class: 'pa-table' }, h('table', {},
          h('thead', {}, h('tr', {},
            h('th', {}, h('input', { type: 'checkbox', title: '보이는 계정 모두 고르기', checked: shown.filter(can).length > 0 && shown.filter(can).every((a) => picked.has(a.id)),
              onchange: (e) => { shown.filter(can).forEach((a) => (e.target.checked ? picked.add(a.id) : picked.delete(a.id))); draw(); } })),
            (kind === 'student' ? ['학번', '이름', '메일', '가입', '명단'] : ['이름', '담당', '메일', '상태', '명단']).map((t) => h('th', {}, t)))),
          h('tbody', {}, shown.map((a) => h('tr', { class: picked.has(a.id) ? 'on' : '' },
            h('td', {}, h('input', { type: 'checkbox', checked: picked.has(a.id), disabled: !can(a), title: can(a) ? '' : '관리자 · 자기 계정은 지울 수 없습니다',
              onchange: (e) => { e.target.checked ? picked.add(a.id) : picked.delete(a.id); draw(); } })),
            kind === 'student'
              ? [h('td', {}, a.code), h('td', {}, a.name), h('td', { class: 'pa-mail' }, a.email), h('td', {}, a.created)]
              : [h('td', {}, a.name, a.admin && h('span', { class: 'tag' }, '관리자'), a.me && h('span', { class: 'tag gray' }, '나')), h('td', {}, a.duty), h('td', { class: 'pa-mail' }, a.email),
                 h('td', {}, { approved: '승인', pending: '신청 중', rejected: '거절' }[a.status] ?? a.status)],
            h('td', {}, a.listed ? h('span', { class: 'tag gray' }, '있음') : h('span', { class: 'tag warn' }, '빠짐'))))))),
        n > 0 && h('div', { class: 'acts pa-del' },
          h('span', {}, `고른 계정 ${n}개 — 확인 문구:`),
          h('input', { placeholder: need, value: typed, oninput: (e) => { typed = e.target.value; } }),
          h('button', { class: 'btn small danger', onclick: async (e) => {
            if (typed.trim() !== need) { tell(`확인 문구 칸에 "${need}" 라고 적어 주세요.`); return; }
            if (!sure(`고른 계정 ${n}개를 지웁니다. 되돌릴 수 없습니다. 지울까요?`)) return;
            const b = e.currentTarget; b.disabled = true;
            try {
              const r = await srv.remove([...picked], typed.trim());
              let gone = 0, left = 0;
              if (!DEMO && r.cert_paths?.length) {
                const c = await client();
                for (let i = 0; i < r.cert_paths.length; i += 100) {
                  const part = r.cert_paths.slice(i, i + 100), { error } = await c.storage.from('certs').remove(part);
                  if (error) left += part.length; else gone += part.length;
                }
              }
              note = `지웠습니다: 학생 ${r.students}명 · 선생님 ${r.teachers}명${gone ? ` · 이수증 파일 ${gone}개` : ''}${left ? ` · 지우지 못한 이수증 파일 ${left}개` : ''}.`
                + (r.drive_left ? ` 담당 선생님 구글 드라이브에 그 학생들이 올린 파일 ${r.drive_left}개가 남아 있습니다. 드라이브의 저널 폴더(학번 · 이름 폴더)에서 지워 주세요.` : '');
              picked.clear(); typed = '';
              tell(note);
              await load(body);
            } catch (x) { tell(x?.message || String(x)); b.disabled = false; }
          } }, '고른 계정 지우기')),
        note && h('p', { class: 'hint', role: 'status' }, note));
    }
  });
}

// ───────── 이용 기록 점검
export function logsPanel() {
  return fold('이용 기록 점검', '개인정보 자료를 누가 언제 열었는지 보고 점검합니다', async function load(body, check = false) {
    body.replaceChildren(h('p', { class: 'hint' }, '불러오는 중…'));
    let r;
    try { r = await srv.logs(check); } catch (e) { body.replaceChildren(h('p', { class: 'hint' }, e?.message || String(e))); return; }
    const old = !r.check || (Date.now() - new Date(String(r.check.at).replace(' ', 'T')).getTime()) > 31 * 864e5;
    const g = r.grades_30 ?? {}, kinds = { open: '열람', key: '확인번호 입력', leave: '화면 나감', pdf: '인쇄 · PDF' };
    const admin = [
      ...(r.backups ?? []).map((x) => [x.at, '전체 백업', x.email]),
      ...(r.years ?? []).map((x) => [x.at, `${x.year}학년도 ${x.kind === 'close' ? '정리(서버에서 지움)' : '보관'}`, x.by_name]),
      ...(r.accounts ?? []).map((x) => [x.at, `${x.kind === 'student' ? '학생' : '선생님'} 계정 ${x.n}개 지움`, x.by_name]),
    ].sort((a, b) => String(b[0]).localeCompare(String(a[0]))).slice(0, 30);
    body.replaceChildren(
      h('p', { class: old ? 'pv-draft' : 'hint' }, r.check ? `마지막 점검: ${r.check.at} · ${r.check.by}` : '아직 점검한 적이 없습니다.', old ? ' — 한 달에 한 번 점검해 주세요.' : ''),
      h('p', { class: 'hint' }, '보관 기간: 열람 기록 1년, 관리 기록 3년. 기간이 지난 기록은 이 칸을 열 때 지워집니다.', r.purged ? ` (방금 ${r.purged}건 지움)` : ''),
      h('p', {}, `최근 30일: 온라인 교무실 개인정보 자료 열람 ${r.opens_30 ?? 0}회 · 성적확인서 ${Object.entries(g).map(([k, v]) => `${kinds[k] ?? k} ${v}회`).join(', ') || '기록 없음'}`),
      h('h4', {}, '개인정보 자료 열람 (최근 100건)'),
      (r.opens ?? []).length === 0 ? h('p', { class: 'hint' }, '기록이 없습니다.') : h('div', { class: 'pa-table' }, h('table', {},
        h('thead', {}, h('tr', {}, ['때', '이름', '메일', '자료'].map((t) => h('th', {}, t)))),
        h('tbody', {}, r.opens.map((x) => h('tr', {}, h('td', {}, x.at), h('td', {}, x.name), h('td', { class: 'pa-mail' }, x.email), h('td', {}, x.title)))))),
      h('h4', {}, '관리 기록'),
      admin.length === 0 ? h('p', { class: 'hint' }, '기록이 없습니다.') : h('div', { class: 'pa-table' }, h('table', {},
        h('thead', {}, h('tr', {}, ['때', '한 일', '한 사람'].map((t) => h('th', {}, t)))),
        h('tbody', {}, admin.map((x) => h('tr', {}, x.map((t) => h('td', {}, t))))))),
      h('p', { class: 'hint' }, '이상한 열람(업무와 상관없는 사람, 한밤중 대량 열람 등)이 있으면 개인정보 보호책임자에게 알리고 그 계정의 권한을 거둡니다.'),
      h('div', { class: 'acts' }, h('button', { class: 'btn small', onclick: () => load(body, true) }, '점검했습니다')));
  });
}

// ───────── 사진 · 영상 보호자 동의
export function consentPanel() {
  let q = '', paste = '';
  return fold('사진 · 영상 보호자 동의', '동의한 학생만 저널에 사진 · 영상을 올리게 합니다', async function load(body) {
    body.replaceChildren(h('p', { class: 'hint' }, '불러오는 중…'));
    let r;
    try { r = await srv.consent(); } catch (e) { body.replaceChildren(h('p', { class: 'hint' }, e?.message || String(e))); return; }
    const set = async (on, emails, ok, clear) => { try { await srv.consentSet(on, emails, ok, clear); } catch (x) { tell(x?.message || String(x)); } await load(body); };
    const ql = q.trim().toLowerCase();
    const shown = r.list.filter((s) => !ql || s.code.startsWith(ql) || s.name.toLowerCase().includes(ql) || s.email.includes(ql));
    const okN = r.list.filter((s) => s.ok).length;
    body.replaceChildren(
      h('p', { class: 'hint' }, '학기 초 가정통신문으로 「사진 · 영상 촬영 및 활용 동의서」를 받은 뒤, 동의한 학생을 여기에 표시합니다. 동의 확인을 켜면 명단에 없는 학생은 프로세스 저널에 사진 · 영상 · 소리 파일을 올릴 수 없고 글과 PDF 만 쓸 수 있습니다(서버가 막습니다).'),
      h('div', { class: 'acts' },
        h('span', { class: 'tag' + (r.on ? '' : ' gray') }, r.on ? '동의 확인 켜짐' : '동의 확인 꺼짐'),
        h('button', { class: 'btn small' + (r.on ? ' ghost' : ''), onclick: () => set(!r.on, null, null) }, r.on ? '끄기 (누구나 올리기)' : '켜기 (동의한 학생만)'),
        h('span', { class: 'hint' }, `동의 ${okN}명 / 전체 ${r.list.length}명`)),
      ...(r.list.length === 0 ? [h('p', { class: 'hint' }, '학생 아이디 명단이 비어 있습니다. 먼저 학생 명단을 올려 주세요.')] : [
        h('details', { class: 'pa-paste' }, h('summary', {}, '동의한 학생 학번을 한꺼번에 표시하기'),
          h('textarea', { rows: 3, placeholder: '학번을 줄바꿈 · 쉼표 · 띄어쓰기로 나눠 붙여 넣기 (예: 2101 2102 2105)', value: paste, oninput: (e) => { paste = e.target.value; } }),
          h('div', { class: 'acts' }, h('button', { class: 'btn small', onclick: async () => {
            const codes = new Set(paste.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean));
            const emails = r.list.filter((s) => codes.has(s.code)).map((s) => s.email);
            const miss = [...codes].filter((c) => !r.list.some((s) => s.code === c));
            if (!emails.length) { tell('명단에서 찾은 학번이 없습니다.'); return; }
            paste = '';
            await set(null, emails, true);
            tell(`${emails.length}명을 동의함으로 표시했습니다.${miss.length ? ` 명단에 없는 학번: ${miss.slice(0, 20).join(', ')}` : ''}`);
          } }, '동의함으로 표시'))),
        h('div', { class: 'acts' }, h('input', { class: 'pa-q', placeholder: '학번 앞자리(예: 21 = 2학년 1반) · 이름 찾기', value: q, oninput: (e) => { q = e.target.value; load(body).then(() => body.querySelector('.pa-q')?.focus()); } }),
          shown.length > 0 && h('button', { class: 'btn small ghost', onclick: () => set(null, shown.map((s) => s.email), true) }, `보이는 ${shown.length}명 모두 동의함`),
          shown.length > 0 && h('button', { class: 'btn small ghost', onclick: () => set(null, shown.map((s) => s.email), false) }, '보이는 학생 모두 해제')),
        h('div', { class: 'pa-table pa-tall' }, h('table', {},
          h('thead', {}, h('tr', {}, ['동의', '학번', '이름'].map((t) => h('th', {}, t)))),
          h('tbody', {}, shown.map((s) => h('tr', {},
            h('td', {}, h('input', { type: 'checkbox', checked: s.ok, onchange: (e) => set(null, [s.email], e.target.checked) })),
            h('td', {}, s.code), h('td', {}, s.name)))))),
        h('div', { class: 'acts' }, h('button', { class: 'btn small ghost', onclick: () => { if (sure('새 학년도를 위해 동의 명단을 모두 비웁니다. 비울까요?')) set(null, null, null, true); } }, '새 학년도: 명단 모두 비우기')),
      ]));
  });
}
