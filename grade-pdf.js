// 성적확인서 PDF 읽기 (학생마다 한 쪽씩인 양식. 예시는 sample-grade-sheet.pdf)
//   한 쪽의 모양:
//     제목 한 줄, 그 아래 한 줄(학교 · 반 · 과목 · 담당 교사)
//     "학년 · 반 · 번호  3학년 3반 1번 (3301)   이름 ○○○   확인일"
//     1. 국내 수행평가   — 표: 영역 | 평가 내용 | 배점 | 받은 점수, 마지막 줄 "합계"
//     2. IB MYP 평가     — 평가 기준 A~D, 성취 수준, 환산 점수, 환산 합계   (없어도 된다)
//     3. 선생님 피드백   — "잘한 점", "더 성장하려면" 같은 이름표 + 글
//     4. 학생 확인       — 여기부터는 읽지 않는다 (서명은 사이트에서 받는다)
//   글자가 들어 있는 PDF 만 읽을 수 있다. 종이를 찍거나 스캔한 PDF(그림)는 읽지 못한다.
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/';
export const PDF_COLS = ['구분', '영역 · IB 기준', '평가 내용', '배점', '받은 점수'];

// 한 쪽의 글자 조각 → 줄 목록. 줄 = { y, parts: [{ x, end, s }], text }
function toLines(items, height) {
  const lines = [];
  for (const it of items) {
    const s = it.str; if (!s.trim()) continue;
    const y = height - it.transform[5], x = it.transform[4];
    let line = lines.find((l) => Math.abs(l.y - y) <= 3);
    if (!line) lines.push(line = { y, parts: [] });
    line.parts.push({ x, end: x + (it.width || 0), s: s.trim() });
  }
  for (const l of lines) { l.parts.sort((a, b) => a.x - b.x); l.text = join(l.parts); }
  return lines.sort((a, b) => a.y - b.y);
}
// 조각을 한 줄 글로: 조각 사이가 떨어져 있으면 한 칸 띄운다. 쉼표 · 마침표 · 닫는 괄호 앞과 여는 괄호 뒤는 붙인다
function join(parts) {
  let out = '', end = null;
  for (const p of parts) {
    const gap = end == null ? 0 : p.x - end;
    out += (out && gap > 1.2 && !/^[,.)」』]/.test(p.s) && !/[(「『]$/.test(out) ? ' ' : '') + p.s;
    end = p.end;
  }
  return out.replace(/\s+/g, ' ').trim();
}
// 여러 줄로 넘어간 글을 한 문단으로: 줄 사이는 한 칸 띄우되, 다음 줄이 마침표 · 쉼표 · 닫는 괄호로 시작하면 붙인다
const glue = (list) => list.reduce((a, t) => a + (a && !/^[.,!?)\]」』]/.test(t) ? ' ' : '') + t, '');
const num = (s) => /^\d+(\.\d+)?$/.test(s);
const flat = (s) => s.replace(/\s/g, '');

