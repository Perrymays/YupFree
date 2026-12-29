// YupFree prototype server: Express + static frontend.
const express = require('express');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const { runSearch, NO_LOCATION } = require('./src/search');
const { resolveLocation, suggest, nearestZip } = require('./src/geo');
const sources = require('./src/sources');
const auth = require('./src/auth');
const { load, save } = require('./src/store');
const compression = require('compression');
const analytics = require('./src/analytics');
const seo = require('./src/seo');
const campaign = require('./src/campaign-links');
const { cities, bySlug } = require('./src/cities');
const gobig = require('./src/gobig');
const gate = require('./src/gate');

const PORT = Number(process.env.PORT || 3000);
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;
// Search is free and unlimited for everyone (no weekly cap, no sign-up). Only a generous per-network abuse limit applies (see searchAbuse()).
const SEARCH_ABUSE_MAX = Number(process.env.SEARCH_ABUSE_MAX || 90), SEARCH_ABUSE_WINDOW_MS = 5 * 60 * 1000;
const PRICE_CENTS = 299;
const billing = require('./src/stripe');
const rewards = require('./src/rewards');
const exchanges = require('./src/exchanges');
const wanted = require('./src/wanted');
const email = require('./src/email');
const emaillist = require('./src/emaillist');
const tokens = require('./src/tokens');
const profilePhoto = require('./src/profile-photo');
const { safeExchangeLink } = require('./src/safe-link');
const listings = require('./src/listings');
const founders = require('./src/founders');
const looking = require('./src/looking');
const points = require('./src/points');
const pointsRules = require('./src/points-rules');
const { CONFIG: POINTS, isAdmin } = require('./src/points-config');
const emailVerify = require('./src/email-verify');
const FEATURED_DAYS = 3;

const app = express();
app.disable('x-powered-by');
app.use(compression());
const SECURE_COOKIE = /^https:/i.test(process.env.BASE_URL || '') ? '; Secure' : '';
// ---- Baseline security headers, canonical host, health check ----
app.use((req, res, next) => {
  const host = String(req.headers.host || '').toLowerCase();
  if (host.startsWith('www.') && SECURE_COOKIE) return res.redirect(301, `https://${host.slice(4)}${req.originalUrl}`);
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(self)',
  });
  if (SECURE_COOKIE) res.set('Strict-Transport-Security', 'max-age=31536000');
  next();
});
app.get('/health', (req, res) => res.json({ ok: true, uptimeSec: Math.round(process.uptime()) }));

// ---- Stripe webhook (raw body, must come before express.json). Optional on localhost;
// production should set STRIPE_WEBHOOK_SECRET. Checkout success is also confirmed by
// retrieving the Checkout Session on the success redirect.
app.post('/api/stripe/webhook', express.raw({ type: 'application/json' }), (req, res) => {
  const stripeClient = billing.getStripe();
  if (!stripeClient || !billing.webhookSecret()) return res.status(400).send('Stripe webhook is not configured');
  let event;
  try { event = stripeClient.webhooks.constructEvent(req.body, req.headers['stripe-signature'], billing.webhookSecret()); }
  catch (e) { return res.status(400).send(`Webhook error: ${e.message}`); }
  billing.applyWebhookEvent(event, auth);
  res.json({ received: true });
});

