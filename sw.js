// يحفظ ملفات التطبيق ليعمل دون إنترنت. لا علاقة له ببيانات السيارة
// غيّر رقم الإصدار مع كل تحديث للملفات
const CACHE = 'my-charger-3';
const FILES = ['./', 'index.html', 'app.css', 'logic.js', 'store.js', 'app.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('my-charger-') && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), key = e.request.mode === 'navigate' ? 'index.html' : e.request;
    const hit = await c.match(key, { ignoreSearch: true });
    if (hit) return hit;
    // إن حذف النظام الملفات المحفوظة نعيد حفظها عند أول اتصال
    const r = await fetch(e.request);
    if (r.ok) e.waitUntil(c.keys().then(k => k.length < FILES.length ? c.addAll(FILES) : null).catch(() => {}));
    return r;
  })());
});
