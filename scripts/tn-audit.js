// Audit what Trash Nothing's API returns for a place: how many posts are offer vs wanted/admin, and how many
// our free-only filter would drop. Uses TRASHNOTHING_API_KEY from the environment and never prints it.
// Usage: node scripts/tn-audit.js "Chicago, IL" [radiusMiles] [types=offer]    (costs 1 API request)
const tn = require('../src/sources/trashnothing');
const { resolveLocation } = require('../src/geo');
const { isFreeOffer } = require('../src/free-only');
(async () => {
  const key = process.env.TRASHNOTHING_API_KEY;
  if (!key) { console.log('TRASHNOTHING_API_KEY is not set'); process.exit(1); }
  const loc = resolveLocation(process.argv[2] || 'Chicago, IL');
  if (!loc) { console.log('unknown location'); process.exit(1); }
  const radius = Number(process.argv[3]) || 25, types = process.argv[4] || 'offer';
  const url = tn.buildUrl({ lat: loc.lat, lon: loc.lon, radiusMiles: radius }).replace(/types=[^&]*/, `types=${encodeURIComponent(types)}`) + '&api_key=' + encodeURIComponent(key);
  const r = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) { console.log('API status', r.status); process.exit(1); }
  const posts = (await r.json()).posts || [];
  const by = {}; for (const p of posts) { const k = `${p.type || '?'}/${p.outcome || 'open'}`; by[k] = (by[k] || 0) + 1; }
  console.log(`place=${loc.label} radius=${radius} types=${types} posts=${posts.length}`);
  console.log('by type/outcome:', JSON.stringify(by));
  const mapped = posts.map(tn.mapPost).filter(Boolean);
  const kept = mapped.filter(isFreeOffer), dropped = mapped.filter((l) => !isFreeOffer(l));
  console.log(`mapped=${mapped.length} kept-as-free=${kept.length} dropped-by-free-filter=${dropped.length}`);
  for (const l of dropped.slice(0, 12)) console.log('  dropped:', JSON.stringify(l.title.slice(0, 70)));
})().catch((e) => { console.log('error', String(e.message).replace(/api_key=[^&\s]+/g, 'api_key=***')); process.exit(1); });
