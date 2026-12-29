// Service worker: keeps the app's files on the phone so it opens at the gym without a connection,
// and shows push notifications. Registered as sw.js?v=<version>, so each update installs a fresh copy.

const V = new URL(location.href).searchParams.get('v') || 'dev';
const SHELL = `ft-shell-${V}`;
const RUNTIME = 'ft-runtime';
const MODULES = ['app', 'program', 'config', 'store', 'picker', 'choice', 'camera', 'puregym', 'race', 'calc'];
const FILES = ['./', 'icon.svg', 'icon-192.png', 'manifest.webmanifest', `css/style.css?v=${V}`, ...MODULES.map((m) => `js/${m}.js?v=${V}`)];
// Third-party files the app needs: the Supabase client and the fonts.
const CDN = /^https:\/\/(cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com)\//;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(SHELL)
      .then((c) => c.addAll(FILES.map((f) => new Request(new URL(f, self.registration.scope), { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ft-shell-') && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const timeout = (ms) => new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // The page: fresh from the network when it answers within 4 s, otherwise the copy on the phone.
  if (req.mode === 'navigate') {
    e.respondWith(
      Promise.race([fetch(req), timeout(4000)])
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(SHELL).then((c) => c.put(new URL('./', self.registration.scope), copy));
          }
          return res;
        })
        .catch(() => caches.match(new URL('./', self.registration.scope)).then((r) => r || Response.error()))
    );
    return;
  }

  // Versioned app files and CDN files: the phone's copy first, the network fills the gaps.
  if (url.origin === location.origin || CDN.test(req.url)) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok || res.type === 'opaque') {
              const copy = res.clone();
              caches.open(RUNTIME).then((c) => c.put(req, copy));
            }
            return res;
          })
      )
    );
  }
  // Everything else (the database) goes straight to the network.
});

self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = e.data?.json() ?? {};
  } catch {
    d = { body: e.data?.text() };
  }
  e.waitUntil(
    self.registration.showNotification(d.title || 'Fitness Tracker', {
      body: d.body || '',
      tag: d.tag,
      icon: new URL('icon-192.png', self.registration.scope).href,
      badge: new URL('icon-192.png', self.registration.scope).href,
      data: { url: new URL(d.url || './#race', self.registration.scope).href },
    })
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = e.notification.data?.url || self.registration.scope;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => c.url.startsWith(self.registration.scope));
      if (open) {
        open.navigate(url).catch(() => {});
        return open.focus();
      }
      return self.clients.openWindow(url);
    })
  );
});
