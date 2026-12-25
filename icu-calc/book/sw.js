/* قارئ الكتاب — service worker مستقل
   الكاش هنا بيغطي ملفات القارئ بس (pdf.js + الواجهة)، مش الكتاب نفسه.
   الكتاب بيتخزن في IndexedDB على الجهاز. */
const CACHE = 'icu-book-v4';
const SHELL = [
  './', './index.html', './book.js?v=4', './book.css?v=4',
  './pdf.min.js', './pdf.worker.min.js',
  '../plex-400-ar.woff2', '../plex-700-ar.woff2',
  './std-fonts/LiberationSans-Regular.ttf',
  './std-fonts/LiberationSans-Bold.ttf',
  './std-fonts/LiberationSans-Italic.ttf',
  './std-fonts/LiberationSans-BoldItalic.ttf',
  './std-fonts/FoxitSerif.pfb',
  './std-fonts/FoxitSerifBold.pfb',
  './std-fonts/FoxitSerifItalic.pfb',
  './std-fonts/FoxitSerifBoldItalic.pfb',
  './std-fonts/FoxitFixed.pfb',
  './std-fonts/FoxitFixedBold.pfb',
  './std-fonts/FoxitFixedItalic.pfb',
  './std-fonts/FoxitFixedBoldItalic.pfb',
  './std-fonts/FoxitSymbol.pfb',
  './std-fonts/FoxitDingbats.pfb'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.all(SHELL.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k.indexOf('icu-book-') === 0 && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  e.respondWith(
    caches.match(req).then(hit => {
      if (hit) return hit;
      return fetch(req).then(res => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => {
        if (req.mode === 'navigate') return caches.match('./index.html');
        return new Response('', { status: 504 });
      });
    })
  );
});
