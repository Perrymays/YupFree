// Requests, pickups and reviews for YupFree community listings.
//
// Flow: a signed-in user taps "I want this" (a REQUEST) -> the poster sees the requests and marks the
// listing "Picked up by <user>" choosing one requester (SELECT) -> the chosen recipient gets a
// "Confirm pickup & rate" prompt and confirms with 1-5 stars and an optional short review (CONFIRM).
// Only the selected recipient can confirm, once per listing. One record per (listing, requester).
//
// Anti-abuse: you can never request your own listing or review yourself; a recipient on the same
// account as the poster is blocked; the same device (cookie) or the same network (IP hash) as the poster
// is FLAGGED. Flagged pickups still complete, but they do not count toward rewards, and a same-device
// flag also keeps the review out of the public rating. Moderators can void/clear/remove with
// scripts/moderate.js. Reviews can be reported by other signed-in users.
const crypto = require('crypto');
const { load, save } = require('./store');
const { hasProfanity, hasContactInfo } = require('./profanity');

const FILE = 'exchanges.json', REPORTS = 'review-reports.json';
const MAX_REVIEW = 500, MAX_MESSAGE = 200, MAX_OPEN_REQUESTS = 25;

const all = () => load(FILE, []);
const persist = (list) => save(FILE, list);
const fail = (status, error) => Object.assign(new Error(error), { status, error });
const now = () => new Date().toISOString();

