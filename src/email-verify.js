// Account email verification for the points program. Tokens are signed, single-use, and expire after 48 hours.
const crypto = require('crypto');
const tokens = require('./tokens');

const VERIFY_TTL_MS = 48 * 3600e3;
const KIND = 'everify';

const isVerified = (user) => Boolean(user && user.emailVerified === true);

function issue(user, auth) {
  const nonce = crypto.randomBytes(16).toString('hex');
  const updated = auth.updateUser(user.id, {
    emailVerified: Boolean(user.emailVerified),
    emailVerifyNonce: nonce,
    emailVerifySentAt: new Date().toISOString(),
  }) || { ...user, emailVerifyNonce: nonce };
  const token = tokens.makeExpiring(KIND, `${user.id}_${nonce}`, VERIFY_TTL_MS);
  return { token, user: updated };
}

function consume(token, auth, now = Date.now()) {
  const raw = tokens.verifyExpiring(token, KIND, now);
  if (!raw) return { ok: false, reason: 'invalid-or-expired' };
  const cut = String(raw).indexOf('_');
  if (cut < 1) return { ok: false, reason: 'invalid-or-expired' };
  const userId = raw.slice(0, cut);
  const nonce = raw.slice(cut + 1);
  const user = auth.users().find((u) => u.id === userId);
  if (!user) return { ok: false, reason: 'invalid-or-expired' };
  if (user.emailVerified) return { ok: true, already: true, user };
  if (!nonce || user.emailVerifyNonce !== nonce) return { ok: false, reason: 'used-or-replaced' };
  const updated = auth.updateUser(user.id, {
    emailVerified: true,
    emailVerifiedAt: new Date(now).toISOString(),
    emailVerifyNonce: undefined,
  });
  try {
    const community = require('./sources/community');
    for (const listing of community.all()) {
      if (listing.userId === user.id && !listing.pointsIneligible) community.update(listing.id, { pointsIneligible: true });
    }
  } catch { /* points stay gated even if listing flags cannot be written */ }
  return { ok: true, user: updated };
}

module.exports = { VERIFY_TTL_MS, isVerified, issue, consume };
