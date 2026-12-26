// Accounts and saving. Every change is kept on the device first, then sent to the account, so it works offline.
import { CONFIG } from './config.js';
import { blankPlan, fixPlan, fixTrade, order } from './logic.js';
import * as pics from './shots.js';

export const LIVE = !!(CONFIG.url && CONFIG.key); // false: a preview that only saves on this device
const mem = {};
export const disk = { // storage that never throws, even where the browser blocks it
  get(k) { try { return localStorage.getItem(k) ?? mem[k] ?? null; } catch { return mem[k] ?? null; } },
  set(k, v) { mem[k] = v; try { localStorage.setItem(k, v); return true; } catch { return false; } },
  del(k) { delete mem[k]; try { localStorage.removeItem(k); } catch { /* nothing to remove */ } }
};
const json = s => { try { return JSON.parse(s); } catch { return null; } };
const empty = () => ({ user: null, plan: blankPlan(), trades: {}, promises: {}, reads: [], out: { p: 0, t: {}, x: {}, w: {}, s: {}, z: {} }, n: 0, // out: what still has to go online. p plan, t trades, x deleted trades, w promises, s screenshots, z deleted screenshots
  ready: false, sync: 'saved', why: '' });
export const S = empty();
const subs = new Set(); export const onChange = f => subs.add(f); const emit = k => subs.forEach(f => f(k));
export const trades = () => { if (S._l !== S.trades || S._n !== S.n) { S._list = Object.values(S.trades).sort(order); S._l = S.trades; S._n = S.n; } return S._list; };
export const waiting = () => (S.out.p ? 1 : 0) + Object.keys(S.out.t).length + Object.keys(S.out.x).length + Object.keys(S.out.w).length + Object.keys(S.out.s).length;

const cacheKey = id => 'flow:' + id;
function keep() { if (S.user && !disk.set(cacheKey(S.user.id), JSON.stringify({ plan: S.plan, trades: Object.values(S.trades), promises: S.promises, reads: S.reads, out: S.out, n: S.n, ready: S.ready }))) S.full = true; }
const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
function change(kind) { S.n++; keep(); if (LIVE && S.sync !== 'signin') S.sync = offline() ? 'offline' : 'saving'; emit(kind); emit('sync'); soon(); }
let timer; const soon = () => { clearTimeout(timer); timer = setTimeout(syncNow, 500); };

/* ---------- changes ---------- */
export function putTrades(list, fresh = []) { // fresh: names of screenshots that are only on this device
  const t = { ...S.trades }; for (const x of list) { const had = t[x.id]?.g || [], has = x.g || []; had.filter(g => !has.includes(g)).forEach(dropShot); has.forEach(g => { delete S.out.z[g]; }); t[x.id] = x; S.out.t[x.id] = ++S.n; delete S.out.x[x.id]; }
  for (const g of fresh) S.out.s[g] = ++S.n; S.trades = t; change('trades');
}
const dropShot = g => { S.out.z[g] = Date.now(); clearTimeout(dropShot.t); dropShot.t = setTimeout(syncNow, 15500); }; // waits, so Undo can bring it back
export function dropTrade(id) { const t = { ...S.trades }; (t[id]?.g || []).forEach(dropShot); delete t[id]; S.trades = t; delete S.out.t[id]; S.out.x[id] = ++S.n; change('trades'); }
export function setPlan(p) { S.plan = fixPlan(p); S.out.p = ++S.n; change('plan'); }
export function setPromise(week, rule) { S.promises = { ...S.promises, [week]: rule }; S.out.w[week] = ++S.n; change('promise'); }

/* ---------- the account's database ---------- */
let db = null, busy = false, again = false;
const row = t => ({ user_id: S.user.id, id: t.id, day: t.d, ord: t.o || 0, pair: t.p, side: t.s, result: t.r, r: t.x ?? null, entry_time: t.t || null, setup: t.k || null, mood: t.m || null, broke: t.b || [], confs: Array.isArray(t.c) ? t.c : null, note: t.n || '', shots: t.g || [], updated_at: new Date().toISOString() });
const unrow = r => fixTrade({ id: r.id, d: r.day, o: r.ord, p: r.pair, s: r.side, r: r.result, x: r.r === null ? undefined : Number(r.r), t: r.entry_time, k: r.setup, m: r.mood, b: r.broke, c: r.confs, n: r.note, g: r.shots });
const ok = ({ data, error, status }) => { if (error) throw Object.assign(new Error(error.message), { code: error.code, status }); return data; };
const settle = (bag, sent) => { for (const [k, n] of sent) if (bag[k] === n) delete bag[k]; keep(); }; // a newer change made meanwhile stays in line

