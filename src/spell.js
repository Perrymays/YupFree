// "AI-style" spelling correction without an external service:
// a SymSpell-like dictionary (listing vocabulary + common household words) with
// Damerau-Levenshtein distance, word frequency ranking and a synonym map.
// Optional: set LLM_SPELL_URL (OpenAI-compatible chat endpoint) + LLM_API_KEY to let an
// LLM rewrite queries the dictionary can't fix. See correctWithLLM().

const COMMON = `
armchair chair chairs recliner rocking stool stools bench sofa couch loveseat sectional futon ottoman
table tables desk desks dining coffee nightstand dresser wardrobe armoire cabinet bookshelf bookcase shelf shelves
bed beds mattress frame headboard crib bassinet highchair stroller carseat car seat playpen toys toy blocks puzzle
lego doll dollhouse train books book novel textbook magazines records vinyl dvd cd
tv television monitor computer laptop printer speaker speakers stereo radio camera phone tablet console gaming
microwave toaster oven blender mixer stand kettle coffeemaker refrigerator fridge freezer washer dryer dishwasher
vacuum fan heater humidifier dehumidifier air conditioner lamp lamps light lighting chandelier mirror rug rugs carpet
curtains blinds pillows pillow blanket blankets bedding sheets towels dishes plates bowls mugs cups glasses silverware
pots pans cookware utensils kitchen bakeware jars containers boxes moving packing cardboard bags
plants plant planter pots succulents monstera garden gardening hose mower lawnmower rake shovel wheelbarrow grill patio
bicycle bike bikes tricycle scooter skateboard helmet kayak tent camping fishing golf clubs weights treadmill exercise
guitar piano keyboard violin drum drums amplifier amp music instrument
clothes clothing jacket coat shoes boots dress shirts jeans sweater kids baby infant children
tools drill saw hammer ladder toolbox workbench lumber wood bricks pavers tile paint
sink faucet door doors window windows cabinet cabinets countertop
dog cat pet crate kennel aquarium tank litter
free curbside wooden wood oak walnut teak pine metal glass leather fabric vintage antique modern mid century
white black gray grey brown blue green red yellow teal sage pink large small set pair working good condition
office chair lounge sleeper full queen king twin bunk
`.split(/\s+/).filter(Boolean);

const SYNONYMS = {
  couch: ['sofa', 'loveseat'], sofa: ['couch', 'loveseat'], loveseat: ['sofa', 'couch'],
  bike: ['bicycle'], bicycle: ['bike'], tv: ['television'], television: ['tv'],
  bookcase: ['bookshelf', 'shelf'], bookshelf: ['bookcase', 'shelf'], dresser: ['drawers'],
  fridge: ['refrigerator'], refrigerator: ['fridge'], plates: ['dishes'], dishes: ['plates', 'bowls'],
  plant: ['plants'], plants: ['plant'], toy: ['toys'], toys: ['toy'], chair: ['chairs', 'armchair'],
  armchair: ['chair'], mixer: ['stand mixer'], boxes: ['moving', 'cardboard'], amp: ['amplifier'],
  // So a search for "furniture" matches sofas, tables, chairs, etc. — not just the word "furniture".
  furniture: ['sofa', 'couch', 'loveseat', 'sectional', 'futon', 'armchair', 'recliner', 'chair', 'stool', 'ottoman', 'bench', 'table', 'desk', 'dresser', 'wardrobe', 'armoire', 'cabinet', 'nightstand', 'bookshelf', 'bookcase', 'shelf', 'bed', 'mattress', 'headboard', 'dining'],
};

function damerau(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d = [];
  for (let i = 0; i <= a.length; i++) { d[i] = [i]; }
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let rowMin = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      rowMin = Math.min(rowMin, d[i][j]);
    }
    if (rowMin > max) return max + 1;
  }
  return d[a.length][b.length];
}

// Phonetic-ish squash so "cuch"/"couch", "bycicle"/"bicycle" score well.
const squash = (w) => w.replace(/(.)\1+/g, '$1').replace(/[aeiouy]/g, '');

class Speller {
  constructor() { this.freq = new Map(); COMMON.forEach((w) => this.add(w, 3)); }
  add(word, weight = 1) {
    const w = word.toLowerCase();
    if (w.length < 2 || /\d/.test(w)) return;
    this.freq.set(w, (this.freq.get(w) || 0) + weight);
  }
  addText(text) { tokenize(text).forEach((w) => this.add(w, 1)); }
  has(w) { return this.freq.has(w); }
  correctWord(w) {
    if (w.length < 3 || this.has(w) || /\d/.test(w)) return w;
    const maxD = w.length <= 4 ? 1 : 2;
    let best = null, bestScore = Infinity;
    const sq = squash(w);
    for (const [cand, f] of this.freq) {
      const dist = damerau(w, cand, maxD);
      if (dist > maxD) continue;
      const score = dist - (squash(cand) === sq ? 0.6 : 0) - Math.log10(1 + f) * 0.15 + (cand[0] === w[0] ? 0 : 0.3);
      if (score < bestScore) { bestScore = score; best = cand; }
    }
    return best || w;
  }
  correct(query) {
    const words = tokenize(query);
    const corrected = words.map((w) => this.correctWord(w));
    const changed = corrected.some((c, i) => c !== words[i]);
    return { original: words.join(' '), corrected: corrected.join(' '), changed, terms: corrected };
  }
}

function tokenize(t) { return String(t || '').toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/[\s-]+/).filter(Boolean); }

function expand(terms) {
  const out = new Set(terms);
  terms.forEach((t) => (SYNONYMS[t] || []).forEach((s) => s.split(' ').forEach((x) => out.add(x))));
  if (terms.length) terms.forEach((t) => { if (t.endsWith('s')) out.add(t.slice(0, -1)); else out.add(t + 's'); });
  return [...out];
}

/** Optional LLM hook. Only used if LLM_SPELL_URL + LLM_API_KEY are set. */
async function correctWithLLM(query) {
  const url = process.env.LLM_SPELL_URL, key = process.env.LLM_API_KEY;
  if (!url || !key || !query) return null;
  try {
    const r = await fetch(url, {
      method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: process.env.LLM_MODEL || 'gpt-4o-mini', temperature: 0,
        messages: [{ role: 'system', content: 'Fix spelling in this search for a free household item. Reply with only the corrected search text.' }, { role: 'user', content: query }],
      }),
      signal: AbortSignal.timeout(4000),
    });
    const j = await r.json();
    return j?.choices?.[0]?.message?.content?.trim() || null;
  } catch { return null; }
}

let commonSet = null;
/** Is this a everyday item word (couch, desk, bike…) from the household vocabulary? */
const isItemWord = (w) => (commonSet || (commonSet = new Set([...COMMON, ...'bureau hutch organ fence gate trailer mulch compost pavers pallet pallets sandbox kayak canoe treadmill tires furniture appliance appliances stuff junk'.split(' ')]))).has(String(w || '').toLowerCase().trim());

module.exports = { isItemWord, Speller, tokenize, expand, correctWithLLM, damerau };
