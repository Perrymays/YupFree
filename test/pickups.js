// End-to-end test of requests -> pickup selection -> confirm + rate -> profile -> rewards,
// including the anti-abuse rules. Starts its own server with REWARDS=on and a throwaway DATA_DIR.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const PORT = 3150, BASE = `http://localhost:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'yf-pickups-'));
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const uploads = [];
let failed = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failed++; };

function client(ip, dev) {
  const jar = {}; if (dev) jar.fr_dev = dev;
  const call = async (p, method = 'GET', body) => {
    const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', 'fly-client-ip': ip, cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body ? JSON.stringify(body) : undefined });
    for (const c of r.headers.getSetCookie?.() || []) { const [kv] = c.split(';'); const i = kv.indexOf('='); const v = kv.slice(i + 1); if (c.includes('Max-Age=0')) delete jar[kv.slice(0, i)]; else jar[kv.slice(0, i)] = v; }
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  return { call, jar };
}
let n = 0;
async function newUser(name, ip, dev) {
  const c = client(ip, dev);
  const r = await c.call('/api/signup', 'POST', { name, email: `${name.replace(/\W/g, '').toLowerCase()}${++n}${Date.now()}@example.com`, password: 'password123', agreeTerms: true, agreeAge: true });
  c.id = r.body.user.id; await c.call('/api/me/photo', 'POST', { photo: require('./photo-fixture') }); return c;
}
const DESC = 'Solid wooden bookshelf with five shelves, a few scratches, easy porch pickup after five.';
async function post(c, title, extra = {}) {
  const r = await c.call('/api/listings', 'POST', { title, description: DESC, category: 'Furniture', zip: '60614', confirmFree: true, confirmSafe: true, photo: PNG, ...extra });
  if (r.body.listing?.image?.startsWith('/uploads/')) uploads.push(r.body.listing.image);
  return r.body.listing;
}
const backdate = (id, hours) => { const f = path.join(DATA, 'community-listings.json'); const all = JSON.parse(fs.readFileSync(f)); all.find((l) => l.id === id).postedAt = new Date(Date.now() - hours * 3600e3).toISOString(); fs.writeFileSync(f, JSON.stringify(all)); };
const searchIds = async (c) => (await c.call('/api/search?loc=60614&radius=5&q=bookshelf')).body.results.map((x) => x.id);

async function main() {
  const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT, DATA_DIR: DATA, REWARDS: 'on', STRIPE_SECRET_KEY: '' }, stdio: 'ignore' });
  try {
    for (let i = 0; i < 40; i++) { try { if ((await fetch(BASE + '/api/config')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 250)); }
    const anon = client('9.9.9.9');
    const A = await newUser('Alice Giver', '10.0.0.1'), B = await newUser('Bob Taker', '10.0.0.2'), C = await newUser('Cara Other', '10.0.0.3');

    // ---- request ----
    const l1 = await post(A, 'Wooden bookshelf with five shelves');
    backdate(l1.id, 3);
    ok(!('userId' in ((await A.call('/api/search?loc=60614&radius=5&q=bookshelf')).body.results[0] || {})), 'search results do not expose the raw account id');
    ok((await anon.call(`/api/listings/${l1.id}/request`, 'POST', {})).status === 401, 'anonymous visitors must sign in to say “I want this”');
    ok((await A.call(`/api/listings/${l1.id}/request`, 'POST', {})).status === 400, 'you cannot request your own listing');
    ok((await B.call(`/api/listings/${l1.id}/request`, 'POST', { message: 'Can pick up Saturday morning' })).status === 200, 'B asks for the item');
    ok((await B.call(`/api/listings/${l1.id}/request`, 'POST', {})).status === 409, 'a second request from the same person is refused');
    ok((await C.call(`/api/listings/${l1.id}/request`, 'POST', {})).status === 200, 'C asks too');
    const stA = (await A.call(`/api/listings/${l1.id}/state`)).body;
    ok(stA.isOwner && stA.requests.length === 2 && stA.requests.some((x) => x.name === 'Bob T.' && x.message.includes('Saturday')), 'the poster sees both requests (names shortened to first name + initial)');
    ok(!(await B.call(`/api/listings/${l1.id}/state`)).body.requests, 'requesters cannot see the list of other requesters');

    // ---- select ----
    ok((await B.call(`/api/listings/${l1.id}/pickup`, 'POST', { requesterId: B.id })).status === 404, 'only the poster can mark the item picked up');
    ok((await A.call(`/api/listings/${l1.id}/pickup`, 'POST', { requesterId: A.id })).status === 400, 'the poster cannot pick their own account as recipient');
    const D = await newUser('Dan Nobody', '10.0.0.4');
    ok((await A.call(`/api/listings/${l1.id}/pickup`, 'POST', { requesterId: D.id })).status === 400, 'the recipient must be one of the requesters');
    ok((await A.call(`/api/listings/${l1.id}/pickup`, 'POST', { requesterId: B.id })).status === 200, 'poster marks “Picked up by Bob T.”');
    ok(!(await searchIds(anon)).includes(l1.id), 'a picked-up item disappears from search');
    ok((await B.call('/api/me')).body.pendingPickups === 1, 'recipient sees a pending-pickup banner count');
    ok((await B.call('/api/pickups/pending')).body.pickups.length === 1, 'recipient has a “Confirm pickup & rate” prompt');
    ok((await C.call('/api/pickups/pending')).body.pickups.length === 0, 'other requesters do not');

    // ---- confirm ----
    const xid = (await B.call('/api/pickups/pending')).body.pickups[0].id;
    ok((await C.call(`/api/pickups/${xid}/confirm`, 'POST', { rating: 5 })).status === 404, 'only the chosen recipient can rate');
    ok((await A.call(`/api/pickups/${xid}/confirm`, 'POST', { rating: 5 })).status === 404, 'the poster cannot rate their own listing');
    ok((await B.call(`/api/pickups/${xid}/confirm`, 'POST', { rating: 0 })).status === 400 && (await B.call(`/api/pickups/${xid}/confirm`, 'POST', { rating: 6 })).status === 400 && (await B.call(`/api/pickups/${xid}/confirm`, 'POST', {})).status === 400, 'rating must be 1 to 5 stars');
    ok((await B.call(`/api/pickups/${xid}/confirm`, 'POST', { rating: 5, review: 'what a sh1t giver' })).status === 400, 'profanity is rejected (even with leetspeak)');
    ok((await B.call(`/api/pickups/${xid}/confirm`, 'POST', { rating: 5, review: 'x'.repeat(501) })).status === 400, 'reviews over 500 characters are rejected');
    ok((await B.call(`/api/pickups/${xid}/confirm`, 'POST', { rating: 5, review: 'text me at 555-123-4567' })).status === 400, 'phone numbers and links are rejected');
    ok((await B.call(`/api/pickups/${xid}/confirm`, 'POST', { rating: 5, review: 'Super friendly, shelf was exactly as described. Thank you!' })).status === 200, 'recipient confirms with 5 stars and a review');
    ok((await B.call(`/api/pickups/${xid}/confirm`, 'POST', { rating: 1 })).status === 409, 'a pickup can only be rated once');
    ok((await B.call('/api/me')).body.pendingPickups === 0, 'banner count drops to zero');

    // ---- profile + rewards ----
    let prof = (await anon.call(`/api/users/${A.id}/profile`)).body;
    ok(prof.name === 'Alice G.' && prof.average === 5 && prof.completed === 1 && prof.reviews.length === 1 && prof.reviews[0].text.includes('friendly'), 'public profile shows rating, completed giveaways and the review');
    ok(!JSON.stringify(prof).includes('@') && !JSON.stringify(prof).includes('password'), 'profile exposes no email or private data');
    const rw = (await A.call('/api/rewards')).body;
    ok(rw.approved === 1 && rw.toNextMonth.have === 1, 'rewards: 1 completed giveaway (listing was up 3h, pickup confirmed, 5 stars)');
    const l2 = await post(A, 'Second wooden bookshelf, tall one'); // confirm immediately: <1h
    await A.call(`/api/listings/${l2.id}/pickup`, 'POST', { requesterId: (await B.call(`/api/listings/${l2.id}/request`, 'POST', {}), B.id) });
    const x2 = (await B.call('/api/pickups/pending')).body.pickups[0].id;
    await B.call(`/api/pickups/${x2}/confirm`, 'POST', { rating: 5, review: '' });
    ok((await A.call('/api/rewards')).body.approved === 1, 'rewards: a pickup confirmed within 1 hour of posting does not count');
    ok((await anon.call(`/api/users/${A.id}/profile`)).body.completed === 2, '…but it still counts as a completed giveaway on the profile');

    // ---- low rating: counts for the profile, not for rewards ----
    const l3 = await post(A, 'Third wooden bookshelf, short one'); backdate(l3.id, 5);
    await C.call(`/api/listings/${l3.id}/request`, 'POST', {}); await A.call(`/api/listings/${l3.id}/pickup`, 'POST', { requesterId: C.id });
    await C.call(`/api/pickups/${(await C.call('/api/pickups/pending')).body.pickups[0].id}/confirm`, 'POST', { rating: 2, review: 'Item was dusty.' });
    ok((await A.call('/api/rewards')).body.approved === 1, 'rewards: a 2-star pickup does not count');
    prof = (await anon.call(`/api/users/${A.id}/profile`)).body;
    ok(prof.completed === 3 && prof.average === 4.0, `profile average includes every verified rating (${prof.average} over ${prof.completed})`);

    // ---- report a review ----
    const rid = prof.reviews.find((r) => r.reviewer.startsWith('Bob')).id; // written by Bob
    ok((await anon.call(`/api/reviews/${rid}/report`, 'POST', { reason: 'spam' })).status === 401, 'reporting a review needs an account');
    ok((await C.call(`/api/reviews/${rid}/report`, 'POST', { reason: 'fake' })).status === 200, 'a signed-in user can report a review');
    ok((await C.call(`/api/reviews/${rid}/report`, 'POST', { reason: 'fake' })).status === 409, 'one report per user per review');
    ok((await B.call(`/api/reviews/${rid}/report`, 'POST', { reason: 'x' })).status === 400, 'you cannot report your own review');
    ok(JSON.parse(fs.readFileSync(path.join(DATA, 'review-reports.json'))).length === 1, 'report saved for moderation');

    // ---- decline / reopen ----
    const l4 = await post(A, 'Fourth wooden bookshelf for decline test');
    await B.call(`/api/listings/${l4.id}/request`, 'POST', {}); await A.call(`/api/listings/${l4.id}/pickup`, 'POST', { requesterId: B.id });
    ok(!(await searchIds(anon)).includes(l4.id), 'selected listing is hidden from search while pickup is pending');
    await B.call(`/api/pickups/${(await B.call('/api/pickups/pending')).body.pickups[0].id}/decline`, 'POST');
    ok((await searchIds(anon)).includes(l4.id), 'if the recipient says it was not them, the listing goes back up');
    await A.call(`/api/listings/${l4.id}/pickup`, 'POST', { requesterId: B.id });
    ok((await A.call(`/api/listings/${l4.id}/reopen`, 'POST')).status === 200 && (await searchIds(anon)).includes(l4.id), 'poster can reopen an item if the pickup did not happen');

    // ---- anti-abuse: same device / same network ----
    const A2 = await newUser('Eve Sock', '10.0.0.77', A.jar.fr_dev);   // second account on Alice's device, different network
    const l5 = await post(A, 'Fifth wooden bookshelf, sockpuppet test'); backdate(l5.id, 5);
    await A2.call(`/api/listings/${l5.id}/request`, 'POST', {}); await A.call(`/api/listings/${l5.id}/pickup`, 'POST', { requesterId: A2.id });
    await A2.call(`/api/pickups/${(await A2.call('/api/pickups/pending')).body.pickups[0].id}/confirm`, 'POST', { rating: 5, review: 'Perfect!' });
    ok((await A.call('/api/rewards')).body.approved === 1, 'same-device sock puppet: pickup completes but does NOT count toward rewards');
    ok((await anon.call(`/api/users/${A.id}/profile`)).body.completed === 3, 'same-device sock puppet: review is kept out of the public rating');
    const E = await newUser('Ned Neighbor', '10.0.0.1');               // different device, same network as Alice
    const l6 = await post(A, 'Sixth wooden bookshelf, same network test'); backdate(l6.id, 5);
    await E.call(`/api/listings/${l6.id}/request`, 'POST', {}); await A.call(`/api/listings/${l6.id}/pickup`, 'POST', { requesterId: E.id });
    await E.call(`/api/pickups/${(await E.call('/api/pickups/pending')).body.pickups[0].id}/confirm`, 'POST', { rating: 5, review: 'Nice' });
    ok((await A.call('/api/rewards')).body.approved === 1, 'same network: flagged as suspicious, not counted toward rewards');
    ok((await anon.call(`/api/users/${A.id}/profile`)).body.completed === 4, 'same network: still shown in the public profile (shared Wi-Fi is common)');
    const flags = JSON.parse(fs.readFileSync(path.join(DATA, 'exchanges.json'))).filter((x) => x.flags.length).map((x) => x.flags.join('+'));
    ok(flags.includes('same-device') && flags.includes('same-ip'), `flags recorded for moderators (${flags.join(', ')})`);

    // ---- posting is still free and unmetered ----
    ok((await A.call('/api/me')).body.premium === false, 'the giver is still on the free plan, and nothing was paywalled');
    const cfg = (await anon.call('/api/config')).body; ok(cfg.rewards === true, 'test server runs with REWARDS=on (production keeps it off)');
  } finally { srv.kill(); for (const u of uploads) { try { fs.unlinkSync(path.join(__dirname, '..', 'public', u)); } catch {} } fs.rmSync(DATA, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  console.log(failed ? `${failed} FAILED` : 'all pickup tests passed'); process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
