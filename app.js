import { merge, same, findRepo, syncOnce, LISTS, REPO } from './sync.js';

const KEY = 'meomureum.v1';
const CONN = 'meomureum.v1.sync';
const STATUSES = ['기도 중', '부분 응답', '응답 완료'];
const KINDS = ['찬양', '감사', '고백', '중보', '간구'];
const MARKS = ['암기중', '중요', '❤️'];

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clock = sec => `${pad(Math.floor(sec / 3600))}:${pad(Math.floor(sec / 60) % 60)}:${pad(sec % 60)}`;
const dur = sec => sec < 60 ? `${sec}초` : [Math.floor(sec / 3600) && `${Math.floor(sec / 3600)}시간`, Math.floor(sec / 60) % 60 && `${Math.floor(sec / 60) % 60}분`].filter(Boolean).join(' ');
const short = sec => sec < 3600 ? sec < 60 ? `${sec}초` : `${Math.floor(sec / 60)}분` : `${Math.floor(sec / 3600)}:${pad(Math.floor(sec / 60) % 60)}`;
const dayName = s => { const [y, m, d] = s.split('-').map(Number); return `${m}월 ${d}일 (${'일월화수목금토'[new Date(y, m - 1, d).getDay()]})`; };

const empty = () => ({ prayers: [], logs: [], times: [], verses: [], running: null, runningAt: 0 });
let db = empty();
try { db = { ...db, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* 처음 실행 */ }
function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch { toast('저장하지 못했어요. 저장 공간을 확인해 주세요.'); }
}
function save() { persist(); scheduleSync(); }
const live = list => db[list].filter(x => !x.deleted);
const setRunning = value => { db.running = value; db.runningAt = Date.now(); };

/* 동기화 */
let conn = null;
try { conn = JSON.parse(localStorage.getItem(CONN)); } catch { /* 연결 전 */ }
let syncing = false, again = false, syncTimer, syncState = '';

function scheduleSync(delay = 1500) {
  if (!conn) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(runSync, delay);
}
function setSyncState(text) {
  syncState = text;
  $('#syncButton').textContent = !conn ? '동기화' : text.startsWith('맞춤') ? '동기화 ✓' : text ? '동기화 !' : '동기화';
  const el = $('#syncState');
  if (el) el.textContent = text;
}
function applyRemote(merged) {
  const changed = !same(merged, merge(db, {}));
  db = { ...db, ...merged };
  persist();
  if (changed) render();
}
async function runSync() {
  if (!conn) return;
  if (syncing) { again = true; return; }
  syncing = true;
  const used = conn;
  try {
    // 그 사이 연결을 끊었으면 받은 내용을 반영하지 않는다
    await syncOnce(used.key, used.repo, () => db, merged => { if (conn === used) applyRemote(merged); });
    if (conn === used) setSyncState(`맞춤 ${new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}`);
  } catch (e) {
    if (conn === used) setSyncState(e.message);
  } finally {
    syncing = false;
    if (again) { again = false; scheduleSync(); }
  }
}

const ui = { tab: 'day', date: today(), month: today().slice(0, 7), status: STATUSES[0], mark: '전체', prayerId: null, timerFor: '' };
const prayerTitle = id => live('prayers').find(p => p.id === id)?.title ?? '';
const sum = list => list.reduce((a, t) => a + t.sec, 0);
const elapsed = () => Math.max(0, Math.floor((Date.now() - db.running.start) / 1000));

const item = (act, id, title, sub, right = '') =>
  `<button type="button" class="item" data-act="${act}" data-id="${id}"><span class="grow"><b>${esc(title)}</b><span class="sub">${esc(sub)}</span></span><span class="sub">${esc(right)}</span></button>`;
const options = (value, blank) =>
  `<option value="">${blank}</option>` + live('prayers').map(p => `<option value="${p.id}" ${p.id === value ? 'selected' : ''}>${esc(p.title)}</option>`).join('');

