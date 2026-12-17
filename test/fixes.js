// Nov 27 fixes: "item wanted" email to the lister (mock Resend), confirm-password, YupFree-first search order,
// and "No location found" validation. Starts its own server + a mock Resend API on throwaway ports/data.
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs'), os = require('os'), path = require('path');
const PORT = 3171, MOCK = 3172, BASE = `http://localhost:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'yf-fixes-'));
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const NO_LOC = 'No location found. Enter a city, state, or ZIP code.';
let failed = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failed++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function client(ip) {
  const jar = {};
  const call = async (p, method = 'GET', body) => {
    const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', 'fly-client-ip': ip, cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body ? JSON.stringify(body) : undefined });
    for (const c of r.headers.getSetCookie?.() || []) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  return { call };
}
let n = 0;
async function newUser(name, ip, over = {}) {
  const c = client(ip), email = `${name.toLowerCase().replace(/\W/g, '')}${++n}@example.com`;
  const r = await c.call('/api/signup', 'POST', { name, email, password: 'password123', confirmPassword: 'password123', agreeTerms: true, agreeAge: true, ...over });
  c.id = r.body.user && r.body.user.id; c.email = email; c.status = r.status; if (c.status === 200 && !over.noPhoto) await c.call('/api/me/photo', 'POST', { photo: require('./photo-fixture') }); return c;
}

async function main() {
  // Mock Resend: records every message; set `mode` to 'fail' to simulate a provider outage.
  const sent = []; let mode = 'ok';
  const mock = http.createServer((req, res) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => {
    if (mode === 'fail') { res.writeHead(500, { 'content-type': 'application/json' }); return res.end('{"message":"boom"}'); }
    sent.push({ auth: req.headers.authorization, body: JSON.parse(b) }); res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"id":"mock-1"}'); }); }).listen(MOCK);
  const env = { ...process.env, PORT, DATA_DIR: DATA, STRIPE_SECRET_KEY: '', REWARDS: '', TRASHNOTHING_API_KEY: '', DEMO_DATA: 'on', BASE_URL: 'https://yupfree.com' };
  const start = (extra) => spawn('node', ['server.js'], { env: { ...env, ...extra }, stdio: ['ignore', 'ignore', 'pipe'] });
  const waitUp = async () => { for (let i = 0; i < 40; i++) { try { if ((await fetch(BASE + '/health')).ok) return; } catch {} await sleep(250); } };
  let logs = ''; let srv = start({ EMAIL_PROVIDER: '', RESEND_API_KEY: '', EMAIL_FROM: '' }); srv.stderr.on('data', (d) => { logs += d; });
  try {
    await waitUp();
    // ---- Location validation ----
    const anon = client('9.9.9.1');
    let r = await anon.call('/api/search?loc=couch&q=couch');
    ok(r.status === 400 && r.body.error === NO_LOC, 'search with "couch" as the location is a 400 with the No location found message');
    for (const bad of ['asdf', 'sofa', 'dresser', '99999', '12', '<script>', 'Nowhereville, ZZ']) { r = await anon.call('/api/location?loc=' + encodeURIComponent(bad)); ok(r.status === 400 && r.body.error === NO_LOC, `/api/location rejects "${bad}"`); }
    for (const good of ['Denver, CO', '60614', 'Keller', 'Couch, MO', 'denver colorado']) { r = await anon.call('/api/location?loc=' + encodeURIComponent(good)); ok(r.status === 200 && r.body.location, `/api/location accepts "${good}"`); }
    for (let i = 0; i < 12; i++) await anon.call('/api/search?loc=couch');
    r = await anon.call('/api/search?loc=60614&radius=10');
    ok(r.status === 200 && r.body.usage.unlimited === true && !r.body.limited, 'search stays unlimited after bad-location requests');

    // ---- Sign-up: confirm password ----
    const bad = await newUser('Mismatch Mia', '10.9.0.1', { confirmPassword: 'password124' });
    ok(bad.status === 400, 'signup with non-matching confirm password is refused (400)');
    r = await client('10.9.0.2').call('/api/signup', 'POST', { name: 'Mia', email: 'mia-mm@example.com', password: 'password123', confirmPassword: 'nope', agreeTerms: true, agreeAge: true });
    ok(/passwords don.t match/i.test(r.body.error) && r.body.field === 'confirmPassword', 'mismatch error is clear and names the confirmPassword field');
    r = await client('10.9.0.2').call('/api/login', 'POST', { email: 'mia-mm@example.com', password: 'password123' });
    ok(r.status === 401, 'refused signup created no account');
    const Lister = await newUser('Larry Lister', '10.9.1.1'), Wanter = await newUser('Wendy Wanter', '10.9.1.2'), Wanter2 = await newUser('Walt Wanter', '10.9.1.3');
    ok(Lister.status === 200 && Wanter.status === 200, 'signup with matching confirm password works');

    // ---- Search order: YupFree listings first ----
    const DESC = 'Sturdy oak bookshelf with five shelves in a nice gray finish, easy porch pickup any evening.';
    r = await Lister.call('/api/listings', 'POST', { title: 'Oak bookshelf', description: DESC, category: 'Furniture', zip: '60187', confirmFree: true, confirmSafe: true, photo: PNG });
    const L = r.body.listing; ok(r.status === 200 && L, 'listing posted (Wheaton, a bit farther out than the sample items)');
    r = await anon.call('/api/search?loc=60614&radius=50');
    const own = r.body.results.findIndex((x) => x.source === 'community'), firstOther = r.body.results.findIndex((x) => x.source !== 'community');
    ok(r.body.results.length > 1 && own === 0 && firstOther > 0, 'a YupFree listing is ranked before all other-source results even though they are closer');
    ok(r.body.results.slice(0, own + 1).every((x) => x.source === 'community'), 'every YupFree listing precedes every other result');

    // ---- Item wanted email: provider NOT configured -> request still works, nothing sent, logged, recorded 'off' ----
    r = await Wanter.call(`/api/listings/${L.id}/request`, 'POST', { message: 'I can come Saturday morning' });
    ok(r.status === 200, 'request works with the email provider off');
    await sleep(300);
    const exFile = () => JSON.parse(fs.readFileSync(path.join(DATA, 'exchanges.json'), 'utf8'));
    ok(exFile()[0].listerEmail === 'off' && sent.length === 0, 'no email provider: nothing sent and the request is marked listerEmail=off');
    ok(/\[item-wanted\] email NOT sent/.test(logs) && !/RESEND/.test(logs), 'the skip is logged (without secrets)');

    // ---- Provider configured (mock Resend) ----
    srv.kill(); await sleep(500);
    srv = start({ EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 'test-key-not-real', EMAIL_FROM: 'YupFree <hello@example.test>', RESEND_API_URL: `http://localhost:${MOCK}/emails`, MAILING_ADDRESS: '1 Test St, Testville TX 76000' });
    srv.stderr.on('data', (d) => { logs += d; }); await waitUp();
    const L2 = client('10.9.1.1'); await L2.call('/api/login', 'POST', { email: Lister.email, password: 'password123' });
    const W = client('10.9.1.3'); await W.call('/api/login', 'POST', { email: Wanter2.email, password: 'password123' });
    r = await W.call(`/api/listings/${L.id}/request`, 'POST', { message: 'Can pick up after 5pm' });
    ok(r.status === 200, 'request succeeds with the provider on');
    for (let i = 0; i < 20 && !sent.length; i++) await sleep(100);
    const m = sent[0] && sent[0].body;
    ok(m && m.to[0] === Lister.email, 'the email goes to the LISTER');
    ok(m && /wants your free item/i.test(m.subject) && m.subject.includes('Oak bookshelf'), 'subject says the item is wanted');
    ok(m && /Walt W\./.test(m.text) && /Can pick up after 5pm/.test(m.text), 'body names the requester (first name + initial) and shows their note');
    ok(m && !m.text.includes(Wanter2.email) && !m.html.includes(Wanter2.email) && !JSON.stringify(m).includes(Wanter2.email), "the requester's email address is NOT in the message");
    ok(m && /public|police/i.test(m.text) && /friend/i.test(m.text) && /home address/i.test(m.text), 'body has the safety tips (public place, friend, home address)');
    ok(m && m.text.includes('https://yupfree.com/safety') && m.text.includes('https://yupfree.com/account'), 'body links to safety tips and the lister’s account');
    ok(sent[0].auth === 'Bearer test-key-not-real', 'API key is read from the environment');
    await sleep(300);
    ok(exFile().find((x) => x.requesterId === Wanter2.id).listerEmail === 'sent', 'request is marked listerEmail=sent');
    // Chicago listing -> safe-exchange link
    r = await Lister.call('/api/listings', 'POST', { title: 'Desk lamp', description: 'Works great, brass finish, bulb included, porch pickup easy any evening.', category: 'Furniture', zip: '60614', confirmFree: true, confirmSafe: true, photo: PNG });
    const C = r.body.listing; sent.length = 0;
    r = await W.call(`/api/listings/${C.id}/request`, 'POST', {});
    for (let i = 0; i < 20 && !sent.length; i++) await sleep(100);
    ok(sent[0] && sent[0].body.text.includes('https://yupfree.com/free-stuff/chicago-il#safe-pickups'), 'Chicago listing email links to the Chicago safe-exchange section');
    // Provider outage must not break the request
    mode = 'fail';
    r = await Lister.call('/api/listings', 'POST', { title: 'Garden bench', description: 'Wooden garden bench, a little weathered but solid, porch pickup easy any evening.', category: 'Furniture', zip: '60614', confirmFree: true, confirmSafe: true, photo: PNG });
    const G = r.body.listing; r = await W.call(`/api/listings/${G.id}/request`, 'POST', {});
    ok(r.status === 200, 'a provider outage does not fail the request');
    await sleep(500);
    ok(exFile().find((x) => x.listingId === G.id).listerEmail === 'failed' && /\[item-wanted\] email failed/.test(logs), 'outage is logged and recorded as listerEmail=failed');
    // The safe-pickups anchor exists on the city page
    const page = await (await fetch(BASE + '/free-stuff/chicago-il')).text();
    ok(page.includes('id="safe-pickups"'), 'city guide has the #safe-pickups anchor');
    // Static pages
    const su = await (await fetch(BASE + '/signup')).text();
    ok(/id="password2"[^>]*type="password"|type="password"[^>]*id="password2"/.test(su) && /Re-enter password/.test(su), 'signup page has the Re-enter password field');
    const appjs = await (await fetch(BASE + '/js/app.js')).text();
    ok(/pw-toggle/.test(appjs) && /btn\.type = 'button'/.test(appjs) && /aria-label/.test(appjs), 'show/hide password toggle is a type=button with an aria-label');
    const search = await (await fetch(BASE + '/search')).text();
    const market = await (await fetch(BASE + '/js/market.js')).text();
    const sideAt = search.indexOf('id="mkSide"'), mainAt = search.indexOf('class="mk-main"'), dlAt = search.indexOf('id="dlSide"'), yfAt = search.indexOf('id="yfResults"'), otAt = search.indexOf('id="results"');
    ok(sideAt >= 0 && dlAt > sideAt && dlAt < mainAt && mainAt < yfAt && yfAt < otAt, 'marketplace layout: left sidebar (with the other-places links) first, then the grid with On YupFree before partner cards');
    ok(market.includes('yupfreeBlock') && market.includes('partnerBlocks') && /From Trash Nothing/.test(market), 'partner listings get a From Trash Nothing section and render with YupFree cards');
    ok(/id="radius"/.test(search) && /id="loc"/.test(search) && /We searched everywhere for free items near/.test(search) && /id="mkCats"/.test(search) && /id="mkPost"/.test(search), 'sidebar has the "We searched everywhere" heading, location, radius, categories and the post button');
    const trio = market.match(/class="empty-actions">([\s\S]*?)<\/div>/);
    ok(trio && /Be the first to post a free item in your area/.test(trio[1]) && /Alert me when it.s free/.test(trio[1]) && /Save this search/.test(trio[1]) && !/Invite neighbors/.test(trio[1]), 'the empty-state row has the three actions Michael asked for (invite is separate)');
    const css = await (await fetch(BASE + '/css/styles.css')).text();
    ok(/\.empty-actions\{[^}]*grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/.test(css) && /@media \(max-width:480px\)\{\.empty-actions\{grid-template-columns:1fr\}\}/.test(css), 'empty-actions is a 3-column equal-width grid that stacks below 480px');
    ok(/\.empty-actions \.btn\{[^}]*white-space:normal/.test(css) && /\.empty-actions \.btn\{[^}]*height:100%/.test(css), 'empty-state buttons share equal height and wrap their labels');
    ok(/We.ll even alert you when the free item you want becomes available/.test(search) && /Alert me when it.s free/.test(search), 'search page shows the Alert-me button and the caption line');
  } finally { srv.kill(); mock.close(); }
  console.log(failed ? `\n${failed} FAILED` : '\nAll fixes tests passed'); process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
