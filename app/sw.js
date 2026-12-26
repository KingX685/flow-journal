// Made by build.mjs. Keeps the app on the device so it opens without internet.
const V = 'flow-4e54a515c06f', FILES = ["./","app.css","fonts/archivo.woff2","fonts/pdf-bold.ttf","fonts/pdf-regular.ttf","icons/192.png","icons/512.png","icons/apple.png","icons/icon.svg","icons/mask.png","js/app.js","js/config.js","js/logic.js","js/pdf.js","js/read.js","js/shots.js","js/store.js","js/supabase.js","js/theme.js","manifest.webmanifest"];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('flow-') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method === 'POST' && u.origin === location.origin && u.pathname.endsWith('/share')) { // a chart shared into the app from another app, on Android
    e.respondWith((async () => { const f = (await e.request.formData()).getAll('pics').filter(x => x.size).slice(0, 4), c = await caches.open('shared-pics'); for (const k of await c.keys()) await c.delete(k); await Promise.all(f.map((x, i) => c.put('./shared-' + i, new Response(x)))); return Response.redirect('./#shared', 303); })()); return;
  }
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // the account's data never goes through here
  e.respondWith(caches.open(V).then(c => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