function readPage(lines, n) {
  const fail = (what) => { throw new Error(`${n}쪽에서 ${what}을(를) 찾지 못했어요. 성적확인서 PDF 양식이 맞는지 확인해 주세요`); };
  const at = (re, from = 0) => lines.findIndex((l, i) => i >= from && re.test(flat(l.text)));
  const iInfo = at(/이름/);
  const i1 = at(/^1\./), i2 = at(/^2\./), i3 = at(/^3\./), i4 = at(/^4\./);
  if (iInfo < 0) fail('"이름" 줄'); if (i1 < 0) fail('"1." 로 시작하는 점수표'); if (i3 < 0) fail('"3." 로 시작하는 피드백');
  const endKr = i2 > i1 ? i2 : i3, endAll = i4 > i3 ? i4 : lines.length;

  // 학번과 이름: "(3301)" 이 있으면 그대로, 없으면 학년 · 반 · 번호 숫자로 만든다
  const info = lines[iInfo], it = info.text;
  const code = (/\((\d{4,6})\)/.exec(it) ?? [])[1] ?? (() => { const m = /(\d)\s*학년\s*(\d{1,2})\s*반\s*(\d{1,2})\s*번/.exec(it); return m ? m[1] + m[2] + m[3].padStart(2, '0') : ''; })();
  const k = info.parts.findIndex((p) => flat(p.s) === '이름'), stop = info.parts.findIndex((p, i) => i > k && /확인일/.test(p.s));
  const name = info.parts.slice(k + 1, stop < 0 ? undefined : stop).map((p) => p.s).join(' ').trim();

  const head = lines.slice(0, iInfo).map((l) => l.text);
  const page = { title: head[0] ?? '', subtitle: head.slice(1).join(' '), notes: [], row: { code, name, team: '', items: [], boxes: [] } };
  const items = page.row.items;

  // 1. 국내 수행평가: 줄 끝의 숫자 둘 = 배점 · 받은 점수. 앞의 글은 가장 넓게 벌어진 곳에서 영역 | 평가 내용으로 나눈다
  const group = lines[i1].text.replace(/^1\.\s*/, '').replace(/\s*\(.*$/, '') || '수행평가';
  let noting = false;   // ※ 안내 글이 다음 줄로 넘어간 경우 이어 붙인다
  for (const l of lines.slice(i1 + 1, endKr)) {
    if (l.text.startsWith('※')) { page.notes.push(l.text); noting = true; continue; }
    if (noting) { page.notes[page.notes.length - 1] += (/^[)\]」.,]/.test(l.text) ? '' : ' ') + l.text; continue; }
    if (/영역/.test(l.text) && /배점/.test(l.text)) continue;
    const nums = []; const words = [...l.parts];
    while (words.length && nums.length < 2 && (num(words.at(-1).s) || words.at(-1).s === '-')) nums.unshift(words.pop().s);
    if (nums.length < 2 || !words.length) continue;
    let cut = words.length, wide = 22;
    for (let i = 1; i < words.length; i++) { const g = words[i].x - words[i - 1].end; if (g > wide) { wide = g; cut = i; } }
    items.push([group, join(words.slice(0, cut)), join(words.slice(cut)), nums[0], nums[1]]);
  }
  if (!items.length) fail('영역별 점수');

  // 2. IB MYP 평가 (있을 때만): 기준 글자(A~D)의 가로 자리 순서대로 성취 수준 · 환산 점수를 짝짓는다
  if (i2 > 0 && i2 < i3) {
    const ib = lines.slice(i2 + 1, i3), find = (re) => ib.find((l) => re.test(flat(l.text)));
    const level = find(/^성취수준/), conv = find(/^환산점수/), total = find(/^환산합계/);
    // 기준 글자(A~D)는 "성취 수준" 줄 위에 있다. 칸이 두 줄이면("A 조사하기" 아래 "(체험 프로젝트)") "평가 기준" 글자와
    // 높이가 달라 다른 줄이 되므로, 줄 이름에 기대지 않고 글자의 자리로 찾는다
    const heads = level ? ib.filter((l) => l.y < level.y - 3) : [];
    const letters = heads.flatMap((l) => l.parts.map((p, i) => ({ l, p, i })).filter(({ p }) => /^[A-D](\s|$)/.test(p.s))).sort((a, b) => a.p.x - b.p.x);
    if (level && letters.length) {
      const names = letters.map(({ l, p, i }) => { const next = l.parts.findIndex((q, k) => k > i && /^[A-D](\s|$)/.test(q.s)); return `${p.s} ${join(l.parts.slice(i + 1, next < 0 ? undefined : next))}`.replace(/\s+/g, ' ').trim(); });
      // 숫자는 가장 가까운 줄 이름(성취 수준 · 환산 점수 · 환산 합계)의 값으로 본다. 칸 가운데에 놓여 줄 이름과 높이가 조금 달라도 된다
      const from = letters[0].p.x - 12, rowsOf = [level, conv, total].filter(Boolean), got = new Map(rowsOf.map((r) => [r, []]));
      for (const l of ib) for (const p of l.parts) {
        if (p.x < from || !(num(p.s) || p.s === '-')) continue;
        const near = rowsOf.reduce((a, r) => (Math.abs(r.y - l.y) < Math.abs(a.y - l.y) ? r : a));
        if (Math.abs(near.y - l.y) <= 12) got.get(near).push(p);
      }
      const vals = (r) => (r ? got.get(r).sort((a, b) => a.x - b.x).map((p) => p.s) : []);
      const lv = vals(level), cv = vals(conv), each = (/\((\d+)\)/.exec(conv?.text ?? '') ?? [])[1] ?? '';
      names.forEach((nm, j) => items.push(['IB MYP', nm, lv[j] == null ? '' : `성취 수준 ${lv[j]}`, cv[j] == null ? '8' : each, cv[j] ?? lv[j] ?? '']));
      if (total) {
        const sum = vals(total).at(-1), max = (/\((\d+)\s*점\s*만점/.exec(total.text) ?? [])[1] ?? '';
        if (sum != null && num(sum)) items.push(['IB MYP', '환산 합계', '', max, sum]);
        // 환산 방법 안내: "환산 합계" 줄과 그 아래로 이어지는 글 (합계 숫자는 뺀다)
        const tail = [];
        for (const l of ib.filter((x) => x.y >= total.y - 1)) {
          if (l.text.startsWith('※')) { page.notes.push(l.text); continue; }
          const t = join(l.parts.filter((p) => !(got.get(total).includes(p))));
          if (t) tail.push(t);
        }
        let how = glue(tail).replace(/^환산\s*합계\s*/, '');
        how = how.replace(/^\(?\s*\d+\s*점\s*만점\s*\)?\s*[·.,:]?\s*/, '').trim();
        if (how.endsWith(')') && how.split(')').length > how.split('(').length) how = how.slice(0, -1).trim();   // 앞에서 여는 괄호를 떼어 냈으면 닫는 괄호도 뗀다
        if (how) page.notes.push('※ IB 환산: ' + how);
      }
    }
  }

  // 3. 선생님 피드백: 왼쪽 좁은 칸의 글 = 이름표, 오른쪽 = 내용. 내용 줄은 가장 가까운 이름표에 붙인다
  const fb = lines.slice(i3 + 1, endAll).filter((l) => !l.text.startsWith('※'));
  const bodyX = Math.min(...fb.flatMap((l) => l.parts.filter((p) => p.x > 100).map((p) => p.x)));
  const labels = [], bodies = [];
  for (const l of fb) {
    const left = l.parts.filter((p) => p.x < bodyX - 5), right = l.parts.filter((p) => p.x >= bodyX - 5);
    if (left.length) labels.push({ y: l.y, title: join(left) });
    if (right.length) bodies.push({ y: l.y, text: join(right) });
  }
  if (labels.length) {
    const boxes = labels.map((b) => ({ title: b.title, body: [] }));
    for (const b of bodies) { let best = 0; labels.forEach((lb, i) => { if (Math.abs(lb.y - b.y) < Math.abs(labels[best].y - b.y)) best = i; }); boxes[best].body.push(b.text); }
    page.row.boxes = boxes.filter((b) => b.body.length).map((b) => ({ title: b.title, body: glue(b.body) })).slice(0, 6);
  } else if (bodies.length) page.row.boxes = [{ title: '선생님 피드백', body: glue(bodies.map((b) => b.text)) }];
  return page;
}

