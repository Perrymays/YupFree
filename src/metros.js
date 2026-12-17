// Big-city SEO pages (the ~100 largest US cities by Census population), built at startup from:
//  - hand-written local context in metros-data.js (universities, bases, geography, climate)
//  - offline data: GeoNames ZIPs/cities, the bundled Craigslist site list, U.S. Census Bureau population
// Bulky-trash rules and police exchange spots appear only where src/metros-verified.js has them from official
// sources (with source links); every other page says the rules were not verified and how to check with the city.
const fs = require('fs');
const path = require('path');
const D = require('./metros-data');
const { VERIFIED, CHECKED } = require('./metros-verified');
const geo = require('./geo');
const { nearestAreas } = require('./craigslist');

const POP = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'metro-pop.json'), 'utf8')); // { 'new-york-ny': 8478072, ... }
const LASTMOD = '2026-11-27';
const slugify = (n, st) => `${n.toLowerCase().replace(/\./g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${st.toLowerCase()}`;
const ALIASES = { 'new-york-ny': ['New York', 'Brooklyn', 'Bronx', 'Staten Island'], 'washington-dc': ['Washington'] };
const CHIP = {
  sofa: 'Couches and armchairs', dresser: 'Dressers and bedroom furniture', desk: 'Desks and office chairs', bike: 'Bikes and outdoor gear',
  patio: 'Patio and yard furniture', crib: 'Baby and toddler gear', bookshelf: 'Bookshelves and storage', kitchen: 'Kitchen items and small appliances',
  lumber: 'Lumber and building scraps', firewood: 'Firewood', washer: 'Washers and dryers', 'tv stand': 'TV stands and media furniture',
  'lawn mower': 'Lawn and garden tools', plants: 'Plants and planters',
};
// Weather and housing notes, a few wordings per tag so neighboring pages do not read alike.
const TIPS = {
  snow: ['Snow and slush ruin a couch left at the curb overnight. Bring items out only when the taker is on the way, and say in your post what time works.', 'When a storm is coming, move pickups indoors or to the garage and agree on a time that still works if roads are bad.', 'In winter, large pickups get harder to schedule. Spring through early fall is when giveaways go smoothly.'],
  cold: ['Cold, wet weather ruins upholstered furniture quickly. Keep items indoors or under cover until the taker arrives.', 'Cold snaps and rain make curbside giveaways risky for soft furniture, so post a firm pickup window instead of leaving things out.'],
  heat: ['Midday heat is hard on people and on furniture sitting in the sun. Offer early-morning or evening pickup windows and keep big items in the garage or shade until someone comes.', 'Strong sun fades and cracks furniture left outside. Keep items indoors and pick a cooler time of day for the handoff.'],
  gulf: ['Storm season matters here. Do not leave items curbside when a storm is forecast, and ask about the history of any furniture that may have gotten wet, since mold is hard to see.', 'Humidity, salt air and sudden storms are hard on furniture left outside. Keep items covered and offer an evening pickup window.'],
  humid: ['Heat, humidity and sudden summer storms can ruin upholstered furniture left outside. Keep it covered or indoors and offer an evening pickup window.', 'Humid weather encourages mold in damp furniture, so look closely at upholstery and ask how an item was stored.'],
  storm: ['Spring storms can arrive with little warning. Keep items under cover and avoid arranging outdoor pickups when severe weather is forecast.', 'When severe weather is in the forecast, reschedule the handoff rather than leaving furniture outdoors, and keep a way to reach the taker.'],
  rain: ['Persistent rain is the main enemy of a curbside giveaway. Keep soft furniture indoors until pickup and post a clear time window so it is not sitting wet outside.', 'In the wet months, a tarp is not enough for a couch on the sidewalk. Hand items off at the door or from a covered porch.'],
  mild: ['Mild weather makes porch and curbside pickups easy most of the year, but check local rules before leaving anything in public space.', 'With little weather to worry about, the main constraint is parking and access, so describe where a truck or car can stop.'],
  dense: ['In apartment buildings, agree on a pickup time, tell the front desk or neighbors, and meet in the lobby instead of inviting strangers upstairs. Measure stairwells and elevators first.', 'Street parking and stairs decide most pickups here. Say which floor the item is on, whether there is an elevator, and where a vehicle can stop.'],
  island: ['Rain showers can arrive suddenly. Keep items covered or indoors, and describe parking and access, since many buildings have limited space.'],
};
const EXCHANGE = {
  dense: 'For apartment-building pickups, meet in the lobby or at the entrance rather than inviting a stranger upstairs, and have a friend or neighbor know the time.',
  default: 'For large items, a porch or driveway handoff in daylight works well. For small items, meet in the parking lot of a busy store or a police station lot.',
};

