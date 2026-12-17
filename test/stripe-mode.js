// Unit tests for the Stripe mode guard. No network: keys are fake and the price lookup is stubbed.
const assert = require('assert');
const B = require('../src/stripe');
const KEYS = ['STRIPE_MODE', 'STRIPE_SECRET_KEY', 'STRIPE_LIVE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'STRIPE_LIVE_WEBHOOK_SECRET', 'STRIPE_LIVE_PRICE_ID', 'STRIPE_PRICE_ID'];
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
const reset = (env = {}) => { for (const k of KEYS) delete process.env[k]; Object.assign(process.env, env); delete B.getStripe._client; delete B.getStripe._mode; };
let failed = 0;
const t = async (name, fn) => { try { await fn(); console.log('PASS  ' + name); } catch (e) { failed++; console.log('FAIL  ' + name + '\n      ' + e.message); } };
const FAKE_TEST = 'sk_test_' + 'a'.repeat(24), FAKE_SK = 'sk_live_' + 'b'.repeat(24), FAKE_RK = 'rk_live_' + 'c'.repeat(24);

(async () => {
  await t('default mode is test: sk_test_ works', () => { reset({ STRIPE_SECRET_KEY: FAKE_TEST }); assert.strictEqual(B.mode(), 'test'); assert.ok(B.getStripe()); assert.strictEqual(B.enabled(), true); });
  await t('test mode refuses live keys (sk_live_ and rk_live_) even if present', () => {
    for (const k of [FAKE_SK, FAKE_RK]) { reset({ STRIPE_SECRET_KEY: k }); assert.throws(() => B.getStripe(), /must start with sk_test_/); assert.strictEqual(B.enabled(), false); }
    reset({ STRIPE_SECRET_KEY: FAKE_TEST, STRIPE_LIVE_SECRET_KEY: FAKE_RK }); assert.ok(B.getStripe(), 'a stray STRIPE_LIVE_SECRET_KEY is ignored in test mode');
  });
  await t('STRIPE_MODE values other than exactly "live" stay in test mode', () => {
    for (const m of ['LIVE', 'true', '1', 'production', '']) { reset({ STRIPE_MODE: m, STRIPE_SECRET_KEY: FAKE_SK }); assert.strictEqual(B.mode(), 'test'); assert.throws(() => B.getStripe()); }
  });
  await t('STRIPE_MODE=live accepts sk_live_ and rk_live_', () => {
    reset({ STRIPE_MODE: 'live', STRIPE_LIVE_SECRET_KEY: FAKE_RK }); assert.strictEqual(B.mode(), 'live'); assert.ok(B.getStripe());
    reset({ STRIPE_MODE: 'live', STRIPE_SECRET_KEY: FAKE_SK }); assert.ok(B.getStripe(), 'falls back to STRIPE_SECRET_KEY');
  });
  await t('STRIPE_MODE=live refuses test keys and junk', () => {
    reset({ STRIPE_MODE: 'live', STRIPE_LIVE_SECRET_KEY: FAKE_TEST }); assert.throws(() => B.getStripe(), /live key/);
    reset({ STRIPE_MODE: 'live', STRIPE_LIVE_SECRET_KEY: 'whatever' }); assert.throws(() => B.getStripe(), /live key/);
    reset({ STRIPE_MODE: 'live' }); assert.strictEqual(B.getStripe(), null, 'no key at all = Stripe disabled, not a crash');
  });
  await t('webhook secret follows the mode', () => {
    reset({ STRIPE_WEBHOOK_SECRET: 'whsec_test', STRIPE_LIVE_WEBHOOK_SECRET: 'whsec_live' }); assert.strictEqual(B.webhookSecret(), 'whsec_test');
    reset({ STRIPE_MODE: 'live', STRIPE_WEBHOOK_SECRET: 'whsec_test', STRIPE_LIVE_WEBHOOK_SECRET: 'whsec_live' }); assert.strictEqual(B.webhookSecret(), 'whsec_live');
    reset({ STRIPE_MODE: 'live', STRIPE_WEBHOOK_SECRET: 'whsec_test' }); assert.strictEqual(B.webhookSecret(), 'whsec_test', 'fallback only if no live secret');
  });
  await t('live catalog uses the configured price, verifies it, and never creates anything', async () => {
    reset({ STRIPE_MODE: 'live', STRIPE_LIVE_SECRET_KEY: FAKE_RK, STRIPE_LIVE_PRICE_ID: 'price_live_1' });
    const calls = []; const good = { id: 'price_live_1', livemode: true, active: true, currency: 'usd', unit_amount: 299, recurring: { interval: 'month', interval_count: 1 }, product: 'prod_live_1', lookup_key: 'x' };
    const fake = (price) => ({ prices: { retrieve: async (id) => { calls.push('retrieve ' + id); return price; }, create: async () => { calls.push('CREATE price'); }, list: async () => { calls.push('LIST'); return { data: [] }; } }, products: { create: async () => { calls.push('CREATE product'); } } });
    B.getStripe._client = fake(good); B.getStripe._mode = 'live';
    const c = await B.ensureCatalog(); assert.strictEqual(c.priceId, 'price_live_1'); assert.strictEqual(c.productId, 'prod_live_1'); assert.deepStrictEqual(calls, ['retrieve price_live_1']);
    for (const bad of [{ ...good, unit_amount: 500 }, { ...good, active: false }, { ...good, livemode: false }, { ...good, currency: 'eur' }, { ...good, recurring: { interval: 'year' } }, { ...good, recurring: { interval: 'month', interval_count: 3 } }]) {
      B.getStripe._client = fake(bad); B.getStripe._mode = 'live'; await assert.rejects(() => B.ensureCatalog(), /not an active live \$2\.99\/month/);
    }
    reset({ STRIPE_MODE: 'live', STRIPE_LIVE_SECRET_KEY: FAKE_RK }); B.getStripe._client = fake(good); B.getStripe._mode = 'live';
    await assert.rejects(() => B.ensureCatalog(), /STRIPE_LIVE_PRICE_ID/);
    assert.ok(!calls.some((x) => /CREATE|LIST/.test(x)), 'live mode never creates or lists the catalog');
  });
  reset(saved);
  console.log(failed ? `${failed} stripe-mode check(s) failed` : 'all stripe-mode tests passed'); process.exit(failed ? 1 : 0);
})();