app.use('/api/me/photo', express.json({ limit: '8mb' })); // a 5 MB photo is ~6.7 MB as base64
app.use(express.json({ limit: '6mb' }));
// Uploaded photos live on the data volume (DATA_DIR) so they survive redeploys.
const UPLOAD_DIR = path.join(process.env.DATA_DIR || path.join(__dirname, 'data'), 'uploads');
app.use('/uploads', express.static(UPLOAD_DIR));
// ---- SEO: robots, sitemap, city landing pages, short campaign links (all cookie-free) ----
const PAGE_CACHE = 'public, max-age=300';
const sendHtml = (res, html, cache = PAGE_CACHE) => {
  res.set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': cache }).send(html);
};
app.get('/robots.txt', (req, res) => res.type('text/plain').set('Cache-Control', 'public, max-age=3600').send(seo.robotsTxt()));
app.get('/BingSiteAuth.xml', (req, res) => { res.setHeader('Content-Type', 'application/xml'); res.end('<?xml version="1.0"?>\n<users>\n\t<user>850C06BFD11D06534CE247D30E64C30C</user>\n</users>'); });
app.get('/sitemap.xml', (req, res) => res.type('application/xml').set('Cache-Control', 'public, max-age=3600').send(seo.sitemapXml()));
for (const route of Object.keys(seo.guidePages)) app.get(route, (req, res) => { analytics.pageview(req); sendHtml(res, seo.guidePage(route)); });
app.get('/free-stuff', (req, res) => { analytics.pageview(req); sendHtml(res, seo.hubPage()); });
app.get('/free-stuff/:slug', (req, res, next) => {
  const slug = String(req.params.slug).toLowerCase();
  const c = bySlug[slug];
  if (c) {
    if (req.params.slug !== c.slug) return res.redirect(301, `/free-stuff/${c.slug}`);
    analytics.pageview(req); return sendHtml(res, seo.cityPage(c));
  }
  // Go Big expansion city pages (Census places with 50k+ people): hidden until the quality gate passes.
  const e = gobig.expansionBySlug[slug] && gobig.expansionCity(slug);
  if (!e) return next();
  if (req.params.slug !== slug) return res.redirect(301, `/free-stuff/${slug}`);
  const g = gobig.gateCity(slug);
  if (!g.indexable) res.set('X-Robots-Tag', 'noindex, follow');
  analytics.pageview(req); sendHtml(res, seo.cityPage(e, { noindex: !g.indexable }));
});
app.get('/founders', (req, res) => { analytics.pageview(req); res.set('X-Robots-Tag', 'noindex, follow'); sendHtml(res, seo.foundersHubPage(), 'public, max-age=60'); });
app.get('/free-stuff/:slug/founders', (req, res, next) => {
  const slug = String(req.params.slug).toLowerCase();
  if (!founders.isMajor(slug)) return next();
  if (req.params.slug !== slug) return res.redirect(301, `/free-stuff/${slug}/founders`);
  analytics.pageview(req); res.set('X-Robots-Tag', 'noindex, follow'); sendHtml(res, seo.foundersCityPage(founders.majorCity(slug)), 'public, max-age=60');
});
app.get('/free-stuff/:slug/looking', (req, res, next) => {
  const slug = String(req.params.slug).toLowerCase();
  if (!founders.isMajor(slug)) return next();
  if (req.params.slug !== slug) return res.redirect(301, `/free-stuff/${slug}/looking`);
  analytics.pageview(req); res.set('X-Robots-Tag', 'noindex, follow'); sendHtml(res, seo.lookingCityPage(founders.majorCity(slug)), 'public, max-age=60');
});
app.get('/free-stuff/:slug/:cat', (req, res, next) => {
  const slug = String(req.params.slug).toLowerCase(), cat = String(req.params.cat).toLowerCase();
  const k = gate.CAT_BY_SLUG[cat];
  if (!k || !gobig.isTop100(slug)) return next();
  if (req.params.slug !== slug || req.params.cat !== cat) return res.redirect(301, `/free-stuff/${slug}/${cat}`);
  const g = gobig.gateCategory(slug, cat);
  if (!g.indexable) res.set('X-Robots-Tag', 'noindex, follow');
  analytics.pageview(req); sendHtml(res, seo.categoryPage(gobig.cityFor(slug), k, g));
});
app.get('/moving/:slug', (req, res, next) => {
  const slug = String(req.params.slug).toLowerCase();
  if (!gobig.isTop100(slug)) return next();
  if (req.params.slug !== slug) return res.redirect(301, `/moving/${slug}`);
  const g = gobig.gateMoving(slug);
  if (!g.indexable) res.set('X-Robots-Tag', 'noindex, follow');
  analytics.pageview(req); sendHtml(res, seo.movingPage(gobig.cityFor(slug), g));
});
// Live preview for gated pages: reads only the gate index and YupFree posts. It never calls the Trash Nothing API,
// so crawlers rendering hundreds of pages cannot burn the daily quota.
app.get('/api/area-preview', (req, res) => {
  const slug = String(req.query.slug || '').toLowerCase(), kind = String(req.query.kind || 'city');
  const pt = gobig.placeBySlug[slug] || bySlug[slug] ? gobig.pointOf(slug) : null;
  if (!pt) return res.status(404).json({ error: 'Unknown page' });
  const cat = kind === 'category' && gate.CAT_BY_SLUG[req.query.cat] ? String(req.query.cat) : null;
  const radius = cat ? gobig.catRadius(slug) : gobig.radiusOf(slug);
  const results = gate.near({ ...pt, radius, cat }).slice(0, 8)
    .map((l) => ({ title: l.title, url: l.url, source: l.source, distance: l.distance, postedAt: l.postedAt }));
  res.set('Cache-Control', 'public, max-age=300').json({ results });
});
app.get('/go/:code', (req, res) => {
  const l = campaign.byCode[String(req.params.code).toLowerCase()];
  res.set({ 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' });
  if (!l) return res.redirect(302, '/');
  res.redirect(302, `${l.path}?${new URLSearchParams(l.utm).toString()}`);
});
const STATIC_ROUTES = { '/': 'index.html', '/search': 'search.html', '/pricing': 'pricing.html', '/signup': 'signup.html', '/login': 'login.html', '/account': 'account.html', '/post': 'post.html', '/safety': 'safety.html', '/faq': 'faq.html', '/terms': 'terms.html', '/privacy': 'privacy.html', '/community': 'community.html', '/about-data': 'about-data.html', '/about': 'about.html' };
for (const [route, file] of Object.entries(STATIC_ROUTES)) {
  app.get(route, (req, res) => {
    analytics.pageview(req);
    if (seo.STATIC_META[route]?.noindex) res.set('X-Robots-Tag', 'noindex, follow');
    sendHtml(res, seo.staticPage(route, file), 'public, max-age=60');
  });
}
const IMG_LONG = /\.(jpg|jpeg|png|svg|webp|gif|ico)$/i;
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'], setHeaders: (res, f) => { res.setHeader('Cache-Control', IMG_LONG.test(f) ? 'public, max-age=604800' : 'public, max-age=300'); } }));

// ---- Device + network fingerprints (hashed) used only to flag suspicious same-person pickups ----
const SECRET_FP = process.env.SESSION_SECRET || 'dev-only-change-me';
app.use('/api', (req, res, next) => {
  let dev = auth.parseCookies(req).fr_dev;
  if (!dev) { dev = crypto.randomUUID(); res.append('Set-Cookie', `fr_dev=${dev}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 365 * 2}${SECURE_COOKIE}`); }
  req.devId = dev; next();
});
const ctxOf = (req) => ({ dev: req.devId, ip: crypto.createHash('sha256').update(`${SECRET_FP}|${req.headers['fly-client-ip'] || req.ip || ''}`).digest('hex').slice(0, 16) });
function touchSeen(user, req) {
  if (!user) return user;
  const c = ctxOf(req), seen = user.seen || {};
  const add = (arr, v) => [v, ...(arr || []).filter((x) => x !== v)].slice(0, 12);
  return auth.updateUser(user.id, { seen: { ips: add(seen.ips, c.ip), devs: add(seen.devs, c.dev) } }) || user;
}
const userById = (id) => auth.users().find((u) => u.id === id);
const sendErr = (res, e) => res.status(e.status || 500).json({ error: e.error || 'Something went wrong. Try again.' });
// Add the giver's public rating to community listings and never expose the raw account id.
function decorate(results) {
  const users = auth.users(), cache = {};
  return results.map((l) => {
    if (l.source !== 'community' || !l.userId) return l;
    const { userId, ...rest } = l;
    const u = users.find((x) => x.id === userId);
    cache[userId] = cache[userId] || exchanges.stats(userId);
    return { ...rest, poster: { id: userId, name: exchanges.displayName(u), founder: founders.badgeForListing(l, userId), ...cache[userId] } };
  });
}

// ---- Search access: free and unlimited, no sign-up. Anti-abuse only: a generous per-network burst limit (not a user-visible cap). ----
const searchHits = new Map();
function searchAbuse(req) {
  const key = ctxOf(req).ip, now = Date.now(), hits = (searchHits.get(key) || []).filter((t) => now - t < SEARCH_ABUSE_WINDOW_MS);
  if (hits.length >= SEARCH_ABUSE_MAX) { searchHits.set(key, hits); return true; }
  hits.push(now); searchHits.set(key, hits); return false;
}
setInterval(() => { const now = Date.now(); for (const [k, v] of searchHits) if (!v.some((t) => now - t < SEARCH_ABUSE_WINDOW_MS)) searchHits.delete(k); }, 60e3).unref();
function searchUsage(req) { return { premium: auth.isPremium(auth.currentUser(req)), unlimited: true }; }

// ---- Search ----
// Validate a typed location (the search page checks this first).
app.get('/api/location', (req, res) => {
  const location = resolveLocation(req.query.loc);
  if (!location) return res.status(400).json({ error: NO_LOCATION });
  res.json({ location });
});
app.get('/api/search', async (req, res) => {
  if (!resolveLocation(req.query.loc)) return res.status(400).json({ error: NO_LOCATION });
  if (searchAbuse(req)) return res.status(429).json({ error: 'You are searching very fast. Please wait a minute and try again.' });
  const usage = searchUsage(req);
  const out = await runSearch({ loc: req.query.loc, radius: req.query.radius, q: req.query.q || '', desc: req.query.desc || '', category: req.query.category || '', noCorrect: req.query.nocorrect === '1' });
  if (out.error) return res.status(400).json(out);
  analytics.event(req, 'search');
  out.results = decorate(out.results);
  res.json({ ...out, usage });
});

// Offline place autocomplete (cities and ZIPs from the bundled GeoNames data). No external calls.
app.get('/api/places', (req, res) => { res.set('Cache-Control', 'public, max-age=3600'); res.json({ places: suggest(req.query.q, 8) }); });
app.get('/api/nearest-zip', (req, res) => {
  const hit = nearestZip(req.query.lat, req.query.lon);
  if (!hit) return res.status(400).json({ error: 'Could not match that location to a US ZIP code.' });
  res.json({ zip: hit.zip, label: hit.label, city: hit.city, st: hit.st });
});
app.get('/api/featured', async (req, res) => {
  const out = await runSearch({ loc: req.query.loc || '60614', radius: 30 });
  const seen = new Set();
  res.json({ results: decorate((out.results || []).filter((l) => !seen.has(l.title) && seen.add(l.title)).slice(0, 8)) });
});
app.get('/api/city-featured', (req, res) => {
  const slug = String(req.query.slug || '').toLowerCase();
  const c = bySlug[slug] || gobig.expansionCity(slug);
  if (!c) return res.status(404).json({ error: 'Unknown city' });
  const pt = gobig.pointOf(slug);
  const radius = c.radius || gobig.radiusOf(slug) || 15;
  const cutoff = Date.now() - FEATURED_DAYS * 864e5;
  const newest = sources.community().all()
    .filter((l) => l && !l.removed && !l.pickedUpAt && l.status !== 'unavailable' && !l.sample && l.source === 'community' && new Date(l.postedAt).getTime() >= cutoff)
    .map((l) => ({ l, d: pt && Number.isFinite(l.lat) ? require('./src/geo').milesBetween(pt, l) : 999 }))
    .filter((x) => x.d <= radius)
    .sort((a, b) => new Date(b.l.postedAt) - new Date(a.l.postedAt))[0];
  if (!newest) return res.json({ listing: null, days: FEATURED_DAYS });
  const [decorated] = decorate([newest.l]);
  res.json({ listing: { id: decorated.id, title: decorated.title, image: decorated.image, neighborhood: decorated.neighborhood, postedAt: decorated.postedAt, zip: decorated.zip, poster: decorated.poster }, days: FEATURED_DAYS });
});
app.get('/api/major-city', (req, res) => {
  const loc = resolveLocation(req.query.loc);
  if (!loc) return res.status(400).json({ error: 'No location found. Enter a city, state, or ZIP code.' });
  const city = founders.cityForListing({ zip: loc.code, lat: loc.lat, lon: loc.lon });
  res.json({ city: city ? { slug: city.slug, name: city.name, st: city.st, zip: city.zip } : null });
});
app.get('/api/founders', (req, res) => {
  res.set('Cache-Control', 'public, max-age=30');
  res.json({ cities: founders.hub(auth.users()), cap: founders.CAP });
});
app.get('/api/founders/:slug', (req, res) => {
  const list = founders.publicList(req.params.slug, auth.users());
  if (!list) return res.status(404).json({ error: 'That city does not have a founders list.' });
  const u = auth.currentUser(req);
  res.set('Cache-Control', 'no-store');
  res.json({ ...list, canOptIn: Boolean(u && founders.canOptIn(u.id, req.params.slug)), optedIn: Boolean(u && founders.isPublicFounder(u.id, String(req.params.slug).toLowerCase())) });
});
app.post('/api/founders/opt-in', (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in first.' });
  try { res.json(founders.setOptIn({ user: u, slug: req.body?.slug, optIn: req.body?.optIn !== false && req.body?.optIn !== 'false' })); }
  catch (e) { sendErr(res, e); }
});
app.get('/api/looking', (req, res) => {
  try {
    const u = auth.currentUser(req);
    res.set('Cache-Control', 'no-store');
    res.json(looking.listFor(req.query.slug, auth.users(), u && u.id));
  } catch (e) { sendErr(res, e); }
});
app.post('/api/looking', (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in to post what you are looking for.' });
  if (limited(`looking:${u.id}`, 8, 3600e3) || limited(`looking-ip:${ctxOf(req).ip}`, 16, 3600e3)) return tooMany(res);
  try { res.json({ request: looking.add({ user: u, slug: req.body?.slug, item: req.body?.item, note: req.body?.note }) }); }
  catch (e) { sendErr(res, e); }
});
app.delete('/api/looking/:id', (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in first.' });
  try { res.json(looking.remove({ id: req.params.id, user: u })); } catch (e) { sendErr(res, e); }
});
app.post('/api/looking/:id/report', (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in to report a post.' });
  if (limited(`lookingrep:${u.id}`, 10, 3600e3)) return tooMany(res);
  try { res.json(looking.report({ id: req.params.id, user: u, reason: req.body?.reason })); } catch (e) { sendErr(res, e); }
});
app.get('/api/sources', (req, res) => res.json(sources.all().map((a) => ({ id: a.id, name: a.name, kind: a.kind, enabled: a.enabled(), legalBasis: a.legalBasis }))));
app.get('/api/config', (req, res) => res.json({ priceCents: PRICE_CENTS, unlimitedSearch: true, stripe: billing.enabled(), termsVersion: auth.TERMS_VERSION, trashNothing: Boolean(process.env.TRASHNOTHING_API_KEY), rewards: rewards.enabled(), points: points.publicConfig(), emailAlerts: email.enabled(), wantedMax: wanted.MAX_ALERTS, llmSpell: Boolean(process.env.LLM_SPELL_URL && process.env.LLM_API_KEY) }));

// Simple in-memory rate limiter: key -> recent timestamps.
const rlHits = new Map();
function limited(key, max, windowMs) {
  const now = Date.now(), hits = (rlHits.get(key) || []).filter((t) => now - t < windowMs);
  if (hits.length >= max) { rlHits.set(key, hits); return true; }
  hits.push(now); rlHits.set(key, hits); return false;
}
setInterval(() => { const now = Date.now(); for (const [k, v] of rlHits) if (!v.some((t) => now - t < 3600e3)) rlHits.delete(k); }, 600e3).unref();
const tooMany = (res) => res.status(429).json({ error: 'Too many attempts. Please wait a few minutes and try again.' });

// ---- Accounts (clickwrap: must agree to Terms + Privacy) ----
app.post('/api/signup', async (req, res) => {
  if (limited(`signup:${ctxOf(req).ip}`, 20, 3600e3)) return tooMany(res);
  const { name = '', email = '', password = '', confirmPassword, agreeTerms, agreeAge } = req.body || {};
  if (!agreeTerms) return res.status(400).json({ error: 'You must agree to the Terms of Use and Privacy Policy to create an account.' });
  if (!agreeAge) return res.status(400).json({ error: 'You must confirm you are at least 18 years old.' });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (String(password).length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  if (confirmPassword !== undefined && String(confirmPassword) !== String(password)) return res.status(400).json({ error: 'The passwords don’t match. Re-enter the same password in both boxes.', field: 'confirmPassword' });
  const all = auth.users();
  if (all.some((u) => u.email.toLowerCase() === email.toLowerCase())) return res.status(409).json({ error: 'An account with that email already exists. Log in instead.' });
  const user = {
    id: crypto.randomUUID(), name: String(name).slice(0, 80), email: email.toLowerCase(), password: auth.hashPassword(password),
    createdAt: new Date().toISOString(), subscription: { status: 'free' }, alerts: [],
    // Which marketing link (UTM tags the visitor arrived with) led to this signup, if any. No tracking cookie is involved.
    acq: analytics.sanitizeAcq(req.body && req.body.acq),
    // Clickwrap audit trail: what they agreed to, when, and from where.
    consent: { termsVersion: auth.TERMS_VERSION, privacyVersion: auth.TERMS_VERSION, agreedAt: new Date().toISOString(), ip: req.ip, userAgent: req.headers['user-agent'] || '', ageConfirmed: true },
  };
  user.seen = { ips: [ctxOf(req).ip], devs: [ctxOf(req).dev] };
  user.emailVerified = false;
  all.push(user); auth.saveUsers(all); auth.setSession(res, user); analytics.event(req, 'signup');
  try { await sendVerifyEmail(user); } catch { /* signup still succeeds if mail fails */ }
  res.json({ user: auth.publicUser(auth.users().find((x) => x.id === user.id) || user) });
});
app.post('/api/login', (req, res) => {
  const { email = '', password = '' } = req.body || {};
  const em = String(email).toLowerCase(), ipk = `login-ip:${ctxOf(req).ip}`, ek = `login-email:${em}`;
  const recent = (k, w) => (rlHits.get(k) || []).filter((t) => Date.now() - t < w).length;
  if (recent(ipk, 900e3) >= 30 || recent(ek, 900e3) >= 10) return tooMany(res);
  const u = auth.users().find((x) => x.email === em);
  if (!u || !auth.checkPassword(password, u.password)) { limited(ipk, 1e9, 900e3); limited(ek, 1e9, 900e3); return res.status(401).json({ error: 'Wrong email or password.' }); }
  touchSeen(u, req); auth.setSession(res, u); res.json({ user: auth.publicUser(u) });
});
app.post('/api/logout', (req, res) => { auth.clearSession(res); res.json({ ok: true }); });
app.get('/api/me', async (req, res) => {
  let u = auth.currentUser(req);
  if (u && billing.enabled() && u.stripeCustomerId) {
    try {
      const patch = await billing.syncUser(u);
      if (patch) u = auth.updateUser(u.id, patch) || u;
    } catch { /* keep cached subscription if Stripe is unreachable */ }
  }
  res.json({ user: auth.publicUser(u), premium: auth.isPremium(u), pendingPickups: u ? exchanges.pendingFor(u.id).length : 0, wantedUnread: u ? wanted.notes.unread(u.id) : 0, founderAsk: u ? founders.pendingAsk(u.id) : null, founderCities: u ? founders.founderCities(u.id) : [] });
});

// ---- Subscription: $2.99/month, cancel anytime ----
app.post('/api/checkout', async (req, res) => {
  const u = auth.currentUser(req);
  if (!u) return res.status(401).json({ error: 'Create an account first.', redirect: '/signup?next=checkout' });
  if (!req.body?.agreeAutoRenew) return res.status(400).json({ error: 'Please confirm you understand the subscription renews monthly until you cancel.' });
  auth.updateUser(u.id, { autoRenewConsent: { agreedAt: new Date().toISOString(), text: '$2.99/month, renews automatically each month until canceled. Cancel anytime in Account.' } });
  if (billing.enabled()) {
    try {
      const { session, customerId } = await billing.createCheckoutSession({ user: u, baseUrl: BASE_URL });
      auth.updateUser(u.id, { stripeCustomerId: customerId });
      return res.json({ url: session.url });
    } catch (e) {
      return res.status(e.status || 500).json({ error: e.message || 'Could not start checkout.' });
    }
  }
  // Demo mode (no Stripe test key): simulate an active subscription so the flow can be tested.
  const end = new Date(); end.setMonth(end.getMonth() + 1);
  auth.updateUser(u.id, { subscription: { status: 'active', mode: 'demo', startedAt: new Date().toISOString(), currentPeriodEnd: end.toISOString() } });
  res.json({ url: '/account?checkout=success&demo=1' });
});

// Confirm a completed Checkout Session (used on the success redirect; webhooks cannot reach localhost).
app.post('/api/checkout/confirm', async (req, res) => {
  const u = auth.currentUser(req);
  if (!u) return res.status(401).json({ error: 'Log in first.' });
  if (!billing.enabled()) return res.json({ user: auth.publicUser(u), premium: auth.isPremium(u) });
  try {
    const patch = await billing.confirmCheckoutSession({ user: u, sessionId: req.body?.sessionId });
    const updated = auth.updateUser(u.id, patch);
    res.json({ user: auth.publicUser(updated), premium: auth.isPremium(updated) });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message || 'Could not confirm checkout.' });
  }
});

// One-click online cancellation (FTC "click to cancel"): cancel at period end.
app.post('/api/cancel', async (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in first.' });
  const sub = u.subscription || {};
  try {
    if (billing.enabled() && sub.mode === 'stripe' && sub.id) {
      const patch = await billing.cancelAtPeriodEnd(u);
      auth.updateUser(u.id, patch);
    } else {
      auth.updateUser(u.id, { subscription: { ...sub, status: 'canceling', canceledAt: new Date().toISOString() } });
    }
    res.json({ ok: true, message: 'Your subscription is canceled. You keep Premium until the end of the current billing period and will not be charged again.' });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message || 'Could not cancel.' });
  }
});
app.post('/api/resume', async (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in first.' });
  try {
    if (billing.enabled() && u.subscription?.mode === 'stripe' && u.subscription?.id) {
      const patch = await billing.resumeSubscription(u);
      auth.updateUser(u.id, patch);
    } else if (u.subscription?.mode === 'demo') {
      auth.updateUser(u.id, { subscription: { ...u.subscription, status: 'active', canceledAt: null } });
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message || 'Could not resume.' });
  }
});
app.post('/api/billing-portal', async (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in first.' });
  if (!billing.enabled()) return res.status(400).json({ error: 'Billing portal is available when Stripe is configured.' });
  try {
    const { url } = await billing.createPortalSession({ user: u, returnUrl: `${BASE_URL}/account` });
    res.json({ url });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message || 'Could not open the billing portal.' });
  }
});

