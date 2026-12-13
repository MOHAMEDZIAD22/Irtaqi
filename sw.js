// Service worker: lets Irtaqi open without internet and update itself.
//
// Lesson 8 (Ghiras v146-147): RAISE VERSION WITH EVERY CHANGE.
// A new VERSION makes the browser install the new files; app.js then reloads the page once.
const VERSION = 'irtaqi-v1.20.0';

const FILES = [
  './',
  'index.html',
  'css/style.css',
  'js/app.js',
  'js/config.js',
  'js/i18n.js',
  'js/parser.js',
  'js/progress.js',
  'js/backup.js',
  'js/screens/privacy.js',
  'js/screens/outbox.js',
  'js/validate.js',
  'js/ui.js',
  'js/notify.js',
  'js/install.js',
  'js/screens/attendance.js',
  'js/screens/auth.js',
  'js/screens/board.js',
  'js/screens/certificate.js',
  'js/screens/dashboard.js',
  'js/screens/halaqa.js',
  'js/screens/home.js',
  'js/screens/parent.js',
  'js/screens/progress-cards.js',
  'js/screens/record.js',
  'js/screens/report.js',
  'js/screens/school.js',
  'js/screens/settings.js',
  'js/screens/student.js',
  'js/mushaf.js',
  'js/stats.js',
  'js/store.js',
  'js/store-local.js',
  'js/store-remote.js',
  'js/surahs.js',
  'js/util.js',
  'js/voice.js',
  'manifest.webmanifest',
  'icons/icon.svg',
  'fonts/Amiri-Regular.woff2',
  'fonts/Amiri-Bold.woff2',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Network first for our own files (so updates show up fast), cache when offline.
// On a weak connection, the saved copy is shown after 4 seconds instead of waiting.
// Only good answers (200 OK) are saved, never a 404 or an error page.
// The Supabase library from the CDN is cached too, so the app opens without internet.
// (Only files are cached here. This file never touches the teacher's data.)
const SLOW_NETWORK_MS = 4000;

function saveCopy(req, res) {
  if (!res || !res.ok) return;
  const copy = res.clone();
  caches.open(VERSION).then((c) => c.put(req, copy));
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET') return;
  if (url.hostname === 'cdn.jsdelivr.net') {
    // Versions are pinned in the address, so a saved copy is always the right one.
    event.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => { saveCopy(req, res); return res; })));
    return;
  }
  if (url.origin !== location.origin) return;
  event.respondWith(new Promise((resolve) => {
    let done = false;
    const finish = (res) => { if (!done && res) { done = true; resolve(res); } };
    const fromCache = () => caches.match(req, { ignoreSearch: true });
    // Slow network: use the saved copy if there is one (otherwise keep waiting for the network).
    const timer = setTimeout(() => { fromCache().then(finish); }, SLOW_NETWORK_MS);
    fetch(req)
      .then((res) => { clearTimeout(timer); saveCopy(req, res); finish(res); })
      .catch(async () => {
        clearTimeout(timer);
        finish((await fromCache()) || (await caches.match('index.html')) || Response.error());
      });
  }));
});

// Notifications from the 'notify' server function (attendance, recitations, reports).
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data && event.data.text() }; }
  event.waitUntil(self.registration.showNotification(data.title || 'Irtaqi · ارتقِ', {
    body: data.body || '',
    icon: 'icons/icon-192.png',
    badge: 'icons/icon-192.png',
    data: { url: data.url || './' },
  }));
});

// Tapping the notification opens the child's page (or the report / certificate).
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data && event.notification.data.url;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
    for (const w of wins) if ('focus' in w) { w.navigate(url).catch(() => {}); return w.focus(); }
    return self.clients.openWindow(url);
  }));
});
