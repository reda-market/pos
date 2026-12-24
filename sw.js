/* سوبر ماركت الأمانة - عامل الخدمة
   غيّر رقم النسخة في CACHE مع كل بناء جديد عشان المتصفح ينزّل نسخة جديدة. */
const CACHE = "amanah-pos-v2-2026-12-24";
const SHELL = ["./", "./index.html", "./manifest.json", "./icon-192.png", "./icon-512.png"];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  /* فتح التطبيق: من الكاش الأول (شغال أوفلاين)، والكاش بيتجدد مع كل نسخة */
  if (req.mode === "navigate") {
    event.respondWith(
      caches.open(CACHE).then(cache =>
        cache.match("./index.html").then(hit => hit || fetch(req).catch(() => cache.match("./")))
      )
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE).then(cache =>
      cache.match(req).then(hit => {
        if (hit) return hit;
        return fetch(req).then(res => {
          if (res && res.status === 200 && res.type === "basic") {
            cache.put(req, res.clone());
          }
          return res;
        });
      })
    )
  );
});
