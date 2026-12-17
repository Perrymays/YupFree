// Intro emails: when a giver picks a requester, BOTH people get an introduction (item, names, photos,
// safety message + tips, city safe-exchange link, and each other's email). Provider-off is logged and marked.
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs'), os = require('os'), path = require('path');
const PERSON = require('./photo-fixture');
const tokens = require('../src/tokens');
const PORT = 3185, MOCK = 3186, BASE = `http://localhost:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'yf-intro-'));
let failed = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failed++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function client(ip) {
  const jar = {};
  const call = async (p, method = 'GET', body, raw) => {
    const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', 'fly-client-ip': ip, cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body ? JSON.stringify(body) : undefined });
    for (const c of r.headers.getSetCookie?.() || []) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }
    if (raw) return { status: r.status, type: r.headers.get('content-type'), buf: Buffer.from(await r.arrayBuffer()) };
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  return { call };
}
let n = 0;
async function newUser(name, ip) {
  const c = client(ip), email = `${name.toLowerCase().replace(/\W/g, '')}${++n}@example.com`;
  const r = await c.call('/api/signup', 'POST', { name, email, password: 'password123', confirmPassword: 'password123', agreeTerms: true, agreeAge: true });
  c.id = r.body.user.id; c.email = email;
  await c.call('/api/me/photo', 'POST', { photo: PERSON });
  return c;
}
const listingBody = (title, zip = '60614') => ({ title, description: 'Sturdy item in good shape, easy porch pickup any evening this week.', category: 'Furniture', zip, confirmFree: true, confirmSafe: true });
const waitSent = async (sent, n, ms = 2000) => { const t0 = Date.now(); while (sent.length < n && Date.now() - t0 < ms) await sleep(50); };

async function main() {
  const sent = []; let mode = 'ok';
  const mock = http.createServer((req, res) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => {
    if (mode === 'fail') { res.writeHead(500, { 'content-type': 'application/json' }); return res.end('{"message":"boom"}'); }
    sent.push({ auth: req.headers.authorization, body: JSON.parse(b) }); res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"id":"m"}');
  }); }).listen(MOCK);
  const envBase = { ...process.env, PORT, DATA_DIR: DATA, STRIPE_SECRET_KEY: '', REWARDS: '', TRASHNOTHING_API_KEY: '', DEMO_DATA: '', BASE_URL: 'https://yupfree.com' };
  const start = (extra) => { const logs = { text: '' }; const srv = spawn('node', ['server.js'], { env: { ...envBase, ...extra }, stdio: ['ignore', 'ignore', 'pipe'] }); srv.stderr.on('data', (d) => { logs.text += d; }); srv.logs = logs; return srv; };
  const waitUp = async () => { for (let i = 0; i < 40; i++) { try { if ((await fetch(BASE + '/health')).ok) return; } catch {} await sleep(250); } };
  const exFile = () => JSON.parse(fs.readFileSync(path.join(DATA, 'exchanges.json'), 'utf8'));

  let logs = ''; let srv = start({ EMAIL_PROVIDER: '', RESEND_API_KEY: '', EMAIL_FROM: '' }); srv.stderr.on('data', (d) => { logs += d; });
  try {
    await waitUp();
    const Giver = await newUser('Gia Giver', '10.8.0.1'), Taker = await newUser('Tom Taker', '10.8.0.2');
    let r = await Giver.call('/api/listings', 'POST', listingBody('Oak bookshelf')); const L = r.body.listing;
    r = await Taker.call(`/api/listings/${L.id}/request`, 'POST', { message: 'Saturday works' });
    ok(r.status === 200, 'request succeeds with the provider off');
    await sleep(300);
    ok(exFile()[0].listerEmail === 'off' && sent.length === 0, 'item-wanted email is marked off and nothing is sent');

    r = await Giver.call(`/api/listings/${L.id}/pickup`, 'POST', { requesterId: Taker.id });
    ok(r.status === 200, 'pick succeeds with the provider off');
    await sleep(400);
    const off = exFile().find((x) => x.listingId === L.id);
    ok(off.introEmail && off.introEmail.poster === 'off' && off.introEmail.requester === 'off', 'intro emails are marked off for both people');
    ok(sent.length === 0 && /\[intro\] email NOT sent/.test(logs + srv.logs.text), 'nothing sent; the skip is logged (no secrets)');

    // ---- Provider on ----
    srv.kill(); await sleep(400);
    sent.length = 0; logs = '';
    srv = start({ EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 'test-key-not-real', EMAIL_FROM: 'YupFree <hello@example.test>', RESEND_API_URL: `http://localhost:${MOCK}/emails`, MAILING_ADDRESS: '1 Test St, Testville TX 76000' });
    srv.stderr.on('data', (d) => { logs += d; }); await waitUp();

    const G2 = client('10.8.0.1'); await G2.call('/api/login', 'POST', { email: Giver.email, password: 'password123' });
    const T2 = client('10.8.0.2'); await T2.call('/api/login', 'POST', { email: Taker.email, password: 'password123' });
    r = await G2.call('/api/listings', 'POST', listingBody('Desk lamp')); const L2 = r.body.listing;
    await waitSent(sent, 0);
    sent.length = 0;
    await T2.call(`/api/listings/${L2.id}/request`, 'POST', { message: 'Sunday afternoon' });
    await waitSent(sent, 1);
    const wanted = sent.find((m) => /wants your free item/i.test(m.body.subject));
    ok(wanted && wanted.body.to[0] === Giver.email && !JSON.stringify(wanted.body).includes(Taker.email), 'item-wanted email still goes only to the giver and does not include the requester’s email');

    sent.length = 0;
    r = await G2.call(`/api/listings/${L2.id}/pickup`, 'POST', { requesterId: Taker.id });
    ok(r.status === 200, 'pick succeeds with the provider on');
    await waitSent(sent, 2);
    ok(sent.length === 2, `exactly two intro emails are sent (got ${sent.length})`);
    const toGiver = sent.find((m) => m.body.to[0] === Giver.email);
    const toTaker = sent.find((m) => m.body.to[0] === Taker.email);
    ok(toGiver && toTaker, 'one intro email goes to the giver and one to the requester');
    ok(/Arrange pickup of .*Desk lamp/.test(toGiver.body.subject) && toGiver.body.subject.includes('Tom T.'), 'giver subject names the item and the requester');
    ok(/Arrange pickup of .*Desk lamp/.test(toTaker.body.subject) && toTaker.body.subject.includes('Gia G.'), 'requester subject names the item and the giver');
    ok(toGiver.body.text.includes(Taker.email) && toGiver.body.html.includes(Taker.email), 'giver’s email includes the requester’s email address');
    ok(toTaker.body.text.includes(Giver.email) && toTaker.body.html.includes(Giver.email), 'requester’s email includes the giver’s email address');
    ok(!toGiver.body.text.includes(Giver.email) && !toTaker.body.text.includes(Taker.email), 'each body does not repeat the recipient’s own email (only the other person’s)');
    ok(/Tom T\./.test(toGiver.body.text) && /Gia G\./.test(toTaker.body.text), 'each email uses first name + last initial for the other person');
    ok(/Desk lamp/.test(toGiver.body.text) && /Desk lamp/.test(toTaker.body.text), 'both emails name the item');
    const SAFETY = /For your safety: know who you.re meeting/i;
    ok(SAFETY.test(toGiver.body.text) && SAFETY.test(toGiver.body.html) && SAFETY.test(toTaker.body.text), 'both emails include the safety heading');
    ok(/recognize each other at a public pickup spot/.test(toGiver.body.text) && /police/i.test(toGiver.body.text) && /friend/i.test(toGiver.body.text) && /home address/i.test(toGiver.body.text), 'body has the safety line and pickup tips');
    ok(toGiver.body.text.includes('https://yupfree.com/free-stuff/chicago-il#safe-pickups') && toTaker.body.text.includes('https://yupfree.com/free-stuff/chicago-il#safe-pickups'), 'both emails link to the Chicago safe-exchange section');
    ok(toGiver.body.text.includes('https://yupfree.com/safety') && toGiver.body.text.includes('https://yupfree.com/account'), 'body links to safety tips and the account page');
    ok(!/\d{3}[-.\s]\d{3}[-.\s]\d{4}/.test(JSON.stringify(toGiver.body)+JSON.stringify(toTaker.body)) && !/phone number/i.test(toGiver.body.text+toTaker.body.text), 'neither email includes a phone number');
    const gPhoto = /https:\/\/yupfree\.com(\/api\/photo-link\/[^\s"<]+)/.exec(toGiver.body.text);
    const tPhoto = /https:\/\/yupfree\.com(\/api\/photo-link\/[^\s"<]+)/.exec(toTaker.body.text);
    ok(gPhoto && tPhoto && gPhoto[1] !== tPhoto[1], 'each intro email has its own signed photo link');
    ok(gPhoto[1].startsWith('/api/photo-link/iphoto.'), 'intro photo links are the short-lived iphoto kind');
    const gImg = await (await fetch(BASE + gPhoto[1])).arrayBuffer();
    const tImg = await (await fetch(BASE + tPhoto[1])).arrayBuffer();
    ok(gImg.byteLength > 500 && tImg.byteLength > 500, 'both signed photo links serve a JPEG without logging in');
    const expired = tokens.makeExpiring('iphoto', `${Giver.id}_${Taker.id}`, -1000);
    ok((await fetch(BASE + '/api/photo-link/' + expired)).status === 404, 'an expired intro photo link is refused');
    ok((await fetch(BASE + gPhoto[1] + 'x')).status === 404, 'a forged intro photo link is refused');
    await sleep(300);
    const rec = exFile().find((x) => x.listingId === L2.id);
    ok(rec.introEmail && rec.introEmail.poster === 'sent' && rec.introEmail.requester === 'sent', 'both intro emails are marked sent');

    // Provider outage must not break the pick
    mode = 'fail'; sent.length = 0;
    const T3 = await newUser('Tina Taker', '10.8.0.3');
    const G3 = client('10.8.0.1'); await G3.call('/api/login', 'POST', { email: Giver.email, password: 'password123' });
    r = await G3.call('/api/listings', 'POST', listingBody('Garden bench')); const L3 = r.body.listing;
    const T3c = client('10.8.0.3'); await T3c.call('/api/login', 'POST', { email: T3.email, password: 'password123' });
    await T3c.call(`/api/listings/${L3.id}/request`, 'POST', {});
    r = await G3.call(`/api/listings/${L3.id}/pickup`, 'POST', { requesterId: T3.id });
    ok(r.status === 200, 'a provider outage does not fail the pick');
    await sleep(600);
    const failedRec = exFile().find((x) => x.listingId === L3.id);
    ok(failedRec.introEmail && failedRec.introEmail.poster === 'failed' && failedRec.introEmail.requester === 'failed' && /\[intro\] email failed/.test(logs + srv.logs.text), 'outage is logged and recorded as failed for both');

    // UI + privacy copy
    const js = await (await fetch(BASE + '/js/app.js')).text();
    ok(js.includes('EMAIL_SHARE_REQUEST') && js.includes('EMAIL_SHARE_PICK') && /shares your email addresses so you can arrange pickup/.test(js) && /only when you pick|only when you.re picked/.test(js), 'request and pick UI tell both sides their email is shared only when picked');
    const privacy = await (await fetch(BASE + '/privacy')).text();
    ok(/introduction/.test(privacy) && /only at that step/.test(privacy) && /email address/.test(privacy) && /do not share phone numbers/i.test(privacy), 'privacy page describes the pick-time email share');
  } finally { srv.kill(); mock.close(); }
  console.log(failed ? `\n${failed} FAILED` : '\nAll intro-email tests passed'); process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
