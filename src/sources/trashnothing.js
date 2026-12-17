// Trash Nothing official REST API adapter (https://trashnothing.com/developer).
// Register an app at https://trashnothing.com/app/developer to get an API key, then set
// TRASHNOTHING_API_KEY. Used under Trash Nothing's API terms: link every listing back to
// its post url, attribute it, and stay within rate limits (500 search requests/day, 5,000 total).
//
// Strategy: we call GET /posts (area listing), not /posts/search, then filter locally.
// One cached area fetch serves every keyword, empty search, and the 5-minute alert job
// for that place. We never log or throw the API key.
const path = require('path');
const fs = require('fs');
const BASE = 'https://trashnothing.com/api/v1.4';
const CACHE_TTL_MS = Number(process.env.TN_CACHE_TTL_MS) || 15 * 60 * 1000; // 15 minutes
const DAILY_LIMIT = 500;
const TOTAL_LIMIT = 5000;
const SAFETY_MARGIN = 20;
const MEM = new Map(); // key -> { at, listings }
let usage = { day: '', count: 0, total: 0 };
let usageLoaded = false;

function dataDir() { return process.env.DATA_DIR || path.join(__dirname, '..', '..', 'data'); }
function usagePath() { return path.join(dataDir(), 'tn-usage.json'); }
function cachePath() { return path.join(dataDir(), 'tn-cache.json'); }

function todayUTC() { return new Date().toISOString().slice(0, 10); }

function loadUsage() {
  if (usageLoaded) return usage;
  usageLoaded = true;
  try { usage = { day: '', count: 0, total: 0, ...JSON.parse(fs.readFileSync(usagePath(), 'utf8')) }; } catch {}
  if (usage.day !== todayUTC()) { usage = { day: todayUTC(), count: 0, total: usage.total || 0 }; }
  return usage;
}
function saveUsage() {
  try { fs.mkdirSync(dataDir(), { recursive: true }); fs.writeFileSync(usagePath(), JSON.stringify(usage)); } catch {}
}
function loadDiskCache() {
  try {
    const all = JSON.parse(fs.readFileSync(cachePath(), 'utf8'));
    const now = Date.now();
    for (const [k, v] of Object.entries(all || {})) {
      if (v && now - v.at < CACHE_TTL_MS * 4) { MEM.set(k, v); observe(v.listings); } // keep up to 4x TTL on disk for 429 fallback
    }
  } catch {}
}
let diskLoaded = false;
function ensureDisk() { if (!diskLoaded) { diskLoaded = true; loadDiskCache(); loadUsage(); } }
function saveDiskCache() {
  try {
    fs.mkdirSync(dataDir(), { recursive: true });
    const out = {};
    const now = Date.now();
    for (const [k, v] of MEM) if (now - v.at < CACHE_TTL_MS * 4) out[k] = v;
    fs.writeFileSync(cachePath(), JSON.stringify(out));
  } catch {}
}

// Feed listings we already fetched into the page quality gate (src/gate.js). This makes no API call.
function observe(listings) { try { require('../gate').observeTrashNothing(listings); } catch {} }

function cacheKey(lat, lon, radiusMiles) {
  // ~0.7 mi buckets so nearby ZIPs share a fetch
  return `${Number(lat).toFixed(2)}|${Number(lon).toFixed(2)}|${Math.round(Number(radiusMiles) || 10)}`;
}

function canRequest() {
  const u = loadUsage();
  if (u.day !== todayUTC()) { usage = { day: todayUTC(), count: 0, total: u.total || 0 }; }
  return usage.count < DAILY_LIMIT - SAFETY_MARGIN && usage.total < TOTAL_LIMIT - SAFETY_MARGIN;
}
function recordRequest() {
  const u = loadUsage();
  if (u.day !== todayUTC()) { usage = { day: todayUTC(), count: 0, total: u.total || 0 }; }
  usage.count += 1; usage.total += 1; saveUsage();
}

// Guess a YupFree category from the post text so the category filter and
// searches like "furniture" (which demo listings match via their category) still work.
const CATEGORY_WORDS = {
  Furniture: 'furniture sofa couch loveseat sectional futon armchair recliner chair chairs stool ottoman bench table desk dresser wardrobe armoire cabinet nightstand bookshelf bookcase shelf shelves bed mattress headboard dining drawers',
  Kitchen: 'kitchen dishes plates bowls mugs cups glasses silverware pots pans cookware utensils bakeware blender toaster kettle coffeemaker microwave',
  Appliances: 'refrigerator fridge freezer washer dryer dishwasher oven stove vacuum humidifier dehumidifier heater conditioner',
  'Kids & Baby': 'baby infant crib stroller highchair playpen toys toy doll lego kids children',
  'Books & Media': 'book books novel textbook magazines records vinyl dvd',
  'Garden & Plants': 'plant plants planter succulents garden hose mower rake shovel wheelbarrow patio grill',
  'Sports & Outdoors': 'bicycle bike scooter skateboard helmet kayak tent camping fishing golf weights treadmill',
  Music: 'guitar piano keyboard violin drum drums amplifier instrument',
  Office: 'printer laptop computer monitor office',
  'Moving & Packing': 'boxes packing cardboard moving',
};
const CATEGORY_TERMS = Object.fromEntries(Object.entries(CATEGORY_WORDS).map(([cat, words]) => [cat, new Set(words.split(/\s+/))]));

