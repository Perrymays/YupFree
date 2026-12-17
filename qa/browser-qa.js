// Browser QA: console errors, failed requests, broken images, mobile overflow, label/alt basics, XSS execution, internal links.
const { chromium } = require('playwright-core');
const fs = require('fs');
const BASE = process.env.BASE_URL || 'https://yupfree.com';
const Q = JSON.parse(fs.readFileSync('/tmp/qa-results.json'));
const email = (i) => `qa-test-${Q.stamp}-${i}@example.com`;
const out = [], links = new Set();
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const run = async (label, vp, loginIdx, pages) => {
    const ctx = await browser.newContext({ viewport: vp });
    if (loginIdx) { const pg = await ctx.newPage(); await pg.request.post(BASE + '/api/login', { data: { email: email(loginIdx), password: 'qa-password-123' } }); await pg.close(); }
    for (const p of pages) {
      const page = await ctx.newPage(); const errs = [], bad = [];
      page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 160)); });
      page.on('pageerror', (e) => errs.push('pageerror: ' + e.message.slice(0, 160)));
      page.on('response', (r) => { if (r.status() >= 400 && !/unsubscribe\?t=bad|\/u\/nope|users\/nope/.test(r.url())) bad.push(`${r.status()} ${r.url().slice(0, 100)}`); });
      await page.goto(BASE + p, { waitUntil: 'networkidle' }).catch((e) => errs.push('goto ' + e.message));
      await page.waitForTimeout(1200);
      if (p.startsWith('/search')) { const c = await page.$('#results .card'); if (c) { await c.click(); await page.waitForTimeout(800); } }
      const info = await page.evaluate(() => {
        const imgs = [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.getAttribute('src')).map((i) => i.getAttribute('src'));
        const noAlt = [...document.images].filter((i) => !i.hasAttribute('alt')).map((i) => i.getAttribute('src'));
        const unl = [...document.querySelectorAll('input,select,textarea')].filter((el) => el.type !== 'hidden' && el.name !== 'website' && !el.getAttribute('aria-label') && !el.closest('label') && !(el.id && document.querySelector(`label[for="${el.id}"]`)) && !el.getAttribute('aria-labelledby')).map((el) => `${el.tagName.toLowerCase()}#${el.id || el.name || el.type}`);
        const overflow = document.documentElement.scrollWidth - window.innerWidth;
        const hrefs = [...document.querySelectorAll('a[href]')].map((a) => a.href).filter((h) => h.startsWith(location.origin));
        const emptyBtn = [...document.querySelectorAll('button,a')].filter((b) => !b.textContent.trim() && !b.getAttribute('aria-label') && !b.querySelector('img[alt]')).length;
        return { imgs, noAlt, unl, overflow, hrefs, xss: window.__xss === 1, lang: document.documentElement.lang, title: document.title, emptyBtn };
      });
      info.hrefs.forEach((h) => links.add(h.split('#')[0]));
      out.push({ label, page: p, errs, bad, ...info, hrefs: undefined });
      if (info.xss || errs.length || bad.length || info.imgs.length || info.unl.length || info.noAlt.length || info.overflow > 1 || info.emptyBtn) await page.screenshot({ path: `/tmp/qa-${label}-${p.replace(/\W+/g, '_').slice(0, 40)}.png`, fullPage: false });
      await page.close();
    }
    await ctx.close();
  };
  const pages = ['/', '/search?loc=60614&radius=5&q=QA%20TEST%20xss', '/search?loc=60614&radius=10&q=bookshelf', '/search?loc=59101&radius=10&q=zzzz', '/post', '/pricing', '/faq', '/terms', '/privacy', '/safety', '/about-data', '/signup', '/login', '/unsubscribe?t=bad', `/u/${Q.users.P}`, '/u/nope'];
  await run('desktop-anon', { width: 1280, height: 900 }, 0, pages);
  await run('mobile-anon', { width: 390, height: 844 }, 0, pages);
  await run('desktop-poster', { width: 1280, height: 900 }, 2, ['/account', '/search?loc=60614&radius=5&q=QA%20TEST%20xss', `/u/${Q.users.P}`]);
  await run('mobile-buyer', { width: 390, height: 844 }, 3, ['/account', '/post', '/search?loc=60614&radius=10&q=bookshelf']);
  // internal link check
  const linkRes = [];
  for (const l of links) { const r = await fetch(l, { redirect: 'manual' }); if (r.status >= 400) linkRes.push(`${r.status} ${l}`); }
  // open the owner's request panel in the modal for XSS on request message
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const pg = await ctx.newPage();
  await pg.request.post(BASE + '/api/login', { data: { email: email(2), password: 'qa-password-123' } });
  await pg.goto(BASE + '/account', { waitUntil: 'networkidle' }); const btn = await pg.$('[data-req]'); if (btn) { await btn.click(); await pg.waitForTimeout(800); }
  const x2 = await pg.evaluate(() => window.__xss === 1);
  const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 900 } }); const pb = await ctx2.newPage();
  await pb.request.post(BASE + '/api/login', { data: { email: email(3), password: 'qa-password-123' } });
  await pb.goto(BASE + '/account#wanted', { waitUntil: 'networkidle' }); await pb.waitForTimeout(1000); const x3 = await pb.evaluate(() => window.__xss === 1);
  await pb.screenshot({ path: '/tmp/qa-buyer-account.png' });
  await browser.close();
  fs.writeFileSync('/tmp/qa-browser.json', JSON.stringify({ out, linkRes, xssOwnerPanel: x2, xssBuyerAccount: x3, linksChecked: links.size }, null, 1));
  for (const o of out) { const issues = []; if (o.xss) issues.push('XSS EXECUTED'); if (o.errs.length) issues.push('console: ' + o.errs.join(' | ')); if (o.bad.length) issues.push('http: ' + o.bad.join(' | ')); if (o.imgs.length) issues.push('broken img: ' + o.imgs.join(',')); if (o.noAlt.length) issues.push('no alt: ' + o.noAlt.join(',')); if (o.unl.length) issues.push('unlabeled: ' + o.unl.join(',')); if (o.overflow > 1) issues.push('h-overflow ' + o.overflow + 'px'); if (o.emptyBtn) issues.push(o.emptyBtn + ' empty buttons/links'); if (!o.lang) issues.push('no lang'); if (issues.length) console.log(`${o.label} ${o.page}: ${issues.join(' ; ')}`); }
  console.log('links checked', links.size, 'broken', linkRes); console.log('xss owner panel', x2, 'xss buyer account', x3);
})().catch((e) => { console.error(e); process.exit(1); });
