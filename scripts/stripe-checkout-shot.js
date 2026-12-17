// Opens a real Stripe Checkout Session (test mode) and tries to complete it.
// Never logs the secret key. Requires STRIPE_SECRET_KEY=sk_test_... and a running app.
const { chromium } = require('playwright-core');
const path = require('path');
const BASE = process.env.BASE_URL || 'http://localhost:3000';
const OUT = path.join(__dirname, '..', 'screenshots-final');

function stripeClient() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error('STRIPE_SECRET_KEY is not set');
  if (!key.startsWith('sk_test_')) throw new Error('STRIPE_SECRET_KEY must start with sk_test_.');
  return require('stripe')(key);
}

(async () => {
  const email = `fr-e2e-playwright-${Date.now()}@example.com`;
  const password = 'demo-password';
  const signup = await fetch(BASE + '/api/signup', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Pat Tester', email, password, agreeTerms: true, agreeAge: true }),
  });
  const setCookie = signup.headers.getSetCookie?.() || [];
  const sessionCookie = (setCookie.find((c) => c.startsWith('fr_session=')) || '').split(';')[0];
  const checkout = await fetch(BASE + '/api/checkout', {
    method: 'POST', headers: { 'content-type': 'application/json', cookie: sessionCookie },
    body: JSON.stringify({ agreeAutoRenew: true }),
  });
  const { url } = await checkout.json();
  if (!url || !/checkout\.stripe\.com/.test(url)) throw new Error('Did not get a Stripe Checkout URL');
  console.log('checkout session created');

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  let completed = false, blocked = false, note = '';
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
    try {
      await page.waitForFunction(() => (document.body && document.body.innerText || '').match(/\$2\.99|Subscribe|YupFree|Card information|Pay/), { timeout: 25000 });
    } catch { await page.waitForTimeout(8000); }
    await page.waitForTimeout(1500);
    await page.screenshot({ path: path.join(OUT, '17-stripe-checkout.png'), fullPage: true });
    console.log('saved 17-stripe-checkout.png');
    const title = await page.title();
    const bodyText = (await page.locator('body').innerText().catch(() => '')).slice(0, 800);
    console.log('page title:', title);
    console.log('visible text snippet:', JSON.stringify(bodyText.slice(0, 240)));
    if (/blocked|captcha|unusual|access denied|forbidden/i.test(title + ' ' + bodyText)) {
      blocked = true;
      note = 'Stripe Checkout page looks like it blocked the automated browser.';
    } else {
      // Card details are behind the "Card" payment-method radio.
      const cardChoice = page.getByRole('radio', { name: /card/i }).or(page.getByText(/^Card$/)).first();
      if (await cardChoice.count()) await cardChoice.click({ force: true }).catch(() => {});
      await page.waitForTimeout(1500);
      await page.screenshot({ path: path.join(OUT, '17b-stripe-checkout-card.png'), fullPage: true });
      console.log('saved 17b-stripe-checkout-card.png');
      const typeIn = async (selectors, value) => {
        for (const sel of selectors) {
          for (const root of [page, ...page.frames()]) {
            const loc = root.locator(sel).first();
            const n = await loc.count().catch(() => 0);
            if (!n) continue;
            const disabled = await loc.isDisabled().catch(() => false);
            if (disabled) continue;
            try {
              await loc.click({ timeout: 2000, force: true });
              await loc.fill(value, { timeout: 2000 });
              return true;
            } catch { /* try next */ }
          }
        }
        return false;
      };
      const cardFilled = await typeIn(
        ['input[name="cardNumber"]', 'input[name="number"]', 'input[autocomplete="cc-number"]', '[placeholder*="1234"]', 'input[name="cardnumber"]'],
        '4242424242424242'
      );
      await typeIn(['input[name="cardExpiry"]', 'input[name="expiry"]', 'input[autocomplete="cc-exp"]', '[placeholder*="MM"]'], '1232');
      await typeIn(['input[name="cardCvc"]', 'input[name="cvc"]', 'input[autocomplete="cc-csc"]', '[placeholder*="CVC"]', '[placeholder*="CVV"]'], '123');
      await typeIn(['input[name="billingName"]', 'input[name="name"]', 'input[autocomplete="cc-name"]', 'input[autocomplete="name"]'], 'Pat Tester');
      await typeIn(['input[name="billingPostalCode"]', 'input[name="postal"]', 'input[autocomplete="postal-code"]'], '60614');
      console.log('card filled', cardFilled);
      if (cardFilled) {
        const pay = page.getByRole('button', { name: /subscribe|pay/i }).first();
        if (await pay.count()) await pay.click({ timeout: 5000 }).catch(() => {});
        await page.waitForTimeout(8000);
        await page.screenshot({ path: path.join(OUT, '18-stripe-checkout-after-submit.png'), fullPage: true });
        console.log('saved 18-stripe-checkout-after-submit.png');
        const dest = page.url();
        completed = /checkout=success/.test(dest);
        console.log('after submit host', new URL(dest).host, 'completed', completed);
      } else {
        note = 'Could not fill the card field (likely a Stripe iframe Payment Element or bot protection).';
        blocked = true;
      }
    }
  } catch (e) {
    note = e.message;
    blocked = true;
    try { await page.screenshot({ path: path.join(OUT, '17-stripe-checkout.png'), fullPage: true }); } catch {}
    console.log('automation error:', e.message);
  }

  // Cleanup every test customer/subscription created for this run; keep Product/Price.
  const stripe = stripeClient();
  let cleaned = 0;
  for await (const c of stripe.customers.list({ email, limit: 10 })) {
    const subs = await stripe.subscriptions.list({ customer: c.id, status: 'all', limit: 20 });
    for (const s of subs.data) {
      if (s.status !== 'canceled') { try { await stripe.subscriptions.cancel(s.id); } catch {} }
    }
    await stripe.customers.del(c.id);
    cleaned++;
  }
  // also any leftover playwright-tagged customers
  for await (const c of stripe.customers.list({ limit: 100 })) {
    if (!(c.email && c.email.includes('fr-e2e-playwright'))) continue;
    const subs = await stripe.subscriptions.list({ customer: c.id, status: 'all', limit: 20 });
    for (const s of subs.data) {
      if (s.status !== 'canceled') { try { await stripe.subscriptions.cancel(s.id); } catch {} }
    }
    try { await stripe.customers.del(c.id); cleaned++; } catch {}
  }
  console.log(JSON.stringify({ completed, blocked, note, cleaned }));
  await browser.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