function guessCategory(title, content) {
  const text = `${title} ${content}`.toLowerCase().replace(/[^a-z0-9\s]/g, ' ');
  const words = new Set(text.split(/\s+/).filter(Boolean));
  let best = 'Giveaway', bestN = 0;
  for (const [cat, terms] of Object.entries(CATEGORY_TERMS)) {
    let n = 0; for (const w of words) if (terms.has(w)) n++;
    if (n > bestN) { bestN = n; best = cat; }
  }
  return best;
}

function photoUrl(p) {
  const photos = p.photos || [];
  const first = photos[0] || {};
  const images = first.images || [];
  const mid = images.find((i) => i.width >= 200 && i.width <= 600) || images[images.length - 1];
  return mid?.url || first.url || first.thumbnail || '/img/boxes.jpg';
}

function available(p) {
  const o = p && p.outcome;
  return !o || o === 'null' || o === '';
}

function mapPost(p) {
  if (!p || !available(p) || p.latitude == null || p.longitude == null) return null;
  // Free items only: the API is asked for offer posts, and a wanted/admin post is dropped here as well.
  if (p.type && String(p.type).toLowerCase() !== 'offer') return null;
  const rawTitle = String(p.title || '').replace(/^(OFFER|WANTED):\s*/i, '').trim();
  if (!rawTitle) return null;
  const paren = rawTitle.match(/^(.*)\s+\(([^)]+)\)\s*$/);
  const title = rawTitle;
  const neighborhood = (paren ? paren[2] : '') || '';
  return {
    id: `tn-${p.post_id}`,
    title,
    description: String(p.content || '').trim(),
    category: guessCategory(rawTitle, p.content || ''),
    condition: 'See post',
    image: photoUrl(p),
    neighborhood,
    lat: p.latitude,
    lon: p.longitude,
    postedAt: p.date,
    url: (/^https?:\/\//i.test(p.url || '') ? p.url : '') || (p.post_id ? `https://trashnothing.com/post/${p.post_id}` : ''),
    source: 'trashnothing',
    type: 'offer',
    attribution: 'via Trash Nothing',
    sample: false,
  };
}

function buildUrl({ lat, lon, radiusMiles, page = 1 }) {
  const meters = Math.min(80500, Math.max(1, Math.round(Number(radiusMiles) * 1609.34)));
  const params = new URLSearchParams({
    types: 'offer',
    sources: 'trashnothing,open_archive_groups',
    latitude: String(lat),
    longitude: String(lon),
    radius: String(meters),
    per_page: '100',
    page: String(page),
    sort_by: 'distance',
    device_pixel_ratio: '2',
  });
  // Default outcomes (empty) already returns only still-available posts.
  return `${BASE}/posts?${params}`;
}

async function fetchArea({ lat, lon, radiusMiles }) {
  const key = process.env.TRASHNOTHING_API_KEY;
  if (!key) return [];
  const url = buildUrl({ lat, lon, radiusMiles });
  const withKey = url + '&api_key=' + encodeURIComponent(key);
  const r = await fetch(withKey, { signal: AbortSignal.timeout(10000), headers: { accept: 'application/json' } });
  if (r.status === 429) {
    const err = new Error('Trash Nothing API rate limit reached');
    err.status = 429;
    throw err;
  }
  if (!r.ok) {
    const err = new Error(`Trash Nothing API ${r.status}`);
    err.status = r.status;
    throw err;
  }
  const j = await r.json();
  return (j.posts || []).map(mapPost).filter(Boolean);
}

async function listingsFor({ lat, lon, radiusMiles }) {
  ensureDisk();
  const k = cacheKey(lat, lon, radiusMiles);
  const hit = MEM.get(k);
  const now = Date.now();
  if (hit && now - hit.at < CACHE_TTL_MS) return hit.listings;

  if (!canRequest()) {
    if (hit) return hit.listings; // serve stale rather than burn the quota
    const err = new Error('Trash Nothing daily request budget reached; showing other results for now');
    err.status = 429;
    throw err;
  }

  try {
    recordRequest();
    const listings = await fetchArea({ lat, lon, radiusMiles });
    MEM.set(k, { at: Date.now(), listings });
    observe(listings);
    saveDiskCache();
    return listings;
  } catch (e) {
    if (hit) return hit.listings; // stale cache on 429 or outage
    throw e;
  }
}

module.exports = {
  id: 'trashnothing', name: 'Trash Nothing (official API)', kind: 'api',
  legalBasis: 'Official public developer API with an API key, used under Trash Nothing\'s API terms, with attribution and a link back to each post.',
  enabled: () => Boolean(process.env.TRASHNOTHING_API_KEY),
  CACHE_TTL_MS,
  cacheKey, mapPost, guessCategory, buildUrl, available,
  async search({ lat, lon, radiusMiles }) {
    return listingsFor({ lat, lon, radiusMiles });
  },
  resetForTests() {
    MEM.clear();
    usage = { day: todayUTC(), count: 0, total: 0 };
    usageLoaded = true;
    diskLoaded = true;
  },
  ageCacheForTests() { for (const v of MEM.values()) v.at = 0; },
  usageState() { return { ...loadUsage() }; },
};
