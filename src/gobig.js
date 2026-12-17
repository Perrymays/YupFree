// "Go Big" page set: every US incorporated place with 50,000+ residents (Census Vintage 2024), category-by-city
// pages for the 100 largest, and moving-season pages for the 100 largest. Every page here is hidden (noindex and
// left out of the sitemap) until src/gate.js says it has real listings or officially sourced local facts.
// The 105 original city pages in src/cities.js are untouched and stay indexable.
const fs = require('fs');
const path = require('path');
const geo = require('./geo');
const gate = require('./gate');
const { nearestAreas } = require('./craigslist');
const { cities, bySlug } = require('./cities');

const CENSUS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'census-places-50k.json'), 'utf8'));
const PLACES = CENSUS.places;
const LASTMOD = '2026-11-28';
const CENSUS_NOTE = 'U.S. Census Bureau, Vintage 2024 population estimate';
const slugify = (n, st) => `${n.toLowerCase().replace(/\./g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${st.toLowerCase()}`;
const hashStr = (str) => { let h = 17; for (const ch of str) h = (h * 37 + ch.charCodeAt(0)) >>> 0; return h; };
const V = (slug, key, arr) => arr[hashStr(`${slug}|${key}`) % arr.length];
const listOf = (xs) => xs.length <= 1 ? xs.join('') : xs.length === 2 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
const round = (n, to) => (Math.round(n / to) * to).toLocaleString('en-US');
const kindOf = (census) => (census.match(/ (city|town|village|borough|municipality)( \(balance\))?$/) || [])[1] || 'city';

// ---- Index (cheap, built at startup): slug, name, state, population, point ----
const places = PLACES.map((p, rank) => ({ ...p, rank: rank + 1, slug: slugify(p.name, p.st) }));
const placeBySlug = Object.fromEntries(places.map((p) => [p.slug, p]));
const expansionList = places.filter((p) => !bySlug[p.slug]);           // 715 new city pages
const top100 = places.slice(0, 100);                                    // category + moving pages
const expansionBySlug = Object.fromEntries(expansionList.map((p) => [p.slug, p]));
const radiusFor = (pop) => (pop >= 300000 ? 15 : pop >= 120000 ? 12 : 10);

// Weather tips are borrowed only from a hand-written big-city page in the same state within 40 miles;
// otherwise a weather-neutral tip is used, so no climate claim is ever guessed.
const NEUTRAL = [
  'Keep soft furniture indoors or under cover until the taker arrives, and post a clear pickup window so nothing sits outside for days.',
  'Agree on a pickup time before you set anything out. Upholstered furniture left outside overnight is often ruined by dew or rain.',
  'Bring items to the porch or curb only when the person is on the way, and say in your post whether you can help carry.',
];
function climateTip(p) {
  const near = cities.filter((c) => c.metro && c.st === p.st && c.loc).map((c) => ({ c, d: geo.milesBetween(p, c.loc) })).filter((x) => x.d <= 40).sort((a, b) => a.d - b.d)[0];
  if (near && near.c.context && near.c.context[2]) return near.c.context[2];
  return V(p.slug, 'tip', NEUTRAL);
}
function nearestPages(p, n = 4, maxMi = 90) {
  const pts = cities.map((c) => ({ slug: c.slug, name: c.name, loc: c.loc || geo.resolveLocation(c.zip) })).filter((x) => x.loc && x.slug !== p.slug);
  return pts.map((x) => ({ ...x, d: geo.milesBetween(p, x.loc) })).filter((x) => x.d <= maxMi).sort((a, b) => a.d - b.d).slice(0, n);
}

