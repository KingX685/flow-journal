// Turns trades into an A4 PDF on the device itself. It writes the file directly, so there is no big library to
// download, it works offline, and nothing is sent anywhere. Sizes are in points: an A4 page is 595 by 842.
import * as L from './logic.js';
import { size } from './shots.js';
const { R, val, sum, won, closed, nice, plural } = L;

const W = 595.28, H = 841.89, M = 44, IN = W - 2 * M, END = H - 58;
const INK = '.024 .133 .18', SOFT = '.231 .357 .412', LINE = '.72 .84 .885', ICE = '.875 .945 .969', PAPER = '1 1 1';
const HUE = { pink: '.788 .051 .369', orange: '.659 .235 0', red: '.733 .078 .078', violet: '.373 .169 .816', amber: '.478 .31 0' };
const MARK = '0 32.57 m .01 33.93 .74 35.18 1.92 35.85 c 3.1 36.52 4.55 36.5 5.72 35.8 c 9.66 33.44 l 11.72 32.2 14.3 32.2 16.36 33.44 c 26.38 39.46 l 28.15 40.4 30.36 39.79 31.39 38.07 c 32.43 36.35 31.94 34.12 30.27 32.99 c 20.25 26.96 l 16.4 24.65 11.68 24.32 7.55 26.06 c 7.55 21.27 l 9.66 20.01 l 11.72 18.77 14.3 18.77 16.36 20.01 c 18.93 21.56 l 20.71 22.58 22.98 21.98 24.04 20.22 c 25.1 18.46 24.56 16.18 22.82 15.08 c 20.25 13.53 l 16.4 11.22 11.68 10.89 7.55 12.63 c 7.55 .46 l 7.55 .04 7.41 -.01 7.13 .3 c 3.78 4.03 l .42 .3 l .14 -.01 0 .04 0 .46 c 0 32.57 l h'; // the logo, 32.1 wide and 40 tall
const n2 = x => String(Math.round(x * 100) / 100), enc = new TextEncoder();
const hex4 = n => n.toString(16).padStart(4, '0'), uni = s => '<FEFF' + [...Array(s.length)].map((_, i) => hex4(s.charCodeAt(i))).join('') + '>';
async function squeeze(b) { // smaller streams where the browser can do it
  if (typeof CompressionStream === 'undefined') return [b, '']; try { const z = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()); return [z, '/Filter/FlateDecode']; } catch { return [b, '']; }
}

class Font { // reads the widths and characters out of a TrueType file
  constructor(buf, name) {
    const v = new DataView(buf), T = {}; for (let i = 0, n = v.getUint16(4); i < n; i++) { const o = 12 + i * 16; T[String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3))] = v.getUint32(o + 8); }
    this.name = name; this.buf = new Uint8Array(buf); this.map = new Map(); this.used = new Map(); const em = v.getUint16(T.head + 18), k = 1000 / em, hm = v.getUint16(T.hhea + 34);
    this.box = [0, 2, 4, 6].map(i => Math.round(v.getInt16(T.head + 36 + i) * k)); this.up = Math.round(v.getInt16(T.hhea + 4) * k); this.down = Math.round(v.getInt16(T.hhea + 6) * k); this.adv = g => v.getUint16(T.hmtx + 4 * Math.min(g, hm - 1)) * k;
    let c = 0; for (let i = 0, n = v.getUint16(T.cmap + 2); i < n; i++) { const o = T.cmap + v.getUint32(T.cmap + 8 + i * 8); if (v.getUint16(o) === 4) c = o; }
    const s2 = v.getUint16(c + 6), e = c + 14, s = e + s2 + 2, d = s + s2, r = d + s2;
    for (let i = 0; i < s2; i += 2) { const a = v.getUint16(s + i), z = v.getUint16(e + i), dl = v.getInt16(d + i), ro = v.getUint16(r + i); for (let u = a; u <= z && u < 65535; u++) { let g = ro ? v.getUint16(r + i + ro + 2 * (u - a)) : u; if (ro && !g) continue; g = (g + dl) & 65535; if (g) this.map.set(u, g); } }
  }
  has(ch) { for (const c of ch) if (!this.map.has(c.codePointAt(0))) return false; return true; }
  width(s, z) { let w = 0; for (const c of s) w += this.adv(this.map.get(c.codePointAt(0)) || 0); return w * z / 1000; }
  code(s) { let o = ''; for (const c of s) { const u = c.codePointAt(0), g = this.map.get(u) || 0; this.used.set(g, u); o += hex4(g); } return `<${o}>`; }
}
const cut = typeof Intl !== 'undefined' && Intl.Segmenter ? (() => { const g = new Intl.Segmenter(undefined, { granularity: 'grapheme' }); return s => [...g.segment(s)].map(x => x.segment); })() : s => Array.from(s);

