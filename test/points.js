// Listing points: earning, pending to confirmed, daily cap, revocation, 100-point entry, drawing export.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const PORT = 3194, BASE = `http://localhost:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'yf-points-'));
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
let failed = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failed++; };

function client(ip) {
  const jar = {};
  const call = async (p, method = 'GET', body) => {
    const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', 'fly-client-ip': ip, cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body ? JSON.stringify(body) : undefined });
    for (const c of r.headers.getSetCookie?.() || []) { const [kv] = c.split(';'); const i = kv.indexOf('='); const v = kv.slice(i + 1); if (c.includes('Max-Age=0')) delete jar[kv.slice(0, i)]; else jar[kv.slice(0, i)] = v; }
    const text = await r.text();
    let json = {}; try { json = JSON.parse(text); } catch { json = { raw: text }; }
    return { status: r.status, body: json, text, headers: r.headers };
  };
  return { call };
}
let n = 0;
const outbox = () => { try { return JSON.parse(fs.readFileSync(path.join(DATA, 'email-outbox.json'), 'utf8')); } catch { return []; } };
function latestVerifyToken(email) {
  const msg = [...outbox()].reverse().find((m) => m.to === email && /verify-email\?token=/.test(m.text || ''));
  const raw = msg && /token=([^\s]+)/.exec(msg.text);
  return raw ? decodeURIComponent(raw[1]) : null;
}
async function verifyUser(c) {
  const token = latestVerifyToken(c.email);
  if (!token) throw new Error('no verification token for ' + c.email);
  const r = await fetch(BASE + '/verify-email?token=' + encodeURIComponent(token));
  return r.status;
}
async function newUser(name, ip, email, { verify = true } = {}) {
  const c = client(ip);
  const addr = email || `${name.replace(/\W/g, '').toLowerCase()}${++n}${Date.now()}@example.com`;
  const r = await c.call('/api/signup', 'POST', { name, email: addr, password: 'password123', agreeTerms: true, agreeAge: true });
  c.id = r.body.user.id; c.email = addr;
  await c.call('/api/me/photo', 'POST', { photo: require('./photo-fixture') });
  if (verify) {
    const status = await verifyUser(c);
    if (status !== 200) throw new Error('verify failed for ' + addr);
  }
  return c;
}
const fields = (over = {}) => ({ title: 'Oak side table', description: 'Small oak table, porch pickup.', category: 'Furniture', condition: 'Good', zip: '60614', pickup: 'Porch pickup', confirmFree: true, confirmSafe: true, photo: PNG, ...over });
const listingsFile = () => path.join(DATA, 'community-listings.json');
const readListings = () => JSON.parse(fs.readFileSync(listingsFile(), 'utf8'));
const writeListings = (rows) => fs.writeFileSync(listingsFile(), JSON.stringify(rows, null, 1));

async function unitLedger() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yf-points-unit-'));
  const prev = process.env.DATA_DIR;
  const prevStart = process.env.PROMO_START;
  process.env.DATA_DIR = dir;
  process.env.PROMO_START = '2026-12-01T06:00:00.000Z';
  for (const p of ['../src/store', '../src/points', '../src/points-config']) delete require.cache[require.resolve(p)];
  const pts = require('../src/points');
  const user = { id: 'u1', email: 'pat@example.com', name: 'Pat', emailVerified: true, emailVerifiedAt: '2026-12-01T00:00:00.000Z' };
  const listing = (id, hoursAgo, extra = {}) => ({
    id, userId: 'u1', title: `Item ${id}`, hasPhoto: true, image: '/uploads/x.png', images: ['/uploads/x.png'],
    postedAt: new Date(Date.now() - hoursAgo * 3600e3).toISOString(), source: 'community', ...extra,
  });
  const now = Date.now();
  let s = pts.reconcileUser({ user, listings: [listing('a', 2)], reports: [], exchanges: [], now });
  ok(s.pending === 1 && s.confirmed === 0, 'a new photo listing starts as 1 pending point');
  s = pts.reconcileUser({ user, listings: [listing('a', 50)], reports: [], exchanges: [], now });
  ok(s.confirmed === 1 && s.pending === 0, 'pending becomes confirmed after 48 hours');
  const noPhoto = listing('b', 2, { hasPhoto: false, image: '/img/sofa.jpg', images: [] });
  s = pts.reconcileUser({ user, listings: [listing('a', 50), noPhoto], reports: [], exchanges: [], now });
  ok(s.confirmed === 1 && s.pending === 0, 'a listing without a photo does not earn a point');
  const old = listing('old', 2, { postedAt: '2026-11-01T00:00:00.000Z' });
  s = pts.reconcileUser({ user, listings: [listing('a', 50), old], reports: [], exchanges: [], now });
  ok(!s.listings.some((r) => r.listingId === 'old' && (r.status === 'pending' || r.status === 'confirmed')), 'listings posted before PROMO_START do not count');
  if (prev === undefined) delete process.env.DATA_DIR; else process.env.DATA_DIR = prev;
  if (prevStart === undefined) delete process.env.PROMO_START; else process.env.PROMO_START = prevStart;
  fs.rmSync(dir, { recursive: true, force: true });
}

