// Stripe helpers. Keys are read from process.env only and are never logged.
// Default (STRIPE_MODE unset or anything but "live") is TEST mode: all API calls are refused unless the key
// starts with sk_test_. LIVE mode requires STRIPE_MODE=live set explicitly; it then accepts only sk_live_ or
// rk_live_ keys (STRIPE_LIVE_SECRET_KEY, falling back to STRIPE_SECRET_KEY), reads STRIPE_LIVE_WEBHOOK_SECRET and
// STRIPE_LIVE_PRICE_ID, and never auto-creates products or prices (the live catalog is provisioned once, by hand).
const LOOKUP_KEY = 'freeroundup_premium_monthly';
const PRODUCT_NAME = 'YupFree Premium';
const UNIT_AMOUNT = 299;

const isLive = () => process.env.STRIPE_MODE === 'live';
const mode = () => (isLive() ? 'live' : 'test');

function readKey() {
  if (isLive()) {
    const key = process.env.STRIPE_LIVE_SECRET_KEY || process.env.STRIPE_SECRET_KEY;
    if (!key) return null;
    if (!/^(sk|rk)_live_/.test(String(key))) {
      throw new Error('STRIPE_MODE=live requires a live key (sk_live_ or rk_live_). Refusing to make Stripe API calls.');
    }
    return key;
  }
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  if (!String(key).startsWith('sk_test_')) {
    throw new Error('STRIPE_SECRET_KEY must start with sk_test_ (set STRIPE_MODE=live to use a live key). Refusing to make Stripe API calls.');
  }
  return key;
}
const readTestKey = readKey; // kept for older callers

function webhookSecret() {
  return isLive() ? (process.env.STRIPE_LIVE_WEBHOOK_SECRET || process.env.STRIPE_WEBHOOK_SECRET || '') : (process.env.STRIPE_WEBHOOK_SECRET || '');
}

function getStripe() {
  const key = readKey();
  if (!key) return null;
  if (!getStripe._client || getStripe._mode !== mode()) { getStripe._client = require('stripe')(key); getStripe._mode = mode(); }
  return getStripe._client;
}

function enabled() {
  try { return Boolean(getStripe()); } catch { return false; }
}

function periodEndIso(sub) {
  const ts = sub?.current_period_end || sub?.items?.data?.[0]?.current_period_end || 0;
  return ts ? new Date(ts * 1000).toISOString() : null;
}

function subStatus(sub) {
  if (!sub) return { status: 'free', mode: 'stripe' };
  if (sub.status === 'canceled' || sub.status === 'incomplete_expired' || sub.status === 'unpaid') {
    return { status: sub.status === 'canceled' ? 'canceled' : sub.status, id: sub.id, mode: 'stripe', currentPeriodEnd: periodEndIso(sub) };
  }
  if (sub.cancel_at_period_end) {
    return { status: 'canceling', id: sub.id, mode: 'stripe', currentPeriodEnd: periodEndIso(sub) };
  }
  return {
    status: sub.status === 'trialing' ? 'trialing' : 'active',
    id: sub.id,
    mode: 'stripe',
    currentPeriodEnd: periodEndIso(sub),
    startedAt: sub.start_date ? new Date(sub.start_date * 1000).toISOString() : undefined,
  };
}

