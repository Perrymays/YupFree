// Append-only listing points ledger. Totals are always recomputed from points.json on DATA_DIR.
// Pending points confirm after the listing stays up CONFIG.pendingHours, or sooner if pickup is confirmed.
const crypto = require('crypto');
const { load, save } = require('./store');
const { CONFIG, chicagoDayKey, promoEndMs } = require('./points-config');

const FILE = 'points.json';
const HOUR = 3600e3;
const fail = (status, error) => Object.assign(new Error(error), { status, error });
const nowIso = (now = Date.now()) => new Date(now).toISOString();
const normEmail = (e) => String(e || '').trim().toLowerCase();

const empty = () => ({ promoStart: null, entries: [] });

function read() {
  const data = load(FILE, empty());
  if (!data || typeof data !== 'object') return empty();
  if (!Array.isArray(data.entries)) data.entries = [];
  return data;
}
function persist(data) { save(FILE, data); }

function promoStartMs(data = read()) {
  if (CONFIG.promoStartEnv()) {
    const t = Date.parse(CONFIG.promoStartEnv());
    if (Number.isFinite(t)) return t;
  }
  if (data.promoStart) {
    const t = Date.parse(data.promoStart);
    if (Number.isFinite(t)) return t;
  }
  const iso = nowIso();
  data.promoStart = iso;
  persist(data);
  return Date.parse(iso);
}

function append(data, entry) {
  const row = { id: crypto.randomUUID(), at: nowIso(entry.now || Date.now()), ...entry };
  delete row.now;
  data.entries.push(row);
  persist(data);
  return row;
}

function hasPhoto(listing) {
  if (!listing) return false;
  if (listing.hasPhoto === true) return true;
  const imgs = Array.isArray(listing.images) ? listing.images : [];
  if (imgs.some((u) => String(u).startsWith('/uploads/'))) return true;
  return String(listing.image || '').startsWith('/uploads/');
}

function listingById(listings, id) {
  return (listings || []).find((l) => l.id === id) || null;
}

function confirmedPickup(exchanges, listingId) {
  return (exchanges || []).find((x) => x.listingId === listingId && x.status === 'confirmed' && !x.voided) || null;
}

function reportedIds(reports) {
  return new Set((reports || []).map((r) => r.id));
}

// Latest lifecycle state per listing for one account, derived only from the ledger.
function listingStates(entries, userId) {
  const byListing = new Map();
  for (const e of entries) {
    if (e.userId !== userId || !e.listingId) continue;
    const cur = byListing.get(e.listingId) || { listingId: e.listingId, title: e.title || '', status: 'none', points: 0, postedAt: e.postedAt, day: e.day };
    if (e.title) cur.title = e.title;
    if (e.postedAt) cur.postedAt = e.postedAt;
    if (e.day) cur.day = e.day;
    if (e.type === 'pending') { cur.status = 'pending'; cur.points = e.points || CONFIG.pointsPerListing; cur.pendingAt = e.at; }
    if (e.type === 'confirm') { cur.status = 'confirmed'; cur.points = e.points || CONFIG.pointsPerListing; cur.confirmedAt = e.at; }
    if (e.type === 'revoke' || e.type === 'void') { cur.status = e.type === 'void' ? 'voided' : 'revoked'; cur.points = 0; cur.reason = e.reason; cur.revokedAt = e.at; }
    byListing.set(e.listingId, cur);
  }
  return [...byListing.values()];
}

function totalsFor(entries, userId) {
  const rows = listingStates(entries, userId);
  const confirmed = rows.filter((r) => r.status === 'confirmed').reduce((n, r) => n + r.points, 0);
  const pending = rows.filter((r) => r.status === 'pending').reduce((n, r) => n + r.points, 0);
  return { confirmed, pending, rows };
}

function pointsAwardedOnDay(entries, userId, day) {
  return listingStates(entries, userId)
    .filter((r) => r.day === day && (r.status === 'pending' || r.status === 'confirmed'))
    .reduce((n, r) => n + (r.points || 0), 0);
}

