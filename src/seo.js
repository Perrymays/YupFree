// Server-rendered SEO pages (city landing pages and hub), sitemap, robots, and head-tag injection for static pages.
const fs = require('fs');
const path = require('path');
const { cities, bySlug, donateOrgs, CHECKED } = require('./cities');
const deeplinks = require('./sources/deeplinks');
const { resolveLocation } = require('./geo');
const geo = require('./geo');
const { LASTMOD } = require('./metros');
const gobig = require('./gobig');
const gate = require('./gate');
const founders = require('./founders');

const BASE = (process.env.BASE_URL || 'https://yupfree.com').replace(/\/$/, '');
const PUB = path.join(__dirname, '..', 'public');
const OG_DEFAULT = `${BASE}/img/og-share.png`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const json = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

// ---- Title / description templates (Dec 7, 2026): specific, unique per page, no claims we cannot back up ----
const SEO_LASTMOD = '2026-12-13'; // the day the title and description templates were last rewritten (Dec 7, then Dec 13 CTR pass)
const fit = (cands, max) => cands.find((t) => t.length <= max) || cands[cands.length - 1];
const titleCase = (t) => t.replace(/\b([a-z])([a-z]*)/g, (m, a, b) => (/^(and|or|of|the|in|for|near)$/.test(m) ? m : a.toUpperCase() + b));
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
// Dec 13, 2026 CTR pass: lead with the searched phrase ("free stuff near me"), say "no sign-up", end every description with the same short call to action.
// Counts are real (listings seen in the last WINDOW_DAYS days) and only shown when they are big enough to be a hook; no countdowns or made-up numbers.
const CTA = 'Click now before it’s gone.';
const CTA_BTN = 'Click now: search free stuff';
const SHOW_COUNT_MIN = 10;
const TITLE_MAX = 60, DESC_MAX = 155;
function cityTitle(c) {
  const ST = c.st || 'TX';
  return fit([`Free Stuff Near Me in ${c.name}, ${ST}: Furniture & More · YupFree`, `Free Stuff Near Me in ${c.name}, ${ST} (No Sign-Up) · YupFree`, `Free Stuff Near Me in ${c.name}, ${ST} · YupFree`, `Free Stuff in ${c.name}, ${ST} · YupFree`], TITLE_MAX);
}
function cityDesc(c, n) {
  const ST = c.st || 'TX', where = `${c.name}, ${ST}`;
  const lead = n >= SHOW_COUNT_MIN ? `${n} free listings near ${where} in the last ${gate.WINDOW_DAYS} days.` : `Free stuff near you in ${where}.`;
  return fit([`${lead} Free furniture, appliances & more from neighbors. Unlimited search, no sign-up. ${CTA}`, `${lead} Free furniture & more from neighbors, no sign-up. ${CTA}`, `${lead} No sign-up. ${CTA}`], DESC_MAX);
}
function categoryTitle(c, k) {
  const ST = c.st || 'TX', kw = titleCase(/^TV/.test(k.short) ? k.short : k.short.toLowerCase());
  return fit([`Free ${kw} Near Me in ${c.name}, ${ST} (No Sign-Up) · YupFree`, `Free ${kw} Near Me in ${c.name}, ${ST} · YupFree`, `Free ${kw} in ${c.name}, ${ST} · YupFree`, `Free ${kw}: ${c.name}, ${ST} · YupFree`], TITLE_MAX);
}
function categoryDesc(c, k, n) {
  const ST = c.st || 'TX', label = k.label.replace(/ \(.*\)$/, ''), where = `${c.name}, ${ST}`;
  const lead = n >= SHOW_COUNT_MIN ? `${n} free listings for ${label} near ${where} in the last ${gate.WINDOW_DAYS} days.` : `Find free ${label} near ${where}.`;
  return fit([`${lead} Search neighbors’ giveaways, no sign-up. ${CTA}`, `${lead} No sign-up. ${CTA}`, `Free ${label} near ${where}. No sign-up. ${CTA}`], DESC_MAX);
}
// Banner under the search box on city and category pages: honest urgency (free items really do go fast), one link, no timers.
const goFast = (c, extraQs = '') => `<p class="go-fast" role="note"><b>Free stuff goes fast.</b> <a href="/search?${esc(new URLSearchParams({ loc: c.zip, ...(extraQs ? { q: extraQs } : {}) }).toString())}">Click now before it’s gone: see free stuff near ${esc(c.name)} →</a></p>`;

const BULK = {
  'keller-tx': ['Second weekly service day, up to 2 cu. yd.', 'Yes: Keller PD, 330 Rufe Snow Dr.'],
  'fort-worth-tx': ['Monthly, your assigned Monday, up to 10 cu. yd.', 'Check Fort Worth PD station options'],
  'dallas-tx': ['Monthly, your assigned week, up to 10 cu. yd.', 'Yes: South Central Patrol Division'],
  'arlington-tx': ['Weekly, up to 2 cu. yd., no appointment', 'Yes: all four police stations'],
  'southlake-tx': ['Regular trash days, up to 2 cu. yd.', 'Listed at 600 State St. (confirm first)'],
  'north-richland-hills-tx': ['With regular trash pickup; no separate bulk day', 'Not confirmed'],
  'denton-tx': ['Schedule ahead; two included per week', 'Not confirmed'],
  'plano-tx': ['Monthly, one free collection', 'Yes: Main station and North substation'],
  'irving-tx': ['Weekly, up to 4 items', 'Yes: 305 N. O’Connor Rd.'],
  'grapevine-tx': ['2nd and 4th Tuesday (north) or Wednesday (south)', 'Yes: 1027 Ira E. Woods Ave.'],
};

function head({ title, desc, urlPath, image = OG_DEFAULT, type = 'website', jsonld = [], noindex = false, extra = '' }) {
  const url = BASE + urlPath;
  return `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="google-site-verification" content="hcp77-6nzsEimeJdGmYxfUDkkmQYQR1z82tf_kDeDUI" />
<meta name="msvalidate.01" content="850C06BFD11D06534CE247D30E64C30C" />
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
${noindex ? '<meta name="robots" content="noindex,follow">' : '<meta name="robots" content="index,follow,max-image-preview:large">'}
<link rel="canonical" href="${esc(url)}">
<meta property="og:site_name" content="YupFree"><meta property="og:type" content="${type}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(image)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="YupFree: yup, it’s free. Search free stuff near you."><meta property="og:locale" content="en_US">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${esc(image)}">
<meta name="theme-color" content="#0f766e"><link rel="icon" href="/img/favicon.svg" type="image/svg+xml">
${jsonld.length ? `<script type="application/ld+json">${json(jsonld)}</script>` : ''}${extra}`;
}

const orgLd = () => ({ '@context': 'https://schema.org', '@type': 'Organization', name: 'YupFree', legalName: 'TheBOAco LLC', url: BASE, logo: `${BASE}/img/og-share.png`, email: 'support@yupfree.com', address: { '@type': 'PostalAddress', streetAddress: '12650 N Beach St Ste 114 PMB 6003', addressLocality: 'Fort Worth', addressRegion: 'TX', postalCode: '76244', addressCountry: 'US' } });
const siteLd = () => ({ '@context': 'https://schema.org', '@type': 'WebSite', name: 'YupFree', url: BASE, description: 'Search free furniture and household items near you, anywhere in the US, by city or ZIP code.' });
const appLd = () => ({ '@context': 'https://schema.org', '@type': 'WebApplication', name: 'YupFree', url: BASE, applicationCategory: 'LifestyleApplication', operatingSystem: 'Any (web)',
  description: 'Search free items near any US city, ZIP or area code across community and partner listings, with links to other free-stuff sites.',
  offers: [{ '@type': 'Offer', name: 'Free', price: '0', priceCurrency: 'USD' }, { '@type': 'Offer', name: 'Premium (monthly, cancel anytime)', price: '2.99', priceCurrency: 'USD' }] });