async function ensureCatalog() {
  const stripe = getStripe();
  if (!stripe) return null;

  if (isLive()) {
    // Live: use the configured price, verify it is the $2.99/month USD recurring price, and never create anything.
    const id = process.env.STRIPE_LIVE_PRICE_ID || process.env.STRIPE_PRICE_ID;
    if (!id) throw new Error('STRIPE_MODE=live needs STRIPE_LIVE_PRICE_ID (the live $2.99/month price).');
    const price = await stripe.prices.retrieve(id);
    if (!price.livemode || !price.active || price.currency !== 'usd' || price.unit_amount !== UNIT_AMOUNT || price.recurring?.interval !== 'month' || (price.recurring?.interval_count || 1) !== 1) {
      throw new Error('STRIPE_LIVE_PRICE_ID is not an active live $2.99/month USD recurring price.');
    }
    const productId = typeof price.product === 'string' ? price.product : price.product.id;
    return { productId, priceId: price.id, lookupKey: price.lookup_key, unitAmount: price.unit_amount, currency: price.currency };
  }

  const listed = await stripe.prices.list({ lookup_keys: [LOOKUP_KEY], expand: ['data.product'], limit: 1 });
  if (listed.data[0]) {
    const price = listed.data[0].active ? listed.data[0] : await stripe.prices.update(listed.data[0].id, { active: true });
    const productId = typeof price.product === 'string' ? price.product : price.product.id;
    return { productId, priceId: price.id, lookupKey: LOOKUP_KEY, unitAmount: price.unit_amount, currency: price.currency };
  }

  let product = null;
  for await (const p of stripe.products.list({ limit: 100, active: true })) {
    if (p.metadata?.app === 'yupfree' || p.metadata?.app === 'freeroundup' || p.name === PRODUCT_NAME || p.name === 'FreeRoundup Premium') { product = p; break; }
  }
  if (!product) {
    product = await stripe.products.create({
      name: PRODUCT_NAME,
      description: 'YupFree Premium (optional): “Alert me when it’s free” wanted-item alerts and saved searches. Searching is always free. $2.99/month, cancel anytime; access continues until the end of the billing period.',
      metadata: { app: 'yupfree', plan: 'premium_monthly' },
    });
  }

  const price = await stripe.prices.create({
    product: product.id,
    currency: 'usd',
    unit_amount: UNIT_AMOUNT,
    recurring: { interval: 'month' },
    lookup_key: LOOKUP_KEY,
    metadata: { app: 'yupfree', plan: 'premium_monthly' },
    nickname: 'Premium monthly',
  });
  return { productId: product.id, priceId: price.id, lookupKey: LOOKUP_KEY, unitAmount: price.unit_amount, currency: price.currency };
}

async function resolvePriceId() {
  if (resolvePriceId._id) return resolvePriceId._id;
  const catalog = await ensureCatalog();
  if (!catalog) throw new Error('Stripe is not configured');
  resolvePriceId._id = catalog.priceId;
  return catalog.priceId;
}

async function ensureCustomer(user) {
  const stripe = getStripe();
  if (user.stripeCustomerId) {
    try {
      const existing = await stripe.customers.retrieve(user.stripeCustomerId);
      if (existing && !existing.deleted) return existing.id;
    } catch { /* create a new one below */ }
  }
  const customer = await stripe.customers.create({
    email: user.email,
    name: user.name || undefined,
    metadata: { app: 'yupfree', userId: user.id },
  });
  return customer.id;
}

async function createCheckoutSession({ user, baseUrl }) {
  const stripe = getStripe();
  const priceId = await resolvePriceId();
  const customerId = await ensureCustomer(user);
  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    customer: customerId,
    client_reference_id: user.id,
    line_items: [{ price: priceId, quantity: 1 }],
    allow_promotion_codes: true,
    success_url: `${baseUrl}/account?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${baseUrl}/pricing?checkout=canceled`,
    subscription_data: { metadata: { app: 'yupfree', userId: user.id } },
    metadata: { app: 'yupfree', userId: user.id },
  });
  return { session, customerId };
}

async function confirmCheckoutSession({ user, sessionId }) {
  const stripe = getStripe();
  if (!sessionId || !String(sessionId).startsWith('cs_')) {
    const err = new Error('Missing or invalid checkout session.');
    err.status = 400;
    throw err;
  }
  const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ['subscription'] });
  if (session.client_reference_id && session.client_reference_id !== user.id) {
    const err = new Error('That checkout session does not belong to this account.');
    err.status = 403;
    throw err;
  }
  const paid = session.status === 'complete' && (session.payment_status === 'paid' || session.payment_status === 'no_payment_required');
  if (!paid || !session.subscription) {
    const err = new Error('Checkout is not complete yet. If you were charged, refresh this page or contact support.');
    err.status = 402;
    throw err;
  }
  const sub = typeof session.subscription === 'string'
    ? await stripe.subscriptions.retrieve(session.subscription)
    : session.subscription;
  return {
    stripeCustomerId: session.customer,
    subscription: { ...subStatus(sub), startedAt: new Date().toISOString() },
  };
}

async function syncUser(user) {
  const stripe = getStripe();
  if (!stripe || !user?.stripeCustomerId) return null;
  const list = await stripe.subscriptions.list({ customer: user.stripeCustomerId, status: 'all', limit: 10 });
  const rank = (s) => {
    if ((s.status === 'active' || s.status === 'trialing' || s.status === 'past_due') && s.cancel_at_period_end) return 3;
    if (s.status === 'active' || s.status === 'trialing') return 4;
    if (s.status === 'past_due') return 2;
    if (s.cancel_at_period_end) return 3;
    return 0;
  };
  const sub = [...list.data].sort((a, b) => rank(b) - rank(a) || b.created - a.created)[0];
  if (!sub) return { subscription: { ...(user.subscription || {}), status: 'free', mode: 'stripe' } };
  return { stripeCustomerId: user.stripeCustomerId, subscription: { ...(user.subscription || {}), ...subStatus(sub) } };
}

