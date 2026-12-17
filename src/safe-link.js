// Find the YupFree city guide section about safe exchange spots for a listing's ZIP, if there is a guide for it.
const { resolveLocation } = require('./geo');
const { bySlug } = require('./cities');
const slugify = (n, st) => `${n.toLowerCase().replace(/\./g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${st.toLowerCase()}`;

/** { url, label } for the listing's city guide (#safe-pickups), or null. */
function safeExchangeLink(zip, base) {
  const loc = resolveLocation(String(zip || ''));
  if (!loc) return null;
  const m = /^(.*),\s*([A-Z]{2})(?:\s+\d{5})?$/.exec(loc.label);
  if (!m) return null;
  const slugs = [slugify(m[1], m[2])];
  if (m[1] === 'Saint Louis') slugs.push(slugify('St. Louis', m[2]));
  for (const slug of slugs) { const c = bySlug[slug]; if (c) return { url: `${base}/free-stuff/${c.slug}#safe-pickups`, label: c.name }; }
  return null;
}
module.exports = { safeExchangeLink };
