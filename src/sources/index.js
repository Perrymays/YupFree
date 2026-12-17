// Pluggable source-adapter registry.
// Each adapter: { id, name, kind: 'demo'|'native'|'api'|'deeplink', legalBasis, enabled(),
//   fetch()  -> all listings (small local sources, filtered by our search engine), or
//   search({lat, lon, radiusMiles, query, terms}) -> listings (remote APIs that filter server-side), or
//   links({query, zip, radius}) -> [{name,url}] (deep links only) }
// To add a source: create a file here, export the shape above, and add it to ADAPTERS.
// RULE: only add an adapter that fetches data if the source's terms or a written
// agreement allow it (official API, RSS/feed license, or partnership).
// The fictional demo/sample catalog is off unless DEMO_DATA=on (never in production).
const ADAPTERS = [require('./community'), require('./trashnothing'), require('./deeplinks')];
if (process.env.DEMO_DATA === 'on') ADAPTERS.unshift(require('./demo'));
module.exports = {
  all: () => ADAPTERS,
  data: () => ADAPTERS.filter((a) => a.kind !== 'deeplink' && a.enabled()),
  deeplinks: () => ADAPTERS.find((a) => a.id === 'deeplinks'),
  community: () => ADAPTERS.find((a) => a.id === 'community'),
  trashnothing: () => ADAPTERS.find((a) => a.id === 'trashnothing'),
};
