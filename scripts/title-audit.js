// Prints title length/uniqueness stats for every generated city + category page (no network).
const seo = require('../src/seo'); const gobig = require('../src/gobig'); const gate = require('../src/gate');
const places = gobig.places || [];
const rows = [];
const { cities } = require('../src/cities');
for (const c of cities) {
  const h = seo.cityPage(c); rows.push(['city', c.slug, (h.match(/<title>([^<]*)/) || [])[1], (h.match(/<meta name="description" content="([^"]*)/) || [])[1], (h.match(/<p class="lead">([^<]*)/) || [])[1]]);
  for (const k of gate.CATEGORIES) { try { const g = gobig.gateCategory(c.slug, k.slug); const hh = seo.categoryPage(c, k, { ...g, listings: [] }); rows.push(['cat', `${c.slug}/${k.slug}`, (hh.match(/<title>([^<]*)/) || [])[1], (hh.match(/<meta name="description" content="([^"]*)/) || [])[1]]); } catch (e) { rows.push(['cat-err', `${c.slug}/${k.slug}`, String(e.message).slice(0, 60)]); } }
}
const dec = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"');
const titles = rows.map((r) => dec(r[2])), seen = new Map(); let dup = 0, long = 0, maxT = 0, maxD = 0;
rows.forEach((r, i) => { const t = titles[i]; maxT = Math.max(maxT, t.length); maxD = Math.max(maxD, dec(r[3]).length); if (t.length > 60) { long++; if (long <= 8) console.log('LONG', t.length, t); } if (seen.has(t)) { dup++; if (dup <= 5) console.log('DUP', t, r[1], seen.get(t)); } seen.set(t, r[1]); });
console.log(`pages=${rows.length} longest-title=${maxT} over-60=${long} duplicates=${dup} longest-desc=${maxD}`);
for (const s of ['fort-worth-tx', 'columbus-oh', 'keller-tx']) { const r = rows.find((x) => x[1] === s); console.log(s, '|', dec(r[2]), '|', dec(r[4]).slice(0, 190)); }
for (const s of ['dallas-tx/furniture', 'columbus-oh/furniture']) { const r = rows.find((x) => x[1] === s); if (r) console.log(s, '|', dec(r[2])); }
