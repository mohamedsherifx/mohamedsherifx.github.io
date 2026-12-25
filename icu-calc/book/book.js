'use strict';
/* ============================================================
   الكتاب — قارئ PDF جوه تطبيق حاسبات العناية
   الملف نفسه بيتخزن على الجهاز بس (IndexedDB). مفيش رفع لأي حتة،
   ومفيش نت مطلوب بعد أول فتح. الكود ده هو اللي على الموقع، مش الكتاب.
   ============================================================ */

pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.js';
const STD_FONT_URL = 'std-fonts/';

/* ---------------- small utils ---------------- */
const ARD = '٠١٢٣٤٥٦٧٨٩';
const ar = n => String(n).replace(/[0-9]/g, d => ARD[+d]);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.prototype.slice.call((r || document).querySelectorAll(s));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function bytes(n) {
  if (!n) return '0 ميجا';
  const mb = n / 1048576;
  if (mb >= 1) return (Math.round(mb * 10) / 10) + ' ميجا';
  return Math.round(n / 1024) + ' كيلو';
}

/* ---------------- IndexedDB ---------------- */
const DB_NAME = 'icubook';
const DB_VER = 1;
let _dbp = null;

function dbOpen() {
  if (_dbp) return _dbp;
  _dbp = new Promise((res, rej) => {
    let r;
    try { r = indexedDB.open(DB_NAME, DB_VER); } catch (e) { rej(e); return; }
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
      if (!d.objectStoreNames.contains('pages')) d.createObjectStore('pages');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.onblocked = () => rej(new Error('blocked'));
  });
  return _dbp;
}

async function kvGet(k) {
  const d = await dbOpen();
  return new Promise((res, rej) => {
    const t = d.transaction('kv', 'readonly').objectStore('kv').get(k);
    t.onsuccess = () => res(t.result);
    t.onerror = () => rej(t.error);
  });
}
async function kvSet(k, v) {
  const d = await dbOpen();
  return new Promise((res, rej) => {
    const t = d.transaction('kv', 'readwrite');
    t.objectStore('kv').put(v, k);
    t.oncomplete = () => res(true);
    t.onerror = () => rej(t.error);
  });
}
async function kvDel(k) {
  const d = await dbOpen();
  return new Promise((res, rej) => {
    const t = d.transaction('kv', 'readwrite');
    t.objectStore('kv').delete(k);
    t.oncomplete = () => res(true);
    t.onerror = () => rej(t.error);
  });
}
async function pagesPut(pairs) {
  const d = await dbOpen();
  return new Promise((res, rej) => {
    const t = d.transaction('pages', 'readwrite');
    const s = t.objectStore('pages');
    for (const [n, rec] of pairs) s.put(rec, n);
    t.oncomplete = () => res(true);
    t.onerror = () => rej(t.error);
  });
}
async function pagesAll() {
  const d = await dbOpen();
  return new Promise((res, rej) => {
    const out = [];
    const s = d.transaction('pages', 'readonly').objectStore('pages');
    const cur = s.openCursor();
    cur.onsuccess = () => {
      const c = cur.result;
      if (c) { out.push([c.key, c.value]); c.continue(); } else res(out);
    };
    cur.onerror = () => rej(cur.error);
  });
}
async function wipeAll() {
  const d = await dbOpen();
  return new Promise((res, rej) => {
    const t = d.transaction(['kv', 'pages'], 'readwrite');
    t.objectStore('kv').clear();
    t.objectStore('pages').clear();
    t.oncomplete = () => res(true);
    t.onerror = () => rej(t.error);
  });
}

/* ---------------- prefs (localStorage) ---------------- */
const PREFS_KEY = 'icubook:prefs';
const PREFS = Object.assign({ theme: 'light', fs: 1, serif: true, mode: 'text', zoom: 1 }, (() => {
  try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); } catch (e) { return {}; }
})());
function savePrefs() { try { localStorage.setItem(PREFS_KEY, JSON.stringify(PREFS)); } catch (e) {} }

/* ---------------- state ---------------- */
const S = {
  pdf: null, meta: null, toc: [], heads: [],
  total: 0, page: 1, mode: PREFS.mode || 'text',
  texts: {}, indexedUpTo: 0, indexing: false, indexBusyPage: null,
  loading: null, sheet: null, ready: false, topics: {}, hits: [], q: ''
};

const app = $('#app');

/* ============================================================
   استخراج النص من صفحات الـPDF (على الجهاز)
   ============================================================ */
const H1 = '\u0001', H2 = '\u0002';

function groupLines(items) {
  const lines = [];
  let cur = null;
  const flush = () => { if (cur && cur.t.trim()) lines.push(cur); cur = null; };
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const str = it.str;
    if (str === undefined || str === null || str === '') { if (it.hasEOL) flush(); continue; }
    const tr = it.transform || [1, 0, 0, 1, 0, 0];
    const y = tr[5];
    const sz = Math.hypot(tr[2], tr[3]) || it.height || 10;
    if (!cur) {
      cur = { t: str, sz: sz, y: y };
    } else {
      const dy = Math.abs(y - cur.y);
      const sizeJump = Math.abs(sz - cur.sz) > 1.5;
      if (dy > Math.max(2.5, cur.sz * 0.62) || sizeJump) { flush(); cur = { t: str, sz: sz, y: y }; }
      else {
        const needSpace = !/\s$/.test(cur.t) && !/^\s/.test(str);
        cur.t += (needSpace ? ' ' : '') + str;
        cur.sz = Math.max(cur.sz, sz);
      }
    }
    if (it.hasEOL) flush();
  }
  flush();
  return lines;
}

function isHeadingLine(line, body) {
  const t = line.t.trim();
  if (!t) return 0;
  if (t.length > 100) return 0;
  if (line.sz < body * 1.09) return 0;
  if (/^[\d\s.,\-–—:;()\[\]\/]+$/.test(t)) return 0;
  if (t.split(/\s+/).length > 14) return 0;
  if (/^(table|figure|fig\.|box|plate|exhibit|algorithm|chart)\b/i.test(t)) return 0;
  if (/[.!?]$/.test(t) && line.sz < body * 1.35) return 0;
  if (line.sz >= body * 1.75) return 1;
  if (line.sz >= body * 1.3) return 2;
  return 3;
}