// ---- Saved searches / alerts (Premium) ----
app.get('/api/alerts', (req, res) => { const u = auth.currentUser(req); res.json({ alerts: u?.alerts || [], premium: auth.isPremium(u) }); });
app.post('/api/alerts', (req, res) => {
  const u = auth.currentUser(req);
  if (!u) return res.status(401).json({ error: 'Log in to save searches.' });
  if (!auth.isPremium(u)) return res.status(402).json({ error: 'Saved searches are a Premium feature ($2.99/month). Searching itself is always free.' });
  const { loc, radius, q = '', desc = '' } = req.body || {};
  if (!resolveLocation(loc)) return res.status(400).json({ error: NO_LOCATION });
  const alert = { id: crypto.randomUUID(), loc, radius: Number(radius) || 10, q, desc, createdAt: new Date().toISOString(), lastCheckedAt: new Date().toISOString(), seen: [] };
  auth.updateUser(u.id, { alerts: [...(u.alerts || []), alert].slice(-20) });
  res.json({ alert });
});
app.delete('/api/alerts/:id', (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in first.' });
  auth.updateUser(u.id, { alerts: (u.alerts || []).filter((a) => a.id !== req.params.id) }); res.json({ ok: true });
});

// Background alert checker: finds new matches. Delivery (email/SMS/push) is a TODO hook.
async function checkAlerts() {
  for (const u of auth.users().filter(auth.isPremium)) {
    let changed = false;
    for (const a of u.alerts || []) {
      const r = await runSearch(a); if (r.error) continue;
      const fresh = r.results.filter((l) => !a.seen.includes(l.id));
      if (fresh.length) { a.seen.push(...fresh.map((l) => l.id)); changed = true; notify(u, a, fresh); }
      a.lastCheckedAt = new Date().toISOString();
    }
    if (changed) auth.updateUser(u.id, { alerts: u.alerts });
  }
}
function notify(user, alert, listings) {
  // TODO: send via email (Postmark/SendGrid) or push. Logged for the prototype.
  const log = load('alert-log.json', []);
  log.push({ at: new Date().toISOString(), userId: user.id, alertId: alert.id, count: listings.length, titles: listings.slice(0, 5).map((l) => l.title) });
  save('alert-log.json', log.slice(-500));
}
setInterval(() => { runWantedScan().catch(() => {}); checkAlerts().catch(() => {}); }, 5 * 60 * 1000).unref();

