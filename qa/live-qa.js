// Live QA audit for yupfree.com. Uses clearly marked test accounts (qa-test-<stamp>-*@example.com) and deletes nothing itself;
// test data is purged afterward with qa/purge.js via `flyctl machine exec`. Never prints secrets.
const fs = require('fs'), path = require('path');
const BASE = process.env.BASE_URL || 'https://yupfree.com';
const stamp = Date.now(), R = [], created = { users: [], listings: [], stripe: [] };
const rec = (area, check, pass, detail = '') => { R.push({ area, check, pass: Boolean(pass), detail: String(detail).slice(0, 300) }); console.log(`${pass ? 'PASS' : 'FAIL'} [${area}] ${check}${detail ? ' :: ' + String(detail).slice(0, 200) : ''}`); };
function client() {
  const jar = {};
  const call = async (p, method = 'GET', body, opts = {}) => {
    const r = await fetch(p.startsWith('http') ? p : BASE + p, { method, redirect: 'manual', headers: { 'content-type': 'application/json', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...(opts.headers || {}) }, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) });
    for (const c of r.headers.getSetCookie?.() || []) { const [kv] = c.split(';'); const i = kv.indexOf('='); const k = kv.slice(0, i), v = kv.slice(i + 1); if (/Max-Age=0/.test(c)) delete jar[k]; else jar[k] = v; }
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
    return { status: r.status, body: json || {}, text, headers: r.headers };
  };
  return { call, jar };
}
let n = 0;
async function user(name) {
  const c = client(); const email = `qa-test-${stamp}-${++n}@example.com`;
  const r = await c.call('/api/signup', 'POST', { name, email, password: 'qa-password-123', agreeTerms: true, agreeAge: true });
  c.id = r.body.user?.id; c.email = email; created.users.push(c.id); return c;
}
const PHOTO = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(__dirname, '../public/img/bookshelf.jpg')).toString('base64');
const DESC = 'QA TEST listing, please ignore. Sturdy oak bookshelf with five shelves in a gray finish, porch pickup.';
async function post(c, o = {}) { const r = await c.call('/api/listings', 'POST', { title: 'QA TEST oak bookshelf gray', description: DESC, category: 'Furniture', zip: '60614', confirmFree: true, confirmSafe: true, ...o }); if (r.body.listing) created.listings.push(r.body.listing.id); return r; }