// ---- Full page model for an expansion city (built lazily, memoized) ----
const built = new Map();
function expansionCity(slug) {
  const p = expansionBySlug[slug]; if (!p) return null;
  if (built.has(slug)) return built.get(slug);
  const { name, st } = p, stName = geo.stateName(st), radius = radiusFor(p.pop), kind = kindOf(p.census);
  const loc = { lat: p.lat, lon: p.lon, zip: p.zip };
  const zz = geo.cityZips(name, st, p.lat, p.lon, 12);
  const zips = zz.zips.includes(p.zip) ? zz.zips : [p.zip, ...zz.zips].slice(0, 12);
  const areas = geo.placesNear(p.lat, p.lon, Math.max(radius * 1.3, 10), [name], 10, 3).map((a) => ({ label: a.st === st ? a.city : `${a.city}, ${a.st}`, q: `${a.city}, ${a.st}` }));
  const cl = nearestAreas(p.lat, p.lon, 3), main = cl[0];
  const alsoCl = cl.slice(1).filter((a) => a.miles <= radius + 25), alsoNames = alsoCl.map((a) => `${a.city}, ${a.st}`);
  const nearP = nearestPages(p, 4, 90), big = nearestPages(p, 1, 250)[0];
  const sq = p.sqmi >= 10 ? Math.round(p.sqmi) : Math.round(p.sqmi * 10) / 10;
  const c = {
    metro: true, gated: true, expansion: true, st, stName, slug, name, zip: p.zip, radius, pop: p.pop, lastmod: LASTMOD,
    zips, zipTotal: zz.total, areas: areas.map((a) => a.label), areaLinks: areas, loc, cl: { main, also: alsoCl },
    tagline: `Free furniture, appliances and household items near ${name}, ${st}`,
    intro: [
      `${name} is a ${kind} of about ${round(p.pop, 1000)} people in ${stName} (${CENSUS_NOTE}), covering about ${sq} square miles of land.${big && big.d >= 5 ? ` It is about ${Math.round(big.d)} miles in a straight line from ${big.name}.` : ''}`,
      V(slug, 'intro', [
        `YupFree searches Trash Nothing and listings posted by neighbors on YupFree, and opens the same ${name} search on Craigslist, Facebook Marketplace, Nextdoor, OfferUp, Buy Nothing and Freecycle in one tap. We only link to those sites; we never copy their listings.`,
        `Searching here covers Trash Nothing and YupFree community posts near ${name}. For other free-stuff sites, one tap opens each site’s own search for ${name}, because we do not copy or scrape their listings.`,
      ]),
    ],
    context: [
      `${name} has about ${round(p.pop, 1000)} residents (${CENSUS_NOTE}). A ${radius}-mile search from ZIP ${p.zip} reaches${areas.length ? ` ${listOf(areas.slice(0, 4).map((a) => a.label))} and` : ''} the rest of the area${zz.total > 1 ? `, across ${zz.total} ZIP codes with a ${name} mailing address` : ''}.`,
      `On Craigslist, ${name} is closest to the ${main.city}, ${main.st} site (${main.sub}.craigslist.org${Math.round(main.miles) >= 2 ? `, about ${Math.round(main.miles)} miles away` : ''})${alsoNames.length ? `; the ${listOf(alsoNames)} site${alsoNames.length > 1 ? 's are' : ' is'} also within reach` : ''}. The Craigslist link on this page opens its free section for your distance.`,
      climateTip(p),
    ],
    searches: V(slug, 'chips', [
      [['Couches and armchairs', 'sofa'], ['Dressers and bedroom furniture', 'dresser'], ['Desks and office chairs', 'desk'], ['Bikes and outdoor gear', 'bike']],
      [['Couches and armchairs', 'sofa'], ['Kitchen items and small appliances', 'kitchen'], ['Bookshelves and storage', 'bookshelf'], ['Plants and planters', 'plants']],
      [['Dressers and bedroom furniture', 'dresser'], ['Washers and dryers', 'washer'], ['Patio and yard furniture', 'patio'], ['Moving boxes', 'boxes']],
    ]),
    faqs: [
      [`Where can I find free furniture in ${name}, ${st}?`, `Search YupFree with ZIP ${p.zip} or “${name}, ${st}” and a distance of about ${radius} miles. It shows Trash Nothing and YupFree community listings when there are matches, plus one-tap links to Craigslist, Facebook Marketplace, Nextdoor and OfferUp.`],
      [`Does ${name} have a Craigslist free section?`, `Craigslist covers ${name} from its ${main.city}, ${main.st} site, which has a free category. The link on this page opens it with your distance from ZIP ${p.zip} already set.`],
      [`When is bulky-item pickup in ${name}?`, `We have not verified ${name}’s bulky-item rules, so we do not publish a schedule. Check the city’s solid-waste or public works page, or call the city, before you put anything at the curb.`],
      [`Where can I donate furniture in ${name}?`, `Habitat for Humanity ReStores, Goodwill and The Salvation Army accept usable furniture in many areas. Use each organization’s locator to find the closest location to ZIP ${p.zip}, and confirm what it takes.`],
    ],
    curbside: { title: `Bulky items and curb alerts in ${name}`, body: [
      V(slug, 'cb', [
        `We have not verified ${name}’s current bulky-item pickup schedule, fees or curbside rules, so YupFree does not state them here. Many cities require an appointment or a fee, and some fine residents for setting items out early. Look up “${name} bulk trash” on the city’s official website before you set anything out.`,
        `YupFree does not list ${name}’s bulky-item days, fees or curb rules, because we have not confirmed them. In many places you need an appointment, pay a fee or must wait for a set day. Check the city’s public works or solid-waste page first.`,
      ]),
    ] },
    exchange: { text: `Many police departments offer a designated exchange spot for online sales and giveaways, but we have not confirmed one for ${name}. Check the ${name} police department’s website or non-emergency line. Either way, meet in daylight and bring a friend for large items.` },
    exchangeTip: 'For large items, a porch or driveway handoff in daylight works well. For small items, meet in a busy, well-lit parking lot.',
    donate: ['habitatnat', 'goodwillnat', 'satruck'],
    nearby: nearP.map((x) => x.slug),
  };
  built.set(slug, c);
  return c;
}

