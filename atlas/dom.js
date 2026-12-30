// 화면을 만드는 작은 도우미들
export function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'list') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(Infinity).filter((x) => x != null && x !== false));
  return e;
}

// 버튼을 누르면: 두 번 눌리지 않게 하고, 오류는 errBox(없으면 화면 안 알림)에 보여 준다
export async function run(btn, work, errBox) {
  if (btn?.disabled) return;
  if (btn) btn.disabled = true;
  if (errBox) errBox.textContent = '';
  try { return await work(); }
  catch (e) {
    console.warn(e);
    const msg = e?.message || String(e);
    if (errBox) errBox.textContent = msg; else (await import('./ask.js')).tell(msg);
  } finally { if (btn) btn.disabled = false; }
}

// root 안을 새 내용으로 바꾼다 (false · null · undefined 는 건너뜀)
export const fill = (root, ...kids) => root.replaceChildren(...kids.flat(Infinity).filter((x) => x != null && x !== false));

export const fmtDate = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`; };

// 화면 안 작은 탭 줄: subtabs([[주소, 이름], …], 지금 주소)
export const subtabs = (items, now) => h('nav', { class: 'subtabs', 'aria-label': '하위 메뉴' },
  items.map(([href, label]) => h('a', { href, class: now.startsWith(href) ? 'on' : '', 'aria-current': now.startsWith(href) ? 'page' : null }, label)));

// 주소의 ?뒤 값 읽기 (#/scores?task=…)
export const hashQuery = () => Object.fromEntries(new URLSearchParams((location.hash.split('?')[1] || '')));

// 글자를 파일로 내려받기 (CSV 등)
export function download(name, text, type = 'text/csv') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}