function dayView() {
  const [y, m] = ui.month.split('-').map(Number);
  let cells = [...'일월화수목금토'].map(d => `<span>${d}</span>`).join('');
  cells += '<i></i>'.repeat(new Date(y, m - 1, 1).getDay());
  for (let d = 1; d <= new Date(y, m, 0).getDate(); d++) {
    const date = `${ui.month}-${pad(d)}`;
    const sec = sum(live('times').filter(t => t.date === date));
    const mark = sec ? short(sec) : live('logs').some(l => l.date === date) ? '●' : '';
    cells += `<button type="button" data-act="date" data-id="${date}" class="${date === ui.date ? 'sel' : ''} ${date === today() ? 'today' : ''}">${d}<small>${mark}</small></button>`;
  }
  const times = live('times').filter(t => t.date === ui.date);
  const logs = live('logs').filter(l => l.date === ui.date);
  const monthSec = sum(live('times').filter(t => t.date.startsWith(ui.month)));
  const run = db.running;
  const timer = run
    ? `<div class="sub" style="text-align:center">${dayName(run.date)} 기도 시간을 재는 중</div><div class="clock" id="clock">${clock(elapsed())}</div>
       <div class="row"><button type="button" class="main grow" data-act="stop">마치고 저장</button><button type="button" class="del" data-act="cancel">취소</button></div>`
    : ui.date > today()
      ? '<div class="sub" style="text-align:center">아직 오지 않은 날은 시간을 잴 수 없어요.</div>'
      : `<div class="clock">00:00:00</div><select id="timerFor" aria-label="기도 제목">${options(ui.timerFor, '기도 제목 선택 안 함')}</select>
         <div class="row" style="margin-top:8px"><button type="button" class="main grow" data-act="start">${ui.date === today() ? '오늘' : '이날'} 기도 시작</button><button type="button" data-act="time">직접 입력</button></div>`;
  return `<div class="day"><div><section class="card"><div class="monthbar"><button type="button" data-act="month" data-id="-1" aria-label="이전 달">‹</button>
    <b>${y}년 ${m}월</b><button type="button" data-act="month" data-id="1" aria-label="다음 달">›</button></div>
    <div class="cal">${cells}</div><div class="sub" style="text-align:right">이 달 합계 ${monthSec ? dur(monthSec) : '없음'}</div></section>
    <section class="card">${timer}</section></div>
    <div><h2>${dayName(ui.date)} 머문 시간 ${times.length ? dur(sum(times)) : ''}</h2>
    ${times.map(t => item('time', t.id, dur(t.sec), prayerTitle(t.prayerId) || '기도 제목 없음', t.manual ? '직접 입력' : '')).join('') || '<div class="sub">아직 기록이 없어요.</div>'}
    <h2>이날의 기도 기록</h2>
    ${logs.map(l => item('log', l.id, l.title, prayerTitle(l.prayerId) || '기도 제목 없음')).join('')}
    <button type="button" data-act="log" style="margin-top:8px">+ 기도 기록 쓰기</button></div></div>`;
}