const hashStr = (str) => { let h = 11; for (const ch of str) h = (h * 33 + ch.charCodeAt(0)) >>> 0; return h; };
const V = (slug, key, arr) => arr[hashStr(`${slug}|${key}`) % arr.length];
const listOf = (xs) => xs.length <= 1 ? xs.join('') : xs.length === 2 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;

// Representative downtown-ish ZIPs where the "nearest to the centroid" pick lands on a PO-box or single-building ZIP.
const ZIP_PICK = { 'new-york-ny': '10001', 'los-angeles-ca': '90012', 'chicago-il': '60601', 'houston-tx': '77002', 'san-antonio-tx': '78205', 'san-jose-ca': '95112', 'san-francisco-ca': '94103', 'seattle-wa': '98101', 'denver-co': '80202', 'nashville-tn': '37203', 'washington-dc': '20001', 'boston-ma': '02108', 'indianapolis-in': '46204', 'aurora-co': '80012', 'st-paul-mn': '55102', 'lincoln-ne': '68508', 'anchorage-ak': '99501', 'honolulu-hi': '96813', 'richmond-va': '23219' };
const NAME_FIX = { 'Mc Lean': 'McLean', Mckinney: 'McKinney', Mckeesport: 'McKeesport', 'Lees Summit': 'Lee’s Summit', 'The Lakes': null, 'Maple Plain': null, Loretto: null, 'Rural Hall': null, 'Washington Navy Yard': null };
const fixName = (n) => (n in NAME_FIX ? NAME_FIX[n] : n);

