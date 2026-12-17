const sources = require('./sources');
const { resolveLocation, milesBetween } = require('./geo');
const { isFreeOffer } = require('./free-only');
const { Speller, tokenize, expand, correctWithLLM } = require('./spell');

const NO_LOCATION = 'No location found. Enter a city, state, or ZIP code.';

function scoreListing(l, nameTerms, descTerms) {
  const title = tokenize(l.title), body = tokenize(`${l.description} ${l.category}`);
  const all = new Set([...title, ...body]);
  let s = 0, nameHit = !nameTerms.length, descHit = !descTerms.length;
  for (const t of nameTerms) {
    if (title.some((w) => w === t || (t.length > 3 && w.startsWith(t)))) { s += 3; nameHit = true; }
    else if (all.has(t)) { s += 1; nameHit = true; }
  }
  for (const t of descTerms) if (body.some((w) => w === t || (t.length > 3 && w.startsWith(t))) || title.includes(t)) { s += 1.5; descHit = true; }
  return nameHit && descHit ? s : -1;
}

async function runSearch({ loc, radius = 10, q = '', desc = '', category = '', noCorrect = false }) {
  const location = resolveLocation(loc);
  if (!location) return { error: NO_LOCATION };
  const rNum = radius === '' || radius == null ? NaN : Number(radius);
  const radiusMiles = Math.max(1, Math.min(50, Number.isFinite(rNum) ? rNum : 10));

  // Gather from local/native sources
  const pools = [], sourceStatus = [];
  for (const a of sources.data()) {
    try {
      if (a.fetch) pools.push(...(await a.fetch()));
      else if (a.search) pools.push(...(await a.search({ lat: location.lat, lon: location.lon, radiusMiles, query: q })));
      sourceStatus.push({ id: a.id, name: a.name, kind: a.kind, ok: true });
    } catch (e) { sourceStatus.push({ id: a.id, name: a.name, kind: a.kind, ok: false, error: e.message }); }
  }
  for (const a of sources.all()) if (a.kind !== 'deeplink' && !a.enabled()) sourceStatus.push({ id: a.id, name: a.name, kind: a.kind, ok: false, disabled: true });

  // Spelling correction (dictionary = listing vocabulary + common household words)
  const speller = new Speller();
  pools.forEach((l) => speller.addText(`${l.title} ${l.description} ${l.category}`));
  const asIs = (t) => { const w = tokenize(t); return { original: w.join(' '), corrected: w.join(' '), changed: false, terms: w }; };
  let nameC = noCorrect ? asIs(q) : speller.correct(q), descC = noCorrect ? asIs(desc) : speller.correct(desc);
  let llmUsed = false;
  if (!noCorrect && !nameC.changed && nameC.terms.some((t) => !speller.has(t))) {
    const llm = await correctWithLLM(q);
    if (llm && llm.toLowerCase() !== q.toLowerCase()) { nameC = { ...speller.correct(llm), original: nameC.original, changed: true }; llmUsed = true; }
  }

  const nameTerms = expand(nameC.terms), descTerms = descC.terms;
  const nameReq = nameC.terms.length ? nameTerms : [];
  let results = [];
  for (const l of pools) {
    if (l.lat == null) continue;
    if (!isFreeOffer(l)) continue; // free items only (no wanted posts, no priced or for-sale posts)
    const distance = milesBetween(location, { lat: l.lat, lon: l.lon });
    if (distance > radiusMiles) continue;
    if (category && l.category !== category) continue;
    const score = nameReq.length || descTerms.length ? scoreListing(l, nameReq, descTerms) : 0;
    if (score < 0) continue;
    results.push({ ...l, distance: Math.round(distance * 10) / 10, score });
  }
  // YupFree's own community listings always come first, then other sources; within each group best match, then nearest.
  const ownRank = (l) => (l.source === 'community' ? 0 : 1);
  results.sort((a, b) => ownRank(a) - ownRank(b) || b.score - a.score || a.distance - b.distance);

  const query = [nameC.corrected, descC.corrected].filter(Boolean).join(' ');
  return {
    location, radius: radiusMiles,
    correction: (nameC.changed || descC.changed) ? {
      original: [nameC.original, descC.original].filter(Boolean).join(' '),
      corrected: query, name: nameC.corrected, desc: descC.corrected, llmUsed,
    } : null,
    count: results.length, results,
    sources: sourceStatus,
    deepLinks: sources.deeplinks().links({ query: [nameC.corrected, descC.corrected].filter(Boolean).join(' '), location, radius: radiusMiles }),
    panel: sources.deeplinks().panelCopy({ query: [nameC.corrected, descC.corrected].filter(Boolean).join(' '), location, radius: radiusMiles }),
  };
}

function vocabulary() {
  const s = new Speller();
  return [...s.freq.keys()];
}

module.exports = { NO_LOCATION, runSearch, vocabulary };