/** Rewards: push the next billing date out by `months` (Stripe trial extension; uses whichever mode is active). */
async function extendBillingByMonths(user, months) {
  const stripe = getStripe();
  if (!stripe || !user.subscription?.id) return false;
  const sub = await stripe.subscriptions.retrieve(user.subscription.id);
  if (!['active', 'trialing'].includes(sub.status) || sub.cancel_at_period_end) return false;
  const periodEnd = (sub.current_period_end || sub.items?.data?.[0]?.current_period_end || 0) * 1000;
  const base = Math.max(Date.now(), periodEnd, (sub.trial_end || 0) * 1000);
  const d = new Date(base); d.setMonth(d.getMonth() + months);
  await stripe.subscriptions.update(sub.id, { trial_end: Math.floor(d.getTime() / 1000), proration_behavior: 'none', metadata: { ...(sub.metadata || {}), rewards_extension_months: String(months) } });
  return true;
}

async function cancelAtPeriodEnd(user) {
  const stripe = getStripe();
  if (!user.subscription?.id) {
    const err = new Error('No active Stripe subscription to cancel.');
    err.status = 400;
    throw err;
  }
  const s = await stripe.subscriptions.update(user.subscription.id, { cancel_at_period_end: true });
  return { subscription: { ...user.subscription, ...subStatus(s), canceledAt: new Date().toISOString() } };
}

async function resumeSubscription(user) {
  const stripe = getStripe();
  if (!user.subscription?.id) {
    const err = new Error('No subscription to resume.');
    err.status = 400;
    throw err;
  }
  const s = await stripe.subscriptions.update(user.subscription.id, { cancel_at_period_end: false });
  return { subscription: { ...user.subscription, ...subStatus(s), canceledAt: null } };
}

async function createPortalSession({ user, returnUrl }) {
  const stripe = getStripe();
  if (!user.stripeCustomerId) {
    const err = new Error('No billing account yet. Subscribe first.');
    err.status = 400;
    throw err;
  }
  try {
    const configs = await stripe.billingPortal.configurations.list({ limit: 1, active: true });
    const params = { customer: user.stripeCustomerId, return_url: returnUrl };
    if (configs.data[0]) {
      params.configuration = configs.data[0].id;
    } else {
      const cfg = await stripe.billingPortal.configurations.create({
        business_profile: { headline: 'YupFree billing' },
        features: {
          invoice_history: { enabled: true },
          payment_method_update: { enabled: true },
          subscription_cancel: { enabled: true, mode: 'at_period_end' },
        },
      });
      params.configuration = cfg.id;
    }
    const session = await stripe.billingPortal.sessions.create(params);
    return { url: session.url };
  } catch (e) {
    const err = new Error(e.message || 'Could not open the billing portal. Enable it in the Stripe Dashboard under Settings → Billing → Customer portal.');
    err.status = 400;
    throw err;
  }
}

function applyWebhookEvent(event, auth) {
  const obj = event.data.object;
  if (event.type === 'checkout.session.completed') {
    const u = auth.users().find((x) => x.id === obj.client_reference_id) || auth.users().find((x) => x.stripeCustomerId === obj.customer);
    if (u) auth.updateUser(u.id, { stripeCustomerId: obj.customer, subscription: { status: 'active', id: obj.subscription, mode: 'stripe', startedAt: new Date().toISOString() } });
  } else if (['customer.subscription.updated', 'customer.subscription.deleted', 'customer.subscription.created'].includes(event.type)) {
    const u = auth.users().find((x) => x.stripeCustomerId === obj.customer);
    if (u) auth.updateUser(u.id, { subscription: { ...(u.subscription || {}), ...subStatus(obj) } });
  }
}

module.exports = {
  LOOKUP_KEY, PRODUCT_NAME, UNIT_AMOUNT,
  readKey, readTestKey, isLive, mode, webhookSecret, getStripe, enabled, ensureCatalog, resolvePriceId,
  createCheckoutSession, confirmCheckoutSession, syncUser, extendBillingByMonths,
  cancelAtPeriodEnd, resumeSubscription, createPortalSession,
  periodEndIso, subStatus, applyWebhookEvent,
};