async function send() {
  const o = S.out, id = S.user.id, now = new Date().toISOString(); let bad = 0;
  if (o.p) { const n = o.p; ok(await db.from('flow_plans').upsert({ user_id: id, plan: S.plan, updated_at: now })); if (o.p === n) o.p = 0; keep(); }
  const ts = Object.entries(o.t).filter(([k]) => S.trades[k] || (delete o.t[k], false));
  for (let i = 0; i < ts.length; i += 200) {
    const part = ts.slice(i, i + 200);
    try { ok(await db.from('flow_trades').upsert(part.map(([k]) => row(S.trades[k])))); settle(o.t, part); }
    catch (e) { if (!e.code || /^(PGRST30|28|08|5[37])/.test(e.code)) throw e; if (e.code === '54000') { S.why = 'Your journal has reached its limit of 10,000 trades.'; throw e; } for (const one of part) { try { ok(await db.from('flow_trades').upsert(row(S.trades[one[0]]))); settle(o.t, [one]); } catch { bad++; } } }
  }
  const xs = Object.entries(o.x); for (let i = 0; i < xs.length; i += 100) { const part = xs.slice(i, i + 100); ok(await db.from('flow_trades').delete().in('id', part.map(x => x[0]))); settle(o.x, part); }
  const ws = Object.entries(o.w); if (ws.length) { ok(await db.from('flow_promises').upsert(ws.map(([week]) => ({ user_id: id, week, rule: S.promises[week], updated_at: now })))); settle(o.w, ws); }
  for (const [g, n] of Object.entries(o.s)) { // screenshots, one at a time so a weak signal still gets there
    const f = await pics.local(g); if (f?.buf && f.small) { await upload(`${id}/${g}-s.jpg`, f.small); await upload(`${id}/${g}.jpg`, f.buf); } settle(o.s, [[g, n]]); if (waiting()) emit('sync');
  }
  const zs = Object.entries(o.z).filter(([g, at]) => Date.now() - at > 14000 && !o.s[g]); if (zs.length) { ok(await db.storage.from('shots').remove(zs.flatMap(([g]) => [`${id}/${g}.jpg`, `${id}/${g}-s.jpg`]))); settle(o.z, zs); pics.drop(zs.map(z => z[0])); }
  if (bad) S.why = `${bad} trade${bad === 1 ? '' : 's'} could not be saved online.`;
  return bad;
}
async function upload(name, buf) {
  const { error } = await db.storage.from('shots').upload(name, new Blob([buf], { type: 'image/jpeg' }), { contentType: 'image/jpeg', cacheControl: '31536000' }); if (!error || /exists|duplicate/i.test(error.message + error.error + error.code)) return;
  if (+(error.statusCode || error.status) === 403) S.why = 'Your screenshot space is full. Remove a few old ones.'; throw Object.assign(new Error(error.message), { status: +(error.statusCode || error.status) });
}
pics.onFetch(async name => { if (!db || offline()) return null; const { data } = await db.storage.from('shots').download(name); return data || null; });
async function fetchAll() {
  const list = async () => { const all = []; for (let i = 0; ; i += 1000) { const d = ok(await db.from('flow_trades').select('*').order('day').order('id').range(i, i + 999)); all.push(...d); if (d.length < 1000) return all; } };
  const [t, p, w, r] = await Promise.all([list(), db.from('flow_plans').select('plan').maybeSingle().then(ok), db.from('flow_promises').select('week,rule').then(ok), db.from('flow_reads').select('id,made_at,trades,body').order('made_at', { ascending: false }).limit(12).then(ok)]);
  return { t, p, w, r };
}
export async function syncNow() {
  if (!S.user) return; if (!LIVE) { S.sync = 'saved'; S.ready = true; keep(); emit('sync'); return; }
  if (offline()) { S.sync = 'offline'; emit('sync'); return; } if (!db) return; if (busy) { again = true; return; }
  busy = true; again = false; const id = S.user.id; S.sync = 'saving'; S.why = ''; emit('sync');
  try {
    const bad = await send(), got = await fetchAll(); if (S.user?.id !== id) return;
    const t = {}; got.t.map(unrow).forEach(x => { if (x && !S.out.x[x.id]) t[x.id] = x; }); Object.keys(S.out.t).forEach(k => { if (S.trades[k]) t[k] = S.trades[k]; });
    const w = {}; got.w.forEach(x => { w[x.week] = x.rule; }); Object.keys(S.out.w).forEach(k => { w[k] = S.promises[k]; });
    const sig = () => JSON.stringify([S.trades, S.plan, S.promises, S.reads]), was = sig(), first = !S.ready;
    S.trades = t; S.promises = w; S.reads = got.r; if (got.p && !S.out.p) S.plan = fixPlan(got.p.plan); S.ready = true; S.at = Date.now(); S.n++; keep();
    S.sync = bad ? 'stuck' : waiting() ? 'saving' : 'saved'; emit(first || was !== sig() ? 'all' : 'sync');
  } catch (e) {
    if (S.user?.id !== id) return;
    if (e.status === 401 || /^PGRST30[1-3]$/.test(e.code)) { S.sync = 'signin'; S.why = 'Sign in again to keep saving online.'; } else S.sync = S.why ? 'stuck' : 'offline';
    emit('sync');
  } finally { busy = false; if (again) soon(); }
}
if (typeof addEventListener === 'function') {
  addEventListener('online', () => syncNow()); addEventListener('offline', () => { if (LIVE && S.user) { S.sync = 'offline'; emit('sync'); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.user && (waiting() || Date.now() - (S.at || 0) > 60000)) syncNow(); });
}