function prayerView() {
  const p = live('prayers').find(x => x.id === ui.prayerId);
  if (p) {
    const logs = live('logs').filter(l => l.prayerId === p.id).sort((a, b) => b.date.localeCompare(a.date));
    const sec = sum(live('times').filter(t => t.prayerId === p.id));
    const part = (title, text) => text ? `<div class="card"><b>${title}</b><div class="pre">${esc(text)}</div></div>` : '';
    return `<div class="row" style="margin-top:12px"><button type="button" data-act="back">‹ 목록</button><span class="grow"></span><button type="button" data-act="prayer" data-id="${p.id}">수정</button></div>
      <h2>${esc(p.title)}</h2>
      <div class="sub">${esc([p.status, ...p.kinds].join(' · '))}<br>
      ${[['시작', p.start], ['첫 응답', p.first], ['응답 완료', p.done]].filter(x => x[1]).map(x => `${x[0]} ${x[1]}`).join(' / ')}
      ${sec ? `<br>함께 머문 시간 ${dur(sec)}` : ''}</div>
      ${part('배경', p.bg)}${part('구체적인 기도 내용', p.content)}${part('상황 변화와 응답', p.change)}${part('느낀 점과 깨달음', p.feeling)}
      <h2>날짜별 기도 기록</h2>${logs.map(l => item('log', l.id, l.title, dayName(l.date))).join('')}
      <button type="button" data-act="log" style="margin-top:8px">+ 기도 기록 쓰기</button>`;
  }
  const list = live('prayers').filter(x => x.status === ui.status);
  return `<div class="chips">${STATUSES.map(s => `<button type="button" data-act="status" data-id="${s}" class="${s === ui.status ? 'on' : ''}">${s} ${live('prayers').filter(x => x.status === s).length}</button>`).join('')}</div>
    <div class="grid">${list.map(x => `<button type="button" class="item" data-act="open" data-id="${x.id}"><span class="grow"><b>${esc(x.title)}</b>
      <span class="tags">${(x.kinds.length ? x.kinds : ['종류 미선택']).map(k => `<i>${k}</i>`).join('')}</span>
      <span class="sub">${x.start ? `시작 ${esc(x.start)}` : '시작 날짜 없음'}</span></span></button>`).join('') || '<p class="sub">이 칸에는 기도 제목이 없어요.</p>'}</div>
    <button type="button" class="main" data-act="prayer" style="margin-top:12px">+ 새 기도 제목</button>`;
}

function verseView() {
  const list = live('verses').filter(v => ui.mark === '전체' || v.marks.includes(ui.mark));
  return `<div class="chips">${['전체', ...MARKS].map(s => `<button type="button" data-act="mark" data-id="${s}" class="${s === ui.mark ? 'on' : ''}">${s}</button>`).join('')}</div>
    <div class="grid">${list.map(v => `<button type="button" class="item" data-act="verse" data-id="${v.id}"><span class="grow"><b>${esc(v.ref)}</b><span class="pre">${esc(v.text)}</span><br><span class="sub">${esc([v.tag, ...v.marks].filter(Boolean).join(' · '))}</span></span></button>`).join('') || '<p class="sub">저장한 말씀이 없어요.</p>'}</div>
    <button type="button" class="main" data-act="verse" style="margin-top:12px">+ 말씀 적기</button>`;
}

function render() {
  $('#screen').innerHTML = { day: dayView, prayer: prayerView, verse: verseView }[ui.tab]();
  $('#tabs').innerHTML = [['day', '달력'], ['prayer', '기도 제목'], ['verse', '말씀']]
    .map(([id, name]) => `<button type="button" data-act="tab" data-id="${id}" class="${ui.tab === id ? 'on' : ''}">${name}</button>`).join('');
}

