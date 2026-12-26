// node --test tests/
import test from 'node:test'; import a from 'node:assert/strict';
import * as L from '../app/js/logic.js';
import { ask, plainRead } from '../app/js/read.js';
import { size } from '../app/js/shots.js';
const plan = o => L.fixPlan({ ...L.blankPlan(), ...o });
const T = (o, i = 0) => ({ id: L.newId(), d: '2026-12-21', o: i, p: 'GBPUSD', s: 'Sell', r: 'SL', t: '', b: [], c: null, n: '', m: '', ...o });
const ids = x => x.map(b => b.id).sort();

test('daily limit, hours, losses, same pair, day off', () => {
  const p = plan({ limits: { max: 2, from: '07:00', to: '18:00', losses: 2, onePair: true, days: [1, 2, 3, 4, 5] } }), x = [T({}, 1), T({ p: 'EURUSD' }, 2)];
  a.deepEqual(ids(L.autoBreaks(T({ p: 'EURJPY', o: undefined, t: '10:00' }), x, p)), ['losses', 'max']);
  a.deepEqual(ids(L.autoBreaks(T({ o: undefined, t: '18:00' }), [], p)), ['hours']);
  a.deepEqual(ids(L.autoBreaks(T({ o: undefined }), [x[0]], p)), ['pair']);
  a.deepEqual(ids(L.autoBreaks(T({ d: '2026-12-26', o: undefined }), [], p)), ['days']);
  a.deepEqual(L.autoBreaks(x[1], x, plan({ limits: { ...p.limits, max: 1, onePair: false, losses: 0 } })).map(b => b.id), ['max'], 'the second trade is the extra one');
  a.deepEqual(L.autoBreaks(x[0], x, plan({ limits: { ...p.limits, max: 1, onePair: false, losses: 0 } })), [], 'the first one is not');
});
test('hours that run past midnight', () => { a.ok(L.inHours('23:30', '22:00', '02:00')); a.ok(L.inHours('01:59', '22:00', '02:00')); a.ok(!L.inHours('02:00', '22:00', '02:00')); a.ok(L.inHours('', '22:00', '02:00')); });
test('confluences: count and must-haves', () => {
  const p = plan({ confs: [{ id: 'a', n: 'Trend', must: true }, { id: 'b', n: 'BOS' }, { id: 'c', n: 'Fib' }, { id: 'd', n: 'Old', off: true }], need: 2 });
  a.equal(L.checkConfs(p, ['a', 'b']).ok, true); a.equal(L.checkConfs(p, ['b', 'c']).ok, false); a.equal(L.checkConfs(p, ['a']).ok, false); a.equal(L.checkConfs(p, ['a', 'd']).have, 1);
  a.deepEqual(ids(L.autoBreaks(T({ c: ['b', 'c'], o: undefined }), [], p)), ['confs']); a.deepEqual(L.autoBreaks(T({ c: null, o: undefined }), [], p), [], 'not recorded is not a break');
  a.equal(L.needed(plan({ confs: [{ id: 'a', n: 'x' }], need: 9 })), 1);
});
test('today on the home page', () => {
  const p = plan({ limits: { max: 2, from: '07:00', to: '18:00', losses: 2, onePair: false, days: [1, 2, 3, 4, 5] } }), at = (d, h, m = 0) => new Date(2026, 11, d, h, m);
  a.equal(L.today(p, [], at(26, 10)).k, 'off'); a.match(L.today(p, [], at(26, 10)).sub, /Monday/); a.equal(L.today(p, [], at(21, 6)).k, 'early'); a.equal(L.today(p, [], at(21, 19)).k, 'late');
  a.equal(L.today(p, [], at(21, 10)).head, '2 trades left today.'); a.equal(L.today(p, [T({ r: 'TP' }, 1)], at(21, 10)).head, '1 trade left today.');
  a.equal(L.today(p, [T({ r: 'TP' }, 1), T({ r: 'BE' }, 2)], at(21, 10)).k, 'done'); a.equal(L.today(p, [T({}, 1), T({}, 2)], at(21, 10)).k, 'stop');
  a.match(L.today(p, [T({}, 1), T({}, 2), T({}, 3)], at(21, 10)).head, /1 over/); a.match(L.today(p, [T({}, 1), T({}, 2), T({}, 3)], at(25, 10)).head, /left/);
});
test('weekly promise moves on after the last trading day', () => {
  const p = plan({}); a.equal(L.weekOf(p, new Date(2026, 11, 26)).key, '2026-12-28'); a.equal(L.weekOf(p, new Date(2026, 11, 25)).key, '2026-12-21'); a.equal(L.weekOf(p, new Date(2026, 11, 27)).key, '2026-12-28');
  a.equal(L.weekOf(plan({ limits: { days: [0, 1, 2, 3, 4, 5, 6] } }), new Date(2026, 11, 27)).key, '2026-12-21');
  const s = L.scorePromise(p, [T({ d: '2026-12-21', b: ['max'] }), T({ d: '2026-12-22' })], '2026-12-21', 'max', new Date(2026, 11, 24)); a.deepEqual(s.map(x => x.s), ['broken', 'kept', 'none', 'ahead', 'ahead']);
});
test('money in R', () => { a.equal(L.val(T({ r: 'TP', x: 3 })), 3); a.equal(L.val(T({ r: 'OUT', x: -.4 })), -.4); a.equal(L.val(T({ r: 'OPEN' })), 0); a.equal(L.R(-3), '−3R'); a.equal(L.R(0), '0R'); a.equal(Math.round(L.breakEven([T({ r: 'TP', x: 3 }), T({})]).rate * 100), 25); });
test('headline and leaks', () => {
  const x = [T({ r: 'TP', x: 3 }), T({ b: ['max'] }), T({ b: ['max', 'r1'] })], p = plan({ rules: [{ id: 'r1', n: 'No revenge' }] });
  a.equal(L.headline(x), 'Breaking rules cost you 2R. The rest made 3R.'); a.deepEqual(L.leaks(x, p).map(l => [l.id, l.v]), [['max', -2], ['r1', -1]]); a.equal(L.leaks([T({ b: ['gone'] })], p)[0].n, 'A rule you removed');
});
test('spreadsheet round trip, and files from elsewhere', () => {
  const p = plan({ rules: [{ id: 'r1', n: 'No revenge' }], confs: [{ id: 'c1', n: 'Trend' }] }), x = [T({ r: 'TP', x: 3, n: 'He said "wait", then\nfilled', b: ['max', 'r1'], c: ['c1'], t: '09:15' }), T({ r: 'OUT', x: -.5, s: 'Buy', n: '=1+1' }, 1)], y = L.fromCSV(L.toCSV(x, p), p);
  a.equal(y.trades.length, 2); a.deepEqual([y.trades[0].x, y.trades[0].n, y.trades[0].b, y.trades[0].c, y.trades[0].t], [3, x[0].n, ['max', 'r1'], ['c1'], '09:15']); a.equal(y.trades[1].x, -.5); a.ok(L.toCSV(x, p).includes(`"'=1+1"`));
  const z = L.fromCSV('Symbol;Type;Open time;R\nxauusd;buy;2026.12.21 8:05;1.5\nEURUSD;sell;21/12/2026;-1\nbad;row;x;y', p); a.equal(z.trades.length, 2); a.equal(z.skipped, 1); a.equal(z.trades[1].d, '2026-12-21'); a.equal(z.trades[0].p, 'XAUUSD');
  const N = L.fromCSV('Direction,Date,Piar,Result\nSell,"December 23, 2026",EURJPY,Sl\nBuy,"December 21, 2026 2:30 PM (GMT+1)",aud/usd,Tp\nSell,23 Dec 2026,GBPUSD,BE', p); a.deepEqual(N.trades.map(t => [t.d, t.p, t.s, t.r, t.t]), [['2026-12-23', 'EURJPY', 'Sell', 'SL', ''], ['2026-12-21', 'AUDUSD', 'Buy', 'TP', '14:30'], ['2026-12-23', 'GBPUSD', 'Sell', 'BE', '']]);
  a.deepEqual(L.fromCSV('Date,Pair,Side,Result\n12/05/2026,X,Buy,TP\n12/23/2026,X,Buy,SL', p).trades.map(t => t.d), ['2026-12-05', '2026-12-23']); a.deepEqual(L.fromCSV('Date,Pair,Side,Result\n12/05/2026,X,Buy,TP\n23/05/2026,X,Buy,SL', p).trades.map(t => t.d), ['2026-05-12', '2026-05-23']);
  a.deepEqual(['9:05', '09:05:30', '12:10 AM', '12:10 pm', '11:59 PM', '25:00', 'x', '7:00 a.m.'].map(L.readTime), ['09:05', '09:05', '00:10', '12:10', '23:59', '', '', '07:00']); a.equal(L.readDate('Wednesday, December 23, 2026'), '2026-12-23'); a.equal(L.readDate('Foo 23, 2026'), ''); a.equal(L.readDate('Dec 32, 2026'), '');
  a.ok(L.fromCSV('a,b\n1,2', p).error); a.equal(L.readDate('31/02/2026'), ''); a.equal(L.readDate('12/25/2026'), '2026-12-25');
});
test('backups: cleaned on the way in', () => {
  const p = plan({ name: 'K', pairs: ['eurusd', 'EURUSD'] }), b = L.fromBackup(L.toBackup(p, [T({ n: '<img onerror=x>' }), { d: 'nope' }], { '2026-12-28': 'max', x: 'y' }));
  a.equal(b.trades.length, 1); a.equal(b.skipped, 1); a.deepEqual(b.promises, { '2026-12-28': 'max' }); a.deepEqual(b.plan.pairs, ['EURUSD']); a.ok(L.fromBackup('{}').error); a.ok(L.fromBackup('x').error);
  a.deepEqual(L.fixPlan(null), L.fixPlan(L.blankPlan())); a.equal(L.fixPlan({ limits: { max: 'x', from: '25:00' }, look: { hue: 'url(x)' } }).look.hue, 'pink'); a.equal(L.fixPlan({ limits: { from: '25:00' } }).limits.from, '');
});