/* ---------- accounts ---------- */
function openAccount(u) {
  if (S.user?.id === u.id) { S.user = u; return; }
  Object.keys(S).forEach(k => delete S[k]); Object.assign(S, empty(), { user: { id: u.id, email: u.email } });
  const c = json(disk.get(cacheKey(u.id)));
  if (c) { S.plan = fixPlan(c.plan); (c.trades || []).map(fixTrade).forEach(t => { if (t) S.trades[t.id] = t; }); S.promises = c.promises || {}; S.reads = c.reads || []; S.out = { ...S.out, ...c.out }; S.n = c.n || 1; S.ready = !!c.ready; }
  disk.set('flow:last', JSON.stringify(S.user)); emit('account'); syncNow();
}
function closeAccount(wipe) { globalThis.caches?.delete('shared-pics').catch(() => { /* none */ }); if (S.user) disk.del('flow:draft:' + S.user.id); if (wipe && S.user) { disk.del(cacheKey(S.user.id)); pics.wipe(S.user.id); } disk.del('flow:last'); Object.keys(S).forEach(k => delete S[k]); Object.assign(S, empty()); emit('account'); }

const WORDS = {
  invalid_credentials: 'That email and password do not match.', user_already_exists: 'That email already has an account. Sign in instead.', email_exists: 'That email already has an account. Sign in instead.',
  weak_password: 'Pick a longer password, at least 8 characters.', same_password: 'That is already your password. Pick a new one.', over_email_send_rate_limit: 'Too many emails were sent just now. Wait a few minutes and try again.', over_request_rate_limit: 'Too many tries. Wait a few minutes and try again.',
  email_address_invalid: 'That email address does not look right.', validation_failed: 'That email address does not look right.', otp_expired: 'That code is wrong or too old. Check it, or ask for a new one.', session_not_found: 'You were signed out. Sign in again.', user_banned: 'This account is closed.', mail_off: 'Password emails are not switched on yet. Ask the person who shared this app with you.', mail_failed: 'The email could not be sent. Try again in a few minutes.'
};
const fail = e => { const m = String(e?.message || ''); throw Object.assign(new Error(WORDS[e?.code] || (e?.name === 'AuthRetryableFetchError' || /fetch|network|load failed/i.test(m) ? 'No connection. Check your internet and try again.' : /password/i.test(m) ? WORDS.weak_password : 'That did not work. Try again in a minute.')), { code: e?.code }); };
const auth = async p => { const { data, error } = await p; if (error) fail(error); return data; };
const demoUser = email => ({ id: 'preview-' + email.trim().toLowerCase(), email: email.trim().toLowerCase() });
async function call(name, body) { // one of the server functions in supabase/functions
  const { data, error } = await db.functions.invoke(name, { body }); if (!error) return data;
  let code; try { code = (await error.context.json()).error; } catch { /* no answer at all */ } throw Object.assign(new Error(error.message), { name: code ? 'Answer' : 'AuthRetryableFetchError', code });
}