// ---- Static pages: inject canonical / social tags without rewriting every HTML file ----
const STATIC_META = {
  '/': { jsonld: () => [orgLd(), siteLd(), appLd()] },
  '/search': { title: 'Search free stuff near you · YupFree', desc: 'Search free furniture, plants, kids’ gear and more by city, ZIP or area code anywhere in the US. Community giveaways plus one-tap searches on Marketplace, Craigslist, Nextdoor and OfferUp.' },
  '/pricing': { title: 'Pricing: free unlimited searches, optional Premium $2.99/month · YupFree', desc: '100% free, unlimited searches, no sign-up. Premium is an optional $2.99 a month, cancel anytime, for “Alert me when it’s free” notifications and saved searches. Listing items is always free.' },
  '/faq': { title: 'FAQ · YupFree', desc: 'Answers about searching free stuff, posting giveaways, pickups, ratings, alerts and Premium.' },
  '/safety': { title: 'Safe pickup tips for free items · YupFree', desc: 'How to pick up and hand off free items safely: daylight, public places, bringing a friend, checking recalls and avoiding scams.' },
  '/about': { title: 'About YupFree: our story · YupFree', desc: 'YupFree is a free-item search started by Michael E. Perry in Keller, Texas: one place to find the free furniture and household items your neighbors are giving away.',
    jsonld: () => [{ '@context': 'https://schema.org', '@type': 'AboutPage', name: 'About YupFree', url: BASE + '/about', about: { '@type': 'Organization', name: 'YupFree', legalName: 'TheBOAco LLC', url: BASE, address: { '@type': 'PostalAddress', streetAddress: '12650 N Beach St Ste 114 PMB 6003', addressLocality: 'Fort Worth', addressRegion: 'TX', postalCode: '76244', addressCountry: 'US' }, founder: { '@type': 'Person', name: 'Michael E. Perry', jobTitle: 'Founder', homeLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: 'Keller', addressRegion: 'TX', addressCountry: 'US' } } } } }] },
  '/about-data': { title: 'Where YupFree listings come from', desc: 'How YupFree gets its listings: community posts, Trash Nothing’s official API, and links to other sites. No scraping.' },
  '/post': { title: 'Give something away for free · YupFree', desc: 'Post a free item in minutes. Free to list. Unlimited listings. No subscription needed.' },
  '/terms': { title: 'Terms of Use · YupFree', desc: 'YupFree Terms of Use.' },
  '/community': { title: 'Community Guidelines & Prohibited Items · YupFree', desc: 'What you can and can’t give away on YupFree, how to treat people, meetup safety rules and how reporting works.' },
  '/privacy': { title: 'Privacy Policy · YupFree', desc: 'How YupFree handles your information, including our cookie-free analytics.' },
  '/signup': { noindex: true }, '/login': { noindex: true }, '/account': { noindex: true },
};
const staticCache = new Map();
// <!--include:name--> in a static page is replaced with public/partials/name.html (shared by / and /search).
const PARTIAL = /<!--include:([a-z-]+)-->/g;
function staticPage(route, file) {
  const f = path.join(PUB, file), st = fs.statSync(f);
  let html = fs.readFileSync(f, 'utf8'), stamp = st.mtimeMs;
  html = html.replace(PARTIAL, (m, name) => { const pf = path.join(PUB, 'partials', `${name}.html`); stamp += fs.statSync(pf).mtimeMs; return fs.readFileSync(pf, 'utf8'); });
  const dyn = /<!--dyn:popular-->/.test(html);
  const key = `${route}|${stamp}${dyn ? '|' + Math.floor(Date.now() / 600000) : ''}`; // dynamic blocks refresh every 10 minutes
  if (staticCache.has(key)) return staticCache.get(key);
  if (dyn) html = html.replace('<!--dyn:popular-->', homeLinks());
  const m = STATIC_META[route] || {};
  const title = m.title || (html.match(/<title>([^<]*)<\/title>/) || [])[1] || 'YupFree';
  const desc = m.desc || (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || 'Search free items near you.';
  const hasDesc = /<meta name="description"/.test(html);
  const tags = head({ title: title.replace(/&amp;/g, '&'), desc: desc.replace(/&amp;/g, '&'), urlPath: route === '/' ? '/' : route, jsonld: m.jsonld ? m.jsonld() : [], noindex: m.noindex });
  // Keep the page's own <title>/<meta description>; add only what is missing.
  const extra = tags.replace(/<meta charset="utf-8">/, '').replace(/<meta name="viewport"[^>]*>/, '').replace(/<title>.*?<\/title>/, '').replace(hasDesc ? /<meta name="description"[^>]*>/ : /$^/, '');
  html = html.replace('</head>', `${extra}</head>`);
  if (!/<title>/.test(html)) html = html.replace('<head>', `<head><title>${esc(title)}</title>`);
  for (const k of [...staticCache.keys()]) if (k.startsWith(route + '|')) staticCache.delete(k);
  staticCache.set(key, html); return html;
}

// ---- City pages ----
const orgList = (keys) => keys.map((k) => donateOrgs[k] && { ...donateOrgs[k], key: k }).filter(Boolean);
const slugLabel = (s) => bySlug[s].name;
// Wording variants for the big-city pages so the shared advice does not read word-for-word alike on every page.
const hashStr = (str) => { let h = 7; for (const ch of str) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
const pick = (arr, c, k) => arr[hashStr(`${c.slug}|${k}`) % arr.length];
const HOWTO = [
  (c) => [`<b>Search wide, then narrow.</b> Start at ${c.radius} miles from ZIP ${esc(c.zip)}, then tighten the distance for large items so the drive stays reasonable.`, '<b>Use plain words.</b> “Oak dresser” beats “furniture.” If you misspell it, YupFree corrects the spelling.', '<b>Reply fast and be specific.</b> Say when you can pick up and what vehicle you have.', '<b>Measure first.</b> Ask for dimensions, measure your doorways and bring a tape measure, straps and a helper.', '<b>Close the loop.</b> After a YupFree pickup, rate the giver so the next neighbor knows who is reliable.'],
  (c) => [`<b>Start with a wide net.</b> A ${c.radius}-mile radius around ZIP ${esc(c.zip)} is a sensible first pass in ${esc(c.name)}. Shrink it once you see how much is nearby.`, '<b>Be specific in your search.</b> Names like “oak dresser” or “counter stools” turn up better matches than a single broad word.', '<b>Message quickly.</b> Free items go fast, so give a time you can come and describe the car or truck you will bring.', '<b>Check the size.</b> Get measurements, think through stairs and doorways, and bring straps and a second person for heavy pieces.', '<b>Pass it on.</b> After a pickup, leave a rating so other neighbors can see who shows up on time.'],
  (c) => [`<b>Pick your distance.</b> The ${c.radius}-mile default from ZIP ${esc(c.zip)} works for most of ${esc(c.name)}. Use fewer miles for anything heavy.`, '<b>Type what you want.</b> Short, concrete words work best, and YupFree fixes typos for you.', '<b>Answer fast.</b> Say exactly when you can collect the item and what you are driving.', '<b>Do the math on size.</b> Ask for height, width and depth, and check them against the doorway and your vehicle.', '<b>Leave a rating.</b> A quick review after pickup helps the next person decide who to trust.'],
  (c) => [`<b>Cast wide, then tighten.</b> Begin at ${c.radius} miles from ZIP ${esc(c.zip)} and narrow the radius for bulky pieces so you are not driving across ${esc(c.name)} for a stool.`, '<b>Search by the thing itself.</b> “Bunk bed,” “file cabinet” or “bike” beat a catch-all like “furniture.”', '<b>Get back to people promptly.</b> Offer a pickup window and say what you can carry.', '<b>Measure twice.</b> Confirm dimensions, plan the route through stairs or elevators, and bring help and straps.', '<b>Rate the handoff.</b> After a YupFree pickup, rate the giver to help the next person.'],
];
const SAFE = [
  ['Meet in daylight, bring a friend for large items, and tell someone where you are going.', 'Inspect items before taking them (pests, mold, frayed cords) and check recalls for cribs, strollers and heaters at CPSC.gov.', 'Never pay a “deposit” or shipping fee for a free item.'],
  ['Arrange pickups in daylight, bring someone along for big pieces, and let a friend know your plans.', 'Look over each item for pests, mold and damaged cords, and check CPSC.gov for recalls on cribs, strollers and heaters.', 'Walk away from any request for a “holding fee,” deposit or shipping payment on a free item.'],
  ['Choose daylight hours, take a friend for anything heavy, and share the address and time with someone you trust.', 'Examine upholstery and mattresses for bugs and odors, test electrical cords, and look up recalls on CPSC.gov.', 'A truly free item never needs a deposit, a fee or a gift card.'],
  ['Pick up in daylight, avoid going alone for large items, and tell a friend where you will be.', 'Check for pests, mold and fraying before loading, and search CPSC.gov for recalls on baby gear and heaters.', 'Do not pay anything up front. Real giveaways are free.'],
];
const SITES_INTRO = [
  (n) => `These links open each site’s own search in a new tab, already set to ${n} where the site allows it. YupFree does not fetch or copy their listings, and some sites ask you to sign in.`,
  (n) => `Each link below takes you to that site’s own search, set to ${n} when the site supports it. We never copy or scrape their listings, and you may need an account on some of them.`,
  (n) => `Want to look beyond YupFree? These shortcuts open other free-stuff searches for ${n} on the sites’ own pages. We only link to them, and some require you to log in.`,
];
const DONATE_INTRO = [
  'If an item is still usable but nobody claims it, these organizations may take it. Each has its own rules, so call or check their site first.',
  'Leftovers that are still in good shape can often go to one of these groups. Rules differ by location, so confirm what they accept before you load the car.',
  'When a giveaway finds no taker, donation is the next best option. These organizations take different items, so check with the nearest location first.',
];

const DON = {
  habitatnat: ['Resale stores that take usable furniture, appliances and building materials in many areas. Use the ReStore locator to find the nearest one and ask about pickup.', 'Home-improvement resale shops run by local Habitat chapters. Many accept furniture and fixtures, and some will pick up large pieces. Use the locator to find yours.', 'A nonprofit resale store near many cities that sells donated furniture and materials to fund home building. Check the locator and call about what it accepts.'],
  goodwillnat: ['Local Goodwill organizations accept furniture in good condition at many donation centers. Check what your nearest location takes before you drive over.', 'Donation centers run by regional Goodwills, which differ on large furniture and mattresses. Look up your nearest one and confirm the rules.', 'Thrift stores and donation drop-offs in many areas. Each Goodwill sets its own list of accepted items, so check before you go.'],
  satruck: ['Offers donation pickup by ZIP code. Confirm that furniture pickup is available for your address.', 'Runs a pickup scheduler you can search by ZIP code. Furniture pickup depends on your area, so confirm it for your address.', 'Takes household donations and may offer free pickup in some areas. Enter your ZIP code on its site to see what is available.'],
};
const NOTES = {
  facebook: ['Free-only Marketplace search. Facebook may ask you to log in. Check the distance filter once it opens.', 'Opens Marketplace with the price set to free. You may need to log in, and the location comes from your Facebook profile unless the link sets a city.', 'A free-items Marketplace search. Confirm the location and radius after it loads, since Facebook can change them.'],
  offerup: ['Price $0 and your distance, using the location set in OfferUp.', 'A free-items search that uses the location saved in your OfferUp account or app.', 'Shows $0 listings within a radius of your OfferUp location.'],
  nextdoor: ['Opens For Sale & Free. Needs a verified Nextdoor neighbor account.', 'Nextdoor’s For Sale & Free page, which only shows neighbors if you are signed in and verified.', 'Goes to the For Sale & Free section, which requires a Nextdoor account tied to your address.'],
  buynothing: ['Open the Buy Nothing app and find your local group (Settings → Registered Buy Nothing Groups).', 'The Buy Nothing app, where you join the hyperlocal group for your address and browse its gifts.', 'Opens the Buy Nothing app. Find the group for your neighborhood, since posts are local to each group.'],
  freecycle: ['Find your town\'s Freecycle group, then search inside it.', 'Freecycle’s town finder, where you join your local group and look through its offers.', 'Opens Freecycle so you can pick your town’s group and browse what members are giving away.'],
};

const srcLinks = (list) => `Source${list.length > 1 ? 's' : ''}: ${list.map(([l, u]) => `<a href="${esc(u)}" rel="noopener" target="_blank">${esc(l)}</a>`).join('; ')}.`;
// Opening line of a city page: says what the page is in the words people search ("free stuff near me", "free stuff in <City>"), with the state spelled out, then the local intro.
const cityOpener = (c) => `Free stuff near you in ${c.name}, ${c.stName || 'Texas'}: free furniture, appliances and household items that neighbors are giving away, searchable by ZIP ${c.zip}.`;
function cityPage(c, opts = {}) {
  const urlPath = `/free-stuff/${c.slug}`, url = BASE + urlPath;
  const ST = c.st || 'TX', STN = c.stName || 'Texas', M = Boolean(c.metro);
  const recent = gobig.gateCity(c.slug).listings;
  const title = cityTitle(c), desc = cityDesc(c, recent);
  const img = c.expansion ? OG_DEFAULT : `${BASE}/img/og/${c.slug}.png`;
  const sites = M ? deeplinks.links({ query: '', location: resolveLocation(c.zip), radius: c.radius }).filter((l) => l.id !== 'trashnothing') : [];
  const q = (extra) => `/search?${new URLSearchParams({ loc: c.zip, radius: String(c.radius), ...extra }).toString()}`;
  const jsonld = [
    { '@context': 'https://schema.org', '@type': 'WebPage', name: title, url, description: desc, inLanguage: 'en-US', isPartOf: { '@type': 'WebSite', name: 'YupFree', url: BASE }, about: { '@type': 'City', name: `${c.name}, ${STN}` }, primaryImageOfPage: img },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'YupFree', item: BASE + '/' }, { '@type': 'ListItem', position: 2, name: 'Free stuff by city', item: BASE + '/free-stuff' }, { '@type': 'ListItem', position: 3, name: c.name, item: url }] },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: c.faqs.map(([qq, a]) => ({ '@type': 'Question', name: qq, acceptedAnswer: { '@type': 'Answer', text: a } })) },
  ];
  const zipLinks = c.zips.map((z) => `<a class="chip zip" href="${esc(`/search?loc=${z}&radius=${c.radius}`)}">${z}</a>`).join(' ');
  return `<!doctype html><html lang="en"><head>${head({ title, desc, urlPath, image: img, jsonld, noindex: Boolean(opts.noindex) })}<link rel="stylesheet" href="/css/styles.css"></head><body>
<main>
<section class="city-hero"><div class="container">
 <nav class="crumbs" aria-label="Breadcrumb"><a href="/">YupFree</a> › <a href="/free-stuff">Free stuff by city</a> › ${esc(c.name)}</nav>
 <h1>Free stuff in ${esc(c.name)}, ${ST}</h1>
 <p class="lead">${esc(cityOpener(c))} ${esc(c.intro[0])}</p>
 <form class="searchbox city-sb" action="/search" method="get" data-city="${esc(c.slug)}">
  <div class="field"><label for="loc">City, state or ZIP</label><input id="loc" name="loc" data-place required maxlength="60" value="${esc(c.zip)}" aria-label="City, state or ZIP"></div>
  <div class="field"><label for="q">What are you looking for?</label><input id="q" name="q" placeholder="couch, desk, bike…" autocomplete="off"></div>
  <button class="btn btn-primary" type="submit" style="height:50px">${CTA_BTN}</button>
  <div class="range-row"><label for="radius">Distance</label><input type="range" id="radius" name="radius" min="1" max="50" value="${c.radius}"><span class="range-val" id="radiusVal">${c.radius} miles</span><span class="hint">Typos are fine. We fix spelling.</span></div>
 </form>
 ${goFast(c)}
 <div class="free-list-note"><span class="tick" aria-hidden="true">✓</span><span><b>Giving something away in ${esc(c.name)}?</b> Free to list. Unlimited listings. No subscription needed.</span><a href="/post">Post a free item →</a></div>
 ${founders.isMajor(c.slug) ? `<p class="founders-cta"><a class="btn btn-green" href="/free-stuff/${esc(c.slug)}/founders">Our proud founders</a> <a class="btn btn-ghost founders-ghost" href="/founders">Major cities</a></p>` : ''}
 <div id="featuredLocal" data-slug="${esc(c.slug)}" hidden></div>
</div></section>

<section class="city-sec"><div class="container narrow-col">
 <h2>Newest free items near ${esc(c.name)}</h2>
 <div id="live" data-zip="${esc(c.zip)}" data-radius="${c.radius}" data-city="${esc(c.name)}"${c.expansion ? ` data-mode="cached" data-kind="city" data-slug="${esc(c.slug)}"` : ''} aria-live="polite"><p class="hint">Checking for listings near ZIP ${esc(c.zip)}…</p></div>
 <p class="hint">A quick preview from YupFree community posts and Trash Nothing. Use the full search for every result and one-tap links to Marketplace, Craigslist, Nextdoor and OfferUp.</p>
</div></section>
${founders.isMajor(c.slug) ? `<section class="city-sec alt" id="looking"><div class="container narrow-col">
 <h2>Looking for in ${esc(c.name)}</h2>
 <p>Neighbors can say what they need nearby. Givers can see that demand and post a free item. This is a moderated board, not a public chat, and it never shows emails, phone numbers or street addresses.</p>
 <div id="lookingBoard" data-slug="${esc(c.slug)}" data-city="${esc(c.name)}"><p class="hint">Loading the Looking for board…</p></div>
 <p class="hint">Want a private ping when a match is posted? <button class="btn btn-green btn-sm" type="button" onclick="openWanted({ zip: '${esc(c.zip)}' })">Alert me when it’s free</button> is the optional Premium alert. Searching stays free.</p>
