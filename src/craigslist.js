// Maps a lat/lon to the nearest Craigslist regional site (subdomain).
// Offline: data/craigslist-areas.json is built by scripts/build-cl-areas.js. We never contact Craigslist here.
const path = require('path');
const { milesBetween } = require('./geo');
let areas;
function load() { return areas || (areas = require(path.join(__dirname, '..', 'data', 'craigslist-areas.json'))); }

/** Nearest regional sites sorted by distance: [{ sub, city, st, miles }] */
function nearestAreas(lat, lon, n = 3) {
  return Object.entries(load())
    .map(([sub, [la, lo, city, st]]) => ({ sub, city, st, miles: milesBetween({ lat, lon }, { lat: la, lon: lo }) }))
    .sort((a, b) => a.miles - b.miles).slice(0, n);
}
module.exports = { nearestAreas };
