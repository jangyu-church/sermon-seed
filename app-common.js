/* 설교 서랍 공통: 엔진 연결 · 비밀번호 · 홈 화면 설치 */
const ENGINE_URL = 'https://script.google.com/macros/s/AKfycbx6coLxgLk-USWCXM2z_l503YnJsc21vaIc5oz-OQRW8sMzDNMIbv59HdKKAMOJUuPQSw/exec'; // 앱스 스크립트 웹 앱 주소 (배포 후 넣음)
const PW_KEY = 'seolgyo_drawer_pw';

function $(s, el) { return (el || document).querySelector(s); }
function h(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function mark(text, q) {
  let out = h(text);
  String(q || '').trim().split(/\s+/).filter(Boolean).forEach(w => {
    const re = new RegExp(h(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    out = out.replace(re, m => '<mark>' + m + '</mark>');
  });
  return out;
}

function getPw() { try { return localStorage.getItem(PW_KEY) || ''; } catch (e) { return ''; } }
function setPw(v) { try { localStorage.setItem(PW_KEY, v); } catch (e) {} }

async function api(params, post) {
  if (ENGINE_URL.indexOf('PASTE') === 0) throw new Error('엔진 주소가 아직 들어가지 않았습니다.');
  const body = Object.assign({ key: getPw() }, params);
  let res;
  if (post) {
    res = await fetch(ENGINE_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) });
  } else {
    res = await fetch(ENGINE_URL + '?' + new URLSearchParams(body).toString());
  }
  const j = await res.json();
  if (!j.ok && j.error === 'AUTH') { showLock(true); throw new Error('비밀번호가 맞지 않습니다.'); }
  if (!j.ok) throw new Error(j.error);
  return j.data;
}

function busy(el, msg) { el.innerHTML = '<div class="busy"><span class="spin"></span>' + h(msg || '드라이브에서 찾는 중입니다…') + '</div>'; }
function fail(el, e) { el.innerHTML = '<div class="msg err">' + h(e.message || e) + '</div>'; }

/* 비밀번호 화면 */
function showLock(wrong) {
  const lock = $('#lock');
  lock.hidden = false;
  $('#lockMsg').textContent = wrong ? '비밀번호가 맞지 않습니다. 다시 넣어 주세요.' : '교역자 전용입니다. 비밀번호를 넣어 주세요.';
  $('#pwInput').value = '';
  setTimeout(() => $('#pwInput').focus(), 50);
}
async function tryUnlock() {
  setPw($('#pwInput').value.trim());
  try {
    await api({ action: 'ping' });
    $('#lock').hidden = true;
    if (window.onUnlocked) window.onUnlocked();
  } catch (e) { $('#lockMsg').textContent = e.message; }
}

/* 홈 화면 설치 */
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; $('#installBtn').hidden = false; });
function isIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent); }
function isStandalone() { return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone; }
async function install() {
  if (deferredPrompt) { deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; $('#installBtn').hidden = true; return; }
  $('#installGuide').hidden = false;
}

document.addEventListener('DOMContentLoaded', () => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (!isStandalone()) $('#installBtn').hidden = false;
  $('#iosGuide').hidden = !isIOS();
  $('#androidGuide').hidden = isIOS();
  $('#installBtn').onclick = install;
  $('#installClose').onclick = () => { $('#installGuide').hidden = true; };
  $('#pwBtn').onclick = tryUnlock;
  $('#pwInput').addEventListener('keydown', e => { if (e.key === 'Enter') tryUnlock(); });
  if (!getPw()) showLock(false); else if (window.onUnlocked) window.onUnlocked();
});

