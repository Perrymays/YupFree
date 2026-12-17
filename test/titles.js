// City/category titles match how people search, stay short and unique; About page names the founder without a street address.
const fs = require('fs'), path = require('path'), assert = require('assert');
const seo = require('../src/seo'); const { cities } = require('../src/cities'); const gate = require('../src/gate'); const gobig = require('../src/gobig');
let failed = 0; const t = (n, f) => { try { f(); console.log('PASS ', n); } catch (e) { failed++; console.log('FAIL ', n, '-', e.message); } };
const dec = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&#39;/g, "'");
const titleOf = (h) => dec((h.match(/<title>([^<]*)/) || [])[1]);
t('every city title names the city and state, is unique and ≤60 chars; descriptions are unique, ≤155 and end with the CTA', () => {
  const seen = new Set(), seenD = new Set();
  for (const c of cities) {
    const h = seo.cityPage(c), ti = titleOf(h), d = dec((h.match(/<meta name="description" content="([^"]*)/) || [])[1]);
    assert.ok((ti.startsWith(`Free Stuff Near Me in ${c.name}, ${c.st || 'TX'}`) || ti.startsWith(`Free Stuff in ${c.name}, ${c.st || 'TX'}`)) && ti.endsWith(' · YupFree'), ti); assert.ok(ti.length <= 60, ti); assert.ok(!seen.has(ti), 'dup ' + ti); seen.add(ti);
    assert.ok(d.includes(`${c.name}, ${c.st || 'TX'}`) && d.length <= 155 && d.endsWith("Click now before it’s gone.") && !seenD.has(d) && !/10 free searches/.test(d), d); seenD.add(d);
  }
});
t('city opening line names the state and "free stuff near you"; H1 unchanged', () => {
  const c = cities.find((x) => x.slug === 'columbus-oh'), h = seo.cityPage(c);
  assert.ok(/<p class="lead">/.test(h)); assert.ok(h.includes('<h1>Free stuff in Columbus, OH</h1>'));
  assert.ok(/Columbus, OH/.test(dec((h.match(/<meta name="description" content="([^"]*)/) || [])[1])));
});
t('category titles use "Near Me", are unique per city, and ≤60 chars', () => {
  const c = cities.find((x) => x.slug === 'dallas-tx'), seen = new Set();
  for (const k of gate.CATEGORIES) { const ti = titleOf(seo.categoryPage(c, k, { ...gobig.gateCategory(c.slug, k.slug), listings: [] })); assert.ok(ti.length <= 60 && !seen.has(ti), ti); seen.add(ti); }
  assert.strictEqual(titleOf(seo.categoryPage(c, gate.CATEGORIES.find((k) => k.slug === 'furniture'), { ...gobig.gateCategory(c.slug, 'furniture'), listings: [] })), 'Free Furniture Near Me in Dallas, TX (No Sign-Up) · YupFree');
});
t('About page: founder, Keller Texas, no home street address; linked from footer and sidebar; in sitemap', () => {
  const a = fs.readFileSync(path.join(__dirname, '../public/about.html'), 'utf8');
  const rendered = seo.staticPage('/about', 'about.html');
  assert.ok(/Michael E\. Perry/.test(a) && /Keller, Texas/.test(a) && /Dawne May/.test(a));
  assert.ok(!/Forest Glen|12724/.test(a) && !/Forest Glen|12724/.test(rendered));
  assert.ok(/"streetAddress":"12650 N Beach St Ste 114 PMB 6003"/.test(rendered) && /"addressLocality":"Fort Worth"/.test(rendered) && /"postalCode":"76244"/.test(rendered));
  assert.ok(/href="\/about"/.test(fs.readFileSync(path.join(__dirname, '../public/js/app.js'), 'utf8')) && /href="\/about"/.test(fs.readFileSync(path.join(__dirname, '../public/partials/market.html'), 'utf8')));
  assert.ok(seo.sitemapXml().includes('<loc>https://yupfree.com/about</loc>'));
});
console.log(failed ? `${failed} FAILED` : 'all title/about tests passed'); process.exit(failed ? 1 : 0);