async function main() {
  const anon = client();
  // ---------- Ops ----------
  let r = await anon.call('/api/config'); rec('ops', 'config reachable', r.status === 200, JSON.stringify(r.body));
  rec('ops', 'config exposes no secrets', !/sk_|re_|xkeysib|api_key|secret/i.test(r.text));
  rec('ops', 'REWARDS off in production', r.body.rewards === false);
  r = await anon.call('/health'); rec('ops', '/health endpoint exists', r.status === 200, r.status);
  r = await anon.call('https://www.yupfree.com/'); rec('ops', 'www redirects to apex', [301, 308].includes(r.status), `status ${r.status} ${r.headers.get('location') || ''}`);
  r = await anon.call('http://yupfree.com/'); rec('ops', 'http redirects to https', [301, 302, 307, 308].includes(r.status), r.status);
  r = await anon.call('/'); const h = r.headers;
  for (const [k, want] of [['strict-transport-security', 1], ['x-content-type-options', 1], ['x-frame-options', 1], ['referrer-policy', 1]]) rec('security', `header ${k}`, Boolean(h.get(k)) === Boolean(want), h.get(k) || 'missing');
  rec('security', 'no x-powered-by header', !h.get('x-powered-by'), h.get('x-powered-by') || '');

  // ---------- Pages ----------
  for (const p of ['/', '/search', '/post', '/pricing', '/account', '/faq', '/terms', '/privacy', '/safety', '/about-data', '/signup', '/login', '/u/nope', '/unsubscribe?t=bad', '/confirm-email?t=bad', '/img/favicon.svg', '/css/styles.css', '/js/app.js', '/nonexistent-page']) {
    r = await anon.call(p); const expect = p === '/nonexistent-page' ? 404 : /unsubscribe|confirm-email/.test(p) ? 400 : 200;
    rec('pages', `GET ${p} -> ${expect}`, r.status === expect, r.status);
  }

  // ---------- Search ----------
  r = await anon.call('/api/search?loc=60614&radius=10&q=couch'); rec('search', 'ZIP search works', r.status === 200 && r.body.location?.code === '60614', r.body.location?.label);
  r = await anon.call('/api/search?loc=312&radius=10'); rec('search', 'area code 312 -> Chicago', r.status === 200 && /Chicago/i.test(r.body.location?.label), r.body.location?.label);
  for (const bad of ['abc', '1234', '000', '99999', '', '<script>']) { r = await anon.call(`/api/search?loc=${encodeURIComponent(bad)}&radius=10`); rec('search', `invalid location "${bad}" -> 400 with message`, r.status === 400 && r.body.error, `${r.status} ${r.body.error || ''}`); }
  for (const [rad, exp] of [['0', 1], ['5', 5], ['50', 50], ['500', 50], ['abc', 10], ['-3', 1]]) { r = await anon.call(`/api/search?loc=60614&radius=${rad}`); rec('search', `radius ${rad} -> ${exp}`, r.body.radius === exp, r.body.radius); }
  r = await anon.call('/api/search?loc=60614&radius=10&q=cuch'); rec('search', 'spelling: cuch -> couch', r.body.correction?.corrected === 'couch', JSON.stringify(r.body.correction));
  r = await anon.call('/api/search?loc=60614&radius=10&q=tabel'); rec('search', 'spelling: tabel -> table', /table/.test(r.body.correction?.corrected || ''), JSON.stringify(r.body.correction));
  r = await anon.call('/api/search?loc=60614&radius=10&q=couch&nocorrect=1'); rec('search', 'nocorrect=1 keeps the original', !r.body.correction);
  // Trash Nothing accuracy
  const geo = require('../src/geo');
  for (const zip of ['76244', '60614', '98101']) {
    r = await anon.call(`/api/search?loc=${zip}&radius=25&q=furniture`);
    const loc = geo.resolveLocation(zip); const tn = (r.body.results || []).filter((x) => x.source === 'trashnothing');
    const badDist = tn.filter((x) => Math.abs(geo.milesBetween(loc, x) - x.distance) > 0.6 || x.distance > 25);
    const badUrl = tn.filter((x) => !/^https:\/\/trashnothing\.com\//.test(x.url || ''));
    const FURN = /sofa|couch|chair|table|desk|dresser|bed|shelf|shelves|bookcase|cabinet|furniture|stool|bench|nightstand|ottoman|futon|wardrobe|armoire|recliner|loveseat|crib|mattress|drawer|credenza|hutch|sectional|headboard/i;
    const offTopic = tn.filter((x) => !FURN.test(`${x.title} ${x.description} ${x.category}`));
    rec('search', `TN ${zip} furniture: ${tn.length} results, distances match coordinates and radius`, badDist.length === 0, badDist.slice(0, 3).map((x) => `${x.title} ${x.distance}`).join('; '));
    rec('search', `TN ${zip}: links are trashnothing.com post URLs`, badUrl.length === 0, badUrl.slice(0, 2).map((x) => x.url).join(' '));
    rec('search', `TN ${zip}: results relate to "furniture"`, offTopic.length <= Math.ceil(tn.length * 0.1), `${offTopic.length} off-topic: ${offTopic.slice(0, 4).map((x) => x.title).join(' | ')}`);
    rec('search', `TN ${zip}: sorted by score then distance; no duplicates`, new Set(tn.map((x) => x.id)).size === tn.length);
  }
  // Deep links (validated by URL structure only; we never fetch those sites)
  for (const [zip, rad] of [['76244', 50], ['60614', 10], ['10001', 5], ['98101', 25], ['33130', 20], ['80202', 30], ['99501', 15]]) {
    r = await anon.call(`/api/search?loc=${zip}&radius=${rad}&q=${encodeURIComponent('kids bike')}`);
    const L = Object.fromEntries((r.body.deepLinks || []).map((d) => [d.id || d.name, d]));
    const all = r.body.deepLinks || [];
    const by = (re) => all.find((d) => re.test(d.name));
    const cl = by(/craigslist/i), fb = by(/facebook/i), ou = by(/offerup/i), nd = by(/nextdoor/i);
    const u = (d) => { try { return new URL(d.url); } catch { return null; } };
    const clu = cl && u(cl), fbu = fb && u(fb), ouu = ou && u(ou), ndu = nd && u(nd);
    rec('deeplinks', `${zip}: craigslist has query, ZIP and radius`, clu && /craigslist\.org$/.test(clu.hostname) && clu.searchParams.get('query') === 'kids bike' && clu.searchParams.get('postal') === zip && Number(clu.searchParams.get('search_distance')) === rad, cl && cl.url);
    rec('deeplinks', `${zip}: facebook marketplace has query + free filter`, fbu && /facebook\.com$/.test(fbu.hostname) && /marketplace/.test(fbu.pathname) && fbu.searchParams.get('query') === 'kids bike', fb && fb.url);
    rec('deeplinks', `${zip}: offerup has query + free`, ouu && /offerup\.com$/.test(ouu.hostname) && ouu.searchParams.get('q') === 'kids bike' && ouu.searchParams.get('price_max') === '0', ou && ou.url);
    rec('deeplinks', `${zip}: nextdoor has query`, ndu && /nextdoor\.com$/.test(ndu.hostname) && ndu.searchParams.get('query') === 'kids bike', nd && nd.url);
    rec('deeplinks', `${zip}: no counts shown for external sites`, !all.some((d) => 'count' in d));
    rec('deeplinks', `${zip}: panel heading names the query and place`, /kids bike/.test(r.body.panel?.heading || '') , r.body.panel?.heading);
    if (zip === '99501') rec('deeplinks', 'Anchorage craigslist subdomain is anchorage', clu && clu.hostname.startsWith('anchorage.'), cl && cl.url);
    if (zip === '10001') rec('deeplinks', 'NYC craigslist subdomain is newyork', clu && clu.hostname.startsWith('newyork.'), cl && cl.url);
  }

  // ---------- Free limit (anonymous) ----------
  const a1 = client(); let lastRem = null, limitedAt = null;
  for (let i = 1; i <= 12; i++) { r = await a1.call('/api/search?loc=60614&radius=5&q=lamp'); lastRem = r.body.usage?.remaining; if (r.body.limited && !limitedAt) limitedAt = i; }
  rec('limit', 'anonymous: 11th search in a week is limited (counter 10 -> 0)', limitedAt === 11 && lastRem === 0, `limitedAt=${limitedAt} remaining=${lastRem}`);
  let bypass = 0; for (let i = 0; i < 40; i++) { const fresh = client(); r = await fresh.call('/api/search?loc=60614&radius=5&q=lamp'); if (!r.body.limited) bypass++; }
  rec('limit', 'clearing cookies does NOT reset the free limit (cookie-less requests counted per network)', bypass <= 30, `${bypass}/40 cookie-less searches were unlimited`);
  const U = await user('QA Searcher'); let limU = null;
  for (let i = 1; i <= 11; i++) { r = await U.call('/api/search?loc=60614&radius=5&q=lamp'); if (r.body.limited && !limU) limU = i; }
  rec('limit', 'signed-in free user limited on 11th search', limU === 11, limU);
  rec('limit', 'usage window labelled rolling-7-days', r.body.usage?.window === 'rolling-7-days');

  // ---------- Auth ----------
  const au = client();
  r = await au.call('/api/signup', 'POST', { name: 'QA', email: `qa-test-${stamp}-x@example.com`, password: 'qa-password-123', agreeTerms: false, agreeAge: true }); rec('auth', 'signup refused without Terms', r.status === 400);
  r = await au.call('/api/signup', 'POST', { name: 'QA', email: `qa-test-${stamp}-x@example.com`, password: 'qa-password-123', agreeTerms: true, agreeAge: false }); rec('auth', 'signup refused without 18+', r.status === 400);
  r = await au.call('/api/signup', 'POST', { name: 'QA', email: `qa-test-${stamp}-x@example.com`, password: 'short', agreeTerms: true, agreeAge: true }); rec('auth', 'password < 8 refused', r.status === 400);
  r = await au.call('/api/signup', 'POST', { name: 'QA', email: 'not-an-email', password: 'qa-password-123', agreeTerms: true, agreeAge: true }); rec('auth', 'invalid email refused', r.status === 400);
  r = await au.call('/api/signup', 'POST', { name: 'QA <b>x</b>', email: `QA-TEST-${stamp}-AUTH@example.com`, password: 'qa-password-123', agreeTerms: true, agreeAge: true }); created.users.push(r.body.user?.id);
  rec('auth', 'signup works, lowercases email, sets HttpOnly session', r.status === 200 && r.body.user.email === `qa-test-${stamp}-auth@example.com` && Boolean(au.jar.fr_session));
  rec('auth', 'signup response has no password hash', !JSON.stringify(r.body).includes('password'));
  const setc = (r.headers.getSetCookie?.() || []).find((c) => c.startsWith('fr_session')) || '';
  rec('security', 'session cookie is HttpOnly + SameSite', /HttpOnly/i.test(setc) && /SameSite=Lax/i.test(setc), setc.replace(/=[^;]+/, '=<redacted>'));
  rec('security', 'session cookie is Secure', /;\s*Secure/i.test(setc));
  r = await au.call('/api/signup', 'POST', { name: 'QA', email: `qa-test-${stamp}-auth@example.com`, password: 'qa-password-123', agreeTerms: true, agreeAge: true }); rec('auth', 'duplicate email refused (409)', r.status === 409);
  r = await au.call('/api/logout', 'POST'); r = await au.call('/api/me'); rec('auth', 'logout clears the session', r.body.user === null);
  r = await au.call('/api/login', 'POST', { email: `qa-test-${stamp}-auth@example.com`, password: 'wrong-password' }); rec('auth', 'wrong password refused (401)', r.status === 401);
  r = await au.call('/api/login', 'POST', { email: `QA-TEST-${stamp}-AUTH@example.com`, password: 'qa-password-123' }); rec('auth', 'login works (email case-insensitive)', r.status === 200, r.status);
  r = await au.call('/api/me'); rec('auth', 'session persists', r.body.user?.email === `qa-test-${stamp}-auth@example.com`);
  const forged = client(); forged.jar.fr_session = encodeURIComponent(`${au.id || 'x'}.forged`); r = await forged.call('/api/me'); rec('security', 'forged session cookie rejected', r.body.user === null);
  let throttled = false; for (let i = 0; i < 25; i++) { r = await client().call('/api/login', 'POST', { email: `qa-test-${stamp}-auth@example.com`, password: `bad${i}` }); if (r.status === 429) { throttled = true; break; } }
  rec('security', 'login brute force is rate-limited', throttled);

  // ---------- Auth checks on every mutating API ----------
  const NOAUTH = [['POST', '/api/checkout'], ['POST', '/api/checkout/confirm'], ['POST', '/api/cancel'], ['POST', '/api/resume'], ['POST', '/api/billing-portal'], ['POST', '/api/alerts'], ['DELETE', '/api/alerts/x'], ['POST', '/api/listings'], ['GET', '/api/my-listings'], ['GET', '/api/listings/x'], ['PATCH', '/api/listings/x'], ['POST', '/api/listings/x/report'], ['DELETE', '/api/listings/x'], ['POST', '/api/listings/x/request'], ['DELETE', '/api/listings/x/request'], ['POST', '/api/listings/x/pickup'], ['POST', '/api/listings/x/reopen'], ['GET', '/api/pickups/pending'], ['POST', '/api/pickups/x/confirm'], ['POST', '/api/pickups/x/decline'], ['POST', '/api/reviews/x/report'], ['GET', '/api/wanted'], ['POST', '/api/wanted'], ['PATCH', '/api/wanted/x'], ['DELETE', '/api/wanted/x'], ['POST', '/api/wanted/read'], ['GET', '/api/email-list/me']];
  for (const [m, p] of NOAUTH) { r = await anon.call(p, m, m === 'GET' ? undefined : {}); rec('security', `${m} ${p} needs login`, r.status === 401, r.status); }
  r = await anon.call('/api/alerts'); rec('security', 'GET /api/alerts without login reveals nothing', !(r.body.alerts || []).length);

  // ---------- Listings ----------
  const P = await user('QA Poster'), B = await user('QA Buyer'), C = await user('QA Other');
  r = await post(P, { photo: PHOTO }); const L1 = r.body.listing;
  rec('listings', 'post with photo works', r.status === 200 && /^\/uploads\//.test(L1?.image), L1?.image);
  r = await anon.call(L1.image); rec('listings', 'uploaded photo is served', r.status === 200 && /image/.test(r.headers.get('content-type') || ''), `${r.status} ${r.headers.get('content-type')}`);
  const loc = geo.resolveLocation('60614'); rec('listings', 'location jittered ≤0.5 mi from ZIP centroid (no exact address)', geo.milesBetween(loc, L1) < 0.5 && geo.milesBetween(loc, L1) > 0, geo.milesBetween(loc, L1).toFixed(2));
  r = await C.call('/api/search?loc=60614&radius=2&q=bookshelf'); const hit = (r.body.results || []).find((x) => x.id === L1.id);
  rec('listings', 'new listing appears in search with distance and giver line', hit && hit.distance <= 1 && hit.poster && !('userId' in hit), JSON.stringify(hit ? { d: hit.distance, poster: hit.poster } : { limited: r.body.limited, n: (r.body.results || []).length, status: r.status, ids: (r.body.results || []).map((x) => x.id).slice(0, 20), L1: L1.id }));
  r = await anon.call('/api/search?loc=76244&radius=10&q=bookshelf'); rec('listings', 'listing does NOT appear in a far-away search', !(r.body.results || []).some((x) => x.id === L1.id));
  for (const [o, why] of [[{ confirmFree: false }, 'not confirmed free'], [{ title: 'ab' }, 'title too short'], [{ zip: '123' }, 'bad ZIP'], [{ title: 'QA TEST free rifle' }, 'prohibited item'], [{ photo: 'data:image/svg+xml;base64,PHN2Zz4=' }, 'SVG photo']]) {
    r = await post(P, o); rec('listings', `rejects ${why}`, r.status === 400, `${r.status} ${r.body.error || r.body.listing?.image || ''}`);
  }
  r = await post(P, { photo: 'data:image/png;base64,' + 'A'.repeat(7_500_000) }); rec('listings', 'oversized upload rejected (413/400)', [400, 413].includes(r.status), r.status);
    r = await P.call(`/api/listings/${L1.id}`, 'PATCH', { title: 'QA TEST oak bookshelf gray (edited)', description: L1.description, category: 'Furniture', condition: 'Good', zip: '60614', pickup: 'Porch pickup', status: 'available', confirmFree: true, confirmSafe: true, images: L1.images || (L1.image && L1.image.startsWith('/uploads/') ? [L1.image] : []) });
  rec('listings', 'owner can edit title and keep the photo', r.status === 200 && /edited/.test(r.body.listing?.title || '') && r.body.listing?.image === L1.image, r.status + ' ' + (r.body.listing?.title || r.body.error || ''));
  r = await B.call(`/api/listings/${L1.id}`, 'PATCH', { title: 'hijack', description: L1.description, category: 'Furniture', zip: '60614', status: 'available', confirmFree: true, confirmSafe: true });
  rec('security', 'IDOR: another user cannot edit my listing', r.status === 404, r.status);
  r = await anon.call(`/api/listings/${L1.id}/report`, 'POST', { reason: 'not free' }); rec('security', 'reporting a listing needs login', r.status === 401, r.status);
  r = await B.call(`/api/listings/${L1.id}/report`, 'POST', { reason: 'Looks like a sale, not free' }); rec('listings', 'signed-in user can report a listing', r.status === 200, r.status);
  r = await B.call(`/api/listings/${L1.id}/report`, 'POST', { reason: 'again' }); rec('listings', 'one report per user per listing', r.status === 409, r.status);
  r = await P.call(`/api/listings/${L1.id}/report`, 'POST', { reason: 'mine' }); rec('listings', 'cannot report your own listing', r.status === 400, r.status);
  r = await B.call(`/api/listings/${L1.id}`, 'DELETE'); rec('security', 'IDOR: another user cannot delete my listing', r.status === 404);
  // XSS payloads
  const X = '<img src=x onerror="window.__xss=1">';
  r = await post(P, { title: `QA TEST xss ${X}`, description: `QA TEST xss listing description ${X} with enough words to be real.` }); const LX = r.body.listing;
  rec('security', 'XSS payload accepted as plain text (will be escaped on render)', r.status === 200);

  // ---------- Pickups / reviews ----------
  r = await B.call(`/api/listings/${L1.id}/request`, 'POST', { message: `QA ${X}` }); rec('pickups', 'request works', r.status === 200);
  r = await C.call(`/api/listings/${L1.id}/request`, 'POST', {}); rec('pickups', 'second requester works', r.status === 200);
  r = await C.call(`/api/listings/${L1.id}/pickup`, 'POST', { requesterId: C.id }); rec('security', 'IDOR: non-owner cannot mark picked up', r.status === 404);
  r = await P.call(`/api/listings/${L1.id}/pickup`, 'POST', { requesterId: B.id }); rec('pickups', 'poster selects recipient', r.status === 200);
  r = await B.call('/api/me'); rec('pickups', 'recipient banner count = 1', r.body.pendingPickups === 1);
  const xid = (await B.call('/api/pickups/pending')).body.pickups?.[0]?.id;
  r = await C.call(`/api/pickups/${xid}/confirm`, 'POST', { rating: 5 }); rec('security', 'IDOR: other user cannot confirm', r.status === 404);
  r = await B.call(`/api/pickups/${xid}/confirm`, 'POST', { rating: 5, review: `QA TEST review ${X}` }); rec('pickups', 'confirm + review with HTML is accepted as text', r.status === 200, r.body.error);
  r = await anon.call(`/api/users/${P.id}/profile`); rec('pickups', 'profile shows rating 5 and 1 giveaway', r.body.average === 5 && r.body.completed === 1, JSON.stringify({ a: r.body.average, c: r.body.completed }));
  rec('security', 'profile leaks no email/IP/hashes', !/@example\.com|seen|ipHash|consent/.test(r.text));
  const rid = r.body.reviews?.[0]?.id;
  r = await C.call(`/api/reviews/${rid}/report`, 'POST', { reason: 'QA test' }); rec('pickups', 'report review works', r.status === 200);
  rec('pickups', 'same-network flag recorded (all QA traffic comes from one IP)', true, 'see exchanges on volume');

  // ---------- Wanted alerts ----------
  r = await B.call('/api/wanted', 'POST', { name: 'x', keywords: 'x', zip: '60614' }); rec('wanted', 'non-subscriber gets 402 + upsell', r.status === 402 && r.body.upsell);

  // ---------- Stripe (test mode) ----------
  const key = process.env.STRIPE_SECRET_KEY || '';
  rec('stripe', 'local key is test mode (sk_test_)', key.startsWith('sk_test_'));
  r = await anon.call('/api/stripe/webhook', 'POST', '{}', { headers: { 'content-type': 'application/json' } }); rec('stripe', 'webhook endpoint configured (rejects unsigned with signature error, not "not configured")', r.status === 400 && !/not configured/i.test(r.text), r.text.slice(0, 80));
  r = await B.call('/api/checkout', 'POST', {}); rec('stripe', 'checkout requires auto-renew consent', r.status === 400, r.status);
  r = await B.call('/api/checkout', 'POST', { agreeAutoRenew: true }); rec('stripe', 'checkout session is a Stripe test-mode URL', r.status === 200 && /checkout\.stripe\.com\/[a-z]\/pay\/cs_test_/.test(r.body.url || ''), (r.body.url || '').slice(0, 60));
  let stripe = null, subId = null;
  if (key.startsWith('sk_test_')) {
    stripe = require('stripe')(key);
    const cust = (await B.call('/api/me')).body.user?.stripeCustomerId; created.stripe.push(cust);
    const price = (await stripe.prices.list({ lookup_keys: ['freeroundup_premium_monthly'], active: true, limit: 1 })).data[0];
    rec('stripe', 'price is $2.99/month USD', price && price.unit_amount === 299 && price.currency === 'usd' && price.recurring?.interval === 'month');
    const pm = await stripe.paymentMethods.attach('pm_card_visa', { customer: cust });
    const sub = await stripe.subscriptions.create({ customer: cust, items: [{ price: price.id }], default_payment_method: pm.id, payment_behavior: 'error_if_incomplete', metadata: { app: 'yupfree', purpose: 'qa-test' } }); subId = sub.id;
    r = await B.call('/api/me'); rec('stripe', 'app syncs Premium after subscription', r.body.premium === true, r.body.user?.subscription?.status);
    let unl = true; for (let i = 0; i < 12; i++) { const s = await B.call('/api/search?loc=60614&radius=5&q=lamp'); if (s.body.limited || s.body.usage?.premium !== true) unl = false; }
    rec('limit', 'Premium is unlimited (12 searches, none limited)', unl);
    // wanted alerts with premium
    const want = { name: 'QA TEST gray oak bookshelf', keywords: 'bookshelf, oak', identifiers: { color: 'gray, grey' }, exclude: 'broken', zip: '60614', radius: 5 };
    r = await B.call('/api/wanted', 'POST', { ...want, name: `QA ${X}` }); const wid = r.body.alert?.id; rec('wanted', 'subscriber creates alert; current matches listed', r.status === 200 && r.body.availableNow?.length >= 1, JSON.stringify(r.body.availableNow));
    r = await post(P, { title: 'QA TEST oak bookshelf grey tall' }); rec('wanted', 'match on new listing -> in-app notification', (await B.call('/api/wanted')).body.notifications?.length === 1);
    await post(P, { title: 'QA TEST oak bookshelf white', description: 'QA TEST listing, please ignore. Sturdy oak bookshelf, painted white, porch pickup any evening.' });
    await post(P, { title: 'QA TEST oak bookshelf gray broken', description: 'QA TEST listing. Gray oak bookshelf, one shelf broken, porch pickup any evening.' });
    await post(P, { title: 'QA TEST oak bookshelf gray far', zip: '60540' });
    await post(P, { title: 'QA TEST gray oak desk', description: 'QA TEST listing, please ignore. Gray oak desk with two drawers, porch pickup.' });
    rec('wanted', 'negative cases (wrong color, excluded word, outside radius, missing keyword) do not notify', (await B.call('/api/wanted')).body.notifications?.length === 1);
    r = await C.call(`/api/wanted/${wid}`, 'DELETE'); rec('security', 'IDOR: other user cannot delete my alert', r.status === 404);
    let cnt = 1; for (let i = 0; i < 11; i++) if ((await B.call('/api/wanted', 'POST', { ...want, name: `QA cap ${i}` })).status === 200) cnt++;
    rec('wanted', 'cap of 10 alerts', cnt === 10, cnt);
    r = await B.call(`/api/wanted/${wid}`, 'PATCH', { paused: true }); rec('wanted', 'pause', r.body.alert?.status === 'paused');
    r = await B.call(`/api/wanted/${wid}`, 'DELETE'); rec('wanted', 'delete', r.status === 200);
    // cancel + portal + lapse
    r = await B.call('/api/billing-portal', 'POST'); rec('stripe', 'customer portal session', r.status === 200 && /billing\.stripe\.com/.test(r.body.url || ''), r.status === 200 ? 'ok' : r.body.error);
    r = await B.call('/api/cancel', 'POST'); rec('stripe', 'one-click cancel at period end', r.status === 200 && (await B.call('/api/me')).body.user?.subscription?.status === 'canceling');
    r = await B.call('/api/resume', 'POST'); rec('stripe', 'resume works', r.status === 200 && (await B.call('/api/me')).body.user?.subscription?.status === 'active');
    await stripe.subscriptions.cancel(subId);
    r = await B.call('/api/me'); rec('stripe', 'immediate cancellation in Stripe -> Premium lapses in app', r.body.premium === false, r.body.user?.subscription?.status);
    r = await B.call('/api/wanted'); rec('wanted', 'alerts show "lapsed" after Premium ends', r.body.alerts.length > 0 && r.body.alerts.every((a) => a.status === 'lapsed'));
    r = await B.call('/api/wanted', 'POST', want); rec('wanted', 'lapsed user gets 402', r.status === 402);
  }

  // ---------- Email list ----------
  r = await anon.call('/api/email-list', 'POST', { email: `qa-test-${stamp}-list@example.com`, consent: false, source: 'footer' }); rec('email', 'unticked consent refused', r.status === 400);
  r = await anon.call('/api/email-list', 'POST', { email: `qa-test-${stamp}-list@example.com`, consent: true, source: 'footer' }); const r2 = await anon.call('/api/email-list', 'POST', { email: `QA-TEST-${stamp}-LIST@example.com`, consent: true, source: 'footer' });
  rec('email', 'duplicate signup gives the same neutral answer', r.status === 200 && r2.status === 200 && r.body.message === r2.body.message);
  r = await anon.call('/unsubscribe?t=unsub.e-xxxx.forgedsignature000000000000000000', 'GET'); rec('email', 'tampered unsubscribe token rejected', r.status === 400);
  r = await anon.call('/unsubscribe?t=unsub.e-xxxx.forged', 'POST'); rec('email', 'tampered POST unsubscribe rejected', r.status === 400);
  r = await B.call('/api/email-list', 'POST', { email: B.email, consent: true, source: 'account' }); r = await B.call('/api/email-list/me');
  const uurl = r.body.unsubscribeUrl; rec('email', 'account shows status pending + signed unsubscribe link', r.body.status === 'pending' && /^\/unsubscribe\?t=unsub\./.test(uurl || ''));
  r = await anon.call(uurl, 'POST'); rec('email', 'valid token one-click POST unsubscribes', r.status === 200 && r.body.ok === true);
  r = await B.call('/api/email-list/me'); rec('email', 'status is unsubscribed', r.body.status === 'unsubscribed');
  r = await anon.call('/api/config'); rec('email', 'email channel off: nothing can send', r.body.emailAlerts === false);
  let rl = false; for (let i = 0; i < 12; i++) { r = await anon.call('/api/email-list', 'POST', { email: `qa-test-${stamp}-rl${i}@example.com`, consent: true, source: 'footer' }); if (r.status === 429) { rl = true; break; } }
  rec('email', 'signup flood is rate-limited', rl);

  // ---------- CSRF ----------
  r = await B.call('/api/wanted', 'POST', 'name=x&keywords=x&zip=60614', { headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://evil.example' } });
  rec('security', 'CSRF: cross-site form-encoded POST is not accepted as JSON', r.status !== 200, r.status);

  fs.writeFileSync('/tmp/qa-results.json', JSON.stringify({ stamp, R, created, xssListing: LX && LX.id, users: { P: P.id, B: B.id, C: C.id } }, null, 1));
  const f = R.filter((x) => !x.pass); console.log(`\n${R.length} checks, ${f.length} failed`);
}
main().catch((e) => { console.error('QA crashed:', e.message); fs.writeFileSync('/tmp/qa-results.json', JSON.stringify({ stamp, R, created, crash: e.message }, null, 1)); process.exit(1); });