export async function parsePdf(bytes) {
  const pdfjs = await import(PDFJS + 'build/pdf.min.mjs').catch(() => { throw new Error('PDF를 읽는 도구를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 해 보세요'); });
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + 'build/pdf.worker.min.mjs';
  const pdf = await pdfjs.getDocument({ data: bytes, cMapUrl: PDFJS + 'cmaps/', cMapPacked: true, standardFontDataUrl: PDFJS + 'standard_fonts/' }).promise
    .catch(() => { throw new Error('PDF 파일을 열지 못했어요. 파일이 깨졌거나 암호가 걸려 있는지 확인해 주세요'); });
  const pages = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const pg = await pdf.getPage(n), lines = toLines((await pg.getTextContent()).items, pg.getViewport({ scale: 1 }).height);
    if (!lines.length) { if (!pages.length && n === pdf.numPages) throw new Error('PDF에 글자가 없어요. 종이를 찍거나 스캔한 PDF는 읽을 수 없습니다. 글자가 들어 있는 PDF로 올려 주세요'); continue; }
    if (!lines.some((l) => /이름/.test(l.text)) || !lines.some((l) => /^1\./.test(l.text))) continue;   // 표지 · 요약 쪽은 건너뛴다
    pages.push(readPage(lines, n));
  }
  if (!pages.length) throw new Error('학생별 성적 쪽을 찾지 못했어요. 성적확인서 PDF 양식이 맞는지 확인해 주세요 (양식 예시를 내려받아 견주어 보세요)');
  const rows = pages.map((p) => p.row);
  const bad = rows.find((r) => !/^\d{4,6}$/.test(r.code) || !r.name);
  if (bad) throw new Error(`학번이나 이름을 읽지 못한 학생이 있어요 (${bad.code || '학번 없음'} ${bad.name})`);
  const codes = rows.map((r) => r.code), twice = codes.find((c, i) => codes.indexOf(c) !== i);
  if (twice) throw new Error(`학번 ${twice} 이(가) 두 번 들어 있어요`);
  const first = pages[0];
  return { title: first.title.slice(0, 100) || '성적 확인서', subtitle: first.subtitle.slice(0, 200), note: first.notes.join('\n').slice(0, 1000), footer: '', cols: PDF_COLS, rows };
}
