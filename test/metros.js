// Big-city SEO pages: coverage, data integrity, Craigslist mapping, and honesty (no unverified bulky-trash claims).
const assert = require('assert');
const { cities, bySlug } = require('../src/cities');
const { resolveLocation } = require('../src/geo');
const seo = require('../src/seo');
const dl = require('../src/sources/deeplinks');
let bad = 0;
const t = (name, fn) => { try { fn(); console.log('PASS ', name); } catch (e) { bad++; console.log('FAIL ', name, e.message); } };
const metros = cities.filter((c) => c.metro), dfw = cities.filter((c) => !c.metro);

t('about 100 city guides: 10 hand-researched TX pages + 95 big cities, unique slugs', () => {
  assert.strictEqual(dfw.length, 10); assert(metros.length >= 90 && metros.length <= 110, String(metros.length));
  assert.strictEqual(new Set(cities.map((c) => c.slug)).size, cities.length);
  for (const c of metros) assert(/^[a-z-]+-[a-z]{2}$/.test(c.slug), c.slug);
});
t('the 10 original DFW slugs are unchanged', () => { for (const s of ['keller-tx', 'fort-worth-tx', 'dallas-tx', 'arlington-tx', 'southlake-tx', 'north-richland-hills-tx', 'denton-tx', 'plano-tx', 'irving-tx', 'grapevine-tx']) assert(bySlug[s] && !bySlug[s].metro, s); });
t('required big metros exist with the expected slugs', () => { for (const s of ['new-york-ny', 'los-angeles-ca', 'chicago-il', 'houston-tx', 'phoenix-az', 'philadelphia-pa', 'san-diego-ca', 'denver-co', 'washington-dc', 'seattle-wa', 'boston-ma', 'honolulu-hi', 'anchorage-ak']) assert(bySlug[s], s); });
t('every page ZIP resolves, matches its state, and has real population data', () => {
  for (const c of metros) { const r = resolveLocation(c.zip); assert(r && r.kind === 'zip' && new RegExp(`, ${c.st} \\d{5}$`).test(r.label), c.slug + ' ' + (r && r.label)); assert(c.pop > 200000, c.slug + ' pop'); }
});
t('every nearby-community link resolves offline', () => { for (const c of metros) for (const a of c.areaLinks) assert(resolveLocation(a.q), `${c.slug}: ${a.q}`); });
t('Craigslist link points at the right regional site', () => {
  const want = { 'houston-tx': 'houston', 'denver-co': 'denver', 'new-york-ny': 'newyork', 'los-angeles-ca': 'losangeles', 'chicago-il': 'chicago', 'seattle-wa': 'seattle', 'boston-ma': 'boston', 'atlanta-ga': 'atlanta', 'honolulu-hi': 'honolulu', 'anchorage-ak': 'anchorage', 'portland-or': 'portland', 'las-vegas-nv': 'lasvegas', 'miami-fl': 'miami', 'minneapolis-mn': 'minneapolis', 'san-diego-ca': 'sandiego', 'phoenix-az': 'phoenix', 'washington-dc': 'washingtondc', 'detroit-mi': 'detroit', 'nashville-tn': 'nashville' };
  for (const [slug, sub] of Object.entries(want)) {
    const c = bySlug[slug]; const link = dl.links({ query: '', location: resolveLocation(c.zip), radius: c.radius }).find((l) => l.id === 'craigslist');
    assert(link.url.startsWith(`https://${sub}.craigslist.org/search/zip?`) && link.url.includes(`postal=${c.zip}`), `${slug} -> ${link.url}`);
  }
});
const { VERIFIED } = require('../src/metros-verified');
t('metro pages without verified data make no bulky-trash or police-zone claims', () => {
  for (const c of metros.filter((m) => !VERIFIED[m.slug])) {
    const h = seo.cityPage(c);
    assert(!/Checked November 2026/.test(h) && !/were checked in/.test(h), c.slug + ' claims checked rules');
    assert(/have not (verified|confirmed)|could not confirm/i.test(h), c.slug + ' lacks the honesty note');
    assert(!/\bfake\b|\d+ (free )?items? (available|near)/i.test(h), c.slug);
  }
});
t('the 20 largest non-DFW cities carry verified, sourced local rules', () => {
  const top = metros.slice().sort((a, b) => b.pop - a.pop).slice(0, 20).map((c) => c.slug);
  assert.deepStrictEqual(top.slice().sort(), Object.keys(VERIFIED).sort());
  for (const slug of top) {
    const c = bySlug[slug], h = seo.cityPage(c), v = VERIFIED[slug];
    assert(v.bulky && v.bulky.src.length && v.exchange && v.exchange.src.length, slug + ' data');
    for (const [, u] of [...v.bulky.src, ...v.exchange.src]) { assert(/^https:\/\//.test(u), slug + ' ' + u); assert(h.includes(u.replace(/&/g, '&amp;')), slug + ' missing source ' + u); }
    assert((h.match(/Last checked November 2026/g) || []).length === 2, slug + ' last-checked notes');
    assert(!/we have not verified [^.]*bulky|not verified [^.]*bulky-item pickup schedule|We do not publish/i.test(h), slug + ' still has the bulky disclaimer');
    if (v.exchange.kind === 'stations') assert(/could not find a designated safe-exchange zone/.test(h) && !/designated Safe Exchange Zones|Exchange Zones are available/.test(h), slug + ' station fallback');
    else assert(!/could not confirm a police exchange zone|have not confirmed (one|whether)/.test(h), slug + ' exchange disclaimer left');
    for (const [n, a] of v.exchange.spots) assert(h.includes(n.replace(/’/g, '’')) && a.length > 5, slug + ' spot');
    const faq = c.faqs.find(([q]) => q.startsWith('When is bulky-item pickup'));
    assert(faq && faq[1] === v.bulky.faq, slug + ' faq');
  }
});
t('DFW pages are untouched by the verified metro data', () => { for (const c of dfw) assert(!c.verified && !VERIFIED[c.slug], c.slug); });
t('pages carry other-site deep links for their own city and no hardcoded Texas', () => {
  for (const c of metros.filter((m) => m.st !== 'TX')) { const h = seo.cityPage(c); assert(/craigslist\.org\/search\/zip/.test(h) && /facebook\.com\/marketplace/.test(h) && /offerup\.com/.test(h), c.slug); assert(!/, TX\b/.test(h.replace(/<script[\s\S]*?<\/script>/g, '')) || c.areas.some((a) => /, TX/.test(a)) || /, TX/.test(c.cl.main.st) , c.slug + ' mentions TX'); }
});
t('sitemap lists every page with lastmod 2026-12-13 (templates rewritten) for the metro pages', () => {
  const sm = seo.sitemapXml();
  for (const c of metros) assert(sm.includes(`<loc>https://yupfree.com/free-stuff/${c.slug}</loc><lastmod>2026-12-13</lastmod>`), c.slug);
});
t('hub groups every city by state', () => {
  const h = seo.hubPage();
  for (const c of cities) assert(h.includes(`/free-stuff/${c.slug}`), c.slug);
  for (const ab of ['id="state-co"', 'id="state-tx"', 'id="state-hi"', 'id="state-dc"']) assert(h.includes(ab), ab);
});
console.log(bad ? `${bad} FAILED` : 'all metro tests passed'); process.exit(bad ? 1 : 0);
