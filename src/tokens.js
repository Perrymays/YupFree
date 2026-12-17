// Signed tokens for email links. Non-expiring format: kind.id.signature
// Short-lived format (intro-email photo links): kind.id.exp.signature, where exp is a unix-seconds expiry.
const crypto = require('crypto');
const SECRET = () => process.env.SESSION_SECRET || 'dev-only-change-me';
const hmac = (body) => crypto.createHmac('sha256', SECRET()).update(body).digest('base64url').slice(0, 32);
const equal = (a, b) => { const A = Buffer.from(a), B = Buffer.from(b); return A.length === B.length && crypto.timingSafeEqual(A, B); };

const make = (kind, id) => `${kind}.${id}.${hmac(`${kind}.${id}`)}`;
function verify(token, kind) {
  const [k, id, s] = String(token || '').split('.');
  if (k !== kind || !id || !s) return null;
  return equal(s, hmac(`${k}.${id}`)) ? id : null;
}

const PHOTO_LINK_TTL_MS = 14 * 86400e3; // intro-email photos: 14 days
function makeExpiring(kind, id, ttlMs = PHOTO_LINK_TTL_MS, now = Date.now()) {
  const exp = Math.floor((now + ttlMs) / 1000);
  return `${kind}.${id}.${exp}.${hmac(`${kind}.${id}.${exp}`)}`;
}
function verifyExpiring(token, kind, now = Date.now()) {
  const [k, id, exp, s] = String(token || '').split('.');
  if (k !== kind || !id || !/^\d+$/.test(exp) || !s) return null;
  if (Number(exp) * 1000 < now) return null;
  return equal(s, hmac(`${k}.${id}.${exp}`)) ? id : null;
}

module.exports = { make, verify, makeExpiring, verifyExpiring, PHOTO_LINK_TTL_MS };