</div></section>` : ''}

<section class="city-sec alt"><div class="container narrow-col">
 <h2>Free stuff in ${esc(c.name)}: what to know</h2>
 <p>${esc(c.intro[1])}</p>
 <ul class="bul">${c.context.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
 <h3>Try these searches</h3>
 <p class="chips">${c.searches.map(([label, term]) => `<a class="chip big" href="${esc(q({ q: term }))}">${esc(label)}</a>`).join(' ')}</p>
 <h3>How to get a free item in ${esc(c.name)}</h3>
 <ol class="bul">
  ${(M ? pick(HOWTO, c, 'howto') : HOWTO[0])(c).map((t) => `<li>${t}</li>`).join('\n  ')}
 </ol>
</div></section>
${M ? `<section class="city-sec"><div class="container narrow-col">
 <h2>Search other free-stuff sites for ${esc(c.name)}</h2>
 <p>${esc(M ? pick(SITES_INTRO, c, 'sites')(c.name) : '')}</p>
 <ul class="bul">${sites.map((l) => `<li><a href="${esc(l.url)}" rel="noopener nofollow" target="_blank"><b>${esc(l.name)}</b></a>. ${esc(NOTES[l.id] ? pick(NOTES[l.id], c, 'n' + l.id) : l.note)}${l.more && l.more.length ? ` Also nearby: ${l.more.map((m) => `<a href="${esc(m.url)}" rel="noopener nofollow" target="_blank">${esc(m.name)}</a>`).join(', ')}.` : ''}</li>`).join('')}</ul>