/* 입력 창 */
const REQUIRED = '<em>필수로 적어주세요</em>';
const field = (name, label, value = '', type = 'text', extra = '') =>
  `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const area = (name, label, value = '') => `<label>${label}<textarea name="${name}">${esc(value)}</textarea></label>`;
const checks = (name, all, chosen) =>
  `<div class="checks">${all.map(v => `<label><input type="checkbox" name="${name}" value="${v}" ${chosen.includes(v) ? 'checked' : ''}> ${v}</label>`).join('')}</div>`;

let onSave = null, onDelete = null;
function sheet(title, body, { save: s, remove } = {}) {
  onSave = s; onDelete = remove;
  $('#overlay').innerHTML = `<form class="sheet"><h2 style="margin-top:0">${title}</h2>${body}
    <div class="actions">${remove ? '<button type="button" class="del" data-act="remove">삭제</button>' : ''}
    <button type="button" data-act="close">닫기</button>${s ? '<button class="main">저장</button>' : ''}</div></form>`;
  $('#overlay').hidden = false;
}
const close = () => { $('#overlay').hidden = true; $('#overlay').innerHTML = ''; };

function upsert(list, old, data) {
  // 창을 연 사이에 동기화됐을 수 있으니 id로 다시 찾는다
  const target = old && db[list].find(x => x.id === old.id);
  if (target) Object.assign(target, data, { deleted: false, updatedAt: Date.now() });
  else db[list].push({ id: uid(), ...data, updatedAt: Date.now() });
}
const erase = (list, id) => { db[list] = db[list].map(x => x.id === id ? { id, deleted: true, updatedAt: Date.now() } : x); };
const remover = (list, id) => id && (() => erase(list, id));

function editTime(id) {
  const t = live('times').find(x => x.id === id);
  const sec = t?.sec ?? 0;
  sheet(`${dayName(t?.date ?? ui.date)} 시간 ${t ? '수정' : '직접 입력'}`,
    `<div class="row">${field('h', '시간', Math.floor(sec / 3600) || '', 'number', 'min="0" max="23" inputmode="numeric"')}
     ${field('m', '분', t ? Math.floor(sec / 60) % 60 : '', 'number', 'min="0" max="59" inputmode="numeric"')}</div>
     <label>기도 제목<select name="prayerId">${options(t?.prayerId, '선택 안 함')}</select></label>`,
    {
      save: f => {
        let total = (Number(f.get('h')) * 60 + Number(f.get('m'))) * 60;
        // 1분 미만 기록은 시간을 안 바꾸면 그대로 둔다
        if (!total && t && sec < 60) total = sec;
        if (!total) { toast('시간이나 분을 적어 주세요.'); return false; }
        upsert('times', t, { date: t?.date ?? ui.date, sec: total, prayerId: f.get('prayerId'), manual: t ? t.manual : true });
      },
      remove: remover('times', t?.id),
    });
}

function editLog(id) {
  const l = live('logs').find(x => x.id === id);
  sheet(l ? '기도 기록' : '새 기도 기록',
    field('date', '기도 날짜', l?.date ?? (ui.tab === 'day' ? ui.date : today()), 'date', 'required') +
    `<label>기도 제목 ${REQUIRED}<select name="prayerId" required>${options(l ? l.prayerId : ui.tab === 'prayer' ? ui.prayerId : '', '골라 주세요')}</select></label>` +
    (live('prayers').length ? '' : '<p class="sub">아직 기도 제목이 없어요. ‘기도 제목’ 탭에서 먼저 만들어 주세요.</p>') +
    field('title', `핵심 내용 ${REQUIRED}`, l?.title, 'text', 'required') +
    area('prayed', '오늘의 기도', l?.prayed) + area('mind', '기도 전후의 내 마음', l?.mind),
    { save: f => upsert('logs', l, Object.fromEntries(f)), remove: remover('logs', l?.id) });
}

function editPrayer(id) {
  const p = live('prayers').find(x => x.id === id);
  sheet(p ? '기도 제목 수정' : '새 기도 제목',
    field('title', `기도 제목 ${REQUIRED}`, p?.title, 'text', 'required') +
    `<label>상태<select name="status">${STATUSES.map(s => `<option ${s === (p?.status ?? ui.status) ? 'selected' : ''}>${s}</option>`).join('')}</select></label>` +
    checks('kinds', KINDS, p?.kinds ?? []) +
    field('start', '기도 시작 날짜', p ? p.start : today(), 'date') + field('first', '첫 응답 날짜', p?.first, 'date') + field('done', '응답 완료 날짜', p?.done, 'date') +
    area('bg', '배경: 왜 이 기도를 시작했나요?', p?.bg) + area('content', '구체적인 기도 내용', p?.content) +
    area('change', '상황 변화와 응답', p?.change) + area('feeling', '느낀 점과 신앙적 깨달음', p?.feeling),
    {
      save: f => { const data = { ...Object.fromEntries(f), kinds: f.getAll('kinds') }; upsert('prayers', p, data); ui.status = data.status; },
      remove: p && (() => {
        erase('prayers', p.id);
        // 기록과 시간은 남기고 연결만 끊는다
        for (const x of [...db.logs, ...db.times]) if (x.prayerId === p.id) Object.assign(x, { prayerId: '', updatedAt: Date.now() });
        ui.prayerId = null;
      }),
    });
}

function editVerse(id) {
  const v = live('verses').find(x => x.id === id);
  sheet(v ? '말씀 수정' : '말씀 적기',
    field('ref', `장과 절 ${REQUIRED}`, v?.ref, 'text', 'required placeholder="예: 요한복음 15장 7절"') +
    area('text', '말씀', v?.text) + field('tag', '태그', v?.tag, 'text', 'placeholder="예: 제자양육"') + checks('marks', MARKS, v?.marks ?? []),
    { save: f => upsert('verses', v, { ...Object.fromEntries(f), marks: f.getAll('marks') }), remove: remover('verses', v?.id) });
}

function backup() {
  sheet('백업과 복원',
    `<p class="sub">지금 기록을 파일 하나로 보관해요.</p>
     <button type="button" class="main" data-act="export">백업 파일 저장</button>
     <label>백업 파일에서 복원 (지금 기록을 덮어써요)<input type="file" id="import" accept=".json,application/json"></label>`);
}

async function exportData() {
  const file = new File([JSON.stringify(db)], `머무름-백업-${today()}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function importData(file) {
  try {
    const data = JSON.parse(await file.text());
    if (!LISTS.every(k => Array.isArray(data[k]))) throw new Error('형식');
    if (!confirm('지금 기록을 백업 파일 내용으로 바꿀까요?')) return;
    // 복원한 내용이 다른 기기에도 이기도록 새로 고친 시각을 찍는다
    const now = Date.now(), ids = {};
    for (const k of LISTS) {
      ids[k] = new Set(data[k].map(x => x.id));
      data[k] = [...data[k].map(x => ({ ...x, updatedAt: now })), ...db[k].filter(x => !ids[k].has(x.id)).map(x => ({ id: x.id, deleted: true, updatedAt: now }))];
    }
    db = { ...empty(), ...data, runningAt: now };
    save(); close(); render(); toast('복원했어요.');
  } catch { toast('머무름 백업 파일이 아니에요.'); }
}

