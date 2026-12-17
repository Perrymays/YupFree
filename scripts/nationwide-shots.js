// Screenshots + checks for the nationwide location input. BASE_URL=https://yupfree.com OUT=screenshots-final node scripts/nationwide-shots.js
const { chromium } = require('playwright-core');
const path = require('path');
const BASE = process.env.BASE_URL || 'http://localhost:3000';
const OUT = process.env.OUT || path.join(__dirname, '..', 'screenshots-final');
const START = Number(process.env.START || 54), TAG = process.env.TAG || 'LIVE';
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  let n = START; const res = [];
  const ck = (ok, m) => { res.push(`${ok ? 'PASS' : 'FAIL'} ${m}`); console.log(res[res.length - 1]); };
  for (const [label, vp, mobile] of [['desktop', { width: 1366, height: 900 }, false], ['mobile', { width: 390, height: 844 }, true]]) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
    const page = await ctx.newPage(); const errs = [];
    page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    const shot = async (name, opts = {}) => { const f = `${String(n++).padStart(2, '0')}-${TAG}-${label}-${name}.png`; await page.screenshot({ path: path.join(OUT, f), fullPage: opts.full !== false }); console.log('saved', f); };
    // homepage: autocomplete for a non-DFW city
    await page.goto(BASE + '/', { waitUntil: 'networkidle' });
    await page.fill('#loc', 'denv'); await page.waitForSelector('.place-sug li'); 
    ck((await page.textContent('.place-sug li')).startsWith('Denver, CO'), `${label}: typing "denv" suggests Denver, CO first`);
    await shot('home-autocomplete-denver', { full: false });
    await page.click('.place-sug li'); ck((await page.inputValue('#loc')) === 'Denver, CO', `${label}: picking a suggestion fills "Denver, CO"`);
    await page.fill('#q', 'couch'); await page.click('#heroSearch button[type=submit]'); await page.waitForSelector('.dl-panel'); await page.waitForTimeout(500);
    const cl = await page.getAttribute('.dl-tile:has-text("Craigslist")', 'href');
    ck(/^https:\/\/denver\.craigslist\.org\/search\/zip\?/.test(cl), `${label}: Craigslist card -> ${cl.slice(0, 70)}`);
    ck(/Denver, CO/.test(await page.textContent('#rsub')), `${label}: results header says ${(await page.textContent('#rsub')).trim()}`);
    await shot('search-denver-co');
    // ZIP 10001
    await page.goto(BASE + '/search?loc=10001&radius=10&q=desk', { waitUntil: 'networkidle' }); await page.waitForSelector('.dl-panel'); await page.waitForTimeout(400);
    const cl2 = await page.getAttribute('.dl-tile:has-text("Craigslist")', 'href'); ck(/^https:\/\/newyork\.craigslist\.org\//.test(cl2), `${label}: ZIP 10001 -> ${cl2.slice(0, 60)}`);
    await shot('search-zip-10001');
    // city form on the search page + invalid input message
    await page.fill('#loc', 'Atlantis, ZZ'); await page.click('#sform button[type=submit]'); await page.waitForTimeout(800);
    ck(/US city and state/.test(await page.textContent('#results')), `${label}: bad place shows a friendly message`);
    // post form
    await page.goto(BASE + '/post', { waitUntil: 'networkidle' });
    await page.fill('#zip', 'port'); await page.waitForSelector('.place-sug li'); await page.evaluate(() => document.getElementById('zip').scrollIntoView({ block: 'start' })); await page.waitForTimeout(200); await shot('post-form-location-autocomplete', { full: false });
    await page.fill('#zip', 'Portland, OR'); await page.evaluate(() => document.querySelector('.place-sug') && (document.querySelector('.place-sug').hidden = true));
    await shot('post-form-location');
    const real = errs.filter((e) => !/status of 400/.test(e)); ck(real.length === 0, `${label}: no console/page errors (the intentional bad-place 400 aside) ${real.slice(0, 2).join(' | ')}`);
    await ctx.close();
  }
  await browser.close(); process.exit(res.some((r) => r.startsWith('FAIL')) ? 1 : 0);
})();
