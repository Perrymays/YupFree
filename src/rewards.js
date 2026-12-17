// Listing rewards program. OFF unless REWARDS=on.
//
// Default tiers (easy to change below before launch):
//   * every 10 approved listings  -> 1 free month of Premium
//   * every 50 approved listings  -> 1 free year of Premium. The free year INCLUDES the monthly
//     rewards earned on the way (4 months at 10/20/30/40, then +8 at 50), so a block of 50 = 12 months.
//   * cap: 12 free months per account in any rolling 365 days. Anything over the cap stays "pending"
//     and is granted automatically when room opens up.
//
// A listing is "approved" (a COMPLETED GIVEAWAY) when ALL are true:
//   - the poster marked it picked up by another YupFree user, and that person CONFIRMED the pickup
//     and rated it 3+ stars (see src/exchanges.js). The recipient must be a different account, and the
//     pickup must not be flagged as suspicious (same device / same network as the poster) or voided.
//   - it was posted at least 1 hour before the pickup was confirmed (it counts at confirmation time;
//     there is no longer a separate 24-hour wait)
//   - it was not removed by us before the pickup, and has not been reported
//   - it has a real uploaded photo and a real description (40+ characters, 6+ words, not just the title)
//   - it is not a duplicate of the same poster's earlier listing (same title or description within 30 days)
//   - the same recipient counts for at most 2 of a poster's giveaways in 12 months
// Once a giveaway is approved it stays counted unless moderators void it (fake pickups or reviews void
// rewards). Rewards have no cash value and can be revoked for abuse (user.rewards.revoked).
//
// Premium time is granted as a local `premiumUntil` date. If the user has an active Stripe
// subscription, we instead push the next billing date out with a Stripe trial extension
// (test mode only, same sk_test_ guard as the rest of billing) so they are not charged during
// the free period. If that call fails, the local grant is used so the user still gets the time.
const DAY = 24 * 60 * 60 * 1000;
const PER_MONTH_EVERY = 10;
const YEAR_EVERY = 50;
const CAP_MONTHS = 12;
const MIN_LIVE_MS = 60 * 60 * 1000; // listing must be up 1h before the pickup is confirmed
const MIN_RATING = 3;
const MAX_PER_RECIPIENT = 2;
const DUP_WINDOW_MS = 30 * DAY;

const enabled = () => process.env.REWARDS === 'on';

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

function hasPhoto(l) { return l.hasPhoto === true || String(l.image || '').startsWith('/uploads/'); }
function realDescription(l) {
  const d = String(l.description || '').trim();
  if (d.length < 40) return false;
  if (d.split(/\s+/).length < 6) return false;
  if (norm(d) === norm(l.title)) return false;
  if (/^(.)\1+$/.test(d.replace(/\s/g, ''))) return false;
  return true;
}

/** Total free months earned for a given approved-listing count. */
function monthsEarned(approved) {
  const years = Math.floor(approved / YEAR_EVERY);
  const monthly = Math.min(Math.floor((approved % YEAR_EVERY) / PER_MONTH_EVERY), YEAR_EVERY / PER_MONTH_EVERY - 1);
  return years * CAP_MONTHS + monthly;
}

function addMonths(date, months) {
  const d = new Date(date); const day = d.getDate();
  d.setMonth(d.getMonth() + months);
  if (d.getDate() < day) d.setDate(0); // clamp Jan 31 + 1 month etc.
  return d;
}

/** Which of this user's listings are approved right now. `known` = ids already approved earlier. */
function approvedListingIds({ userId, listings, reports, exchanges = [], known = [], now = Date.now() }) {
  const reported = new Set((reports || []).map((r) => r.id));
  const voided = new Set(exchanges.filter((x) => x.voided).map((x) => x.listingId));
  const confirmed = {}, selected = new Set();
  for (const x of exchanges) { if (x.status === 'confirmed') confirmed[x.listingId] = x; else if (x.status === 'selected') selected.add(x.listingId); }
  const mine = (listings || []).filter((l) => l.userId === userId).sort((a, b) => new Date(a.postedAt) - new Date(b.postedAt));
  const approved = new Set(known.filter((id) => !voided.has(id)));
  const seenTitles = [], seenDescs = [], perRecipient = {};
  const awaiting = [];
  for (const l of mine) {
    const at = new Date(l.postedAt).getTime();
    const t = norm(l.title), d = norm(l.description);
    const dup = seenTitles.some((x) => x.t === t && at - x.at <= DUP_WINDOW_MS) || (d && seenDescs.some((x) => x.d === d && at - x.at <= DUP_WINDOW_MS));
    seenTitles.push({ t, at }); seenDescs.push({ d, at });
    const x = confirmed[l.id];
    if (approved.has(l.id)) { if (x) perRecipient[x.requesterId] = (perRecipient[x.requesterId] || 0) + 1; continue; }
    if (l.adminRemoved || (l.removed && !l.pickedUpAt) || reported.has(l.id) || dup) continue;
    if (!hasPhoto(l) || !realDescription(l)) continue;
    if (!x) { if (selected.has(l.id)) awaiting.push(l.id); continue; }
    if (x.voided || x.requesterId === userId || x.posterId !== userId) continue;
    if (!(x.rating >= MIN_RATING)) continue;
    if ((x.flags || []).length) continue;
    if (new Date(x.confirmedAt).getTime() - at < MIN_LIVE_MS) continue;
    if ((perRecipient[x.requesterId] || 0) >= MAX_PER_RECIPIENT) continue;
    perRecipient[x.requesterId] = (perRecipient[x.requesterId] || 0) + 1;
    approved.add(l.id);
  }
  return { approved: [...approved], awaiting };
}