let toastTimer;
function toast(text) {
  const el = $('#toast');
  el.textContent = text; el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2500);
}

const actions = {
  tab: id => { ui.tab = id; ui.prayerId = null; scrollTo(0, 0); },
  date: id => { ui.date = id; },
  month: id => { const [y, m] = ui.month.split('-').map(Number); ui.month = ymd(new Date(y, m - 1 + Number(id), 1)).slice(0, 7); },
  status: id => { ui.status = id; },
  mark: id => { ui.mark = id; },
  open: id => { ui.prayerId = id; scrollTo(0, 0); },
  back: () => { ui.prayerId = null; },
  start: () => { setRunning({ start: Date.now(), date: ui.date, prayerId: ui.timerFor }); save(); },
  stop: () => {
    if (!db.running) return;
    const { start, date, prayerId } = db.running;
    const sec = Math.max(1, elapsed());
    // 두 기기에서 같이 마쳐도 한 번만 남도록 시작 시각을 id로 쓴다
    const id = `t${start}`;
    if (!db.times.some(t => t.id === id)) db.times.push({ id, date, prayerId, sec, manual: false, updatedAt: Date.now() });
    setRunning(null); save();
    ui.date = date; ui.month = date.slice(0, 7);
    toast(`${dur(sec)} 머물렀어요.`);
  },
  cancel: () => { if (confirm('재던 시간을 저장하지 않고 취소할까요?')) { setRunning(null); save(); } },
};
/* 동기화 설정 창 */
const NEW_REPO = `https://github.com/new?name=${REPO}&visibility=private`;
const NEW_KEY = 'https://github.com/settings/personal-access-tokens/new?name=meomureum&expires_in=none&contents=write';
const link = (href, text) => `<a class="btn" href="${href}" target="_blank" rel="noreferrer">${text}</a>`;

