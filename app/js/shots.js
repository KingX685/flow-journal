// Screenshots: made smaller on the phone, kept on the device, and sent to the account when there is internet.
// Each one is two JPEGs: the full picture, and a small copy so lists load fast on mobile data.
import { newId } from './logic.js';

export const MOST = 4; // for one trade
const BIG = 2000, SMALL = 360, mem = new Map(), urls = new Map(), busy = new Map();
let fetcher = null, base = null; // fetcher(name) gets one file from the account; the store sets it
export const onFetch = f => { fetcher = f; };

const open = () => base || (base = new Promise((ok, no) => {
  const q = indexedDB.open('flow-shots', 1); q.onupgradeneeded = () => q.result.createObjectStore('pics', { keyPath: 'id' }).createIndex('uid', 'uid');
  q.onsuccess = () => { q.result.onversionchange = () => { q.result.close(); base = null; }; ok(q.result); }; q.onerror = () => no(q.error);
}).catch(() => { base = null; return null; }));
async function run(mode, f) { // storage that never throws, like disk in store.js
  const d = await open(); if (!d) return undefined;
  return new Promise(ok => { try { const t = d.transaction('pics', mode), q = f(t.objectStore('pics')); t.oncomplete = () => ok(q?.result ?? null); t.onerror = t.onabort = () => ok(undefined); } catch { base = null; ok(undefined); } });
}
const load = async id => mem.get(id) || await run('readonly', s => s.get(id)) || null;
async function keep(p) { if (await run('readwrite', s => s.put(p)) === undefined) mem.set(p.id, p); } // no room or private mode: hold it until the app closes

/* ---------- making them smaller ---------- */
async function look(file) { // a picture the browser can draw, turned the right way up
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* some phones need the long way */ }
  const url = URL.createObjectURL(file);
  try { const i = new Image(); i.src = url; await i.decode(); return i; } catch { throw new Error('That picture could not be opened. Take a screenshot of it and add that instead.'); } finally { setTimeout(() => URL.revokeObjectURL(url), 4000); }
}
async function draw(img, most, quality) {
  const w0 = img.width || img.naturalWidth, h0 = img.height || img.naturalHeight, k = Math.min(1, most / Math.max(w0, h0)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k));
  const x = c.getContext('2d', { alpha: false }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
  const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', quality)); c.width = c.height = 0; if (!b) throw new Error('That picture could not be saved. Try a smaller one.'); return b.arrayBuffer();
}
export async function add(uid, file) { // gives back its name
  const img = await look(file); try { let buf = await draw(img, BIG, .84); if (buf.byteLength > 1.5e6) buf = await draw(img, 1600, .72); const id = newId(); await keep({ id, uid, buf, small: await draw(img, SMALL, .72), at: Date.now() }); return id; } finally { img.close?.(); }
}
export async function restore(uid, id, buf) { const img = await look(new Blob([buf], { type: 'image/jpeg' })); try { await keep({ id, uid, buf, small: await draw(img, SMALL, .72), at: Date.now() }); } finally { img.close?.(); } } // from a backup file

/* ---------- getting them back ---------- */
export const local = load;
async function part(uid, id, small) { // from this device, or from the account the first time
  const p = await load(id), k = small ? 'small' : 'buf'; if (p?.[k]) return p[k]; if (!fetcher) return null;
  const name = `${uid}/${id}${small ? '-s' : ''}.jpg`; if (busy.has(name)) return busy.get(name);
  const job = (async () => { const b = await fetcher(name); if (!b) return null; const buf = await b.arrayBuffer(), now = await load(id) || { id, uid, at: Date.now() }; await keep({ ...now, [k]: buf }); return buf; })().catch(() => null).finally(() => busy.delete(name));
  busy.set(name, job); return job;
}
export const have = (id, small) => urls.get(id + (small ? 's' : '')) || ''; // already loaded, so it can be drawn at once
export const bytes = (uid, id) => part(uid, id, false);
export async function url(uid, id, small) {
  const k = id + (small ? 's' : ''); if (urls.has(k)) return urls.get(k);
  const b = await part(uid, id, small); if (!b) return ''; if (urls.has(k)) return urls.get(k);
  const u = URL.createObjectURL(new Blob([b], { type: 'image/jpeg' })); urls.set(k, u);
  if (urls.size > 240) { const [old, was] = urls.entries().next().value; urls.delete(old); if (!document.querySelector(`img[src="${was}"]`)) URL.revokeObjectURL(was); }
  return u;
}
export async function drop(ids) { for (const id of ids) { mem.delete(id); for (const k of [id, id + 's']) if (urls.has(k)) { URL.revokeObjectURL(urls.get(k)); urls.delete(k); } await run('readwrite', s => s.delete(id)); } }
export async function wipe(uid) { // everything this person had on this device
  const ids = await run('readonly', s => s.index('uid').getAllKeys(uid)) || []; await drop([...ids, ...[...mem.values()].filter(p => p.uid === uid).map(p => p.id)]);
}
export function size(buf) { // width and height from the JPEG itself
  const b = new Uint8Array(buf); let i = 2;
  while (i + 9 < b.length) { if (b[i] !== 255) { i++; continue; } const m = b[i + 1]; if (m >= 0xC0 && m <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(m)) return { h: b[i + 5] << 8 | b[i + 6], w: b[i + 7] << 8 | b[i + 8], n: b[i + 9] }; if (m === 255) { i++; continue; } if (m === 1 || m >= 0xD0 && m <= 0xD8) { i += 2; continue; } i += 2 + (b[i + 2] << 8 | b[i + 3]); }
  return null;
}
