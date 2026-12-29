// End-to-end: Premium gating of wanted-item alerts, in-app notifications, caps, pause/lapse, and the opt-in email list.
// Starts its own server (throwaway DATA_DIR, email provider NOT configured).
const { spawn, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const PORT = 3151, BASE = `http://localhost:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'yf-alerts-'));
let failed = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failed++; };
function client(ip) {
  const jar = {};
  const call = async (p, method = 'GET', body, raw) => {
    const r = await fetch(BASE + p, { method, redirect: 'manual', headers: { 'content-type': 'application/json', 'fly-client-ip': ip, cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body ? JSON.stringify(body) : undefined });
    for (const c of r.headers.getSetCookie?.() || []) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }
    return { status: r.status, body: raw ? await r.text() : await r.json().catch(() => ({})) };
  };
  return { call };
}
let n = 0;
async function newUser(name, ip) { const c = client(ip); const r = await c.call('/api/signup', 'POST', { name, email: `${name.toLowerCase().replace(/\W/g, '')}${++n}@example.com`, password: 'password123', agreeTerms: true, agreeAge: true }); c.id = r.body.user.id; c.email = r.body.user.email; await c.call('/api/me/photo', 'POST', { photo: require('./photo-fixture') }); return c; }
const setUser = (id, patch) => { const f = path.join(DATA, 'users.json'); const us = JSON.parse(fs.readFileSync(f)); Object.assign(us.find((u) => u.id === id), patch); fs.writeFileSync(f, JSON.stringify(us)); };
const future = () => new Date(Date.now() + 30 * 86400e3).toISOString(), past = () => new Date(Date.now() - 86400e3).toISOString();
const DESC = 'Sturdy oak bookshelf with five shelves in a nice gray finish, easy porch pickup any evening.';
const post = (c, o = {}) => c.call('/api/listings', 'POST', { title: 'Oak bookshelf, gray', description: DESC, category: 'Furniture', zip: '60614', confirmFree: true, confirmSafe: true, ...o });
const want = { name: 'Gray oak bookshelf', keywords: 'bookshelf, oak', identifiers: { color: 'gray, grey' }, exclude: 'broken', zip: '60614', radius: 10, email: true };

async function main() {
  const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT, DATA_DIR: DATA, STRIPE_SECRET_KEY: '', EMAIL_PROVIDER: '', RESEND_API_KEY: '', REWARDS: '' }, stdio: 'ignore' });
  try {
    for (let i = 0; i < 40; i++) { try { if ((await fetch(BASE + '/api/config')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 250)); }
    const anon = client('9.9.9.9'), Free = await newUser('Fred Free', '10.1.0.1'), Prem = await newUser('Pam Premium', '10.1.0.2'), Poster = await newUser('Pat Poster', '10.1.0.3');
    setUser(Prem.id, { premiumUntil: future() });
    const cfg = (await anon.call('/api/config')).body; ok(cfg.emailAlerts === false && cfg.wantedMax === 10, 'email channel is OFF by default (config says emailAlerts:false)');

    // ---- gating ----
    let r = await anon.call('/api/wanted', 'POST', want); ok(r.status === 401 && r.body.upsell, 'signed-out visitors get an upsell, not a form error');
    r = await Free.call('/api/wanted', 'POST', want); ok(r.status === 402 && r.body.upsell && /Premium/.test(r.body.error), 'free accounts get 402 + upsell');
    ok((await Free.call('/api/wanted')).body.premium === false, 'free accounts can open the list (shows upsell), but have no alerts');

    // ---- create + match ----
    r = await Prem.call('/api/wanted', 'POST', { ...want, keywords: '' }); ok(r.status === 400, 'needs at least one keyword');
    r = await Prem.call('/api/wanted', 'POST', want); ok(r.status === 200 && r.body.alert.status === 'active' && r.body.availableNow.length === 0, 'Premium user creates a wanted-item alert');
    const aid = r.body.alert.id;
    const before = (await Prem.call('/api/me')).body.wantedUnread; ok(before === 0, 'no banner yet');
    ok((await post(Poster, { title: 'Oak bookshelf, gray' })).status === 200, 'someone posts a matching item');
    let w = (await Prem.call('/api/wanted')).body;
    ok(w.notifications.length === 1 && w.notifications[0].wantedName === 'Gray oak bookshelf' && w.notifications[0].email === 'off', 'in-app notification created (email channel off)');
    ok((await Prem.call('/api/me')).body.wantedUnread === 1, 'banner count is 1');
    ok(w.alerts[0].matchCount === 1, 'match counted on the alert');

    // ---- non-matches ----
    await post(Poster, { title: 'Oak bookshelf, white', description: 'Sturdy oak bookshelf with five shelves, painted white, easy porch pickup any evening.' });
    await post(Poster, { title: 'Gray oak bookshelf (broken)', description: 'Gray oak bookshelf, one shelf is broken but otherwise fine, free porch pickup.' });
    await post(Poster, { title: 'Gray oak bookshelf far away', zip: '90210' });
    await post(Poster, { title: 'Gray oak desk', description: 'Gray oak desk with drawers, free porch pickup in the evening.' });
    ok((await Prem.call('/api/wanted')).body.notifications.length === 1, 'wrong color, excluded word, far ZIP and missing keyword do NOT notify');
    ok((await post(Prem, { title: 'Gray oak bookshelf mine' })).status === 200 && (await Prem.call('/api/wanted')).body.notifications.length === 1, 'your own listings never notify you');
    ok((await Free.call('/api/wanted')).body.notifications.length === 0, 'other users get nothing');

    // ---- mark read, pause, delete ----
    await Prem.call('/api/wanted/read', 'POST'); ok((await Prem.call('/api/me')).body.wantedUnread === 0, 'marking read clears the banner count');
    r = await Prem.call(`/api/wanted/${aid}`, 'PATCH', { paused: true }); ok(r.body.alert.status === 'paused', 'alert can be paused');
    await post(Poster, { title: 'Another gray oak bookshelf' });
    ok((await Prem.call('/api/wanted')).body.notifications.length === 1, 'paused alerts do not notify');
    ok((await Free.call(`/api/wanted/${aid}`, 'PATCH', { paused: false })).status === 404, 'other users cannot touch your alert');
    await Prem.call(`/api/wanted/${aid}`, 'PATCH', { paused: false });

    // ---- Premium lapse ----
    setUser(Prem.id, { premiumUntil: past() });
    w = (await Prem.call('/api/wanted')).body; ok(w.premium === false && w.alerts[0].status === 'lapsed', 'when Premium lapses the alert shows as paused: Premium ended');
    await post(Poster, { title: 'Yet another gray oak bookshelf' });
    ok((await Prem.call('/api/wanted')).body.notifications.length === 1, 'no new notifications while Premium is lapsed');
    ok((await Prem.call('/api/wanted', 'POST', want)).status === 402, 'and a lapsed user cannot create new alerts');
    setUser(Prem.id, { premiumUntil: future() });

    // ---- cap of 10 + delete ----
    let created = 0; for (let i = 0; i < 12; i++) if ((await Prem.call('/api/wanted', 'POST', { ...want, name: `Alert ${i}` })).status === 200) created++;
    ok(created === 9, `cap: 10 alerts total per user (created ${created} more + 1 existing)`);
    ok((await Prem.call(`/api/wanted/${aid}`, 'DELETE')).status === 200 && (await Prem.call('/api/wanted')).body.alerts.length === 9, 'alert can be deleted');

    // ---- email list ----
    const sub = (b, c = anon) => c.call('/api/email-list', 'POST', b);
    ok((await sub({ email: 'a@example.com', consent: false, source: 'footer' })).status === 400, 'email list: unticked box is refused');
    ok((await sub({ email: 'bad', consent: true })).status === 400, 'email list: invalid address refused');
    r = await sub({ email: 'Reader@Example.com', consent: true, source: 'footer' }); ok(r.status === 200 && r.body.status === 'pending', 'email list: consent stored as pending (double opt-in)');
    ok((await sub({ email: 'bot@example.com', consent: true, website: 'http://spam' })).status === 200 && !JSON.parse(fs.readFileSync(path.join(DATA, 'email-list.json'))).some((e) => e.email === 'bot@example.com'), 'email list: honeypot submissions are dropped');
    const entry = JSON.parse(fs.readFileSync(path.join(DATA, 'email-list.json'))).find((e) => e.email === 'reader@example.com');
    ok(entry.consentAt && entry.source === 'footer' && /^[0-9a-f]{16}$/.test(entry.ipHash) && !JSON.stringify(entry).includes('9.9.9.9'), 'email list: timestamp, source and a HASHED ip stored (no raw IP)');
    const tokens = require('../src/tokens'); process.env.SESSION_SECRET = process.env.SESSION_SECRET || ''; // server uses the default dev secret in tests
    ok((await anon.call('/unsubscribe?t=garbage', 'GET', null, true)).status === 400, 'unsubscribe: bad token rejected');
    const utok = tokens.make('unsub', entry.id), ctok = tokens.make('confirm', entry.id);
    ok((await anon.call(`/confirm-email?t=${ctok}`, 'GET', null, true)).status === 200, 'double opt-in: confirmation link works');
    r = await anon.call(`/unsubscribe?t=${utok}`, 'GET', null, true); ok(r.status === 200 && /unsubscribed/i.test(r.body), 'one-click unsubscribe (GET link) works without login');
    ok(JSON.parse(fs.readFileSync(path.join(DATA, 'email-list.json'))).find((e) => e.id === entry.id).status === 'unsubscribed', 'status is unsubscribed');
    await sub({ email: 'second@example.com', consent: true, source: 'account' });
    const e2 = JSON.parse(fs.readFileSync(path.join(DATA, 'email-list.json'))).find((e) => e.email === 'second@example.com');
    ok((await anon.call(`/unsubscribe?t=${tokens.make('unsub', e2.id)}`, 'POST')).status === 200, 'List-Unsubscribe-Post one-click (POST) works');
    const csv = execFileSync('node', ['scripts/export-email-list.js', '--all'], { env: { ...process.env, DATA_DIR: DATA } }).toString();
    ok(csv.split('\n')[0].startsWith('email,status,consent_at') && csv.includes('reader@example.com') && csv.includes('unsubscribed'), 'CSV export script works (server-side only)');
    ok(!execFileSync('node', ['scripts/export-email-list.js'], { env: { ...process.env, DATA_DIR: DATA } }).toString().includes('reader@example.com'), 'default CSV excludes unsubscribed addresses');
    ok((await anon.call('/api/email-list/me')).status === 401, 'list status needs login');
    let limited = false; for (let i = 0; i < 8; i++) { const x = await sub({ email: `rl${i}@example.com`, consent: true, source: 'footer' }, client('7.7.7.7')); if (x.status === 429) limited = true; }
    ok(!limited, 'separate networks are not rate-limited together');
    const same = client('7.7.7.8'); for (let i = 0; i < 10; i++) { const x = await sub({ email: `rl2${i}@example.com`, consent: true, source: 'footer' }, same); if (x.status === 429) limited = true; }
    ok(limited, 'sign-up spam from one network is rate-limited');
    ok(!fs.existsSync(path.join(DATA, 'outbox.json')), 'no emails were sent or queued (provider disabled)');
  } finally { srv.kill(); await new Promise((r) => setTimeout(r, 400)); try { fs.rmSync(DATA, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch { /* temp dir cleanup race */ } }
  console.log(failed ? `${failed} FAILED` : 'all alert tests passed'); process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
