// "Alert me when it's free" / wanted-item alerts (Premium): match YupFree community listings AND
// Trash Nothing posts from the official API, inside the chosen location + radius and keywords.
//   * keywords: every keyword/phrase (comma-separated) must appear in the title/description/category
//   * identifiers (brand, model, size, color): each filled-in field must match; commas inside a field are alternatives ("gray, grey")
//   * exclude words: if any appears, the listing is skipped
//   * within the chosen ZIP + radius, posted by someone other than the alert owner
// Words match whole words only (plurals ok), so "bed" does not match "bedding" and "2x4" matches "2x4".
const crypto = require('crypto');
const { load, save } = require('./store');
const { resolveLocation, milesBetween } = require('./geo');

const FILE = 'wanted.json', NOTES = 'notifications.json';
const MAX_ALERTS = 10, MAX_NOTES_PER_USER = 100, BACKLOG_MS = 7 * 86400e3;
const FIELDS = ['brand', 'model', 'size', 'color'];
const fail = (status, error) => Object.assign(new Error(error), { status, error });

const all = () => load(FILE, []);
const persist = (l) => save(FILE, l);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const clean = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
const ALLOWED_RADII = [5, 10, 25, 50, 100];
const DEFAULT_RADIUS = 25;
const splitParts = (s) => (Array.isArray(s) ? s : String(s || '').split(/[,\n;]+/)).map((x) => clean(x).replace(/[^a-z0-9 .'"/x-]/g, '').trim()).filter(Boolean);
const split = (s, max = 10, len = 40) => [...new Set(splitParts(s))].slice(0, max).map((x) => x.slice(0, len));
function parseKeywords(s, max = 10, len = 40) {
  const keywords = [...new Set(splitParts(s))].map((x) => x.slice(0, len));
  if (keywords.length > max) throw fail(400, `You can enter up to ${max} keywords.`);
  return keywords;
}
function snapRadius(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return DEFAULT_RADIUS;
  return ALLOWED_RADII.reduce((best, a) => Math.abs(a - x) < Math.abs(best - x) ? a : best, DEFAULT_RADIUS);
}

function termRegex(term) {
  const body = esc(term).replace(/\s+/g, '[\\s-]+');
  return new RegExp(`(?<![a-z0-9])${body}(?:s|es)?(?![a-z0-9])`);
}
const haystack = (l) => clean(`${l.title} ${l.description} ${l.category || ''} ${l.condition || ''}`);

/** Does this listing satisfy the alert's words (not distance)? */
function textMatches(alert, listing) {
  const h = haystack(listing);
  if (!(alert.keywords || []).every((k) => termRegex(k).test(h))) return false;
  for (const f of FIELDS) {
    const alts = (alert.identifiers && alert.identifiers[f]) || [];
    if (alts.length && !alts.some((a) => termRegex(a).test(h))) return false;
  }
  if ((alert.exclude || []).some((x) => termRegex(x).test(h))) return false;
  return true;
}
function isLive(l) {
  if (!l || l.removed || l.pickedUpAt || l.status === 'unavailable') return false;
  return l.source === 'community' || l.source === 'trashnothing';
}
function matches(alert, listing) {
  if (!isLive(listing) || listing.userId === alert.userId) return false;
  if (listing.lat == null || milesBetween({ lat: alert.lat, lon: alert.lon }, { lat: listing.lat, lon: listing.lon }) > alert.radius) return false;
  return textMatches(alert, listing);
}

function validate(input) {
  const name = String(input.name || '').trim().slice(0, 80);
  if (name.length < 2) throw fail(400, 'Give your wanted item a name (for example “Queen bed frame”).');
  const keywords = parseKeywords(input.keywords);
  if (!keywords.length) throw fail(400, 'Add at least one required keyword. All of them must appear in a listing before we notify you.');
  const identifiers = {};
  for (const f of FIELDS) { const v = split(input.identifiers && input.identifiers[f], 6, 40); if (v.length) identifiers[f] = v; }
  const exclude = split(input.exclude, 10);
  const loc = resolveLocation(String(input.zip || ''));
  if (!loc || (loc.kind !== 'zip' && loc.kind !== 'city')) throw fail(400, 'Enter the ZIP code, or the city and state (like Denver, CO), to watch.');
  const radius = snapRadius(input.radius === undefined || input.radius === '' ? DEFAULT_RADIUS : input.radius);
  return { name, keywords, identifiers, exclude, zip: loc.code, label: loc.label, lat: loc.lat, lon: loc.lon, radius, email: input.email !== false };
}

function create(user, input, now = Date.now()) {
  const list = all();
  if (list.filter((a) => a.userId === user.id).length >= MAX_ALERTS) throw fail(400, `You can have up to ${MAX_ALERTS} wanted-item alerts. Delete one to add another.`);
  const v = validate(input);
  const a = { id: `w-${crypto.randomUUID().slice(0, 8)}`, userId: user.id, ...v, paused: false, createdAt: new Date(now).toISOString(), lastScanAt: new Date(now).toISOString(), matchedIds: [], matchCount: 0 };
  persist([...list, a]); return a;
}
const forUser = (userId) => all().filter((a) => a.userId === userId);
function patch(id, userId, p) { const list = all(); const a = list.find((x) => x.id === id && x.userId === userId); if (!a) throw fail(404, 'Alert not found.'); Object.assign(a, p); persist(list); return a; }
function remove(id, userId) { const list = all(); if (!list.some((x) => x.id === id && x.userId === userId)) throw fail(404, 'Alert not found.'); persist(list.filter((x) => !(x.id === id && x.userId === userId))); }
const status = (alert, premium) => (!premium ? 'lapsed' : alert.paused ? 'paused' : 'active');

/** Listings that already match right now (shown once when an alert is created; no notification). */
const currentMatches = (alert, listings) => listings.filter((l) => matches(alert, l));

/**
 * Notify for new matches. Premium lapse or a pause stops alerts (lastScanAt does not advance), and when
 * they resume we look back at most 7 days. deps: { users, listings, isPremium(user), onMatch(user, alert, listing) }
 */
function scan({ listings, users, isPremium, onMatch, only, now = Date.now() }) {
  const list = all(); let changed = false, sent = 0;
  const byId = Object.fromEntries(users.map((u) => [u.id, u]));
  for (const a of list) {
    const user = byId[a.userId];
    if (!user || status(a, isPremium(user)) !== 'active') continue;
    const since = Math.max(new Date(a.lastScanAt).getTime(), now - BACKLOG_MS);
    const cands = only ? [only] : listings.filter((l) => { const t = Date.parse(l.postedAt); return !Number.isFinite(t) || t > since; });
    for (const l of cands) {
      if (a.matchedIds.includes(l.id) || !matches(a, l)) continue;
      a.matchedIds.push(l.id); a.matchCount = (a.matchCount || 0) + 1; a.lastMatchAt = new Date(now).toISOString(); changed = true; sent++;
      onMatch(user, a, l);
    }
    if (!only) { a.lastScanAt = new Date(now).toISOString(); changed = true; }
    a.matchedIds = a.matchedIds.slice(-500);
  }
  if (changed) persist(list);
  return sent;
}

// ---- In-app notifications ----
const notes = { all: () => load(NOTES, []) };
notes.add = (n) => {
  const rec = { id: `n-${crypto.randomUUID().slice(0, 8)}`, at: new Date().toISOString(), read: false, ...n };
  const list = notes.all(); list.push(rec);
  const mine = list.filter((x) => x.userId === n.userId);
  save(NOTES, mine.length > MAX_NOTES_PER_USER ? list.filter((x) => x.userId !== n.userId || mine.slice(-MAX_NOTES_PER_USER).includes(x)) : list);
  return rec;
};
notes.forUser = (userId) => notes.all().filter((n) => n.userId === userId).sort((a, b) => b.at.localeCompare(a.at));
notes.unread = (userId) => notes.all().filter((n) => n.userId === userId && !n.read).length;
notes.markRead = (userId) => { const list = notes.all(); let c = 0; for (const n of list) if (n.userId === userId && !n.read) { n.read = true; c++; } if (c) save(NOTES, list); return c; };
notes.patch = (id, p) => { const list = notes.all(); const n = list.find((x) => x.id === id); if (n) { Object.assign(n, p); save(NOTES, list); } };

module.exports = { MAX_ALERTS, FIELDS, ALLOWED_RADII, DEFAULT_RADIUS, parseKeywords, snapRadius, matches, textMatches, validate, create, forUser, patch, remove, status, currentMatches, scan, notes, all };
