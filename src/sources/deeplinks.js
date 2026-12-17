// "Search these sites too" deep links for sites whose terms forbid scraping or republishing
// (Craigslist, Facebook Marketplace, Nextdoor, OfferUp, Buy Nothing, Freecycle).
// We NEVER fetch these sites. We only build a URL to the site's own public search page; the
// user's own browser opens it and the user uses that site directly, under its terms.
// The URL builders are pure functions (see test/links.js).
const { nearestAreas } = require('../craigslist');
const enc = encodeURIComponent;
const qs = (o) => Object.entries(o).filter(([, v]) => v !== '' && v != null).map(([k, v]) => `${k}=${enc(v)}`).join('&');
const MI_TO_KM = 1.60934;

// Facebook only accepts its own city slugs in the URL path. Slugs below are for the biggest metros,
// keyed by Craigslist area; anywhere else we use Facebook's generic search, which uses the user's own location.
const FB_SLUGS = { dallas: 'dallas', houston: 'houston', austin: 'austin', sanantonio: 'sanantonio', chicago: 'chicago', newyork: 'nyc', losangeles: 'la', seattle: 'seattle', atlanta: 'atlanta', boston: 'boston', miami: 'miami', phoenix: 'phoenix', denver: 'denver', sandiego: 'sandiego', lasvegas: 'lasvegas' };

/** Craigslist "free stuff" (category zip) search on the nearest regional site, filtered by query + location + radius. */
function craigslistUrl({ sub, query, zip, lat, lon, radius }) {
  const where = zip ? { postal: zip } : { lat: lat != null ? Number(lat).toFixed(4) : '', lon: lon != null ? Number(lon).toFixed(4) : '' };
  return `https://${sub}.craigslist.org/search/zip?${qs({ query, ...where, search_distance: radius, sort: 'date' })}`;
}
function facebookUrl({ query, radius, areaSub, areaMiles }) {
  const slug = FB_SLUGS[areaSub];
  if (slug && areaMiles != null && areaMiles <= 60) {
    return `https://www.facebook.com/marketplace/${slug}/search/?${qs({ query: query || 'free', minPrice: 0, maxPrice: 0, radius: Math.round((radius || 10) * MI_TO_KM), exact: 'false', sortBy: 'creation_time_descend' })}`;
  }
  return query ? `https://www.facebook.com/marketplace/search/?${qs({ query, maxPrice: 0, exact: 'false' })}` : 'https://www.facebook.com/marketplace/category/free';
}
function offerupUrl({ query, radius }) {
  const r = [5, 10, 20, 30, 50].find((x) => x >= (radius || 10)) || 50; // OfferUp only offers these radii
  return `https://offerup.com/search?${qs({ q: query || 'free', price_max: 0, radius: r })}`;
}
function nextdoorUrl({ query }) { return `https://nextdoor.com/for_sale_and_free/${query ? `?${qs({ query })}` : ''}`; }
function buyNothingUrl() { return 'https://app.buynothingproject.com/'; }
function freecycleUrl() { return 'https://freecycle.org/find-towns'; }

// Display names are the sites' common names, not official logos. The initial is a simple
// text badge in the brand color — we do not use or copy trademarked logo artwork.
const SITES = [
  { id: 'facebook', name: 'Facebook Marketplace', color: '#1877F2', initial: 'f' },
  { id: 'craigslist', name: 'Craigslist', color: '#5A1E8C', initial: 'CL' },
  { id: 'offerup', name: 'OfferUp', color: '#00AB80', initial: 'OU' },
  { id: 'nextdoor', name: 'Nextdoor', color: '#00B246', initial: 'N' },
  { id: 'buynothing', name: 'Buy Nothing', color: '#F28C28', initial: 'BN' },
  { id: 'freecycle', name: 'Freecycle', color: '#2E7D32', initial: 'FC' },
];
const TN_SITE = { id: 'trashnothing', name: 'Trash Nothing', color: '#0F766E', initial: 'TN' };

const HINTS = {
  exact: 'Filtered to your area',
  city: 'Filtered to your city',
  yourlocation: 'Uses your location on their site',
  login: 'Free account needed',
  app: 'Opens the app',
  manual: 'Pick your town on their site',
  onpage: 'Also shown in your YupFree results',
};