</div></section>` : ''}

<section class="city-sec"><div class="container narrow-col">
 <h2>${esc(c.curbside.title)}</h2>
 ${c.curbside.body.map((t) => `<p>${esc(t)}</p>`).join('')}
 ${M ? (c.curbside.src ? `<p class="src">${srcLinks(c.curbside.src)} Last checked ${esc(c.curbside.checked)}. Rules and schedules change, so confirm with the city or its hauler.</p>` : '<p class="src">Rules and schedules change, so always confirm with the city or its hauler.</p>') : `<p class="src">Source: <a href="${esc(c.curbside.url)}" rel="noopener" target="_blank">${esc(c.curbside.label)}</a>. Checked ${CHECKED}. Rules and schedules change, so confirm with the city or its hauler.</p>`}
</div></section>

<section class="city-sec alt"><div class="container narrow-col">
 <h2 id="safe-pickups">Safe pickups in ${esc(c.name)}</h2>
 <p>${esc(c.exchange.text)}</p>
 ${M ? `${c.exchange.spots && c.exchange.spots.length ? `<ul class="bul spots">${c.exchange.spots.map(([n, a]) => `<li><b>${esc(n)}</b>, ${esc(a)}</li>`).join('')}</ul>\n ` : ''}${c.exchange.after ? `<p>${esc(c.exchange.after)}</p>\n ` : ''}` : ''}${M ? (c.exchange.src ? `<p class="src">${srcLinks(c.exchange.src)} Last checked ${esc(c.exchange.checked)}.</p>` : '') : `<p class="src">Source: <a href="${esc(c.exchange.url)}" rel="noopener" target="_blank">${esc(c.exchange.label)}</a>. Checked ${CHECKED}.</p>`}
 <ul class="bul">${(M ? pick(SAFE, c, 'safe') : SAFE[0]).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
 <p><a href="/safety">Read all YupFree safety tips →</a></p>
</div></section>

<section class="city-sec"><div class="container narrow-col">
 <h2>Donate what’s left near ${esc(c.name)}</h2>
 <p>${esc(M ? pick(DONATE_INTRO, c, 'donate') : DONATE_INTRO[0])}</p>
 <ul class="bul">${orgList(c.donate).map((o) => `<li><a href="${esc(o.url)}" rel="noopener" target="_blank"><b>${esc(o.name)}</b></a>. ${esc(M && DON[o.key] ? pick(DON[o.key], c, 'd' + o.key) : o.text)}</li>`).join('')}</ul>
 <p class="src">${M ? '' : `Checked ${CHECKED}. `}YupFree is not affiliated with these organizations.</p>
</div></section>

<section class="city-sec alt"><div class="container narrow-col">
 ${M ? `<h2>Search ${esc(c.name)} and nearby communities</h2>
 <p>A ${c.radius}-mile search from ZIP ${esc(c.zip)} covers most of the ${esc(c.name)} area. ${c.areaLinks.length ? 'To focus on one community, pick it below, or type any ZIP code into the search box at the top of the page.' : 'To focus on one part of town, type its ZIP code into the search box at the top of the page.'}</p>
 <p class="chips"><a class="chip zip" href="${esc(`/search?loc=${c.zip}&radius=${c.radius}`)}">ZIP ${esc(c.zip)}</a> ${c.areaLinks.map((a) => `<a class="chip" href="${esc(`/search?${new URLSearchParams({ loc: a.q, radius: '10' })}`)}">${esc(a.label)}</a>`).join(' ')}</p>` : `<h2>Search by ZIP code in ${esc(c.name)}</h2>
 <p class="chips">${zipLinks}</p>`}
 ${c.nearby.length ? `<h3>Nearby cities</h3>
 <p class="chips">${c.nearby.map((s) => `<a class="chip big" href="/free-stuff/${s}">Free stuff in ${esc(slugLabel(s))}</a>`).join(' ')}</p>` : ''}
 ${(() => { const more = nearbyIndexable(c); return more.length ? `<h3>More cities near ${esc(c.name)}</h3>
 <p class="chips">${more.map((p) => `<a class="chip" href="/free-stuff/${p.slug}">${esc(p.name)}, ${p.st}</a>`).join(' ')}</p>` : ''; })()}
 <p><a href="/free-stuff">All free-stuff city guides</a> · <a href="/free-stuff-near-me">Free stuff near me</a> · <a href="/free-stuff-on-offerup-and-marketplace">Free stuff on OfferUp and Marketplace</a> · <a href="/curb-alerts-near-me">Curb alerts near me</a></p>
</div></section>

${moreLinks(c)}<section class="city-sec"><div class="container narrow-col faq">
 <h2>Questions about free stuff in ${esc(c.name)}</h2>
 ${c.faqs.map(([qq, a]) => `<details><summary>${esc(qq)}</summary><p>${esc(a)}</p></details>`).join('')}
</div></section>

<section class="city-sec alt"><div class="container narrow-col center">
 <h2>Know someone in ${esc(c.name)} who needs furniture?</h2>
 <p>Send them YupFree. Searching is free, and so is listing your own giveaways.</p>
 <p><button class="btn btn-green" type="button" data-share="city-${esc(c.slug)}">Share YupFree</button> <a class="btn btn-ghost" href="/post">Give something away</a></p>
 <p class="fine">YupFree is not affiliated with, endorsed by, or sponsored by Facebook/Meta, Craigslist, Nextdoor, OfferUp, Freecycle, Buy Nothing, Trash Nothing or any city named on this page. ${M ? 'Check current local rules with your city before you set items out.' : `Rules and addresses were checked in ${CHECKED} and can change.`}</p>
</div></section>
</main>
<script src="/js/app.js"></script><script src="/js/city.js" defer></script>${founders.isMajor(c.slug) ? '<script src="/js/looking.js" defer></script>' : ''}</body></html>`;
}

