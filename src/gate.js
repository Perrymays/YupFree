// Quality gate for the hidden-until-ready pages (expansion city pages, category-by-city pages, moving pages).
// A page is indexable only when it has real listings or checked local facts:
//   - at least MIN_LISTINGS real free listings (YupFree community posts or Trash Nothing posts) inside the page's
//     radius, posted in the last WINDOW_DAYS days (category pages: listings that match the category), or
//   - officially sourced local rules (src/metros-verified.js or the hand-checked DFW pages).
// Zero extra Trash Nothing API calls: the index is filled passively from Trash Nothing results the site already
// fetched for real searches (observeTrashNothing), plus our own community listings read from disk. An optional,
// opt-in refresher (GATE_TN_DAILY > 0) may spend a small, capped share of the daily quota; it is OFF by default.
const fs = require('fs');
const path = require('path');
const { milesBetween } = require('./geo');

// Threshold history: 3 listings for every page until Dec 7, 2026. Now 2 for category pages and for cities under 100,000
// people, and 1 for cities of 100,000+ (their pages carry real local content: ZIP codes, nearest Craigslist area,
// donation options). A page that passes stays indexable for HOLD_DAYS so it does not flip in and out of the sitemap.
const MIN_LISTINGS = Number(process.env.GATE_MIN_LISTINGS) || 2;
const MIN_LISTINGS_BIG_CITY = Number(process.env.GATE_MIN_BIG_CITY) || 1;
const BIG_CITY_POP = 100000;
const HOLD_DAYS = 7;
const WINDOW_DAYS = 30;
const MAX_POINTS = 20000;
const RECOMPUTE_MS = 10 * 60 * 1000;
const dataDir = () => process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const file = () => path.join(dataDir(), 'gate-index.json');