export async function makePDF({ trades, plan, who, put, shot, say }) {
  const PINK = HUE[plan.look.hue] || HUE.pink, h24 = plan.look.clock === 24, year = d => d.slice(0, 4), long = d => `${L.dt(d).getDate()} ${L.MONTH[L.dt(d).getMonth()]}`;
  const [rb, bb] = await Promise.all(['pdf-regular', 'pdf-bold'].map(async f => { const r = await fetch(new URL(`../fonts/${f}.ttf`, import.meta.url)); if (!r.ok) throw new Error('font'); return r.arrayBuffer(); })), A = new Font(rb, 'F1'), B = new Font(bb, 'F2');

  /* ---------- the file: numbered objects one after another ---------- */
  const parts = [], offs = []; let at = 0, ids = 3; const push = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); at += b.length; };
  push('%PDF-1.7\n'); push(new Uint8Array([37, 226, 227, 207, 211, 10]));
  const obj = (id, head, body) => { offs[id] = at; push(`${id} 0 obj\n`); if (body) { push(`<<${head}/Length ${body.length}>>\nstream\n`); push(body); push('\nendstream'); } else push(head); push('\nendobj\n'); return id; }, next = () => ++ids;

  /* ---------- drawing: y counts down from the top of the page ---------- */
  const pages = []; let pg = null, y = 0; const page = () => { pg = { o: [], x: {} }; pages.push(pg); y = M + 6; }, room = h => { if (y + h > END) { page(); return true; } return false; };
  const box = (x, t, w, h, f) => pg.o.push(`${f} rg ${n2(x)} ${n2(H - t - h)} ${n2(w)} ${n2(h)} re f`), rule = (x, t, w, c = LINE, k = .7) => pg.o.push(`${c} RG ${k} w ${n2(x)} ${n2(H - t)} m ${n2(x + w)} ${n2(H - t)} l S`);
  const round = (x, t, w, h, r, paint) => { const b = H - t - h, k = r * .45, X = x + w, Y = b + h, p = (...a) => a.map(n2).join(' '); pg.o.push(`${p(x + r, b)} m ${p(X - r, b)} l ${p(X - k, b, X, b + k, X, b + r)} c ${p(X, Y - r)} l ${p(X, Y - k, X - k, Y, X - r, Y)} c ${p(x + r, Y)} l ${p(x + k, Y, x, Y - k, x, Y - r)} c ${p(x, b + r)} l ${p(x, b + k, x + k, b, x + r, b)} c h ${paint}`); };
  const faces = new Map(); // emoji and letters the font does not have become tiny pictures
  async function face(ch) {
    if (faces.has(ch)) return faces.get(ch); let id = null;
    try {
      const S = 96, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d', { willReadFrequently: true }); x.font = `${S * .78}px "Apple Color Emoji","Noto Color Emoji","Segoe UI Emoji",sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#06222e'; x.fillText(ch, S / 2, S * .53);
      const d = x.getImageData(0, 0, S, S).data, rgb = new Uint8Array(S * S * 3), al = new Uint8Array(S * S); let any = 0; for (let i = 0; i < S * S; i++) { rgb[i * 3] = d[i * 4]; rgb[i * 3 + 1] = d[i * 4 + 1]; rgb[i * 3 + 2] = d[i * 4 + 2]; al[i] = d[i * 4 + 3]; any |= al[i]; }
      if (any) { const [m, mf] = await squeeze(al), [q, qf] = await squeeze(rgb), k = `/Type/XObject/Subtype/Image/Width ${S}/Height ${S}/BitsPerComponent 8`, mask = obj(next(), `${k}/ColorSpace/DeviceGray${mf}`, m); id = obj(next(), `${k}/ColorSpace/DeviceRGB/SMask ${mask} 0 R${qf}`, q); }
    } catch { /* leave it out */ }
    faces.set(ch, id); return id;
  }
  const EM = 1.18, bits = (f, s) => { const o = []; let t = ''; for (const g of f.has(s) ? [s] : cut(s)) { if (f.has(g)) t += g; else if (/^[\p{C}\p{Z}\u200d\ufe0e\ufe0f]+$/u.test(g)) t += /\p{Z}/u.test(g) ? ' ' : ''; else { if (t) o.push(t); t = ''; o.push([g]); } } if (t) o.push(t); return o; };
  const wide = (f, s, z) => bits(f, s).reduce((a, b) => a + (typeof b === 'string' ? f.width(b, z) : z * EM), 0);
  async function text(f, z, c, x, t, s) { // t is where the letters stand
    for (const b of bits(f, s)) { if (typeof b === 'string') { pg.o.push(`BT /${f.name} ${z} Tf ${c} rg ${n2(x)} ${n2(H - t)} Td ${f.code(b)} Tj ET`); x += f.width(b, z); } else { const id = await face(b[0]); if (id) { pg.x['E' + id] = id; pg.o.push(`q ${n2(z * 1.12)} 0 0 ${n2(z * 1.12)} ${n2(x)} ${n2(H - t - z * .2)} cm /E${id} Do Q`); x += z * EM; } } }
    return x;
  }
  const right = (f, z, c, x, t, s) => text(f, z, c, x - wide(f, s, z), t, s);
  function wrap(f, z, s, max) {
    const out = [];
    for (const para of s.replace(/\r/g, '').split('\n')) {
      let l = ''; for (let w of para.replace(/\t/g, ' ').split(/ +/)) { if (!w) continue; const j = l ? l + ' ' + w : w; if (wide(f, j, z) <= max) { l = j; continue; } if (l) out.push(l); l = ''; if (wide(f, w, z) > max) { for (const g of cut(w)) { if (wide(f, l + g, z) > max) { out.push(l); l = ''; } l += g; } } else l = w; } out.push(l);
    }
    while (out.length && !out[out.length - 1]) out.pop(); return out;
  }
  async function para(f, z, lead, c, s, max, x = M, keep = 2) { const ls = wrap(f, z, s, max); if (!ls.length) return; if (y + lead * Math.min(keep, ls.length) > END) page(); for (const l of ls) { room(lead); y += lead; if (l) await text(f, z, c, x, y - lead * .28, l); } }

  /* ---------- front page ---------- */
  const T = trades, done = T.filter(closed), kept = done.filter(t => !t.b.length), broke = done.filter(t => t.b.length), a = T[0].d, z = T[T.length - 1].d, title = who ? `${who}${/s$/i.test(who) ? '’' : '’s'} trading journal` : 'Trading journal', span = a === z ? `${long(a)} ${year(a)}` : `${long(a)}${year(a) === year(z) ? '' : ' ' + year(a)} to ${long(z)} ${year(z)}`;
  page(); const tl = wrap(B, 27, title, IN - 48), top = 66 + tl.length * 31 + (put.sum && done.length ? 84 : 0); box(0, 0, W, top, ICE); pg.o.push(`q 1 0 0 1 ${n2(W - M - 32.1)} ${n2(H - 82)} cm ${INK} rg ${MARK} f Q`); y = 40;
  for (const l of tl) { y += 31; await text(B, 27, INK, M - 1, y, l); } y += 19; await text(A, 11.5, SOFT, M, y, `${span}, ${plural(T.length, 'trade')}`);
  if (put.sum && done.length) {
    const w = done.filter(won).length, cells = [['Total', R(sum(done)), ''], ['Won', Math.round(L.winRate(done) * 100) + '%', `${w} of ${done.length}`], ['Kept every rule', `${kept.length} of ${done.length}`, ''], ['Broke a rule', broke.length ? R(sum(broke)) : 'Never', broke.length ? plural(broke.length, 'trade') : '']], cw = IN / 4; y += 44;
    for (const [i, [k, v, s]] of cells.entries()) { const e = await text(B, 21, i === 3 && broke.length ? PINK : INK, M + i * cw, y, v); if (s) await text(A, 9.5, SOFT, e + 5, y, s); await text(A, 9.5, SOFT, M + i * cw, y + 15, k); }
    y = top + 22; await para(A, 9.5, 13.5, SOFT, 'R is the amount risked on one trade. A trade marked +3R made three times that. A stop loss is −1R.', IN); y += 16;
    await tape(done); y += 14;
    const half = (IN - 30) / 2, sets = [['By month', L.byMonth(done).map(m => [`${m.n}${year(a) === year(z) ? '' : ' ' + m.k.slice(0, 4)}`, m.a])], ['By pair', L.byKey(done, t => t.p).slice(0, 10).map(x => [x.k, x.a])], ['Rules that were broken', L.leaks(done, plan).slice(0, 10).map(l => [l.n, l.a])]];
    if (put.notes) sets.push(['By feeling going in', L.byKey(done, t => t.m).slice(0, 10).map(x => [x.k, x.a])]); const st = L.byKey(done, t => t.k); if (st.length > 1) sets.push(['By setup', st.slice(0, 10).map(x => [x.k, x.a])]);
    const use = sets.filter(s => s[1].length); for (let i = 0; i < use.length; i += 2) { const p = use.slice(i, i + 2), hs = p.map(([, rows]) => 26 + rows.reduce((q, [n]) => q + 9 + 13 * Math.min(2, wrap(A, 10, n, half - 118).length), 0)); room(Math.max(...hs)); const y0 = y; for (const [j, [h, rows]] of p.entries()) { y = y0; await table(h, rows, M + j * (half + 30), half); } y = y0 + Math.max(...hs) + 16; }
  } else y = top + 20;

  async function table(h, rows, x, w) {
    y += 14; await text(B, 12.5, INK, x, y, h); y += 9;
    for (const [n, g] of rows) { rule(x, y, w); const ls = wrap(A, 10, n, w - 118).slice(0, 2); y += 14.5; for (const [i, l] of ls.entries()) await text(A, 10, INK, x, y + i * 13, l); const v = sum(g); await right(A, 9.5, SOFT, x + w - 44, y, plural(g.length, 'trade')); await right(B, 10, h === 'Rules that were broken' && v < 0 ? PINK : INK, x + w, y, R(v)); y += 7.5 + 13 * (ls.length - 1); }
  }
  async function tape(D) { // each day stands on the line, the same picture as in the app
    const g = {}; D.forEach(t => (g[t.d] = g[t.d] || []).push(t)); const days = Object.keys(g).sort(), HH = 138, step = Math.min(40, IN / days.length), bw = Math.max(.6, Math.min(24, step * .74)), of = (d, s) => g[d].reduce((q, t) => q + Math.max(0, s * val(t)), 0), up = Math.max(3, ...days.map(d => of(d, 1))), dn = Math.max(2, ...days.map(d => of(d, -1))), u = HH / (up + dn), y0 = y + up * u, gap = step > 5 ? 1.3 : .3; let lab = -99, lm = -1;
    for (const [i, d] of days.entries()) {
      const x = M + i * step; let p = y0, q = y0; for (const t of g[d]) { const v = val(t), f = t.b.length ? PINK : INK, k = Math.max(.8, Math.abs(v) * u - gap); if (v > 0) { p -= v * u; box(x, p, bw, k, f); } else if (v < 0) { box(x, q + gap, bw, k, f); q -= v * u; } else { p -= 3; box(x, p, bw, 2, f); } }
      const m = L.dt(d).getMonth(), s = m === lm ? String(L.dt(d).getDate()) : nice(d); if (x - lab > (m === lm ? 26 : 36) && x + 30 < W - M && (m !== lm || L.dt(d).getDay() === 1)) { await text(A, 8.5, SOFT, x, y + HH + 15, s); lab = x; lm = m; }
    }
    rule(M, y0, IN, INK, .5); y += HH + 32; let x = await text(A, 9, SOFT, M, y, 'Up is a win, down is a loss.'); x += 14; box(x, y - 7, 8, 8, INK); x = await text(A, 9, SOFT, x + 12, y, 'Rules kept'); x += 14; box(x, y - 7, 8, 8, PINK); await text(A, 9, SOFT, x + 12, y, 'Rule broken');
  }

  /* ---------- the plan ---------- */
  if (put.plan) {
    const l = plan.limits, rules = [...L.autoRules(plan), ...plan.rules.filter(r => !r.off)].map(r => r.n), conf = L.liveConfs(plan).map(c => c.n + (c.must ? ' (must have)' : '')), days = l.days.length && l.days.length < 7 ? 'Trades on ' + [...l.days].sort((p, q) => (p + 6) % 7 - (q + 6) % 7).map(d => L.WD[d]).join(', ') : '', left = [days, `Usually aims for 1 to ${plan.rr}`, ...rules].filter(Boolean), half = (IN - 30) / 2;
    const cols = [['The rules', left], ['The checklist before a trade', conf]].filter(c => c[1].length).map(([h, r]) => [h, r.map(n => wrap(A, 10, n, half - 14))]), tall = c => 32 + c[1].reduce((q, ls) => q + ls.length * 13.5 + 5, 0); y += 8; if (Math.max(...cols.map(tall)) < END - M) room(Math.max(...cols.map(tall))); const y0 = y; let low = y;
    for (const [j, [h, rows]] of cols.entries()) { y = y0 + 14; const x = M + j * (half + 30), p0 = pages.length; await text(B, 12.5, INK, x, y, h); y += 6; for (const ls of rows) { if (y + ls.length * 13.5 > END) break; box(x + 1, y + 6.5, 3.5, 3.5, INK); for (const s of ls) { y += 13.5; await text(A, 10, INK, x + 14, y - 1, s); } y += 5; } if (pages.length === p0) low = Math.max(low, y); }
    y = low + 14;
  }

  /* ---------- every trade ---------- */
  if (y > H * .62) page(); else y += 14; y += 20; await text(B, 19, INK, M, y, 'Every trade'); y += 12;
  const all = T.reduce((q, t) => q + (put.shots ? t.g?.length || 0 : 0), 0); let seen = 0, lost = 0, day = '';
  for (const [ti, t] of T.entries()) {
    if (ti % 25 === 24) await new Promise(r => setTimeout(r)); // lets the page breathe
    const had = Array.isArray(t.c) ? L.liveConfs(plan).filter(c => t.c.includes(c.id)).map(c => c.n) : null, note = put.notes ? (t.n || '').trim() : '', pics = [];
    if (put.shots) for (const g of t.g || []) { say(`Adding screenshot ${++seen} of ${all}…`); const b = await shot(g), d = b && size(b); if (!d) { lost++; pics.push({ r: 16 / 9 }); continue; } const id = obj(next(), `/Type/XObject/Subtype/Image/Width ${d.w}/Height ${d.h}/BitsPerComponent 8/ColorSpace/${d.n === 1 ? 'DeviceGray' : d.n === 4 ? 'DeviceCMYK/Decode[1 0 1 0 1 0 1 0]' : 'DeviceRGB'}/Filter/DCTDecode`, new Uint8Array(b)); pics.push({ id, r: d.w / d.h }); }
    const rows = []; for (const p of pics) { const l = rows[rows.length - 1]; if (l && l.reduce((q, x) => q + x.r, 0) + p.r <= 2) l.push(p); else rows.push([p]); } // wide charts get a full line, tall phone screenshots share one
    const tall = r => Math.min(318, (IN - 10 * (r.length - 1)) / r.reduce((q, x) => q + x.r, 0));
    const broke = t.b.length ? 'Broke: ' + t.b.map(id => L.ruleName(plan, id)).join(', ') : '', small = [put.notes && t.m ? `Felt ${t.m.toLowerCase()}.` : '', had ? had.length ? `Checklist: ${had.join(', ')}.` : 'Nothing on the checklist was ticked.' : ''].filter(Boolean).join(' ');
    const fresh = t.d !== day, base = 24 + (fresh ? 34 : 0) + wrap(A, 9.8, broke, IN).length * 13.5 + wrap(A, 9.8, small, IN).length * 13.5, words = note ? wrap(A, 10.4, note, IN - 40).length * 14.6 + 2 : 0, together = base + words + (rows.length ? tall(rows[0]) + 8 : 0);
    let top2 = fresh; if (y > M + 30 && y + (together < END - M ? together : base + Math.min(words, 31)) > END) { page(); top2 = true; } // a trade stays with its note and its first screenshot whenever they fit on one page
    if (top2) { day = t.d; const D = T.filter(q => q.d === t.d); y += y > M + 30 ? 24 : 14; await text(B, 12.5, INK, M, y, `${L.DAY[L.dt(t.d).getDay()]} ${long(t.d)}${year(a) === year(z) ? '' : ' ' + year(t.d)}`); await right(A, 10, SOFT, W - M, y, !fresh ? 'continued' : D.some(closed) ? `${plural(D.length, 'trade')}, ${R(sum(D))}` : plural(D.length, 'trade')); y += 8; }
    rule(M, y, IN); y += 19; const x = await text(B, 11.5, INK, M, y, t.p); await text(A, 10, SOFT, x + 8, y, [t.s, L.clock(t.t, h24), t.k].filter(Boolean).join(', '));
    const s = t.r === 'OPEN' ? 'Open' : t.r === 'OUT' ? `Closed by hand ${R(val(t))}` : t.r === 'BE' ? 'Break-even' : `${t.r} ${R(val(t))}`, sw = wide(B, s, 9.5) + 16, col = t.b.length ? PINK : INK; round(W - M - sw, y - 11.5, sw, 16, 8, won(t) ? `${col} rg f` : `${col} RG .9 w S`); await text(B, 9.5, won(t) ? PAPER : col, W - M - sw + 8, y, s); y += 5;
    if (broke) await para(A, 9.8, 13.5, PINK, broke, IN);
    if (small) await para(A, 9.8, 13.5, SOFT, small, IN);
    if (note) { y += 2; await para(A, 10.4, 14.6, INK, note, IN - 40); }
    for (const r of rows) {
      const h = tall(r); y += 8; if (room(h)) { y += 4; await text(A, 9.8, SOFT, M, y, `${t.p}, ${long(t.d)}, continued`); y += 10; } let px = M;
      for (const p of r) { const w = h * p.r; if (p.id) { pg.x['I' + p.id] = p.id; pg.o.push(`q ${n2(w)} 0 0 ${n2(h)} ${n2(px)} ${n2(H - y - h)} cm /I${p.id} Do Q`); } else { box(px, y, w, h, ICE); await text(A, 10, SOFT, px + 14, y + 24, 'This screenshot could not be loaded'); } pg.o.push(`${LINE} RG .6 w ${n2(px)} ${n2(H - y - h)} ${n2(w)} ${n2(h)} re S`); px += w + 10; } y += h;
    }
    y += 11;
  }
  if (all) say('Putting the pages together…');

  /* ---------- feet, fonts and the list of objects ---------- */
  for (const [i, p] of pages.entries()) { pg = p; rule(M, H - 40, IN); await text(A, 8.5, SOFT, M, H - 26, `${title}, ${span}`.slice(0, 96)); await right(A, 8.5, SOFT, W - M, H - 26, `${i + 1} of ${pages.length}`); }
  const fid = {}; for (const f of [A, B]) {
    const base = `/${f === A ? 'AAAAAA+Archivo-Regular' : 'AAAAAB+Archivo-Bold'}`, [fz, ff] = await squeeze(f.buf), file = obj(next(), `/Length1 ${f.buf.length}${ff}`, fz), g = [...f.used.keys()].sort((p, q) => p - q);
    const desc = obj(next(), `<</Type/FontDescriptor/FontName${base}/Flags 32/FontBBox[${f.box.join(' ')}]/ItalicAngle 0/Ascent ${f.up}/Descent ${f.down}/CapHeight 686/StemV ${f === A ? 80 : 130}/FontFile2 ${file} 0 R>>`), cid = obj(next(), `<</Type/Font/Subtype/CIDFontType2/BaseFont${base}/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>/FontDescriptor ${desc} 0 R/CIDToGIDMap/Identity/DW 500/W[${g.map(x => `${x}[${Math.round(f.adv(x))}]`).join('')}]>>`);
    const maps = []; for (let i = 0; i < g.length; i += 100) { const c = g.slice(i, i + 100); maps.push(`${c.length} beginbfchar\n${c.map(x => `<${hex4(x)}> <${hex4(f.used.get(x))}>`).join('\n')}\nendbfchar`); }
    const [uz, uf] = await squeeze(enc.encode(`/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo <</Registry (Adobe) /Ordering (UCS) /Supplement 0>> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${maps.join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`)), tu = obj(next(), uf, uz);
    fid[f.name] = obj(next(), `<</Type/Font/Subtype/Type0/BaseFont${base}/Encoding/Identity-H/DescendantFonts[${cid} 0 R]/ToUnicode ${tu} 0 R>>`);
  }
  const kids = []; for (const p of pages) { const [c, cf] = await squeeze(enc.encode(p.o.join('\n'))), cs = obj(next(), cf, c); kids.push(obj(next(), `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${W} ${H}]/Contents ${cs} 0 R/Resources<</Font<</F1 ${fid.F1} 0 R/F2 ${fid.F2} 0 R>>/XObject<<${Object.entries(p.x).map(([k, v]) => `/${k} ${v} 0 R`).join('')}>>>>>>`)); }
  const now = new Date(), stamp = `D:${now.toISOString().replace(/[-:T]/g, '').slice(0, 14)}Z`;
  obj(1, '<</Type/Catalog/Pages 2 0 R/Lang(en)/ViewerPreferences<</DisplayDocTitle true>>>>'); obj(2, `<</Type/Pages/Count ${kids.length}/Kids[${kids.map(k => `${k} 0 R`).join(' ')}]>>`); obj(3, `<</Title ${uni(`${title}, ${span}`)}/Author ${uni(who || '')}/Creator(FLOW Journal)/Producer(FLOW Journal)/CreationDate(${stamp})>>`);
  const xref = at; push(`xref\n0 ${ids + 1}\n0000000000 65535 f \n`); for (let i = 1; i <= ids; i++) push(`${String(offs[i]).padStart(10, '0')} 00000 n \n`); push(`trailer\n<</Size ${ids + 1}/Root 1 0 R/Info 3 0 R>>\nstartxref\n${xref}\n%%EOF\n`);
  return { blob: new Blob(parts, { type: 'application/pdf' }), pages: pages.length, lost };
}