/** Other city pages within 60 miles that Google may index (original pages, or expansion pages that passed the gate). */
function nearbyIndexable(c, max = 8) {
  const pt = gobig.pointOf(c.slug); if (!pt) return [];
  const have = new Set([c.slug, ...(c.nearby || [])]);
  return gobig.places.filter((p) => !have.has(p.slug)).map((p) => ({ p, d: geo.milesBetween(pt, p) })).filter((x) => x.d <= 60)
    .sort((a, b) => a.d - b.d).filter((x) => bySlug[x.p.slug] || gobig.gateCity(x.p.slug).indexable).slice(0, max).map((x) => x.p);
}
function hubMore() {
  const inv = gobig.inventory().filter((x) => x.indexable);
  const more = inv.filter((x) => x.kind === 'city').map((x) => gobig.placeBySlug[x.slug]).sort((a, b) => a.st.localeCompare(b.st) || a.name.localeCompare(b.name));
  const mv = inv.filter((x) => x.kind === 'moving').map((x) => gobig.placeBySlug[x.slug]);
  const byCat = gate.CATEGORIES.map((k) => ({ k, ps: inv.filter((x) => x.kind === 'category' && x.cat === k.slug).map((x) => gobig.placeBySlug[x.slug]) })).filter((x) => x.ps.length);
  const catBlock = byCat.length ? `<h2>Free stuff by type of item</h2>
 ${byCat.map(({ k, ps }) => `<h3>Free ${esc(k.short.toLowerCase())}</h3><p class="chips">${ps.map((p) => `<a class="chip" href="/free-stuff/${p.slug}/${k.slug}">${esc(p.name)}, ${p.st}</a>`).join(' ')}</p>`).join('\n ')}` : '';
  return `<h2>Guides</h2>
 <p class="chips"><a class="chip big" href="/free-stuff-near-me">Free stuff near me</a> <a class="chip big" href="/free-stuff-on-offerup-and-marketplace">Free stuff on OfferUp and Marketplace</a> <a class="chip big" href="/curb-alerts-near-me">Curb alerts near me</a></p>
 ${catBlock}
 ${more.length ? `<h2>More cities with recent listings</h2>
 <p class="chips">${more.map((p) => `<a class="chip" href="/free-stuff/${p.slug}">${esc(p.name)}, ${p.st}</a>`).join(' ')}</p>` : ''}${mv.length ? `
 <h2>Moving-out guides</h2>
 <p class="chips">${mv.map((p) => `<a class="chip" href="/moving/${p.slug}">${esc(p.name)}, ${p.st}</a>`).join(' ')}</p>` : ''}`;
}
function hubPage() {
  const urlPath = '/free-stuff', N = cities.length + gobig.inventory().filter((x) => x.kind === 'city' && x.indexable).length;
  const title = `Free Stuff by City: Local Guides for ${N} US Cities · YupFree`;
  const desc = fit([`Pick your city to find free furniture and household items near you. Free-stuff guides for ${N} US cities, from New York to Honolulu, plus Dallas–Fort Worth bulky-trash rules. Unlimited search, no sign-up.`, `Find free furniture and household items by city or ZIP. Local free-stuff guides for ${N} US cities, from New York to Honolulu. Unlimited search, no sign-up.`], 160);
  const jsonld = [{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: title, url: BASE + urlPath, description: desc, isPartOf: { '@type': 'WebSite', name: 'YupFree', url: BASE } },
    { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'YupFree', item: BASE + '/' }, { '@type': 'ListItem', position: 2, name: 'Free stuff by city', item: BASE + urlPath }] }];
  const states = [...new Map(cities.map((c) => [c.st || 'TX', c.stName || 'Texas'])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const rows = cities.filter((c) => !c.metro).map((c) => `<tr><td><a href="/free-stuff/${c.slug}"><b>${esc(c.name)}</b></a></td><td>${esc(BULK[c.slug][0])}</td><td>${esc(BULK[c.slug][1])}</td></tr>`).join('');
  return `<!doctype html><html lang="en"><head>${head({ title, desc, urlPath, jsonld })}<link rel="stylesheet" href="/css/styles.css"></head><body>
<main>
<section class="city-hero"><div class="container">
 <nav class="crumbs" aria-label="Breadcrumb"><a href="/">YupFree</a> › Free stuff by city</nav>
 <h1>Free stuff near you, anywhere in the US</h1>
 <p class="lead">Furniture, appliances, kids’ gear and household items that neighbors are giving away. Search any US city or ZIP code below. We also keep local guides with bulky-trash rules, safe pickup spots and donation options for a few Dallas–Fort Worth cities.</p>
 <form class="searchbox city-sb" action="/search" method="get">
  <div class="field"><label for="loc">City, state or ZIP</label><input id="loc" name="loc" data-place required maxlength="60" placeholder="Denver, CO or 10001"></div>
  <div class="field"><label for="q">What are you looking for?</label><input id="q" name="q" placeholder="couch, desk, bike…" autocomplete="off"></div>
  <button class="btn btn-primary" type="submit" style="height:50px">Search free stuff</button>
  <div class="range-row"><label for="radius">Distance</label><input type="range" id="radius" name="radius" min="1" max="50" value="15"><span class="range-val" id="radiusVal">15 miles</span></div>
 </form>
 <div class="free-list-note"><span class="tick" aria-hidden="true">✓</span><span><b>Giving something away?</b> Free to list. Unlimited listings. No subscription needed.</span><a href="/post">Post a free item →</a></div>
</div></section>
<section class="city-sec"><div class="container narrow-col">
 <h2>Browse by state</h2>
 <p class="chips">${states.map(([ab, nm]) => `<a class="chip" href="#state-${ab.toLowerCase()}">${esc(nm)}</a>`).join(' ')}</p>
 <p>Each guide links to a live search for that city, the Craigslist free section for its area, and local tips. The ${cities.filter((c) => !c.metro).length} North Texas guides also cover city bulky-trash rules and police exchange spots, which we checked with each city. For other cities we link to the city’s own rules instead of guessing.</p>
 ${states.map(([ab, nm]) => `<h3 id="state-${ab.toLowerCase()}">${esc(nm)}</h3>
 <p class="chips">${cities.filter((c) => (c.st || 'TX') === ab).sort((a, b) => a.name.localeCompare(b.name)).map((c) => `<a class="chip big" href="/free-stuff/${c.slug}">${esc(c.name)}</a>`).join(' ')}</p>`).join('\n ')}
 ${hubMore()}
 <h2>Dallas–Fort Worth: how bulky-item pickup and safe exchange spots compare</h2>
 <p>Before you put a free couch at the curb, check your city’s bulky-waste rules. Several Dallas–Fort Worth cities bill early or out-of-cycle set-outs. These summaries come from each city’s own pages (checked ${CHECKED}); confirm current rules with your city.</p>
 <div class="tablewrap"><table class="table"><thead><tr><th>City</th><th>Curbside bulky pickup</th><th>Police exchange zone</th></tr></thead><tbody>${rows}</tbody></table></div>
 <h2>Moving season and move-out week</h2>
 <p>Free furniture tends to appear when leases and semesters end. In Fort Worth, TCU’s student-led ReFrog program collects usable dorm items at spring move-out and offers them to its campus community first. In Denton, UNT student groups hold free clothing swaps. If you are leaving town, list your furniture a week or two early so there is time for people to arrange a pickup.</p>
 <p><a href="/safety">Safe pickup tips</a> · <a href="/pricing">Pricing</a> · <a href="/about-data">Where listings come from</a></p>
 <p><button class="btn btn-green" type="button" data-share="hub">Share YupFree</button></p>
</div></section>
</main>
<script src="/js/app.js"></script></body></html>`;
}


// ---- Go Big pages: category-by-city and moving-season pages (hidden until src/gate.js passes them) ----
const CAT_TIPS = {
  couches: ['Check seams, cushions and the frame underneath for bed bugs and stains before you load it. Pass on anything with signs of pests.', 'Measure your doorways, stairwells and vehicle first. Many sofas only fit at an angle, and legs often unscrew.', 'Bring a second person, straps and a moving blanket. Upholstery is heavy and tears easily on truck edges.'],
  furniture: ['Open every drawer and door, and look underneath for water damage, loose joints and pests.', 'Bring a screwdriver and a bag for hardware so larger pieces can come apart for the trip.', 'Measure where it will go before you drive over, and bring a helper for anything you cannot lift alone.'],
  dressers: ['The U.S. Consumer Product Safety Commission urges anchoring dressers to the wall to prevent tip-overs, especially in homes with children. Bring or buy an anti-tip kit.', 'Take the drawers out before carrying it; it is lighter and the drawers will not slide out.', 'Check drawer runners and the back panel, which are the parts that usually fail.'],
  desks: ['Ask whether the desk comes apart. Many do, and they fit in a car once the legs are off.', 'For office chairs, check that the height lever holds and the base and wheels are not cracked.', 'Measure your space and doorways first, especially for L-shaped and corner desks.'],
  'tables-and-chairs': ['Rock the table and sit in each chair to check for wobble before you take it.', 'Carry glass tops flat and wrapped, separately from the base.', 'Count the chairs that come with a set, and ask about leaves for extending tables.'],
  beds: ['YupFree pages cover bed frames and headboards. Think carefully before taking a used mattress; inspect any bedding for bed bugs.', 'Ask for all the bolts and slats, and bag the hardware together.', 'Check the frame size (twin, full, queen, king) against your mattress before you drive over.'],
  appliances: ['Ask the giver to show the appliance running, or to tell you plainly if it does not work.', 'Check the plug: many electric dryers and some ranges need a 240-volt outlet, and gas appliances need a gas line.', 'Bring a dolly and straps, and follow the manufacturer’s advice on transporting refrigerators and freezers before you plug them back in.'],
  'baby-items': ['Check every product against recalls on CPSC.gov before you use it.', 'Federal crib standards took effect in 2011, and drop-side cribs no longer meet them. Do not take or give away an old drop-side crib.', 'NHTSA advises against using a car seat unless you know its full history; check the expiration date and whether it has been in a crash.'],
  'tvs-and-electronics': ['Ask for a quick power-on test, and get the remote and cables if they are available.', 'Older tube TVs are very heavy. Bring a helper.', 'If something no longer works, look up your state’s or city’s electronics recycling rules instead of putting it in the trash.'],
  bikes: ['Check the brakes, tires, chain and frame for cracks before you ride it.', 'Bring a pump and basic tools; many free bikes just need air and adjustment.', 'You can check a bike’s serial number against stolen-bike registries such as Bike Index.'],
  'moving-boxes': ['Boxes appear most often around the end and start of each month, when leases turn over.', 'Skip boxes that are damp or smell musty, and look for signs of pests.', 'Ask for packing paper and bubble wrap too; people moving out often have plenty left.'],
  'building-materials': ['Paint in homes built before 1978 may contain lead (U.S. EPA). Ask about painted wood, doors and trim.', 'Wear gloves and bring something to cover your vehicle; reclaimed lumber often still has nails and screws.', 'Never burn treated or painted wood.'],
  'garden-and-plants': ['Check leaves and soil for pests before you bring plants near your other plants.', 'Ask the giver about light and watering, and bring a box or tray for the ride.', 'Be careful with free mulch, soil and cuttings: they can carry weed seeds or invasive species.'],
  kitchen: ['Check dishes and glassware for chips and cracks, and wash everything before use.', 'Ask the giver to plug in small appliances and show they work.', 'Wrap glass and ceramics in newspaper or towels for the ride home.'],
};
const listingsSentence = (n, label, r, zip) => n > 0
  ? `In the last ${gate.WINDOW_DAYS} days, YupFree has seen ${n} listing${n === 1 ? '' : 's'} for free ${label} within ${r} miles of ZIP ${zip}, from YupFree neighbors and Trash Nothing. Some may already be taken.`
  : `YupFree has not seen any listings for free ${label} within ${r} miles of ZIP ${zip} in the last ${gate.WINDOW_DAYS} days. Search anyway: new posts come in daily, and the links below open other free-stuff sites.`;

function moreLinks(c) {
  if (!gobig.isTop100(c.slug)) return '';
  const cats = gate.CATEGORIES.filter((k) => gobig.gateCategory(c.slug, k.slug).indexable);
  const mv = gobig.gateMoving(c.slug).indexable;
  if (!cats.length && !mv) return '';
  return `<section class="city-sec alt"><div class="container narrow-col">
 <h2>More free-stuff guides for ${esc(c.name)}</h2>
 ${cats.length ? `<p class="chips">${cats.map((k) => `<a class="chip big" href="/free-stuff/${c.slug}/${k.slug}">Free ${esc(k.short.toLowerCase())}</a>`).join(' ')}</p>` : ''}
 ${mv ? `<p><a href="/moving/${c.slug}">Moving out of ${esc(c.name)}? How to give your furniture away →</a></p>` : ''}
</div></section>
`;
}

function bulkyBlock(c) {
  if (!c.metro) return `${c.curbside.body.slice(0, 2).map((t) => `<p>${esc(t)}</p>`).join('')}<p class="src">Source: <a href="${esc(c.curbside.url)}" rel="noopener" target="_blank">${esc(c.curbside.label)}</a>. Checked ${CHECKED}. Rules change, so confirm with the city.</p>`;
  if (c.curbside.src) return `${c.curbside.body.slice(0, 2).map((t) => `<p>${esc(t)}</p>`).join('')}<p class="src">${srcLinks(c.curbside.src)} Last checked ${esc(c.curbside.checked)}. Rules change, so confirm with the city.</p>`;
  return `<p>We have not verified ${esc(c.name)}’s bulky-item rules, so we do not publish them. Before you set anything at the curb, check the city’s solid-waste or public works page, or call the city. Some cities charge a fee or fine early set-outs.</p>`;
}
function pageShell({ title, desc, urlPath, jsonld, noindex, body, script = '' }) {
  return `<!doctype html><html lang="en"><head>${head({ title, desc, urlPath, jsonld, noindex })}<link rel="stylesheet" href="/css/styles.css"></head><body>
<main>
${body}
</main>
<script src="/js/app.js"></script>${script}</body></html>`;
}
const crumbsLd = (items) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item: BASE + item })) });
const faqLd = (faqs) => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faqs.map(([qq, a]) => ({ '@type': 'Question', name: qq, acceptedAnswer: { '@type': 'Answer', text: a } })) });

