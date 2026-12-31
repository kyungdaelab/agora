// 화면 틀 · 로그인 · 단원 목록 · 주소(#/…) 나누기
//   #/            홈: 평가 달력
//   #/units       유닛 플래너 목록
//   #/tasks · #/task/<id> · #/scores · #/std   평가 (과제 · 설명서 · TSC · 점수 · 표준화)
//   #/growth · #/final · #/report             성적 (성장 추적 · 과목별 성적 · 종합 성적표)
//   #/plan        학기 가계획 (교과별로 적기 · 학년별 전체보기 · 공동 프로젝트, 가계획 → AI 유닛 초안)
//   #/overview · #/analytics · #/unit-mgmt · #/archive   교육과정 (개요 · 분석 · 단원 관리 · 자료집)
//   #/plc · #/idu · #/projects · #/analysis · #/service · #/checklist · #/docs   MYP 운영
//   #/admin       담임 정하기 (관리자)
//   #/unit/new    새 유닛 플래너
//   #/unit/<id>   유닛 플래너 (내 단원은 고치기, 다른 선생님 공개 단원은 보기)
//   #/sources     자료 연결 · AI 설정
import { h, run, fmtDate } from './dom.js';
import { sure } from './ask.js';
import { api, DEMO, resetDemo } from './api.js';
import { SITE_NAME, AGORA_URL } from './config.js';
import { SCHOOL, subjectGroup } from './school.js';
import { mountPlanner } from './planner.js';
import { mountSources } from './sources.js';
import { resetAssessDemo } from './assess-api.js';
import { resetMypDemo } from './myp-api.js';
import { resetPlanDemo } from './plan-api.js';
import { mountPlan } from './plan.js';
import { mountHome, mountAdmin } from './home.js';
import { mountTasks, mountTask } from './tasks.js';
import { mountScores } from './scores.js';
import { mountStdList, mountStd } from './std.js';
import { mountGrowth, mountFinal, mountReport } from './reports.js';
import { mountOverview, mountAnalytics, mountUnitMgmt, mountArchive, CURR_TABS } from './curriculum.js';
import { mountPlc, mountIdu, mountProjects, mountAnalysis, mountService, mountChecklist, mountDocs } from './myp.js';

const app = document.getElementById('app');
document.title = SITE_NAME;