/* ───────── 기기 보관함 (목차 사본) ───────── */
const DBN = 'seolgyo_drawer', ST = 'kv';
function idb() { return new Promise((res, rej) => { const r = indexedDB.open(DBN, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function kvGet(k) { try { const db = await idb(); return await new Promise(res => { const q = db.transaction(ST).objectStore(ST).get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); }); } catch (e) { return undefined; } }
async function kvSet(k, v) { try { const db = await idb(); await new Promise(res => { const t = db.transaction(ST, 'readwrite'); t.objectStore(ST).put(v, k); t.oncomplete = res; t.onerror = res; }); } catch (e) {} }
async function kvClear() { try { const db = await idb(); await new Promise(res => { const t = db.transaction(ST, 'readwrite'); t.objectStore(ST).clear(); t.oncomplete = res; t.onerror = res; }); } catch (e) {} }

let INDEX = null;
function prepIndex() {
  INDEX.sermons.forEach(s => { s._low = [s.name, s.title, s.service, s.points.join(' '), s.text].join('\n').toLowerCase(); s._sort = s.date || s.registered || ''; });
  INDEX.history.forEach(x => { x._low = x.t.toLowerCase(); });
}
function showIdxInfo() {
  const n = INDEX.sermons.filter(s => s.kind === '설교 기록').length;
  $('#idxInfo').textContent = !INDEX.version ? '목차를 처음 만드는 중입니다… 몇 분 뒤 다시 열어 주세요'
    : INDEX.partial ? '목차를 마저 만드는 중 · 지금까지 설교 기록 ' + n + '편'
    : '목차 ' + INDEX.version + ' · 설교 기록 ' + n + '편';
}
async function fetchIndex() {
  const d = await api({ action: 'index' });
  await kvSet('index', d);
  INDEX = d; prepIndex(); showIdxInfo();
}
/** 기기에 받아 둔 목차를 바로 쓰고, 드라이브에 새 목차가 있으면 조용히 바꿔 받음 */
async function ensureIndex(onReady) {
  if (!INDEX) { const c = await kvGet('index'); if (c) { INDEX = c; prepIndex(); } }
  if (INDEX) { showIdxInfo(); onReady && onReady(); }
  try {
    if (!INDEX) { $('#idxInfo').textContent = '처음 한 번 목차를 받는 중입니다…'; await fetchIndex(); onReady && onReady(); return; }
    const info = await api({ action: 'indexInfo' });
    if (info.version && info.version !== INDEX.version) { await fetchIndex(); onReady && onReady(); }
  } catch (e) { $('#idxInfo').textContent = '목차를 받지 못했습니다 (' + e.message + ')'; }
}
async function rebuildIndex() {
  const btn = $('#refreshBtn'); btn.disabled = true;
  $('#idxInfo').textContent = '드라이브 설교 폴더를 다시 읽는 중입니다… (30초~1분)';
  try { await api({ action: 'rebuild' }); await fetchIndex(); window.onIndexRefreshed && window.onIndexRefreshed(); }
  catch (e) { $('#idxInfo').textContent = '새로고침하지 못했습니다 (' + e.message + ')'; }
  btn.disabled = false;
}

/* ───────── 기기 안에서 찾기 ───────── */
function wordsOf(q) { return String(q || '').trim().toLowerCase().split(/\s+/).filter(Boolean); }
function snippetsOf(s, words, max) {
  const out = [];
  (s.text || '').split('\n').forEach(ln => { const l = ln.toLowerCase(); if (out.length < (max || 3) && words.some(w => l.includes(w))) out.push(ln.slice(0, 220)); });
  return out;
}
function bySort(a, b) { return (b._sort || '').localeCompare(a._sort || ''); }

const BOOKS = ['창세기','출애굽기','레위기','민수기','신명기','여호수아','사사기','룻기','사무엘상','사무엘하','열왕기상','열왕기하','역대상','역대하','에스라','느헤미야','에스더','욥기','시편','잠언','전도서','아가','이사야','예레미야','예레미야애가','에스겔','다니엘','호세아','요엘','아모스','오바댜','요나','미가','나훔','하박국','스바냐','학개','스가랴','말라기','마태복음','마가복음','누가복음','요한복음','사도행전','로마서','고린도전서','고린도후서','갈라디아서','에베소서','빌립보서','골로새서','데살로니가전서','데살로니가후서','디모데전서','디모데후서','디도서','빌레몬서','히브리서','야고보서','베드로전서','베드로후서','요한일서','요한이서','요한삼서','유다서','요한계시록'];
const ABBR = {'창':'창세기','출':'출애굽기','레':'레위기','민':'민수기','신':'신명기','수':'여호수아','삿':'사사기','룻':'룻기','삼상':'사무엘상','삼하':'사무엘하','왕상':'열왕기상','왕하':'열왕기하','대상':'역대상','대하':'역대하','스':'에스라','느':'느헤미야','에':'에스더','욥':'욥기','시':'시편','잠':'잠언','전':'전도서','아':'아가','사':'이사야','렘':'예레미야','애':'예레미야애가','겔':'에스겔','단':'다니엘','호':'호세아','욜':'요엘','암':'아모스','옵':'오바댜','욘':'요나','미':'미가','나':'나훔','합':'하박국','습':'스바냐','학':'학개','슥':'스가랴','말':'말라기','마':'마태복음','막':'마가복음','눅':'누가복음','요':'요한복음','행':'사도행전','롬':'로마서','고전':'고린도전서','고후':'고린도후서','갈':'갈라디아서','엡':'에베소서','빌':'빌립보서','골':'골로새서','살전':'데살로니가전서','살후':'데살로니가후서','딤전':'디모데전서','딤후':'디모데후서','딛':'디도서','몬':'빌레몬서','히':'히브리서','약':'야고보서','벧전':'베드로전서','벧후':'베드로후서','요일':'요한일서','요이':'요한이서','요삼':'요한삼서','유':'유다서','계':'요한계시록'};
function parsePassage(q) {
  const m = String(q || '').replace(/\s+/g, ' ').trim().match(/^([가-힣]+)\s*(\d+)?/);
  if (!m) return null;
  let book = m[1].replace(/장$/, '');
  if (!BOOKS.includes(book)) book = ABBR[book] || BOOKS.find(b => b.startsWith(book));
  if (!book) return null;
  return { book, chapter: m[2] ? String(+m[2]) : '' };
}
function passageLabel(p) { return p.book + (p.chapter ? ' ' + p.chapter + '장' : ''); }
function samePassage(name, p) { return new RegExp('^' + p.book + (p.chapter ? '[_ ]' + p.chapter + '(?![0-9])' : '')).test(name); }
function isSermonRecord(s) { return s.kind === '설교 기록' && BOOKS.includes(s.name.split('_')[0]); }

function sermonCard(f, q) {
  const words = wordsOf(q);
  return '<div class="item"><span class="tag">' + h(f.kind) + '</span>' + (f.service ? '<span class="tag">' + h(shortService(f.service)) + '</span>' : '') +
    '<div class="t">' + (q ? mark(f.title || f.name, q) : h(f.title || f.name)) + '</div>' +
    '<div class="m">' + h(f.date || (f.registered ? f.registered + ' 등록' : '')) + ' · ' + h(f.name) + '</div>' +
    (!q && f.points && f.points.length ? '<ul>' + f.points.map(p => '<li>' + h(p) + '</li>').join('') + '</ul>' : '') +
    (q ? snippetsOf(f, words).map(s => '<div class="snip">' + mark(s, q) + '</div>').join('') : '') +
    '<div style="margin-top:8px"><a href="' + h(f.url) + '" target="_blank" rel="noopener">원고 열기 →</a></div></div>';
}

document.addEventListener('DOMContentLoaded', () => {
  $('#refreshBtn').onclick = rebuildIndex;
  $('#logout').onclick = async () => { setPw(''); await kvClear(); INDEX = null; location.reload(); };
});

function shortService(s) { return String(s || '').split(/[(,·]/)[0].trim().slice(0, 16); }
