// 앱 화면과 파이썬 엔진을 캐시해 오프라인에서도 열리고 실행되게 함.
// 실행 중 input() 입력을 위해 교차 출처 격리(COOP/COEP) 헤더도 붙임.
const C = 'pyp-v10', PY = 'pyodide-0.28.3';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'py-worker.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C && k !== PY).map(k => caches.delete(k)))));
  self.clients.claim();
});
function iso(r) {
  if (!r || r.status === 0) return r;
  const h = new Headers(r.headers);
  h.set('Cross-Origin-Embedder-Policy', 'require-corp');
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Cross-Origin-Resource-Policy', 'cross-origin');
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
}
self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET') return;
  if (u.origin === location.origin) {
    e.respondWith(fetch(req).then(r => {
      if (r.ok) { const cp = r.clone(); caches.open(C).then(c => c.put(req, cp)); }
      return iso(r);
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r ? iso(r) : Response.error())));
    return;
  }
  if (u.hostname === 'cdn.jsdelivr.net' && u.pathname.startsWith('/pyodide/')) {
    e.respondWith(caches.open(PY).then(async c => {
      const hit = await c.match(u.href); if (hit) return hit;
      const r = await fetch(u.href, { mode: 'cors', credentials: 'omit' });
      if (r.ok) c.put(u.href, r.clone());
      return r;
    }));
    return;
  }
  if (req.mode === 'no-cors') e.respondWith(fetch(u.href, { mode: 'cors', credentials: 'omit' }).catch(() => fetch(req)));
});