function categoryPage(c, k, g) {
  const ST = c.st || 'TX', r = gobig.catRadius(c.slug), urlPath = `/free-stuff/${c.slug}/${k.slug}`;
  const kw = /^TV/.test(k.short) ? k.short : k.short.toLowerCase();
  const title = categoryTitle(c, k), desc = categoryDesc(c, k, g.listings);
  const loc = resolveLocation(c.zip);
  const sites = deeplinks.links({ query: k.q, location: loc, radius: r }).filter((l) => l.id !== 'trashnothing');
  const others = gate.CATEGORIES.filter((x) => x.slug !== k.slug && gobig.gateCategory(c.slug, x.slug).indexable);
  const near = gobig.top100.filter((p) => p.slug !== c.slug).map((p) => ({ p, d: geo.milesBetween(gobig.pointOf(c.slug), p) })).filter((x) => x.d <= 120).sort((a, b) => a.d - b.d).slice(0, 6)
    .filter((x) => gobig.gateCategory(x.p.slug, k.slug).indexable);
  const faqs = [
    [`Where can I find free ${k.short.toLowerCase()} in ${c.name}?`, `Search YupFree for “${k.q}” with ZIP ${c.zip} and a ${r}-mile distance. It shows YupFree community and Trash Nothing listings, and opens the same search on Craigslist, Facebook Marketplace, Nextdoor and OfferUp in one tap.`],
    [`How do I give away ${k.short.toLowerCase()} in ${c.name}?`, `Post it on YupFree. It is free to list, with unlimited listings and no subscription needed. Add a clear photo, the size, and a pickup window.`],
    [`What should I check before taking free ${k.short.toLowerCase()}?`, CAT_TIPS[k.slug][0]],
  ];
  const q = new URLSearchParams({ loc: c.zip, radius: String(r), q: k.q }).toString();
  const body = `<section class="city-hero"><div class="container">
 <nav class="crumbs" aria-label="Breadcrumb"><a href="/">YupFree</a> › <a href="/free-stuff">Free stuff by city</a> › <a href="/free-stuff/${c.slug}">${esc(c.name)}</a> › ${esc(k.short)}</nav>
 <h1>Free ${esc(k.label.replace(/ \(.*\)$/, ''))} in ${esc(c.name)}, ${ST}</h1>
 <p class="lead">${esc(listingsSentence(g.listings, k.label.replace(/ \(.*\)$/, ''), r, c.zip))}</p>
 <form class="searchbox city-sb" action="/search" method="get">
  <div class="field"><label for="loc">City, state or ZIP</label><input id="loc" name="loc" data-place required maxlength="60" value="${esc(c.zip)}"></div>
  <div class="field"><label for="q">What are you looking for?</label><input id="q" name="q" value="${esc(k.q)}" autocomplete="off"></div>
  <button class="btn btn-primary" type="submit" style="height:50px">${CTA_BTN}</button>
  <div class="range-row"><label for="radius">Distance</label><input type="range" id="radius" name="radius" min="1" max="50" value="${r}"><span class="range-val" id="radiusVal">${r} miles</span></div>
 </form>
 ${goFast(c, k.q)}
 <div class="free-list-note"><span class="tick" aria-hidden="true">✓</span><span><b>Giving away ${esc(k.short.toLowerCase())} in ${esc(c.name)}?</b> Free to list. Unlimited listings. No subscription needed.</span><a href="/post">Post a free item →</a></div>
</div></section>
<section class="city-sec"><div class="container narrow-col">
 <h2>Recent free ${esc(k.short.toLowerCase())} near ${esc(c.name)}</h2>
 <div id="live" data-zip="${esc(c.zip)}" data-radius="${r}" data-city="${esc(c.name)}" data-mode="cached" data-kind="category" data-slug="${esc(c.slug)}" data-cat="${esc(k.slug)}" aria-live="polite"><p class="hint">Checking recent listings…</p></div>
 <p><a class="btn btn-ghost btn-sm" href="/search?${esc(q)}">Click here to see every result for “${esc(k.q)}” near ${esc(c.name)} →</a></p>
</div></section>
<section class="city-sec alt"><div class="container narrow-col">
 <h2>Before you pick up free ${esc(k.short.toLowerCase())}</h2>
 <ul class="bul">${CAT_TIPS[k.slug].map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
 <p><a href="/safety">Safe pickup tips →</a></p>
</div></section>
<section class="city-sec"><div class="container narrow-col">
 <h2>Search other free-stuff sites for ${esc(k.short.toLowerCase())} in ${esc(c.name)}</h2>
 <p>These links open each site’s own search. YupFree does not copy or scrape their listings, and some sites ask you to sign in.</p>
 <ul class="bul">${sites.map((l) => `<li><a href="${esc(l.url)}" rel="noopener nofollow" target="_blank"><b>${esc(l.name)}</b></a></li>`).join('')}</ul>
</div></section>
<section class="city-sec alt"><div class="container narrow-col">
 <h2>If nobody takes it: ${esc(c.name)} curb and donation options</h2>
 ${bulkyBlock(c)}
 <p>Usable items can also go to donation centers. See <a href="/free-stuff/${c.slug}">the ${esc(c.name)} guide</a> for options near ZIP ${esc(c.zip)}.</p>
</div></section>
${others.length || near.length ? `<section class="city-sec"><div class="container narrow-col">
 ${others.length ? `<h2>More free stuff in ${esc(c.name)}</h2><p class="chips">${others.map((x) => `<a class="chip big" href="/free-stuff/${c.slug}/${x.slug}">Free ${esc(x.short.toLowerCase())}</a>`).join(' ')}</p>` : ''}
 ${near.length ? `<h3>Free ${esc(k.short.toLowerCase())} in nearby cities</h3><p class="chips">${near.map((x) => `<a class="chip" href="/free-stuff/${x.p.slug}/${k.slug}">${esc(x.p.name)}</a>`).join(' ')}</p>` : ''}
</div></section>` : ''}
<section class="city-sec alt"><div class="container narrow-col faq">
 <h2>Questions</h2>
 ${faqs.map(([qq, a]) => `<details><summary>${esc(qq)}</summary><p>${esc(a)}</p></details>`).join('')}
 <p class="fine">YupFree is not affiliated with, endorsed by, or sponsored by Facebook/Meta, Craigslist, Nextdoor, OfferUp, Freecycle, Buy Nothing, Trash Nothing or the City of ${esc(c.name)}.</p>
</div></section>`;
  return pageShell({ title, desc, urlPath, noindex: !g.indexable, body, script: '<script src="/js/city.js" defer></script>',
    jsonld: [{ '@context': 'https://schema.org', '@type': 'WebPage', name: title, url: BASE + urlPath, description: desc, inLanguage: 'en-US' }, crumbsLd([['YupFree', '/'], ['Free stuff by city', '/free-stuff'], [c.name, `/free-stuff/${c.slug}`], [k.short, urlPath]]), faqLd(faqs)] });
}