// ---- Post a free item (first-party listings) ----
// Posting is always free: unlimited listings, no subscription, and search is unlimited for everyone anyway.
const jitter = () => (Math.random() - 0.5) * 0.008;
const publicListing = (l) => {
  if (!l) return null;
  const { userId, ...rest } = l;
  return { ...rest, images: listings.userPhotos(l), status: l.status === 'unavailable' ? 'unavailable' : 'available' };
};
const PHOTO_NEEDED = 'Add a clear photo of yourself first. It helps you and the other person recognize each other at a public pickup spot.';
const needsPhoto = (res) => res.status(403).json({ error: PHOTO_NEEDED, needsPhoto: true });
app.post('/api/listings', (req, res) => {
  const u = auth.currentUser(req);
  if (!u) return res.status(401).json({ error: 'Create a free account to post an item.' });
  if (!auth.hasPhoto(u)) return needsPhoto(res);
  try {
    const b = req.body || {};
    const v = listings.validate(b);
    const photos = listings.applyPhotos({ images: [], category: v.category }, b, UPLOAD_DIR);
    touchSeen(u, req);
    const listing = sources.community().add({
      id: `c-${crypto.randomUUID().slice(0, 8)}`, title: v.title, description: v.description, category: v.category,
      condition: v.condition, pickup: v.pickup, status: 'available',
      image: photos.image, images: photos.images, hasPhoto: photos.hasPhoto,
      neighborhood: v.loc.label, zip: v.loc.code, lat: v.loc.lat + jitter(), lon: v.loc.lon + jitter(),
      postedAt: new Date().toISOString(), source: 'community', sample: false, userId: u.id,
    });
    analytics.event(req, 'listing_posted');
    auth.updateUser(u.id, { lastZip: v.loc.code, lastPlace: v.loc.label });
    const founder = founders.recordListing(listing);
    try { wanted.scan({ only: listing, listings: [listing], users: auth.users(), isPremium: auth.isPremium, onMatch: deliverMatch }); } catch { /* the periodic scan will catch it */ }
    if (!u.emailVerified) sources.community().update(listing.id, { pointsIneligible: true });
    try { reconcilePoints(auth.users().find((x) => x.id === u.id) || u); } catch { /* hourly job retries */ }
    res.json({
      listing: publicListing(listing),
      founderAsk: founder.ask && founder.city ? { slug: founder.city.slug, name: founder.city.name, st: founder.city.st, question: founders.ASK } : null,
    });
  } catch (e) { sendErr(res, e); }
});
app.get('/api/listings/:id', (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in first.' });
  const l = sources.community().all().find((x) => x.id === req.params.id);
  if (!l || l.removed || l.userId !== u.id) return res.status(404).json({ error: 'Listing not found.' });
  const confirmed = listings.isConfirmed(exchanges.all(), l.id);
  res.json({ listing: { ...publicListing(l), canEdit: !confirmed, confirmed } });
});
app.patch('/api/listings/:id', (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in first.' });
  const l = sources.community().all().find((x) => x.id === req.params.id);
  if (!l || l.removed || l.userId !== u.id) return res.status(404).json({ error: 'Listing not found.' });
  if (listings.isConfirmed(exchanges.all(), l.id)) return res.status(409).json({ error: "This listing can't be edited after the pickup was confirmed." });
  try {
    const b = req.body || {};
    const v = listings.validate(b, { statusRequired: true });
    const zipChanged = v.loc.code !== l.zip;
    const photos = listings.applyPhotos(l, { ...b, category: v.category }, UPLOAD_DIR);
    const patch = {
      title: v.title, description: v.description, category: v.category, condition: v.condition, pickup: v.pickup,
      status: v.status, zip: v.loc.code, neighborhood: zipChanged ? v.loc.label : l.neighborhood,
      lat: zipChanged ? v.loc.lat + jitter() : l.lat, lon: zipChanged ? v.loc.lon + jitter() : l.lon,
      image: photos.image, images: photos.images, hasPhoto: photos.hasPhoto, updatedAt: new Date().toISOString(),
      unavailableAt: v.status === 'unavailable' ? (l.unavailableAt || new Date().toISOString()) : undefined,
    };
    const changed = listings.materialChange(l, { ...l, ...patch });
    const updated = sources.community().update(l.id, patch);
    try { reconcilePoints(u); } catch { /* hourly job retries */ }
    listings.unlinkRemoved(l, updated, UPLOAD_DIR);
    if (changed && updated && !updated.removed && !updated.pickedUpAt && updated.status !== 'unavailable') {
      try { wanted.scan({ only: updated, listings: [updated], users: auth.users(), isPremium: auth.isPremium, onMatch: deliverMatch }); } catch { /* periodic scan */ }
    }
    res.json({ listing: publicListing(updated) });
  } catch (e) { sendErr(res, e); }
});
app.post('/api/listings/:id/report', (req, res) => {
  const u = auth.currentUser(req);
  if (!u) return res.status(401).json({ error: 'Log in to report a listing.', login: true });
  const l = sources.community().all().find((x) => x.id === req.params.id);
  if (!l || l.removed) return res.status(404).json({ error: 'Listing not found.' });
  if (l.userId === u.id) return res.status(400).json({ error: "You can't report your own listing." });
  if (limited(`report:${u.id}`, 10, 3600e3) || limited(`report-ip:${ctxOf(req).ip}`, 20, 3600e3)) return tooMany(res);
  const reason = String(req.body?.reason || '').trim().slice(0, 300);
  if (reason.length < 3) return res.status(400).json({ error: "Please say what's wrong with this listing." });
  const log = load('reports.json', []);
  if (log.some((r) => r.id === req.params.id && r.userId === u.id)) return res.status(409).json({ error: 'You already reported this listing. Thanks, our team will review it.' });
  log.push({ id: req.params.id, userId: u.id, reason, at: new Date().toISOString() });
  save('reports.json', log);
  const owner = userById(l.userId);
  if (owner) { try { reconcilePoints(owner); } catch { /* hourly job retries */ } }
  res.json({ ok: true });
});


// ---- My listings + rewards ----
app.get('/api/my-listings', (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in first.' });
  const approved = new Set((u.rewards && u.rewards.approvedIds) || []);
  const reported = new Set((load('reports.json', [])).map((r) => r.id));
  const ex = exchanges.all();
  const list = sources.community().all().filter((l) => l.userId === u.id && !l.removed)
    .map((l) => {
      const xs = ex.filter((x) => x.listingId === l.id && x.status !== 'withdrawn' && x.status !== 'declined');
      const picked = xs.find((x) => x.status === 'selected' || x.status === 'confirmed');
      return { id: l.id, title: l.title, postedAt: l.postedAt, neighborhood: l.neighborhood, image: l.image, reported: reported.has(l.id), approved: approved.has(l.id),
        status: l.status === 'unavailable' ? 'unavailable' : 'available', canEdit: !xs.some((x) => x.status === 'confirmed' && !x.voided),
        requestCount: xs.filter((x) => x.status === 'requested').length + (picked ? 1 : 0),
        pickup: picked ? { status: picked.status, name: picked.requesterName, rating: picked.status === 'confirmed' ? picked.rating : undefined } : null };
    });
  res.json({ listings: list, rewardsEnabled: rewards.enabled(), profileId: u.id, ...exchanges.stats(u.id) });
});
app.delete('/api/listings/:id', (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in first.' });
  if (!sources.community().remove(req.params.id, u.id)) return res.status(404).json({ error: 'Listing not found.' });
  try { reconcilePoints(u); } catch { /* hourly job retries */ }
  res.json({ ok: true });
});