// Category keywords (matched against title + category). Kept conservative: a listing counts only on a clear match.
const CATEGORIES = [
  { slug: 'couches', label: 'couches and sofas', short: 'Couches', q: 'couch', words: ['couch', 'sofa', 'loveseat', 'love seat', 'sectional', 'futon', 'recliner', 'settee'] },
  { slug: 'furniture', label: 'furniture', short: 'Furniture', q: 'furniture', words: ['furniture', 'couch', 'sofa', 'chair', 'table', 'dresser', 'desk', 'bookshelf', 'bookcase', 'cabinet', 'nightstand', 'bed frame', 'shelf', 'shelves', 'ottoman', 'armoire', 'futon', 'loveseat', 'sectional', 'recliner', 'credenza', 'hutch', 'bench'], cats: ['Furniture'] },
  { slug: 'dressers', label: 'dressers and chests of drawers', short: 'Dressers', q: 'dresser', words: ['dresser', 'chest of drawers', 'drawers', 'armoire', 'nightstand', 'night stand'] },
  { slug: 'desks', label: 'desks and office chairs', short: 'Desks', q: 'desk', words: ['desk', 'office chair', 'computer chair', 'filing cabinet', 'file cabinet'] },
  { slug: 'tables-and-chairs', label: 'tables and chairs', short: 'Tables and chairs', q: 'table', words: ['table', 'dining', 'chairs', 'chair', 'stools', 'stool', 'bench'] },
  { slug: 'beds', label: 'bed frames and headboards (no used mattresses)', short: 'Bed frames', q: 'bed frame', words: ['bed frame', 'headboard', 'bunk bed', 'bedframe', 'daybed', 'trundle', 'box spring'] },
  { slug: 'appliances', label: 'appliances', short: 'Appliances', q: 'appliance', words: ['appliance', 'washer', 'dryer', 'fridge', 'refrigerator', 'freezer', 'stove', 'oven', 'microwave', 'dishwasher', 'air conditioner', 'dehumidifier', 'range'], cats: ['Appliances'] },
  { slug: 'baby-items', label: 'baby and kids’ gear', short: 'Baby items', q: 'baby', words: ['baby', 'stroller', 'high chair', 'highchair', 'bassinet', 'pack n play', 'pack and play', 'playpen', 'toddler', 'infant', 'kids', 'toys', 'onesie', 'swing'], cats: ['Kids & Baby'] },
  { slug: 'tvs-and-electronics', label: 'TVs and electronics', short: 'TVs and electronics', q: 'tv', words: [' tv', 'tv ', 'television', 'monitor', 'speaker', 'printer', 'computer', 'laptop', 'stereo', 'electronics'] },
  { slug: 'bikes', label: 'bikes', short: 'Bikes', q: 'bike', words: ['bike', 'bicycle', 'tricycle', 'scooter'] },
  { slug: 'moving-boxes', label: 'moving boxes and packing supplies', short: 'Moving boxes', q: 'boxes', words: ['moving boxes', 'boxes', 'packing', 'bubble wrap', 'packing paper', 'totes'], cats: ['Moving & Packing'] },
  { slug: 'building-materials', label: 'building materials and lumber', short: 'Building materials', q: 'lumber', words: ['lumber', 'wood', 'plywood', 'tile', 'bricks', 'pavers', 'drywall', 'doors', 'windows', 'fence', 'building materials', 'pallets', 'flooring'] },
  { slug: 'garden-and-plants', label: 'plants and garden items', short: 'Plants and garden', q: 'plants', words: ['plant', 'plants', 'planter', 'pots', 'garden', 'seeds', 'succulent', 'cuttings', 'mulch', 'soil', 'lawn mower', 'hose'], cats: ['Garden & Plants'] },
  { slug: 'kitchen', label: 'kitchen items', short: 'Kitchen items', q: 'kitchen', words: ['kitchen', 'dishes', 'plates', 'pots and pans', 'pan', 'cookware', 'glasses', 'mugs', 'blender', 'toaster', 'coffee maker', 'utensils'], cats: ['Kitchen'] },
];
const CAT_BY_SLUG = Object.fromEntries(CATEGORIES.map((c) => [c.slug, c]));
function categoriesOf(l) {
  const text = ` ${String(l.title || '')} ${String(l.category || '')} `.toLowerCase();
  return CATEGORIES.filter((c) => (c.cats && c.cats.includes(l.category)) || c.words.some((w) => text.includes(w))).map((c) => c.slug);
}

// points: id -> [lat, lon, postedAtMs, catSlugs[], title, url]
let points = new Map();
let loaded = false, dirty = false;
const held = new Map(); // page key -> last time it passed on listings
function load() {
  if (loaded) return; loaded = true;
  try { const j = JSON.parse(fs.readFileSync(file(), 'utf8')); for (const [k, v] of Object.entries(j.points || {})) points.set(k, v); for (const [k, v] of Object.entries(j.held || {})) held.set(k, v); } catch {}
  prune();
}
function prune() {
  const cutoff = Date.now() - WINDOW_DAYS * 864e5;
  for (const [k, v] of points) if (!(v[2] >= cutoff)) points.delete(k);
  const hc = Date.now() - HOLD_DAYS * 864e5;
  for (const [k, v] of held) if (!(v >= hc)) held.delete(k);
  if (points.size > MAX_POINTS) points = new Map([...points.entries()].sort((a, b) => b[1][2] - a[1][2]).slice(0, MAX_POINTS));
}
function save() {
  if (!dirty) return; dirty = false;
  try { fs.mkdirSync(dataDir(), { recursive: true }); fs.writeFileSync(file(), JSON.stringify({ updatedAt: new Date().toISOString(), points: Object.fromEntries(points), held: Object.fromEntries(held) })); } catch {}
}
const ts = (s) => { const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(String(s)) ? s : `${s}Z`); return Number.isFinite(t) ? t : NaN; };