let quiet = false; // true while a code is being swapped for a new password, so the page does not jump
export async function begin() {
  const last = json(disk.get('flow:last')); if (last) openAccount(last); if (!LIVE) return; // show what this device already has, then check the account
  let m; try { m = await import('./supabase.js'); } catch { return; }
  db = m.createClient(CONFIG.url, CONFIG.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
  db.auth.onAuthStateChange((ev, s) => setTimeout(() => {
    if (quiet) return; if (ev === 'SIGNED_OUT' && S.user && !leaving) { S.sync = 'signin'; S.why = 'Sign in again to keep saving online.'; emit('sync'); }
    if (s?.user) { if (S.user?.id === s.user.id) { if (ev !== 'INITIAL_SESSION' && S.sync === 'signin') syncNow(); } else openAccount(s.user); }
  }, 0));
  const { data, error } = await db.auth.getSession();
  if (data?.session?.user) { openAccount(data.session.user); syncNow(); }
  else if (S.user && !error && navigator.onLine) { S.sync = 'signin'; S.why = 'Sign in again to keep saving online.'; emit('sync'); }
}
let leaving = false;
export async function signUp(email, password) { if (!LIVE) return openAccount(demoUser(email)); try { await call('account', { do: 'join', email, password }); } catch (e) { fail(e); } await signIn(email, password); }
export async function signIn(email, password) { if (!LIVE) return openAccount(demoUser(email)); const d = await auth(db.auth.signInWithPassword({ email: email.trim().toLowerCase(), password })); openAccount(d.user); if (S.sync === 'signin') syncNow(); }
export async function forgot(email) { try { await call('account', { do: 'forgot', email }); } catch (e) { fail(e); } } // emails a code
let swapped = null; // the email whose code was already accepted
export async function useCode(email, code, password) {
  email = email.trim().toLowerCase(); quiet = true;
  try {
    if (swapped !== email) { await auth(db.auth.verifyOtp({ email, token: code.replace(/\D/g, ''), type: 'recovery' })); swapped = email; }
    const { data, error } = await db.auth.updateUser({ password }); if (error && error.code !== 'same_password') fail(error);
    swapped = null; openAccount(data?.user || (await db.auth.getUser()).data.user); if (S.sync === 'signin') syncNow();
  } finally { quiet = false; }
}
export const newPassword = password => LIVE ? auth(db.auth.updateUser({ password })) : null;
export async function askRead(words, count) { // Claude's read of this journal, made on the server
  if (!LIVE) { // the preview inside Claude asks the viewer's own Claude
    const s = await window.claude?.use?.('sample'); if (!s) throw Object.assign(new Error(), { code: 'ai_off' }); const r = await s(words, { cache: false });
    const x = { id: String(Date.now()), made_at: new Date().toISOString(), trades: count, body: r.text }; S.reads = [x, ...S.reads].slice(0, 12); keep(); return x;
  }
  if (offline()) throw Object.assign(new Error(), { code: 'offline' });
  if (waiting()) await syncNow(); const r = await call('read', {}); S.reads = [r, ...S.reads.filter(x => x.id !== r.id)].slice(0, 12); keep(); return r;
}
export async function signOut(force) { // refuses while something is still unsaved, unless told twice
  if (LIVE && waiting()) await syncNow(); const left = LIVE ? waiting() : 0; if (left && !force) return left;
  leaving = true; try { if (LIVE && db) await db.auth.signOut({ scope: 'local' }); } catch { /* the device forgets it either way */ } closeAccount(LIVE && !left); leaving = false; return 0;
}
export async function deleteAccount() {
  if (LIVE) {
    const box = db.storage.from('shots'); for (let i = 0; i < 40; i++) { const { data, error } = await box.list(S.user.id, { limit: 100 }); if (error) fail(error); if (!data.length) break; const { error: e2 } = await box.remove(data.map(f => `${S.user.id}/${f.name}`)); if (e2) fail(e2); }
    const { error } = await db.rpc('flow_delete_me'); if (error) fail(error); leaving = true; try { await db.auth.signOut({ scope: 'local' }); } catch { /* the login is already gone */ } }
  closeAccount(true); leaving = false;
}
