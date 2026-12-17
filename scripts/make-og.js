// Generates the 1200x630 share images (default + one per city) with headless Chrome.
//   CHROME_PATH=/usr/bin/google-chrome node scripts/make-og.js
const { chromium } = require('playwright-core');
const fs = require('fs'), path = require('path');
const { cities } = require('../src/cities');
const OUT = path.join(__dirname, '..', 'public', 'img');
fs.mkdirSync(path.join(OUT, 'og'), { recursive: true });
const LOGO = `<svg viewBox="0 0 40 40" width="84" height="84"><circle cx="20" cy="20" r="19" fill="#fde68a"/><path d="M11 21c0-5 4-9 9-9s9 4 9 9-4 8-9 8c-3 0-5-1-6.5-2.5" fill="none" stroke="#0f766e" stroke-width="3" stroke-linecap="round"/><path d="M13.5 26.5 9 31" stroke="#0f766e" stroke-width="3" stroke-linecap="round"/><circle cx="20" cy="21" r="3.2" fill="#f97352"/></svg>`;
const page = (big, small, pills) => `<!doctype html><html><body style="margin:0;width:1200px;height:630px;font-family:ui-sans-serif,system-ui,'Segoe UI',Roboto,Arial,sans-serif;color:#fff;background:linear-gradient(135deg,#0b2a27 0%,#0f766e 70%,#14b8a6 100%);position:relative;overflow:hidden">
<div style="position:absolute;right:-120px;top:-120px;width:520px;height:520px;border-radius:50%;background:rgba(253,230,138,.16)"></div>
<div style="position:absolute;right:120px;bottom:-200px;width:420px;height:420px;border-radius:50%;background:rgba(249,115,82,.22)"></div>
<div style="position:absolute;left:72px;top:64px;display:flex;align-items:center;gap:20px">${LOGO}<div style="font-size:54px;font-weight:800;letter-spacing:-1px">Yup<span style="color:#f97352">Free</span></div></div>
<div style="position:absolute;left:72px;top:228px;width:1000px"><div style="font-size:${big.length > 26 ? 78 : 92}px;font-weight:800;letter-spacing:-2.5px;line-height:1.02">${big}</div>
<div style="font-size:38px;margin-top:26px;opacity:.95;max-width:900px;line-height:1.25">${small}</div></div>
<div style="position:absolute;left:72px;bottom:52px;display:flex;gap:14px;align-items:center">${pills.map((p) => `<span style="background:rgba(255,255,255,.16);border:2px solid rgba(255,255,255,.35);border-radius:999px;padding:10px 22px;font-size:28px;font-weight:700">${p}</span>`).join('')}<span style="font-size:30px;font-weight:700;color:#fde68a;margin-left:12px">yupfree.com</span></div></body></html>`;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
  const shot = async (html, file) => { await p.setContent(html); await p.screenshot({ path: file }); console.log('saved', path.relative(process.cwd(), file)); };
  if (process.env.FORCE) await shot(page('Find it near you. Yup, it’s free.', 'Search free furniture, kids’ gear and household items by ZIP code.', ['Free to list', 'Unlimited free searches']), path.join(OUT, 'og-share.png'));
  if (!process.env.SHARE_ONLY) for (const c of cities) if (process.env.FORCE || !fs.existsSync(path.join(OUT, 'og', `${c.slug}.png`))) await shot(page(`Free stuff in ${c.name}, ${c.st || 'TX'}`, 'Furniture, appliances and more. Local pickup rules, safe exchange spots, donation options.', ['Search ZIP ' + c.zip, 'Free to list']), path.join(OUT, 'og', `${c.slug}.png`));
  await b.close();
})();
