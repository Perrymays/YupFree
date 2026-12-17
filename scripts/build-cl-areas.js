// Builds data/craigslist-areas.json (subdomain -> lat/lon) from scripts/cl-areas-table.txt
// using the offline GeoNames ZIP dataset. Offline only: this never contacts Craigslist.
// Subdomain list source: public list of Craigslist US regional sites (gist by natebass).
const fs = require('fs'), path = require('path');
const zips = require('../data/zips.json');
const rows = fs.readFileSync(path.join(__dirname, 'cl-areas-table.txt'), 'utf8').trim().split('\n');
const byCity = new Map();
for (const [z, v] of Object.entries(zips)) {
  const k = `${v[2].toLowerCase()}|${v[3]}`;
  (byCity.get(k) || byCity.set(k, []).get(k)).push([v[0], v[1]]);
}
const MANUAL = {};
const out = {}, miss = [];
for (const r of rows) {
  const [sub, city, st] = r.split('|');
  const pts = byCity.get(`${city.toLowerCase()}|${st}`);
  if (!pts && !MANUAL[sub]) { miss.push(r); continue; }
  const lat = pts ? pts.reduce((a, p) => a + p[0], 0) / pts.length : MANUAL[sub][0];
  const lon = pts ? pts.reduce((a, p) => a + p[1], 0) / pts.length : MANUAL[sub][1];
  out[sub] = [Math.round(lat * 1000) / 1000, Math.round(lon * 1000) / 1000, city, st];
}
fs.writeFileSync(path.join(__dirname, '..', 'data', 'craigslist-areas.json'), JSON.stringify(out));
console.log('areas:', Object.keys(out).length, 'missing:', miss);