/* يحوّل سطور الصفحة لفقرات + عناوين */
function linesToText(lines, body) {
  const out = [];
  let cur = '';
  const pushPara = () => { if (cur.trim()) out.push(cur.trim()); cur = ''; };
  for (let i = 0; i < lines.length; i++) {
    const L = lines[i];
    const t = L.t.replace(/\s+/g, ' ').trim();
    if (!t) continue;
    const hl = isHeadingLine(L, body);
    if (hl) { pushPara(); out.push(H1 + hl + H2 + t); continue; }
    if (/^[\u2022\u00b7\u25cf\u25cb\u25aa\u25e6\u2023\u2043\u25b8\u25b9\u25ba\u2013\u2014]\s+/.test(t)) { pushPara(); cur = t; continue; }
    if (!cur) { cur = t; continue; }
    if (/-$/.test(cur) && /^[a-z]/.test(t)) { cur = cur.slice(0, -1) + t; continue; }
    if (/[.!?:;"”’)]$/.test(cur) && /^[A-Z0-9“"(]/.test(t)) { pushPara(); cur = t; continue; }
    cur += ' ' + t;
  }
  pushPara();
  return out.join('\n');
}

/* مقاس خط المتن: أكتر مقاس متكرر بالحروف في عينة صفحات */
async function estimateBody(pdf, total) {
  const hist = {};
  const sample = [];
  const max = Math.min(total, 60);
  for (let p = 1; p <= max; p += Math.max(1, Math.round(max / 6))) sample.push(p);
  for (const p of sample) {
    try {
      const pg = await pdf.getPage(p);
      const tc = await pg.getTextContent();
      const lines = groupLines(tc.items);
      for (const L of lines) {
        const k = Math.round(L.sz * 2) / 2;
        hist[k] = (hist[k] || 0) + L.t.length;
      }
    } catch (e) { /* ignore */ }
  }
  let best = 10, bestN = -1;
  for (const k in hist) { if (hist[k] > bestN) { bestN = hist[k]; best = parseFloat(k); } }
  return best || 10;
}

/* رؤوس الصفحات وأرقامها: سطور بتتكرر في أول/آخر كل صفحة، بنشيلها من النص */
function furnKey(t) {
  return String(t || '').toLowerCase().replace(/\d+/g, '#').replace(/[^a-z\u0600-\u06FF#]+/g, ' ').trim();
}
async function detectFurniture(pdf, total) {
  const cnt = {};
  const samples = [];
  const max = Math.min(total, 48);
  for (let p = 1; p <= max; p += Math.max(1, Math.round(max / 8))) samples.push(p);
  for (const p of samples) {
    try {
      const pg = await pdf.getPage(p);
      const tc = await pg.getTextContent();
      const lines = groupLines(tc.items).map(l => l.t.trim()).filter(Boolean);
      const cand = lines.slice(0, 2).concat(lines.slice(-2));
      const seen = {};
      for (const t of cand) {
        const k = furnKey(t);
        if (!k || seen[k] || k.length > 70) continue;
        seen[k] = 1;
        cnt[k] = (cnt[k] || 0) + 1;
      }
    } catch (e) {}
  }
  const th = Math.max(3, Math.round(samples.length * 0.6));
  return Object.keys(cnt).filter(k => cnt[k] >= th && k.replace(/[#\s]/g, '').length > 0);
}
function isFurniture(t) {
  const k = furnKey(t);
  if (!k) return true;
  if (/^[#\s]+$/.test(k)) return true;
  if (S.furnSet && S.furnSet[k]) return true;
  return false;
}

async function extractPage(p) {
  if (!S.pdf) return '';
  const pg = await S.pdf.getPage(p);
  const tc = await pg.getTextContent({ normalizeWhitespace: true });
  const vb = pg.viewBox || [0, 0, 612, 792];
  const H = Math.abs(vb[3] - vb[1]) || 792;
  const body = S.body || 10;
  let lines = groupLines(tc.items);
  lines = lines.filter(L => {
    if (isFurniture(L.t)) return false;
    /* رأس الصفحة ورقمها: في الهامش العلوي/السفلي وبخط أصغر من المتن */
    if (L.sz <= body * 1.06 && (L.y > H - H * 0.085 || L.y < H * 0.08)) return false;
    return true;
  });
  return linesToText(lines, body);
}

/* ============================================================
   الفهرس: outline الكتاب + العناوين اللي بتتلقّط من الصفحات
   ============================================================ */
async function outlineToToc(pdf) {
  const out = [];
  let outline = null;
  try { outline = await pdf.getOutline(); } catch (e) { outline = null; }
  if (!outline || !outline.length) return out;
  const seen = {};
  async function walk(items, level) {
    for (const it of items) {
      let page = null;
      try {
        let dest = it.dest;
        if (typeof dest === 'string') dest = await pdf.getDestination(dest);
        if (Array.isArray(dest)) {
          const ref = dest[0];
          if (ref && typeof ref === 'object') page = (await pdf.getPageIndex(ref)) + 1;
          else if (typeof ref === 'number') page = Math.round(ref) + 1;
        }
      } catch (e) { /* dest غير معروف */ }
      const title = (it.title || '').replace(/\s+/g, ' ').trim();
      if (page && title) {
        const k = page + '|' + title.toLowerCase();
        if (!seen[k]) { seen[k] = 1; out.push({ page: page, title: title, level: clamp(level, 1, 3), src: 'outline' }); }
      }
      if (it.items && it.items.length) await walk(it.items, level + 1);
    }
  }
  await walk(outline, 1);
  return out;
}

/* دمج الفهرس مع العناوين اللي اتلقطت */
function mergedToc() {
  const list = [];
  const seen = {};
  const add = e => {
    if (!e || !e.title || !e.page) return;
    const k = e.page + '|' + e.title.toLowerCase().slice(0, 48);
    if (seen[k]) return;
    seen[k] = 1;
    list.push(e);
  };
  const hasOutline = S.toc.filter(e => e.src === 'outline').length >= 4;
  S.toc.forEach(add);
  S.heads.forEach(e => add(hasOutline && e.level === 1 ? { page: e.page, title: e.title, level: 2, src: e.src } : e));
  list.sort((a, b) => a.page - b.page || a.level - b.level);
  return list;
}

function chaptersOf(toc) {
  /* الفصول: من فهرس الملف لو موجود (أدق)، وإلا من العناوين المتلقّطة.
     بنختار المستوى اللي عدده أقرب لـ 40 عشان نطلع الفصول مش الأبواب ولا الأقسام. */
  const outl = toc.filter(e => e.src === 'outline');
  const base = outl.length >= 4 ? outl : toc;
  const byLevel = { 1: [], 2: [], 3: [] };
  for (const e of base) { if (byLevel[e.level]) byLevel[e.level].push(e); }
  let pick = null, bestScore = Infinity;
  for (const lv of [1, 2, 3]) {
    const n = byLevel[lv].length;
    if (n < 4 || n > 220) continue;
    const score = Math.abs(n - 40);
    if (score <= bestScore) { bestScore = score; pick = byLevel[lv]; }
  }
  if (!pick) {
    for (const lv of [1, 2, 3]) { if (byLevel[lv].length) { pick = byLevel[lv]; break; } }
  }
  if (!pick || !pick.length) return [{ page: 1, title: S.meta && S.meta.title ? S.meta.title : 'الكتاب', level: 1 }];
  return pick;
}

function chapterAt(toc, chapters, page) {
  let cur = chapters[0] || { page: 1, title: '' };
  for (const c of chapters) { if (c.page <= page) cur = c; else break; }
  return cur;
}
function sectionAt(toc, page) {
  let cur = null;
  for (const e of toc) {
    if (e.page <= page && e.level >= 2) cur = e;
    if (e.page > page) break;
  }
  return cur;
}

/* ============================================================
   فهرسة كل الصفحات في الخلفية + كلمات مفتاحية لكل فصل
   ============================================================ */
function collectHeads(p, text) {
  if (!text) return;
  const parts = text.split('\n');
  for (const ln of parts) {
    if (ln.charCodeAt(0) === 1) {
      const i = ln.indexOf(H2, 1);
      if (i > 1) {
        const lvl = parseInt(ln.slice(1, i), 10) || 3;
        const t = ln.slice(i + 1).trim();
        if (t) S.heads.push({ page: p, title: t, level: clamp(lvl, 1, 3), src: 'page' });
      }
    }
  }
}

let pillTimer = null;
async function indexAll() {
  if (S.indexing || !S.pdf || S.indexedUpTo >= S.total) return;
  S.indexing = true;
  paintPill();
  let batch = [];
  try {
    for (let p = S.indexedUpTo + 1; p <= S.total; p++) {
      if (S.texts[p] === undefined) {
        let t = '';
        try { t = await extractPage(p); } catch (e) { t = ''; }
        S.texts[p] = t;
        collectHeads(p, t);
        batch.push([p, { t: t }]);
      }
      if (batch.length >= 10 || p === S.total) {
        await pagesPut(batch);
        batch = [];
        S.indexedUpTo = p;
        await kvSet('idx', p);
        paintPill();
        await sleep(0);
      }
    }
    S.heads = cleanHeads(S.heads);
    await kvSet('heads', S.heads);
    await buildTopics();
  } catch (e) {
    console.warn('index stop', e);
  }
  S.indexing = false;
  paintPill();
  if (S.sheet === 'search') paintSheetBody();
}


/* يشيل العناوين المتكررة (رؤوس الصفحات الجارية) والعناوين الفاضية */
function cleanHeads(heads) {
  const cnt = {};
  const keyOf = h => h.title.toLowerCase().replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ').trim();
  for (const h of heads) { const k = keyOf(h); if (k) cnt[k] = (cnt[k] || 0) + 1; }
  const out = [];
  const seen = {};
  for (const h of heads) {
    const k = keyOf(h);
    if (!k) continue;
    if (cnt[k] > 6 && k.length > 12) continue;
    const key = h.page + '|' + k;
    if (seen[key]) continue;
    seen[key] = 1;
    out.push(h);
  }
  return out;
}

/* كلمات مفتاحية لكل فصل — من نص الفصل نفسه */
const STOP = ('the and for with that this from have been were which their there these those into than then them they also such more most only over under between within during after before when where while about above below other some each very both but not are was has had its can may must should would could will your you our his her its who whom whose what how why all any few many much nor own same so too via per using used use case cases also often usually typically figure table chapter section page see also eg ie et al vs fig tab shown note notes patient patients result results data study studies group groups time times day days hour hours rate rates level levels value values number numbers normal increased decreased high low higher lower total mean range change changes effect effects risk dose doses drug drugs therapy treatment condition disease clinical medical care management however therefore thus because if one two three first second third new more less than well being make made take taken give given found show shows showed may might')
  .split(' ').filter(Boolean);
const STOPSET = {}; STOP.forEach(w => { STOPSET[w] = 1; });

function termsOf(text) {
  const words = text.toLowerCase().replace(/[^a-z\u0600-\u06FF\s-]/g, ' ').split(/\s+/).filter(Boolean);
  const tf = {};
  const good = w => w.length >= 4 && w.length <= 22 && !STOPSET[w] && /^[a-z\u0600-\u06FF][a-z\u0600-\u06FF-]*$/.test(w);
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const okw = good(w);
    if (okw) tf[w] = (tf[w] || 0) + 1;
    const n = words[i + 1];
    if (okw && n && good(n)) {
      const b = w + ' ' + n;
      tf[b] = (tf[b] || 0) + 1;
    }
  }
  return tf;
}

async function buildTopics() {
  const toc = mergedToc();
  const chapters = chaptersOf(toc);
  const buckets = chapters.map(() => '');
  const order = [];
  for (let p = 1; p <= S.total; p++) {
    const t = S.texts[p];
    if (!t) continue;
    const ch = chapterAt(toc, chapters, p);
    let idx = chapters.indexOf(ch);
    if (idx < 0) idx = 0;
    buckets[idx] += ' ' + t.split('\n').filter(l => l.charCodeAt(0) !== 1).join(' ');
  }
  const tfs = buckets.map(termsOf);
  const df = {};
  tfs.forEach(tf => { for (const k in tf) df[k] = (df[k] || 0) + 1; });
  const n = Math.max(1, tfs.length);
  const topics = {};
  tfs.forEach((tf, i) => {
    const scored = [];
    for (const k in tf) {
      const d = df[k] || 1;
      const bigram = k.indexOf(' ') > -1;
      if (tf[k] < (bigram ? 4 : 6)) continue;
      if (d / n > 0.55) continue;           // كلمة عامة على الكتاب كله
      const score = tf[k] * (1 + Math.log(n / d)) * (bigram ? 1.7 : 1);
      scored.push([k, score]);
    }
    scored.sort((a, b) => b[1] - a[1]);
    topics[i] = scored.slice(0, 10).map(x => x[0]);
  });
  S.topics = topics;
  try { await kvSet('topics', topics); } catch (e) {}
}

/* ============================================================
   البحث بالموضوع: بيجمّع النتايج بالفصل والقسم + مقتطف
   ============================================================ */
function plainOf(t) {
  return String(t || '').replace(/\u0001\d*\u0002/g, ' ').replace(/[\u0001\u0002]/g, ' ').replace(/\s+/g, ' ');
}
function normOf(t) {
  return plainOf(t).toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
}
function termsFrom(q) {
  return String(q || '').toLowerCase()
    .split(/[^a-z0-9\u0600-\u06FF'-]+/)
    .filter(t => t.length > 1 && !STOPSET[t])
    .slice(0, 6);
}
function snippetAround(text, terms) {
  const low = text.toLowerCase();
  let at = -1, len = 0;
  for (const t of terms) {
    const i = low.indexOf(t);
    if (i > -1 && (at === -1 || i < at)) { at = i; len = t.length; }
  }
  if (at === -1) at = 0;
  const from = Math.max(0, at - 70);
  const to = Math.min(text.length, at + 190);
  let s = text.slice(from, to).trim();
  if (from > 0) s = '… ' + s;
  if (to < text.length) s = s + ' …';
  let html = esc(s);
  for (const t of terms) {
    try {
      html = html.replace(new RegExp('(' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi'), '<mark>$1</mark>');
    } catch (e) {}
  }
  return html;
}

let searchToken = 0;
async function runSearch(q, paint) {
  const my = ++searchToken;
  const terms = termsFrom(q);
  if (!terms.length) { if (paint) paint([], true); return []; }
  const toc = mergedToc();
  const chapters = chaptersOf(toc);
  const hits = [];
  for (let p = 1; p <= S.total; p++) {
    const raw = S.texts[p];
    if (!raw) continue;
    const low = normOf(raw);
    let ok = true;
    for (const t of terms) { if (low.indexOf(t) === -1) { ok = false; break; } }
    if (!ok) continue;
    const sec = sectionAt(toc, p);
    const chap = chapterAt(toc, chapters, p);
    let count = 0;
    for (const t of terms) { let i = low.indexOf(t), c = 0; while (i > -1 && c < 30) { c++; i = low.indexOf(t, i + t.length); } count += c; }
    hits.push({ p: p, chapter: chap.title, section: sec ? sec.title : '', snip: snippetAround(plainOf(raw), terms), count: count });
    if (hits.length >= 300) break;
    if (p % 120 === 0) { if (my !== searchToken) return hits; await sleep(0); if (paint) paint(hits, false); }
  }
  hits.sort((a, b) => b.count - a.count);
  if (my === searchToken && paint) paint(hits, true);
  return hits;
}

/* ============================================================
   الواجهة
   ============================================================ */
function uiTheme() {
  const dark = PREFS.theme === 'dark' || (PREFS.theme === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.ui = dark ? 'dark' : 'light';
}
function applyTheme() {
  document.documentElement.dataset.theme = PREFS.theme === 'auto'
    ? (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : PREFS.theme;
  uiTheme();
  const m = document.querySelector('meta[name=theme-color]');
  if (m) m.setAttribute('content', PREFS.theme === 'dark' ? '#0B1424' : '#162D57');
}
applyTheme();

function toast(msg, ms) {
  const old = $('.toast'); if (old) old.remove();
  const d = document.createElement('div');
  d.className = 'toast';
  d.innerHTML = '<div class="in">' + esc(msg) + '</div>';
  document.body.appendChild(d);
  setTimeout(() => d.remove(), ms || 2200);
}

function loading(on, msg, sub) {
  const ex = $('.loading');
  if (!on) { if (ex) ex.remove(); return; }
  if (ex) { if (msg) $('.m', ex).textContent = msg; if (sub !== undefined) $('.n', ex).textContent = sub; return; }
  const d = document.createElement('div');
  d.className = 'loading';
  d.innerHTML = '<div class="box"><div class="sp"></div><div class="m">' + esc(msg || 'لحظة…') + '</div><div class="n">' + esc(sub || '') + '</div></div>';
  document.body.appendChild(d);
}

/* ---------------- onboarding ---------------- */
function renderOnboarding() {
  document.body.innerHTML = '';
  const d = document.createElement('div');
  d.className = 'onb wrap';
  d.innerHTML = `
    <div class="top"><button class="back" onclick="location.href='../'">↩ رجوع للحاسبات</button></div>
    <div class="hero">
      <div class="bk">📖</div>
      <h1>الكتاب جوه التطبيق</h1>
      <p>افتح ملف الـPDF من موبايلك مرة واحدة. الكتاب بيتخزن على جهازك، وبعد كده بيفتح من هنا على طول — من غير نت ومن غير ما تختار الملف تاني.</p>
      <div class="nm">The ICU Book — Marino</div>
    </div>
    <ul class="points">
      <li><span class="i">🔒</span><div><b>الملف على جهازك بس.</b> مفيش رفع لأي مكان ومفيش سيرفر. اللي على الموقع هو القارئ نفسه، مش الكتاب.</div></li>
      <li><span class="i">🔍</span><div><b>بحث بالموضوع.</b> بتدوّر على كلمة أو موضوع، والنتايج بتتجمّع بالفصل والقسم مع مقتطف وتنقّل للصفحة.</div></li>
      <li><span class="i">🗂</span><div><b>فهرس من الكتاب نفسه.</b> الفصول والأقسام بتتبني من فهرس الملف وعناوينه، مع فهرس كلمات مفتاحية لكل فصل.</div></li>
      <li><span class="i">🌙</span><div><b>قراءة مريحة.</b> وضع ليلي وسيبيا، حجم خط، وبيفتكر آخر صفحة وقفت عندها.</div></li>
      <li><span class="i">📵</span><div><b>يشتغل أوفلاين</b> بعد أول فتح، لأن الملف نفسه على الجهاز.</div></li>
    </ul>
    <button class="btn primary" id="pick">📂 اختار ملف الكتاب (PDF)</button>
    <p class="note-sm">المساحة: الكتاب اللي حجمه ٢٤ ميجا بياخد ٢٤ ميجا على جهازك، والفهرس بياخد ٢–٤ ميجا كمان. تقدر تحذف النسخة من الإعدادات في أي وقت، والملف الأصلي على جهازك ما بيتأثرش.</p>
    <p class="note-sm" id="err" style="color:#B3261E"></p>`;
  document.body.appendChild(d);
  $('#pick').addEventListener('click', pickFile);
}

/* ---------------- reader ---------------- */
function renderReader() {
  document.body.innerHTML = '';
  const d = document.createElement('div');
  d.className = 'reader';
  d.innerHTML = `
    <div class="rhead">
      <button class="ibtn" id="bback" title="رجوع">↩</button>
      <div class="ttl"><div class="c" id="hchap">—</div><div class="p" id="hpage">—</div></div>
      <button class="ibtn" id="btoc" title="الفهرس">☰</button>
      <button class="ibtn" id="bsearch" title="بحث">🔍</button>
      <button class="ibtn" id="bset" title="إعدادات">Aa</button>
    </div>
    <div class="progress"><i id="pbar"></i></div>
    <div class="rbody" id="rbody"><div class="page"><div class="empty">بيحمّل…</div></div></div>
    <div class="rfoot">
      <button class="nav" id="bprev">‹</button>
      <button class="mid" id="bgoto">صفحة <b id="mp">١</b> <span class="sl" id="mt">من —</span></button>
      <button class="nav" id="bnext">›</button>
    </div>`;
  document.body.appendChild(d);

  $('#bback').addEventListener('click', () => { location.href = '../'; });
  $('#btoc').addEventListener('click', () => openToc());
  $('#bsearch').addEventListener('click', () => openSearch());
  $('#bset').addEventListener('click', () => openSettings());
  $('#bgoto').addEventListener('click', () => openGoto());
  $('#bprev').addEventListener('click', () => goPage(S.page - 1));
  $('#bnext').addEventListener('click', () => goPage(S.page + 1));

  bindGestures($('#rbody'));
  bindScrollSave($('#rbody'));
}

function bindGestures(el) {
  let x0 = 0, y0 = 0, t0 = 0;
  el.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) return;
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; t0 = Date.now();
  }, { passive: true });
  el.addEventListener('touchend', e => {
    if (e.touches.length) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - x0, dy = t.clientY - y0, dt = Date.now() - t0;
    if (dt > 700 || Math.abs(dx) < 55 || Math.abs(dy) > 60) return;
    // نص الكتاب إنجليزي: السحب لليسار = الصفحة اللي بعدها
    if (dx < 0) goPage(S.page + 1); else goPage(S.page - 1);
  }, { passive: true });
}

let scrollSaveT = null;
function bindScrollSave(el) {
  el.addEventListener('scroll', () => {
    if (scrollSaveT) return;
    scrollSaveT = setTimeout(() => {
      scrollSaveT = null;
      const max = el.scrollHeight - el.clientHeight;
      const y = max > 40 ? el.scrollTop / max : 0;
      kvSet('pos', { p: S.page, y: Math.round(y * 1000) / 1000, mode: S.mode }).catch(() => {});
    }, 400);
  }, { passive: true });
}

async function paintChrome() {
  const toc = mergedToc();
  const chapters = chaptersOf(toc);
  const ch = chapterAt(toc, chapters, S.page);
  const hc = $('#hchap'), hp = $('#hpage'), pb = $('#pbar');
  if (hc) hc.textContent = ch ? ch.title : '';
  if (hp) hp.textContent = 'صفحة ' + ar(S.page) + ' من ' + ar(S.total) + ' · ' + ar(Math.round(S.page / Math.max(1, S.total) * 100)) + '٪';
  if (pb) pb.style.width = (S.page / Math.max(1, S.total) * 100).toFixed(1) + '%';
  const mp = $('#mp'), mt = $('#mt');
  if (mp) mp.textContent = ar(S.page);
  if (mt) mt.textContent = 'من ' + ar(S.total);
  const bp = $('#bprev'), bn = $('#bnext');
  if (bp) bp.disabled = S.page <= 1;
  if (bn) bn.disabled = S.page >= S.total;
}

function paintPill() {
  const old = $('.pill'); if (old) old.remove();
  if (!S.pdf || S.indexedUpTo >= S.total) return;
  const pct = Math.round(S.indexedUpTo / Math.max(1, S.total) * 100);
  const d = document.createElement('div');
  d.className = 'pill';
  d.innerHTML = '<div class="in">⏳ بيفهرس الكتاب <b>' + ar(pct) + '٪</b> — تقدر تقرا عادي</div>';
  document.body.appendChild(d);
}

/* ---- paint the page ---- */
let paintToken = 0;
async function paintPage(resetScroll) {
  const body = $('#rbody');
  if (!body) return;
  const my = ++paintToken;
  await paintChrome();

  if (S.mode === 'page') return paintImage(my);

  let text = S.texts[S.page];
  if (text === undefined) {
    body.innerHTML = '<div class="page"><div class="empty">بيفتح الصفحة…</div></div>';
    try { text = await extractPage(S.page); } catch (e) { text = ''; }
    if (my !== paintToken) return;
    S.texts[S.page] = text;
    collectHeads(S.page, text);
    pagesPut([[S.page, { t: text }]]).catch(() => {});
  }

  const lines = String(text || '').split('\n');
  let html = '';
  let first = true;
  for (const ln of lines) {
    if (!ln) continue;
    if (ln.charCodeAt(0) === 1) {
      const i = ln.indexOf(H2, 1);
      const lvl = parseInt(ln.slice(1, i), 10) || 3;
      const t = esc(ln.slice(i + 1));
      const cls = lvl === 1 ? 'l1' : lvl === 2 ? 'l2' : 'l3';
      html += '<h' + (lvl === 1 ? 2 : 3) + ' class="' + cls + '">' + t + '</h' + (lvl === 1 ? 2 : 3) + '>';
      first = false;
    } else {
      html += '<p' + (first ? ' class="first"' : '') + '>' + esc(ln) + '</p>';
      first = false;
    }
  }
  if (!html) html = '<p class="tiny">الصفحة دي مفيش فيها نص (غالبًا صورة أو جدول). جرّب وضع «صفحة».</p>';

  body.innerHTML = '<div class="page ltr"><div class="txt' + (PREFS.serif ? '' : ' sans') + '" style="--fs:' + PREFS.fs + '">' + html + '</div>' + pageFoot() + '</div>';
  if (resetScroll) body.scrollTop = 0;
  bindFoot();
}

function pageFoot() {
  const z = PREFS.zoom || 1;
  const zi = zoomIndex(z);
  const label = '×' + ar(String(ZOOM_STEPS[zi]).replace('.', '٫'));
  return `<div class="pagefoot">
    <span>صفحة ${ar(S.page)} من ${ar(S.total)}</span>
    <span class="footctl">
      ${S.mode === 'page' ? `<span class="zoomrow">
        <button class="zbtn" data-z="-1" ${zi <= 0 ? 'disabled' : ''} aria-label="تصغير">−</button>
        <button class="zval" data-zr="1" aria-label="إرجاع الحجم الأصلي">${label}</button>
        <button class="zbtn" data-z="1" ${zi >= ZOOM_STEPS.length - 1 ? 'disabled' : ''} aria-label="تكبير">+</button>
      </span>` : ''}
      <button data-m="text" class="${S.mode === 'text' ? 'on' : ''}">نص</button>
      <button data-m="page" class="${S.mode === 'page' ? 'on' : ''}">صفحة</button>
    </span>
  </div>`;
}

const ZOOM_STEPS = [1, 1.4, 1.8, 2.4, 3];
function zoomIndex(z) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < ZOOM_STEPS.length; i++) {
    const d = Math.abs(ZOOM_STEPS[i] - (z || 1));
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

/* يعيد الرسم مع الحفاظ على مكان التمرير الأفقي */
function repaintKeepScroll() {
  const wrap = $('#iw');
  if (wrap && wrap.scrollWidth > wrap.clientWidth + 4) {
    S.zoomAnchor = wrap.scrollLeft / wrap.scrollWidth;
  } else {
    S.zoomAnchor = null;
  }
  paintPage(false);
}

function bindFoot() {
  $$('.pagefoot [data-m]').forEach(b => b.addEventListener('click', () => {
    if (S.mode === b.dataset.m) return;
    S.mode = b.dataset.m;
    PREFS.mode = S.mode; savePrefs();
    paintPage(false);
  }));
  $$('.pagefoot [data-z]').forEach(b => b.addEventListener('click', () => {
    const step = parseInt(b.dataset.z, 10) || 0;
    const zi = clamp(zoomIndex(PREFS.zoom) + step, 0, ZOOM_STEPS.length - 1);
    const nz = ZOOM_STEPS[zi];
    if (Math.abs(nz - (PREFS.zoom || 1)) < 0.01) return;
    PREFS.zoom = nz; savePrefs();
    repaintKeepScroll();
  }));
  $$('.pagefoot [data-zr]').forEach(b => b.addEventListener('click', () => {
    if ((PREFS.zoom || 1) === 1) return;
    PREFS.zoom = 1; savePrefs();
    repaintKeepScroll();
  }));
}

async function paintImage(my) {
  const body = $('#rbody');
  body.innerHTML = '<div class="imgwrap" id="iw"><div class="empty">بيرسم الصفحة…</div></div>';
  try {
    const pg = await S.pdf.getPage(S.page);
    if (my !== paintToken) return;
    const vp1 = pg.getViewport({ scale: 1 });
    const wrap = $('#iw');
    const avail = Math.max(200, (wrap.clientWidth || window.innerWidth) - 16);
    const css = (avail / vp1.width) * (PREFS.zoom || 1);
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    const vp = pg.getViewport({ scale: css * dpr });
    const cv = document.createElement('canvas');
    cv.width = Math.floor(vp.width);
    cv.height = Math.floor(vp.height);
    cv.style.width = Math.floor(vp1.width * css) + 'px';
    cv.style.height = Math.floor(vp1.height * css) + 'px';
    wrap.innerHTML = '';
    wrap.appendChild(cv);
    await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
    if (my !== paintToken) return;
    /* شريط الصفحة بره منطقة التمرير، عشان يفضل في متناول الإيد وانت مكبّر */
    const foot = document.createElement('div');
    foot.innerHTML = pageFoot();
    body.appendChild(foot.firstElementChild);
    bindFoot();
    if (S.zoomAnchor !== null && S.zoomAnchor !== undefined) {
      const w = $('#iw');
      if (w) w.scrollLeft = Math.round(S.zoomAnchor * w.scrollWidth);
      S.zoomAnchor = null;
    }
  } catch (e) {
    body.innerHTML = '<div class="page"><div class="empty">مقدرتش أرسم الصفحة. جرّب وضع «نص».</div></div>';
  }
}

async function goPage(p, resetScroll) {
  if (!S.pdf) return;
  const n = clamp(Math.round(p), 1, S.total);
  if (n === S.page && !resetScroll) { const b = $('#rbody'); if (b) b.scrollTop = 0; }
  S.page = n;
  kvSet('pos', { p: n, y: 0, mode: S.mode }).catch(() => {});
  await paintPage(resetScroll !== false);
  const b = $('#rbody'); if (b) b.scrollTop = 0;
}

/* ============================================================
   الشيتات (فهرس / بحث / إعدادات / انتقال)
   ============================================================ */
function closeSheet() {
  const sc = $('.scrim'), sh = $('.sheet');
  if (sc) { sc.classList.remove('on'); setTimeout(() => sc.remove(), 220); }
  if (sh) { sh.classList.remove('on'); setTimeout(() => sh.remove(), 240); }
  S.sheet = null;
}

function sheetOpen(kind, title, bodyHTML, footerHTML) {
  closeSheet();
  S.sheet = kind;
  const sc = document.createElement('div');
  sc.className = 'scrim';
  sc.addEventListener('click', closeSheet);
  document.body.appendChild(sc);
  const sh = document.createElement('div');
  sh.className = 'sheet';
  sh.setAttribute('role', 'dialog');
  sh.innerHTML = '<div class="grab"><i></i></div>' +
    '<div class="sh"><h2>' + esc(title) + '</h2><button class="x" aria-label="قفل">✕</button></div>' +
    '<div class="sbody" id="sbody">' + bodyHTML + '</div>' +
    (footerHTML ? '<div class="sfix">' + footerHTML + '</div>' : '');
  document.body.appendChild(sh);
  $('.x', sh).addEventListener('click', closeSheet);
  requestAnimationFrame(() => { sc.classList.add('on'); sh.classList.add('on'); });
  return sh;
}

function paintSheetBody() {
  if (S.sheet === 'toc') openToc(true);
  if (S.sheet === 'search') { /* النتايج بتترسم من نفس الدالة */ }
}

/* ---------------- الفهرس ---------------- */
function openToc(keepOpen) {
  const toc = mergedToc();
  const chapters = chaptersOf(toc);
  const rows = chapters.map((c, i) => {
    const next = chapters[i + 1] ? chapters[i + 1].page : S.total + 1;
    const subs = toc.filter(e => e.page >= c.page && e.page < next && e.level >= 2);
    return { c: c, subs: subs, kws: (S.topics && S.topics[i]) || [], i: i };
  });

  const listHTML = rows.map(r => {
    const here = S.page >= r.c.page && S.page < (rows[r.i + 1] ? rows[r.i + 1].c.page : S.total + 1);
    return '<li data-i="' + r.i + '"' + (here ? ' class="here"' : '') + '>' +
      '<button class="ch"><span class="num">' + ar(r.i + 1) + '</span>' +
      '<span class="nm">' + esc(r.c.title) + '</span>' +
      '<span class="pg">ص ' + ar(r.c.page) + '</span></button>' +
      '<ul class="subs">' +
      '<li><button data-go="' + r.c.page + '"><span class="nm">▶ ابدأ الفصل</span><span class="pg">ص ' + ar(r.c.page) + '</span></button></li>' +
      r.subs.map(s => '<li><button class="' + (s.level >= 3 ? 'l3' : '') + (sectionAt(toc, S.page) === s ? ' here' : '') + '" data-go="' + s.page + '">' +
        '<span class="nm">' + esc(s.title) + '</span><span class="pg">ص ' + ar(s.page) + '</span></button></li>').join('') +
      (r.kws.length ? '<li class="chipsli"><div class="chips"><div class="lb">مواضيع الفصل</div>' + r.kws.map(k => '<button data-term="' + esc(k) + '">' + esc(k) + '</button>').join('') + '</div></li>' : '') +
      '</ul>' +
      '</li>';
  }).join('');

  const sh = sheetOpen('toc', 'الفهرس', `
    <div class="searchbar" style="padding:0 0 10px"><input id="tocq" type="search" placeholder="دوّر في الفهرس… (sepsis، airway)" autocomplete="off"></div>
    <ul class="toc" id="toclist">${listHTML}</ul>
    <div id="tocres"></div>`);

  const body = $('#sbody', sh);
  const openCurrent = () => {
    const li = $('li.here', body);
    if (li) {
      li.classList.add('open');
      setTimeout(() => {
        const r = li.getBoundingClientRect(), c = body.getBoundingClientRect();
        body.scrollTop += (r.top - c.top) - 70;
      }, 60);
    }
  };
  if (!keepOpen) openCurrent();

  $$('#toclist .ch', body).forEach(b => b.addEventListener('click', () => {
    const li = b.parentElement;
    li.classList.toggle('open');
  }));
  $$('#toclist [data-go]', body).forEach(b => b.addEventListener('click', () => {
    const p = parseInt(b.dataset.go, 10);
    closeSheet();
    goPage(p);
  }));
  $$('#toclist [data-term]', body).forEach(b => b.addEventListener('click', () => {
    const term = b.dataset.term;
    openSearch(term);
  }));

  const q = $('#tocq', body);
  if (q) q.addEventListener('input', () => {
    const s = q.value.trim().toLowerCase();
    const list = $('#toclist', body), res = $('#tocres', body);
    if (!s) { list.style.display = ''; res.innerHTML = ''; return; }
    list.style.display = 'none';
    const hits = toc.filter(e => e.title.toLowerCase().indexOf(s) > -1).slice(0, 80);
    res.innerHTML = hits.length
      ? '<div class="res">' + hits.map(e => '<button class="hit" data-go="' + e.page + '"><div class="hsec">ص ' + ar(e.page) + '</div><div class="snip" style="direction:rtl;text-align:right;font-size:14px">' + esc(e.title) + '</div></button>').join('') + '</div>'
      : '<div class="empty">مفيش قسم بالاسم ده في الفهرس. جرّب البحث في نص الكتاب.</div>';
    $$('#tocres [data-go]', body).forEach(b => b.addEventListener('click', () => {
      closeSheet(); goPage(parseInt(b.dataset.go, 10));
    }));
  });
}

/* ---------------- البحث ---------------- */
function openSearch(seed) {
  const sh = sheetOpen('search', 'بحث في الكتاب', `
    <div class="searchbar" style="padding:0 0 10px"><input id="sq" type="search" placeholder="اكتب موضوع… (sepsis، ARDS، vasopressor)" autocomplete="off" value="${esc(seed || '')}"></div>
    <div id="sres"><div class="empty">${seed ? 'بيدوّر…' : 'اكتب كلمة أو موضوع، والنتايج بتتجمّع بالفصل والقسم.'}</div></div>`);
  const body = $('#sbody', sh);
  const input = $('#sq', body);
  const res = $('#sres', body);
  let t = null;

  const paint = (hits, done) => {
    if (!hits.length) {
      res.innerHTML = '<div class="empty">مفيش نتايج لـ «' + esc(input.value.trim()) + '»' +
        (S.indexedUpTo < S.total ? '<br><br>الفهرس لسه بيتبني (' + ar(Math.round(S.indexedUpTo / Math.max(1, S.total) * 100)) + '٪) — جرّب تاني بعد شوية.' : '') + '</div>';
      return;
    }
    const groups = [];
    const idx = {};
    for (const h of hits) {
      const k = h.chapter || '—';
      if (!(k in idx)) { idx[k] = groups.length; groups.push({ k: k, items: [] }); }
      groups[idx[k]].items.push(h);
    }
    res.innerHTML = '<div class="res">' + groups.map(g =>
      '<div class="ghead">' + esc(g.k) + ' <span>' + ar(g.items.length) + ' نتيجة</span></div>' +
      g.items.map(h => '<button class="hit" data-go="' + h.p + '">' +
        (h.section ? '<div class="hsec">' + esc(h.section) + '</div>' : '') +
        '<div class="snip">' + h.snip + '</div>' +
        '<div class="hp">صفحة ' + ar(h.p) + '</div></button>').join('')
    ).join('') + (done ? '' : '<div class="empty">بيكمّل…</div>') + '</div>';
    $$('[data-go]', res).forEach(b => b.addEventListener('click', () => {
      closeSheet();
      goPage(parseInt(b.dataset.go, 10));
    }));
  };

  const run = () => {
    const q = input.value.trim();
    if (!q) { res.innerHTML = '<div class="empty">اكتب كلمة أو موضوع.</div>'; return; }
    if (!S.indexedUpTo) { res.innerHTML = '<div class="empty">الفهرس لسه بيتبني. استنى شوية وجرّب تاني.</div>'; return; }
    runSearch(q, paint);
  };

  input.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(run, 260);
  });
  setTimeout(() => { input.focus(); if (seed) run(); }, 240);
}

/* ---------------- إعدادات ---------------- */
function openSettings() {
  const textBytes = Object.keys(S.texts).reduce((a, k) => a + (S.texts[k] ? S.texts[k].length * 2 : 0), 0);
  const sh = sheetOpen('set', 'إعدادات القراءة', `
    <div class="setrow"><div class="lb">حجم الخط</div>
      <div class="seg" id="segfs">
        ${[0.85, 1, 1.15, 1.35].map((v, i) => '<button data-fs="' + v + '" class="' + (Math.abs(PREFS.fs - v) < 0.01 ? 'on' : '') + '">' + ['ص', 'م', 'ك', 'أك'][i] + '</button>').join('')}
      </div></div>
    <div class="setrow"><div class="lb">شكل الحرف</div>
      <div class="seg" id="segfont">
        <button data-serif="1" class="${PREFS.serif ? 'on' : ''}">Serif</button>
        <button data-serif="0" class="${PREFS.serif ? '' : 'on'}">Sans</button>
      </div></div>
    <div class="setrow"><div class="lb">الوضع</div>
      <div class="seg" id="segtheme">
        ${[['light', 'فاتح'], ['sepia', 'سيبيا'], ['dark', 'ليلي']].map(x => '<button data-theme="' + x[0] + '" class="' + (PREFS.theme === x[0] ? 'on' : '') + '">' + x[1] + '</button>').join('')}
      </div></div>
    <div class="setrow"><div class="lb">القراءة الافتراضية</div>
      <div class="seg" id="segmode">
        <button data-mode="text" class="${S.mode === 'text' ? 'on' : ''}">نص</button>
        <button data-mode="page" class="${S.mode === 'page' ? 'on' : ''}">صفحة</button>
      </div></div>

    <div class="setrow" style="border-bottom:0"><div class="lb">الكتاب على الجهاز<small id="stinfo">—</small></div></div>
    <div class="kv" id="stinfo2"></div>
    <button class="btn" id="replace">🔄 استبدل الملف بملف تاني</button>
    <button class="btn danger" id="del">🗑 احذف النسخة من الجهاز</button>
    <p class="note-sm">الحذف بيشيل نسخة الكتاب والفهرس من التطبيق بس. الملف الأصلي اللي على موبايلك أو درايف ما بيتأثرش، وتقدر تفتحه تاني في أي وقت.</p>
    <button class="btn" id="home">↩ رجوع لحاسبات العناية</button>`);

  const body = $('#sbody', sh);
  const repaint = () => { closeSheet(); setTimeout(openSettings, 60); };

  $$('#segfs button', body).forEach(b => b.addEventListener('click', () => {
    PREFS.fs = parseFloat(b.dataset.fs); savePrefs(); paintPage(false); repaint();
  }));
  $$('#segfont button', body).forEach(b => b.addEventListener('click', () => {
    PREFS.serif = b.dataset.serif === '1'; savePrefs(); paintPage(false); repaint();
  }));
  $$('#segtheme button', body).forEach(b => b.addEventListener('click', () => {
    PREFS.theme = b.dataset.theme; savePrefs(); applyTheme(); repaint();
  }));
  $$('#segmode button', body).forEach(b => b.addEventListener('click', () => {
    S.mode = b.dataset.mode; PREFS.mode = S.mode; savePrefs(); paintPage(true); repaint();
  }));

  const info = $('#stinfo', body), info2 = $('#stinfo2', body);
  if (S.meta) {
    info.textContent = (S.meta.title || S.meta.name) + ' · ' + ar(S.total) + ' صفحة';
    info2.innerHTML = 'الملف: <b>' + bytes(S.meta.size) + '</b><br>الفهرس: <b>' + bytes(textBytes) + '</b><br>' +
      'المجموع على الجهاز: <b>' + bytes((S.meta.size || 0) + textBytes) + '</b><br>' +
      'الفهرسة: <b>' + ar(Math.round(S.indexedUpTo / Math.max(1, S.total) * 100)) + '٪</b>' +
      (S.indexing ? ' (شغالة دلوقتي)' : '');
  }

  $('#replace', body).addEventListener('click', () => {
    closeSheet();
    setTimeout(pickFile, 200);
  });
  $('#del', body).addEventListener('click', async () => {
    const btn = $('#del', body);
    if (btn.dataset.armed !== '1') {
      btn.dataset.armed = '1';
      btn.textContent = 'متأكد؟ اضغط تاني للحذف';
      return;
    }
    loading(true, 'بيحذف النسخة…', '');
    try { await wipeAll(); } catch (e) {}
    try { localStorage.removeItem('icubook:pos'); } catch (e) {}
    setTimeout(() => location.reload(), 250);
  });
  $('#home', body).addEventListener('click', () => { location.href = '../'; });
}

/* ---------------- انتقال لصفحة ---------------- */
function openGoto() {
  const sh = sheetOpen('goto', 'انتقال لصفحة', `
    <div class="searchbar" style="padding:0 0 12px"><input id="gp" type="number" inputmode="numeric" min="1" max="${S.total}" placeholder="رقم الصفحة (1–${S.total})" value="${S.page}"></div>
    <button class="btn primary" id="gobtn">افتح الصفحة</button>
    <p class="note-sm">رقم الصفحة هنا هو رقم صفحة ملف الـPDF نفسه (ممكن يختلف عن رقم الصفحة المطبوع في الكتاب).</p>`);
  const body = $('#sbody', sh);
  const inp = $('#gp', body);
  const go = () => {
    const p = parseInt(inp.value, 10);
    if (!p) return;
    closeSheet(); goPage(p);
  };
  $('#gobtn', body).addEventListener('click', go);
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
}

/* ============================================================
   تحميل الملف وتشغيل التطبيق
   ============================================================ */
async function onFile(file) {
  if (!file) return;
  if (file.size < 1024) { toast('الملف صغير أوي — مش PDF سليم'); return; }
  loading(true, 'بيقرا الملف…', '');
  let buf;
  try { buf = await file.arrayBuffer(); } catch (e) { loading(false); toast('مقدرتش أقرا الملف'); return; }
  const head = new Uint8Array(buf.slice(0, 4));
  if (!(head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46)) {
    loading(false); toast('الملف ده مش PDF'); return;
  }
  const blob = new Blob([buf], { type: 'application/pdf' });
  let pdf;
  try {
    const task = pdfjsLib.getDocument({ data: new Uint8Array(buf), standardFontDataUrl: STD_FONT_URL, useSystemFonts: false });
    task.onProgress = p => {
      if (p && p.total) loading(true, 'بيقرا الملف…', Math.round(p.loaded / p.total * 100) + '٪');
    };
    pdf = await task.promise;
  } catch (e) {
    console.error(e);
    loading(false); toast('الملف مقروءش — ممكن يكون تالف أو محمي بكلمة سر'); return;
  }
  loading(true, 'بيبني الفهرس…', '');
  let title = '';
  try {
    const md = await pdf.getMetadata();
    title = (md && md.info && md.info.Title) || '';
  } catch (e) {}
  if (!title || /^untitled$/i.test(title)) title = file.name.replace(/\.pdf$/i, '');

  S.pdf = pdf;
  S.total = pdf.numPages;
  S.body = await estimateBody(pdf, S.total);
  const furn = await detectFurniture(pdf, S.total);
  S.furn = furn;
  S.furnSet = {};
  furn.forEach(k => { S.furnSet[k] = 1; });
  S.toc = await outlineToToc(pdf);
  S.heads = [];
  S.texts = {};
  S.indexedUpTo = 0;
  S.page = 1;
  S.meta = { name: file.name, size: file.size, pages: S.total, title: title, added: Date.now(), body: S.body };

  try {
    await wipeAll();
    await kvSet('meta', S.meta);
    await kvSet('file', blob);
    await kvSet('toc', S.toc);
    await kvSet('furn', furn);
    await kvSet('heads', []);
    await kvSet('idx', 0);
    await kvSet('topics', {});
    await kvSet('pos', { p: 1, y: 0, mode: PREFS.mode });
  } catch (e) {
    console.warn(e);
    loading(false);
    toast('مساحة الجهاز مش كفاية لتخزين الكتاب');
    return;
  }
  loading(false);
  renderReader();
  await paintPage(true);
  paintPill();
  indexAll();
}

async function boot() {
  applyTheme();
  let meta = null;
  try { meta = await kvGet('meta'); } catch (e) { meta = null; }
  if (!meta) { renderOnboarding(); return; }
  let blob = null;
  try { blob = await kvGet('file'); } catch (e) { blob = null; }
  if (!blob) { renderOnboarding(); return; }

  S.meta = meta; S.total = meta.pages;
  renderReader();
  loading(true, 'بيفتح الكتاب…', '');
  try {
    const buf = await blob.arrayBuffer();
    S.pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf), standardFontDataUrl: STD_FONT_URL, useSystemFonts: false }).promise;
  } catch (e) {
    console.error(e);
    loading(false);
    toast('مقدرتش أفتح الملف المحفوظ');
    return;
  }
  S.body = meta.body || 10;
  try {
    S.furn = (await kvGet('furn')) || [];
    S.furnSet = {};
    S.furn.forEach(k => { S.furnSet[k] = 1; });
  } catch (e) { S.furnSet = {}; }
  try { S.toc = (await kvGet('toc')) || []; } catch (e) { S.toc = []; }
  try { S.heads = (await kvGet('heads')) || []; } catch (e) { S.heads = []; }
  try { S.topics = (await kvGet('topics')) || {}; } catch (e) { S.topics = {}; }
  try {
    const all = await pagesAll();
    let maxP = 0;
    for (const [n, rec] of all) { if (rec && rec.t !== undefined) { S.texts[n] = rec.t; if (n > maxP) maxP = n; } }
    S.indexedUpTo = maxP;
  } catch (e) {}
  let pos = null;
  try { pos = await kvGet('pos'); } catch (e) {}
  S.page = clamp((pos && pos.p) || 1, 1, S.total);
  S.mode = (pos && pos.mode) || PREFS.mode || 'text';
  loading(false);
  await paintPage(true);
  if (pos && pos.y > 0.02) {
    const b = $('#rbody');
    if (b) requestAnimationFrame(() => { b.scrollTop = pos.y * (b.scrollHeight - b.clientHeight); });
  }
  paintPill();
  indexAll();
}

function pickFile() {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = 'application/pdf,.pdf';
  inp.style.position = 'fixed';
  inp.style.left = '-9999px';
  document.body.appendChild(inp);
  inp.addEventListener('change', async () => {
    const f = inp.files && inp.files[0];
    try { inp.remove(); } catch (e) {}
    if (f) await onFile(f);
  });
  inp.click();
}

document.addEventListener('keydown', e => {
  if (S.sheet) return;
  if (e.key === 'ArrowRight') goPage(S.page - 1);
  if (e.key === 'ArrowLeft') goPage(S.page + 1);
});

/* service worker */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {});
  });
}

boot();