function emailTaken(entries, email, userId) {
  const em = normEmail(email);
  return entries.some((e) => e.email === em && e.userId && e.userId !== userId && ['pending', 'confirm', 'drawing_entry', 'mailin', 'claim50'].includes(e.type));
}

function drawingEntries(entries) {
  const byEmail = new Map();
  for (const e of entries) {
    if (!e.email) continue;
    if (e.type === 'drawing_entry' || e.type === 'mailin') {
      if (!byEmail.has(e.email)) byEmail.set(e.email, e);
    }
    if (e.type === 'drawing_revoke') {
      const cur = byEmail.get(e.email);
      if (cur && (cur.source === 'points' || cur.type === 'drawing_entry')) byEmail.delete(e.email);
    }
  }
  return [...byEmail.values()];
}

function claim50For(entries, userId) {
  return [...entries].reverse().find((e) => e.userId === userId && e.type === 'claim50' && !e.revoked) || null;
}

function inPromoWindow(postedAt, startMs, endMs) {
  const t = Date.parse(postedAt);
  return Number.isFinite(t) && t >= startMs && t <= endMs;
}

function addMonths(date, months) {
  const d = new Date(date); const day = d.getDate();
  d.setMonth(d.getMonth() + months);
  if (d.getDate() < day) d.setDate(0);
  return d;
}

function ensurePromoStart() {
  const data = read();
  promoStartMs(data);
  return data;
}

function eligibleToEarn({ listing, user, reports, startMs, endMs }) {
  if (!CONFIG.enabled()) return { ok: false, reason: 'off' };
  if (!user || !user.email) return { ok: false, reason: 'no-account' };
  if (!user.emailVerified) return { ok: false, reason: 'email-unverified' };
  if (listing.pointsIneligible) return { ok: false, reason: 'posted-before-verify' };
  if (!listing || listing.userId !== user.id) return { ok: false, reason: 'not-owner' };
  if (listing.source && listing.source !== 'community') return { ok: false, reason: 'not-community' };
  if (!inPromoWindow(listing.postedAt, startMs, endMs)) return { ok: false, reason: 'outside-window' };
  if (CONFIG.requirePhoto && !hasPhoto(listing)) return { ok: false, reason: 'no-photo' };
  if (listing.adminRemoved) return { ok: false, reason: 'admin-removed' };
  if (listing.reportUpheld || (reports || []).some((r) => r.id === listing.id && r.upheld)) return { ok: false, reason: 'report-upheld' };
  return { ok: true };
}

function shouldRevoke({ listing, reports, state, now }) {
  if (!listing) return { yes: true, reason: 'listing-missing' };
  if (listing.adminRemoved) return { yes: true, reason: 'admin-removed' };
  if (listing.reportUpheld || (reports || []).some((r) => r.id === listing.id && r.upheld)) return { yes: true, reason: 'report-upheld' };
  if (listing.removed) {
    const posted = Date.parse(listing.postedAt);
    const removedAt = Date.parse(listing.removedAt || nowIso(now));
    const within = Number.isFinite(posted) && (removedAt - posted) < CONFIG.revokeDeleteWithinHours * HOUR;
    if (within || (state && state.status === 'pending')) return { yes: true, reason: 'deleted-within-hold' };
  }
  if (CONFIG.requirePhoto && !hasPhoto(listing) && state && state.status === 'pending') return { yes: true, reason: 'photo-removed' };
  return { yes: false };
}

function canConfirm({ listing, reports, exchanges, now }) {
  if (!listing || listing.removed || listing.adminRemoved) return false;
  if (reportedIds(reports).has(listing.id)) return false;
  if (CONFIG.requirePhoto && !hasPhoto(listing)) return false;
  const pickup = confirmedPickup(exchanges, listing.id);
  if (pickup) return true;
  const posted = Date.parse(listing.postedAt);
  return Number.isFinite(posted) && (now - posted) >= CONFIG.pendingHours * HOUR;
}

/**
 * Reconcile one account against current listings. Appends pending, confirm, revoke, and drawing entries.
 * Safe to call often; already-recorded events are not duplicated.
 */
