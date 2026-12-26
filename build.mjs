// node build.mjs : writes app/sw.js with the list of files and a version made from their contents,
// so installed apps swap to a new version all at once.
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto';
const root = new URL('./app/', import.meta.url).pathname, files = [];
(function walk(d) { for (const f of fs.readdirSync(d).sort()) { const p = path.join(d, f); fs.statSync(p).isDirectory() ? walk(p) : files.push(path.relative(root, p)); } })(root);
for (const f of ['logic.js', 'read.js']) { const to = new URL('./supabase/functions/read/' + f, import.meta.url).pathname; if (fs.existsSync(path.dirname(to))) fs.copyFileSync(root + 'js/' + f, to); } // the server read uses the same sums as the app
const E = process.env, host = E.SITE_URL || E.VERCEL_PROJECT_PRODUCTION_URL || (E.NETLIFY && E.URL) || E.CF_PAGES_URL; // your web address, given by the host while it builds
if (host) { const f = root + 'index.html', site = (/^https?:/.test(host) ? host : 'https://' + host).replace(/\/$/, ''); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/(property="og:image" content=")[^"]*/, `$1${site}/og.png`)); } // WhatsApp and X only show the picture from a full address
const keep = files.filter(f => !/^(sw\.js|_headers|og\.png|icons\/shot-.*|.*LICENSE.*\.txt)$/.test(f)), h = createHash('sha256'); keep.forEach(f => h.update(f).update(fs.readFileSync(root + f)));
const v = h.digest('hex').slice(0, 12);
fs.writeFileSync(root + 'sw.js', `// Made by build.mjs. Keeps the app on the device so it opens without internet.
const V = 'flow-${v}', FILES = ${JSON.stringify(['./', ...keep.filter(f => f !== 'index.html')])};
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
`);
console.log('version', v, keep.length, 'files');