// The base page object for any of the 817 places: the original city page if it exists, else the expansion page.
const cityFor = (slug) => bySlug[slug] || expansionCity(slug);
const pointOf = (slug) => { const c = bySlug[slug]; if (c) { const l = c.loc || geo.resolveLocation(c.zip); return { lat: l.lat, lon: l.lon }; } const p = placeBySlug[slug]; return p ? { lat: p.lat, lon: p.lon } : null; };
const radiusOf = (slug) => (bySlug[slug] ? bySlug[slug].radius : radiusFor(placeBySlug[slug].pop));
// Officially sourced local rules: hand-checked DFW pages, or a verified bulky-trash entry on a big-city page.
const hasFacts = (slug) => { const c = bySlug[slug]; return Boolean(c && (!c.metro || (c.verified && c.verified.bulky))); };
const catRadius = (slug) => Math.max(radiusOf(slug), 15);

const isTop100 = (slug) => top100.some((p) => p.slug === slug);
const minFor = (slug) => { const p = placeBySlug[slug]; return p && p.pop >= gate.BIG_CITY_POP ? gate.MIN_LISTINGS_BIG_CITY : gate.MIN_LISTINGS; };
function gateCity(slug) { const pt = pointOf(slug); return gate.check({ key: `city|${slug}`, ...pt, radius: radiusOf(slug), facts: hasFacts(slug), min: minFor(slug) }); }
function gateCategory(slug, cat) { const pt = pointOf(slug); return gate.check({ key: `cat|${slug}|${cat}`, ...pt, radius: catRadius(slug), cat }); }
function gateMoving(slug) { const pt = pointOf(slug); return gate.check({ key: `move|${slug}`, ...pt, radius: radiusOf(slug), facts: hasFacts(slug), min: minFor(slug) }); }

/** All gated pages with their current status. Used by the sitemap, the hub and the report script. */
function inventory() {
  const out = [];
  for (const p of expansionList) out.push({ kind: 'city', path: `/free-stuff/${p.slug}`, slug: p.slug, ...gateCity(p.slug) });
  for (const p of top100) {
    for (const c of gate.CATEGORIES) out.push({ kind: 'category', path: `/free-stuff/${p.slug}/${c.slug}`, slug: p.slug, cat: c.slug, ...gateCategory(p.slug, c.slug) });
    out.push({ kind: 'moving', path: `/moving/${p.slug}`, slug: p.slug, ...gateMoving(p.slug) });
  }
  return out;
}
function summary() {
  const inv = inventory(), by = (k) => inv.filter((x) => x.kind === k);
  const s = (arr) => ({ built: arr.length, indexable: arr.filter((x) => x.indexable).length, byFacts: arr.filter((x) => x.reason === 'facts').length, byListings: arr.filter((x) => x.reason === 'listings').length });
  return { cities: s(by('city')), categories: s(by('category')), moving: s(by('moving')), total: s(inv), gate: gate.stats() };
}

// ---- Optional, opt-in refresher: spends at most GATE_TN_DAILY Trash Nothing requests a day (default 0 = off) ----
function startRefresher(tn) {
  const budget = Number(process.env.GATE_TN_DAILY || 0);
  if (!budget || !tn || !tn.enabled()) return null;
  let day = '', spent = 0, i = 0;
  const order = [...top100, ...expansionList];
  const tick = async () => {
    const today = new Date().toISOString().slice(0, 10); if (today !== day) { day = today; spent = 0; }
    const u = tn.usageState();
    if (spent >= budget || u.count >= 200 || u.total >= 3000) return; // leave the quota for real searches
    const p = order[i++ % order.length];
    try { spent++; await tn.search({ lat: p.lat, lon: p.lon, radiusMiles: catRadius(p.slug) }); gate.invalidate(); } catch {}
  };
  return setInterval(tick, Math.max(60000, Math.floor(86400000 / budget))).unref();
}

module.exports = { places, top100, expansionList, expansionBySlug, expansionCity, cityFor, isTop100, gateCity, gateCategory, gateMoving, catRadius, radiusOf, pointOf, hasFacts, inventory, summary, startRefresher, LASTMOD, CENSUS_NOTE, placeBySlug, minFor };
