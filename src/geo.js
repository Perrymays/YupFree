// Offline location lookup: US ZIP codes (GeoNames, CC BY 4.0) and US area codes.
const path = require('path');
const { isItemWord } = require('./spell');
const zips = require(path.join(__dirname, '..', 'data', 'zips.json'));
const areaCodes = require(path.join(__dirname, '..', 'data', 'areacodes.json'));

// The area-code dataset averages the coordinates of every city in a code, which can
// drift for big metros. These overrides pin well-known codes to the metro center.
const AREA_OVERRIDES = {
  '212': [40.7128, -74.006, 'New York', 'NY'], '646': [40.7128, -74.006, 'New York', 'NY'],
  '718': [40.6782, -73.9442, 'Brooklyn/Queens', 'NY'], '312': [41.8781, -87.6298, 'Chicago', 'IL'],
  '773': [41.8781, -87.6298, 'Chicago', 'IL'], '872': [41.8781, -87.6298, 'Chicago', 'IL'],
  '213': [34.0522, -118.2437, 'Los Angeles', 'CA'], '323': [34.0522, -118.2437, 'Los Angeles', 'CA'],
  '310': [34.0195, -118.4912, 'Santa Monica', 'CA'], '415': [37.7749, -122.4194, 'San Francisco', 'CA'],
  '408': [37.3382, -121.8863, 'San Jose', 'CA'], '206': [47.6062, -122.3321, 'Seattle', 'WA'],
  '503': [45.5152, -122.6784, 'Portland', 'OR'], '214': [32.7767, -96.797, 'Dallas', 'TX'],
  '469': [32.7767, -96.797, 'Dallas', 'TX'], '713': [29.7604, -95.3698, 'Houston', 'TX'],
  '512': [30.2672, -97.7431, 'Austin', 'TX'], '210': [29.4241, -98.4936, 'San Antonio', 'TX'],
  '305': [25.7617, -80.1918, 'Miami', 'FL'], '407': [28.5383, -81.3792, 'Orlando', 'FL'],
  '404': [33.749, -84.388, 'Atlanta', 'GA'], '617': [42.3601, -71.0589, 'Boston', 'MA'],
  '202': [38.9072, -77.0369, 'Washington', 'DC'], '215': [39.9526, -75.1652, 'Philadelphia', 'PA'],
  '303': [39.7392, -104.9903, 'Denver', 'CO'], '602': [33.4484, -112.074, 'Phoenix', 'AZ'],
  '612': [44.9778, -93.265, 'Minneapolis', 'MN'], '615': [36.1627, -86.7816, 'Nashville', 'TN'],
  '702': [36.1699, -115.1398, 'Las Vegas', 'NV'], '313': [42.3314, -83.0458, 'Detroit', 'MI'],
  '314': [38.627, -90.1994, 'St. Louis', 'MO'], '816': [39.0997, -94.5786, 'Kansas City', 'MO'],
};

function stateAbbr(name) {
  const m = { Alabama:'AL',Alaska:'AK',Arizona:'AZ',Arkansas:'AR',California:'CA',Colorado:'CO',Connecticut:'CT',Delaware:'DE','District of Columbia':'DC',Florida:'FL',Georgia:'GA',Hawaii:'HI',Idaho:'ID',Illinois:'IL',Indiana:'IN',Iowa:'IA',Kansas:'KS',Kentucky:'KY',Louisiana:'LA',Maine:'ME',Maryland:'MD',Massachusetts:'MA',Michigan:'MI',Minnesota:'MN',Mississippi:'MS',Missouri:'MO',Montana:'MT',Nebraska:'NE',Nevada:'NV','New Hampshire':'NH','New Jersey':'NJ','New Mexico':'NM','New York':'NY','North Carolina':'NC','North Dakota':'ND',Ohio:'OH',Oklahoma:'OK',Oregon:'OR',Pennsylvania:'PA','Rhode Island':'RI','South Carolina':'SC','South Dakota':'SD',Tennessee:'TN',Texas:'TX',Utah:'UT',Vermont:'VT',Virginia:'VA',Washington:'WA','West Virginia':'WV',Wisconsin:'WI',Wyoming:'WY' };
  return m[name] || name;
}