// ---- Profile photo (required to post or ask). Stored on the volume, served only to people who may see it. ----
app.post('/api/me/photo', async (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in first.' });
  if (limited(`photo:${u.id}`, 10, 3600e3)) return tooMany(res);
  try {
    const file = await profilePhoto.save(req.body && req.body.photo);
    const old = u.photo && u.photo.file;
    const updated = auth.updateUser(u.id, { photo: { file, at: new Date().toISOString() } });
    profilePhoto.remove(old);
    res.json({ ok: true, user: auth.publicUser(updated) });
  } catch (e) { sendErr(res, e); }
});
app.delete('/api/me/photo', (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in first.' });
  const old = u.photo && u.photo.file; auth.updateUser(u.id, { photo: undefined }); profilePhoto.remove(old);
  res.json({ ok: true });
});
function sendPhoto(res, target) {
  const f = target && auth.hasPhoto(target) && profilePhoto.pathOf(target.photo.file);
  if (!f || !fs.existsSync(f)) return res.status(404).json({ error: 'No photo.' });
  res.set({ 'Cache-Control': 'private, max-age=300', 'X-Robots-Tag': 'noindex', 'Content-Type': 'image/jpeg' }); res.sendFile(f);
}
app.get('/api/users/:id/photo', (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in first.' });
  if (!exchanges.canViewPhoto(u.id, req.params.id)) return res.status(404).json({ error: 'No photo.' });
  sendPhoto(res, userById(req.params.id));
});
// The "item wanted" email carries a signed link to the requester's photo (works only while their request is open).
app.get('/api/photo-link/:token', (req, res) => {
  const raw = req.params.token;
  const rphoto = tokens.verify(raw, 'rphoto');
  if (rphoto) {
    const [rid, pid] = rphoto.split('_');
    if (!exchanges.canViewPhoto(pid, rid)) return res.status(404).json({ error: 'No photo.' });
    return sendPhoto(res, userById(rid));
  }
  const iphoto = tokens.verifyExpiring(raw, 'iphoto');
  if (iphoto) {
    const [viewer, subject] = iphoto.split('_');
    if (!exchanges.canViewPhoto(viewer, subject)) return res.status(404).json({ error: 'No photo.' });
    return sendPhoto(res, userById(subject));
  }
  return res.status(404).json({ error: 'No photo.' });
});
const PHOTO_REPORT_HIDE_AT = 2; // distinct reporters that automatically suspend a photo until moderators review it
app.post('/api/users/:id/photo/report', (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in to report a photo.' });
  const target = userById(req.params.id);
  if (!target || target.id === u.id || !exchanges.canViewPhoto(u.id, target.id) || !auth.hasPhoto(target)) return res.status(404).json({ error: 'Photo not found.' });
  if (limited(`photorep:${u.id}`, 10, 3600e3)) return tooMany(res);
  const reason = String(req.body?.reason || '').trim().slice(0, 300);
  if (reason.length < 3) return res.status(400).json({ error: "Please say what's wrong with this photo (for example: not a clear photo of a person)." });
  const log = load('photo-reports.json', []);
  if (log.some((r) => r.userId === target.id && r.by === u.id && !r.closed)) return res.status(409).json({ error: 'You already reported this photo. Thanks, our team will review it.' });
  log.push({ userId: target.id, by: u.id, listingId: req.body?.listingId ? String(req.body.listingId).slice(0, 40) : undefined, reason, at: new Date().toISOString() });
  save('photo-reports.json', log);
  if (new Set(log.filter((r) => r.userId === target.id && !r.closed).map((r) => r.by)).size >= PHOTO_REPORT_HIDE_AT) auth.updateUser(target.id, { photo: { ...target.photo, suspended: true } });
  res.json({ ok: true });
});

// ---- Requests, pickups, reviews, profiles ----
// Email the lister when someone asks for their item. Never blocks or fails the request: with no email
// provider configured it is logged and recorded as 'off'; provider errors are logged and recorded as 'failed'.
// The wanter's email address is never included here (see email.itemWantedEmail). Emails are shared only
// in the intro email, when the giver picks a requester.
function photoLink(viewerId, subject, subjectHasPhoto) {
  if (!subjectHasPhoto || !viewerId || !subject) return '';
  return `${BASE_URL}/api/photo-link/${tokens.makeExpiring('iphoto', `${viewerId}_${subject.id}`)}`;
}
function notifyLister(listing, x, wanter) {
  const lister = userById(listing.userId);
  if (!lister || !lister.email) return;
  if (!email.enabled()) { exchanges.markNotified(x.id, 'off'); console.warn(`[item-wanted] email NOT sent for request ${x.id}: email provider not configured`); return; }
  if (limited(`wantedmail:${listing.id}`, 10, 86400e3)) { exchanges.markNotified(x.id, 'skipped'); return; }
  const safe = safeExchangeLink(listing.zip, BASE_URL);
  email.send(email.itemWantedEmail({ lister, listing, requesterName: exchanges.displayName(wanter), requesterPhotoUrl: auth.hasPhoto(wanter) ? `${BASE_URL}/api/photo-link/${tokens.make('rphoto', `${wanter.id}_${lister.id}`)}` : '', message: x.message, safeUrl: safe && safe.url, safeLabel: safe && safe.label }))
    .then((r) => { exchanges.markNotified(x.id, r.sent ? 'sent' : 'failed'); if (!r.sent) console.warn(`[item-wanted] email failed for request ${x.id}: ${r.reason}`); })
    .catch((e) => { try { exchanges.markNotified(x.id, 'failed'); } catch { /* ignore */ } console.warn(`[item-wanted] email error for request ${x.id}: ${String(e && e.message).slice(0, 80)}`); });
}
// When the giver picks a requester, email BOTH people an introduction (item, names, photos, safety
// tips, city safe-exchange link, and each other's email). Never blocks the pick: off/failed is logged
// and recorded on the exchange. Phone numbers are never included.
function notifyIntro(listing, x, poster, requester) {
  if (!poster || !requester || !poster.email || !requester.email) return;
  if (!email.enabled()) {
    exchanges.markIntro(x.id, { poster: 'off', requester: 'off' });
    console.warn(`[intro] email NOT sent for pickup ${x.id}: email provider not configured`);
    return;
  }
  const safe = safeExchangeLink(listing && listing.zip, BASE_URL);
  const common = { listing, safeUrl: safe && safe.url, safeLabel: safe && safe.label };
  const posterMsg = email.introEmail({ ...common, toUser: poster, otherName: exchanges.displayName(requester), otherEmail: requester.email, otherPhotoUrl: photoLink(poster.id, requester, auth.hasPhoto(requester)), role: 'poster' });
  const requesterMsg = email.introEmail({ ...common, toUser: requester, otherName: exchanges.displayName(poster), otherEmail: poster.email, otherPhotoUrl: photoLink(requester.id, poster, auth.hasPhoto(poster)), role: 'requester' });
  Promise.all([email.send(posterMsg), email.send(requesterMsg)])
    .then(([a, b]) => {
      exchanges.markIntro(x.id, { poster: a.sent ? 'sent' : 'failed', requester: b.sent ? 'sent' : 'failed' });
      if (!a.sent) console.warn(`[intro] email failed for poster on pickup ${x.id}: ${a.reason}`);
      if (!b.sent) console.warn(`[intro] email failed for requester on pickup ${x.id}: ${b.reason}`);
    })
    .catch((e) => { try { exchanges.markIntro(x.id, { poster: 'failed', requester: 'failed' }); } catch { /* ignore */ } console.warn(`[intro] email error for pickup ${x.id}: ${String(e && e.message).slice(0, 80)}`); });
}
const communityListing = (id) => sources.community().all().find((l) => l.id === id);
app.get('/api/listings/:id/state', (req, res) => {
  const u = auth.currentUser(req), l = communityListing(req.params.id);
  if (!l || l.removed) return res.json({ community: false });
  const xs = exchanges.requestsFor(l.id).filter((x) => x.status !== 'declined');
  const out = { community: true, isOwner: Boolean(u && u.id === l.userId), signedIn: Boolean(u), pickedUp: Boolean(l.pickedUpAt), poster: { id: l.userId, name: exchanges.displayName(userById(l.userId)), founder: founders.badgeForListing(l, l.userId), ...exchanges.stats(l.userId) }, needsPhoto: Boolean(u && !auth.hasPhoto(u)) };
  const mine = u && xs.find((x) => x.requesterId === u.id);
  out.myRequest = mine ? mine.status : null;
  if (mine && ['selected', 'confirmed'].includes(mine.status)) out.poster.hasPhoto = auth.hasPhoto(userById(l.userId)); // shown only once the giver picked you
  if (out.isOwner) out.requests = xs.map((x) => ({ requesterId: x.requesterId, name: x.requesterName, message: x.message, at: x.requestedAt, status: x.status, hasPhoto: auth.hasPhoto(userById(x.requesterId)), rating: x.rating, received: exchanges.all().filter((y) => y.requesterId === x.requesterId && y.status === 'confirmed').length }));
  res.json(out);
});
app.post('/api/listings/:id/request', (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Create a free account or log in to ask for this item.' });
  if (!auth.hasPhoto(u)) return needsPhoto(res);
  try {
    const l = communityListing(req.params.id);
    const x = exchanges.request({ listing: l, user: u, message: req.body?.message, ctx: ctxOf(req), poster: l && userById(l.userId) });
    touchSeen(u, req); res.json({ ok: true, status: x.status });
    notifyLister(l, x, u);
  } catch (e) { sendErr(res, e); }
});
app.delete('/api/listings/:id/request', (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in first.' });
  try { const x = exchanges.withdraw({ listingId: req.params.id, user: u }); if (x.selectedAt) sources.community().update(x.listingId, { pickedUpAt: undefined, pickedUpBy: undefined }); res.json({ ok: true }); } catch (e) { sendErr(res, e); }
});
app.post('/api/listings/:id/pickup', (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in first.' });
  try {
    const l = communityListing(req.params.id), rid = String(req.body?.requesterId || '');
    const requester = userById(rid);
    const x = exchanges.select({ listing: l, poster: u, requesterId: rid, requester, ctx: ctxOf(req) });
    sources.community().update(l.id, { pickedUpAt: x.selectedAt, pickedUpBy: rid }); touchSeen(u, req);
    res.json({ ok: true, name: x.requesterName });
    notifyIntro(l, x, u, requester);
  } catch (e) { sendErr(res, e); }
});
app.post('/api/listings/:id/reopen', (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in first.' });
  try { const l = communityListing(req.params.id); exchanges.reopen({ listing: l, poster: u }); sources.community().update(l.id, { pickedUpAt: undefined, pickedUpBy: undefined }); res.json({ ok: true }); } catch (e) { sendErr(res, e); }
});
app.get('/api/pickups/pending', (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in first.' });
  const ls = sources.community().all();
  res.json({ pickups: exchanges.pendingFor(u.id).map((x) => { const l = ls.find((y) => y.id === x.listingId) || {}; return { id: x.id, title: l.title, image: l.image, poster: exchanges.displayName(userById(x.posterId)), posterId: x.posterId, posterHasPhoto: auth.hasPhoto(userById(x.posterId)), selectedAt: x.selectedAt }; }) });
});
app.post('/api/pickups/:id/confirm', async (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in first.' });
  try {
    const x0 = exchanges.all().find((y) => y.id === req.params.id);
    const x = exchanges.confirm({ id: req.params.id, user: u, rating: req.body?.rating, review: req.body?.review, ctx: ctxOf(req), poster: x0 && userById(x0.posterId) });
    touchSeen(u, req);
    if (rewards.enabled()) { try { await runRewardsFor(x.posterId); } catch { /* hourly job retries */ } }
    const poster = userById(x.posterId);
    if (poster) { try { reconcilePoints(poster); } catch { /* hourly job retries */ } }
    res.json({ ok: true, passItOn: true });
  } catch (e) { sendErr(res, e); }
});
app.post('/api/pickups/:id/decline', (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in first.' });
  try { const x = exchanges.decline({ id: req.params.id, user: u }); sources.community().update(x.listingId, { pickedUpAt: undefined, pickedUpBy: undefined }); res.json({ ok: true }); } catch (e) { sendErr(res, e); }
});
app.get('/api/users/:id/profile', (req, res) => {
  const p = exchanges.profile(req.params.id, auth.users(), sources.community().all());
  if (!p) return res.status(404).json({ error: 'Profile not found.' });
  const citiesFounded = founders.founderCities(req.params.id);
  res.json({ ...p, founder: citiesFounded.length > 0, founderCities: citiesFounded });
});
app.post('/api/reviews/:id/report', (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in to report a review.' });
  try { res.json(exchanges.reportReview({ id: req.params.id, user: u, reason: req.body?.reason })); } catch (e) { sendErr(res, e); }
});
app.get('/u/:id', (req, res) => { analytics.pageview(req); res.set('X-Robots-Tag', 'noindex, follow'); sendHtml(res, fs.readFileSync(path.join(__dirname, 'public', 'profile.html'), 'utf8'), 'public, max-age=60'); });