function movingPage(c, g) {
  const ST = c.st || 'TX', urlPath = `/moving/${c.slug}`, loc = resolveLocation(c.zip);
  const title = fit([`Moving Out of ${c.name}, ${ST}? Give Furniture Away Free · YupFree`, `Moving Out of ${c.name}, ${ST}? Give Furniture Away · YupFree`, `Moving Out of ${c.name}, ${ST}? Free Furniture Giveaway · YupFree`, `Moving Out of ${c.name}, ${ST} · YupFree`], 60);
  const desc = `A moving checklist for ${c.name}, ${ST}: list furniture free, ${gobig.hasFacts(c.slug) ? 'the city’s bulky-item rules, ' : ''}donation options and where else to post. No sign-up.`;
  const sites = deeplinks.links({ query: '', location: loc, radius: c.radius }).filter((l) => l.id !== 'trashnothing');
  const pop = gobig.placeBySlug[c.slug] ? gobig.placeBySlug[c.slug].pop : c.pop;
  const faqs = [
    [`How early should I list furniture before moving out of ${c.name}?`, 'About two to three weeks ahead gives people time to arrange a truck. List the biggest items first and set a firm last pickup day.'],
    [`What if nobody takes my furniture before I move?`, gobig.hasFacts(c.slug) ? `Check ${c.name}’s bulky-item rules on this page (with the source link) and the donation options below. Do not leave items at the curb outside the city’s set-out times.` : `Donate what is still usable, and check ${c.name}’s official bulky-item rules before you put anything at the curb. We have not verified those rules for ${c.name}.`],
    ['Is it free to list on YupFree?', 'Yes. Free to list. Unlimited listings. No subscription needed.'],
  ];
  const body = `<section class="city-hero"><div class="container">
 <nav class="crumbs" aria-label="Breadcrumb"><a href="/">YupFree</a> › <a href="/free-stuff/${c.slug}">${esc(c.name)}</a> › Moving</nav>
 <h1>Moving out of ${esc(c.name)}? Give your furniture away, free</h1>
 <p class="lead">Furniture you cannot take is exactly what someone nearby is searching for. List it free on YupFree, set a pickup window, and skip the dump run.</p>
 <p><a class="btn btn-primary" href="/post">List an item free</a> <a class="btn btn-ghost" style="background:#fff" href="/free-stuff/${c.slug}">Free stuff in ${esc(c.name)}</a></p>
</div></section>
<section class="city-sec"><div class="container narrow-col">
 <h2>Why timing matters</h2>
 <ul class="bul"><li>${pop ? `${esc(c.name)} has about ${Math.round(pop / 1000).toLocaleString('en-US')},000 residents (${gobig.CENSUS_NOTE}).` : ''} Nationally, 39.6 million Americans, or 11.8%, moved to a different home in 2024 (U.S. Census Bureau, American Community Survey).</li>
 <li>Moves peak in summer: 41% of U.S. moves happen from May through August (U.S. Census Bureau report P70-122, the most recent national seasonality study, based on 2004 data). These are national figures, not ${esc(c.name)}-specific.</li></ul>
</div></section>
<section class="city-sec alt"><div class="container narrow-col">
 <h2>A giveaway timeline for your move</h2>
 <ol class="bul"><li><b>Three weeks out:</b> list the big pieces (couches, beds, dressers, appliances) with photos, sizes and the floor they are on.</li>
 <li><b>Two weeks out:</b> list kitchen items, lamps, decor and anything you have not unpacked from the last move.</li>
 <li><b>Moving week:</b> post leftover boxes and packing supplies, and confirm pickup times in writing.</li>
 <li><b>Last days:</b> donate what is left, and follow the city’s rules for anything that goes to the curb.</li></ol>
</div></section>
<section class="city-sec"><div class="container narrow-col">
 <h2>${esc(c.name)} curb and bulky-item rules</h2>
 ${bulkyBlock(c)}
</div></section>
<section class="city-sec alt"><div class="container narrow-col">
 <h2>Where else to post in ${esc(c.name)}</h2>
 <ul class="bul">${sites.map((l) => `<li><a href="${esc(l.url)}" rel="noopener nofollow" target="_blank"><b>${esc(l.name)}</b></a></li>`).join('')}</ul>
 <h3>Donate what’s left</h3>
 <ul class="bul">${orgList(c.donate).map((o) => `<li><a href="${esc(o.url)}" rel="noopener" target="_blank"><b>${esc(o.name)}</b></a>. ${esc(o.text)}</li>`).join('')}</ul>
 <p class="src">YupFree is not affiliated with these organizations.</p>
</div></section>
<section class="city-sec"><div class="container narrow-col">
 <h2>Recent free listings near ${esc(c.name)}</h2>
 <div id="live" data-zip="${esc(c.zip)}" data-radius="${c.radius}" data-city="${esc(c.name)}" data-mode="cached" data-kind="moving" data-slug="${esc(c.slug)}" aria-live="polite"><p class="hint">Checking recent listings…</p></div>
</div></section>
<section class="city-sec alt"><div class="container narrow-col faq">
 <h2>Questions</h2>
 ${faqs.map(([qq, a]) => `<details><summary>${esc(qq)}</summary><p>${esc(a)}</p></details>`).join('')}
 <p class="fine">YupFree is not affiliated with, endorsed by, or sponsored by Facebook/Meta, Craigslist, Nextdoor, OfferUp, Freecycle, Buy Nothing, Trash Nothing or the City of ${esc(c.name)}.</p>
</div></section>`;
  return pageShell({ title, desc, urlPath, noindex: !g.indexable, body, script: '<script src="/js/city.js" defer></script>',
    jsonld: [{ '@context': 'https://schema.org', '@type': 'WebPage', name: title, url: BASE + urlPath, description: desc, inLanguage: 'en-US' }, crumbsLd([['YupFree', '/'], [c.name, `/free-stuff/${c.slug}`], ['Moving', urlPath]]), faqLd(faqs)] });
}

const guidePages = require('./guides')({ head, esc, crumbsLd, faqLd, BASE, gobig, gate, bySlug }).PAGES;
const guidePage = (route) => guidePages[route].render();

