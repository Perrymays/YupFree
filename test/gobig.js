// Go Big pages: 817 Census places, category-by-city and moving pages, and the hidden-until-ready quality gate.
// Starts its own server with a throwaway DATA_DIR, no Trash Nothing key (so no API calls are possible) and Stripe off.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const PORT = 3160, BASE = `http://localhost:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'yf-gobig-'));
const UA = 'Mozilla/5.0 (X11; Linux x86_64) Chrome/130 Safari/537.36';
const census = require('../data/census-places-50k.json');
const { cities } = require('../src/cities');
let failed = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failed++; };
const get = (p) => fetch(BASE + p, { redirect: 'manual', headers: { 'user-agent': UA } });
const text = async (p) => { const r = await get(p); return { r, t: await r.text() }; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const isNoindex = (r, t) => /noindex/.test(r.headers.get('x-robots-tag') || '') && /<meta name="robots" content="noindex,follow">/.test(t);
const words = (t) => t.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;

async function start() {
  const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT, DATA_DIR: DATA, REWARDS: 'off', STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '', TRASHNOTHING_API_KEY: '', GATE_TN_DAILY: '', BASE_URL: 'https://yupfree.com' }, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE + '/api/config')).ok) break; } catch {} await wait(250); }
  return srv;
}
async function main() {
  // ---- data ----
  ok(census.places.length === 817, `Census list has all 817 places of 50,000+ (Vintage 2024): ${census.places.length}`);
  ok(census.places.every((p) => p.pop >= 50000 && p.lat && p.lon && /^\d{5}$/.test(p.zip || '')), 'every place has a population, internal point and ZIP');
  let srv = await start();
  try {
    const gobig = require('../src/gobig');
    ok(gobig.expansionList.length === 817 - cities.filter((c) => gobig.placeBySlug[c.slug]).length, `${gobig.expansionList.length} new city pages (817 minus the original pages already covering them)`);

    // ---- originals untouched ----
    const sm0 = await text('/sitemap.xml');
    ok(cities.every((c) => sm0.t.includes(`https://yupfree.com/free-stuff/${c.slug}<`)), `all ${cities.length} original city pages are still in the sitemap`);
    const orig = await text('/free-stuff/denver-co');
    ok(orig.r.status === 200 && !/noindex/.test(orig.t) && !/data-mode="cached"/.test(orig.t), 'original city pages stay indexable with the normal live preview');

    // ---- gated pages exist, are hidden and are left out of the sitemap ----
    const exp = await text('/free-stuff/sandy-springs-ga');
    ok(exp.r.status === 200 && isNoindex(exp.r, exp.t), 'expansion city page renders and is noindex until the gate passes');
    ok(/about 106,000 people in Georgia \(U\.S\. Census Bureau, Vintage 2024 population estimate\)/.test(exp.t), 'expansion page uses the Census population');
    ok(/We have not verified Sandy Springs’s/.test(exp.t) && /data-mode="cached"/.test(exp.t), 'no unverified local rules are claimed; preview is cache-only');
    ok(words(exp.t) > 700, `expansion page has substantial content (${words(exp.t)} words)`);
    const cat = await text('/free-stuff/denver-co/couches');
    ok(cat.r.status === 200 && isNoindex(cat.r, cat.t) && /Free couches and sofas in Denver, CO/.test(cat.t), 'category page renders, noindex without listings');
    ok(/has not seen any listings for free couches and sofas within \d+ miles/.test(cat.t), 'category page states the real (zero) listing count');
    const mv = await text('/moving/phoenix-az');
    ok(mv.r.status === 200, 'moving page renders');
    const mvDal = await text('/moving/dallas-tx');
    ok(!/noindex/.test(mvDal.t) && /Source/.test(mvDal.t), 'moving page with checked local facts (Dallas) is indexable and cites its source');
    ok(/national figures, not Dallas-specific/.test(mvDal.t), 'moving page labels national Census figures as national');
    ok((await get('/free-stuff/sandy-springs-ga/couches')).status === 404, 'category pages only exist for the top 100 cities');
    ok((await get('/free-stuff/denver-co/mattresses')).status === 404, 'unknown categories are 404 (no used-mattress pages)');
    ok((await get('/moving/nowhere-xx')).status === 404, 'unknown moving page is 404');
    ok((await get('/free-stuff/Sandy-Springs-GA')).status === 301, 'case variants redirect');
    ok(!sm0.t.includes('/free-stuff/sandy-springs-ga') && !sm0.t.includes('/free-stuff/denver-co/couches'), 'gated pages are not in the sitemap');
    ok(sm0.t.includes('/moving/dallas-tx'), 'fact-checked moving pages are in the sitemap');
    const pv = await (await get('/api/area-preview?kind=category&slug=denver-co&cat=couches')).json();
    ok(Array.isArray(pv.results) && pv.results.length === 0, 'cache-only preview works with an empty index');

    // ---- the gate opens with real listings (3 YupFree posts near Sandy Springs, 2 of them couches) ----
    const now = new Date().toISOString();
    const L = (id, title, category) => ({ id, title, description: 'Real test listing', category, zip: '30328', lat: 33.93, lon: -84.36, postedAt: now, status: 'available', userId: 'u1' });
    fs.writeFileSync(path.join(DATA, 'community-listings.json'), JSON.stringify([L('c1', 'Gray couch', 'Furniture'), L('c2', 'Leather sofa', 'Furniture'), L('c3', 'Kids bike', 'Sports & Outdoors')]));
    srv.kill('SIGTERM'); await wait(600); srv = await start();
    const exp2 = await text('/free-stuff/sandy-springs-ga');
    ok(exp2.r.status === 200 && !/noindex/.test(exp2.t) && !exp2.r.headers.get('x-robots-tag'), 'expansion page becomes indexable once it has 3 real listings');
    const sm1 = await text('/sitemap.xml');
    ok(sm1.t.includes('https://yupfree.com/free-stuff/sandy-springs-ga<'), 'and it joins the sitemap');
    ok(sm1.t.includes('/free-stuff/atlanta-ga/couches'), 'a category page with 2 matching listings opens (threshold lowered from 3 to 2 on Dec 7, 2026)');
    ok(!sm1.t.includes('/free-stuff/atlanta-ga/bikes'), 'a category page with only 1 matching listing stays hidden');
    const pv2 = await (await get('/api/area-preview?kind=city&slug=sandy-springs-ga')).json();
    ok(pv2.results.length === 3 && pv2.results[0].source === 'community', 'preview lists the real listings');
    const hub = await text('/free-stuff');
    ok(hub.t.includes('/free-stuff/sandy-springs-ga'), 'hub links the newly indexable city');
    ok(!fs.existsSync(path.join(DATA, 'tn-usage.json')) || JSON.parse(fs.readFileSync(path.join(DATA, 'tn-usage.json'), 'utf8')).count === 0, 'no Trash Nothing requests were made');
  } finally { try { srv.kill(); } catch {} await new Promise((r) => setTimeout(r, 400)); try { fs.rmSync(DATA, { recursive: true, force: true }); } catch { /* temp dir cleanup race */ } }

  // ---- gate unit checks: Trash Nothing observations, 30-day window, category matching ----
  const gate = require('../src/gate'); gate._reset();
  const d = (days) => new Date(Date.now() - days * 864e5).toISOString().replace('Z', '');
  gate.observeTrashNothing([{ id: 'tn-1', title: 'Couch (Midtown)', lat: 39.74, lon: -104.99, postedAt: d(1), url: 'https://trashnothing.com/post/1' }, { id: 'tn-2', title: 'Sofa', lat: 39.75, lon: -104.98, postedAt: d(3) }, { id: 'tn-3', title: 'Loveseat', lat: 39.73, lon: -104.97, postedAt: d(45) }, { id: 'tn-4', title: 'Futon', lat: 39.72, lon: -105.0, postedAt: d(2) }]);
  const g1 = gate.check({ key: 't1', lat: 39.7392, lon: -104.9903, radius: 15, cat: 'couches' });
  ok(g1.indexable && g1.listings === 3, `Trash Nothing observations count (old post excluded): ${g1.listings}`);
  ok(!gate.check({ key: 't2', lat: 39.7392, lon: -104.9903, radius: 15, cat: 'bikes' }).indexable, 'non-matching category stays hidden');
  ok(gate.categoriesOf({ title: 'Free dresser', category: 'Furniture' }).includes('dressers'), 'category matching');
  console.log(failed ? `\n${failed} FAILED` : '\nAll Go Big page checks passed'); process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