test('the built-in read', () => {
  const p = L.fixPlan({ name: 'Secret', rules: [{ id: 'r1', n: 'No revenge' }] }), mk = (o, i) => L.fixTrade({ id: L.newId(), d: L.addDays('2026-12-01', i), o: i, p: 'GBPUSD', s: 'Buy', r: 'TP', x: 2, b: [], c: null, n: '', m: '', t: '', ...o });
  a.equal(plainRead([0, 1, 2].map(i => mk({}, i)), p), null); const x = [0, 1, 2, 3, 4, 5].map(i => mk(i === 2 ? { r: 'SL', b: ['r1'], n: 'I was "angry"' } : {}, i)), r = plainRead(x, p); a.equal(r.text.length, 3); a.equal(r.rule, 'r1'); a.match(r.text[1], /No revenge.*1 trade.*−1R.*angry/s); a.match(r.text[2], /\+10R instead of \+9R/);
  a.equal(plainRead(x, L.fixPlan({})).rule, null); a.equal(plainRead([...x, mk({ n: 'some days I want to die' }, 6)], p).rule, null); a.match(plainRead([...x, mk({ n: 'I feel suicidal' }, 6)], p).text[1], /someone you trust/); a.doesNotMatch(plainRead([...x, mk({ n: 'this market is killing me' }, 6)], p).text[1], /emergency/);
  const q = ask([...Array(30)].map((_, i) => mk({ n: `note${i}.`, m: 'Calm' }, i)), p); a.ok(!q.includes('note9.') && q.includes('note10.') && q.includes('note29.') && q.includes('No revenge') && !q.includes('Secret')); a.match(q, /Finished trades: 30/);
});
test('screenshots in trades and backups', () => {
  const g = L.newId(), t = L.fixTrade({ d: '2026-12-01', p: 'x', s: 'Buy', r: 'TP', g: [g, g, '../../etc', 5] }); a.deepEqual(t.g, [g]); a.ok(!('g' in L.fixTrade({ d: '2026-12-01', p: 'x', s: 'Buy', r: 'TP', g: ['bad'] })));
  const b = L.fromBackup(L.toBackup(L.blankPlan(), [t], {}, { [g]: '/9j/4AAQ', bad: '/9j/4AAQ', [L.newId()]: 'data:text/html,hi' })); a.deepEqual(Object.keys(b.shots), [g]); a.deepEqual(b.trades[0].g, [g]);
  a.deepEqual(size(Uint8Array.from([255, 216, 255, 224, 0, 4, 0, 0, 255, 192, 0, 17, 8, 4, 56, 7, 128, 3, 1, 0, 0, 0]).buffer), { h: 1080, w: 1920, n: 3 }); a.equal(size(new Uint8Array(40).buffer), null);
});