function reconcileUser({ user, listings, reports = [], exchanges = [], now = Date.now() }) {
  if (!CONFIG.enabled() || !user) return summary({ user, listings, reports, exchanges, now });
  if (user.previewSample === 'sample-preview-points') return summary({ user, listings, reports, exchanges, now });
  if (!user.emailVerified) return summary({ user, listings, reports, exchanges, now });
  const data = read();
  const startMs = promoStartMs(data);
  const endMs = promoEndMs();
  const email = normEmail(user.email);

  if (emailTaken(data.entries, email, user.id)) {
    return summary({ user, listings, reports, exchanges, now, blocked: 'one-account-per-email' });
  }

  const mine = (listings || []).filter((l) => l && l.userId === user.id);
  for (const listing of mine) {
    let states = listingStates(data.entries, user.id);
    let state = states.find((s) => s.listingId === listing.id);

    const revoke = shouldRevoke({ listing, reports, state, now });
    if (state && (state.status === 'pending' || state.status === 'confirmed') && revoke.yes) {
      append(data, { type: 'revoke', userId: user.id, email, listingId: listing.id, title: listing.title, points: -(state.points || 1), reason: revoke.reason, now });
      maybeRevokeDrawing(data, user, email, listings, reports, exchanges, now);
      continue;
    }

    if (!state || state.status === 'none') {
      const elig = eligibleToEarn({ listing, user, reports, startMs, endMs });
      if (!elig.ok) continue;
      if (listing.removed) continue;
      const day = chicagoDayKey(Date.parse(listing.postedAt) || now);
      if (pointsAwardedOnDay(data.entries, user.id, day) >= CONFIG.maxPointsPerDay) {
        if (!data.entries.some((e) => e.userId === user.id && e.listingId === listing.id && e.type === 'cap_skip' && e.day === day)) {
          append(data, { type: 'cap_skip', userId: user.id, email, listingId: listing.id, title: listing.title, day, reason: 'daily-cap', now });
        }
        continue;
      }
      append(data, {
        type: 'pending', userId: user.id, email, listingId: listing.id, title: listing.title,
        points: CONFIG.pointsPerListing, postedAt: listing.postedAt, day, now,
      });
      state = { listingId: listing.id, status: 'pending', points: CONFIG.pointsPerListing };
    }

    if (state && state.status === 'pending' && canConfirm({ listing, reports, exchanges, now })) {
      append(data, {
        type: 'confirm', userId: user.id, email, listingId: listing.id, title: listing.title,
        points: CONFIG.pointsPerListing, reason: confirmedPickup(exchanges, listing.id) ? 'picked-up' : 'held-48h', now,
      });
    }
  }

  // Confirm or revoke listings that disappeared from the live list but still have ledger rows.
  for (const state of listingStates(data.entries, user.id)) {
    if (state.status !== 'pending' && state.status !== 'confirmed') continue;
    const listing = listingById(listings, state.listingId);
    const revoke = shouldRevoke({ listing, reports, state, now });
    if (revoke.yes) {
      append(data, { type: 'revoke', userId: user.id, email, listingId: state.listingId, title: state.title, points: -(state.points || 1), reason: revoke.reason, now });
    } else if (state.status === 'pending' && listing && canConfirm({ listing, reports, exchanges, now })) {
      append(data, { type: 'confirm', userId: user.id, email, listingId: listing.id, title: listing.title, points: CONFIG.pointsPerListing, reason: 'held-48h', now });
    }
  }

  maybeEnterDrawing(data, user, email, now);
  maybeRevokeDrawing(data, user, email, listings, reports, exchanges, now);
  return summary({ user, listings, reports, exchanges, now });
}

function maybeEnterDrawing(data, user, email, now) {
  const { confirmed } = totalsFor(data.entries, user.id);
  if (confirmed < CONFIG.drawingThreshold) return;
  const existing = drawingEntries(data.entries).find((e) => e.email === email);
  if (existing) return;
  append(data, {
    type: 'drawing_entry', userId: user.id, email, name: user.name || '', source: 'points',
    points: confirmed, now,
  });
}