function build() {
  const censusNote = 'U.S. Census Bureau, 2024 population estimate';
  const base = D.map((row, i) => {
    const [name, st, , radius, climate, lede, local, season, chips] = row;
    const slug = slugify(name, st);
    const loc = geo.resolveLocation(`${name}, ${st}`);
    if (!loc) throw new Error(`metros: cannot resolve ${name}, ${st}`);
    return { i, name, st, slug, radius, climate, lede, local, season, chips, loc };
  });
  return base.map((m) => {
    const { name, st, slug, radius, climate, loc } = m;
    const zz = geo.cityZips(ALIASES[slug] || name, st, loc.lat, loc.lon, 12);
    let zip = zz.zips.includes(loc.zip) ? loc.zip : (zz.zips[0] || loc.zip);
    if (ZIP_PICK[slug]) { const r = geo.resolveLocation(ZIP_PICK[slug]); if (!r || r.kind !== 'zip' || !/,\s*[A-Z]{2}\s/.test(r.label)) throw new Error(`bad ZIP_PICK ${slug}`); zip = ZIP_PICK[slug]; if (!zz.zips.includes(zip)) zz.zips.unshift(zip); zz.zips = zz.zips.slice(0, 12); }
    const pop = POP[slug];
    const near8 = geo.placesNear(loc.lat, loc.lon, Math.max(radius * 1.3, 10), ALIASES[slug] || [name], 14, 3);
    const areas = near8.map((p) => ({ city: fixName(p.city), raw: p.city, st: p.st })).filter((p) => p.city).slice(0, 10);
    const areaLinks = areas.map((p) => ({ label: p.st === st ? p.city : `${p.city}, ${p.st}`, q: `${p.raw}, ${p.st}` }));
    const areaNames = areaLinks.map((a) => a.label);
    const nearNames = areaNames.slice(0, 4);
    const cl = nearestAreas(loc.lat, loc.lon, 3);
    const main = cl[0], alsoCl = cl.slice(1).filter((a) => a.miles <= radius + 25);
    const alsoNames = alsoCl.map((a) => `${a.city}, ${a.st}`);
    const tips = TIPS[climate] || TIPS.mild;
    const tip = tips[m.i % tips.length];
    const tip2 = tips.length > 1 ? tips[(m.i + 1) % tips.length] : '';
    const popTxt = pop ? `about ${(Math.round(pop / 1000) * 1000).toLocaleString('en-US')}` : 'a large number of';
    const stName = geo.stateName(st);
    const clNote = `${main.city}, ${main.st}`;
    const alsoTxt = alsoNames.length ? ` The ${listOf(alsoNames)} site${alsoNames.length > 1 ? 's cover' : ' covers'} nearby areas if you are near the edge of the region.` : '';
    const EX = climate === 'dense' ? V(slug, 'ex', [EXCHANGE.dense, 'In a building, wait in the lobby for the handoff, and let a neighbor or the front desk know the time.'])
      : V(slug, 'ex', [EXCHANGE.default, 'Porch or driveway handoffs work for big pieces. For small things, a lit parking lot near a busy store is a good spot.']);
    return {
      metro: true, st, stName, slug, name, zip, radius, pop, lastmod: LASTMOD,
      zips: zz.zips, zipTotal: zz.total, areas: areaNames, areaLinks, loc, cl: { main, also: alsoCl },
      tagline: `Free furniture, appliances and household items near ${name}, ${st}`,
      intro: [
        m.lede,
        `${m.local} ${m.season} ${V(slug, 'intro', [
          'YupFree searches Trash Nothing and community listings posted on YupFree, and opens the same search on Craigslist, Facebook Marketplace, Nextdoor, OfferUp, Buy Nothing and Freecycle in one tap. We do not copy or scrape those sites.',
          `Searching here covers Trash Nothing and YupFree community posts, and one tap opens the matching ${name} search on the other big free-stuff sites. We only link to them.`,
          'Results come from Trash Nothing and neighbors posting on YupFree. For everything else, we hand you off to each site’s own search page instead of copying listings.'])}`,
      ],
      context: [
        `${name} has ${popTxt} residents (${censusNote}). A ${radius}-mile search from ZIP ${zip} reaches${nearNames.length ? ` ${listOf(nearNames)} and` : ''} the rest of the ${name} area${zz.total > 1 ? `, across ${zz.total} ZIP codes with a ${name} mailing address` : ''}.`,
        `On Craigslist, ${name} is covered by the ${clNote} site (${main.sub}.craigslist.org)${alsoNames.length ? `, and the ${listOf(alsoNames)} site${alsoNames.length > 1 ? 's are' : ' is'} also within reach` : ''}. The Craigslist link on this page opens its free section with your distance filled in.`,
        tip,
      ],
      searches: m.chips.map((k) => [CHIP[k] || k, k]),
      climate,
      faqs: [
        [`Where can I find free furniture in ${name}, ${st}?`, V(slug, 'f1', [
          `Search YupFree with ZIP ${zip} or type “${name}, ${st}” with a ${radius}-mile distance. It shows Trash Nothing and YupFree community listings when there are matches, plus one-tap links to Craigslist, Facebook Marketplace, Nextdoor and OfferUp. YupFree is newer in some cities, so the links to other sites often do most of the work.`,
          `Use the search box at the top of this page, or go to YupFree search and enter ${name}, ${st}. Matches from neighbors and Trash Nothing appear first when there are any, and the other free-stuff sites are one tap away. In places where few neighbors post yet, those links are the quickest way to find something.`,
          `Start with ZIP ${zip} and a distance of about ${radius} miles. YupFree shows any community and Trash Nothing listings it has, and opens ready-made searches on Craigslist, Marketplace and similar sites for ${name}.`])],
        [`Does ${name} have a Craigslist free section?`, V(slug, 'f2', [
          `Yes. Craigslist’s ${clNote} site has a free category, and the link on this page opens it already filtered to your distance from ZIP ${zip}.${alsoTxt}`,
          `It does. The ${clNote} site on Craigslist includes a free section, and our link opens it with ${radius} miles around ZIP ${zip} already set.${alsoTxt}`,
          `Craigslist lists ${name} under its ${clNote} site, and that site has a free category. Use the link above to open it with your location filled in.${alsoTxt}`])],
        [`When is bulky-item pickup in ${name}?`, V(slug, 'f3', [
          `Schedules, limits and fees vary by city and sometimes by neighborhood, and we have not verified ${name}’s current rules. Check the city’s solid-waste or 311 page, or call, before you put anything at the curb.`,
          `We do not publish ${name}’s bulky-item schedule because we have not confirmed it. Cities differ on appointments, fees and set-out days, so look at the city’s official site or call 311.`,
          `That depends on the city’s rules, which change, and we have not checked ${name}’s. Start with the solid-waste department or the 311 line.`])],
        [`When is the best time to find free furniture in ${name}?`, m.season],
        [`Where can I donate furniture in ${name}?`, V(slug, 'f5', [
          `Habitat for Humanity ReStores, Goodwill and The Salvation Army accept usable furniture in many areas. Use each organization’s locator to find the closest location to ZIP ${zip}, and confirm what it accepts and whether it offers pickup.`,
          `If nobody claims it, try a Habitat for Humanity ReStore, a local Goodwill or The Salvation Army. Each one decides what it takes, so check the nearest location to ZIP ${zip} before you load up.`,
          `Usable pieces can go to a ReStore, Goodwill or Salvation Army location near ${name}. Call first, since furniture rules differ from one location to the next.`])],
      ],
      curbside: {
        title: `Bulky items and curb alerts in ${name}`,
        body: [
          V(slug, 'cb', [
            `We have not verified ${name}’s current bulky-item pickup schedule, fees or curbside rules, so YupFree does not state them here. Many cities require an appointment or a fee, and some forbid leaving items out before a set day. Search for “${name} bulky item pickup” or call 311 or the solid-waste office before you set anything outside.`,
            `YupFree does not list ${name}’s bulky-item days, fees or curb rules, because we have not confirmed them. In many cities you need an appointment, pay a fee or must wait for a set day. Look up “${name} bulk trash” on the city’s website, or call 311, before anything goes outside.`,
            `Before you leave a couch at the curb in ${name}, find out what the city allows: some places require scheduling, some charge, and some fine residents for setting items out early. We have not verified ${name}’s rules, so check its public works department or 311 line.`]),
          ...(tip2 ? [tip2] : []),
        ],
      },
      exchange: { text: V(slug, 'ex1', [
        `Many police departments offer a designated exchange zone for online sales and giveaways, but we have not confirmed one for ${name}. Check the ${name} police department’s website or non-emergency line. Either way, meet in daylight. ${EX}`,
        `Some police departments set aside a marked exchange spot for online handoffs, though we have not confirmed whether ${name}’s does. Ask the ${name} police non-emergency line or check its website. Whatever you decide, go in daylight. ${EX}`,
        `We could not confirm a police exchange zone for ${name}, so we are not naming one. Departments in many cities have them, so a call to ${name} police is worthwhile. Until then, use daylight and a public place. ${EX}`]) },
      exchangeTip: EX,
      donate: ['habitatnat', 'goodwillnat', 'satruck'],
    };
  });
}

