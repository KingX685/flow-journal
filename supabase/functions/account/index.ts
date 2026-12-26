// Makes accounts, and emails a code to people who forgot their password.
// It runs on Supabase, so no key or email password ever sits in the app.
// Secret it needs: GMAIL_LOGIN = the Gmail address, a space, then the 16-letter app password from Google.
import { createClient } from 'npm:@supabase/supabase-js@2.121.0';

const NAME = 'FLOW Journal';
const env = (k: string) => Deno.env.get(k) ?? '';
const key = (many: string, one: string) => { try { return JSON.parse(env(many)).default || env(one); } catch { return env(one); } };
const admin = createClient(env('SUPABASE_URL'), key('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info, x-supabase-api-version' };
const say = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });
const login = () => { // GMAIL_LOGIN. If it was saved under another name, its shape gives it away: an address, then Google's 16 letters
  const all = Deno.env.toObject(), [user, ...rest] = (all.GMAIL_LOGIN ?? '').trim().split(/[\s:,]+/); if (user.includes('@') && rest.length) return { user, pass: rest.join('') };
  const mine = Object.keys(all).filter(k => !/^(SUPABASE|SB|DENO)_/.test(k)).map(k => all[k].trim()), tight = (v: string) => v.replace(/[\s:,]+/g, ''), letters = (v: string) => /^[a-z]{16}$/i.test(v);
  const found = mine.map(v => /^[^\s@:,\/]+@(?:gmail\.com|[^\s@:,\/]+\.[a-z]{2,})/i.exec(v)).filter(m => m !== null).map(m => ({ user: m[0], pass: tight(m.input.slice(m[0].length)) }));
  const whole = found.find(f => letters(f.pass)); if (whole) return whole;
  const alone = mine.map(tight).find(letters); if (found.length && alone) return { user: found[0].user, pass: alone }; // the two halves were saved apart
  console.warn('no mail login. GMAIL_LOGIN saved:', !!all.GMAIL_LOGIN, '- settings that start with an address:', found.length, '- characters after it:', found.map(f => f.pass.length).join() || 'none', '- 16 letters saved alone:', !!alone); // counts only, never a value
  return null;
};
const may = async (what: string, most: number, secs: number) => { // stops floods of sign-ups and emails
  const { data, error } = await admin.rpc('flow_allow', { what: what.slice(0, 200), most, secs }); if (error) throw error; return data === true;
};

async function join(email: string, password: string, ip: string) {
  if (password.length < 8 || new TextEncoder().encode(password).length > 72) return say({ error: 'weak_password' }, 400);
  if (!await may('join:' + ip, 10, 3600) || !await may('join', 80, 86400)) return say({ error: 'over_request_rate_limit' }, 429);
  const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) return say({ error: error.code === 'email_exists' ? 'user_already_exists' : error.code || 'unexpected' }, 400);
  return say({ ok: true });
}

async function forgot(email: string, ip: string) {
  if (!login()) return say({ error: 'mail_off' }, 503);
  if (!await may('code:' + email, 4, 3600) || !await may('code:' + ip, 12, 3600) || !await may('code', 200, 86400)) return say({ error: 'over_email_send_rate_limit' }, 429);
  const { data, error } = await admin.auth.admin.generateLink({ type: 'recovery', email }), code = data?.properties?.email_otp;
  if (error && error.status !== 404) console.error('code:', error.code, error.message);
  try {
    if (!code) await mail(); // no such account: nothing is sent, and the answer is the same
    else await mail(email, `${code} is your ${NAME} code`,
      `Type this code in the app to pick a new password:\r\n\r\n${code}\r\n\r\nIt works for one hour. If you did not ask for it, ignore this email. Your password has not changed.\r\n`,
      `<div style="font:16px/1.5 Arial,sans-serif;color:#06222e;max-width:440px"><p>Type this code in the app to pick a new password:</p><p style="font-size:34px;font-weight:bold;letter-spacing:5px;margin:18px 0">${code}</p><p style="color:#3b5b69">It works for one hour. If you did not ask for it, ignore this email. Your password has not changed.</p></div>`);
  } catch (e) { console.error('mail:', (e as Error).message); return say({ error: 'mail_failed' }, 502); }
  return say({ ok: true });
}

// Sends one email through Gmail. Port 465, because Supabase blocks 25 and 587. With nobody to write to, it only checks that Google accepts the login.
async function mail(to = '', subject = '', text = '', html = '') {
  const { user, pass } = login()!;
  const c = await Deno.connectTls({ hostname: env('MAIL_HOST') || 'smtp.gmail.com', port: Number(env('MAIL_PORT') || 465) });
  const put = new TextEncoder(), get = new TextDecoder(), buf = new Uint8Array(4096), slow = setTimeout(() => { try { c.close(); } catch { /* already closed */ } }, 20000); let got = '';
  const hear = async (want: string) => { // one full answer, which can run over several lines
    for (;;) {
      const m = /^\d{3}(?: [^\n]*)?\r?\n/m.exec(got);
      if (m) { const line = m[0].trim(); got = got.slice(m.index + m[0].length); if (line[0] !== want) throw new Error(line.slice(0, 120)); return; }
      const n = await c.read(buf); if (n === null) throw new Error('the mail server hung up'); got += get.decode(buf.subarray(0, n), { stream: true });
    }
  };
  const tell = async (s: string, want: string) => { const b = put.encode(s + '\r\n'); for (let i = 0; i < b.length;) i += await c.write(b.subarray(i)); await hear(want); };
  try {
    await hear('2'); await tell('EHLO app', '2'); await tell('AUTH PLAIN ' + btoa(`\0${user}\0${pass}`), '2'); if (!to) return void await tell('QUIT', '2').catch(() => { /* it answered already */ });
    await tell(`MAIL FROM:<${user}>`, '2'); await tell(`RCPT TO:<${to}>`, '2'); await tell('DATA', '3');
    const cut = 'b' + crypto.randomUUID().replaceAll('-', '');
    await tell([`From: "${NAME}" <${user}>`, `To: <${to}>`, `Subject: ${subject}`, `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`, `Message-ID: <${crypto.randomUUID()}@${user.split('@')[1]}>`, 'MIME-Version: 1.0', `Content-Type: multipart/alternative; boundary="${cut}"`, '',
      `--${cut}`, 'Content-Type: text/plain; charset=utf-8', '', text, `--${cut}`, 'Content-Type: text/html; charset=utf-8', '', html, `--${cut}--`].join('\r\n').replace(/^\./gm, '..') + '\r\n.', '2');
    await tell('QUIT', '2').catch(() => { /* it is already sent */ });
  } finally { clearTimeout(slow); try { c.close(); } catch { /* already closed */ } }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return say({ error: 'post_only' }, 405);
  let b: Record<string, unknown>; try { b = await req.json(); } catch { return say({ error: 'bad_request' }, 400); }
  const email = String(b?.email ?? '').trim().toLowerCase(), ip = (req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
  if (email.length > 200 || !/^[^\s@<>"',;:\\()[\]]+@[^\s@<>"',;:\\()[\]]+\.[a-z0-9-]{2,}$/.test(email)) return say({ error: 'validation_failed' }, 400);
  try {
    if (b.do === 'join') return await join(email, String(b.password ?? ''), ip);
    if (b.do === 'forgot') return await forgot(email, ip);
  } catch (e) { console.error(b.do, (e as Error).message); return say({ error: 'unexpected' }, 500); }
  return say({ error: 'bad_request' }, 400);
});
