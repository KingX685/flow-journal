// The thinking part of the journal: no page, no network, so it can be tested on its own.
export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const two = n => String(n).padStart(2, '0');
export const iso = d => d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
export const dt = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = dt(s); d.setDate(d.getDate() + n); return iso(d); };
export const hm = d => two(d.getHours()) + ':' + two(d.getMinutes());
export const nice = (s, w) => { const d = dt(s); return (w ? WD[d.getDay()] + ' ' : '') + d.getDate() + ' ' + MON[d.getMonth()]; };
export const clock = (t, h24) => { if (!t) return ''; const [h, m] = t.split(':'); return h24 ? t : (h % 12 || 12) + ':' + m + (h < 12 ? ' AM' : ' PM'); };
export const plural = (n, w, many) => n + ' ' + (n === 1 ? w : many || w + 's');
export const round = n => Math.round(n * 100) / 100;
const tidy = n => String(Math.abs(Math.round(n * 10) / 10));
export const R = n => (round(n) > 0 ? '+' : round(n) < 0 ? '−' : '') + tidy(n) + 'R';
export const newId = () => globalThis.crypto?.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16));
export const shortId = () => 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/* ---------- the plan: everything a trader can change ---------- */
export const blankPlan = () => ({
  v: 1, name: '', started: false, pairs: [], setups: [],
  feelings: ['Calm', 'Confident', 'Unsure', 'Tense', 'Afraid', 'Worked up', 'Tired'],
  rr: 2, risk: { amt: 0, cur: '$' },
  limits: { max: 2, from: '', to: '', losses: 0, onePair: false, days: [1, 2, 3, 4, 5] },
  rules: [], confs: [], need: 0, look: { theme: 'auto', hue: 'pink', clock: 12 }
});
const text = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const words = (a, n) => [...new Set((Array.isArray(a) ? a : []).map(x => text(x, 40)).filter(Boolean))].slice(0, n);
const time = t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t || '') ? t : '';
const between = (n, a, b, d) => { n = Number(n); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
const items = a => { const seen = new Set(); return (Array.isArray(a) ? a : []).filter(x => x && text(x.n, 80) && x.id && !seen.has(x.id) && seen.add(x.id)).slice(0, 60).map(x => ({ id: String(x.id).slice(0, 40), n: text(x.n, 80), ...(x.must ? { must: true } : {}), ...(x.off ? { off: true } : {}) })); };
export function fixPlan(p) { // anything missing or odd in a saved or imported plan falls back to something safe
  const b = blankPlan(), o = p && typeof p === 'object' ? p : {}, L = { ...b.limits, ...o.limits }, k = { ...b.look, ...o.look };
  return {
    v: 1, name: text(o.name, 40), started: !!o.started, pairs: words(o.pairs, 60).map(x => x.toUpperCase().slice(0, 24)), setups: words(o.setups, 30),
    feelings: Array.isArray(o.feelings) ? words(o.feelings, 20) : b.feelings, rr: between(o.rr, .1, 100, b.rr),
    risk: { amt: between(o.risk?.amt, 0, 1e9, 0), cur: text(o.risk?.cur ?? '$', 4) || '$' },
    limits: { max: between(L.max, 0, 50, 2) | 0, from: time(L.from), to: time(L.to), losses: between(L.losses, 0, 50, 0) | 0, onePair: !!L.onePair, days: [...new Set((Array.isArray(L.days) ? L.days : b.limits.days).map(Number))].filter(d => d >= 0 && d < 7).sort() },
    rules: items(o.rules), confs: items(o.confs), need: between(o.need, 0, 60, 0) | 0,
    look: { theme: ['auto', 'light', 'dark'].includes(k.theme) ? k.theme : 'auto', hue: ['pink', 'orange', 'red', 'violet', 'amber'].includes(k.hue) ? k.hue : 'pink', clock: +k.clock === 24 ? 24 : 12 }
  };
}
export const liveConfs = p => p.confs.filter(c => !c.off);
export const needed = p => Math.min(p.need, liveConfs(p).length);
export const planDays = p => p.limits.days.length ? p.limits.days : [1, 2, 3, 4, 5];

/* ---------- rules: some the app checks by itself, some the trader ticks ---------- */
const AUTO = { max: 'Stop at my daily limit', hours: 'Only trade in my hours', losses: 'Stop after my losses', pair: 'One trade per pair a day', days: 'Only trade on my days', confs: 'Wait for my confluences' };
export function autoRules(p) {
  const L = p.limits, h = p.look.clock === 24, n = needed(p), out = [];
  if (L.max > 0) out.push({ id: 'max', n: `Stop at ${plural(L.max, 'trade')} a day` });
  if (L.from && L.to) out.push({ id: 'hours', n: `Only trade ${clock(L.from, h)} to ${clock(L.to, h)}` });
  if (L.losses > 0) out.push({ id: 'losses', n: `Stop after ${plural(L.losses, 'loss', 'losses')} in a day` });
  if (L.onePair) out.push({ id: 'pair', n: AUTO.pair });
  if (L.days.length && L.days.length < 7) out.push({ id: 'days', n: AUTO.days });
  if (n > 0) out.push({ id: 'confs', n: `Wait for ${plural(n, 'confluence')}` });
  else if (liveConfs(p).some(c => c.must)) out.push({ id: 'confs', n: 'Wait for my must-haves' });
  return out;
}
export const isAuto = id => id in AUTO;
export const liveRules = p => [...autoRules(p), ...p.rules.filter(r => !r.off)];
export const ruleName = (p, id) => autoRules(p).find(r => r.id === id)?.n || p.rules.find(r => r.id === id)?.n || AUTO[id] || 'A rule you removed';
export const inHours = (t, from, to) => !from || !to || !t || (from <= to ? t >= from && t < to : t >= from || t < to);

/* ---------- trades: {id, d day, o order, p pair, s side, r result, x reward, t time, k setup, m mood, b broken rules, c confluences, n note, g screenshots} ---------- */
export const val = t => t.r === 'TP' ? (Number(t.x) || 2) : t.r === 'SL' ? -1 : t.r === 'OUT' ? (Number(t.x) || 0) : 0;
export const closed = t => t.r !== 'OPEN';
export const won = t => closed(t) && val(t) > 0;
export const lost = t => closed(t) && val(t) < 0;
export const sum = a => a.reduce((s, t) => s + val(t), 0);
export const order = (a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : (a.o || 0) - (b.o || 0);
const before = (a, t) => a.t && t.t && a.t !== t.t ? a.t < t.t : (a.o || 0) < (t.o ?? Infinity);

export function autoBreaks(t, all, p) { // which of the app-checked rules this trade breaks, and why
  const L = p.limits, h = p.look.clock === 24, out = [], prev = all.filter(a => a.id !== t.id && a.d === t.d && before(a, t)), losses = prev.filter(lost).length;
  if (L.max > 0 && prev.length >= L.max) out.push({ id: 'max', why: `This is trade ${prev.length + 1} for ${nice(t.d)}. Your limit is ${L.max}.` });
  if (t.t && !inHours(t.t, L.from, L.to)) out.push({ id: 'hours', why: `${clock(t.t, h)} is outside your hours.` });
  if (L.losses > 0 && losses >= L.losses) out.push({ id: 'losses', why: `You already had ${plural(losses, 'loss', 'losses')} that day.` });
  if (L.onePair && prev.some(a => a.p === t.p)) out.push({ id: 'pair', why: `You already traded ${t.p} that day.` });
  if (L.days.length && !L.days.includes(dt(t.d).getDay())) out.push({ id: 'days', why: `${DAY[dt(t.d).getDay()]} is not one of your trading days.` });
  if (Array.isArray(t.c)) { const c = checkConfs(p, t.c); if (!c.ok) out.push({ id: 'confs', why: c.miss.length ? `Missing a must-have: ${c.miss.join(', ')}.` : `${c.have} of the ${c.need} confluences you need.` }); }
  return out;
}
export function checkConfs(p, ticked) {
  const L = liveConfs(p), have = L.filter(c => ticked.includes(c.id)).length, need = needed(p), miss = L.filter(c => c.must && !ticked.includes(c.id)).map(c => c.n);
  return { have, need, of: L.length, miss, ok: have >= need && !miss.length };
}

/* ---------- today ---------- */
export function today(p, all, now = new Date()) {
  const d = iso(now), T = all.filter(t => t.d === d).sort(order), L = p.limits, h = p.look.clock === 24, t = hm(now), used = T.length, left = L.max > 0 ? L.max - used : null, losses = T.filter(lost).length;
  let nd = addDays(d, 1), i = 0; while (i++ < 7 && !planDays(p).includes(dt(nd).getDay())) nd = addDays(nd, 1);
  const next = nd === addDays(d, 1) ? 'tomorrow' : DAY[dt(nd).getDay()];
  const o = (k, head, sub) => ({ k, head, sub, T, left, used, max: L.max, next });
  if (left !== null && left < 0) return o('over', `You are ${-left} over your limit today.`, `Close the charts. You are back ${next === 'tomorrow' ? next : 'on ' + next}.`);
  if (L.days.length && !L.days.includes(now.getDay())) return o('off', 'No trading today.', `Your next trading day is ${next}.`);
  if (L.losses > 0 && losses >= L.losses) return o('stop', `${plural(losses, 'loss', 'losses')} today. Your plan says stop.`, 'Write down what happened while it is fresh.');
  if (left === 0) return o('done', L.max === 1 ? 'That was your trade for today.' : `That was your ${L.max} trades for today.`, `Close the charts. You are back ${next === 'tomorrow' ? next : 'on ' + next}.`);
  if (L.from && L.to && !inHours(t, L.from, L.to)) {
    if (L.from <= L.to ? t < L.from : true) return o('early', `Your hours start at ${clock(L.from, h)}.`, left !== null ? `You have ${plural(left, 'trade')} for today.` : '');
    return o('late', 'Your hours are over for today.', used ? `You took ${L.max > 0 ? used + ' of ' + plural(L.max, 'trade') : plural(used, 'trade')}.` : 'No trade is a result too.');
  }
  const ends = L.from && L.to ? `Your hours end at ${clock(L.to, h)}.` : '';
  if (left === null) return o('open', used ? `${plural(used, 'trade')} so far today.` : 'No trades yet today.', ends);
  return o('open', `${plural(left, 'trade')} left today.`, ends);
}

/* ---------- the weekly promise ---------- */
export function weekOf(p, now = new Date()) { // after the last trading day it moves on to next week
  const at = (now.getDay() + 6) % 7, offs = planDays(p).map(d => (d + 6) % 7).sort((a, b) => a - b), m = new Date(now.getFullYear(), now.getMonth(), now.getDate() - at + (at > offs[offs.length - 1] ? 7 : 0)), key = iso(m);
  return { key, days: offs.map(x => addDays(key, x)) };
}
export function scorePromise(p, all, key, rule, now = new Date()) {
  const t = iso(now);
  return planDays(p).map(d => (d + 6) % 7).sort((a, b) => a - b).map(x => { const d = addDays(key, x), a = all.filter(q => q.d === d); return { d, s: a.length ? a.some(q => q.b.includes(rule)) ? 'broken' : 'kept' : d < t ? 'none' : 'ahead' }; });
}

/* ---------- patterns ---------- */
const group = (a, f) => { const g = {}; a.forEach(t => { const k = f(t); if (k !== undefined && k !== '') (g[k] = g[k] || []).push(t); }); return g; };
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
export function breakEven(a) { const w = mean(a.filter(won).map(val)) || 2, l = -mean(a.filter(lost).map(val)) || 1; return { rate: l / (w + l), rr: w / l }; }
export const winRate = a => { const d = a.filter(t => won(t) || lost(t)); return d.length ? a.filter(won).length / d.length : 0; };
export function headline(T) {
  const b = T.filter(t => t.b.length), c = T.filter(t => !t.b.length), B = round(sum(b)), C = round(sum(c)), n = x => tidy(x) + 'R';
  if (!T.length) return '';
  if (!b.length) return `No rule breaks in ${plural(T.length, 'trade')}. ${C < 0 ? 'Down ' + n(C) : C > 0 ? 'Up ' + n(C) : 'Break-even'}.`;
  if (!c.length) return `Every trade here broke a rule. ${R(B)} in total.`;
  if (B < 0) return `Breaking rules cost you ${n(B)}. The rest ${C > 0 ? 'made ' + n(C) : C < 0 ? 'lost ' + n(C) + ' too' : 'broke even'}.`;
  return `Rule breaks made ${R(B)} this time. The rest made ${R(C)}.`;
}
export const leaks = (T, p) => [...new Set(T.flatMap(t => t.b))].map(id => { const a = T.filter(t => t.b.includes(id)); return { id, n: ruleName(p, id), a, v: round(sum(a)) }; }).sort((x, y) => x.v - y.v || y.a.length - x.a.length);
export function hours(T) {
  const a = T.filter(t => t.t), g = group(a, t => +t.t.slice(0, 2)), ks = Object.keys(g).map(Number); if (!ks.length) return null;
  const lo = Math.min(...ks), hi = Math.max(...ks), list = []; for (let h = lo; h <= hi; h++) list.push({ h, a: g[h] || [], v: round(sum(g[h] || [])) });
  let best = null; for (let h = lo; h <= hi; h++) { const x = [...(g[h] || []), ...(g[h + 1] || [])], v = round(sum(x)); if (x.length >= 5 && v > 0 && (!best || v > best.v)) best = { h, a: x, v }; }
  return { list, best, n: a.length, rest: best ? round(sum(a) - best.v) : 0 };
}
export const byMonth = T => { const g = group(T, t => t.d.slice(0, 7)); return Object.keys(g).sort().map(k => ({ k, n: MONTH[+k.slice(5) - 1], a: g[k], rate: winRate(g[k]) })); };
export const byKey = (T, f) => { const g = group(T, f); return Object.keys(g).map(k => ({ k, a: g[k], v: round(sum(g[k])), rate: winRate(g[k]) })).sort((a, b) => b.v - a.v || b.a.length - a.a.length); };
export function confStats(T, p) { // does ticking a confluence go with winning more?
  const a = T.filter(t => Array.isArray(t.c)), one = p.confs.map(c => { const w = a.filter(t => t.c.includes(c.id)), o = a.filter(t => !t.c.includes(c.id)); return { id: c.id, n: c.n, w, o, on: winRate(w), off: winRate(o) }; }).filter(x => x.w.length);
  return { n: a.length, one: one.sort((x, y) => (y.w.length >= 5) - (x.w.length >= 5) || y.on - x.on), count: byKey(a, t => t.c.length).sort((x, y) => x.k - y.k) };
}

/* ---------- spreadsheets in and out ---------- */
const HEAD = ['Date', 'Pair', 'Side', 'Result', 'R', 'Entry time', 'Setup', 'Felt', 'Confluences', 'Rules broken', 'Notes'];
export function toCSV(all, p) {
  const q = v => { v = String(v ?? ''); if (/^[=+\-@\t]/.test(v) && !/^-?\d/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
  return [HEAD.join(','), ...all.map(t => [t.d, t.p, t.s, t.r, closed(t) ? val(t) : '', t.t, t.k, t.m, (t.c || []).map(id => p.confs.find(c => c.id === id)?.n).filter(Boolean).join('; '), t.b.map(id => ruleName(p, id)).join('; '), t.n].map(q).join(','))].join('\n');
}
export function parseCSV(s) {
  const sep = (s.split('\n')[0].match(/;/g) || []).length > (s.split('\n')[0].match(/,/g) || []).length ? ';' : (s.split('\n')[0].includes('\t') ? '\t' : ','), out = [[]]; let v = '', q = false;
  for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c === '"') { if (s[i + 1] === '"') { v += '"'; i++; } else q = false; } else v += c; } else if (c === '"') q = true; else if (c === sep) { out[out.length - 1].push(v); v = ''; } else if (c === '\n') { out[out.length - 1].push(v); v = ''; out.push([]); } else if (c !== '\r') v += c; }
  out[out.length - 1].push(v); return out.filter(r => r.some(x => x.trim()));
}
const MONTHS = 'janfebmaraprmayjunjulaugsepoctnovdec', monthNo = w => { const i = MONTHS.indexOf(w.toLowerCase()); return i % 3 ? 0 : i / 3 + 1; };
export function readDate(s, monthFirst) { // 2026-12-23, 23/12/2026, 23 Dec 2026, December 23, 2026
  s = String(s || '').trim(); let m, y, mo, d;
  if ((m = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/.exec(s))) [, y, mo, d] = m;
  else if ((m = /^(\d{1,2})[-./](\d{1,2})[-./](\d{4})/.exec(s))) { [, d, mo, y] = m; if (monthFirst || +mo > 12) [d, mo] = [mo, d]; }
  else if ((m = /^(?:[a-z]{3,9},?\s+)?([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/i.exec(s))) { [, mo, d, y] = m; mo = monthNo(mo); }
  else if ((m = /^(?:[a-z]{3,9},?\s+)?(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]{3})[a-z]*\.?,?[\s-]+(\d{4})/i.exec(s))) { [, d, mo, y] = m; mo = monthNo(mo); }
  else return '';
  const x = new Date(+y, +mo - 1, +d); return +mo && x.getMonth() === +mo - 1 && x.getDate() === +d ? iso(x) : '';
}
export function readTime(s) { // 09:15, 9:15:30, 2:30 PM
  const m = /(?:^|[^\d:])(\d{1,2}):(\d\d)(?::\d\d)?\s*([ap])?/i.exec(String(s || '')); if (!m) return '';
  let h = +m[1]; const half = (m[3] || '').toLowerCase(); if (half === 'p' && h < 12) h += 12; if (half === 'a' && h === 12) h = 0;
  return time(String(h).padStart(2, '0') + ':' + m[2]);
}
export function fromCSV(s, p, all = []) {
  const [head, ...rows] = parseCSV(s.replace(/^\uFEFF/, '')), col = (...n) => (head || []).findIndex(h => n.includes(h.trim().toLowerCase()));
  const C = { d: col('date', 'day', 'trade date', 'entry date', 'open time', 'opened', 'open date'), p: col('pair', 'pairs', 'piar', 'symbol', 'instrument', 'asset', 'market', 'currency pair', 'ticker'), s: col('side', 'direction', 'type', 'action'), r: col('result', 'outcome', 'status', 'win/loss'), x: col('r', 'r multiple', 'r-multiple', 'reward', 'rr'), t: col('entry time', 'time', 'entry'), k: col('setup', 'strategy'), m: col('felt', 'mood', 'emotion', 'feeling'), b: col('rules broken', 'mistakes', 'broken'), c: col('confluences', 'confluence'), n: col('notes', 'note', 'comment', 'comments') };
  if (C.d < 0 || C.p < 0 || C.s < 0 || C.r < 0 && C.x < 0) return { error: 'The first row needs Date, Pair, Side and Result columns.', trades: [], skipped: 0 };
  const out = [], dated = /^(date|day|trade date|entry date)$/i.test(head[C.d].trim()), parts = rows.map(r => /^(\d{1,2})[-./](\d{1,2})[-./]\d{4}/.exec(String(r[C.d] ?? '').trim())).filter(Boolean);
  const monthFirst = parts.some(m => +m[2] > 12) && !parts.some(m => +m[1] > 12); let skipped = 0, o = Date.now();
  for (const row of rows) {
    const g = k => C[k] < 0 ? '' : String(row[C[k]] ?? '').trim(), d = readDate(g('d'), monthFirst), pair = text(g('p'), 24).toUpperCase().replace(/^([A-Z]{3})\s?\/\s?([A-Z]{3})$/, '$1$2'), side = /^(b|l)/i.test(g('s')) ? 'Buy' : /^s/i.test(g('s')) ? 'Sell' : '', w = g('r').toLowerCase(), num = parseFloat(g('x').replace(/[−–]/, '-').replace(/[^\d.+-]/g, ''));
    let r = /^(tp|w|profit|take)/.test(w) ? 'TP' : /^(sl|l|stop)/.test(w) ? 'SL' : /^(be|b\/e|break|even)/.test(w) ? 'BE' : /^(open|running|active)/.test(w) ? 'OPEN' : Number.isFinite(num) ? 'OUT' : '';
    if (!d || !pair || !side || !r) { skipped++; continue; }
    const t = { id: newId(), d, o: o++, p: pair, s: side, r, t: readTime(g('t')) || (C.t < 0 && dated ? readTime(g('d')) : ''), k: text(g('k'), 40), m: text(g('m'), 40), n: g('n').slice(0, 4000), b: [], c: null };
    if (r === 'TP') t.x = num > 0 ? num : p.rr; if (r === 'OUT') t.x = num;
    if (g('b')) t.b = g('b').split(/;\s*/).map(n => liveRules(p).find(q => q.n.toLowerCase() === n.toLowerCase())?.id).filter(Boolean);
    else t.b = autoBreaks(t, [...all, ...out], p).map(x => x.id);
    if (g('c')) t.c = g('c').split(/;\s*/).map(n => p.confs.find(q => q.n.toLowerCase() === n.toLowerCase())?.id).filter(Boolean);
    out.push(t);
  }
  return { trades: out, skipped };
}
const isId = x => typeof x === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x);
export function fixTrade(t) { // one trade from a backup file, cleaned
  if (!t || !/^\d{4}-\d\d-\d\d$/.test(t.d || '') || !readDate(t.d) || !['Buy', 'Sell'].includes(t.s) || !['OPEN', 'TP', 'SL', 'BE', 'OUT'].includes(t.r) || !text(t.p, 24)) return null;
  const ids = a => [...new Set(a.map(x => String(x).slice(0, 40)))].slice(0, 60), x = between(t.x, -1000, 1000, undefined);
  return { id: isId(t.id) ? t.id : newId(), d: t.d, o: Number.isFinite(+t.o) ? Math.round(+t.o) : 0, p: text(t.p, 24).toUpperCase(), s: t.s, r: t.r, ...((t.r === 'TP' || t.r === 'OUT') && x !== undefined ? { x } : {}), t: time(t.t), k: text(t.k, 40), m: text(t.m, 40), n: String(t.n ?? '').slice(0, 4000), b: Array.isArray(t.b) ? ids(t.b) : [], c: Array.isArray(t.c) ? ids(t.c) : null, ...(Array.isArray(t.g) && t.g.some(isId) ? { g: [...new Set(t.g.filter(isId))].slice(0, 6) } : {}) };
}
export const toBackup = (plan, trades, promises, shots = {}) => JSON.stringify({ app: 'flow-journal', v: 1, plan, trades, promises, shots }, null, 1); // shots: {name: the picture as base64}
export function fromBackup(s) {
  let j; try { j = JSON.parse(s); } catch { return { error: 'That file is not a journal backup.' }; }
  if (j?.app !== 'flow-journal' || !Array.isArray(j.trades)) return { error: 'That file is not a journal backup.' };
  const promises = {}; for (const [k, v] of Object.entries(j.promises || {})) if (/^\d{4}-\d\d-\d\d$/.test(k) && v) promises[k] = String(v).slice(0, 40);
  const trades = j.trades.map(fixTrade).filter(Boolean); const shots = {}; for (const [k, v] of Object.entries(j.shots || {})) if (isId(k) && typeof v === 'string' && /^\/9j\/[A-Za-z0-9+/]+=*$/.test(v)) shots[k] = v; // only real JPEGs
  return { plan: j.plan ? fixPlan(j.plan) : null, trades, promises, shots, skipped: j.trades.length - trades.length };
}