function displayName(u) {
  const parts = String(u?.name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'A neighbor';
  return parts.length === 1 ? parts[0] : `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

// ---- Suspicion checks ----
function contextFlags(other, ctx) {
  const seen = (other && other.seen) || {};
  const flags = [];
  if (ctx && ctx.dev && (seen.devs || []).includes(ctx.dev)) flags.push('same-device');
  if (ctx && ctx.ip && (seen.ips || []).includes(ctx.ip)) flags.push('same-ip');
  return flags;
}
const union = (a, b) => [...new Set([...(a || []), ...(b || [])])];

function validReview(text) {
  const t = String(text || '').trim();
  if (t.length > MAX_REVIEW) throw fail(400, `Keep your review under ${MAX_REVIEW} characters.`);
  if (t && hasProfanity(t)) throw fail(400, 'Please keep reviews friendly: remove the rude or offensive words and try again.');
  if (t && hasContactInfo(t)) throw fail(400, 'Please leave out links, emails and phone numbers.');
  return t;
}

// ---- Requests ("I want this") ----
function request({ listing, user, message, ctx, poster }) {
  if (!listing || listing.removed || listing.source !== 'community') throw fail(404, 'This listing is not available.');
  if (listing.pickedUpAt) throw fail(409, 'This item has already been picked up.');
  if (listing.userId === user.id) throw fail(400, 'This is your own listing.');
  const list = all();
  const mine = list.filter((x) => x.requesterId === user.id && x.status === 'requested' && Date.now() - new Date(x.requestedAt) < 14 * 86400e3);
  const existing = list.find((x) => x.listingId === listing.id && x.requesterId === user.id);
  if (existing && existing.status !== 'declined' && existing.status !== 'withdrawn') throw fail(409, 'You already asked for this item.');
  if (mine.length >= MAX_OPEN_REQUESTS) throw fail(429, 'You have a lot of open requests. Wait for some answers before asking for more.');
  const msg = validReview(String(message || '').slice(0, MAX_MESSAGE));
  const x = {
    id: `x-${crypto.randomUUID().slice(0, 8)}`, listingId: listing.id, posterId: listing.userId, requesterId: user.id,
    requesterName: displayName(user), message: msg, status: 'requested', requestedAt: now(),
    flags: contextFlags(poster, ctx),
  };
  persist([...list.filter((y) => y !== existing), x]);
  return x;
}
function withdraw({ listingId, user }) {
  const list = all(); const x = list.find((y) => y.listingId === listingId && y.requesterId === user.id && ['requested', 'selected'].includes(y.status));
  if (!x) throw fail(404, 'No open request found.');
  x.status = 'withdrawn'; persist(list); return x;
}
const requestsFor = (listingId) => all().filter((x) => x.listingId === listingId && x.status !== 'withdrawn');

// ---- Poster selects the recipient ("Picked up by ...") ----
function select({ listing, poster, requesterId, requester, ctx }) {
  if (!listing || listing.userId !== poster.id) throw fail(404, 'Listing not found.');
  if (requesterId === poster.id) throw fail(400, 'You can’t pick yourself as the recipient.');
  const list = all();
  if (list.some((x) => x.listingId === listing.id && x.status === 'confirmed')) throw fail(409, 'This pickup is already confirmed.');
  const x = list.find((y) => y.listingId === listing.id && y.requesterId === requesterId && y.status !== 'withdrawn');
  if (!x) throw fail(400, 'Choose one of the people who asked for this item.');
  if (x.requesterId === x.posterId) throw fail(400, 'Same-account pickups are not allowed.');
  for (const y of list) if (y.listingId === listing.id && y.status === 'selected') y.status = 'requested'; // re-pick before confirmation
  x.status = 'selected'; x.selectedAt = now(); x.flags = union(x.flags, contextFlags(requester, ctx));
  persist(list);
  return x;
}
// Poster changes their mind (or the recipient never showed): put the item back up for requests.
function reopen({ listing, poster }) {
  if (!listing || listing.userId !== poster.id) throw fail(404, 'Listing not found.');
  const list = all();
  if (list.some((x) => x.listingId === listing.id && x.status === 'confirmed')) throw fail(409, 'This pickup is already confirmed.');
  for (const y of list) if (y.listingId === listing.id && y.status === 'selected') y.status = 'requested';
  persist(list);
}
function pendingFor(userId) { return all().filter((x) => x.requesterId === userId && x.status === 'selected'); }

// ---- Recipient confirms and rates ----
function confirm({ id, user, rating, review, ctx, poster }) {
  const list = all(); const x = list.find((y) => y.id === id);
  if (!x || x.requesterId !== user.id) throw fail(404, 'Pickup not found.');
  if (x.posterId === user.id) throw fail(400, 'You can’t rate your own listing.');
  if (x.status === 'confirmed') throw fail(409, 'You already confirmed and rated this pickup.');
  if (x.status !== 'selected') throw fail(409, 'The giver has not marked this item as picked up by you.');
  const r = Number(rating);
  if (!Number.isInteger(r) || r < 1 || r > 5) throw fail(400, 'Choose 1 to 5 stars.');
  const text = validReview(review);
  x.status = 'confirmed'; x.confirmedAt = now(); x.rating = r; x.review = text;
  x.flags = union(x.flags, contextFlags(poster, ctx));
  persist(list);
  return x;
}
function decline({ id, user }) {
  const list = all(); const x = list.find((y) => y.id === id);
  if (!x || x.requesterId !== user.id || x.status !== 'selected') throw fail(404, 'Pickup not found.');
  x.status = 'declined'; x.declinedAt = now(); persist(list); return x;
}

// ---- Ratings and profiles ----
const publicRating = (x) => x.status === 'confirmed' && !x.voided && !x.reviewRemoved && !(x.flags || []).includes('same-device') && x.requesterId !== x.posterId;
function stats(userId, list = all()) {
  const done = list.filter((x) => x.posterId === userId && publicRating(x));
  const avg = done.length ? Math.round((done.reduce((n, x) => n + x.rating, 0) / done.length) * 10) / 10 : null;
  return { average: avg, completed: done.length };
}
function profile(userId, users, listings) {
  const u = users.find((x) => x.id === userId); if (!u) return null;
  const list = all(); const s = stats(userId, list);
  const byId = Object.fromEntries(listings.map((l) => [l.id, l]));
  const reviews = list.filter((x) => x.posterId === userId && publicRating(x) && (x.review || x.rating))
    .sort((a, b) => new Date(b.confirmedAt) - new Date(a.confirmedAt))
    .map((x) => ({ id: x.id, rating: x.rating, text: x.review, at: x.confirmedAt, reviewer: x.requesterName, item: byId[x.listingId]?.title || 'an item' }));
  const active = listings.filter((l) => l.userId === userId && !l.removed && !l.pickedUpAt).length;
  return { id: u.id, name: displayName(u), memberSince: u.createdAt, ...s, reviews, activeListings: active };
}

// ---- Reporting reviews ----
function reportReview({ id, user, reason }) {
  const x = all().find((y) => y.id === id && y.status === 'confirmed' && y.review !== undefined);
  if (!x) throw fail(404, 'Review not found.');
  if (x.requesterId === user.id) throw fail(400, 'You can’t report your own review.');
  const log = load(REPORTS, []);
  if (log.some((r) => r.exchangeId === id && r.userId === user.id)) throw fail(409, 'You already reported this review.');
  log.push({ exchangeId: id, userId: user.id, reason: String(reason || '').slice(0, 300), at: now() });
  save(REPORTS, log); return { ok: true };
}

// ---- Moderation helpers (used by scripts/moderate.js) ----
function patch(id, p) { const list = all(); const x = list.find((y) => y.id === id); if (!x) return false; Object.assign(x, p); persist(list); return true; }
const moderation = {
  removeReview: (id) => patch(id, { reviewRemoved: true }),          // hides from profile; rewards unaffected
  voidPickup: (id) => patch(id, { voided: true }),                    // fake: removes from rating AND rewards
  clearFlags: (id) => patch(id, { flags: [], flagsClearedAt: now() }), // manually cleared false positive
};

/** Record what happened with the "item wanted" email to the lister (sent | failed | off). */
function markNotified(id, status) { const list = all(); const x = list.find((y) => y.id === id); if (x) { x.listerEmail = status; x.listerEmailAt = now(); persist(list); } }
/** Record intro-email results for a pickup (patch is e.g. { poster: 'sent', requester: 'failed' }). */
function markIntro(id, patch) {
  const list = all(); const x = list.find((y) => y.id === id); if (!x) return;
  x.introEmail = { ...(x.introEmail || {}), ...patch, at: now() }; persist(list);
}

/** May `viewer` see `targetId`'s profile photo? Only yourself, the person you gave to/received from, or someone who
 * asked for your listing. Takers see the giver's photo only once the giver picked them (selected/confirmed). */
function canViewPhoto(viewerId, targetId) {
  if (!viewerId || !targetId) return false;
  if (viewerId === targetId) return true;
  return all().some((x) => (x.posterId === viewerId && x.requesterId === targetId && ['requested', 'selected', 'confirmed'].includes(x.status))
    || (x.requesterId === viewerId && x.posterId === targetId && ['selected', 'confirmed'].includes(x.status)));
}

module.exports = { canViewPhoto, markNotified, markIntro, all, request, withdraw, requestsFor, select, reopen, pendingFor, confirm, decline, stats, profile, publicRating, reportReview, displayName, contextFlags, moderation, MAX_REVIEW, MAX_MESSAGE };
