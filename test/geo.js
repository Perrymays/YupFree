// Nationwide location: city+state / ZIP / area-code resolution, autocomplete, and the deep links for non-DFW places.
const assert = require('assert');
const { resolveLocation, suggest } = require('../src/geo');
const dl = require('../src/sources/deeplinks');
const listings = require('../src/listings');
let bad = 0;
const t = (name, fn) => { try { fn(); console.log('PASS ', name); } catch (e) { bad++; console.log('FAIL ', name, e.message); } };

t('city + state forms all resolve to Denver, CO', () => {
  for (const q of ['Denver, CO', 'denver co', 'Denver, Colorado', ' DENVER , co ']) { const l = resolveLocation(q); assert(l && l.kind === 'city' && l.label === 'Denver, CO' && /^\d{5}$/.test(l.zip), q); assert(Math.abs(l.lat - 39.74) < 0.1 && Math.abs(l.lon + 104.98) < 0.1); }
});
t('ZIP, ZIP+4 and area code still work', () => {
  assert.strictEqual(resolveLocation('10001').label, 'New York, NY 10001'); assert.strictEqual(resolveLocation('10001-1234').code, '10001');
  assert.strictEqual(resolveLocation('312').kind, 'areacode'); assert.strictEqual(resolveLocation('76244').kind, 'zip');
});
t('St./Saint, multi-word, hyphenated and non-contiguous states resolve', () => {
  assert.strictEqual(resolveLocation('St. Louis, MO').label, 'Saint Louis, MO'); assert.strictEqual(resolveLocation('Winston-Salem NC').label, 'Winston-Salem, NC');
  assert.strictEqual(resolveLocation('Anchorage, AK').label, 'Anchorage, AK'); assert.strictEqual(resolveLocation('Honolulu, HI').label, 'Honolulu, HI');
  assert.strictEqual(resolveLocation('Salt Lake City, Utah').label, 'Salt Lake City, UT');
});
t('junk is rejected', () => { for (const q of ['', 'Nowhereville, ZZ', 'asdf', '99999', '12', '<script>']) assert.strictEqual(resolveLocation(q), null, q); });
t('autocomplete suggests cities and ZIPs', () => {
  assert.strictEqual(suggest('denv')[0].value, 'Denver, CO'); assert.strictEqual(suggest('portland, o')[0].value, 'Portland, OR');
  assert(suggest('100').every((s) => /^100\d\d$/.test(s.value))); assert.deepStrictEqual(suggest('x'), []); assert(suggest('den').length <= 8);
});
t('Craigslist link goes to the nearest regional site, not dallas', () => {
  const den = dl.links({ query: 'couch', location: resolveLocation('Denver, CO'), radius: 15 }).find((x) => x.id === 'craigslist');
  assert(/^https:\/\/denver\.craigslist\.org\/search\/zip\?/.test(den.url) && /lat=39\./.test(den.url) && /search_distance=15/.test(den.url), den.url);
  const nyc = dl.links({ query: '', location: resolveLocation('10001'), radius: 10 }).find((x) => x.id === 'craigslist');
  assert(/^https:\/\/newyork\.craigslist\.org\//.test(nyc.url) && /postal=10001/.test(nyc.url), nyc.url);
  const sea = dl.links({ query: 'desk', location: resolveLocation('Seattle, WA'), radius: 10 }).find((x) => x.id === 'craigslist');
  assert(/^https:\/\/seattle\.craigslist\.org\//.test(sea.url), sea.url);
  const boise = dl.links({ query: 'desk', location: resolveLocation('Boise, ID'), radius: 10 }).find((x) => x.id === 'craigslist');
  assert(/^https:\/\/boise\.craigslist\.org\//.test(boise.url), boise.url);
});
t('other platforms get generic links (no Texas hardcoding)', () => {
  const ls = dl.links({ query: 'bike', location: resolveLocation('Boise, ID'), radius: 10 });
  for (const l of ls) assert(!/dallas|texas|dfw/i.test(l.url), l.url);
  assert(/marketplace\/search/.test(ls.find((x) => x.id === 'facebook').url));
  assert(/near Boise, ID/.test(dl.filterLabel({ query: 'bike', location: resolveLocation('Boise, ID'), radius: 10 })));
});
t('posting accepts city+state or ZIP anywhere in the US', () => {
  const base = { title: 'Oak desk', description: 'x', confirmFree: true, confirmSafe: true };
  assert.strictEqual(listings.validate({ ...base, zip: 'Denver, CO' }).loc.label, 'Denver, CO');
  assert.strictEqual(listings.validate({ ...base, zip: '10001' }).loc.code, '10001');
  assert.throws(() => listings.validate({ ...base, zip: 'Atlantis' }), /ZIP/);
});
console.log(bad ? `${bad} FAILED` : 'all geo tests passed'); process.exit(bad ? 1 : 0);
