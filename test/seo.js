// SEO city pages, sitemap/robots, campaign redirects and the cookie-free analytics.
// Starts its own server with a throwaway DATA_DIR and Stripe/REWARDS off.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const PORT = 3154, BASE = `http://localhost:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'yf-seo-'));
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1';
const zips = require('../data/zips.json');
const { cities } = require('../src/cities');
const { links } = require('../src/campaign-links');
let failed = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failed++; };
const get = (p, h = {}) => fetch(BASE + p, { redirect: 'manual', headers: { 'user-agent': UA, ...h } });
const text = async (p, h) => { const r = await get(p, h); return { r, t: await r.text() }; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const env = { ...process.env, PORT, DATA_DIR: DATA, REWARDS: 'off', STRIPE_SECRET_KEY: '', STRIPE_WEBHOOK_SECRET: '', BASE_URL: 'https://yupfree.com' };
  let srv = spawn('node', ['server.js'], { env, stdio: 'ignore' });
  try {
    for (let i = 0; i < 40; i++) { try { if ((await fetch(BASE + '/api/config')).ok) break; } catch {} await wait(250); }

    // ---- City pages ----
    const bodies = [];
    for (const c of cities) {
      const { r, t } = await text(`/free-stuff/${c.slug}`);
      bodies.push(t);
      ok(r.status === 200, `${c.slug} returns 200`);
      ok(t.includes(`<link rel="canonical" href="https://yupfree.com/free-stuff/${c.slug}">`), `${c.slug} has its canonical tag`);
      ok(/property="og:image" content="https:\/\/yupfree\.com\/img\/og\/[a-z-]+\.png"/.test(t) && /name="twitter:card"/.test(t), `${c.slug} has OG + Twitter tags`);
      ok(t.includes('"@type":"FAQPage"') && t.includes('"@type":"BreadcrumbList"'), `${c.slug} has FAQ + breadcrumb schema`);
      ok(new RegExp(`name="loc"[^>]*value="${c.zip}"`).test(t), `${c.slug} search box is prefilled with ${c.zip}`);
      ok(!!zips[c.zip], `${c.slug} ZIP exists in the ZIP table`);
      ok(t.includes('Free to list. Unlimited listings. No subscription needed.'), `${c.slug} shows the free-to-list line`);
      const words = t.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
      ok(words > 800, `${c.slug} has substantial content (${words} words)`);
      ok(/<meta name="viewport"/.test(t) && !/<script[^>]+src="https?:\/\/(?!yupfree)/.test(t), `${c.slug} is mobile-ready with no third-party scripts`);
      const img = await get(`/img/og/${c.slug}.png`); ok(img.status === 200 && img.headers.get('content-type') === 'image/png', `${c.slug} share image exists`);
    }
    // uniqueness: the body text must differ page to page (strip tags, compare 8-word shingles)
    const shingles = (h) => { const w = h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, ' ').replace(/\s+/g, ' ').toLowerCase().split(' '); const s = new Set(); for (let i = 0; i + 8 < w.length; i++) s.add(w.slice(i, i + 8).join(' ')); return s; };
    const sh = bodies.map(shingles); let worst = 0;
    for (let i = 0; i < sh.length; i++) for (let j = i + 1; j < sh.length; j++) { let n = 0; for (const x of sh[i]) if (sh[j].has(x)) n++; worst = Math.max(worst, n / Math.min(sh[i].size, sh[j].size)); }
    ok(worst < 0.6, `city pages are not duplicates (max shared 8-word phrases ${(worst * 100).toFixed(0)}%)`);
    ok((await get('/free-stuff/FORT-WORTH-TX')).status === 301, 'case variants 301 to the canonical slug');
    ok((await get('/free-stuff/nowhere-tx')).status === 404, 'unknown city is a 404');
    const hub = await text('/free-stuff'); ok(hub.r.status === 200 && cities.every((c) => hub.t.includes(`/free-stuff/${c.slug}`)), 'hub lists every city');

    // ---- sitemap + robots ----
    const sm = await text('/sitemap.xml');
    ok(sm.r.status === 200 && /xml/.test(sm.r.headers.get('content-type')), 'sitemap.xml is XML');
    ok(cities.every((c) => sm.t.includes(`https://yupfree.com/free-stuff/${c.slug}`)) && sm.t.includes('<loc>https://yupfree.com/</loc>'), 'sitemap lists home + every city');
    ok(!/signup|login|account|\/go\/|\/api\//.test(sm.t), 'sitemap leaves out signup/login/account/redirects/API');
    const rb = await text('/robots.txt');
    ok(rb.r.status === 200 && /Sitemap: https:\/\/yupfree\.com\/sitemap\.xml/.test(rb.t) && /Disallow: \/api\//.test(rb.t), 'robots.txt links the sitemap and blocks /api/');
    const home = await text('/'); ok(home.t.includes('rel="canonical"') && home.t.includes('application/ld+json') && home.t.includes('og:image'), 'home page carries canonical, schema and OG tags');
    ok(home.t.includes('<h1>All The Free Stuff In One Place!</h1>') && home.t.includes('100% free, unlimited searches, no sign-up.'), 'home H1 and supporting line are live in the served page');
    ok(/<title>Free Stuff Near Me: Search Free Furniture &amp; More · YupFree<\/title>/.test(home.t) && /property="og:title" content="Free Stuff Near Me: Search Free Furniture &amp; More · YupFree"/.test(home.t), 'home title and og:title target "free stuff near me"');
    for (const gp of ['/free-stuff-near-me', '/free-stuff-on-offerup-and-marketplace', '/curb-alerts-near-me']) {
      const g = await text(gp);
      ok(g.r.status === 200 && g.t.includes(`<link rel="canonical" href="https://yupfree.com${gp}">`) && !/noindex/.test(g.t) && sm.t.includes(`<loc>https://yupfree.com${gp}</loc>`) && home.t.includes(`href="${gp}"`) && g.t.includes('"@type":"FAQPage"'), `${gp} is live, canonical, in the sitemap, linked from home and has FAQ schema`);
      ok(!/10 free searches|searches a week|<img/i.test(g.t) && /not affiliated/i.test(g.t), `${gp} has no old quota wording, no logos, and an independence line`);
    }
    const hubT = await text('/free-stuff'); ok(['/free-stuff-near-me', '/free-stuff-on-offerup-and-marketplace', '/curb-alerts-near-me'].every((gp) => hubT.t.includes(`href="${gp}"`)), 'hub links the three guide pages');
    const search = await text('/search');
    ok(search.t.includes('<h1>All The Free Stuff In One Place!</h1>') && search.t.includes('100% free, unlimited searches, no sign-up.'), 'search hero includes the headline');
    const keller = await text('/free-stuff/keller-tx');
    ok(/<h1>Free stuff in Keller, TX<\/h1>/.test(keller.t) && !/<h1>All The Free Stuff In One Place!</.test(keller.t), 'city page H1 stays SEO-specific');
    ok(/noindex/.test((await text('/signup')).t), 'signup is noindex');
    const gz = await fetch(BASE + '/free-stuff/keller-tx', { headers: { 'accept-encoding': 'gzip', 'user-agent': UA } }); ok(gz.headers.get('content-encoding') === 'gzip', 'responses are gzip-compressed');

    // ---- campaign links ----
    ok(links.length >= 20 && new Set(links.map((l) => l.code)).size === links.length, `${links.length} unique campaign codes`);
    for (const l of links) {
      const r = await get(`/go/${l.code}`); const loc = r.headers.get('location') || '';
      if (r.status !== 302 || !loc.includes(`utm_source=${l.utm.utm_source}`) || !loc.includes(`utm_content=${l.utm.utm_content}`)) { ok(false, `/go/${l.code} redirects with its UTM tags (${r.status} ${loc})`); }
    }
    const g = await get('/go/fb-keller'); ok(g.status === 302 && /\/free-stuff\/keller-tx\?utm_source=facebook/.test(g.headers.get('location')) && /noindex/.test(g.headers.get('x-robots-tag') || ''), '/go/fb-keller -> Keller page with UTM, noindex');
    ok((await get('/go/not-a-code')).status === 302, 'unknown /go code falls back to home');

    // ---- analytics (fresh server + data dir so the counts are exact) ----
    srv.kill('SIGTERM'); await wait(500);
    fs.rmSync(DATA, { recursive: true, force: true }); fs.mkdirSync(DATA);
    srv = spawn('node', ['server.js'], { env, stdio: 'ignore' });
    for (let i = 0; i < 40; i++) { try { if ((await fetch(BASE + '/api/config')).ok) break; } catch {} await wait(250); }
    const an = () => JSON.parse(fs.readFileSync(path.join(DATA, 'analytics.json'), 'utf8'));
    await get('/free-stuff/keller-tx?utm_source=flyer&utm_medium=print&utm_campaign=launch_dfw&utm_content=keller', { 'fly-client-ip': '8.8.8.1' });
    await get('/', { 'fly-client-ip': '8.8.8.1', referer: 'https://www.facebook.com/groups/x' });
    await get('/', { 'fly-client-ip': '8.8.8.2', dnt: '1' });
    await get('/', { 'fly-client-ip': '8.8.8.3', 'sec-gpc': '1' });
    await get('/', { 'fly-client-ip': '8.8.8.4', 'user-agent': 'Googlebot/2.1' });
    await fetch(BASE + '/api/track', { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': UA }, body: JSON.stringify({ event: 'share_click', channel: 'copy' }) });
    await fetch(BASE + '/api/track', { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': UA }, body: JSON.stringify({ event: 'share_click', channel: '<script>' }) });
    const s = await fetch(BASE + '/api/signup', { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': UA }, body: JSON.stringify({ name: 'Seo Test', email: `seo${Date.now()}@example.com`, password: 'password123', agreeTerms: true, agreeAge: true, acq: { source: 'Flyer', medium: 'print', campaign: 'launch_dfw', content: 'keller<b>', landing: '/free-stuff/keller-tx' } }) });
    ok(s.ok, 'signup with an attribution object works');
    srv.kill('SIGTERM'); await wait(800);
    const day = Object.values(an().days)[0];
    ok(day.pv === 2, `counts 2 pageviews (DNT, GPC and bots are ignored): ${day.pv}`);
    ok(day.uv === 1, `same visitor counted once: ${day.uv}`);
    ok(day.sources.flyer === 1 && day.sources.facebook === 1, `sources tracked ${JSON.stringify(day.sources)}`);
    ok(Object.keys(day.utm).includes('flyer|print|launch_dfw|keller'), 'UTM campaign key recorded');
    ok(day.events['share_click:copy'] === 1 && !Object.keys(day.events).some((k) => k.includes('script')), 'share clicks counted, junk channel rejected');
    ok(day.events.signup === 1, 'signup event counted');
    const raw = fs.readFileSync(path.join(DATA, 'analytics.json'), 'utf8');
    ok(!raw.includes('8.8.8.') && !raw.includes('Mozilla') && !/seo\d+@/.test(raw), 'analytics file holds no IPs, user agents or emails');
    const users = JSON.parse(fs.readFileSync(path.join(DATA, 'users.json'), 'utf8'));
    const u = users[users.length - 1];
    ok(u.acq && u.acq.source === 'flyer' && u.acq.content === 'kellerb' && u.acq.campaign === 'launch_dfw', `signup stored sanitized attribution ${JSON.stringify(u.acq)}`);
    const rep = require('child_process').spawnSync('node', ['scripts/analytics-report.js', '--days=3'], { env: { ...process.env, DATA_DIR: DATA }, encoding: 'utf8' });
    ok(rep.status === 0 && /flyer\|print\|launch_dfw\|keller/.test(rep.stdout) && !/@/.test(rep.stdout), 'report script runs and shows the campaign without emails');
    const pv = fs.readFileSync(path.join(__dirname, '..', 'public', 'privacy.html'), 'utf8');
    ok(/id="analytics"/.test(pv) && /no cookies/i.test(pv), 'privacy policy documents the analytics');
  } finally { try { srv.kill(); } catch {} fs.rmSync(DATA, { recursive: true, force: true }); }
  console.log(failed ? `\n${failed} FAILED` : '\nAll SEO/analytics checks passed'); process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