/** Record Trash Nothing listings the site already fetched (no API call is made here). */
function observeTrashNothing(listings) {
  load();
  const cutoff = Date.now() - WINDOW_DAYS * 864e5;
  for (const l of listings || []) {
    if (!l || l.lat == null || l.lon == null || !l.id) continue;
    const at = ts(l.postedAt);
    if (!(at >= cutoff)) continue;
    points.set(l.id, [Number(l.lat), Number(l.lon), at, categoriesOf(l), String(l.title || '').slice(0, 90), String(l.url || '')]);
    dirty = true;
  }
  if (dirty) { prune(); stale = true; }
}
function communityPoints() {
  try {
    const all = JSON.parse(fs.readFileSync(path.join(dataDir(), 'community-listings.json'), 'utf8'));
    const cutoff = Date.now() - WINDOW_DAYS * 864e5;
    return all.filter((l) => !l.removed && !l.pickedUpAt && l.status !== 'unavailable' && l.lat != null && ts(l.postedAt) >= cutoff)
      .map((l) => [l.id, [Number(l.lat), Number(l.lon), ts(l.postedAt), categoriesOf(l), String(l.title || '').slice(0, 90), `/search?loc=${encodeURIComponent(l.zip || '')}&q=${encodeURIComponent(String(l.title || '').split(' ').slice(0, 2).join(' '))}`, 'community']]);
  } catch { return []; }
}

/** Listings (newest first) near a point from the gate index + community posts. Never calls an API. */
function near({ lat, lon, radius, cat }) {
  load();
  const out = [];
  for (const [id, v] of [...communityPoints(), ...points.entries()]) {
    if (cat && !v[3].includes(cat)) continue;
    const d = milesBetween({ lat, lon }, { lat: v[0], lon: v[1] });
    if (d <= radius) out.push({ id, lat: v[0], lon: v[1], postedAt: new Date(v[2]).toISOString(), title: v[4], url: v[5], source: v[6] || 'trashnothing', distance: Math.round(d * 10) / 10 });
  }
  return out.sort((a, b) => (a.source === 'community' ? 0 : 1) - (b.source === 'community' ? 0 : 1) || Date.parse(b.postedAt) - Date.parse(a.postedAt));
}

// Gate results are cached and recomputed at most every RECOMPUTE_MS (or when new listings arrive).
let memo = new Map(), memoAt = 0, stale = true;
function count(key, args) {
  if (stale || Date.now() - memoAt > RECOMPUTE_MS) { memo = new Map(); memoAt = Date.now(); stale = false; }
  if (!memo.has(key)) memo.set(key, near(args).length);
  return memo.get(key);
}
/** { indexable, reason, listings } for a page. `facts` = page has officially sourced local rules. `min` = listings needed. */
function check({ key, lat, lon, radius, cat = null, facts = false, min = MIN_LISTINGS }) {
  load();
  const n = count(key, { lat, lon, radius, cat });
  if (n >= min) {
    const prev = held.get(key) || 0;
    if (Date.now() - prev > 6 * 36e5) { held.set(key, Date.now()); dirty = true; }
    return { indexable: true, reason: 'listings', listings: n };
  }
  if (facts) return { indexable: true, reason: 'facts', listings: n };
  const h = held.get(key);
  if (h && Date.now() - h < HOLD_DAYS * 864e5) return { indexable: true, reason: 'held', listings: n };
  return { indexable: false, reason: 'waiting', listings: n };
}
function invalidate() { stale = true; }
function stats() { load(); return { points: points.size, community: communityPoints().length, minListings: MIN_LISTINGS, minListingsBigCity: MIN_LISTINGS_BIG_CITY, holdDays: HOLD_DAYS, held: held.size, windowDays: WINDOW_DAYS }; }

setInterval(save, 60000).unref();
process.on('exit', save);

module.exports = { CATEGORIES, CAT_BY_SLUG, categoriesOf, observeTrashNothing, near, check, invalidate, stats, save, MIN_LISTINGS, MIN_LISTINGS_BIG_CITY, BIG_CITY_POP, WINDOW_DAYS, _reset: () => { points = new Map(); held.clear(); loaded = true; stale = true; } };
