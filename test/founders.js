// Founder opt-in, the 100-person cap, and that non-opted-in names stay private.
// Also checks Looking for moderation and that a featured city listing is a real community post.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const PORT = 3188, BASE = `http://localhost:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'yf-founders-'));
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
let failed = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failed++; };

function client(ip) {
  const jar = {};
  const call = async (p, method = 'GET', body) => {
    const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', 'fly-client-ip': ip, cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body ? JSON.stringify(body) : undefined });
    for (const c of r.headers.getSetCookie?.() || []) { const [kv] = c.split(';'); const i = kv.indexOf('='); const v = kv.slice(i + 1); if (c.includes('Max-Age=0')) delete jar[kv.slice(0, i)]; else jar[kv.slice(0, i)] = v; }
    const text = await r.text();
    let json = {}; try { json = JSON.parse(text); } catch { json = { raw: text }; }
    return { status: r.status, body: json, text };
  };
  return { call };
}
let n = 0;
async function newUser(name, ip) {
  const c = client(ip);
  const r = await c.call('/api/signup', 'POST', { name, email: `${name.replace(/\W/g, '').toLowerCase()}${++n}${Date.now()}@example.com`, password: 'password123', agreeTerms: true, agreeAge: true });
  c.id = r.body.user.id; c.name = name;
  await c.call('/api/me/photo', 'POST', { photo: require('./photo-fixture') });
  return c;
}
const fields = (over = {}) => ({ title: 'Oak side table', description: 'Small oak table, porch pickup.', category: 'Furniture', condition: 'Good', zip: '60614', pickup: 'Porch pickup', confirmFree: true, confirmSafe: true, photo: PNG, ...over });

async function capUnitTest() {
  const capDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yf-founders-cap-'));
  const prev = process.env.DATA_DIR;
  process.env.DATA_DIR = capDir;
  const storePath = require.resolve('../src/store');
  const foundersPath = require.resolve('../src/founders');
  delete require.cache[storePath];
  delete require.cache[foundersPath];
  const founders = require('../src/founders');
  const users = [];
  for (let i = 1; i <= 101; i++) {
    const id = `user-${i}`;
    users.push({ id, name: `Pat Founder${i} Legalname` });
    const result = founders.recordListing({ id: `c-${i}`, userId: id, zip: '60614', lat: 41.92, lon: -87.65, postedAt: new Date(Date.now() + i * 1000).toISOString(), source: 'community' });
    if (i === 1) ok(result.eligible && result.ask, 'the first poster is eligible and can be asked to opt in');
    if (i === 100) ok(result.eligible && result.rank === 100, 'the 100th distinct poster still gets a founder spot');
    if (i === 101) ok(!result.eligible && result.full, 'the 101st distinct poster is not offered a founder spot');
  }
  const before = founders.publicList('chicago-il', users);
  ok(before.founders.length === 0 && before.invitation, 'with no opt-in, the public list shows the invitation and no names');
  ok(!JSON.stringify(before).includes('Legalname') && !JSON.stringify(before).includes('Pat Founder1'), 'non-opted-in names are not shown');
  founders.setOptIn({ user: users[0], slug: 'chicago-il', optIn: true });
  const after = founders.publicList('chicago-il', users);
  ok(after.founders.length === 1 && after.founders[0].name === 'Pat L.', 'an opted-in founder is shown by display name only');
  ok(!after.founders.some((f) => /Legalname|@|60614/.test(f.name)), 'the public founder name is not a legal name, email, or address');
  const hidden = founders.publicList('chicago-il', users);
  ok(!hidden.founders.some((f) => f.name.startsWith('Pat Founder2') || f.profileId === 'user-2'), 'a non-opted-in person is still hidden after someone else opts in');
  try { founders.setOptIn({ user: users[100], slug: 'chicago-il', optIn: true }); ok(false, 'the 101st person cannot opt in'); }
  catch (e) { ok(e.status === 403, 'the 101st person cannot opt in'); }
  if (prev === undefined) delete process.env.DATA_DIR; else process.env.DATA_DIR = prev;
  fs.rmSync(capDir, { recursive: true, force: true });
}