/** Honest summary of the filters we baked into the outbound search URL. Never a result count. */
function filterLabel({ query = '', location, radius = 10 }) {
  const item = String(query || '').trim() ? `Free ${String(query).trim()}` : 'Free items';
  const place = location?.kind === 'zip' ? `near ${location.code}` : location?.kind === 'city' ? `near ${location.label}` : (location?.code ? `near area code ${location.code}` : 'near you');
  return `${item} · ${place} · ${radius} mi`;
}

/** Panel heading and supporting copy. Honest: we prepared searches, we did not fetch their listings. */
function panelCopy({ query = '', location, radius = 10 }) {
  const place = location?.label || 'you';
  const q = String(query || '').trim();
  const heading = q
    ? `We searched everywhere for “${q}” near ${place}`
    : `We searched everywhere for free items near ${place}`;
  return {
    heading,
    sub: 'Your results from across the web, one tap away. We prepared each site’s own search, already filtered.',
    footnote: 'Opens each site’s own search in a new tab. Some sites ask you to sign in.',
    filter: filterLabel({ query, location, radius }),
  };
}

function trashnothingUrl() { return 'https://trashnothing.com/'; }

module.exports = {
  id: 'deeplinks', name: 'Search on other sites (opens their site)', kind: 'deeplink',
  legalBasis: 'Links only. No scraping, no copying of listings. The user opens the official site in their own browser.',
  enabled: () => true,
  craigslistUrl, facebookUrl, offerupUrl, nextdoorUrl, buyNothingUrl, freecycleUrl, trashnothingUrl,
  filterLabel, panelCopy,
  /** query: search words. location: result of resolveLocation(). radius in miles. */
  links({ query = '', location, radius = 10 }) {
    const zip = location?.kind === 'zip' ? location.code : '';
    const areas = location ? nearestAreas(location.lat, location.lon, 3) : [];
    const main = areas[0];
    const reach = radius + 25; // other Craigslist regions close enough that a search radius could cross into them
    const extra = areas.slice(1).filter((a) => a.miles <= reach);
    const out = {
      craigslist: main ? {
        url: craigslistUrl({ sub: main.sub, query, zip, lat: location.lat, lon: location.lon, radius }),
        note: `Free section on Craigslist ${main.city}, within ${radius} mi of ${zip || (location.kind === 'city' ? location.label : 'your area')}.`, scope: 'exact',
        more: extra.map((a) => ({ name: `${a.city}, ${a.st}`, url: craigslistUrl({ sub: a.sub, query, lat: location.lat, lon: location.lon, radius }) })),
      } : { url: 'https://www.craigslist.org/', note: 'Pick your city, then Free stuff.', scope: 'manual' },
      facebook: { url: facebookUrl({ query, radius, areaSub: main?.sub, areaMiles: main?.miles }), note: 'Free-only Marketplace search. Facebook may ask you to log in. Check the distance filter once it opens.', scope: main && FB_SLUGS[main.sub] && main.miles <= 60 ? 'city' : 'yourlocation' },
      offerup: { url: offerupUrl({ query, radius }), note: 'Price $0 and your distance, using the location set in OfferUp.', scope: 'yourlocation' },
      nextdoor: { url: nextdoorUrl({ query }), note: 'Opens For Sale & Free. Needs a verified Nextdoor neighbor account.', scope: 'login' },
      buynothing: { url: buyNothingUrl(), note: 'Open the Buy Nothing app and find your local group (Settings → Registered Buy Nothing Groups).', scope: 'app' },
      freecycle: { url: freecycleUrl(), note: 'Find your town\'s Freecycle group, then search inside it.', scope: 'manual' },
    };
    const filter = filterLabel({ query, location, radius });
    const sites = SITES.map((s) => {
      const extra = out[s.id] || {};
      return { ...s, ...extra, filter, hint: HINTS[extra.scope] || '', count: undefined };
    });
    // Trash Nothing listings already appear on YupFree when the official API key is set.
    // The card still opens their site (no count — in-page results carry the real number).
    if (process.env.TRASHNOTHING_API_KEY) {
      sites.push({ ...TN_SITE, url: trashnothingUrl(), note: 'Giveaways from the Trash Nothing network.', scope: 'onpage', hint: HINTS.onpage, filter, count: undefined });
    }
    return sites;
  },
};