function rollingGranted(grants, now) {
  return (grants || []).filter((g) => now - new Date(g.at).getTime() < 365 * DAY).reduce((n, g) => n + g.months, 0);
}

/**
 * Pure calculation. Returns { rewards, grantMonths, progress } where rewards is the next state to store.
 * Does not touch Premium dates; the caller applies grantMonths.
 */
function compute({ user, listings, reports, exchanges = [], now = Date.now() }) {
  const prev = user.rewards || {};
  const { approved, awaiting } = approvedListingIds({ userId: user.id, listings, reports, exchanges, known: prev.approvedIds || [], now });
  const earned = monthsEarned(approved.length);
  const grantedTotal = prev.monthsGranted || 0;
  const pendingMonths = Math.max(0, earned - grantedTotal);
  const room = Math.max(0, CAP_MONTHS - rollingGranted(prev.grants, now));
  const grantMonths = prev.revoked ? 0 : Math.min(pendingMonths, room);
  const rewards = {
    ...prev, approvedIds: approved, monthsGranted: grantedTotal + grantMonths, updatedAt: new Date(now).toISOString(),
    grants: [...(prev.grants || [])],
  };
  const progress = {
    enabled: true, approved: approved.length, awaitingConfirmation: awaiting.length,
    toNextMonth: { have: approved.length % PER_MONTH_EVERY, need: PER_MONTH_EVERY },
    toFreeYear: { have: approved.length % YEAR_EVERY, need: YEAR_EVERY },
    monthsEarned: earned, monthsGranted: grantedTotal + grantMonths,
    monthsPending: Math.max(0, earned - (grantedTotal + grantMonths)),
    capMonthsPerYear: CAP_MONTHS, monthsLeftThisYear: Math.max(0, room - grantMonths),
    revoked: Boolean(prev.revoked), premiumUntil: user.premiumUntil || null,
  };
  return { rewards, grantMonths, progress };
}

/**
 * Compute and apply for one user. deps: { auth, listings, reports, extendStripe(user, months) -> Promise<bool> }
 * Returns progress for the UI.
 */
async function processUser({ userId, auth, listings, reports, exchanges = [], extendStripe, now = Date.now() }) {
  const user = auth.users().find((u) => u.id === userId);
  if (!user) return null;
  const { rewards, grantMonths, progress } = compute({ user, listings, reports, exchanges, now });
  const patch = { rewards };
  if (grantMonths > 0) {
    let method = 'local';
    const sub = user.subscription || {};
    if (extendStripe && sub.mode === 'stripe' && sub.id && ['active', 'trialing'].includes(sub.status)) {
      try { if (await extendStripe(user, grantMonths)) method = 'stripe-trial'; } catch { /* fall back to local */ }
    }
    let until = user.premiumUntil;
    if (method === 'local') {
      const base = Math.max(now, until ? new Date(until).getTime() : 0);
      until = addMonths(new Date(base), grantMonths).toISOString();
      patch.premiumUntil = until;
    }
    rewards.grants.push({ at: new Date(now).toISOString(), months: grantMonths, method, approvedAtGrant: rewards.approvedIds.length });
    progress.premiumUntil = until || null; progress.lastGrant = { months: grantMonths, method };
  }
  const changed = grantMonths > 0 || JSON.stringify(rewards.approvedIds) !== JSON.stringify((user.rewards || {}).approvedIds || []);
  if (changed) auth.updateUser(user.id, patch);
  return progress;
}

module.exports = { enabled, compute, processUser, approvedListingIds, monthsEarned, addMonths, realDescription, hasPhoto, CAP_MONTHS, PER_MONTH_EVERY, YEAR_EVERY, MIN_RATING, MAX_PER_RECIPIENT };