function frame(me, ...body) {
  const path = location.hash || '#/';
  const nav = [['#/', '홈', (p) => p === '#/' || p === ''], ['#/units', '유닛 플래너', (p) => p.startsWith('#/unit')], ['#/tasks', '평가', (p) => /^#\/(tasks?|scores|std)/.test(p)],
    ['#/final', '성적', (p) => /^#\/(growth|final|report)/.test(p)], ['#/plan', '교육과정', (p) => /^#\/(plan|overview|analytics|unit-mgmt|archive)/.test(p)], ['#/plc', 'MYP 운영', (p) => /^#\/(plc|idu|projects|analysis|service|checklist|docs)/.test(p)], ['#/sources', '자료 · AI', (p) => p.startsWith('#/sources')]];
  if (me.admin) nav.push(['#/admin', '담임', (p) => p.startsWith('#/admin')]);
  return [
    DEMO && h('div', { class: 'demo' }, h('div', { class: 'wrap' }, '연습 모드입니다. 이 브라우저에만 저장되고 실제 서버 · AI 는 쓰지 않습니다. ',
      h('button', { type: 'button', class: 'link', onclick: () => { if (sure('연습 자료를 처음 상태로 되돌릴까요?')) { resetDemo(); resetAssessDemo(); resetMypDemo(); resetPlanDemo(); location.hash = '#/'; location.reload(); } } }, '연습 자료 처음으로'))),
    h('header', { class: 'wrap top' },
      h('a', { class: 'brand', href: '#/' }, SITE_NAME, h('small', {}, 'MYP 단원 · 평가')),
      me.kind === 'teacher' && h('nav', { class: 'nav', 'aria-label': '메뉴' }, nav.map(([href, label, isOn]) =>
        h('a', { href, class: isOn(path.split('?')[0]) ? 'on' : '' }, label))),
      h('div', { class: 'who' },
        h('a', { class: 'link', href: AGORA_URL + (DEMO ? '?demo' : '') }, '← 회현 아고라'),
        me.kind === 'teacher' && h('span', {}, `${me.name} 선생님`),
        me.kind !== 'none' && h('button', { type: 'button', class: 'link', onclick: async () => { await api.signOut(); draw(); } }, '로그아웃'))),
    h('main', { class: 'wrap' }, ...body),
  ];
}

function loginView(me) {
  const err = h('p', { class: 'err', role: 'alert' }, me.note || '');
  return frame(me,
    h('section', { class: 'hero' }, h('h1', {}, 'MYP 단원 · 평가 · 성적을', h('br'), '한곳에서'),
      h('p', {}, '회현 아고라와 같은 교육청 구글 계정으로 로그인합니다. 미리 연결해 둔 교육과정 · 수업 자료를 바탕으로 AI 가 플래너의 빈 칸 초안을 채워 주고, 선생님이 검토해서 고칩니다.')),
    h('div', { class: 'box' }, h('h2', {}, '선생님 로그인'), h('p', {}, '회현 아고라에서 승인받은 선생님 계정으로 들어올 수 있습니다.'),
      h('button', { type: 'button', class: 'btn', onclick: (e) => run(e.currentTarget, async () => { await api.signIn(); if (DEMO) draw(); }, err) }, DEMO ? '연습용 선생님으로 들어가기' : '구글 계정으로 로그인'),
      err));
}
const otherView = (me) => frame(me, h('div', { class: 'box', style: 'margin-top:48px' }, h('h2', {}, '선생님 계정이 아닙니다'),
  h('p', {}, me.note || '회현 아틀라스는 회현 아고라에서 승인받은 선생님만 쓸 수 있습니다. 회현 아고라에서 선생님 신청 · 승인을 먼저 마쳐 주세요.'),
  h('a', { class: 'btn', href: AGORA_URL }, '회현 아고라로 가기')));

// ── 단원 목록 ──
const filt = JSON.parse(sessionStorage.getItem('at_filter') || 'null') ?? { view: 'mine', year: SCHOOL.currentYear, grade: '', group: '', q: '' };
async function listView(me) {
  const all = await api.units();
  const box = h('div');
  const keep = () => sessionStorage.setItem('at_filter', JSON.stringify(filt));
  const paint = () => {
    keep();
    const base = all.filter((u) => (filt.view === 'mine' ? u.mine : !u.mine && u.visibility === 'published'));
    const shown = base.filter((u) => Number(u.year) === Number(filt.year) && (!filt.grade || u.grade === filt.grade) && (!filt.group || subjectGroup(u.subject) === filt.group)
      && (!filt.q || (u.title + u.subject + (u.ownerName || '')).toLowerCase().includes(filt.q.toLowerCase())));
    shown.sort((a, b) => (a.grade || '').localeCompare(b.grade || '') || (SCHOOL.months.indexOf(a.startMonth) - SCHOOL.months.indexOf(b.startMonth)) || (a.startWeek - b.startWeek));
    const groups = [...new Set(SCHOOL.subjects.map(subjectGroup))];
    box.replaceChildren(
      h('div', { class: 'tabs' }, [['mine', '내 단원'], ['others', '학교 공개 단원']].map(([k, t]) =>
        h('button', { type: 'button', class: filt.view === k ? 'on' : '', onclick: () => { filt.view = k; paint(); } }, t, h('small', {}, all.filter((u) => (k === 'mine' ? u.mine : !u.mine)).length)))),
      h('div', { class: 'filters' },
        h('select', { 'aria-label': '학년도', onchange: (e) => { filt.year = Number(e.target.value); paint(); } }, SCHOOL.years.map((y) => h('option', { value: y, selected: Number(filt.year) === y }, y + '학년도'))),
        h('select', { 'aria-label': '학년', onchange: (e) => { filt.grade = e.target.value; paint(); } }, h('option', { value: '' }, '모든 학년'), SCHOOL.grades.map((g) => h('option', { value: g, selected: filt.grade === g }, g))),
        h('select', { 'aria-label': '교과군', onchange: (e) => { filt.group = e.target.value; paint(); } }, h('option', { value: '' }, '모든 교과군'), groups.map((g) => h('option', { value: g, selected: filt.group === g }, g))),
        h('input', { type: 'search', placeholder: '제목 · 과목 · 선생님 찾기', value: filt.q, 'aria-label': '찾기', oninput: (e) => { filt.q = e.target.value; paint(); } })),
      shown.length ? h('div', { class: 'units' }, shown.map((u) => h('article', { class: 'unit' },
        h('a', { class: 'unit-main', href: '#/unit/' + u.id },
          h('p', { class: 'eyebrow' }, `${u.grade || ''} · ${u.startMonth}월 ${u.startWeek}주차`),
          h('h3', {}, u.title || '제목 없는 단원'),
          h('p', { class: 'muted small' }, `${u.subject || '과목 없음'}${u.mine ? '' : ' · ' + (u.ownerName || '')} · ${fmtDate(u.updatedAt)} 저장`)),
        h('div', { class: 'unit-foot' },
          h('span', { class: 'tag' + (u.visibility === 'published' ? '' : ' gray') }, u.visibility === 'published' ? '학교 공개' : '나만 보기'),
          h('button', { type: 'button', class: 'link', onclick: (e) => run(e.currentTarget, async () => {
            const src = await api.unit(u.id); const { id, mine, owner, ownerName, createdAt, updatedAt, ...rest } = src;
            const nid = await api.saveUnit({ ...rest, id: '', title: (src.title || '') + ' (복제)', visibility: 'draft', ai: {} }); location.hash = '#/unit/' + nid; }) }, '복제'),
          u.mine && h('button', { type: 'button', class: 'link danger', onclick: (e) => { if (sure(`'${u.title}' 단원을 지울까요? 되돌릴 수 없습니다.`)) run(e.currentTarget, async () => { await api.deleteUnit(u.id); all.splice(all.indexOf(u), 1); paint(); }); } }, '지우기')))))
        : h('p', { class: 'empty-msg' }, filt.view === 'mine' ? '조건에 맞는 내 단원이 없습니다. [새 유닛 플래너]로 시작해 보세요.' : '조건에 맞는 공개 단원이 없습니다.'));
  };
  paint();
  return frame(me,
    h('section', { class: 'hero small' }, h('p', { class: 'date' }, `${SCHOOL.currentYear}학년도`), h('h1', {}, '유닛 플래너'),
      h('div', { class: 'row' }, h('a', { class: 'btn', href: '#/unit/new' }, '+ 새 유닛 플래너'), h('a', { class: 'btn ghost', href: '#/sources' }, 'AI 가 읽을 자료 연결하기'))),
    box);
}

async function draw() {
  // Supabase 로그인에서 돌아온 직후의 주소(#access_token=…)는 로그인 처리에 맡긴다
  let me;
  try { me = await api.me(); } catch (e) { me = { kind: 'none', note: e.message }; }
  if (/^#access_token=|^#error/.test(location.hash)) { history.replaceState(null, '', location.pathname + location.search + '#/'); }
  if (me.kind === 'none') return app.replaceChildren(...loginView(me).filter(Boolean));
  if (me.kind !== 'teacher') return app.replaceChildren(...otherView(me).filter(Boolean));
  const hash = location.hash || '#/';
  const unit = /^#\/unit\/([\w-]+)$/.exec(hash), path = hash.split('?')[0];
  const page = async (mount) => { app.replaceChildren(...frame(me, h('div', { id: 'page' })).filter(Boolean)); await mount(document.getElementById('page')); };
  const task = /^#\/task\/([\w-]+)$/.exec(path), std = /^#\/std\/([\w-]+)$/.exec(path);
  const ROUTES = { '#/tasks': (el) => mountTasks(el), '#/scores': (el) => mountScores(el), '#/std': (el) => mountStdList(el), '#/growth': (el) => mountGrowth(el),
    '#/final': (el) => mountFinal(el), '#/report': (el) => mountReport(el), '#/admin': (el) => mountAdmin(el), '#/plan': (el) => mountPlan(el, me, CURR_TABS), '#/overview': (el) => mountOverview(el), '#/analytics': (el) => mountAnalytics(el), '#/unit-mgmt': (el) => mountUnitMgmt(el), '#/archive': (el) => mountArchive(el), '#/plc': (el) => mountPlc(el, me), '#/idu': (el) => mountIdu(el, me), '#/projects': (el) => mountProjects(el), '#/analysis': (el) => mountAnalysis(el),
    '#/service': (el) => mountService(el), '#/checklist': (el) => mountChecklist(el), '#/docs': (el) => mountDocs(el), '#/': (el) => mountHome(el, me) };
  try {
    if (task) await page((el) => mountTask(el, task[1], me));
    else if (std) await page((el) => mountStd(el, std[1], me));
    else if (ROUTES[path] || path === '' ) await page(ROUTES[path] || ROUTES['#/']);
    else if (unit) {
      app.replaceChildren(...frame(me, h('div', { id: 'page' })).filter(Boolean));
      await mountPlanner(document.getElementById('page'), unit[1], me);
    } else if (hash === '#/sources') {
      app.replaceChildren(...frame(me, h('div', { id: 'page' })).filter(Boolean));
      await mountSources(document.getElementById('page'), me);
    } else if (path === '#/units') {
      app.replaceChildren(...(await listView(me)).filter(Boolean));
    } else {
      await page(ROUTES['#/']);
    }
  } catch (e) {
    console.warn(e);
    app.replaceChildren(...frame(me, h('div', { class: 'box', style: 'margin-top:40px' }, h('h2', {}, '화면을 열지 못했습니다'), h('p', {}, e.message), h('a', { class: 'btn', href: '#/' }, '홈으로'))).filter(Boolean));
  }
}
addEventListener('hashchange', () => { draw(); scrollTo(0, 0); });
draw();
