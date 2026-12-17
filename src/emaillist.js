// Opt-in marketing email list (double opt-in ready). Nothing is sent from here until an email provider
// is configured (see src/email.js). Each entry records: consent text + version, timestamp, source, hashed IP.
// Statuses: pending (consented, not yet confirmed) -> subscribed (clicked the confirmation link) -> unsubscribed.
const crypto = require('crypto');
const { load, save } = require('./store');
const tokens = require('./tokens');
const FILE = 'email-list.json';
const CONSENT_TEXT = 'Yes, email me YupFree news and tips. I can unsubscribe at any time.';
const all = () => load(FILE, []);
const norm = (e) => String(e || '').trim().toLowerCase();
const valid = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(e) && e.length <= 160;
const fail = (status, error) => Object.assign(new Error(error), { status, error });
const now = () => new Date().toISOString();

function subscribe({ email, consent, source, ipHash, userId, termsVersion }) {
  email = norm(email);
  if (!valid(email)) throw fail(400, 'Enter a valid email address.');
  if (consent !== true) throw fail(400, 'Please tick the box to say you want to receive emails from us.');
  const list = all(); let e = list.find((x) => x.email === email);
  const ev = { at: now(), source: ['footer', 'account'].includes(source) ? source : 'other', ipHash };
  if (!e) { e = { id: `e-${crypto.randomUUID().slice(0, 10)}`, email, status: 'pending', events: [] }; list.push(e); }
  else if (e.status === 'subscribed') { e.events.push({ ...ev, note: 'already subscribed' }); save(FILE, list); return { entry: e, created: false }; }
  if (e.status === 'unsubscribed') e.confirmationSentAt = undefined; // explicit new consent after an opt-out: a fresh confirmation is due
  e.status = e.status === 'subscribed' ? 'subscribed' : 'pending';
  Object.assign(e, { consentAt: ev.at, consentText: CONSENT_TEXT, consentVersion: termsVersion || '', source: ev.source, ipHash, userId: userId || e.userId, unsubscribedAt: undefined });
  e.events.push({ ...ev, note: 'opt-in' }); save(FILE, list);
  return { entry: e, created: true };
}
// A pending address gets a confirmation email when it has none yet, or the last one is over 24h old (so re-submitting the
// form can never be used to spam someone). Entries with `hold: true` (e.g. imported/legacy signups) are never emailed automatically.
const CONFIRM_RESEND_MS = 24 * 3600e3;
const needsConfirmation = (e, nowMs = Date.now()) => Boolean(e && e.status === 'pending' && !e.hold && (!e.confirmationSentAt || nowMs - Date.parse(e.confirmationSentAt) > CONFIRM_RESEND_MS));
function markConfirmationSent(id) { const list = all(); const e = list.find((x) => x.id === id); if (!e) return; e.confirmationSentAt = now(); e.events.push({ at: e.confirmationSentAt, note: 'confirmation-email-sent' }); save(FILE, list); }
function find(id) { return all().find((x) => x.id === id); }
function setStatus(id, status) {
  const list = all(); const e = list.find((x) => x.id === id); if (!e) return null;
  e.status = status; const at = now();
  if (status === 'subscribed') e.confirmedAt = at; if (status === 'unsubscribed') e.unsubscribedAt = at;
  e.events.push({ at, note: status }); save(FILE, list); return e;
}
const unsubscribeToken = (e) => tokens.make('unsub', e.id), confirmToken = (e) => tokens.make('confirm', e.id);
const unsubscribe = (token) => { const id = tokens.verify(token, 'unsub'); return id ? setStatus(id, 'unsubscribed') : null; };
const confirm = (token) => { const id = tokens.verify(token, 'confirm'); const e = id && find(id); return e && e.status !== 'unsubscribed' ? setStatus(id, 'subscribed') : null; };

// CSV for a server-side export (never exposed over HTTP). Default: people we may email = subscribed + pending.
function csv({ statuses = ['subscribed', 'pending'] } = {}) {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['email', 'status', 'consent_at', 'confirmed_at', 'unsubscribed_at', 'source', 'ip_hash', 'consent_version', 'consent_text'];
  const rows = all().filter((e) => statuses.includes(e.status)).map((e) => [e.email, e.status, e.consentAt, e.confirmedAt, e.unsubscribedAt, e.source, e.ipHash, e.consentVersion, e.consentText].map(q).join(','));
  return [head.join(','), ...rows].join('\n') + '\n';
}
module.exports = { CONSENT_TEXT, subscribe, find, all, setStatus, unsubscribe, confirm, needsConfirmation, markConfirmationSent, unsubscribeToken, confirmToken, csv, norm, valid };
