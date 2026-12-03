/* 실전 홀덤 랩 - 서비스 워커
 * 네트워크 우선: 온라인이면 항상 최신 파일을 받고, 받은 파일은 캐시에 저장.
 * 오프라인이면 캐시에서 꺼내 씀 (?v= 쿼리는 무시하고 찾음). */
const CACHE = 'holdem-lab-v2'; // 파일을 바꾸면 숫자를 올리세요
const FILES = [
  './', 'index.html', 'style.css', 'engine.js', 'app.js', 'simple.js', 'solver.js',
  'data/preflop-equity.js', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-32.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  const key = url.origin + url.pathname; // ?v= 없이 저장
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(key, copy)); }
      return res;
    }).catch(() => caches.match(key).then(r => r || caches.match(req, { ignoreSearch: true })))
  );
});