// Swap in officially sourced local rules where we have them (src/metros-verified.js); everything else keeps the
// "not verified" wording. Each verified item carries its source links and a last-checked note.
function applyVerified(list) {
  for (const c of list) {
    const v = VERIFIED[c.slug];
    if (!v) continue;
    c.verified = { checked: CHECKED, bulky: Boolean(v.bulky), exchange: Boolean(v.exchange) };
    if (v.bulky) {
      const tip2 = c.curbside.body.length > 1 ? c.curbside.body[c.curbside.body.length - 1] : '';
      c.curbside = { ...c.curbside, body: [...v.bulky.text, ...(tip2 ? [tip2] : [])], src: v.bulky.src, checked: CHECKED };
      const f = c.faqs.find(([q]) => q.startsWith('When is bulky-item pickup in'));
      if (f) f[1] = v.bulky.faq;
    }
    if (v.exchange) {
      const ex = c.exchangeTip;
      c.exchange = { kind: v.exchange.kind, text: v.exchange.text, spots: v.exchange.spots, after: `Meet in daylight. ${ex}`, src: v.exchange.src, checked: CHECKED };
    }
  }
  return list;
}
const metros = applyVerified(build());
// "Nearby" links: the four closest pages we publish (new or DFW), within 90 miles.
function attachNearby(all) {
  const pts = all.map((c) => ({ c, loc: c.loc || geo.resolveLocation(c.zip) }));
  for (const { c, loc } of pts) {
    if (!c.metro) continue;
    c.nearby = pts.filter((p) => p.c !== c && p.loc).map((p) => ({ slug: p.c.slug, d: geo.milesBetween(loc, p.loc) })).filter((x) => x.d <= 90)
      .sort((a, b) => a.d - b.d).slice(0, 4).map((x) => x.slug);
    delete c.nearbyPending;
  }
}
module.exports = { metros, attachNearby, LASTMOD };