/** Popular links for the home page: guides, biggest indexable cities, and the best-stocked category pages. */
function homeLinks() {
  // Dec 13: the pages Google already shows most (Search Console impressions) go first, then the biggest remaining indexable cities.
  const PRIORITY_CITIES = ['fort-worth-tx', 'san-francisco-ca', 'new-york-ny', 'chicago-il', 'boston-ma', 'minneapolis-mn'];
  const PRIORITY_CATS = [['chicago-il', 'furniture'], ['chicago-il', 'building-materials'], ['boston-ma', 'furniture'], ['minneapolis-mn', 'furniture']];
  const okCity = (p) => bySlug[p.slug] || gobig.gateCity(p.slug).indexable;
  const first = PRIORITY_CITIES.map((s) => gobig.placeBySlug[s]).filter((p) => p && okCity(p));
  const rest = gobig.places.filter((p) => okCity(p) && !PRIORITY_CITIES.includes(p.slug));
  const cityList = [...first, ...rest].slice(0, 20);
  const pri = PRIORITY_CATS.filter(([s, c]) => gobig.placeBySlug[s] && gate.CAT_BY_SLUG[c] && gobig.gateCategory(s, c).indexable).map(([s, c]) => ({ slug: s, cat: c }));
  const top = gobig.inventory().filter((x) => x.kind === 'category' && x.indexable && !pri.some((q) => q.slug === x.slug && q.cat === x.cat)).sort((a, b) => b.listings - a.listings);
  const cats = [...pri, ...top].slice(0, 10);
  const catLink = (x) => { const p = gobig.placeBySlug[x.slug], k = gate.CAT_BY_SLUG[x.cat]; return `<a class="chip" href="/free-stuff/${p.slug}/${k.slug}">Free ${esc(k.short.toLowerCase())} in ${esc(p.name)}</a>`; };
  return `<section class="alt"><div class="container center">
 <h2 class="section-title">Popular free-stuff searches</h2><p class="section-sub">Free furniture, boxes and more, by city. Searching is free and needs no sign-up.</p>
 <p class="chips"><a class="chip big" href="/free-stuff-near-me">Free stuff near me</a> <a class="chip big" href="/free-stuff-on-offerup-and-marketplace">Free stuff on OfferUp and Marketplace</a> <a class="chip big" href="/curb-alerts-near-me">Curb alerts near me</a></p>
 <p class="chips">${cityList.map((p) => `<a class="chip" href="/free-stuff/${p.slug}">Free stuff in ${esc(p.name)}, ${p.st}</a>`).join(' ')}</p>
 ${cats.length ? `<p class="chips">${cats.map(catLink).join(' ')}</p>` : ''}
 <p><a href="/free-stuff">See every city guide →</a></p>
</div></section>`;
}

function robotsTxt() {
  return `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /go/\nDisallow: /confirm-email\nDisallow: /unsubscribe\n\nSitemap: ${BASE}/sitemap.xml\n`;
}
function foundersHubPage() {
  const urlPath = '/founders';
  const title = 'Our proud founders by city · YupFree';
  const desc = 'The first 100 people who list a free item in a major city can be named YupFree founders, if they opt in. Names fill in as people list.';
  const cities = founders.majorCities();
  const body = `<section class="city-hero"><div class="container">
 <nav class="crumbs" aria-label="Breadcrumb"><a href="/">YupFree</a> › Our proud founders</nav>
 <h1>Our proud founders</h1>
 <p class="lead">Each major city can name its first 100 YupFree founders: the first 100 people who list a free item there, in the order they listed, and only if they choose to be named. We show a display name only.</p>
</div></section>
<section class="city-sec"><div class="container narrow-col">
 <h2>Major cities</h2>
 <p>Open a city to see opted-in founders. Empty lists invite the next neighbor to list. We never invent names or counts.</p>
 <div id="foundersHub" class="founders-hub"><p class="hint">Loading cities…</p></div>
 <p class="chips">${cities.map((c) => `<a class="chip big" href="/free-stuff/${esc(c.slug)}/founders">${esc(c.name)}, ${esc(c.st)}</a>`).join(' ')}</p>
</div></section>`;
  return pageShell({ title, desc, urlPath, noindex: true, body, script: '<script src="/js/founders.js" defer></script>' });
}

function foundersCityPage(c) {
  const urlPath = `/free-stuff/${c.slug}/founders`;
  const title = `Our proud founders in ${c.name}, ${c.st} · YupFree`;
  const desc = `YupFree founders in ${c.name}: the first 100 people who listed a free item there, shown only if they opted in.`;
  const body = `<section class="city-hero"><div class="container">
 <nav class="crumbs" aria-label="Breadcrumb"><a href="/">YupFree</a> › <a href="/free-stuff/${esc(c.slug)}">${esc(c.name)}</a> › Our proud founders</nav>
 <h1>Our proud founders in ${esc(c.name)}, ${esc(c.st)}</h1>
 <p class="lead">The first 100 people who post a free YupFree listing in ${esc(c.name)} can be named founders, in the order they first listed. A person appears here only if they opted in. We show a display name only.</p>
 <p><a class="btn btn-ghost founders-ghost" href="/free-stuff/${esc(c.slug)}">Back to ${esc(c.name)}</a> <a class="btn btn-primary" href="/post">Post a free item</a></p>
</div></section>
<section class="city-sec"><div class="container narrow-col">
 <div id="foundersCity" data-slug="${esc(c.slug)}" data-city="${esc(c.name)}"><p class="hint">Loading founders…</p></div>
</div></section>`;
  return pageShell({ title, desc, urlPath, noindex: true, body, script: '<script src="/js/founders.js" defer></script>' });
}

function lookingCityPage(c) {
  const urlPath = `/free-stuff/${c.slug}/looking`;
  const title = `Looking for in ${c.name}, ${c.st} · YupFree`;
  const desc = `See what neighbors in ${c.name} are looking for, and post a free item if you can help.`;
  const body = `<section class="city-hero"><div class="container">
 <nav class="crumbs" aria-label="Breadcrumb"><a href="/">YupFree</a> › <a href="/free-stuff/${esc(c.slug)}">${esc(c.name)}</a> › Looking for</nav>
 <h1>Looking for in ${esc(c.name)}, ${esc(c.st)}</h1>
 <p class="lead">Say what you need nearby. Givers can see real demand. This board is moderated, and it never shows private contact details.</p>
</div></section>
<section class="city-sec"><div class="container narrow-col">
 <div id="lookingBoard" data-slug="${esc(c.slug)}" data-city="${esc(c.name)}"><p class="hint">Loading the Looking for board…</p></div>
 <p class="hint">Prefer a private ping? <button class="btn btn-green btn-sm" type="button" onclick="openWanted({ zip: '${esc(c.zip)}' })">Alert me when it’s free</button> is the optional Premium alert.</p>
</div></section>`;
  return pageShell({ title, desc, urlPath, noindex: true, body, script: '<script src="/js/looking.js" defer></script>' });
}

function sitemapXml() {
  const mt = (f) => { try { return fs.statSync(path.join(PUB, f)).mtime.toISOString().slice(0, 10); } catch { return new Date().toISOString().slice(0, 10); } };
  const cityDate = fs.statSync(path.join(__dirname, 'cities.js')).mtime.toISOString().slice(0, 10);
  const lm = (d) => (d > SEO_LASTMOD ? d : SEO_LASTMOD);
  const u = [['/', lm(mt('index.html')), 'weekly', '1.0'], ['/free-stuff', SEO_LASTMOD, 'weekly', '0.9'],
    ...Object.entries(guidePages).map(([p, g]) => [p, g.lastmod, 'weekly', g.priority]),
    ...cities.map((c) => [`/free-stuff/${c.slug}`, lm(c.lastmod || cityDate), 'weekly', c.metro ? '0.7' : '0.8']),
    ...gobig.inventory().filter((x) => x.indexable).map((x) => [x.path, SEO_LASTMOD, 'weekly', x.kind === 'city' ? '0.6' : '0.5']),
    ['/search', mt('search.html'), 'weekly', '0.7'], ['/post', mt('post.html'), 'monthly', '0.6'], ['/pricing', mt('pricing.html'), 'monthly', '0.5'], ['/safety', mt('safety.html'), 'monthly', '0.5'],
    ['/faq', mt('faq.html'), 'monthly', '0.4'], ['/about', mt('about.html'), 'monthly', '0.4'], ['/about-data', mt('about-data.html'), 'monthly', '0.3'], ['/community', mt('community.html'), 'yearly', '0.3'], ['/terms', mt('terms.html'), 'yearly', '0.2'], ['/privacy', mt('privacy.html'), 'yearly', '0.2']];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${u.map(([p, d, f, pr]) => `  <url><loc>${BASE}${p === '/' ? '/' : p}</loc><lastmod>${d}</lastmod><changefreq>${f}</changefreq><priority>${pr}</priority></url>`).join('\n')}\n</urlset>\n`;
}
module.exports = { guidePage, guidePages, homeLinks, cityPage, categoryPage, movingPage, hubPage, foundersHubPage, foundersCityPage, lookingCityPage, robotsTxt, sitemapXml, staticPage, BASE, STATIC_META };
