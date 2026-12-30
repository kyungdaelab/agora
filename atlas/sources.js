// 자료 연결 · AI 설정 화면 (#/sources)
//   선생님이 AI 에게 읽힐 자료를 미리 모아 두는 곳: 구글 드라이브(문서 · 시트 · 슬라이드 · 글 파일)에서 고르거나 글을 붙여 넣는다.
//   자료는 연결한 선생님만 보고 쓴다. 가져올 때 개인정보로 보이는 것(이름 · 학번 열, 메일, 전화번호)을 걸러 낸다.
import { h, run, fmtDate, fill } from './dom.js';
import { sure, tell } from './ask.js';
import { api, DEMO } from './api.js';

const KIND = { doc: '구글 문서', sheet: '구글 시트', slides: '구글 슬라이드', file: '글 파일', text: '붙여 넣은 글' };

export async function mountSources(root, me) {
  // 구글에서 돌아왔으면 연결을 먼저 마무리한다
  let notice = '';
  try { const r = await api.googleFinish(); if (r) notice = `구글 드라이브(${r.email})를 연결했습니다. 이제 [드라이브에서 고르기]로 자료를 가져오세요.`; }
  catch (e) { notice = e.message; }

  async function draw() {
    const [st, list] = await Promise.all([api.status().catch((e) => ({ error: e.message })), api.sources().catch(() => [])]);
    const err = h('p', { class: 'err', role: 'alert' });
    fill(root, 
      h('div', { class: 'ed-head' }, h('div', {}, h('p', { class: 'eyebrow' }, 'AI 자동 채우기 준비'), h('h1', {}, '자료 연결 · AI 설정'))),
      notice && h('p', { class: 'note' }, notice),
      st.error && h('p', { class: 'note warn' }, st.error),
      h('div', { class: 'cards2' },
        // ① 구글 드라이브
        h('section', { class: 'card' },
          h('h2', {}, '① 구글 드라이브 연결'),
          h('p', { class: 'muted small' }, '이 사이트에는 "선생님이 직접 고른 파일만" 읽는 권한(drive.file)만 줍니다. 드라이브의 다른 파일은 볼 수 없습니다.'),
          st.google
            ? h('div', {}, h('p', {}, '연결됨: ', h('b', {}, st.google.email)),
                h('div', { class: 'row' },
                  h('button', { type: 'button', class: 'btn', onclick: (e) => run(e.currentTarget, () => pick(), err) }, '드라이브에서 고르기'),
                  h('button', { type: 'button', class: 'btn ghost small', onclick: (e) => { if (sure('구글 드라이브 연결을 끊을까요? 이미 가져온 자료는 그대로 남습니다.')) run(e.currentTarget, async () => { await api.googleDisconnect(); draw(); }, err); } }, '연결 끊기')))
            : h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn', onclick: (e) => run(e.currentTarget, async () => { await api.googleConnect(); if (DEMO) draw(); }, err) }, '구글 드라이브 연결')),
          err),
        // ② AI 열쇠
        keyCard(st)),
      // ③ 자료 목록
      h('section', { class: 'card' },
        h('h2', {}, `② 연결한 자료 · ${list.length}개`),
        list.length ? h('ul', { class: 'src-list' }, list.map((s) => h('li', {},
          h('div', {}, h('b', {}, s.title), h('p', { class: 'muted small' }, `${KIND[s.kind] || s.kind} · ${Number(s.chars || 0).toLocaleString()}자 · ${fmtDate(s.fetchedAt)} 가져옴`),
            s.note && h('p', { class: 'small privacy' }, '🔒 ' + s.note)),
          h('div', { class: 'row' },
            h('button', { type: 'button', class: 'btn ghost small', onclick: (e) => run(e.currentTarget, async () => showText(s.title, await api.sourceText(s.id))) }, 'AI 가 읽는 글 보기'),
            s.kind !== 'text' && h('button', { type: 'button', class: 'btn ghost small', onclick: (e) => run(e.currentTarget, async () => { await api.refreshSource(s.id); draw(); }) }, '다시 읽기'),
            h('button', { type: 'button', class: 'btn danger small', onclick: (e) => { if (sure(`'${s.title}' 자료를 뺄까요? 드라이브의 원본 파일은 그대로입니다.`)) run(e.currentTarget, async () => { await api.deleteSource(s.id); draw(); }); } }, '빼기')))))
          : h('p', { class: 'muted' }, '아직 없습니다. 드라이브에서 고르거나 아래에 글을 붙여 넣으세요.')),
      // ④ 붙여 넣기
      pasteCard(),
      h('section', { class: 'card soft' }, h('h2', {}, '개인정보 지키기'),
        h('ul', { class: 'small' },
          h('li', {}, '학생 명단 · 성적표 같은 파일은 연결하지 마세요. 교육과정 문서, 지난 단원 메모, 수업 자료 목록처럼 수업 설계 자료만 연결합니다.'),
          h('li', {}, '시트를 가져올 때 첫 줄 제목이 이름 · 성명 · 학번 · 학생 · 번호 · 메일 · 연락처 · 전화 · 주소인 열은 통째로 뺍니다.'),
          h('li', {}, '글 속의 메일 주소 · 전화번호 · 주민번호 모양은 지우고, 회현 아고라 학생 명단에 있는 이름 · 학번은 AI 에게 보내기 직전에 "(학생)"으로 바꿉니다.'),
          h('li', {}, '[AI 가 읽는 글 보기]로 실제로 보내는 글을 언제든 확인할 수 있습니다.'))));
  }

  // AI 열쇠: 학교 공용 열쇠(총 관리자가 넣음)를 모두가 기본으로 쓰고, 원하는 선생님만 본인 열쇠로 바꾼다
  function keyCard(st) {
    const err = h('p', { class: 'err', role: 'alert' });
    const keyInput = (label) => h('input', { type: 'password', autocomplete: 'off', placeholder: 'AIza… 또는 AQ.… 로 시작하는 열쇠', 'aria-label': label });
    const using = st.myKey ? ['내 열쇠', '본인이 넣은 열쇠로 AI 를 씁니다'] : st.serverKey ? ['학교 공용 열쇠', '관리자가 넣어 둔 열쇠로 AI 를 씁니다. 따로 할 일은 없습니다'] : ['없음', '학교 공용 열쇠가 아직 없습니다. 관리자에게 알려 주세요'];
    const school = keyInput('학교 공용 Gemini 열쇠'), mine = keyInput('내 Gemini 열쇠');
    return h('section', { class: 'card' },
      h('h2', {}, 'AI 열쇠 (Google AI Studio · Gemini)'),
      h('div', { class: 'key-now' + (using[0] === '없음' ? ' none' : '') }, h('span', {}, '지금 쓰는 열쇠'), h('b', {}, using[0]), h('small', {}, using[1])),
      me?.admin && h('div', { class: 'key-box' },
        h('h3', {}, '학교 공용 열쇠 (총 관리자)'),
        h('p', { class: 'muted small' }, st.schoolKey ? '들어 있습니다. 바꾸려면 새 열쇠를 넣고 저장하세요.' : st.serverKey ? 'Supabase 비밀 값(GEMINI_API_KEY)에 예비 열쇠가 있습니다. 여기에 넣으면 이 열쇠를 먼저 씁니다.' : '아직 없습니다. aistudio.google.com 에서 만든 열쇠를 넣으세요.'),
        school,
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'btn small', onclick: (e) => run(e.currentTarget, async () => { await api.setSchoolKey(school.value); school.value = ''; draw(); }, err) }, '학교 열쇠 저장'),
          st.schoolKey && h('button', { type: 'button', class: 'btn danger small', onclick: (e) => { if (sure('학교 공용 열쇠를 지울까요? 본인 열쇠가 없는 선생님은 AI 를 쓸 수 없게 됩니다.')) run(e.currentTarget, async () => { await api.clearSchoolKey(); draw(); }, err); } }, '지우기'))),
      h('details', { class: 'key-box', open: st.myKey || null },
        h('summary', {}, h('b', {}, '내 열쇠 따로 쓰기 (선택)')),
        h('p', { class: 'muted small' }, '학교 열쇠 대신 본인 열쇠를 쓰고 싶을 때만 넣습니다. 지우면 다시 학교 공용 열쇠를 씁니다.'),
        mine,
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'btn ghost small', onclick: (e) => run(e.currentTarget, async () => { await api.setAiKey(mine.value); mine.value = ''; draw(); }, err) }, '내 열쇠 저장'),
          st.myKey && h('button', { type: 'button', class: 'btn danger small', onclick: (e) => { if (sure('내 열쇠를 지우고 학교 공용 열쇠로 돌아갈까요?')) run(e.currentTarget, async () => { await api.clearAiKey(); draw(); }, err); } }, '내 열쇠 지우기 (학교 열쇠로)'))),
      h('p', { class: 'muted small', style: 'margin-top:10px' }, '열쇠는 이 칸에만 넣으세요(메신저 · 메일 · AI 대화창 금지). 서버에만 저장되고 다시 보이지 않습니다. 무료 등급은 구글이 보낸 글을 서비스 개선에 쓸 수 있으니 학생 정보가 든 자료는 연결하지 마세요.'),
      err);
  }
  function pasteCard() {
    const err = h('p', { class: 'err', role: 'alert' });
    const title = h('input', { type: 'text', maxLength: 120, placeholder: '자료 이름 (예: 2027 미술과 협의 메모)', 'aria-label': '자료 이름' });
    const text = h('textarea', { rows: 6, placeholder: '구글 드라이브에 없는 글은 여기에 붙여 넣어 자료로 쓸 수 있습니다', 'aria-label': '자료 내용' });
    return h('section', { class: 'card' }, h('h2', {}, '③ 글 붙여 넣기'), title, text,
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn small', onclick: (e) => run(e.currentTarget, async () => { await api.addText(title.value, text.value); draw(); }, err) }, '자료로 저장')), err);
  }

  function showText(title, text) {
    const d = h('dialog', { class: 'ask wide' }, h('h3', {}, title), h('pre', { class: 'src-text' }, text || '(비어 있음)'),
      h('div', { class: 'ask-row' }, h('button', { type: 'button', class: 'btn', onclick: () => { d.close(); d.remove(); } }, '닫기')));
    document.body.append(d); d.showModal();
  }

  // 드라이브에서 고르기: 실제로는 구글 Picker 창, 연습 모드에서는 예시 파일 목록
  async function pick() {
    const t = await api.pickerToken();
    if (t.demo) return demoPicker(t.files);
    await loadPicker();
    const g = window.google;
    const views = [new g.picker.DocsView(g.picker.ViewId.DOCUMENTS), new g.picker.DocsView(g.picker.ViewId.SPREADSHEETS), new g.picker.DocsView(g.picker.ViewId.PRESENTATIONS),
      new g.picker.DocsView(g.picker.ViewId.DOCS).setMimeTypes('text/plain,text/markdown,text/csv')];
    let b = new g.picker.PickerBuilder().setOAuthToken(t.token).setDeveloperKey(t.key).setAppId(t.appId).setLocale('ko').setTitle('AI 에게 읽힐 자료 고르기')
      .enableFeature(g.picker.Feature.MULTISELECT_ENABLED).setCallback(async (data) => {
        if (data.action !== g.picker.Action.PICKED) return;
        const files = data.docs.map((d) => ({ id: d.id }));
        try { await api.importFiles(files); notice = `${files.length}개 파일을 가져왔습니다.`; } catch (e) { notice = e.message; }
        draw();
      });
    for (const v of views) b = b.addView(v);
    b.build().setVisible(true);
  }
  function demoPicker(files) {
    const chosen = new Set();
    const d = h('dialog', { class: 'ask wide' }, h('h3', {}, '드라이브에서 고르기 (연습 모드 예시 파일)'),
      h('p', { class: 'muted small' }, '실제 사이트에서는 구글의 파일 고르기 창이 뜹니다.'),
      files.map((f) => h('label', { class: 'chk' }, h('input', { type: 'checkbox', onchange: (e) => (e.target.checked ? chosen.add(f.id) : chosen.delete(f.id)) }), `${f.title} (${KIND[f.kind]})`)),
      h('div', { class: 'ask-row' },
        h('button', { type: 'button', class: 'btn ghost', onclick: () => { d.close(); d.remove(); } }, '취소'),
        h('button', { type: 'button', class: 'btn', onclick: async (e) => { if (!chosen.size) return; await run(e.currentTarget, async () => { await api.importFiles([...chosen].map((id) => ({ id }))); d.close(); d.remove(); notice = `${chosen.size}개 파일을 가져왔습니다.`; draw(); }); } }, '가져오기')));
    document.body.append(d); d.showModal();
  }
  draw();
}

let pickerReady = null;
function loadPicker() {
  return (pickerReady ??= new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = 'https://apis.google.com/js/api.js';
    s.onload = () => window.gapi.load('picker', { callback: ok, onerror: () => fail(new Error('구글 파일 고르기 창을 불러오지 못했습니다')) });
    s.onerror = () => { pickerReady = null; fail(new Error('구글 파일 고르기 창을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요')); };
    document.head.append(s);
  }));
}