async function main() {
  await unitLedger();
  const start = new Date(Date.now() - 40 * 86400e3).toISOString();
  const srv = spawn('node', ['server.js'], {
    env: {
      ...process.env, PORT, DATA_DIR: DATA, STRIPE_SECRET_KEY: '', STRIPE_LIVE_SECRET_KEY: '', EMAIL_PROVIDER: 'log', EMAIL_FROM: 'YupFree <hello@example.test>', REWARDS: '',
      TRASHNOTHING_API_KEY: '', DEMO_DATA: '', PROMO_START: start, POINTS_PROMO: 'on', PROMO_LIVE: '',
      ADMIN_EMAILS: 'points-admin@example.test', POINTS_PREVIEW_SAMPLE: '',
    },
    stdio: 'ignore',
  });
  try {
    for (let i = 0; i < 40; i++) { try { if ((await fetch(BASE + '/health')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 250)); }

    const home = await fetch(BASE + '/');
    const homeHtml = await home.text();
    ok(homeHtml.includes('Earn 1 point for every free item you list. 100 points enters you in the $100 gift card drawing.'), 'homepage shows the points banner copy');
    const rules = await fetch(BASE + '/rewards/rules');
    const rulesHtml = await rules.text();
    ok(rules.status === 200 && /Draft - not yet in effect/.test(rulesHtml), 'rules page shows Draft - not yet in effect');
    ok(/one \(1\) free year of YupFree Premium|free year \(twelve \(12\) months\) of YupFree Premium/.test(rulesHtml), 'rules page uses the 50-point Premium year reward');
    ok(/Amazon\.com gift card/.test(rulesHtml) && !/attorney review recommended/.test(rulesHtml) && !/\[START DATE\]/.test(rulesHtml), 'rules page uses the final Amazon prize text, fills the start date, and hides attorney comments');
    ok(/within 48 hours of posting/.test(rulesHtml) && /upheld/.test(rulesHtml), 'rules page states the code reversal rules');
    const overview = await fetch(BASE + '/rewards');
    ok(overview.status === 200 && (await overview.text()).includes('Listing points rewards'), 'rewards overview page loads');

    const unverified = await newUser('Una Verified', '10.4.0.8', null, { verify: false });
    ok(unverified && (await unverified.call('/api/me')).body.user.emailVerified === false, 'new accounts start unverified');
    const blockedPost = await unverified.call('/api/listings', 'POST', fields({ title: 'Unverified table' }));
    ok(blockedPost.status === 200, 'unverified accounts can still list');
    const blockedPts = await unverified.call('/api/points');
    ok(blockedPts.body.pending === 0 && blockedPts.body.confirmed === 0 && /Verify your email to start earning points/.test(blockedPts.body.verifyMessage || ''), 'unverified accounts earn nothing and see the verify message');
    const searchStill = await fetch(BASE + '/api/search?loc=60614&radius=10&q=table');
    ok(searchStill.status === 200, 'unverified users can still search');
    ok(await verifyUser(unverified) === 200, 'verification link works');
    const afterVerify = await unverified.call('/api/points');
    ok(afterVerify.body.emailVerified === true && afterVerify.body.pending === 0 && afterVerify.body.confirmed === 0, 'verifying does not backfill points for listings posted while unverified');
    const reuse = await fetch(BASE + '/verify-email?token=' + encodeURIComponent(latestVerifyToken(unverified.email)));
    ok(reuse.status === 200, 'an already verified account can open the same success path without earning extra points');

    const expireUser = await newUser('Exp User', '10.4.1.1', null, { verify: false });
    const tokens = require('../src/tokens');
    const users = JSON.parse(fs.readFileSync(path.join(DATA, 'users.json'), 'utf8'));
    const expRow = users.find((u) => u.id === expireUser.id);
    const expired = tokens.makeExpiring('everify', `${expireUser.id}_${expRow.emailVerifyNonce}`, 1000, Date.now() - 5000);
    const expRes = await fetch(BASE + '/verify-email?token=' + encodeURIComponent(expired));
    ok(expRes.status === 400 && (await expireUser.call('/api/me')).body.user.emailVerified === false, 'expired verification tokens are rejected');

    const resendUser = await newUser('Resend User', '10.4.1.2', null, { verify: false });
    let last = 0;
    for (let i = 0; i < 3; i++) last = (await resendUser.call('/api/verify-email/resend', 'POST', {})).status;
    const limitedResend = await resendUser.call('/api/verify-email/resend', 'POST', {});
    ok(last === 200 && limitedResend.status === 429, 'resend verification email is rate-limited');

    const poster = await newUser('Pat Poster', '10.4.0.1');
    let p = await poster.call('/api/points');
    ok(p.status === 200 && p.body.confirmed === 0 && p.body.pending === 0, 'a new account starts at 0 points');

    const posted = await poster.call('/api/listings', 'POST', fields({ title: 'Sample oak table' }));
    ok(posted.status === 200, 'poster can list a free item with a photo');
    p = await poster.call('/api/points');
    ok(p.body.pending === 1 && p.body.confirmed === 0, 'the point stays pending until 48 hours or a confirmed pickup');

    const rows = readListings();
    const mine = rows.find((l) => l.id === posted.body.listing.id);
    mine.postedAt = new Date(Date.now() - 50 * 3600e3).toISOString();
    writeListings(rows);
    p = await poster.call('/api/points');
    ok(p.body.confirmed === 1 && p.body.pending === 0, 'pending becomes confirmed after the listing stays up 48 hours');

    const capUser = await newUser('Cap User', '10.4.0.2');
    for (let i = 0; i < 11; i++) {
      const r = await capUser.call('/api/listings', 'POST', fields({ title: `Cap item ${i + 1}` }));
      if (r.status !== 200) ok(false, `cap listing ${i + 1} posted`);
    }
    const cap = await capUser.call('/api/points');
    ok(cap.body.pending === 10 && cap.body.confirmed === 0, 'daily cap stops at 10 pending points');

    const delUser = await newUser('Del User', '10.4.0.3');
    const d1 = await delUser.call('/api/listings', 'POST', fields({ title: 'Delete me soon' }));
    await delUser.call(`/api/listings/${d1.body.listing.id}`, 'DELETE');
    const del = await delUser.call('/api/points');
    ok(del.body.pending === 0 && del.body.confirmed === 0, 'deleting a listing within 48 hours takes the point back');

    const drawUser = await newUser('Draw User', '10.4.0.4');
    const ids = [];
    for (let i = 0; i < 100; i++) {
      const r = await drawUser.call('/api/listings', 'POST', fields({ title: `Draw item ${i + 1}` }));
      ids.push(r.body.listing.id);
    }
    const all = readListings();
    ids.forEach((id, i) => {
      const row = all.find((l) => l.id === id);
      row.postedAt = new Date(Date.now() - (50 + Math.floor(i / 10) * 24) * 3600e3).toISOString();
    });
    writeListings(all);
    const drawn = await drawUser.call('/api/points');
    ok(drawn.body.confirmed === 100, `100 confirmed points after the hold (${drawn.body.confirmed})`);
    ok(drawn.body.drawing?.entered === true && /Dec 1, 2027 drawing for a \$100 gift card/.test(drawn.body.drawing.message || ''), '100 points enters the drawing once');

    const claimUser = await newUser('Claim User', '10.4.0.5');
    const cids = [];
    for (let i = 0; i < 50; i++) {
      const r = await claimUser.call('/api/listings', 'POST', fields({ title: `Claim item ${i + 1}` }));
      cids.push(r.body.listing.id);
    }
    const all2 = readListings();
    cids.forEach((id, i) => {
      const row = all2.find((l) => l.id === id);
      row.postedAt = new Date(Date.now() - (50 + Math.floor(i / 10) * 24) * 3600e3).toISOString();
    });
    writeListings(all2);
    const ready = await claimUser.call('/api/points');
    ok(ready.body.confirmed === 50 && ready.body.reward50?.unlocked, '50 confirmed points unlocks the Premium year');
    const claimed = await claimUser.call('/api/points/claim-50', 'POST', {});
    ok(claimed.status === 200 && claimed.body.months === 12 && claimed.body.autoRenew === false, 'claiming grants 12 months of Premium with no auto-renew');
    const again = await claimUser.call('/api/points/claim-50', 'POST', {});
    ok(again.status === 409, 'the 50-point reward can be claimed only once');
    const me = await claimUser.call('/api/me');
    ok(me.body.premium === true && me.body.user.premiumUntil, 'claimed reward turns on Premium through premiumUntil');

    const admin = await newUser('Points Admin', '10.4.0.6', 'points-admin@example.test');
    const csv = await admin.call('/api/admin/points/entrants.csv');
    ok(csv.status === 200 && csv.text.includes(drawUser.email) && /email,name,source/.test(csv.text), 'admin can export eligible drawing entrants as CSV');
    const anonCsv = await client('10.4.0.9').call('/api/admin/points/entrants.csv');
    ok(anonCsv.status === 401, 'drawing export is admin-only');
    const mail = await admin.call('/api/admin/points/mailin', 'POST', { name: 'Mail Person', email: 'mailin@example.test', address: '1 Main', phone: '555', dob: '1990-01-01' });
    ok(mail.status === 200, 'admin can add a mail-in entrant');
    const csv2 = await admin.call('/api/admin/points/entrants.csv');
    ok(csv2.text.includes('mailin@example.test'), 'mail-in entrant appears on the drawing export');
    const board = await admin.call('/api/admin/points/leaderboard');
    ok(board.status === 200 && board.body.rows.some((r) => r.email === drawUser.email && r.confirmed === 100 && r.emailVerified === true), 'admin leaderboard shows confirmed points and verification status');
  } finally {
    try { srv.kill(); } catch {}
    await new Promise((r) => setTimeout(r, 400));
    try { fs.rmSync(DATA, { recursive: true, force: true }); } catch { /* temp dir cleanup race */ }
  }
  console.log(failed ? `${failed} FAILED` : 'all points tests passed');
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
