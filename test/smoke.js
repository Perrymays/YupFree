// End-to-end smoke test against a running server (default http://localhost:3000).
const BASE = process.env.BASE_URL || 'http://localhost:3000';
let cookie = '';
async function call(path, opts = {}) {
  const r = await fetch(BASE + path, { ...opts, headers: { 'content-type': 'application/json', cookie, ...(opts.headers || {}) }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const sc = r.headers.getSetCookie?.() || []; const s = sc.find((c) => c.startsWith('fr_session=')); if (s) cookie = s.split(';')[0];
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
const ok = (cond, msg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); if (!cond) process.exitCode = 1; };

function testStripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  if (!String(key).startsWith('sk_test_')) {
    console.error('Refusing tests: STRIPE_SECRET_KEY must start with sk_test_.');
    process.exit(1);
  }
  return require('stripe')(key);
}

(async () => {
  // Community fixtures replace the retired demo catalog so spelling/radius tests use real, user-posted items.
  const fixtureEmail = `fixture${Date.now()}@example.com`;
  let r = await call('/api/signup', { method: 'POST', body: { name: 'Fixture', email: fixtureEmail, password: 'password123', agreeTerms: true, agreeAge: true } });
  ok(r.status === 200, 'fixture account created so tests can post real listings');
  await call('/api/me/photo', { method: 'POST', body: { photo: require('./photo-fixture') } });
  const fixtures = [
    { title: 'Gray 3-seat sofa with throw pillows', description: 'Soft gray fabric couch', category: 'Furniture', zip: '60614' },
    { title: 'Oak farmhouse dining table + 4 chairs', description: 'Solid oak table', category: 'Furniture', zip: '60614' },
    { title: 'Red city bicycle', description: 'Working bike, new tires', category: 'Sports & Outdoors', zip: '60626' },
  ];
  for (const item of fixtures) {
    const posted = await call('/api/listings', { method: 'POST', body: { ...item, confirmFree: true, confirmSafe: true, condition: 'Good', pickup: 'Porch pickup' } });
    ok(posted.status === 200 && posted.body.listing?.source === 'community', `posted fixture: ${item.title}`);
  }

  // Listing is free and unlimited: a free (non-Premium) account can post many items; posting never uses up searches.
  const before = await call('/api/search?loc=60614&radius=1&q=zzzz');
  let allOk = true;
  for (let i = 0; i < 12; i++) {
    const x = await call('/api/listings', { method: 'POST', body: { title: `Free bookshelf number ${i}`, description: `Sturdy bookshelf number ${i} with three shelves, free pickup on the porch.`, category: 'Furniture', zip: '60614', confirmFree: true, confirmSafe: true } });
    if (x.status !== 200) allOk = false;
  }
  ok(allOk, 'free account can post 12 listings with no subscription (no paywall, no cap)');
  const after = await call('/api/search?loc=60614&radius=1&q=zzzz');
  ok(after.body.usage.unlimited === true && before.body.usage.unlimited === true, 'search is unlimited; posting has no effect on it');
  const mine = await call('/api/my-listings');
  ok(mine.body.listings?.length >= 12, `my-listings shows ${mine.body.listings?.length} posts`);
  const gone = await call(`/api/listings/${mine.body.listings[0].id}`, { method: 'DELETE' });
  ok(gone.status === 200, 'owner can remove a listing');
  r = await call('/api/rewards');
  ok(r.status === 200 && r.body.enabled === false, 'rewards stay off by default (REWARDS flag not set)');

  r = await call('/api/search?loc=312&radius=15&q=cuch');
  ok(r.body.location?.kind === 'areacode' && r.body.correction?.corrected === 'couch' && r.body.count > 0 && r.body.results.every((x) => x.source !== 'demo' && !x.sample), `area code 312 + 15 mi + "cuch" -> "${r.body.correction?.corrected}", ${r.body.count} results (${r.body.results?.[0]?.title})`);
  r = await call('/api/search?loc=60614&radius=10&q=bycicle');
  ok(r.body.correction?.corrected === 'bicycle' && r.body.count > 0 && r.body.results.every((x) => x.distance <= 10 && x.source !== 'demo'), `ZIP 60614 + 10 mi + "bycicle" -> ${r.body.count} results, all within 10 mi`);
  r = await call('/api/search?loc=60614&radius=1&q=bycicle');
  ok(r.body.count === 0, `radius 1 mi narrows results to ${r.body.count}`);
  r = await call('/api/search?loc=773&radius=20&q=tabel&desc=oak');
  ok(r.body.correction?.corrected === 'table oak' && r.body.results[0]?.title.includes('Oak'), `"tabel" + desc "oak" -> ${r.body.results[0]?.title}`);
  r = await call('/api/search?loc=76244&radius=50&q=furniture');
  const cl = r.body.deepLinks?.find((l) => l.id === 'craigslist'), fb = r.body.deepLinks?.find((l) => l.id === 'facebook');
  const names = (r.body.deepLinks || []).map((l) => l.name);
  ok(r.body.deepLinks?.length >= 6 && names[0] === 'Facebook Marketplace' && names.includes('Craigslist') && cl?.url.startsWith('https://dallas.craigslist.org/search/zip?') && cl.url.includes('postal=76244') && fb?.url.includes('/marketplace/dallas/') && r.body.deepLinks.every((l) => l.filter === 'Free furniture · near 76244 · 50 mi' && l.count == null) && r.body.panel?.heading === 'We searched everywhere for “furniture” near Keller, TX 76244' && r.body.results.every((x) => x.source !== 'demo' && !x.sample), `Keller 76244 + furniture + 50 mi -> ${r.body.deepLinks?.length} deep links, honest panel copy, no sample listings`);
  r = await call('/api/search?loc=99999');
  ok(r.status === 400, 'invalid location rejected');
  r = await call('/api/signup', { method: 'POST', body: { email: `t${Date.now()}@example.com`, password: 'password123', agreeAge: true } });
  ok(r.status === 400, 'signup without "I agree" is rejected');
  const testEmail = `t${Date.now()}@example.com`;
  r = await call('/api/signup', { method: 'POST', body: { name: 'Tester', email: testEmail, password: 'password123', agreeTerms: true, agreeAge: true } });
  ok(r.status === 200 && r.body.user?.consent?.termsVersion, 'signup with consent records terms version');
  await call('/api/me/photo', { method: 'POST', body: { photo: require('./photo-fixture') } });
  r = await call('/api/alerts', { method: 'POST', body: { loc: '60614', radius: 10, q: 'sofa' } });
  ok(r.status === 402, 'alerts are Premium-only');
  r = await call('/api/checkout', { method: 'POST', body: {} });
  ok(r.status === 400, 'checkout requires auto-renew acknowledgment');
  r = await call('/api/checkout', { method: 'POST', body: { agreeAutoRenew: true } });
  ok(r.status === 200 && r.body.url, `checkout returned a URL`);

  const stripe = testStripe();
  const created = [];
  const cleanup = async () => {
    if (!stripe) return;
    for (const item of created.reverse()) {
      try {
        if (item.type === 'sub') await stripe.subscriptions.cancel(item.id);
        else if (item.type === 'cus') await stripe.customers.del(item.id);
      } catch { /* already deleted or already canceled */ }
    }
  };

  try {
    if (stripe) {
      const checkoutUrl = r.body.url;
      ok(/checkout\.stripe\.com/.test(checkoutUrl), 'checkout URL is hosted Stripe Checkout');
      const page = await fetch(checkoutUrl, { redirect: 'follow', headers: { 'user-agent': 'YupFree-smoke/1.0' } });
      ok(page.status === 200, `Checkout Session URL loads HTTP ${page.status}`);

      const prices = await stripe.prices.list({ lookup_keys: ['freeroundup_premium_monthly'], active: true, limit: 1 });
      const price = prices.data[0];
      ok(price && price.unit_amount === 299 && price.currency === 'usd' && price.recurring?.interval === 'month',
        `lookup_key price is $2.99/month USD (${price ? price.id : 'missing'})`);

      async function attachVisa(customerId) {
        const pm = await stripe.paymentMethods.create({ type: 'card', card: { token: 'tok_visa' } });
        await stripe.paymentMethods.attach(pm.id, { customer: customerId });
        await stripe.customers.update(customerId, { invoice_settings: { default_payment_method: pm.id } });
        return pm.id;
      }
      const e2eCustomer = await stripe.customers.create({
        email: `fr-e2e-${Date.now()}@example.com`,
        metadata: { app: 'yupfree', purpose: 'e2e' },
      });
      created.push({ type: 'cus', id: e2eCustomer.id });
      const e2ePm = await attachVisa(e2eCustomer.id);
      const e2eSub = await stripe.subscriptions.create({
        customer: e2eCustomer.id,
        items: [{ price: price.id }],
        default_payment_method: e2ePm,
        payment_behavior: 'error_if_incomplete',
        metadata: { app: 'yupfree', purpose: 'e2e' },
      });
      created.push({ type: 'sub', id: e2eSub.id });
      ok(e2eSub.status === 'active', `programmatic subscription is ${e2eSub.status}`);
      const marked = await stripe.subscriptions.update(e2eSub.id, { cancel_at_period_end: true });
      ok(marked.cancel_at_period_end, 'programmatic subscription set to cancel at period end');
      await stripe.subscriptions.cancel(e2eSub.id);
      await stripe.customers.del(e2eCustomer.id);
      created.length = 0;

      const me = await call('/api/me');
      const customerId = me.body.user?.stripeCustomerId;
      ok(Boolean(customerId), 'checkout created a Stripe customer on the user');
      if (customerId) {
        created.push({ type: 'cus', id: customerId });
        const pmId = await attachVisa(customerId);
        const userSub = await stripe.subscriptions.create({
          customer: customerId,
          items: [{ price: price.id }],
          default_payment_method: pmId,
          payment_behavior: 'error_if_incomplete',
          metadata: { app: 'yupfree', purpose: 'e2e', userEmail: testEmail },
        });
        created.push({ type: 'sub', id: userSub.id });
        const synced = await call('/api/me');
        ok(synced.body.premium && (synced.body.user.subscription?.status === 'active' || synced.body.user.subscription?.status === 'trialing'),
          `app synced Premium after subscribe (status ${synced.body.user.subscription?.status})`);
        r = await call('/api/alerts', { method: 'POST', body: { loc: '60614', radius: 10, q: 'sofa' } });
        ok(r.status === 200, 'Premium user can save an alert');
        r = await call('/api/cancel', { method: 'POST' });
        ok(r.status === 200, `one-click cancel at period end: ${r.body.message}`);
        const after = await call('/api/me');
        ok(after.body.user.subscription?.status === 'canceling', `account status after cancel is ${after.body.user.subscription?.status}`);
        const portal = await call('/api/billing-portal', { method: 'POST' });
        ok(portal.status === 200 && portal.body.url && /billing\.stripe\.com|checkout\.stripe\.com/.test(portal.body.url) || portal.status === 400,
          portal.status === 200 ? 'Customer Portal session created' : `Customer Portal not enabled yet (${portal.body.error || portal.status})`);
      }
    } else {
      ok(r.body.url.includes('demo=1'), `demo checkout -> ${r.body.url}`);
      r = await call('/api/alerts', { method: 'POST', body: { loc: '60614', radius: 10, q: 'sofa' } });
      ok(r.status === 200, 'Premium user can save an alert');
      r = await call('/api/cancel', { method: 'POST' });
      ok(r.status === 200, `one-click cancel: ${r.body.message}`);
    }
  } finally {
    await cleanup();
  }

  r = await call('/api/listings', { method: 'POST', body: { title: 'Free walnut rocking chair', description: 'Sturdy, minor scratches', category: 'Furniture', zip: '60614', confirmFree: true, confirmSafe: true } });
  ok(r.status === 200, 'post a free item');
  r = await call('/api/search?loc=60614&radius=3&q=rokcing');
  ok(r.body.results.some((x) => x.source === 'community'), `community post is searchable ("rokcing" -> "${r.body.correction?.corrected}")`);
  r = await call('/api/listings', { method: 'POST', body: { title: 'Free rifle', zip: '60614', confirmFree: true, confirmSafe: true } });
  ok(r.status === 400, 'prohibited item blocked');

  // Search is unlimited and needs no sign-up or cookie: 25 anonymous searches in a row all return full results.
  let fullOk = true, setAnon = false;
  for (let i = 1; i <= 25; i++) {
    const res = await fetch(BASE + '/api/search?loc=60614&radius=10&q=sofa');
    if ((res.headers.getSetCookie?.() || []).some((c) => c.startsWith('fr_anon='))) setAnon = true;
    const body = await res.json();
    if (res.status !== 200 || body.limited || body.usage?.unlimited !== true) fullOk = false;
  }
  ok(fullOk, '25 consecutive anonymous searches all succeed with no limit');
  ok(!setAnon, 'no search-counting cookie is issued');
})().catch((e) => { console.error(e); process.exitCode = 1; });
