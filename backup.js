// 전체 백업: 총 관리자가 서버 자료를 zip 파일 하나로 내려받는다 (db/0029_backup.sql)
//   zip 안: 읽어보세요.txt, 표/<표 이름>.json (표마다 한 파일), 파일/<보관함>/<경로> (첨부 파일도 함께 받을 때만)
//   연습 모드에서는 이 컴퓨터에 남아 있는 연습 자료를 같은 모양으로 묶는다.
import { DEMO, rpc, client } from './api.js';
import { zip } from './xlsx.js';

const PAGE = 200;                       // 표를 한 번에 몇 줄씩 받을지
const MAX = 400 * 1024 * 1024;          // 첨부 파일을 함께 받을 수 있는 크기 (브라우저 기억 공간에 모두 올려야 해서)
const mb = (n) => (n / 1024 / 1024).toFixed(1) + 'MB';
const two = (n) => String(n).padStart(2, '0');
const stamp = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}_${two(d.getHours())}${two(d.getMinutes())}`;

// 서버에 0029 를 실행하기 전이면 알기 쉬운 말로 바꿔 준다
const call = (name, args) => rpc(name, args).catch((e) => {
  if (/sr_backup|schema cache|does not exist/i.test(e.message)) throw new Error('서버에 백업 기능이 아직 없습니다. db 폴더의 0029_backup.sql 을 Supabase 에서 한 번 실행해 주세요.');
  throw e;
});

async function demoTables() {
  const out = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key.startsWith('sr_')) continue;
    let value = localStorage.getItem(key);
    try { value = JSON.parse(value); } catch { /* 글 그대로 둔다 */ }
    out.push({ name: key, rows: Array.isArray(value) ? value : [value] });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

// withFiles: 첨부 파일도 함께. say(글): 진행 상황을 알려 줄 곳. 돌려주는 것: { name, blob, tables, rows, files, failed }
export async function makeBackup(withFiles, say = () => {}) {
  const now = new Date(), out = {}, failed = [];
  let tables = [];
  if (DEMO) tables = await demoTables();
  else {
    say('표 목록을 받는 중…');
    const list = await call('sr_backup_tables');
    for (const [i, t] of list.entries()) {
      say(`표 받는 중 ${i + 1} / ${list.length} · ${t.name}`);
      const rows = [];
      for (;;) {
        const part = await call('sr_backup_table', { p_name: t.name, p_from: rows.length, p_count: PAGE });
        rows.push(...part);
        if (part.length < PAGE) break;
      }
      tables.push({ name: t.name, rows });
    }
  }
  for (const t of tables) out[`표/${t.name.replace(/[\\/:*?"<>|]/g, '_')}.json`] = JSON.stringify(t.rows, null, 1);   // 윈도우 파일 이름에 못 쓰는 글자는 _ 로

  let files = [], total = 0;
  if (withFiles && !DEMO) {
    say('첨부 파일 목록을 받는 중…');
    files = await call('sr_backup_files');
    total = files.reduce((n, f) => n + (f.size || 0), 0);
    if (total > MAX) throw new Error(`첨부 파일이 모두 ${mb(total)} 라서 한꺼번에 받기에는 너무 큽니다. "첨부 파일도 함께"를 끄고 표만 받아 주세요.`);
    const c = await client();
    for (const [i, f] of files.entries()) {
      say(`첨부 파일 받는 중 ${i + 1} / ${files.length}`);
      const { data, error } = await c.storage.from(f.bucket).download(f.path);
      if (error || !data) { failed.push(`${f.bucket}/${f.path}`); continue; }
      out[`파일/${f.bucket}/${f.path}`] = new Uint8Array(await data.arrayBuffer());
    }
  }

  const rows = tables.reduce((n, t) => n + t.rows.length, 0), got = files.length - failed.length;
  out['읽어보세요.txt'] = [
    '회현 아고라 전체 백업' + (DEMO ? ' (연습 모드 — 이 컴퓨터의 연습 자료)' : ''),
    `받은 때: ${now.toLocaleString('ko-KR')}`,
    '',
    '■ 조심할 점',
    '이 파일에는 선생님 · 학생의 이름과 메일, 성적, 서명이 들어 있습니다.',
    '학교 드라이브의 접근이 제한된 폴더에만 보관하고, 메신저나 메일로 보내지 마세요.',
    '공용 컴퓨터에서 받았다면 드라이브로 옮긴 뒤 이 컴퓨터의 파일은 지워 주세요.',
    '',
    `■ 표 ${tables.length}개 · 모두 ${rows}줄 ("표" 폴더, 표마다 json 파일 하나)`,
    ...tables.map((t) => `  ${t.name}  ${t.rows.length}줄`),
    '',
    withFiles && !DEMO ? `■ 첨부 파일 ${got}개 · ${mb(total)} ("파일" 폴더, 보관함 이름 / 올린 경로 그대로)` : '■ 첨부 파일은 받지 않았습니다 (올린 PDF · 사진 등은 서버에만 있습니다)',
    ...(failed.length ? ['', `■ 받지 못한 파일 ${failed.length}개`, ...failed.map((p) => '  ' + p)] : []),
    '',
    '■ 되살릴 때',
    '새 서버에 db 폴더의 SQL 을 번호 순서대로 실행한 다음, 이 표들의 내용을 다시 넣습니다.',
    '화면 파일(홈페이지 자체)은 이 백업에 없습니다. PC 의 "교무실" 폴더를 따로 보관해 주세요.',
  ].join('\r\n');

  say('파일 하나로 묶는 중…');
  const blob = new Blob([await zip(out)], { type: 'application/zip' });
  return { name: `회현아고라_백업_${stamp(now)}.zip`, blob, tables: tables.length, rows, files: got, failed: failed.length };
}

export function saveBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
