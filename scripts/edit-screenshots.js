// Live screenshots: edit page (desktop + mobile) and the logged-out report prompt.
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE_URL || 'https://yupfree.com';
const OUT = path.join(__dirname, '..', 'screenshots-final');
const PNG = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(__dirname, '../public/img/bookshelf.jpg')).toString('base64');
const stamp = Date.now();
const email = `qa-test-${stamp}-edit@example.com`;
const password = 'qa-password-123';
const jar = {};
async function call(p, method = 'GET', body) {
  const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body ? JSON.stringify(body) : undefined });
  for (const c of r.headers.getSetCookie?.() || []) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${method} ${p} ${r.status} ${j.error || ''}`);
  return j;
}
(async () => {
  await call('/api/signup', 'POST', { name: 'QA Editor', email, password, agreeTerms: true, agreeAge: true });
  const { listing } = await call('/api/listings', 'POST', {
    title: 'QA TEST oak bookshelf gray', description: 'Sturdy oak bookshelf with five shelves, gray finish, easy porch pickup.',
    category: 'Furniture', condition: 'Good', zip: '60614', pickup: 'Porch pickup', confirmFree: true, confirmSafe: true, photo: PNG,
  });
  fs.writeFileSync('/tmp/edit-shot-ids.json', JSON.stringify({ email, listingId: listing.id, stamp }));
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const login = async (ctx) => {
    const p = await ctx.newPage();
    await p.request.post(BASE + '/api/login', { data: { email, password } });
    await p.close();
  };
  const shot = async (name, vp, fn) => {
    const ctx = await browser.newContext({ viewport: vp });
    await fn(ctx, await ctx.newPage());
    await ctx.close();
    console.log('wrote', name);
  };
  await shot('51-edit-listing-desktop.png', { width: 1280, height: 900 }, async (ctx, page) => {
    await login(ctx);
    await page.goto(BASE + '/post?id=' + encodeURIComponent(listing.id), { waitUntil: 'networkidle' });
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(OUT, '51-edit-listing-desktop.png'), fullPage: true });
  });
  await shot('52-edit-listing-mobile.png', { width: 390, height: 844 }, async (ctx, page) => {
    await login(ctx);
    await page.goto(BASE + '/post?id=' + encodeURIComponent(listing.id), { waitUntil: 'networkidle' });
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(OUT, '52-edit-listing-mobile.png'), fullPage: true });
  });
  await shot('53-report-listing-logged-out.png', { width: 1280, height: 900 }, async (ctx, page) => {
    await page.goto(BASE + '/search?loc=60614&radius=5&q=' + encodeURIComponent(listing.title), { waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);
    const card = await page.$('#results .card, .grid .card, article.card');
    if (!card) throw new Error('no card for report screenshot');
    await card.click();
    await page.waitForTimeout(600);
    await page.getByRole('button', { name: 'Report' }).click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT, '53-report-listing-logged-out.png'), fullPage: false });
  });
  await browser.close();
  console.log('done', listing.id);
})().catch((e) => { console.error(e); process.exit(1); });
