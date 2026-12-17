// The free-to-list promise must appear everywhere a poster or buyer decides.
const fs = require('fs'), path = require('path');
// Pages that share the marketplace partial (<!--include:market-->) are checked with the partial expanded.
const readPage = (f) => fs.readFileSync(path.join(__dirname, '../public', f), 'utf8').replace(/<!--include:([a-z-]+)-->/g, (m, n) => fs.readFileSync(path.join(__dirname, '../public/partials', n + '.html'), 'utf8'));
const LINE = 'Free to list. Unlimited listings. No subscription needed.';
let bad = 0;
for (const f of ['index.html', 'post.html', 'pricing.html', 'faq.html', 'search.html']) {
  const ok = readPage(f).includes(LINE);
  console.log(ok ? 'PASS ' : 'FAIL ', `${f} says "${LINE}"`); if (!ok) bad++;
}
const terms = fs.readFileSync(path.join(__dirname, '../public/terms.html'), 'utf8');
for (const k of ['id="rewards"', 'no cash value', 'revoke', 'genuine', 'void the rewards', 'id="reviews"', 'we may remove or hide any review', 'user content']) { const ok = terms.toLowerCase().includes(k.toLowerCase()); console.log(ok ? 'PASS ' : 'FAIL ', `terms rewards section has ${k}`); if (!ok) bad++; }
const pub = readPage;
const chk = (ok, m) => { console.log(ok ? 'PASS ' : 'FAIL ', m); if (!ok) bad++; };
const priv = pub('privacy.html'), appjs = pub('js/app.js');
chk(/id="alerts"/.test(terms) && /Premium feature/.test(terms) && /one-click unsubscribe/i.test(terms) && /TheBOAco LLC, 12650 N Beach St Ste 114 PMB 6003, Fort Worth, TX 76244/.test(terms) && !/MAILING ADDRESS NEEDED/.test(terms) && !/<mark>/.test(terms) && /id="email-list"/.test(terms) && /edit your own listing/.test(terms) && /report a listing/.test(terms), 'Terms cover alerts, the email list, unsubscribe, the TheBOAco LLC mailing address, listing edits and signed-in listing reports');
chk(/id="email"/.test(priv) && /TheBOAco LLC, 12650 N Beach St Ste 114 PMB 6003, Fort Worth, TX 76244/.test(priv) && !/MAILING ADDRESS NEEDED/.test(priv) && !/<mark>/.test(priv) && /suppression list/.test(priv), 'Privacy covers the email list, the TheBOAco LLC CAN-SPAM address and the suppression list');
chk(!/name="consent"[^>]*checked/.test(appjs) && /name="consent"/.test(appjs), 'email-list consent checkbox is never pre-ticked');
chk(appjs.includes(require('../src/emaillist').CONSENT_TEXT), 'client consent wording matches what the server stores');
chk(/Alert me when it.s free/.test(pub('search.html')) && /wantedBtn/.test(pub('search.html')) && /We.ll even alert you when the free item you want becomes available/.test(pub('search.html')), 'search page has the Alert-me button, the caption, and the empty state');
chk(/Alert me when it.s free/.test(pub('index.html')) && /We.ll even alert you when the free item you want becomes available/.test(pub('index.html')), 'homepage has the Alert-me button and caption');
chk(/Alert me when it.s free/.test(pub('account.html')) && /Premium/.test(pub('pricing.html')) && /Alert me when it.s free/.test(pub('pricing.html')), 'account page and pricing page mention Alert me when it’s free');
const HEADLINE = 'All The Free Stuff In One Place!';
const SUPPORT = '<b>100% free, unlimited searches, no sign-up.</b> Listing is always free.';
chk(pub('index.html').includes(`<h1>${HEADLINE}</h1>`) && pub('index.html').includes(SUPPORT), 'homepage H1 is the chosen headline with the supporting line');
chk(pub('index.html').includes('<title>Free Stuff Near Me: Search Free Furniture &amp; More · YupFree</title>'), 'homepage title targets "free stuff near me" (H1 keeps the chosen headline)');
chk(pub('search.html').includes(`<h1>${HEADLINE}</h1>`) && pub('search.html').includes(SUPPORT), 'search hero uses the headline and supporting line');
chk(!/Find it near you/.test(pub('index.html')), 'old homepage headline is gone');
chk(/bindKeywordChips/.test(pub('js/app.js')) && /ALERT_RADII/.test(pub('js/app.js')) && /You can enter up to 10 keywords/.test(pub('js/app.js')), 'alert form has keyword chips, radius choices, and a 10-keyword cap');
chk(require('../src/auth').TERMS_VERSION === '2026-12-05', 'termsVersion bumped for the Dec 5, 2026 competitor-parity rewrite');
const comm = pub('community.html');
chk(/id="prohibited"/.test(comm) && /Version 2026-12-05/.test(terms) && /Version 2026-12-05/.test(priv) && !/attorney review|draft for|class="attorney"/i.test(terms + priv + comm) && !/\[[A-Z]/.test(terms + priv + comm) && /American Arbitration Association/.test(terms) && /legal@yupfree\.com/.test(terms), 'Terms, Privacy and Community pages are final (no attorney banners or bracketed blanks), AAA chosen, DMCA contact named');
chk(['index.html', 'pricing.html', 'faq.html', 'about.html', 'terms.html', 'account.html'].every((f) => !/10 (free )?searches|searches a week|rolling 7/i.test(pub(f))) && !/fr_anon/.test(priv), 'no page still mentions a 10-searches-a-week limit');
chk(/100% free/.test(pub('index.html')) && /Unlimited searches/.test(pub('pricing.html')) && !/ad-free|priority support|see new listings first|instant new-listing/i.test(pub('index.html') + pub('pricing.html')), 'homepage and pricing say unlimited free search and list only real Premium perks');
console.log(bad ? `${bad} FAILED` : 'all copy tests passed'); process.exit(bad ? 1 : 0);