// ---- Wanted-item alerts ("Alert me when it's free"): Premium; YupFree community + Trash Nothing official API ----
function deliverMatch(user, alert, listing) {
  const wantsEmail = alert.email && email.enabled();
  const n = wanted.notes.add({ userId: user.id, type: 'wanted-match', wantedId: alert.id, wantedName: alert.name, listingId: listing.id, title: listing.title, neighborhood: listing.neighborhood, zip: alert.zip, radius: alert.radius, source: listing.source, url: listing.url || '', email: wantsEmail ? 'queued' : 'off' });
  if (wantsEmail) {
    const unsubUrl = `${BASE_URL}/api/wanted/email-off?t=${encodeURIComponent(tokens.make('wantedoff', alert.id))}`;
    email.send(email.wantedMatchEmail({ user, alert, listing, unsubUrl })).then((r) => wanted.notes.patch(n.id, { email: r.sent ? 'sent' : 'failed' })).catch(() => {});
  }
}
async function listingsForWanted(alert) {
  const community = sources.community().all().filter((l) => !l.removed && !l.pickedUpAt);
  const tnA = sources.trashnothing && sources.trashnothing();
  if (!tnA || !tnA.enabled()) return community;
  const areas = alert
    ? [{ lat: alert.lat, lon: alert.lon, radiusMiles: alert.radius }]
    : (() => {
        const seen = new Set(), out = [];
        for (const a of wanted.all()) {
          if (a.paused || a.lat == null || a.lon == null) continue;
          const k = tnA.cacheKey(a.lat, a.lon, a.radius);
          if (seen.has(k)) continue;
          seen.add(k);
          out.push({ lat: a.lat, lon: a.lon, radiusMiles: a.radius });
        }
        return out;
      })();
  const tn = [];
  for (const loc of areas) {
    try { tn.push(...await tnA.search(loc)); } catch { /* quota, outage, or missing key: skip this area this tick */ }
  }
  return community.concat(tn);
}
async function runWantedScan() {
  const listings = await listingsForWanted();
  return wanted.scan({ listings, users: auth.users(), isPremium: auth.isPremium, onMatch: deliverMatch });
}
const UPSELL = 'Wanted-item alerts are a Premium feature ($2.99/month). They watch YupFree community listings and Trash Nothing posts (official API).';
const alertView = (a, premium) => ({ id: a.id, name: a.name, keywords: a.keywords, identifiers: a.identifiers, exclude: a.exclude, zip: a.zip, label: a.label, radius: a.radius, email: a.email, status: wanted.status(a, premium), matchCount: a.matchCount || 0, lastMatchAt: a.lastMatchAt, createdAt: a.createdAt });
app.get('/api/wanted', (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in to use wanted-item alerts.' });
  const premium = auth.isPremium(u);
  res.json({ premium, max: wanted.MAX_ALERTS, emailChannel: email.enabled() ? 'on' : 'off', alerts: wanted.forUser(u.id).map((a) => alertView(a, premium)), notifications: wanted.notes.forUser(u.id).slice(0, 30) });
});
app.post('/api/wanted', async (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Create a free account and upgrade to Premium to use wanted-item alerts.', upsell: true });
  if (!auth.isPremium(u)) return res.status(402).json({ error: UPSELL, upsell: true });
  try {
    const a = wanted.create(u, req.body || {});
    const now = wanted.currentMatches(a, await listingsForWanted(a)).slice(0, 5).map((l) => ({ id: l.id, title: l.title, source: l.source, url: l.url || '' }));
    res.json({ alert: alertView(a, true), availableNow: now });
  } catch (e) { sendErr(res, e); }
});
app.patch('/api/wanted/:id', (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in first.' });
  try { const a = wanted.patch(req.params.id, u.id, { paused: Boolean(req.body?.paused) }); res.json({ alert: alertView(a, auth.isPremium(u)) }); } catch (e) { sendErr(res, e); }
});
app.delete('/api/wanted/:id', (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in first.' });
  try { wanted.remove(req.params.id, u.id); res.json({ ok: true }); } catch (e) { sendErr(res, e); }
});
app.post('/api/wanted/read', (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in first.' });
  res.json({ marked: wanted.notes.markRead(u.id) });
});
const noticePage = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="google-site-verification" content="hcp77-6nzsEimeJdGmYxfUDkkmQYQR1z82tf_kDeDUI" /><title>${title} · YupFree</title><link rel="icon" href="/img/favicon.svg"><link rel="stylesheet" href="/css/styles.css"></head><body><section class="page-pad"><div class="container" style="max-width:560px"><div class="panel"><h1 style="margin-top:0">${title}</h1>${body}<p><a class="btn btn-green" href="/">Back to YupFree</a></p></div></div></section><script src="/js/app.js"></script></body></html>`;
app.get('/api/wanted/email-off', (req, res) => {
  const id = tokens.verify(req.query.t, 'wantedoff');
  const list = id && load('wanted.json', []); const a = list && list.find((x) => x.id === id);
  if (!a) return res.status(400).send(noticePage('Link not valid', '<p>This link is invalid or expired.</p>'));
  a.email = false; save('wanted.json', list);
  res.send(noticePage('Email alerts turned off', `<p>We will no longer email you about “${String(a.name).replace(/[<>&"]/g, '')}”. You will still see matches in your YupFree account.</p>`));
});

// ---- Opt-in email list (double opt-in ready; sends nothing until an email provider is configured) ----
const fpIp = (req) => crypto.createHash('sha256').update(`${SECRET_FP}|${req.headers['fly-client-ip'] || req.ip || ''}`).digest('hex').slice(0, 16);
const listHits = new Map();
app.post('/api/email-list', (req, res) => {
  const b = req.body || {}, ipHash = fpIp(req);
  if (b.website) return res.json({ ok: true, message: 'Thanks! Check your inbox to confirm.' }); // honeypot: silently ignore bots
  const hits = (listHits.get(ipHash) || []).filter((t) => Date.now() - t < 3600e3); hits.push(Date.now()); listHits.set(ipHash, hits);
  if (hits.length > 8) return res.status(429).json({ error: 'Too many sign-ups from this network. Try again later.' });
  const u = auth.currentUser(req);
  try {
    const { entry, created } = emaillist.subscribe({ email: b.email, consent: b.consent === true, source: b.source, ipHash, userId: u && u.email === emaillist.norm(b.email) ? u.id : undefined, termsVersion: auth.TERMS_VERSION });
    analytics.event(req, 'email_signup');
    sendListConfirmation(entry); // double opt-in: confirmation goes out right away (no-op unless email + MAILING_ADDRESS + EMAIL_LIST_CONFIRMATIONS=on)
    // Same answer whether or not the address was already on the list, so this cannot be used to probe who is subscribed.
    res.json({ ok: true, message: entry.status === 'subscribed' ? 'You are on the list. Thank you!' : 'You are on the list. We will ask you to confirm by email before we send anything.', status: entry.status });
  } catch (e) { sendErr(res, e); }
});
app.get('/api/email-list/me', (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in first.' });
  const e = emaillist.all().find((x) => x.email === u.email);
  res.json({ status: e ? e.status : 'none', unsubscribeUrl: e && e.status !== 'unsubscribed' ? `/unsubscribe?t=${encodeURIComponent(emaillist.unsubscribeToken(e))}` : null, emailEnabled: email.enabled() });
});
// One-click unsubscribe: works from a link (GET) and from mail clients' List-Unsubscribe-Post (POST). No login needed.
app.all('/unsubscribe', (req, res) => {
  const e = emaillist.unsubscribe(req.query.t);
  if (req.method === 'POST') return res.status(e ? 200 : 400).json({ ok: Boolean(e) });
  res.status(e ? 200 : 400).send(e ? noticePage('You are unsubscribed', '<p>We removed this address from the YupFree email list. You will not get marketing emails from us. (Wanted-item alerts you set up yourself are managed in your account.)</p>') : noticePage('Link not valid', '<p>This unsubscribe link is invalid. Email support@yupfree.com and we will remove you.</p>'));
});
async function sendVerifyEmail(user) {
  if (!user || user.emailVerified) return { sent: false };
  const { token } = emailVerify.issue(user, auth);
  const verifyUrl = `${BASE_URL}/verify-email?token=${encodeURIComponent(token)}`;
  if (!email.enabled()) {
    console.warn(`[verify-email] email NOT sent for ${user.id}: email provider not configured`);
    return { sent: false, reason: 'email-disabled' };
  }
  const r = await email.send(email.verifyAccountEmail({ user, verifyUrl }));
  if (!r.sent) console.warn(`[verify-email] email failed for ${user.id}: ${r.reason}`);
  return r;
}
app.get('/verify-email', (req, res) => {
  const result = emailVerify.consume(req.query.token, auth);
  res.status(result.ok ? 200 : 400).send(result.ok
    ? noticePage(result.already ? 'Email already verified' : 'Email verified', '<p>Your email is verified. You can earn listing points for eligible free items you post from now on.</p>')
    : noticePage('Link not valid', '<p>This verification link is invalid, expired, or already used. Log in and use Resend verification email.</p>'));
});
app.post('/api/verify-email/resend', async (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in first.' });
  if (u.emailVerified) return res.json({ ok: true, already: true, message: 'Your email is already verified.' });
  if (limited(`verify:${u.id}`, 3, 3600e3) || limited(`verify-ip:${ctxOf(req).ip}`, 8, 3600e3)) return tooMany(res);
  const r = await sendVerifyEmail(u);
  res.json({ ok: true, sent: Boolean(r.sent), message: r.sent ? 'Verification email sent. Check your inbox.' : 'We could not send the email right now. Try again later.' });
});
app.get('/confirm-email', (req, res) => {
  const e = emaillist.confirm(req.query.t);
  res.status(e ? 200 : 400).send(e ? noticePage('You are confirmed', '<p>Thanks! You are subscribed to YupFree news and tips. Every email has a one-click unsubscribe link.</p>') : noticePage('Link not valid', '<p>This confirmation link is invalid or you already unsubscribed.</p>'));
});
// Double opt-in: one confirmation email per new/pending address, only when a provider AND a mailing address AND EMAIL_LIST_CONFIRMATIONS=on are configured.
// Never sends a campaign, and never emails an address that is unsubscribed, already confirmed, or on hold.
async function sendListConfirmation(entry) {
  try {
    if (!email.listEnabled() || !emaillist.needsConfirmation(entry)) return { sent: false };
    const r = await email.send(email.confirmEmail({ entry, confirmUrl: `${BASE_URL}/confirm-email?t=${encodeURIComponent(emaillist.confirmToken(entry))}`, unsubUrl: `${BASE_URL}/unsubscribe?t=${encodeURIComponent(emaillist.unsubscribeToken(entry))}` }));
    if (r.sent) emaillist.markConfirmationSent(entry.id); else console.warn('list confirmation not sent:', r.reason);
    return r;
  } catch (e) { console.warn('list confirmation error:', String(e.message).slice(0, 60)); return { sent: false }; }
}
// Hourly retry for confirmations that failed to send (recent sign-ups with no confirmation yet; gives up after 3 days).
setInterval(async () => {
  if (!email.listEnabled()) return;
  for (const e of emaillist.all().filter((x) => x.status === 'pending' && !x.confirmationSentAt && Date.now() - Date.parse(x.consentAt || 0) < 3 * 86400e3).slice(0, 50)) await sendListConfirmation(e);
}, 60 * 60 * 1000).unref();

async function runRewardsFor(userId) {
  return rewards.processUser({
    userId, auth, listings: sources.community().all(), reports: load('reports.json', []), exchanges: exchanges.all(),
    extendStripe: billing.enabled() ? (user, months) => billing.extendBillingByMonths(user, months) : null,
  });
}
app.get('/api/rewards', async (req, res) => {
  if (!rewards.enabled()) return res.json({ enabled: false });
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in first.' });
  try { res.json(await runRewardsFor(u.id)); } catch (e) { res.status(500).json({ error: 'Could not load rewards right now.' }); }
});
// Hourly safety net: grants are normally applied right when a pickup is confirmed.
setInterval(async () => {
  if (!rewards.enabled()) return;
  const owners = new Set(sources.community().all().map((l) => l.userId));
  for (const id of owners) { try { await runRewardsFor(id); } catch { /* try again next hour */ } }
}, 60 * 60 * 1000).unref();

// ---- Cookie-free event beacon (share-button clicks only). Counts only; nothing about the visitor is stored. ----
const TRACK_OK = new Set(['native', 'copy', 'facebook', 'x', 'email', 'sms']);
app.post('/api/track', (req, res) => {
  if (limited(`track:${ctxOf(req).ip}`, 60, 3600e3)) return res.status(204).end();
  const b = req.body || {};
  if (b.event === 'share_click' && TRACK_OK.has(String(b.channel))) analytics.event(req, `share_click:${b.channel}`);
  res.status(204).end();
});
// ---- Listing points rewards (preview). Ledger lives in DATA_DIR/points.json. ----
function pointsContext() {
  return { listings: sources.community().all(), reports: load('reports.json', []), exchanges: exchanges.all() };
}
function reconcilePoints(user) {
  if (!POINTS.enabled() || !user) return null;
  return points.reconcileUser({ user, ...pointsContext() });
}
function requireAdmin(req, res) {
  const u = auth.currentUser(req);
  if (!u) { res.status(401).json({ error: 'Log in first.' }); return null; }
  if (!isAdmin(u)) { res.status(403).json({ error: 'Admin only.' }); return null; }
  return u;
}
const rewardsPage = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · YupFree</title><link rel="icon" href="/img/favicon.svg"><link rel="stylesheet" href="/css/styles.css"></head><body>${body}<script src="/js/app.js"></script></body></html>`;
app.get('/rewards', (req, res) => { analytics.pageview(req); res.set('X-Robots-Tag', 'noindex, follow'); sendHtml(res, rewardsPage('Listing points rewards', pointsRules.overviewHtml()), 'no-store'); });
app.get('/rewards/rules', (req, res) => { analytics.pageview(req); res.set('X-Robots-Tag', 'noindex, follow'); sendHtml(res, rewardsPage(POINTS.live() ? 'Official Rules' : 'Official Rules (draft)', pointsRules.rulesHtml()), 'no-store'); });
app.get('/admin/rewards', (req, res) => {
  const u = auth.currentUser(req);
  if (!u || !isAdmin(u)) { res.status(u ? 403 : 401).set('X-Robots-Tag', 'noindex, follow'); return sendHtml(res, rewardsPage('Admin', '<section class="page-pad"><div class="container"><div class="panel"><h1>Admin only</h1><p>Log in with an admin account to manage listing points.</p><p><a class="btn btn-green" href="/login">Log in</a></p></div></div></section>'), 'no-store'); }
  analytics.pageview(req); res.set('X-Robots-Tag', 'noindex, follow');
  sendHtml(res, fs.readFileSync(path.join(__dirname, 'public', 'admin-rewards.html'), 'utf8'), 'no-store');
});
app.get('/api/points', (req, res) => {
  if (!POINTS.enabled()) return res.json({ enabled: false });
  const u = auth.currentUser(req);
  if (!u) return res.json(points.summary({ user: null }));
  try { res.json(reconcilePoints(u)); } catch (e) { res.status(500).json({ error: 'Could not load points right now.' }); }
});
app.post('/api/points/claim-50', (req, res) => {
  const u = auth.currentUser(req); if (!u) return res.status(401).json({ error: 'Log in first.' });
  try {
    const result = points.claimReward50({ user: u, auth, ...pointsContext() });
    res.json({ ...result, points: reconcilePoints(auth.users().find((x) => x.id === u.id)) });
  } catch (e) { sendErr(res, e); }
});
app.get('/api/admin/points/leaderboard', (req, res) => {
  const admin = requireAdmin(req, res); if (!admin) return;
  points.reconcileAll({ users: auth.users(), ...pointsContext() });
  res.json({ rows: points.leaderboard(auth.users()) });
});
app.get('/api/admin/points/ledger', (req, res) => {
  const admin = requireAdmin(req, res); if (!admin) return;
  res.json({ entries: points.ledger({ limit: Number(req.query.limit) || 500 }) });
});
app.post('/api/admin/points/void', (req, res) => {
  const admin = requireAdmin(req, res); if (!admin) return;
  try { res.json(points.voidPoints({ admin, userId: req.body?.userId, listingId: req.body?.listingId, reason: req.body?.reason, ...pointsContext() })); }
  catch (e) { sendErr(res, e); }
});
app.post('/api/admin/points/mailin', (req, res) => {
  const admin = requireAdmin(req, res); if (!admin) return;
  try { res.json(points.addMailIn({ admin, ...(req.body || {}) })); } catch (e) { sendErr(res, e); }
});
app.get('/api/admin/points/entrants.csv', (req, res) => {
  const admin = requireAdmin(req, res); if (!admin) return;
  points.reconcileAll({ users: auth.users(), ...pointsContext() });
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="yupfree-drawing-entrants.csv"', 'Cache-Control': 'no-store' });
  res.send(points.exportCsv());
});
app.post('/api/admin/points/draw', (req, res) => {
  const admin = requireAdmin(req, res); if (!admin) return;
  try {
    points.reconcileAll({ users: auth.users(), ...pointsContext() });
    res.json(points.runDrawing({ admin }));
  } catch (e) { sendErr(res, e); }
});
app.get('/api/admin/points/draw', (req, res) => {
  const admin = requireAdmin(req, res); if (!admin) return;
  res.json({ result: points.drawingResult(), entrants: points.eligibleEntrants().length });
});
app.post('/api/admin/listings/:id/uphold-report', (req, res) => {
  const admin = requireAdmin(req, res); if (!admin) return;
  const l = sources.community().all().find((x) => x.id === req.params.id);
  if (!l) return res.status(404).json({ error: 'Listing not found.' });
  sources.community().update(l.id, { reportUpheld: true, reportUpheldAt: new Date().toISOString(), reportUpheldBy: admin.id });
  const log = load('reports.json', []).map((r) => (r.id === l.id ? { ...r, upheld: true, upheldAt: new Date().toISOString() } : r));
  save('reports.json', log);
  const owner = userById(l.userId);
  if (owner) { try { reconcilePoints(owner); } catch { /* hourly job retries */ } }
  res.json({ ok: true });
});
app.post('/api/admin/listings/:id/remove', (req, res) => {
  const admin = requireAdmin(req, res); if (!admin) return;
  const l = sources.community().all().find((x) => x.id === req.params.id);
  if (!l) return res.status(404).json({ error: 'Listing not found.' });
  sources.community().adminRemove(l.id);
  const owner = userById(l.userId);
  if (owner) { try { reconcilePoints(owner); } catch { /* hourly job retries */ } }
  res.json({ ok: true });
});
setInterval(() => {
  if (!POINTS.enabled()) return;
  try { points.reconcileAll({ users: auth.users(), ...pointsContext() }); } catch { /* try again next hour */ }
}, 60 * 60 * 1000).unref();

// Local preview sample accounts only. Never runs on yupfree.com, never uses DEMO_DATA.
function seedPointsPreview() {
  if (process.env.POINTS_PREVIEW_SAMPLE !== 'on') return;
  if (/yupfree\.com/i.test(process.env.BASE_URL || '')) return;
  if (process.env.NODE_ENV === 'production' && process.env.DATA_DIR === '/data') return;
  if (!process.env.PROMO_START) process.env.PROMO_START = new Date(Date.now() - 40 * 86400e3).toISOString();
  const marker = 'sample-preview-points';
  if (auth.users().some((u) => u.previewSample === marker)) return;
  const password = auth.hashPassword('sample-preview-only');
  const mk = (email, name) => ({
    id: crypto.randomUUID(), name, email, password, previewSample: marker, emailVerified: true, emailVerifiedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(), subscription: { status: 'free' }, alerts: [],
    consent: { termsVersion: auth.TERMS_VERSION, privacyVersion: auth.TERMS_VERSION, agreedAt: new Date().toISOString(), ageConfirmed: true },
  });
  const zero = mk('sample-preview-zero@example.test', 'Sample Preview Zero');
  const pending = mk('sample-preview-pending@example.test', 'Sample Preview Pending');
  const hundred = mk('sample-preview-hundred@example.test', 'Sample Preview Hundred');
  const admin = mk('sample-preview-admin@example.test', 'Sample Preview Admin');
  const all = auth.users(); all.push(zero, pending, hundred, admin); auth.saveUsers(all);
  const photo = '/uploads/sample-preview-points.png';
  const uploadDir = UPLOAD_DIR;
  try {
    fs.mkdirSync(uploadDir, { recursive: true });
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    fs.writeFileSync(path.join(uploadDir, 'sample-preview-points.png'), png);
  } catch { /* preview still works without the tiny placeholder photo file */ }
  const addN = (user, n, hoursAgo, daySpread = 0) => {
    const rows = [];
    for (let i = 1; i <= n; i++) {
      const postedAt = new Date(Date.now() - hoursAgo * 3600e3 - (daySpread ? Math.floor((i - 1) / 10) * 86400e3 : 0) - i * 1000).toISOString();
      rows.push(sources.community().add({
        id: `c-sp-${user.id.slice(0, 6)}-${i}`, title: `Sample Preview item ${i}`, description: 'Clearly labeled sample listing for the local points preview.',
        category: 'Other', condition: 'Good', pickup: 'Porch pickup', status: 'available',
        image: photo, images: [photo], hasPhoto: true, neighborhood: 'Chicago, IL', zip: '60614',
        lat: 41.92, lon: -87.65, postedAt,
        source: 'community', sample: true, userId: user.id,
      }));
    }
    return rows;
  };
  const pendingListings = addN(pending, 37, 2);
  const hundredListings = addN(hundred, 100, 72, 1);
  points.seedPreviewLedger({ zero, pendingUser: pending, hundredUser: hundred, pendingListings, hundredListings });
}

// Pretty routes

if (require.main === module) {
  (async () => {
    let stripeLabel = 'demo mode';
    try {
      if (billing.enabled()) {
        const cat = await billing.ensureCatalog();
        stripeLabel = `${billing.mode()} mode, product ${cat.productId}, price ${cat.priceId}`;
      }
    } catch (e) {
      if (/sk_test_|STRIPE_MODE=live/.test(String(e.message || ''))) {
        console.error(e.message);
        process.exit(1);
      }
      console.error('Stripe catalog setup failed:', e.message);
      stripeLabel = 'error (see log)';
    }
    gobig.startRefresher(require('./src/sources/trashnothing')); // off unless GATE_TN_DAILY > 0
    try { founders.backfill(sources.community().all()); } catch (e) { console.warn('Founders backfill skipped:', e.message); }
    try { points.ensurePromoStart(); } catch (e) { console.warn('Points promo start skipped:', e.message); }
    try { seedPointsPreview(); } catch (e) { console.warn('Points preview sample skipped:', e.message); }
    app.listen(PORT, () => console.log(`YupFree running at ${BASE_URL}  (Stripe: ${stripeLabel}, Trash Nothing: ${process.env.TRASHNOTHING_API_KEY ? 'on' : 'off'})`));
  })();
}
module.exports = app;
