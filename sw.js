/* سوبر ماركت الأمانة - عامل الخدمة
   مع كل بناء جديد: غيّر VERSION و BUILD. الاتنين بيدخلوا في اسم الكاش،
   والتطبيق بيقرا الاسم من هنا (مش من نسخة تانية في الملف) عشان ما يحصلش تعارض. */
const VERSION = "v14";
const BUILD = "2026-12-29-v14";
const CACHE = "amanah-pos-" + VERSION + "-" + BUILD;
const SHELL = ["./", "./index.html", "./manifest.json", "./icon-192.png", "./icon-512.png"];
const NAV_TIMEOUT = 3000; /* لو النت معلّق، منستناش أكتر من كده ونفتح من الكاش */

/* التثبيت: مفيش skipWaiting غير لما الملفات كلها تتحفظ فعلًا.
   لو أي ملف فشل (404 أو النت قطع)، العامل الجديد يفضل مستني، والقديم بيكمل
   شغل بكاشه السليم. مفيش حالة يبقى فيها كاش ناقص وهو شغال. */
const TMP = CACHE + "-tmp";

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    /* بنحمّل النسخة الجديدة في كاش مؤقت الأول. كاش النسخة الحقيقية ما بيتلمسش
       غير لما الملفات كلها تكون اتحفظت فعلًا. */
    const tmp = await caches.open(TMP);
    try {
      await tmp.addAll(SHELL);
      const ok = await tmp.match("./index.html");
      if (!ok) throw new Error("shell-incomplete");
    } catch (err) {
      await caches.delete(TMP);
      throw err; /* العامل الجديد يفضل مستني، والقديم بيكمل بكاشه السليم */
    }
    const cache = await caches.open(CACHE);
    for (const url of SHELL) {
      const hit = await tmp.match(url, { ignoreSearch: true });
      if (hit) await cache.put(url, hit);
    }
    await caches.delete(TMP);
    await self.skipWaiting();
  })());
});

/* التنشيط: بنمسح الكاشات القديمة بس بعد ما نتأكد إن كاش النسخة دي فيه التطبيق.
   لو مش متأكدين، منمسحش حاجة خالص — الكاش القديم هو اللي بيفتح المحل أوفلاين. */
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const ready = await cache.match("./index.html");
    if (ready) {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter(k => k !== CACHE && k.indexOf("amanah-pos-") === 0).map(k => caches.delete(k))
      );
    }
    await self.clients.claim();
  })());
});

/* التطبيق بيسأل: إنت شغال بنسخة إيه؟ الرد هو اللي بيتعرض في شاشة «نسخة احتياطية». */
/* لون شريط الحالة في الـ manifest بيتبع لون البرنامج اللي اختاره المستخدم:
   الصفحة بتبعت اللون هنا، وإحنا بنقدّمه مع نفس الـ manifest. */
let THEME_COLOR = "#0d7a63";

self.addEventListener("message", event => {
  const d = event.data || {};
  if (d.type === "build-info" && event.ports && event.ports[0]) {
    event.ports[0].postMessage({ cache: CACHE, version: VERSION, build: BUILD });
  }
  if (d.type === "theme-color" && typeof d.color === "string" && /^#[0-9a-fA-F]{6}$/.test(d.color)) {
    THEME_COLOR = d.color;
  }
});

async function manifestWithTheme(req) {
  try {
    const cache = await caches.open(CACHE);
    let res = await cache.match(req);
    if (!res) res = await fetch(req);
    if (!res || !res.ok) throw new Error("no manifest");
    const data = await res.clone().json();
    data.theme_color = THEME_COLOR;
    return new Response(JSON.stringify(data), {
      status: 200,
      headers: { "Content-Type": "application/manifest+json; charset=utf-8" }
    });
  } catch (e) {
    return fetch(req).catch(() => new Response("{}", {
      status: 200,
      headers: { "Content-Type": "application/manifest+json; charset=utf-8" }
    }));
  }
}

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.endsWith("/manifest.json")) {
    event.respondWith(manifestWithTheme(req));
    return;
  }

  if (req.mode === "navigate") {
    event.respondWith(navFirst(req));
    return;
  }
  event.respondWith(assetFirst(req));
});

/* فتح التطبيق: النت الأول (عشان أي نسخة جديدة توصل من غير ما نعتمد على
   إن المتصفح لاحظ الـ sw.js)، والكاش هو الاحتياطي أوفلاين. */
async function navFirst(req) {
  const cache = await caches.open(CACHE);
  const net = fetch(req).then(res => {
    if (res && res.ok && res.type === "basic") {
      cache.put(req, res.clone()).catch(() => {});
    }
    return res;
  }).catch(() => null);

  const winner = await Promise.race([net, new Promise(res => setTimeout(() => res(null), NAV_TIMEOUT))]);
  if (winner && winner.ok) return winner;

  const cached =
    (await cache.match(req, { ignoreSearch: true })) ||
    (await cache.match("./index.html")) ||
    (await cache.match("./"));
  if (cached) return cached;

  const late = await net;
  if (late && late.ok) return late;
  return offlinePage();
}

/* باقي الملفات (الأيقونات و manifest): من الكاش الأول، وبيتجددوا في الخلفية. */
async function assetFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res && res.status === 200 && res.type === "basic") {
      cache.put(req, res.clone()).catch(() => {});
    }
    return res;
  } catch (e) {
    return new Response("", { status: 504, statusText: "offline" });
  }
}

function offlinePage() {
  return new Response(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>مفيش نت</title><div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;direction:rtl;padding:28px;line-height:1.7">' +
    '<h2 style="margin:0 0 10px">مفيش نت ومفيش نسخة محفوظة</h2>' +
    '<p style="margin:0">افتح التطبيق أول مرة والنت شغال، وبعد كده هيفتح أوفلاين عادي.</p></div>',
    { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}
