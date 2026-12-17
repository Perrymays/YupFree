// Free items only: wanted/request posts, priced posts and for-sale text never reach the grid; header/landing layout wiring.
const fs = require('fs'), path = require('path'), assert = require('assert');
const { isFreeOffer } = require('../src/free-only');
const tn = require('../src/sources/trashnothing');
let failed = 0;
const t = (name, fn) => { try { fn(); console.log('PASS ', name); } catch (e) { failed++; console.log('FAIL ', name, '-', e.message); } };
const L = (o) => ({ source: 'trashnothing', title: 'Oak desk (Lincoln Park)', description: 'Solid desk, porch pickup.', ...o });
t('plain free offers pass; "originally $300, free" is still free', () => { assert.ok(isFreeOffer(L({}))); assert.ok(isFreeOffer(L({ description: 'Originally $300 new. Free to a good home.' }))); });
t('wanted / ISO / looking-for posts are dropped', () => { for (const title of ['WANTED: couch', 'Wanted - bike', 'ISO a crib', 'Looking for a desk', 'In search of plants']) assert.ok(!isFreeOffer(L({ title })), title); assert.ok(!isFreeOffer(L({ type: 'wanted' }))); assert.ok(!isFreeOffer(L({ type: 'admin' }))); });
t('priced or for-sale posts are dropped', () => {
  for (const o of [{ title: 'Couch $40' }, { title: 'Table 25 dollars' }, { description: 'asking $25 obo' }, { description: 'For sale, great shape' }, { description: 'free but pay via Venmo' }, { description: 'Cash only, $10 firm' }, { price: 15 }, { isFree: false }]) assert.ok(!isFreeOffer(L(o)), JSON.stringify(o));
});
t('YupFree community listings are always shown (they are confirmed free when posted)', () => assert.ok(isFreeOffer({ source: 'community', title: 'Bookshelf', description: 'free' })));
t('Trash Nothing adapter drops wanted posts and tags offers', () => {
  const base = { post_id: '1', title: 'OFFER: Lamp (Loop)', content: 'Nice lamp', latitude: 41.9, longitude: -87.6, date: '2026-11-27T10:00:00Z', url: 'https://trashnothing.com/post/1' };
  assert.strictEqual(tn.mapPost({ ...base, type: 'wanted' }), null); assert.strictEqual(tn.mapPost({ ...base, type: 'admin' }), null);
  const m = tn.mapPost({ ...base, type: 'offer' }); assert.ok(m && m.type === 'offer' && m.source === 'trashnothing' && m.url);
});
const pub = (f) => fs.readFileSync(path.join(__dirname, '../public', f), 'utf8');
t('top banner: small logo, Alerts + Messages + Log in at the right, logo position is a one-word switch', () => {
  const a = pub('js/app.js');
  assert.ok(/const LOGO_POSITION = 'left'/.test(a) && /brand brand-sm/.test(a)); assert.ok(/id="navAlerts" href="\/account#wanted"/.test(a) && /id="navMsgs" href="\/account#pickups"/.test(a) && /href="\/login">Log in/.test(a));
  assert.ok(/\.logo-center \.nav\{display:grid/.test(pub('css/styles.css')));
});
t('landing page and search share the marketplace layout; city pages keep their own H1', () => {
  assert.ok(pub('index.html').includes('<!--include:market-->') && pub('search.html').includes('<!--include:market-->') && pub('index.html').includes('/js/market.js'));
  assert.ok(!/<section class="hero">/.test(pub('index.html')));
});
console.log(failed ? `${failed} FAILED` : 'all free-only/layout tests passed'); process.exit(failed ? 1 : 0);