function maybeRevokeDrawing(data, user, email, listings, reports, exchanges, now) {
  const { confirmed } = totalsFor(data.entries, user.id);
  const entry = drawingEntries(data.entries).find((e) => e.email === email && e.source === 'points');
  if (entry && confirmed < CONFIG.drawingThreshold) {
    append(data, { type: 'drawing_revoke', userId: user.id, email, reason: 'points-below-threshold', now });
  }
}

function summary({ user, listings = [], reports = [], exchanges = [], now = Date.now(), blocked = null }) {
  const data = read();
  const startMs = promoStartMs(data);
  const endMs = promoEndMs();
  if (!user) {
    return {
      enabled: CONFIG.enabled(),
      live: CONFIG.live(),
      bannerCopy: CONFIG.bannerCopy,
      rulesLinkLabel: CONFIG.live() ? 'Official Rules' : 'See the draft rules',
      promoStart: new Date(startMs).toISOString(),
      promoEnd: new Date(endMs).toISOString(),
      drawingDate: CONFIG.drawingDateLabel,
    };
  }
  const { confirmed, pending, rows } = totalsFor(data.entries, user.id);
  const email = normEmail(user.email);
  const entered = drawingEntries(data.entries).some((e) => e.email === email);
  const claim = claim50For(data.entries, user.id);
  const rewardUnlocked = confirmed >= CONFIG.reward50Threshold;
  return {
    enabled: CONFIG.enabled(),
    live: CONFIG.live(),
    rulesPageLabel: CONFIG.live() ? 'Official Rules' : 'Draft Official Rules',
    blocked,
    emailVerified: Boolean(user.emailVerified),
    verifyMessage: user.emailVerified ? null : 'Verify your email to start earning points.',
    email,
    confirmed,
    pending,
    total: confirmed,
    listings: rows.sort((a, b) => new Date(b.postedAt || 0) - new Date(a.postedAt || 0)).map((r) => ({
      listingId: r.listingId, title: r.title, status: r.status, points: r.status === 'confirmed' || r.status === 'pending' ? r.points : 0,
      postedAt: r.postedAt, reason: r.reason || null,
    })),
    progress50: { have: Math.min(confirmed, CONFIG.reward50Threshold), need: CONFIG.reward50Threshold },
    progress100: { have: Math.min(confirmed, CONFIG.drawingThreshold), need: CONFIG.drawingThreshold },
    reward50: {
      threshold: CONFIG.reward50Threshold,
      label: CONFIG.reward50Label,
      months: CONFIG.reward50Months,
      unlocked: rewardUnlocked,
      claimed: Boolean(claim),
      claimedAt: claim ? claim.at : null,
      premiumUntil: claim ? claim.premiumUntil : (user.premiumUntil || null),
      limit: CONFIG.reward50Limit,
    },
    drawing: {
      threshold: CONFIG.drawingThreshold,
      entered,
      date: CONFIG.drawingDateLabel,
      message: entered ? CONFIG.drawingEnteredCopy : null,
    },
    promoStart: new Date(startMs).toISOString(),
    promoEnd: new Date(endMs).toISOString(),
    bannerCopy: CONFIG.bannerCopy,
    maxPointsPerDay: CONFIG.maxPointsPerDay,
    pendingHours: CONFIG.pendingHours,
    now: new Date(now).toISOString(),
  };
}

