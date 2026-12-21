// City founders: the first 100 distinct people who post a YupFree community listing
// in a major city. A name is public only after that person opts in. Display names
// only (first name + last initial). Never email, phone, street address, or legal name.
const { load, save } = require('./store');
const { cities, bySlug } = require('./cities');
const gobig = require('./gobig');
const geo = require('./geo');
const { displayName } = require('./exchanges');

const FILE = 'founders.json';
const CAP = 100;
const ASK = 'Want to be named a YupFree founder for your city?';

const fail = (status, error) => Object.assign(new Error(error), { status, error });
const now = () => new Date().toISOString();
const empty = () => ({ cities: {} });
const read = () => {
  const data = load(FILE, empty());
  if (!data || typeof data !== 'object') return empty();
  if (!data.cities || typeof data.cities !== 'object') data.cities = {};
  return data;
};
const persist = (data) => save(FILE, data);

function isMajor(slug) {
  return gobig.isTop100(String(slug || '').toLowerCase());
}

function majorCity(slug) {
  const s = String(slug || '').toLowerCase();
  if (!isMajor(s)) return null;
  const c = gobig.cityFor(s) || bySlug[s];
  if (!c) return null;
  const pt = gobig.pointOf(s) || geo.resolveLocation(c.zip);
  if (!pt) return null;
  return { slug: s, name: c.name, st: c.st || 'TX', zip: c.zip, radius: c.radius || gobig.radiusOf(s) || 15, lat: pt.lat, lon: pt.lon };
}

function majorCities() {
  return gobig.top100.map((p) => majorCity(p.slug)).filter(Boolean);
}

function listingPoint(listing) {
  if (listing && Number.isFinite(listing.lat) && Number.isFinite(listing.lon)) return { lat: listing.lat, lon: listing.lon };
  const loc = listing && geo.resolveLocation(listing.zip);
  return loc ? { lat: loc.lat, lon: loc.lon } : null;
}

function cityForListing(listing) {
  if (!listing) return null;
  const loc = listing.zip ? geo.resolveLocation(listing.zip) : null;
  if (loc && loc.label) {
    const cityName = String(loc.label).split(',')[0].trim().toLowerCase();
    const st = (String(loc.label).match(/,\s*([A-Z]{2})\b/) || [])[1];
    const exact = majorCities().find((c) => c.name.toLowerCase() === cityName && (!st || c.st === st));
    if (exact) return exact;
  }
  const pt = listingPoint(listing);
  if (!pt) return null;
  let best = null, bestD = Infinity;
  for (const c of majorCities()) {
    const d = geo.milesBetween(pt, c);
    const max = Math.max(c.radius || 15, 20);
    if (d <= max && d < bestD) { best = c; bestD = d; }
  }
  return best;
}

function publicName(user) {
  const raw = String((user && user.name) || '');
  if (/@|https?:\/\/|www\.|\d{3}[\s.-]?\d{3}[\s.-]?\d{4}/i.test(raw)) return 'A neighbor';
  return displayName(user);
}

function slotList(data, slug) {
  const row = data.cities[slug] || { eligible: [] };
  if (!Array.isArray(row.eligible)) row.eligible = [];
  return row;
}

function recordListing(listing) {
  const city = cityForListing(listing);
  if (!city || !listing || !listing.userId) return { city: null, eligible: false, ask: false };
  const data = read();
  const row = slotList(data, city.slug);
  const existing = row.eligible.find((e) => e.userId === listing.userId);
  if (existing) {
    data.cities[city.slug] = row;
    persist(data);
    return { city, eligible: true, ask: !existing.optedIn && !existing.declined, rank: row.eligible.indexOf(existing) + 1, optedIn: Boolean(existing.optedIn) };
  }
  if (row.eligible.length >= CAP) {
    data.cities[city.slug] = row;
    persist(data);
    return { city, eligible: false, ask: false, full: true };
  }
  row.eligible.push({
    userId: listing.userId,
    listingId: listing.id,
    firstListedAt: listing.postedAt || now(),
    optedIn: false,
    declined: false,
  });
  data.cities[city.slug] = row;
  persist(data);
  return { city, eligible: true, ask: true, rank: row.eligible.length, optedIn: false };
}

