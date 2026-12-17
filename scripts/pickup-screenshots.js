// Screenshots of the request -> pickup -> rate -> profile flow. Creates throwaway test accounts + a test listing.
//   BASE_URL=https://yupfree.com TAG=LIVE node scripts/pickup-screenshots.js
const { chromium } = require('playwright-core');
const fs = require('fs'), path = require('path');
const BASE = process.env.BASE_URL || 'http://localhost:3000', TAG = process.env.TAG || 'LOCAL';
const OUT = path.join(__dirname, '..', 'screenshots-final');
const photo = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(__dirname, '..', 'public/img/bookshelf.jpg')).toString('base64');
const stamp = Date.now();
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const mk = async (name, vp = { width: 1200, height: 900 }) => {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 }); const page = await ctx.newPage();
    page.on('dialog', (d) => d.accept());
    const r = await page.request.post(BASE + '/api/signup', { data: { name, email: `pickup-test-${stamp}-${name.split(' ')[0].toLowerCase()}@example.com`, password: 'test-password-123', agreeTerms: true, agreeAge: true } });
    const u = (await r.json()).user; return { ctx, page, id: u.id, req: page.request };
  };
  const api = async (who, p, method, data) => { const r = await who.req.fetch(BASE + p, { method, data }); return r.json().catch(() => ({})); };
  const A = await mk('Maria Tester'), B = await mk('Ben Requester'), C = await mk('Cara Neighbor'), D = await mk('Dan Helper');
  const post = async (title) => (await api(A, '/api/listings', 'POST', { title, description: 'Solid oak bookshelf with five adjustable shelves. A few scratches on the top, otherwise sturdy. Porch pickup, any evening this week.', category: 'Furniture', zip: '60614', condition: 'Good', pickup: 'Porch pickup', confirmFree: true, confirmSafe: true, photo })).listing;
  // Give Maria a rating history so the profile looks real: three completed giveaways reviewed by Cara, Dan and Ben.
  const hist = [[C, 5, 'Maria was super friendly and the desk lamp was exactly as described. Easy porch pickup!'], [D, 4, 'Quick and easy. The chair had a small scratch she told me about ahead of time.'], [B, 5, 'Lovely giver, on time, and the box of books was a great find. Thank you!']];
  for (const [who, stars, text] of hist) {
    const l = await post(`Test giveaway (please ignore) ${who === C ? 'desk lamp' : who === D ? 'office chair' : 'box of books'}`);
    await api(who, `/api/listings/${l.id}/request`, 'POST', {}); await api(A, `/api/listings/${l.id}/pickup`, 'POST', { requesterId: who.id });
    const pend = await api(who, '/api/pickups/pending'); await api(who, `/api/pickups/${pend.pickups[0].id}/confirm`, 'POST', { rating: stars, review: text });
  }
  const main = await post('Oak bookshelf with five shelves (test listing, please ignore)');

  // 1. Listing with "I want this"
  await B.page.goto(`${BASE}/search?loc=60614&radius=5&q=${encodeURIComponent('oak bookshelf')}`, { waitUntil: 'networkidle' });
  await B.page.click('#results .card'); await B.page.waitForSelector('#wantBtn'); await B.page.fill('#wantMsg', 'Hi Maria! I can pick it up Saturday morning with a truck.');
  await B.page.waitForTimeout(400);
  await B.page.screenshot({ path: path.join(OUT, `28-${TAG}-listing-i-want-this.png`) });
  await B.page.click('#wantBtn'); await B.page.waitForTimeout(600);
  await api(C, `/api/listings/${main.id}/request`, 'POST', { message: 'Could come tonight after 6!' });

  // 2. Poster picks recipient (account page)
  await A.page.goto(BASE + '/account', { waitUntil: 'networkidle' });
  await A.page.click(`[data-req="${main.id}"]`); await A.page.waitForSelector('[data-pick]'); await A.page.waitForTimeout(400);
  await (await A.page.$(`#rq-${main.id}`)).scrollIntoViewIfNeeded();
  await A.page.screenshot({ path: path.join(OUT, `29-${TAG}-poster-picks-recipient.png`) });
  await A.page.click(`[data-pick="${B.id}"]`); await A.page.waitForTimeout(800);
  await A.page.screenshot({ path: path.join(OUT, `30-${TAG}-poster-after-selection.png`) });

  // 3. Recipient prompt: banner + rate card
  await B.page.goto(BASE + '/account#pickups', { waitUntil: 'networkidle' }); await B.page.waitForSelector('.pickup .star');
  await B.page.click('.pickup .star[data-v="5"]'); await B.page.fill('.pickup textarea', 'Maria was friendly and the bookshelf was just as described. Easy pickup, thank you!');
  await B.page.dispatchEvent('.pickup textarea', 'input'); await B.page.waitForTimeout(300);
  await B.page.evaluate(() => window.scrollTo(0, 0));
  await B.page.screenshot({ path: path.join(OUT, `31-${TAG}-recipient-confirm-and-rate.png`) });
  const mob = await mk('Mobile Viewer', { width: 390, height: 844 });
  // mobile version of the same prompt for a fresh recipient
  const lm = await post('Mobile test giveaway (please ignore)'); await api(mob, `/api/listings/${lm.id}/request`, 'POST', {}); await api(A, `/api/listings/${lm.id}/pickup`, 'POST', { requesterId: mob.id });
  await mob.page.goto(BASE + '/account#pickups', { waitUntil: 'networkidle' }); await mob.page.waitForSelector('.pickup .star');
  await mob.page.click('.pickup .star[data-v="4"]'); await mob.page.fill('.pickup textarea', 'Great giver, quick handoff.'); await mob.page.dispatchEvent('.pickup textarea', 'input');
  await mob.page.screenshot({ path: path.join(OUT, `32-${TAG}-mobile-recipient-confirm-and-rate.png`) });
  await B.page.click('.pickup .go'); await B.page.waitForTimeout(800);

  // 4. Public profile with rating
  await B.page.goto(`${BASE}/u/${A.id}`, { waitUntil: 'networkidle' }); await B.page.waitForSelector('.review');
  await B.page.screenshot({ path: path.join(OUT, `33-${TAG}-profile-with-rating.png`), fullPage: true });
  await mob.page.goto(`${BASE}/u/${A.id}`, { waitUntil: 'networkidle' }); await mob.page.waitForSelector('.review');
  await mob.page.screenshot({ path: path.join(OUT, `34-${TAG}-mobile-profile-with-rating.png`), fullPage: true });
  // 5. Listing card/modal showing the giver's rating (after reviews exist)
  const main2 = await post('Oak bookshelf, tall (test listing, please ignore)');
  await B.page.goto(`${BASE}/search?loc=60614&radius=5&q=${encodeURIComponent('tall bookshelf')}`, { waitUntil: 'networkidle' });
  await B.page.click('#results .card'); await B.page.waitForSelector('.giver a'); await B.page.waitForTimeout(500);
  await B.page.screenshot({ path: path.join(OUT, `35-${TAG}-listing-with-giver-rating.png`) });
  // cleanup: take the test listings down
  for (const l of [main, main2, lm]) await api(A, `/api/listings/${l.id}`, 'DELETE');
  fs.writeFileSync('/tmp/pickup-test-users.json', JSON.stringify({ stamp, users: { A: A.id, B: B.id, C: C.id, D: D.id, mob: mob.id } }));
  await browser.close(); console.log('done', TAG);
})().catch((e) => { console.error(e); process.exit(1); });
