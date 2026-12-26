// The journal read: Claude reads a person's last trades and notes and writes back three short paragraphs.
// It only ever sees the journal of the person who asked. No name or email is sent.
// Secret it needs: ANTHROPIC_API_KEY, from platform.claude.com. Without it the app uses its own built-in read.
import { createClient } from 'npm:@supabase/supabase-js@2.121.0';
import { closed, fixPlan, fixTrade } from './logic.js';
import { SYSTEM, ask } from './read.js';

const MODEL = 'claude-sonnet-5-6', EACH = 3, ALL = 60; // reads a day, for one person and for everyone together. This is what keeps the bill small
const env = (k: string) => Deno.env.get(k) ?? '';
const key = (many: string, one: string) => { try { return JSON.parse(env(many)).default || env(one); } catch { return env(one); } };
const aiKey = () => (env('ANTHROPIC_API_KEY') || Object.values(Deno.env.toObject()).find(v => v.trim().startsWith('sk-ant-')) || '').trim(); // found even if its name was typed a little differently
const quiet = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(env('SUPABASE_URL'), key('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), quiet);
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version' };
const say = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });
const may = async (what: string, most: number) => { const { data, error } = await admin.rpc('flow_allow', { what, most, secs: 86400 }); if (error) throw error; return data === true; };
const giveBack = (what: string) => admin.rpc('flow_giveback', { what });

async function claude(text: string): Promise<{ body?: string; error?: string }> {
  const r = await fetch((env('CLAUDE_URL') || 'https://api.anthropic.com') + '/v1/messages', {
    method: 'POST', signal: AbortSignal.timeout(100_000), headers: { 'x-api-key': aiKey(), 'anthropic-version': '2026-10-21', 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL, max_tokens: 4000, output_config: { effort: 'medium' }, system: SYSTEM, messages: [{ role: 'user', content: text }] })
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) {
    console.error('claude:', r.status, j?.error?.type, j?.error?.message);
    return { error: r.status === 401 || r.status === 403 ? 'ai_key' : r.status === 402 || /credit|billing|spend/i.test(j?.error?.message ?? '') ? 'ai_money' : 'ai_busy' };
  }
  const body = (j?.content ?? []).filter((c: { type: string }) => c.type === 'text').map((c: { text: string }) => c.text).join('\n\n').trim();
  if (j?.stop_reason === 'refusal' || !body) { console.error('claude: no text,', j?.stop_reason); return { error: 'ai_refused' }; }
  return { body: body.slice(0, 4000) };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return say({ error: 'post_only' }, 405);
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer /i, '');
  const db = createClient(env('SUPABASE_URL'), key('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), { ...quiet, global: { headers: { Authorization: 'Bearer ' + token } } }); // acts as the person, so the database rules still hold
  const { data: who } = await db.auth.getUser(token); if (!who?.user) return say({ error: 'sign_in' }, 401);
  if (!aiKey()) return say({ error: 'ai_off' }, 503);
  const uid = who.user.id, mine = 'read:' + uid;
  try {
    const rows = []; for (let i = 0; ; i += 1000) { const { data, error } = await db.from('flow_trades').select('id,day,ord,pair,side,result,r,entry_time,setup,mood,broke,confs,note').order('day').order('ord').order('id').range(i, i + 999); if (error) throw error; rows.push(...data); if (data.length < 1000) break; }
    const { data: pl, error: pe } = await db.from('flow_plans').select('plan').maybeSingle(); if (pe) throw pe;
    const T = rows.map(r => fixTrade({ id: r.id, d: r.day, o: r.ord, p: r.pair, s: r.side, r: r.result, x: r.r === null ? undefined : Number(r.r), t: r.entry_time, k: r.setup, m: r.mood, b: r.broke, c: r.confs, n: r.note })).filter(t => t && closed(t));
    if (T.length < 5) return say({ error: 'few' }, 400);
    if (!await may(mine, EACH)) return say({ error: 'limit' }, 429);
    if (!await may('read', ALL)) { await giveBack(mine); return say({ error: 'limit_all' }, 429); }
    let got: { body?: string; error?: string }; try { got = await claude(ask(T, fixPlan(pl?.plan))); } catch (e) { console.error('claude:', (e as Error).message); got = { error: 'ai_busy' }; }
    if (!got.body) { await giveBack(mine); await giveBack('read'); return say({ error: got.error }, 502); }
    const { data: kept, error } = await admin.from('flow_reads').insert({ user_id: uid, trades: T.length, body: got.body }).select('id,made_at,trades,body').single(); if (error) throw error;
    const { data: old } = await admin.from('flow_reads').select('id').eq('user_id', uid).order('made_at', { ascending: false }).range(12, 99); // the last 12 stay
    if (old?.length) await admin.from('flow_reads').delete().eq('user_id', uid).in('id', old.map(o => o.id));
    return say(kept);
  } catch (e) { console.error('read:', (e as Error).message); return say({ error: 'unexpected' }, 500); }
});
