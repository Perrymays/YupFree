// Headless screenshots of key pages. Requires a running server and Chrome/Chromium.
// CHROME_PATH=/usr/bin/google-chrome node scripts/screenshots.js
const { chromium } = require('playwright-core');
const path = require('path');
const BASE = process.env.BASE_URL || 'http://localhost:3000';
const OUT = path.join(__dirname, '..', 'screenshots-final');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const shot = async (url, name, full = true, wait) => {
    await page.goto(BASE + url, { waitUntil: 'networkidle' }); if (wait) await page.waitForSelector(wait);
    await page.waitForTimeout(400); await page.screenshot({ path: path.join(OUT, name), fullPage: full }); console.log('saved', name);
  };
  // Post a real community item so listing screenshots are not sample/demo data.
  const fixtureEmail = `shot${Date.now()}@example.com`;
  await page.request.post(BASE + '/api/signup', { data: { name: 'Photographer', email: fixtureEmail, password: 'demo-password', agreeTerms: true, agreeAge: true } });
  await page.request.post(BASE + '/api/listings', { data: { title: 'Oak farmhouse dining table + 4 chairs', description: 'Solid oak table, seats 4-6.', category: 'Furniture', zip: '60614', confirmFree: true, confirmSafe: true, condition: 'Good', pickup: 'Porch pickup' } });
  await shot('/', '01-homepage-full.png', true, '#decoGrid img');
  await shot('/', '02-homepage-hero.png', false, '#decoGrid img');
  await shot('/search?loc=312&radius=15&q=cuch', '03-search-areacode-312-misspelled-cuch.png', true, '.dl-panel');
  await shot('/search?loc=60614&radius=25&q=tabel&desc=oak', '04-search-zip-60614-tabel-oak.png', true, '.dym');
  await shot('/search?loc=773&radius=25', '05-search-all-near-773.png', true, '#results .card');
  await page.click('#results .card'); await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, '06-listing-detail-modal.png') }); console.log('saved 06');
  await shot('/search?loc=76244&radius=50&q=furniture', '18-search-keller-76244-furniture-50mi-other-sites.png', true, '.dl-panel');
  await shot('/search?loc=59101&radius=25&q=furniture', '19-search-empty-state-billings-mt.png', true, '.empty-rich');
  await shot('/pricing', '07-pricing.png');
  await shot('/signup', '08-signup-agree-checkbox.png');
  await shot('/terms', '09-terms-of-use.png');
  await shot('/privacy', '10-privacy-policy.png');
  await shot('/post', '11-post-free-item.png');
  await shot('/safety', '12-safety-tips.png');
  await shot('/faq', '13-faq.png');
  // Account page as a Premium user with a saved search.
  // When Stripe test mode is on, checkout no longer auto-activates Premium, so we
  // attach a test card and subscribe, then clean up the customer afterward.
  const email = `demo${Date.now()}@example.com`;
  await page.request.post(BASE + '/api/signup', { data: { name: 'Michael', email, password: 'demo-password', agreeTerms: true, agreeAge: true } });
  await page.request.post(BASE + '/api/checkout', { data: { agreeAutoRenew: true } });
  const key = process.env.STRIPE_SECRET_KEY;
  let stripeCustomerId = null;
  if (key) {
    if (!String(key).startsWith('sk_test_')) throw new Error('STRIPE_SECRET_KEY must start with sk_test_.');
    const stripe = require('stripe')(key);
    const me = await (await page.request.get(BASE + '/api/me')).json();
    stripeCustomerId = me.user && me.user.stripeCustomerId;
    if (stripeCustomerId) {
      const prices = await stripe.prices.list({ lookup_keys: ['freeroundup_premium_monthly'], active: true, limit: 1 });
      const pm = await stripe.paymentMethods.create({ type: 'card', card: { token: 'tok_visa' } });
      await stripe.paymentMethods.attach(pm.id, { customer: stripeCustomerId });
      await stripe.customers.update(stripeCustomerId, { invoice_settings: { default_payment_method: pm.id } });
      await stripe.subscriptions.create({
        customer: stripeCustomerId, items: [{ price: prices.data[0].id }],
        default_payment_method: pm.id, payment_behavior: 'error_if_incomplete',
        metadata: { app: 'yupfree', purpose: 'e2e' },
      });
      await page.request.get(BASE + '/api/me');
    }
  }
  await page.request.post(BASE + '/api/alerts', { data: { loc: '60614', radius: 10, q: 'dresser', desc: 'oak' } });
  await shot('/account', '16-account-premium-cancel-anytime.png', true, '#cancel');
  if (stripeCustomerId && key && String(key).startsWith('sk_test_')) {
    const stripe = require('stripe')(key);
    const subs = await stripe.subscriptions.list({ customer: stripeCustomerId, status: 'all', limit: 20 });
    for (const s of subs.data) { if (s.status !== 'canceled') { try { await stripe.subscriptions.cancel(s.id); } catch {} } }
    try { await stripe.customers.del(stripeCustomerId); } catch {}
  }
  // Mobile
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true });
  const mp = await m.newPage();
  await mp.goto(BASE + '/', { waitUntil: 'networkidle' }); await mp.waitForTimeout(400); await mp.screenshot({ path: path.join(OUT, '14-mobile-home.png') });
  await mp.goto(BASE + '/search?loc=312&radius=15&q=bycicle', { waitUntil: 'networkidle' }); await mp.waitForSelector('.dym'); await mp.waitForTimeout(300); await mp.screenshot({ path: path.join(OUT, '15-mobile-search.png'), fullPage: true });
  console.log('saved mobile');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