// ---- City index, built once from the same offline ZIP dataset ----
const STATE_NAMES = (() => { const out = {}; for (const n of ['Alabama','Alaska','Arizona','Arkansas','California','Colorado','Connecticut','Delaware','District of Columbia','Florida','Georgia','Hawaii','Idaho','Illinois','Indiana','Iowa','Kansas','Kentucky','Louisiana','Maine','Maryland','Massachusetts','Michigan','Minnesota','Mississippi','Missouri','Montana','Nebraska','Nevada','New Hampshire','New Jersey','New Mexico','New York','North Carolina','North Dakota','Ohio','Oklahoma','Oregon','Pennsylvania','Rhode Island','South Carolina','South Dakota','Tennessee','Texas','Utah','Vermont','Virginia','Washington','West Virginia','Wisconsin','Wyoming']) out[n.toLowerCase()] = stateAbbr(n); return out; })();
const normName = (s) => String(s || '').toLowerCase().replace(/\bsaint\b/g, 'st').replace(/\bst\.(?=\s|$)/g, 'st').replace(/\bmt\.(?=\s|$)/g, 'mt').replace(/\bft\.?(?=\s)/g, 'fort').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
let cityIdx = null, zipKeys = null;
function cities() {
  if (cityIdx) return cityIdx;
  const m = new Map();
  for (const [z, [lat, lon, city, st]] of Object.entries(zips)) {
    const k = `${normName(city)}|${st}`;
    let c = m.get(k); if (!c) m.set(k, c = { city, st, key: k, name: normName(city), pts: [] });
    c.pts.push([lat, lon, z]);
  }
  cityIdx = [...m.values()].map((c) => {
    const lat = c.pts.reduce((a, p) => a + p[0], 0) / c.pts.length, lon = c.pts.reduce((a, p) => a + p[1], 0) / c.pts.length;
    let best = c.pts[0], bd = Infinity; for (const p of c.pts) { const d = (p[0] - lat) ** 2 + (p[1] - lon) ** 2; if (d < bd) { bd = d; best = p; } }
    return { city: c.city, st: c.st, key: c.key, name: c.name, lat: Math.round(lat * 10000) / 10000, lon: Math.round(lon * 10000) / 10000, zip: best[2], n: c.pts.length };
  }).sort((a, b) => b.n - a.n || a.city.localeCompare(b.city));
  return cityIdx;
}
function zipList() { return zipKeys || (zipKeys = Object.keys(zips).sort()); }

/** Parse "Denver, CO", "denver co", "Denver, Colorado", "Denver" into a city record (or null). */
function findCity(text) {
  const t = String(text || '').trim().replace(/\s+/g, ' ');
  if (!t || t.length > 80) return null;
  let cityPart = t, st = '';
  const comma = t.split(',').map((x) => x.trim()).filter(Boolean);
  if (comma.length >= 2) { cityPart = comma[0]; st = comma[comma.length - 1].replace(/\s+\d{5}(-\d{4})?$/, ''); }
  else {
    const words = t.split(' ');
    for (const take of [2, 1]) { // trailing "CO" or "North Carolina"
      if (words.length <= take) continue;
      const tail = words.slice(-take).join(' ').toLowerCase().replace(/\./g, '');
      const abbr = STATE_NAMES[tail] || (take === 1 && /^[a-z]{2}$/.test(tail) && Object.values(STATE_NAMES).includes(tail.toUpperCase()) ? tail.toUpperCase() : '');
      if (abbr) { st = abbr; cityPart = words.slice(0, -take).join(' '); break; }
    }
  }
  let stAbbr = '';
  if (st) {
    const s = st.toLowerCase().replace(/\./g, '');
    stAbbr = STATE_NAMES[s] || (/^[a-z]{2}$/.test(s) ? s.toUpperCase() : '');
    if (!stAbbr) return null;
  }
  const n = normName(cityPart); if (!n) return null;
  const all = cities();
  const hits = all.filter((c) => c.name === n && (!stAbbr || c.st === stAbbr));
  return hits[0] ? { ...hits[0], bare: !stAbbr } : null; // index is sorted by ZIP count, so a bare "Springfield" gets the biggest one
}

