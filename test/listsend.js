// Email list ON: double opt-in confirmation is sent right away (mock Resend), one-click unsubscribe works,
// the CAN-SPAM footer carries MAILING_ADDRESS, resubmitting doesn't spam, and nothing goes to unconfirmed/legacy "hold" entries.
const { spawn } = require('child_process'); const http = require('http'); const fs = require('fs'), os = require('os'), path = require('path');
const PORT = 3191, MOCK = 3192, BASE = `http://localhost:${PORT}`, ADDR = '1 Test St, Testville TX 76000';
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'yf-listsend-'));
let failed = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failed++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sent = [];
const mock = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => { try { sent.push(JSON.parse(b)); } catch {} res.setHeader('content-type', 'application/json'); res.end('{"id":"m1"}'); }); });
const post = (p, body, ip = '10.9.0.1') => fetch(BASE + p, { method: 'POST', headers: { 'content-type': 'application/json', 'fly-client-ip': ip }, body: JSON.stringify(body) });
const read = () => JSON.parse(fs.readFileSync(path.join(DATA, 'email-list.json'), 'utf8'));
(async () => {
  await new Promise((r) => mock.listen(MOCK, r));
  fs.writeFileSync(path.join(DATA, 'email-list.json'), JSON.stringify([{ id: 'e-legacy', email: 'legacy@example.com', status: 'pending', hold: true, consentAt: new Date().toISOString(), events: [] }]));
  const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT, DATA_DIR: DATA, STRIPE_SECRET_KEY: '', TRASHNOTHING_API_KEY: '', DEMO_DATA: '', EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 'test-key-not-real', EMAIL_FROM: 'YupFree <hello@example.test>', RESEND_API_URL: `http://localhost:${MOCK}/emails`, MAILING_ADDRESS: ADDR, EMAIL_LIST_CONFIRMATIONS: 'on' }, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    for (let i = 0; i < 50; i++) { try { if ((await fetch(BASE + '/api/me')).ok) break; } catch {} await sleep(200); }
    ok((await post('/api/email-list', { email: 'new@example.com', consent: false })).status === 400, 'no consent -> rejected, nothing sent');
    ok(sent.length === 0, 'nothing sent without consent');
    const r = await post('/api/email-list', { email: 'New@Example.com', consent: true, source: 'footer' }); await sleep(600);
    ok(r.status === 200 && sent.length === 1, 'opt-in sends exactly one confirmation email immediately');
    const m = sent[0] || {};
    ok(m.to && m.to[0] === 'new@example.com' && /Confirm/i.test(m.subject), 'confirmation goes to the opt-in address');
    ok((m.text || '').includes(ADDR) && (m.html || '').includes(ADDR), 'CAN-SPAM footer has the mailing address (text and html)');
    const unsub = /<([^>]+\/unsubscribe\?t=[^>]+)>/.exec(m.headers && m.headers['List-Unsubscribe'] || '');
    ok(unsub && m.headers['List-Unsubscribe-Post'] === 'List-Unsubscribe=One-Click' && (m.text || '').includes('/unsubscribe?t='), 'List-Unsubscribe + one-click header and an unsubscribe link in the body');
    await post('/api/email-list', { email: 'new@example.com', consent: true }); await post('/api/email-list', { email: 'new@example.com', consent: true }); await sleep(400);
    ok(sent.length === 1, 're-submitting the form does not send more confirmations');
    ok(read().find((e) => e.email === 'legacy@example.com' && !e.confirmationSentAt) && !sent.some((x) => x.to[0] === 'legacy@example.com'), 'held/legacy entries are never emailed');
    const confirmUrl = /https?:\/\/[^\s"<]+confirm-email\?t=[^\s"<]+/.exec(m.text || '');
    ok(confirmUrl, 'confirmation email has a confirm link');
    const cu = confirmUrl[0].replace(/^https?:\/\/[^/]+/, BASE);
    ok((await fetch(cu)).status === 200 && read().find((e) => e.email === 'new@example.com').status === 'subscribed', 'clicking the link confirms (status subscribed)');
    const uu = unsub[1].replace(/^https?:\/\/[^/]+/, BASE);
    const ur = await fetch(uu, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' });
    ok(ur.status === 200 && read().find((e) => e.email === 'new@example.com').status === 'unsubscribed', 'one-click POST unsubscribe works without login');
    await post('/api/email-list', { email: 'new@example.com', consent: true }); await sleep(500);
    ok(sent.length === 2, 'someone who unsubscribed and re-opts-in gets a fresh confirmation (explicit new consent)');
    ok((await fetch(BASE + '/unsubscribe?t=bad')).status === 400, 'bad unsubscribe token is rejected');
  } finally { srv.kill(); mock.close(); }
  console.log(failed ? `${failed} FAILED` : 'all list-send tests passed'); process.exit(failed ? 1 : 0);
})();
