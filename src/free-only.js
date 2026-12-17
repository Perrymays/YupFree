// YupFree shows FREE items only. Trash Nothing's API is asked for offer posts, but we also check every
// result ourselves: wanted/request posts, anything that carries a price field, and posts whose title or
// text says it is for sale (a "$20" title, "asking $50", "OBO", Venmo/Zelle, "for sale") are dropped.
const WANTED_TITLE = /^\s*(wanted|iso|in search of|looking for|need(ed)?|searching for|request)\b\s*[:\-–—]?/i;
const PRICE_TITLE = /(?:\$\s?\d|\b\d[\d,]*(?:\.\d\d)?\s*(?:dollars|bucks|usd)\b|\bfor\s+\d+\s*\$)/i;
const SALE_TEXT = /\bfor sale\b|\bobo\b|\bor best offer\b|\bbest offer\b|\basking\s+(?:price\s*)?(?:is\s*)?\$?\s?\d|\bselling\s+(?:for|at)\b|\bpriced?\s*(?:at|is|:)\s*\$?\s?\d|\bcash\s*only\b|\b(?:venmo|zelle|paypal|cash\s*app|cashapp)\b|\$\s?\d[\d,]*(?:\.\d\d)?\s*(?:firm|each|obo)\b/i;

function isFreeOffer(l) {
  if (!l) return false;
  if (l.source === 'community') return true; // YupFree posts are confirmed free when they are listed
  if (l.type && String(l.type).toLowerCase() !== 'offer') return false;
  if (l.price != null && Number(l.price) > 0) return false;
  if (l.isFree === false) return false;
  const title = String(l.title || '');
  if (WANTED_TITLE.test(title) || PRICE_TITLE.test(title)) return false;
  if (SALE_TEXT.test(`${title}\n${l.description || ''}`)) return false;
  return true;
}
module.exports = { isFreeOffer, WANTED_TITLE, PRICE_TITLE, SALE_TEXT };