async function main() {
  await capUnitTest();
  const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT, DATA_DIR: DATA, STRIPE_SECRET_KEY: '', EMAIL_PROVIDER: '', REWARDS: '', TRASHNOTHING_API_KEY: '' }, stdio: 'ignore' });
  try {
    for (let i = 0; i < 40; i++) { try { if ((await fetch(BASE + '/health')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 250)); }
    const anon = client('9.9.8.1');
    const city = await anon.call('/free-stuff/chicago-il');
    ok(city.status === 200 && city.text.includes('Our proud founders'), 'Chicago city page has the Our proud founders button');
    ok(!/10 free searches/i.test(city.text), 'city page does not use old 10 free searches wording');
    const keller = await anon.call('/free-stuff/keller-tx');
    ok(keller.status === 200 && !keller.text.includes('Our proud founders'), 'a smaller non-major city page does not get the major-city founders button');

    const empty = await anon.call('/api/founders/chicago-il');
    ok(empty.status === 200 && empty.body.invitation && (empty.body.founders || []).length === 0, 'a city with no opted-in founders returns the invitation, not fake people');
    const emptyPage = await anon.call('/free-stuff/chicago-il/founders');
    ok(emptyPage.status === 200 && /Our proud founders in Chicago/.test(emptyPage.text), 'the Chicago founders page loads');

    const A = await newUser('Alex Hidden', '10.8.0.1');
    const B = await newUser('Blair Shown', '10.8.0.2');
    let r = await A.call('/api/listings', 'POST', fields({ title: 'Hidden founder lamp' }));
    ok(r.status === 200 && r.body.founderAsk && /Want to be named a YupFree founder/.test(r.body.founderAsk.question), 'first listing asks the founder opt-in question');
    r = await B.call('/api/listings', 'POST', fields({ title: 'Shown founder chair' }));
    ok(r.status === 200 && r.body.founderAsk, 'second distinct poster is also asked');

    let list = await anon.call('/api/founders/chicago-il');
    const blob = JSON.stringify(list.body);
    ok((list.body.founders || []).length === 0, 'posted names stay hidden until opt-in');
    ok(!/Alex Hidden|Blair Shown|Alex H\.|Blair S\./.test(blob), 'non-opted-in display names are not in the public founders payload');
    ok(!/@example\.com/.test(blob) && !/10\.8\.0/.test(blob), 'founders payload has no emails or IPs');

    r = await B.call('/api/founders/opt-in', 'POST', { slug: 'chicago-il', optIn: true });
    ok(r.status === 200 && r.body.optedIn, 'a founder can opt in');
    list = await anon.call('/api/founders/chicago-il');
    ok(list.body.founders.length === 1 && list.body.founders[0].name === 'Blair S.', 'only the opted-in display name is public');
    ok(!JSON.stringify(list.body).includes('Alex'), 'the non-opted-in person is still not named');
    ok(!JSON.stringify(list.body).includes('Blair Shown'), 'the full account name is not published');

    const profileHidden = await anon.call(`/api/users/${A.id}/profile`);
    ok(profileHidden.body.founder === false, 'non-opted-in profile has no founder badge');
    const profileShown = await anon.call(`/api/users/${B.id}/profile`);
    ok(profileShown.body.founder === true, 'opted-in profile has a founder badge');
    const search = await anon.call('/api/search?loc=60614&radius=10&q=founder');
    const hit = (search.body.results || []).find((x) => /Shown founder chair/.test(x.title));
    ok(hit && hit.poster && hit.poster.founder === true && hit.poster.name === 'Blair S.', 'opted-in founder badge appears on the listing with display name only');
    const hiddenHit = (search.body.results || []).find((x) => /Hidden founder lamp/.test(x.title));
    ok(hiddenHit && hiddenHit.poster && hiddenHit.poster.founder === false, 'non-opted-in listing has no founder badge');

    const featured = await anon.call('/api/city-featured?slug=chicago-il');
    ok(featured.body.listing && featured.body.listing.title && !/sample|fake|countdown/i.test(JSON.stringify(featured.body)), 'featured city listing is a real community post with no fake urgency');

    r = await anon.call('/api/looking', 'POST', { slug: 'chicago-il', item: 'twin bed' });
    ok(r.status === 401, 'Looking for posts require login');
    r = await A.call('/api/looking', 'POST', { slug: 'chicago-il', item: 'twin bed frame', note: 'Need it this weekend' });
    ok(r.status === 200 && r.body.request && r.body.request.item === 'twin bed frame' && !r.body.request.email, 'a neighbor can post what they are looking for');
    r = await A.call('/api/looking', 'POST', { slug: 'chicago-il', item: 'call me 312-555-0199' });
    ok(r.status === 400, 'Looking for posts reject phone numbers');
    r = await A.call('/api/looking', 'POST', { slug: 'chicago-il', item: 'BUY FOLLOWERS NOW HTTP://SPAM.TEST' });
    ok(r.status === 400, 'Looking for posts reject obvious spam');
    const board = await anon.call('/api/looking?slug=chicago-il');
    ok((board.body.requests || []).some((x) => x.item === 'twin bed frame') && !JSON.stringify(board.body).includes('@example.com'), 'the public Looking for board shows the item and no email');

    const postPage = await anon.call('/post');
    ok(/One photo/.test(postPage.text) && /confirmSafe/.test(postPage.text) && /confirmFree/.test(postPage.text), 'faster post form still keeps the required safety checks');
    const price = await anon.call('/api/config');
    ok(price.body.priceCents === 299, 'Premium pricing is unchanged');
  } finally {
    try { srv.kill('SIGTERM'); } catch {}
    await new Promise((r) => setTimeout(r, 400));
    fs.rmSync(DATA, { recursive: true, force: true });
  }
  console.log(failed ? `${failed} FAILED` : 'all founder/growth tests passed');
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