function claimReward50({ user, auth, listings = [], reports = [], exchanges = [], now = Date.now() }) {
  if (!CONFIG.enabled()) throw fail(404, 'The points program is not open.');
  if (!user) throw fail(401, 'Log in first.');
  if (!user.emailVerified) throw fail(403, 'Verify your email to start earning points.');
  reconcileUser({ user, listings, reports, exchanges, now });
  const fresh = read();
  const { confirmed } = totalsFor(fresh.entries, user.id);
  if (confirmed < CONFIG.reward50Threshold) throw fail(400, 'You need 50 confirmed points to claim this reward.');
  if (claim50For(fresh.entries, user.id)) throw fail(409, 'This account already claimed the 50-point reward.');

  // Local Premium time only: no new Stripe subscription, no charge, no auto-renew of the reward.
  // If the person already has paid Premium, stack 12 months after the current paid period ends.
  const sub = user.subscription || {};
  const paidEnd = ['active', 'trialing', 'canceling'].includes(sub.status) && sub.currentPeriodEnd
    ? Date.parse(sub.currentPeriodEnd) : 0;
  const existing = user.premiumUntil ? Date.parse(user.premiumUntil) : 0;
  const base = Math.max(now, Number.isFinite(existing) ? existing : 0, Number.isFinite(paidEnd) ? paidEnd : 0);
  const premiumUntil = addMonths(new Date(base), CONFIG.reward50Months).toISOString();
  const method = paidEnd > now ? 'stacked-after-paid' : 'local';
  auth.updateUser(user.id, {
    premiumUntil,
    pointsReward50: { claimedAt: nowIso(now), months: CONFIG.reward50Months, method, premiumUntil, autoRenew: false },
  });
  append(fresh, {
    type: 'claim50', userId: user.id, email: normEmail(user.email), months: CONFIG.reward50Months,
    premiumUntil, method, autoRenew: false, now,
  });
  return { ok: true, premiumUntil, method, months: CONFIG.reward50Months, autoRenew: false };
}

function voidPoints({ admin, userId, listingId, reason, listings, reports, exchanges, now = Date.now() }) {
  if (!userId) throw fail(400, 'Choose an account.');
  const data = read();
  const states = listingStates(data.entries, userId).filter((s) => s.status === 'pending' || s.status === 'confirmed');
  const targets = listingId ? states.filter((s) => s.listingId === listingId) : states;
  if (!targets.length) throw fail(404, 'No points to void for that account.');
  const userEmail = (targets[0] && data.entries.find((e) => e.userId === userId && e.email)?.email) || '';
  for (const s of targets) {
    append(data, {
      type: 'void', userId, email: userEmail, listingId: s.listingId, title: s.title,
      points: -(s.points || 1), reason: String(reason || 'admin-void').slice(0, 200), adminId: admin && admin.id, now,
    });
  }
  const user = { id: userId, email: userEmail };
  maybeRevokeDrawing(data, user, userEmail, listings, reports, exchanges, now);
  return { ok: true, voided: targets.length };
}

function addMailIn({ admin, name, email, address, phone, dob, now = Date.now() }) {
  const em = normEmail(email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) throw fail(400, 'Enter a valid email address.');
  const fullName = String(name || '').trim().slice(0, 80);
  if (fullName.length < 2) throw fail(400, 'Enter the entrant name.');
  const data = read();
  if (drawingEntries(data.entries).some((e) => e.email === em)) throw fail(409, 'That email already has a drawing entry.');
  const row = append(data, {
    type: 'mailin', email: em, name: fullName, source: 'mailin',
    address: String(address || '').trim().slice(0, 200),
    phone: String(phone || '').trim().slice(0, 40),
    dob: String(dob || '').trim().slice(0, 20),
    adminId: admin && admin.id, now,
  });
  return { ok: true, entry: { email: row.email, name: row.name, source: 'mailin', at: row.at } };
}

function leaderboard(users) {
  const data = read();
  const byId = Object.fromEntries((users || []).map((u) => [u.id, u]));
  const ids = [...new Set(data.entries.filter((e) => e.userId).map((e) => e.userId))];
  return ids.map((id) => {
    const { confirmed, pending } = totalsFor(data.entries, id);
    const u = byId[id] || {};
    return { userId: id, email: u.email || '', name: u.name || '', confirmed, pending, emailVerified: Boolean(u.emailVerified) };
  }).filter((r) => r.confirmed || r.pending).sort((a, b) => b.confirmed - a.confirmed || b.pending - a.pending);
}

function ledger({ limit = 500 } = {}) {
  const data = read();
  return data.entries.slice(-Math.max(1, Math.min(limit, 5000))).reverse();
}

