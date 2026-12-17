// Unit tests for the "Search these sites too" URL builders and the Craigslist area mapping. No server or network needed.
const assert = require('assert');
const dl = require('../src/sources/deeplinks');
const { nearestAreas } = require('../src/craigslist');
const { resolveLocation } = require('../src/geo');
let failed = 0;
const t = (name, fn) => { try { fn(); console.log('PASS ', name); } catch (e) { failed++; console.log('FAIL ', name, '-', e.message); } };
const parse = (u) => new URL(u);

t('Keller TX 76244 maps to the Dallas Craigslist site', () => {
  const loc = resolveLocation('76244'); assert(loc, 'ZIP resolves');
  assert.strictEqual(nearestAreas(loc.lat, loc.lon, 1)[0].sub, 'dallas');
});
t('well-known metros map to the right Craigslist site', () => {
  const pick = (zip) => { const l = resolveLocation(zip); return nearestAreas(l.lat, l.lon, 1)[0].sub; };
  assert.strictEqual(pick('60614'), 'chicago'); assert.strictEqual(pick('10001'), 'newyork');
  assert.strictEqual(pick('98101'), 'seattle'); assert.strictEqual(pick('94103'), 'sfbay'); assert.strictEqual(pick('77002'), 'houston');
});
t('Craigslist URL: free section, query, postal, radius', () => {
  const u = parse(dl.craigslistUrl({ sub: 'dallas', query: 'furniture', zip: '76244', radius: 50 }));
  assert.strictEqual(u.host, 'dallas.craigslist.org'); assert.strictEqual(u.pathname, '/search/zip');
  assert.strictEqual(u.searchParams.get('query'), 'furniture'); assert.strictEqual(u.searchParams.get('postal'), '76244'); assert.strictEqual(u.searchParams.get('search_distance'), '50');
});
t('Craigslist URL: area code search uses lat/lon instead of postal', () => {
  const u = parse(dl.craigslistUrl({ sub: 'chicago', query: 'couch', lat: 41.8781, lon: -87.6298, radius: 15 }));
  assert(!u.searchParams.has('postal')); assert.strictEqual(u.searchParams.get('lat'), '41.8781'); assert.strictEqual(u.searchParams.get('lon'), '-87.6298');
});
t('Craigslist URL encodes odd characters', () => {
  const u = parse(dl.craigslistUrl({ sub: 'dallas', query: 'couch & chair #2', zip: '76244', radius: 10 }));
  assert.strictEqual(u.searchParams.get('query'), 'couch & chair #2'); assert(!u.hash);
});
t('Facebook URL: city slug, free only, radius in km', () => {
  const u = parse(dl.facebookUrl({ query: 'furniture', radius: 50, areaSub: 'dallas', areaMiles: 20 }));
  assert.strictEqual(u.pathname, '/marketplace/dallas/search/'); assert.strictEqual(u.searchParams.get('maxPrice'), '0');
  assert.strictEqual(u.searchParams.get('query'), 'furniture'); assert.strictEqual(u.searchParams.get('radius'), '80');
});
t('Facebook URL: unknown city falls back to generic search (no made-up slug)', () => {
  const u = parse(dl.facebookUrl({ query: 'couch', radius: 10, areaSub: 'abilene', areaMiles: 5 }));
  assert.strictEqual(u.pathname, '/marketplace/search/'); assert.strictEqual(u.searchParams.get('maxPrice'), '0');
  assert.strictEqual(dl.facebookUrl({ query: '' }), 'https://www.facebook.com/marketplace/category/free');
});
t('Facebook URL: city slug ignored when the metro is far away', () => {
  assert.strictEqual(parse(dl.facebookUrl({ query: 'x', radius: 10, areaSub: 'dallas', areaMiles: 120 })).pathname, '/marketplace/search/');
});
t('OfferUp URL: price_max=0 and nearest supported radius', () => {
  let u = parse(dl.offerupUrl({ query: 'furniture', radius: 50 }));
  assert.strictEqual(u.host, 'offerup.com'); assert.strictEqual(u.searchParams.get('price_max'), '0'); assert.strictEqual(u.searchParams.get('radius'), '50');
  assert.strictEqual(parse(dl.offerupUrl({ query: 'x', radius: 12 })).searchParams.get('radius'), '20');
  assert.strictEqual(parse(dl.offerupUrl({ query: '', radius: 5 })).searchParams.get('q'), 'free');
});
t('Nextdoor URL: For Sale & Free with query', () => {
  const u = parse(dl.nextdoorUrl({ query: 'dining table' }));
  assert.strictEqual(u.pathname, '/for_sale_and_free/'); assert.strictEqual(u.searchParams.get('query'), 'dining table');
  assert.strictEqual(dl.nextdoorUrl({}), 'https://nextdoor.com/for_sale_and_free/');
});
t('Buy Nothing and Freecycle link to their official finders', () => {
  assert.strictEqual(parse(dl.buyNothingUrl()).host, 'app.buynothingproject.com'); assert.strictEqual(parse(dl.freecycleUrl()).host, 'freecycle.org');
});
t('links() for Keller TX 76244 / furniture / 50 mi uses proper site names, filter line, and no counts', () => {
  const loc = resolveLocation('76244');
  const links = dl.links({ query: 'furniture', location: loc, radius: 50 });
  assert.deepStrictEqual(links.map((l) => l.id), ['facebook', 'craigslist', 'offerup', 'nextdoor', 'buynothing', 'freecycle']);
  assert.deepStrictEqual(links.map((l) => l.name), ['Facebook Marketplace', 'Craigslist', 'OfferUp', 'Nextdoor', 'Buy Nothing', 'Freecycle']);
  const cl = links.find((l) => l.id === 'craigslist'), fb = links.find((l) => l.id === 'facebook');
  assert(cl.url.startsWith('https://dallas.craigslist.org/search/zip?') && cl.url.includes('postal=76244') && cl.url.includes('search_distance=50'));
  assert(fb.url.includes('/marketplace/dallas/search/'));
  assert(links.every((l) => /^https:\/\//.test(l.url) && l.filter === 'Free furniture · near 76244 · 50 mi' && l.initial && l.hint && l.count == null));
});
t('panel copy is purposeful and does not claim a count of items on other sites', () => {
  const loc = resolveLocation('76244');
  const p = dl.panelCopy({ query: 'furniture', location: loc, radius: 50 });
  assert.strictEqual(p.heading, 'We searched everywhere for “furniture” near Keller, TX 76244');
  assert.strictEqual(p.sub, 'Your results from across the web, one tap away. We prepared each site’s own search, already filtered.');
  assert.strictEqual(p.footnote, 'Opens each site’s own search in a new tab. Some sites ask you to sign in.');
  assert.ok(!/\d+ (item|items|result)/i.test(p.heading + p.sub + p.footnote));
  assert.strictEqual(p.filter, 'Free furniture · near 76244 · 50 mi');
});
t('links() never points at a scraping endpoint (only public search pages)', () => {
  const loc = resolveLocation('60614');
  for (const l of dl.links({ query: 'couch', location: loc, radius: 10 })) { const u = parse(l.url); assert(!/api|graphql|rss|\.json|format=/i.test(u.pathname + u.search), l.url); }
});
console.log(failed ? `${failed} FAILED` : 'all link tests passed'); process.exit(failed ? 1 : 0);
