const KEY = 'meomureum.v1';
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

const empty = () => ({ prayers: [], logs: [], times: [], verses: [], running: null });
let db = empty();
try { db = { ...db, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { /* 처음 실행 */ }
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch { toast('저장하지 못했어요. 저장 공간을 확인해 주세요.'); }
}

const ui = { tab: 'day', date: today(), month: today().slice(0, 7), status: STATUSES[0], mark: '전체', prayerId: null, timerFor: '' };
const prayerTitle = id => db.prayers.find(p => p.id === id)?.title ?? '';
const sum = list => list.reduce((a, t) => a + t.sec, 0);
const elapsed = () => Math.max(0, Math.floor((Date.now() - db.running.start) / 1000));

const item = (act, id, title, sub, right = '') =>
  `<button type="button" class="item" data-act="${act}" data-id="${id}"><span class="grow"><b>${esc(title)}</b><span class="sub">${esc(sub)}</span></span><span class="sub">${esc(right)}</span></button>`;
const options = (value, blank) =>
  `<option value="">${blank}</option>` + db.prayers.map(p => `<option value="${p.id}" ${p.id === value ? 'selected' : ''}>${esc(p.title)}</option>`).join('');

function dayView() {
  const [y, m] = ui.month.split('-').map(Number);
  let cells = [...'일월화수목금토'].map(d => `<span>${d}</span>`).join('');
  cells += '<i></i>'.repeat(new Date(y, m - 1, 1).getDay());
  for (let d = 1; d <= new Date(y, m, 0).getDate(); d++) {
    const date = `${ui.month}-${pad(d)}`;
    const sec = sum(db.times.filter(t => t.date === date));
    const mark = sec ? short(sec) : db.logs.some(l => l.date === date) ? '●' : '';
    cells += `<button type="button" data-act="date" data-id="${date}" class="${date === ui.date ? 'sel' : ''} ${date === today() ? 'today' : ''}">${d}<small>${mark}</small></button>`;
  }
  const times = db.times.filter(t => t.date === ui.date);
  const logs = db.logs.filter(l => l.date === ui.date);
  const monthSec = sum(db.times.filter(t => t.date.startsWith(ui.month)));
  const run = db.running;
  const timer = run
    ? `<div class="sub" style="text-align:center">${dayName(run.date)} 기도 시간을 재는 중</div><div class="clock" id="clock">${clock(elapsed())}</div>
       <div class="row"><button type="button" class="main grow" data-act="stop">마치고 저장</button><button type="button" class="del" data-act="cancel">취소</button></div>`
    : ui.date > today()
      ? '<div class="sub" style="text-align:center">아직 오지 않은 날은 시간을 잴 수 없어요.</div>'
      : `<div class="clock">00:00:00</div><select id="timerFor" aria-label="기도 제목">${options(ui.timerFor, '기도 제목 선택 안 함')}</select>
         <div class="row" style="margin-top:8px"><button type="button" class="main grow" data-act="start">${ui.date === today() ? '오늘' : '이날'} 기도 시작</button><button type="button" data-act="time">직접 입력</button></div>`;
  return `<section class="card"><div class="monthbar"><button type="button" data-act="month" data-id="-1" aria-label="이전 달">‹</button>
    <b>${y}년 ${m}월</b><button type="button" data-act="month" data-id="1" aria-label="다음 달">›</button></div>
    <div class="cal">${cells}</div><div class="sub" style="text-align:right">이 달 합계 ${monthSec ? dur(monthSec) : '없음'}</div></section>
    <section class="card">${timer}</section>
    <h2>${dayName(ui.date)} 머문 시간 ${times.length ? dur(sum(times)) : ''}</h2>
    ${times.map(t => item('time', t.id, dur(t.sec), prayerTitle(t.prayerId) || '기도 제목 없음', t.manual ? '직접 입력' : '')).join('') || '<div class="sub">아직 기록이 없어요.</div>'}
    <h2>이날의 기도 기록</h2>
    ${logs.map(l => item('log', l.id, l.title, prayerTitle(l.prayerId) || '기도 제목 없음')).join('')}
    <button type="button" data-act="log" style="margin-top:8px">+ 기도 기록 쓰기</button>`;
}

function prayerView() {
  const p = db.prayers.find(x => x.id === ui.prayerId);
  if (p) {
    const logs = db.logs.filter(l => l.prayerId === p.id).sort((a, b) => b.date.localeCompare(a.date));
    const sec = sum(db.times.filter(t => t.prayerId === p.id));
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
  const list = db.prayers.filter(x => x.status === ui.status);
  return `<div class="chips">${STATUSES.map(s => `<button type="button" data-act="status" data-id="${s}" class="${s === ui.status ? 'on' : ''}">${s} ${db.prayers.filter(x => x.status === s).length}</button>`).join('')}</div>
    ${list.map(x => item('open', x.id, x.title, x.kinds.join(' · '), x.start)).join('') || '<p class="sub">이 칸에는 기도 제목이 없어요.</p>'}
    <button type="button" class="main" data-act="prayer" style="margin-top:12px">+ 새 기도 제목</button>`;
}

function verseView() {
  const list = db.verses.filter(v => ui.mark === '전체' || v.marks.includes(ui.mark));
  return `<div class="chips">${['전체', ...MARKS].map(s => `<button type="button" data-act="mark" data-id="${s}" class="${s === ui.mark ? 'on' : ''}">${s}</button>`).join('')}</div>
    ${list.map(v => `<button type="button" class="item" data-act="verse" data-id="${v.id}"><span class="grow"><b>${esc(v.ref)}</b><span class="pre">${esc(v.text)}</span><br><span class="sub">${esc([v.tag, ...v.marks].filter(Boolean).join(' · '))}</span></span></button>`).join('') || '<p class="sub">저장한 말씀이 없어요.</p>'}
    <button type="button" class="main" data-act="verse" style="margin-top:12px">+ 말씀 적기</button>`;
}

function render() {
  $('#screen').innerHTML = { day: dayView, prayer: prayerView, verse: verseView }[ui.tab]();
  $('#tabs').innerHTML = [['day', '달력'], ['prayer', '기도 제목'], ['verse', '말씀']]
    .map(([id, name]) => `<button type="button" data-act="tab" data-id="${id}" class="${ui.tab === id ? 'on' : ''}">${name}</button>`).join('');
}

/* 입력 창 */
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
  if (old) Object.assign(old, data);
  else db[list].push({ id: uid(), ...data });
}
const remover = (list, id) => id && (() => { db[list] = db[list].filter(x => x.id !== id); });

function editTime(id) {
  const t = db.times.find(x => x.id === id);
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
  const l = db.logs.find(x => x.id === id);
  sheet(l ? '기도 기록' : '새 기도 기록',
    field('date', '기도 날짜', l?.date ?? (ui.tab === 'day' ? ui.date : today()), 'date', 'required') +
    field('title', '핵심 내용', l?.title, 'text', 'required') +
    `<label>기도 제목<select name="prayerId">${options(l ? l.prayerId : ui.tab === 'prayer' ? ui.prayerId : '', '선택 안 함')}</select></label>` +
    area('prayed', '오늘의 기도', l?.prayed) + area('mind', '기도 전후의 내 마음', l?.mind),
    { save: f => upsert('logs', l, Object.fromEntries(f)), remove: remover('logs', l?.id) });
}

function editPrayer(id) {
  const p = db.prayers.find(x => x.id === id);
  sheet(p ? '기도 제목 수정' : '새 기도 제목',
    field('title', '기도 제목', p?.title, 'text', 'required') +
    `<label>상태<select name="status">${STATUSES.map(s => `<option ${s === (p?.status ?? ui.status) ? 'selected' : ''}>${s}</option>`).join('')}</select></label>` +
    checks('kinds', KINDS, p?.kinds ?? []) +
    field('start', '기도 시작 날짜', p ? p.start : today(), 'date') + field('first', '첫 응답 날짜', p?.first, 'date') + field('done', '응답 완료 날짜', p?.done, 'date') +
    area('bg', '배경: 왜 이 기도를 시작했나요?', p?.bg) + area('content', '구체적인 기도 내용', p?.content) +
    area('change', '상황 변화와 응답', p?.change) + area('feeling', '느낀 점과 신앙적 깨달음', p?.feeling),
    {
      save: f => { const data = { ...Object.fromEntries(f), kinds: f.getAll('kinds') }; upsert('prayers', p, data); ui.status = data.status; },
      remove: p && (() => {
        db.prayers = db.prayers.filter(x => x.id !== p.id);
        // 기록과 시간은 남기고 연결만 끊는다
        for (const x of [...db.logs, ...db.times]) if (x.prayerId === p.id) x.prayerId = '';
        ui.prayerId = null;
      }),
    });
}

function editVerse(id) {
  const v = db.verses.find(x => x.id === id);
  sheet(v ? '말씀 수정' : '말씀 적기',
    field('ref', '장과 절', v?.ref, 'text', 'required placeholder="예: 요한복음 15장 7절"') +
    area('text', '말씀', v?.text) + field('tag', '태그', v?.tag, 'text', 'placeholder="예: 제자양육"') + checks('marks', MARKS, v?.marks ?? []),
    { save: f => upsert('verses', v, { ...Object.fromEntries(f), marks: f.getAll('marks') }), remove: remover('verses', v?.id) });
}

function backup() {
  sheet('백업과 복원',
    `<p class="sub">기록은 이 기기에만 저장돼요. 앱을 지우거나 기기를 바꾸기 전에 백업 파일을 저장해 두세요.</p>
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
    if (!['prayers', 'logs', 'times', 'verses'].every(k => Array.isArray(data[k]))) throw new Error('형식');
    if (!confirm('지금 기록을 백업 파일 내용으로 바꿀까요?')) return;
    db = { ...empty(), ...data };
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
  start: () => { db.running = { start: Date.now(), date: ui.date, prayerId: ui.timerFor }; save(); },
  stop: () => {
    const { date, prayerId } = db.running;
    const sec = Math.max(1, elapsed());
    db.times.push({ id: uid(), date, prayerId, sec, manual: false });
    db.running = null; save();
    ui.date = date; ui.month = date.slice(0, 7);
    toast(`${dur(sec)} 머물렀어요.`);
  },
  cancel: () => { if (confirm('재던 시간을 저장하지 않고 취소할까요?')) { db.running = null; save(); } },
};
const openers = { time: editTime, log: editLog, prayer: editPrayer, verse: editVerse };

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const { act, id } = el.dataset;
  if (openers[act]) openers[act](id);
  else if (act === 'backup') backup();
  else if (act === 'export') exportData();
  else if (act === 'close') close();
  else if (act === 'remove') { if (confirm('삭제할까요?')) { onDelete(); save(); close(); render(); } }
  else { actions[act](id); render(); }
});
document.addEventListener('submit', e => {
  e.preventDefault();
  if (onSave(new FormData(e.target)) === false) return;
  save(); close(); render();
});
document.addEventListener('change', e => {
  if (e.target.id === 'timerFor') ui.timerFor = e.target.value;
  if (e.target.id === 'import' && e.target.files[0]) importData(e.target.files[0]);
});
// 시간은 시작 시각으로 계산하므로 앱을 닫아도 계속 흐른다
setInterval(() => { const el = $('#clock'); if (el && db.running) el.textContent = clock(elapsed()); }, 500);

render();
navigator.storage?.persist?.();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./service-worker.js');