function syncSheet() {
  const backupButton = '<p style="margin-top:20px"><button type="button" data-act="backup">백업 파일 저장·복원</button></p>';
  if (conn) return sheet('기기 동기화',
    `<p>연결됨: <b>${esc(conn.repo)}</b><br><span class="sub" id="syncState">${esc(syncState)}</span></p>
     <p class="sub">다른 기기(아이패드 등)에서도 머무름을 열고 <b>동기화</b>에 같은 열쇠를 붙여 넣으면 돼요. 열쇠는 비밀번호처럼 나만 보관하세요.</p>
     <div class="row wrap"><button type="button" class="main" data-act="copyKey">다른 기기용 열쇠 복사</button><button type="button" data-act="syncNow">지금 맞추기</button><button type="button" class="del" data-act="disconnect">연결 끊기</button></div>
     ${backupButton}`);
  sheet('기기 동기화',
    `<p class="sub">내 GitHub의 비공개 보관함에 저장해서 휴대폰과 아이패드의 기록을 맞춰요. 처음 한 번만 하면 돼요.</p>
     <p>${link('./guide.html#sync', '그림 순서로 자세히 보기')}</p>
     <p><b>이미 열쇠가 있다면</b> 3번에 붙여 넣기만 하세요.</p>
     <p>1. 비공개(Private) 보관함 만들기<br>${link(NEW_REPO, '보관함 만들기')}</p>
     <p>2. 열쇠 만들기: <b>Only select repositories</b>에서 <b>${REPO}</b>를 고르고, <b>Expiration</b>이 <b>No expiration</b>인지 확인한 뒤 <b>Generate token</b><br>${link(NEW_KEY, '열쇠 만들기')}</p>
     <label>3. 열쇠 붙여 넣기<input id="syncKey" type="password" autocomplete="off" placeholder="github_pat_..."></label>
     <p class="sub" id="syncState"></p>
     <button type="button" class="main" data-act="connect">연결하기</button>
     ${backupButton}`);
}

async function connect() {
  const key = $('#syncKey').value.trim();
  if (!key) return toast('열쇠를 붙여 넣어 주세요.');
  setSyncState('연결하는 중…');
  try {
    conn = { key, repo: await findRepo(key) };
    localStorage.setItem(CONN, JSON.stringify(conn));
    await runSync();
    syncSheet();
  } catch (e) { setSyncState(e.message); }
}

const commands = {
  sync: syncSheet, backup, export: exportData, close, connect,
  syncNow: () => { setSyncState('맞추는 중…'); runSync(); },
  copyKey: () => navigator.clipboard.writeText(conn.key).then(() => toast('열쇠를 복사했어요.'), () => toast('복사하지 못했어요.')),
  disconnect: () => {
    if (!confirm('이 기기의 연결을 끊을까요? 기록은 지워지지 않아요.')) return;
    conn = null; localStorage.removeItem(CONN); setSyncState(''); close();
  },
  remove: () => { if (confirm('삭제할까요?')) { onDelete(); save(); close(); render(); } },
};
const openers = { time: editTime, log: editLog, prayer: editPrayer, verse: editVerse };

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const { act, id } = el.dataset;
  if (openers[act]) openers[act](id);
  else if (commands[act]) commands[act]();
  else { actions[act](id); render(); }
});
document.addEventListener('submit', e => {
  e.preventDefault();
  if (!onSave) return;
  const data = new FormData(e.target);
  for (const el of e.target.querySelectorAll('[required]')) {
    if (!el.value.trim()) { toast('필수로 적어주세요.'); el.focus(); return; }
  }
  if (onSave(data) === false) return;
  save(); close(); render();
});
document.addEventListener('change', e => {
  if (e.target.id === 'timerFor') ui.timerFor = e.target.value;
  if (e.target.id === 'import' && e.target.files[0]) importData(e.target.files[0]);
});
// 시간은 시작 시각으로 계산하므로 앱을 닫아도 계속 흐른다
setInterval(() => { const el = $('#clock'); if (el && db.running) el.textContent = clock(elapsed()); }, 500);

// 확대·축소 막기 (아이폰은 viewport 설정만으로는 막히지 않는다)
for (const type of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(type, e => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
document.addEventListener('invalid', () => toast('필수로 적어주세요.'), true);

// 앱을 다시 볼 때와 30초마다 다른 기기의 변경을 가져온다
document.addEventListener('visibilitychange', () => scheduleSync(0));
addEventListener('online', () => scheduleSync(0));
setInterval(() => { if (document.visibilityState === 'visible') runSync(); }, 30000);

render();
setSyncState('');
scheduleSync(0);
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./service-worker.js');