function backfill(listings) {
  const sorted = [...(listings || [])]
    .filter((l) => l && l.userId && !l.removed && l.source !== 'demo')
    .sort((a, b) => new Date(a.postedAt || 0) - new Date(b.postedAt || 0));
  for (const l of sorted) recordListing(l);
}

function setOptIn({ user, slug, optIn }) {
  if (!user) throw fail(401, 'Log in first.');
  const city = majorCity(slug);
  if (!city) throw fail(404, 'That city does not have a founders list.');
  const data = read();
  const row = slotList(data, city.slug);
  const slot = row.eligible.find((e) => e.userId === user.id);
  if (!slot) throw fail(403, 'Founder spots go to the first 100 people who list a free item in this city.');
  slot.optedIn = Boolean(optIn);
  slot.declined = !optIn;
  slot.optedInAt = optIn ? now() : undefined;
  if (!optIn) delete slot.optedInAt;
  data.cities[city.slug] = row;
  persist(data);
  return { ok: true, optedIn: slot.optedIn, city: { slug: city.slug, name: city.name, st: city.st } };
}

function canOptIn(userId, slug) {
  if (!userId) return false;
  const city = majorCity(slug);
  if (!city) return false;
  const data = read();
  const slot = ((data.cities[city.slug] || {}).eligible || []).find((e) => e.userId === userId);
  return Boolean(slot && !slot.optedIn);
}

function pendingAsk(userId) {
  if (!userId) return null;
  const data = read();
  for (const city of majorCities()) {
    const row = data.cities[city.slug];
    if (!row) continue;
    const slot = (row.eligible || []).find((e) => e.userId === userId);
    if (slot && !slot.optedIn && !slot.declined) {
      return { slug: city.slug, name: city.name, st: city.st, question: ASK };
    }
  }
  return null;
}

function isPublicFounder(userId, slug) {
  if (!userId) return false;
  const data = read();
  if (slug) {
    const row = data.cities[slug];
    return Boolean(row && (row.eligible || []).some((e) => e.userId === userId && e.optedIn));
  }
  return Object.values(data.cities).some((row) => (row.eligible || []).some((e) => e.userId === userId && e.optedIn));
}

function founderCities(userId) {
  if (!userId) return [];
  const data = read();
  return majorCities()
    .filter((c) => ((data.cities[c.slug] || {}).eligible || []).some((e) => e.userId === userId && e.optedIn))
    .map((c) => ({ slug: c.slug, name: c.name, st: c.st }));
}

function publicList(slug, users) {
  const city = majorCity(slug);
  if (!city) return null;
  const data = read();
  const row = slotList(data, city.slug);
  const byId = Object.fromEntries((users || []).map((u) => [u.id, u]));
  const founders = [];
  row.eligible.forEach((slot, i) => {
    if (!slot.optedIn) return;
    const u = byId[slot.userId];
    if (!u) return;
    founders.push({
      rank: i + 1,
      name: publicName(u),
      profileId: u.id,
    });
  });
  const openSpots = Math.max(0, CAP - row.eligible.length);
  return {
    city: { slug: city.slug, name: city.name, st: city.st, zip: city.zip },
    cap: CAP,
    founders,
    openSpots,
    invitation: founders.length === 0,
    question: ASK,
  };
}

function hub(users) {
  return majorCities().map((c) => {
    const list = publicList(c.slug, users);
    return {
      slug: c.slug,
      name: c.name,
      st: c.st,
      names: (list.founders || []).map((f) => f.name),
    };
  });
}

function badgeForListing(listing, userId) {
  const city = cityForListing(listing);
  if (!city) return isPublicFounder(userId);
  return isPublicFounder(userId, city.slug) || isPublicFounder(userId);
}

module.exports = {
  CAP, ASK, isMajor, majorCity, majorCities, cityForListing, publicName,
  recordListing, backfill, setOptIn, pendingAsk, canOptIn, isPublicFounder, founderCities,
  publicList, hub, badgeForListing,
};
