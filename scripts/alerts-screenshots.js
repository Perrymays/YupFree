// Screenshots + live check of wanted-item alerts and the email list, using clearly marked test accounts.
//   BASE_URL=https://yupfree.com TAG=LIVE node scripts/alerts-screenshots.js
// Test-mode Stripe only (STRIPE_SECRET_KEY must start with sk_test_). Cleans up what it can; never logs keys.
const { chromium } = require('playwright-core');
const fs = require('fs'), path = require('path');
const BASE = process.env.BASE_URL || 'http://localhost:3000', TAG = process.env.TAG || 'LOCAL';
const OUT = path.join(__dirname, '..', 'screenshots-final');
const stamp = Date.now(), log = [];
const photo = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(__dirname, '..', 'public/img/bookshelf.jpg')).toString('base64');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const mk = async (name, vp = { width: 1200, height: 900 }) => {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 }); const page = await ctx.newPage(); page.on('dialog', (d) => d.accept());
    const email = `alerts-test-${stamp}-${name.split(' ')[0].toLowerCase()}@example.com`;
    const r = await page.request.post(BASE + '/api/signup', { data: { name, email, password: 'test-password-123', agreeTerms: true, agreeAge: true } });
    const u = (await r.json()).user; return { ctx, page, id: u.id, email, req: page.request };
  };
  const api = async (who, p, method = 'GET', data) => { const r = await who.req.fetch(BASE + p, { method, data }); return { status: r.status(), body: await r.json().catch(() => ({})) }; };
  const shot = (page, name, opts = {}) => page.screenshot({ path: path.join(OUT, name), ...opts });
  const Free = await mk('Fred TestFree'), Prem = await mk('Pam TestPremium'), Poster = await mk('Pat TestPoster');
  const Mob = await mk('Mia TestMobile', { width: 390, height: 844 });
  const search = `${BASE}/search?loc=60614&radius=10&q=${encodeURIComponent('gray oak bookshelf')}`;

  // ---- Free user: button visible + upsell ----
  await Free.page.goto(search, { waitUntil: 'networkidle' }); await Free.page.waitForSelector('#wantedBtn');
  await shot(Free.page, `36-${TAG}-search-notify-button.png`, { clip: { x: 0, y: 0, width: 1200, height: 520 } });
  await Free.page.click('#wantedBtn'); await Free.page.waitForSelector('.upsell'); await Free.page.waitForTimeout(400);
  await shot(Free.page, `37-${TAG}-notify-upsell-for-non-subscribers.png`);
  log.push(['free user create -> status', (await api(Free, '/api/wanted', 'POST', { name: 'x', keywords: 'x', zip: '60614' })).status]);

  // ---- Make Premium a test-mode subscriber ----
  const key = process.env.STRIPE_SECRET_KEY || ''; let cleanup = null;
  if (key.startsWith('sk_test_')) {
    const stripe = require('stripe')(key);
    await api(Prem, '/api/checkout', 'POST', { agreeAutoRenew: true });
    const me = (await api(Prem, '/api/me')).body; const cust = me.user && me.user.stripeCustomerId;
    if (cust) {
      const price = (await stripe.prices.list({ lookup_keys: ['freeroundup_premium_monthly'], active: true, limit: 1 })).data[0];
      const pm = await stripe.paymentMethods.attach('pm_card_visa', { customer: cust });
      const sub = await stripe.subscriptions.create({ customer: cust, items: [{ price: price.id }], default_payment_method: pm.id, payment_behavior: 'error_if_incomplete', metadata: { app: 'yupfree', purpose: 'alerts-screenshots-test' } });
      cleanup = async () => { try { await stripe.subscriptions.cancel(sub.id); await stripe.customers.del(cust); } catch {} };
    }
  }
  const prem = (await api(Prem, '/api/me')).body; log.push(['premium test user premium?', prem.premium]);
  if (!prem.premium) throw new Error('Could not make the test user Premium (needs sk_test_ key + running app in Stripe test mode).');

  // ---- Premium: form, success ----
  await Prem.page.goto(search, { waitUntil: 'networkidle' }); await Prem.page.click('#wantedBtn'); await Prem.page.waitForSelector('#wForm');
  await Prem.page.fill('[name=name]', 'Gray oak bookshelf'); await Prem.page.fill('[name=keywords]', 'bookshelf, oak');
  await Prem.page.fill('[name=brand]', ''); await Prem.page.fill('[name=color]', 'gray, grey'); await Prem.page.fill('[name=size]', 'tall'); await Prem.page.fill('[name=exclude]', 'broken, needs repair'); await Prem.page.fill('[name=zip]', '60614');
  await Prem.page.waitForTimeout(300); await shot(Prem.page, `38-${TAG}-notify-form-for-subscribers.png`);
  await Prem.page.click('#wForm button[type=submit]'); await Prem.page.waitForSelector('#wantedModal .banner.ok, #wantedModal h2:has-text("watching")'); await Prem.page.waitForTimeout(300);
  await shot(Prem.page, `39-${TAG}-notify-alert-created.png`);
  log.push(['alerts', (await api(Prem, '/api/wanted')).body.alerts.length]);

  // ---- Poster lists a matching item -> in-app notification + banner ----
  const l = (await api(Poster, '/api/listings', 'POST', { title: 'Tall gray oak bookshelf (TEST listing, please ignore)', description: 'Tall oak bookshelf with five adjustable shelves in a gray wash finish. Sturdy, a few scratches on top, easy porch pickup any evening.', category: 'Furniture', zip: '60614', condition: 'Good', pickup: 'Porch pickup', confirmFree: true, confirmSafe: true, photo })).body.listing;
  await Prem.page.goto(BASE + '/account', { waitUntil: 'networkidle' }); await Prem.page.waitForSelector('.note-row.unread'); await Prem.page.waitForTimeout(400);
  await shot(Prem.page, `40-${TAG}-account-wanted-alerts-banner-and-match.png`);
  await Prem.page.evaluate(() => document.getElementById('wanted').scrollIntoView()); await Prem.page.waitForTimeout(200);
  await shot(Prem.page, `41-${TAG}-account-wanted-alerts-panel.png`);

  // ---- Email list: footer + account ----
  await Free.page.goto(BASE + '/', { waitUntil: 'networkidle' }); await Free.page.waitForSelector('#footerList form');
  await Free.page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await Free.page.waitForTimeout(300);
  await shot(Free.page, `42-${TAG}-footer-email-signup-unticked.png`);
  await Prem.page.goto(BASE + '/account', { waitUntil: 'networkidle' }); await Prem.page.waitForSelector('#elForm form'); await Prem.page.evaluate(() => document.getElementById('emailListPanel').scrollIntoView()); await Prem.page.waitForTimeout(300);
  await shot(Prem.page, `43-${TAG}-account-email-list-panel.png`);
  await Prem.page.check('#elForm [name=consent]'); await Prem.page.click('#elForm button[type=submit]'); await Prem.page.waitForSelector('#elForm .elmsg.ok'); await Prem.page.waitForTimeout(300);
  await shot(Prem.page, `44-${TAG}-account-email-list-signed-up.png`);
  const st = (await api(Prem, '/api/email-list/me')).body; log.push(['email list status', st.status]);

  // ---- Empty state + mobile ----
  await Free.page.goto(`${BASE}/search?loc=59101&radius=10&q=${encodeURIComponent('zzzz test item')}`, { waitUntil: 'networkidle' }); await Free.page.waitForSelector('.empty-rich');
  await Free.page.evaluate(() => document.querySelector('.empty-rich').scrollIntoView()); await Free.page.waitForTimeout(300);
  await shot(Free.page, `45-${TAG}-empty-state-notify-button.png`);
  await Mob.page.goto(search, { waitUntil: 'networkidle' }); await Mob.page.waitForSelector('#wantedBtn'); await shot(Mob.page, `46-${TAG}-mobile-search-notify-button.png`);
  await Mob.page.click('#wantedBtn'); await Mob.page.waitForSelector('.upsell'); await Mob.page.waitForTimeout(300); await shot(Mob.page, `47-${TAG}-mobile-notify-upsell.png`);
  const P = await browser.newContext({ viewport: { width: 390, height: 844 } }); // mobile view of the subscriber's account (reuse session cookies)
  await P.addCookies(await Prem.ctx.cookies()); const pp = await P.newPage();
  await pp.goto(BASE + '/account#wanted', { waitUntil: 'networkidle' }); await pp.waitForSelector('.note-row'); await pp.evaluate(() => document.getElementById('wanted').scrollIntoView()); await pp.waitForTimeout(300);
  await shot(pp, `48-${TAG}-mobile-account-wanted-alerts.png`);

  // ---- Clean up test data ----
  for (const a of (await api(Prem, '/api/wanted')).body.alerts) await api(Prem, `/api/wanted/${a.id}`, 'DELETE');
  await api(Prem, '/api/wanted/read', 'POST');
  if (l) await api(Poster, `/api/listings/${l.id}`, 'DELETE');
  if (st.unsubscribeUrl) { const r = await fetch(BASE + st.unsubscribeUrl); log.push(['unsubscribe test list entry', r.status]); }
  log.push(['alerts left', (await api(Prem, '/api/wanted')).body.alerts.length]);
  if (cleanup) { await cleanup(); log.push(['stripe test subscription cancelled + customer deleted', true]); }
  fs.writeFileSync('/tmp/alerts-test-users.json', JSON.stringify({ stamp, users: { Free: Free.id, Prem: Prem.id, Poster: Poster.id, Mob: Mob.id } }));
  await browser.close(); console.log(JSON.stringify(log));
})().catch((e) => { console.error(e.message); process.exit(1); });
