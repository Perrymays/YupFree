// Moderation helper (no admin UI yet). Run on the server against the same DATA_DIR:
//   node scripts/moderate.js reports                    list reported reviews
//   node scripts/moderate.js remove-review <exchangeId> hide a review from the public profile
//   node scripts/moderate.js void-pickup <exchangeId>   fake pickup/review: removed from rating AND rewards
//   node scripts/moderate.js clear-flags <exchangeId>   clear a false-positive same-IP/device flag
//   node scripts/moderate.js photo-reports              list reported profile photos
//   node scripts/moderate.js remove-photo <userId>      delete a user's profile photo (they must upload a new one)
//   node scripts/moderate.js restore-photo <userId>     un-suspend a photo that was auto-hidden after reports and close its reports
//   node scripts/moderate.js revoke-rewards <userId>    stop an account earning rewards and drop reward Premium time
const ex = require('../src/exchanges');
const auth = require('../src/auth');
const { load } = require('../src/store');
const [cmd, id] = process.argv.slice(2);
const done = (ok) => { console.log(ok ? 'done' : 'not found'); process.exit(ok ? 0 : 1); };
if (cmd === 'reports') { for (const r of load('review-reports.json', [])) { const x = ex.all().find((y) => y.id === r.exchangeId); console.log(r.at, r.exchangeId, `"${r.reason}"`, '=>', x ? `${x.rating}★ "${x.review}"` : '?'); } process.exit(0); }
if (cmd === 'photo-reports') { for (const r of load('photo-reports.json', [])) console.log(r.at, r.closed ? '[closed]' : '[open]', 'user', r.userId, 'reported by', r.by, `"${r.reason}"`); process.exit(0); }
if (cmd === 'remove-photo') { const u = auth.users().find((x) => x.id === id); if (!u) done(false); require('../src/profile-photo').remove(u.photo && u.photo.file); auth.updateUser(id, { photo: undefined }); done(true); }
if (cmd === 'restore-photo') { const u = auth.users().find((x) => x.id === id); if (!u || !u.photo) done(false); auth.updateUser(id, { photo: { ...u.photo, suspended: false } }); const { save } = require('../src/store'); save('photo-reports.json', load('photo-reports.json', []).map((r) => (r.userId === id ? { ...r, closed: true } : r))); done(true); }
if (cmd === 'remove-review') done(ex.moderation.removeReview(id));
if (cmd === 'void-pickup') done(ex.moderation.voidPickup(id));
if (cmd === 'clear-flags') done(ex.moderation.clearFlags(id));
if (cmd === 'revoke-rewards') { const u = auth.users().find((x) => x.id === id); if (!u) done(false); auth.updateUser(id, { premiumUntil: undefined, rewards: { ...(u.rewards || {}), revoked: true } }); done(true); }
console.log('usage: see header of scripts/moderate.js'); process.exit(1);
