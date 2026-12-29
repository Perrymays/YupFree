// QA hardening checks: security headers, /health, www redirect, Secure cookies, login/signup rate limits,
// radius clamp, cookie-less free-limit metering, meter persistence across restart.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const PORT = 3152, BASE = `http://localhost:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'yf-hard-'));
let failed = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failed++; };
const req = (p, o = {}) => fetch(BASE + p, { redirect: 'manual', ...o, headers: { 'content-type': 'application/json', 'fly-client-ip': '7.7.7.7', ...(o.headers || {}) } });
async function start() {
  const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT, DATA_DIR: DATA, BASE_URL: 'https://yupfree.test', STRIPE_SECRET_KEY: '', TRASHNOTHING_API_KEY: '', EMAIL_PROVIDER: '', REWARDS: '' }, stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { try { if ((await fetch(BASE + '/health')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 250)); }
  return srv;
}
async function main() {
  let srv = await start();
  try {
    const h = await req('/');
    ok(h.headers.get('x-content-type-options') === 'nosniff', 'X-Content-Type-Options nosniff');
    ok(h.headers.get('x-frame-options') === 'SAMEORIGIN', 'X-Frame-Options SAMEORIGIN');
    ok(!!h.headers.get('referrer-policy'), 'Referrer-Policy set');
    ok(/max-age=/.test(h.headers.get('strict-transport-security') || ''), 'HSTS set when BASE_URL is https');
    ok(!h.headers.get('x-powered-by'), 'no X-Powered-By');
    const he = await req('/health'); ok(he.status === 200 && (await he.json()).ok === true, '/health returns ok');
    const w = await new Promise((res) => require('http').get({ host: 'localhost', port: PORT, path: '/pricing?x=1', headers: { host: 'www.yupfree.test' } }, (r) => { r.resume(); res(r); }));
    ok(w.statusCode === 301 && w.headers.location === 'https://yupfree.test/pricing?x=1', 'www redirects 301 to apex with path+query');
    const s = await req('/api/signup', { method: 'POST', body: JSON.stringify({ name: 'Hard Test', email: 'hard@example.com', password: 'password123', agreeTerms: true, agreeAge: true }) });
    const sc = s.headers.getSetCookie().find((c) => c.startsWith('fr_session='));
    ok(s.status === 200 && /; Secure/.test(sc) && /HttpOnly/.test(sc), 'session cookie is Secure + HttpOnly');
    let codes = [];
    for (let i = 0; i < 11; i++) codes.push((await req('/api/login', { method: 'POST', body: JSON.stringify({ email: 'hard@example.com', password: 'wrong-' + i }) })).status);
    ok(codes.slice(0, 10).every((c) => c === 401) && codes[10] === 429, `login locks after 10 failures per email (${codes.join(',')})`);
    const good = await req('/api/login', { method: 'POST', headers: { 'fly-client-ip': '8.8.8.8' }, body: JSON.stringify({ email: 'hard@example.com', password: 'password123' }) });
    ok(good.status === 429, 'correct password also refused while the email is locked');
    const r0 = await (await req('/api/search?loc=60614&radius=0&q=chair', { headers: { 'fly-client-ip': '6.6.6.6' } })).json();
    ok(r0.radius === 1, `radius=0 clamps to 1 (${r0.radius})`);
    const rb = await (await req('/api/search?loc=60614&radius=&q=chair', { headers: { 'fly-client-ip': '6.6.6.6' } })).json();
    ok(rb.radius === 10, `empty radius defaults to 10 (${rb.radius})`);
    // Search is unlimited and needs no cookie: 40 searches from one network all succeed in full, and no cookie is issued.
    let allFull = true, cookieSet = false;
    for (let i = 0; i < 40; i++) { const r = await req('/api/search?loc=60614&q=chair', { headers: { 'fly-client-ip': '5.5.5.5' } }); if (r.status !== 200) allFull = false; if (r.headers.getSetCookie().some((c) => c.startsWith('fr_anon='))) cookieSet = true; const j = await r.json(); if (j.limited || !j.usage?.unlimited) allFull = false; }
    ok(allFull, '40 consecutive anonymous searches all succeed with no limit');
    ok(!cookieSet, 'no fr_anon search-counting cookie is issued');
    // Abuse guard: a very fast burst from one network is eventually answered with 429 (generous, not a user-visible weekly cap).
    let got429 = false; for (let i = 0; i < 120; i++) { const r = await req('/api/search?loc=60614&q=chair', { headers: { 'fly-client-ip': '8.8.8.8' } }); if (r.status === 429) { got429 = true; break; } await r.arrayBuffer(); }
    ok(got429, 'per-network abuse limiter answers 429 on a very large burst');
    const other = await req('/api/search?loc=60614&q=chair', { headers: { 'fly-client-ip': '4.4.4.4' } });
    ok(other.status === 200, 'a different network is unaffected');
  } finally { srv.kill(); await new Promise((r) => setTimeout(r, 400)); try { fs.rmSync(DATA, { recursive: true, force: true }); } catch { /* temp dir cleanup race */ } }
  console.log(failed ? `\n${failed} hardening check(s) failed` : '\nAll hardening checks passed'); process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
