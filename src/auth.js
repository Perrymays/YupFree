const crypto = require('crypto');
const { load, save } = require('./store');
const SECRET = process.env.SESSION_SECRET || 'dev-only-change-me';
const TERMS_VERSION = '2026-12-05';

function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(pw, salt, 32).toString('hex')}`;
}
function checkPassword(pw, stored) {
  const [salt, h] = String(stored).split(':');
  const test = crypto.scryptSync(pw, salt, 32).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(test, 'hex'));
}
function sign(v) { return `${v}.${crypto.createHmac('sha256', SECRET).update(v).digest('base64url')}`; }
function unsign(s) { const i = String(s).lastIndexOf('.'); if (i < 0) return null; const v = s.slice(0, i); return sign(v) === s ? v : null; }
function parseCookies(req) { return Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=').map(decodeURIComponent)).filter((p) => p[0])); }

const users = () => load('users.json', []);
const saveUsers = (u) => save('users.json', u);
// Never exposes the password hash or the stored photo file name; tells the browser whether a (non-suspended) photo exists.
function publicUser(u) { if (!u) return null; const { password, photo, emailVerifyNonce, ...rest } = u; return { ...rest, hasPhoto: hasPhoto(u), emailVerified: Boolean(u.emailVerified) }; }
const hasPhoto = (u) => Boolean(u && u.photo && u.photo.file && !u.photo.suspended);

function currentUser(req) {
  const id = unsign(parseCookies(req).fr_session || '');
  return id ? users().find((u) => u.id === id) || null : null;
}
const SECURE = /^https:/i.test(process.env.BASE_URL || '') ? '; Secure' : '';
function setSession(res, user) {
  res.append('Set-Cookie', `fr_session=${encodeURIComponent(sign(user.id))}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}${SECURE}`);
}
function clearSession(res) { res.append('Set-Cookie', 'fr_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' + SECURE); }
function updateUser(id, patch) {
  const all = users(); const i = all.findIndex((u) => u.id === id); if (i < 0) return null;
  all[i] = { ...all[i], ...patch }; saveUsers(all); return all[i];
}
function isPremium(u) {
  if (!u) return false;
  if (['active', 'trialing'].includes(u.subscription?.status)) return true;
  if (u.subscription?.status === 'canceling' && new Date(u.subscription.currentPeriodEnd) > new Date()) return true;
  // Free Premium time earned through the listing rewards program (see src/rewards.js).
  return Boolean(u.premiumUntil && new Date(u.premiumUntil) > new Date());
}

module.exports = { hasPhoto, TERMS_VERSION, hashPassword, checkPassword, users, saveUsers, publicUser, currentUser, setSession, clearSession, updateUser, isPremium, parseCookies };
