// Builds data/census-places-50k.json: every US incorporated place with 50,000+ residents in the
// U.S. Census Bureau Vintage 2024 population estimates (SUMLEV 162), with its internal point and land
// area from the 2024 Census Gazetteer, and a representative ZIP from the bundled ZIP table.
// Inputs (downloaded once, kept in data/sources/ but not shipped):
//   https://www2.census.gov/programs-surveys/popest/datasets/2020-2024/cities/totals/sub-est2024.csv
//   https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2024_Gazetteer/2024_Gaz_place_national.zip
const fs = require('fs'), path = require('path');
const D = path.join(__dirname, '..', 'data');
const csv = fs.readFileSync(path.join(D, 'sources', 'sub-est2024.csv'), 'latin1').trim().split(/\r?\n/);
const hdr = csv[0].split(',');
const parse = (line) => { const out = []; let cur = '', q = false; for (const ch of line) { if (ch === '"') q = !q; else if (ch === ',' && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return Object.fromEntries(hdr.map((h, i) => [h, out[i]])); };
const gaz = new Map();
for (const line of fs.readFileSync(path.join(D, 'sources', '2024_Gaz_place_national.txt'), 'utf8').trim().split(/\r?\n/).slice(1)) {
  const f = line.split('\t').map((s) => s.trim());
  gaz.set(f[1], { usps: f[0], lat: Number(f[10]), lon: Number(f[11]), sqmi: Number(f[8]) });
}
const zips = JSON.parse(fs.readFileSync(path.join(D, 'zips.json'), 'utf8'));
const SPECIAL = {
  'Nashville-Davidson metropolitan government (balance)': 'Nashville', 'Louisville/Jefferson County metro government (balance)': 'Louisville',
  'Athens-Clarke County unified government (balance)': 'Athens', 'Augusta-Richmond County consolidated government (balance)': 'Augusta',
  'Indianapolis city (balance)': 'Indianapolis', 'Lexington-Fayette urban county': 'Lexington', 'Boise City city': 'Boise',
  'San Buenaventura (Ventura) city': 'Ventura', 'Macon-Bibb County': 'Macon', 'Urban Honolulu CDP': 'Honolulu',
};
const clean = (n) => SPECIAL[n] || n.replace(/ \(balance\)$/, '').replace(/ (city|town|village|borough|municipality|city and borough|urban county|consolidated government|unified government|metropolitan government|metro government|County)$/i, '').trim();
const norm = (s) => s.toLowerCase().replace(/^st\.? /, 'saint ').replace(/^ft\.? /, 'fort ').replace(/[^a-z]/g, '');
const d2 = (a, b, c, d) => (a - c) ** 2 + ((b - d) * Math.cos(a * Math.PI / 180)) ** 2;
const out = [];
for (const line of csv.slice(1)) {
  const r = parse(line);
  if (r.SUMLEV !== '162' || Number(r.POPESTIMATE2024) < 50000) continue;
  const g = gaz.get(r.STATE + r.PLACE);
  if (!g) { console.warn('no gazetteer point for', r.NAME, r.STNAME); continue; }
  const name = clean(r.NAME), st = g.usps;
  let best = null, bestNamed = null;
  for (const [z, [la, lo, city, s]] of Object.entries(zips)) {
    if (s !== st) continue;
    const dd = d2(g.lat, g.lon, la, lo);
    if (!best || dd < best[1]) best = [z, dd];
    if (norm(city) === norm(name) && (!bestNamed || dd < bestNamed[1])) bestNamed = [z, dd];
  }
  const pick = bestNamed && bestNamed[1] < 0.1 ? bestNamed : best; // ~15-20 miles
  out.push({ geoid: r.STATE + r.PLACE, name, census: r.NAME, st, pop: Number(r.POPESTIMATE2024), lat: g.lat, lon: g.lon, sqmi: g.sqmi, zip: pick ? pick[0] : null, zipNamed: Boolean(pick && pick === bestNamed) });
}
out.sort((a, b) => b.pop - a.pop);
fs.writeFileSync(path.join(D, 'census-places-50k.json'), JSON.stringify({ source: 'U.S. Census Bureau, Vintage 2024 population estimates (SUB-EST2024) and 2024 Gazetteer', vintage: 2024, places: out }));
console.log(out.length, 'places;', out.filter((p) => !p.zipNamed).length, 'without a same-name ZIP');