function eligibleEntrants() {
  return drawingEntries(read().entries).map((e) => ({
    email: e.email, name: e.name || '', source: e.source || (e.type === 'mailin' ? 'mailin' : 'points'),
    enteredAt: e.at, userId: e.userId || '',
  }));
}

function exportCsv() {
  const rows = eligibleEntrants();
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return ['email,name,source,enteredAt,userId', ...rows.map((r) => [r.email, r.name, r.source, r.enteredAt, r.userId].map(esc).join(','))].join('\n') + '\n';
}

function runDrawing({ admin, now = Date.now() } = {}) {
  const data = read();
  const already = [...data.entries].reverse().find((e) => e.type === 'drawing_result');
  if (already) throw fail(409, 'A drawing result is already recorded.');
  const pool = eligibleEntrants();
  if (!pool.length) throw fail(400, 'There are no eligible drawing entries.');
  const winner = pool[crypto.randomInt(pool.length)];
  const row = append(data, {
    type: 'drawing_result', email: winner.email, name: winner.name, source: winner.source,
    userId: winner.userId, entrants: pool.length, adminId: admin && admin.id, now,
  });
  return { ok: true, winner: { email: winner.email, name: winner.name, source: winner.source }, entrants: pool.length, at: row.at };
}

function drawingResult() {
  return [...read().entries].reverse().find((e) => e.type === 'drawing_result') || null;
}

function reconcileAll({ users, listings, reports = [], exchanges = [], now = Date.now() }) {
  for (const user of users || []) reconcileUser({ user, listings, reports, exchanges, now });
}

// Local preview only: write labeled sample ledger rows so the My points UI can be screenshotted
// at 0, 37 pending, and 100 confirmed. Never called on production paths.
function seedPreviewLedger({ zero, pendingUser, hundredUser, pendingListings, hundredListings, now = Date.now() }) {
  const data = read();
  promoStartMs(data);
  const addPending = (user, listing) => {
    append(data, {
      type: 'pending', userId: user.id, email: normEmail(user.email), listingId: listing.id, title: listing.title,
      points: 1, postedAt: listing.postedAt, day: chicagoDayKey(Date.parse(listing.postedAt) || now),
      previewSample: true, now,
    });
  };
  for (const listing of pendingListings || []) addPending(pendingUser, listing);
  for (const listing of hundredListings || []) {
    addPending(hundredUser, listing);
    append(data, {
      type: 'confirm', userId: hundredUser.id, email: normEmail(hundredUser.email), listingId: listing.id,
      title: listing.title, points: 1, reason: 'held-48h', previewSample: true, now,
    });
  }
  if (hundredUser) maybeEnterDrawing(data, hundredUser, normEmail(hundredUser.email), now);
  return { zero: zero && zero.email, pending: (pendingListings || []).length, hundred: (hundredListings || []).length };
}

function publicConfig() {
  const data = read();
  const startMs = promoStartMs(data);
  return {
    enabled: CONFIG.enabled(),
    live: CONFIG.live(),
    bannerCopy: CONFIG.bannerCopy,
    rulesLinkLabel: CONFIG.live() ? 'Official Rules' : 'See the draft rules',
    rulesPageLabel: CONFIG.live() ? 'Official Rules' : 'Draft Official Rules',
    promoStart: new Date(startMs).toISOString(),
    promoEnd: new Date(promoEndMs()).toISOString(),
    drawingDate: CONFIG.drawingDateLabel,
    reward50Label: CONFIG.reward50Label,
    pendingHours: CONFIG.pendingHours,
    maxPointsPerDay: CONFIG.maxPointsPerDay,
  };
}

module.exports = {
  FILE, read, promoStartMs, ensurePromoStart, reconcileUser, summary, claimReward50, voidPoints, addMailIn,
  leaderboard, ledger, eligibleEntrants, exportCsv, runDrawing, drawingResult, publicConfig,
  totalsFor, listingStates, hasPhoto, addMonths, chicagoDayKey, reconcileAll, seedPreviewLedger,
};