/** Resolve a 5-digit ZIP, 3-digit area code, or "City, ST" to { lat, lon, label, kind, code }. */
function resolveLocation(raw) {
  const text = String(raw || '').trim();
  const q = text.replace(/[^0-9]/g, '');
  if (/[a-z]/i.test(text)) {
    const c = findCity(text);
    if (!c) return null;
    // A lone word with no state that is also an everyday item name ("couch", "dresser") is almost
    // certainly an item typed into the place box, not the tiny town of Couch, MO. Real small towns still
    // work as "Couch, MO"; bigger places (3+ ZIPs) work bare.
    if (c.bare && c.n < 3 && !/[\s,]/.test(text) && isItemWord(text)) return null;
    return { lat: c.lat, lon: c.lon, kind: 'city', code: c.zip, zip: c.zip, label: `${c.city}, ${c.st}` };
  }
  if (q.length === 5 || (q.length === 9 && /^\d{5}[- ]?\d{4}$/.test(text))) {
    const z = q.slice(0, 5);
    if (zips[z]) {
      const [lat, lon, city, st] = zips[z];
      return { lat, lon, kind: 'zip', code: z, zip: z, label: `${city}, ${st} ${z}` };
    }
  }
  if (q.length === 3) {
    const hit = AREA_OVERRIDES[q] || areaCodes[q];
    if (hit) {
      const [lat, lon, city, st] = hit;
      return { lat, lon, kind: 'areacode', code: q, label: `Area code ${q} (around ${city}, ${stateAbbr(st)})` };
    }
  }
  return null;
}

/** Autocomplete: up to `limit` suggestions for a partial city, "city, st" or ZIP prefix. */
function suggest(raw, limit = 8) {
  const text = String(raw || '').trim().replace(/\s+/g, ' ');
  if (text.length < 2 || text.length > 60) return [];
  if (/^\d+$/.test(text)) {
    if (text.length > 5) return [];
    const out = [];
    for (const z of zipList()) { if (z.startsWith(text)) { const [, , city, st] = zips[z]; out.push({ value: z, label: `${z} · ${city}, ${st}` }); if (out.length >= limit) break; } }
    return out;
  }
  let cityPart = text, stPart = '';
  const ci = text.indexOf(',');
  if (ci >= 0) { cityPart = text.slice(0, ci); stPart = text.slice(ci + 1).trim().toLowerCase().replace(/\./g, ''); }
  const n = normName(cityPart); if (!n) return [];
  const stFilter = (c) => {
    if (!stPart) return true;
    return c.st.toLowerCase().startsWith(stPart) || Object.entries(STATE_NAMES).some(([name, ab]) => ab === c.st && name.startsWith(stPart));
  };
  const all = cities(), out = [];
  for (const c of all) { if (c.name === n && stFilter(c)) out.push(c); }
  for (const c of all) { if (out.length >= limit) break; if (c.name !== n && c.name.startsWith(n) && stFilter(c)) out.push(c); }
  return out.slice(0, limit).map((c) => ({ value: `${c.city}, ${c.st}`, label: `${c.city}, ${c.st}` }));
}

/** ZIPs whose GeoNames city name matches (any of `names`) in state `st`, nearest to (lat, lon) first. */
function cityZips(names, st, lat, lon, limit = 12) {
  const want = new Set([].concat(names).map(normName));
  const out = [];
  for (const [z, [la, lo, city, s]] of Object.entries(zips)) if (s === st && want.has(normName(city))) out.push([z, (la - lat) ** 2 + (lo - lon) ** 2]);
  return { total: out.length, zips: out.sort((a, b) => a[1] - b[1]).slice(0, limit).map((x) => x[0]) };
}
/** Biggest places (by ZIP count) within `miles` of a point, excluding `skipKey` names. */
function placesNear(lat, lon, miles, skip = [], limit = 4, minZips = 6) {
  const sk = new Set(skip.map(normName));
  return cities().filter((c) => c.n >= minZips && !sk.has(c.name) && milesBetween({ lat, lon }, c) <= miles)
    .sort((a, b) => b.n - a.n).slice(0, limit).map((c) => ({ city: c.city, st: c.st }));
}
function stateName(abbr) { return Object.keys(STATE_NAMES).map((k) => [k, STATE_NAMES[k]]).filter(([, a]) => a === abbr).map(([k]) => k.replace(/\b\w/g, (m) => m.toUpperCase()).replace(' Of ', ' of '))[0] || abbr; }

function milesBetween(a, b) {
  const R = 3958.8, toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat), dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Nearest ZIP to a browser geolocation point. Offline, no external calls. */
function nearestZip(lat, lon) {
  const la = Number(lat), lo = Number(lon);
  if (!Number.isFinite(la) || !Number.isFinite(lo) || la < 17 || la > 72 || lo < -180 || lo > -65) return null;
  let best = null, bd = Infinity;
  for (const [z, [zlat, zlon, city, st]] of Object.entries(zips)) {
    const d = (zlat - la) ** 2 + (zlon - lo) ** 2;
    if (d < bd) { bd = d; best = { zip: z, city, st, lat: zlat, lon: zlon, label: `${city}, ${st}` }; }
  }
  return best;
}

module.exports = { resolveLocation, milesBetween, suggest, cityZips, placesNear, stateName, nearestZip };
