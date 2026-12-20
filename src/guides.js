// Three "guide" pages aimed at searches people already make: "free stuff near me", "free stuff on OfferUp / Facebook
// Marketplace", and "curb alerts near me". Honest by design: YupFree does not copy other sites' listings and is not
// affiliated with them; it opens each site's own search, already filtered. No third-party logos anywhere.
module.exports = function guides({ head, esc, crumbsLd, faqLd, BASE, gobig, gate, bySlug }) {
  const SEARCH_FORM = (id) => `<form class="searchbox city-sb" action="/search" method="get">
  <div class="field"><label for="loc${id}">City, state or ZIP</label><input id="loc${id}" name="loc" data-place required maxlength="60" placeholder="Denver, CO or 10001"></div>
  <div class="field"><label for="q${id}">What are you looking for?</label><input id="q${id}" name="q" placeholder="couch, desk, bike…" autocomplete="off"></div>
  <button class="btn btn-primary" type="submit" style="height:50px">Search free stuff</button>
  <div class="range-row"><label for="radius${id}">Distance</label><input type="range" id="radius${id}" name="radius" min="1" max="50" value="15"><span class="range-val" id="radiusVal">15 miles</span></div>
 </form>`;
  const FINE = `<p class="fine">YupFree is not affiliated with, endorsed by, or sponsored by Facebook/Meta, Craigslist, Nextdoor, OfferUp, Freecycle, Buy Nothing or Trash Nothing. Names are used only to say which site a link opens. We do not copy or scrape their listings.</p>`;
  const popularCities = (n = 24) => gobig.places.filter((p) => bySlug[p.slug] || gobig.gateCity(p.slug).indexable).slice(0, n);
  const popularCats = (n = 12) => gobig.inventory().filter((x) => x.kind === 'category' && x.indexable).sort((a, b) => b.listings - a.listings).slice(0, n)
    .map((x) => ({ x, p: gobig.placeBySlug[x.slug], k: gate.CAT_BY_SLUG[x.cat] }));
  const chipsCities = () => `<p class="chips">${popularCities().map((p) => `<a class="chip" href="/free-stuff/${p.slug}">${esc(p.name)}, ${p.st}</a>`).join(' ')}</p><p><a href="/free-stuff">See every city guide →</a></p>`;
  const chipsCats = () => { const c = popularCats(); return c.length ? `<p class="chips">${c.map(({ p, k }) => `<a class="chip" href="/free-stuff/${p.slug}/${k.slug}">Free ${esc(k.short.toLowerCase())} in ${esc(p.name)}</a>`).join(' ')}</p>` : ''; };
  const OTHERS = `<h2>More YupFree guides</h2>
 <p class="chips"><a class="chip big" href="/free-stuff-near-me">Free stuff near me</a> <a class="chip big" href="/free-stuff-on-offerup-and-marketplace">Free stuff on OfferUp and Marketplace</a> <a class="chip big" href="/curb-alerts-near-me">Curb alerts near me</a> <a class="chip big" href="/safety">Safe pickup tips</a> <a class="chip big" href="/post">Give something away</a></p>`;

  function shell({ title, desc, urlPath, crumb, h1, lead, sections, faqs }) {
    const jsonld = [{ '@context': 'https://schema.org', '@type': 'WebPage', name: title, url: BASE + urlPath, description: desc, inLanguage: 'en-US', isPartOf: { '@type': 'WebSite', name: 'YupFree', url: BASE } },
      crumbsLd([['YupFree', '/'], [crumb, urlPath]]), faqLd(faqs)];
    return `<!doctype html><html lang="en"><head>${head({ title, desc, urlPath, jsonld })}<link rel="stylesheet" href="/css/styles.css"><script src="/js/xmas.js"></script></head><body>
<main>
<section class="city-hero"><div class="container">
 <nav class="crumbs" aria-label="Breadcrumb"><a href="/">YupFree</a> › ${esc(crumb)}</nav>
 <h1>${h1}</h1>
 <p class="lead">${lead}</p>
 ${SEARCH_FORM(urlPath.length)}
 <div class="free-list-note"><span class="tick" aria-hidden="true">✓</span><span><b>Searching is free, unlimited and needs no sign-up.</b> Giving something away? Free to list, too.</span><a href="/post">Post a free item →</a></div>
</div></section>
${sections.map((s, i) => `<section class="city-sec${i % 2 ? ' alt' : ''}"><div class="container narrow-col">\n${s}\n</div></section>`).join('\n')}
<section class="city-sec${sections.length % 2 ? ' alt' : ''}"><div class="container narrow-col faq">
 <h2>Questions</h2>
 ${faqs.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}
 ${FINE}
</div></section>
</main>
<script src="/js/app.js"></script></body></html>`;
  }

  // ---------------------------------------------------------------- free stuff near me
  function nearMePage() {
    const faqs = [
      ['What is the fastest way to find free stuff near me?', 'Type your city or ZIP code into the YupFree search box above, add an item (or leave it blank to see everything), and pick a distance. YupFree shows free listings posted by neighbors on YupFree and on Trash Nothing, and opens Facebook Marketplace, Craigslist, OfferUp and Nextdoor searches for the same place in one tap.'],
      ['Is YupFree really free?', 'Yes. Searching is free and unlimited, with no sign-up. Listing an item is free too. Premium is an optional $2.99 a month add-on for “Alert me when it’s free” notifications and saved searches. You never need it to search.'],
      ['Where do the listings come from?', 'From people posting on YupFree, and from Trash Nothing through its official API. For Facebook Marketplace, Craigslist, OfferUp, Nextdoor, Buy Nothing and Freecycle we only open their own search pages for you. We do not copy or scrape their listings.'],
      ['Why does a search sometimes show few results?', 'Free items are posted by neighbors, so a small town can be quiet on a given day. Widen the distance, try a broader word such as “furniture”, or use the one-tap links to check the other sites. Setting up an alert (optional Premium) tells you when a match is posted.'],
      ['Is it safe to pick up free items from strangers?', 'Take the usual precautions: meet in daylight, bring a friend for large pieces, tell someone where you are going, inspect items before you take them, and never pay a “deposit” or shipping fee for something listed as free. See our safe pickup tips for more.'],
    ];
    const sections = [
      `<h2>How to find free stuff near you</h2>
 <ol class="bul">
  <li><b>Search where you are.</b> Enter your city and state or a ZIP code, then set a distance from 1 to 50 miles. Start wide, and tighten the distance for heavy items so the drive stays short.</li>
  <li><b>Use plain words.</b> “Dresser,” “bike” or “moving boxes” work better than “stuff.” YupFree corrects common spelling mistakes.</li>
  <li><b>Check every place people post.</b> Free items turn up in neighbors’ posts on YupFree and Trash Nothing, and on Craigslist’s free section, Facebook Marketplace, OfferUp, Nextdoor, Buy Nothing and Freecycle groups. One YupFree search covers the first two and opens the rest for you.</li>
  <li><b>Reply fast.</b> Free things go quickly. Say when you can pick up and what you are driving.</li>
  <li><b>Pick up safely.</b> Daylight, a friend for big items, and no payments up front. <a href="/safety">Read the safety tips</a>.</li>
 </ol>`,
      `<h2>What people give away</h2>
 <p>Furniture is the big one: couches, dressers, desks, tables and chairs. Then appliances, baby and kids’ gear, moving boxes and packing paper, building materials such as lumber and tile, plants and garden items, bikes, and kitchen things. What is available changes by the hour and by city, so search your own area to see what is free today.</p>
 ${chipsCats() ? `<h3>Browse by item</h3>${chipsCats()}` : ''}`,
      `<h2>Free stuff in your city</h2>
 <p>Our city guides explain how free items work locally: the nearest Craigslist area, ZIP codes to search, donation options and, for some cities, bulky-item pickup rules we have checked.</p>
 ${chipsCities()}`,
      `<h2>One search instead of seven</h2>
 <p>Most people check several apps and sites to find one free couch, retyping the same search each time. YupFree lets you type it once. We show what neighbors have posted on YupFree and Trash Nothing, then give you one-tap links that open the same search on the other sites with your place, your distance and a $0 price filter already filled in where those sites allow it. <a href="/free-stuff-on-offerup-and-marketplace">See how that works for OfferUp and Facebook Marketplace</a>, or <a href="/curb-alerts-near-me">learn about curb alerts</a>.</p>
 ${OTHERS}`,
    ];
    return shell({
      title: 'Free Stuff Near Me: Search Free Items in One Place · YupFree',
      desc: 'Search free stuff near you by city or ZIP: furniture, appliances, boxes and more from neighbors, plus one-tap searches on other free sites. Unlimited, no sign-up.',
      urlPath: '/free-stuff-near-me', crumb: 'Free stuff near me',
      h1: 'Free stuff near me: find free items in your city',
      lead: 'Neighbors give away furniture, appliances, kids’ gear and more every day. Search your city or ZIP below to see free listings nearby. It’s free, unlimited and needs no sign-up.',
      sections, faqs,
    });
  }

  // ---------------------------------------------------------------- OfferUp + Facebook Marketplace
  function offerUpPage() {
    const faqs = [
      ['Does YupFree show OfferUp or Facebook Marketplace listings?', 'No. We do not copy, scrape or republish listings from either site. YupFree builds a link to each site’s own search page, already filled in with your item, distance and a $0 price filter where the site allows it. You open it in your own browser and use that site directly.'],
      ['Is YupFree affiliated with OfferUp, Facebook or Meta?', 'No. YupFree is an independent service from TheBOAco LLC. It is not affiliated with, endorsed by or sponsored by OfferUp, Facebook, Meta or any other site mentioned here. We use their names only to say where a link goes.'],
      ['Do I need an account to use the links?', 'Not for YupFree. For the other sites, it depends on them: Facebook may ask you to log in before showing Marketplace results, and OfferUp may ask you to confirm your location or open its app. Those are their rules, not ours.'],
      ['What does the $0 filter do?', 'It asks the site to show only items listed at no cost. Some people list free items at a small price, or write “free” in the title instead, so it is worth trying a plain search for the item as well.'],
      ['Why use YupFree if I can search those sites myself?', 'Because free items are spread across many places. One YupFree search shows neighbors’ posts on YupFree and Trash Nothing, and puts the links for Facebook Marketplace, OfferUp, Craigslist, Nextdoor, Buy Nothing and Freecycle in one list, so you do not retype your search on every site.'],
    ];
    const sections = [
      `<h2>How it works</h2>
 <ol class="bul">
  <li><b>Type where and what.</b> Enter a city or ZIP, an item like “couch” or “bike,” and a distance.</li>
  <li><b>See what neighbors posted.</b> YupFree lists matching free items from YupFree and Trash Nothing.</li>
  <li><b>Tap through to the other sites.</b> Below the results you get a link for each site. They open in a new tab on that site’s own search, so you see its live listings, under its own terms.</li>
 </ol>`,
      `<h2>What each link does</h2>
 <div class="tablewrap"><table class="table"><thead><tr><th>Site</th><th>What YupFree’s link opens</th><th>Good to know</th></tr></thead><tbody>
 <tr><td><b>OfferUp</b></td><td>OfferUp search for your item with the maximum price set to $0 and the closest distance OfferUp offers (5, 10, 20, 30 or 50 miles).</td><td>OfferUp uses the location set on your OfferUp account or device, so check it once the page opens.</td></tr>
 <tr><td><b>Facebook Marketplace</b></td><td>A free-only Marketplace search for your item. In larger metro areas it opens that city’s Marketplace with your distance.</td><td>Facebook may ask you to log in, and you should confirm the distance filter once it opens.</td></tr>
 <tr><td><b>Craigslist</b></td><td>The free section of the nearest Craigslist area, filtered by your item and distance.</td><td>Craigslist is organized by region, so a big city may span more than one area.</td></tr>
 <tr><td><b>Nextdoor</b></td><td>Nextdoor’s For Sale &amp; Free page.</td><td>Needs a verified Nextdoor neighbor account.</td></tr>
 </tbody></table></div>
 <p class="hint">Buy Nothing and Freecycle links open their group finders, because those groups are local and private to members.</p>`,
      `<h2>Tips for finding free items on marketplace apps</h2>
 <ul class="bul">
  <li><b>Search the item, not just “free.”</b> “Free couch” and “couch” with a $0 filter can show different results.</li>
  <li><b>Sort by newest.</b> The best free items are often gone within hours.</li>
  <li><b>Message quickly and be specific.</b> Say when you can come and what vehicle you have.</li>
  <li><b>Never pay a deposit or shipping fee for a free item.</b> That is a common scam. Meet in daylight, in person, and bring a friend for big pieces.</li>
  <li><b>Check recalls</b> on cribs, strollers, space heaters and similar items at <a href="https://www.cpsc.gov/Recalls" target="_blank" rel="noopener">CPSC.gov</a>.</li>
 </ul>
 <p><a href="/safety">All safe pickup tips →</a></p>`,
      `<h2>Start with your city</h2>
 ${chipsCities()}
 ${OTHERS}`,
    ];
    return shell({
      title: 'Find Free Stuff on OfferUp & Facebook Marketplace · YupFree',
      desc: 'Search free items near you, then open OfferUp, Facebook Marketplace, Craigslist and Nextdoor free searches in one tap. Independent of those sites. No sign-up.',
      urlPath: '/free-stuff-on-offerup-and-marketplace', crumb: 'Free stuff on OfferUp and Marketplace',
      h1: 'Find free stuff on OfferUp and Facebook Marketplace, plus everywhere else',
      lead: 'Type your search once. YupFree shows free items neighbors have posted, then opens OfferUp, Facebook Marketplace, Craigslist and more with your search already filled in. We link to those sites; we never copy their listings.',
      sections, faqs,
    });
  }

  // ---------------------------------------------------------------- curb alerts
  function curbPage() {
    const faqs = [
      ['What is a curb alert?', 'A curb alert is a post saying an item is sitting at the curb (or on a porch or driveway) and anyone can take it for free. People use them for furniture, appliances and other things that are too big or too much hassle to hand off in person.'],
      ['Where do I find curb alerts near me?', 'The Craigslist free section, Nextdoor, Facebook Marketplace and local groups are common places, and free-item networks such as Trash Nothing and YupFree also have neighbors posting items for pickup. A YupFree search covers the last two and opens the others for your area in one tap.'],
      ['Is it legal to take items from the curb?', 'It depends on the city. Many places treat items set out for bulk pickup as the city’s or hauler’s property, and some limit how early items can be put out. An item clearly offered as free in a post is meant to be taken, but local rules about when and how items can be set out still apply, so check them if you are unsure.'],
      ['I am giving something away. How do I post a curb alert?', 'Post it on YupFree for free. Add a clear photo, the size, when it will be out, and say it is first come. Take it in if nobody comes by the time you said, and check your city’s rules before setting bulky items at the curb.'],
      ['Are there safety tips for curb pickups?', 'Yes: go in daylight, bring a helper for heavy items, check upholstered pieces for pests and mold, and check recalls on kids’ items and appliances. See our safe pickup tips.'],
    ];
    const sections = [
      `<h2>What curb alerts are</h2>
 <p>A curb alert is a quick “free, come get it” post for something sitting outside a home. There is usually no back-and-forth: whoever shows up first takes it. That makes it a fast way to rehome a sofa, a dresser or a pile of moving boxes, and a good way to furnish a place for nothing.</p>`,
      `<h2>How to find curb alerts near you</h2>
 <ol class="bul">
  <li><b>Search YupFree for your area.</b> Enter your city or ZIP and an item. You see neighbors’ giveaways from YupFree and Trash Nothing, and one-tap links open the free sections of Craigslist, Facebook Marketplace, OfferUp and Nextdoor for the same place.</li>
  <li><b>Search “curb alert” itself.</b> On Craigslist and Nextdoor, people often write “curb alert” in the title, so try that phrase along with your item.</li>
  <li><b>Move quickly.</b> Curb items are usually gone in hours. Message if there is a way to, and bring a vehicle that fits.</li>
 </ol>
 <p><a href="/free-stuff-on-offerup-and-marketplace">How YupFree opens OfferUp and Marketplace searches →</a></p>`,
      `<h2>Know your city’s rules</h2>
 <p>Cities handle bulky items differently. Some run scheduled bulk pickups and restrict early set-outs, others need an appointment, and a few fine residents for leaving items out. We have checked and sourced the rules for some Dallas–Fort Worth cities, and each city guide says plainly when we have not. When in doubt, check the city’s public works or solid-waste page.</p>
 ${chipsCities()}`,
      `<h2>Be safe and considerate</h2>
 <ul class="bul">
  <li>Go in daylight and bring a friend for large items.</li>
  <li>Take only what the post says is free, and leave the spot tidy.</li>
  <li>Inspect upholstered furniture for pests and mold before it goes in your car or home.</li>
  <li>Check <a href="https://www.cpsc.gov/Recalls" target="_blank" rel="noopener">CPSC.gov</a> for recalls on cribs, strollers, heaters and appliances.</li>
 </ul>
 ${OTHERS}`,
    ];
    return shell({
      title: 'Curb Alerts Near Me: Find Free Items at the Curb · YupFree',
      desc: 'What curb alerts are and how to find free items left at the curb near you. Search by city or ZIP and open other free sites in one tap. Unlimited, no sign-up.',
      urlPath: '/curb-alerts-near-me', crumb: 'Curb alerts near me',
      h1: 'Curb alerts near me: how to find free items at the curb',
      lead: 'A curb alert means something is out front and free for the taking. Here’s how to find them in your area, and how to be safe and polite about it.',
      sections, faqs,
    });
  }

  const PAGES = { '/free-stuff-near-me': { render: nearMePage, lastmod: '2026-12-07', priority: '0.9' }, '/free-stuff-on-offerup-and-marketplace': { render: offerUpPage, lastmod: '2026-12-07', priority: '0.8' }, '/curb-alerts-near-me': { render: curbPage, lastmod: '2026-12-07', priority: '0.7' } };
  return { PAGES };
};
