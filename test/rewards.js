// Unit tests for the listing rewards program (no server, no network).
const assert = require('assert');
process.env.REWARDS = 'on';
const R = require('../src/rewards');
let failed = 0;
const t = (name, fn) => Promise.resolve().then(fn).then(() => console.log('PASS ', name)).catch((e) => { failed++; console.log('FAIL ', name, '-', e.stack || e.message); });
const DAY = 86400000, NOW = Date.parse('2026-12-01T12:00:00Z');
const iso = (msAgo) => new Date(NOW - msAgo).toISOString();
const DESC = 'Solid wood piece in good shape, a few scratches, easy porch pickup after 5pm.';
let n = 0;
const listing = (o = {}) => ({ id: `c-${++n}`, userId: 'u1', title: `Item number ${n} free`, description: `${DESC} Variant ${n}.`, image: '/uploads/x.jpg', hasPhoto: true, postedAt: iso(3 * DAY), ...o });
// A completed giveaway = listing + confirmed pickup by a different user (rating 5 by default, 1 day after posting).
let rn = 0;
const exchange = (l, o = {}) => ({ id: `x-${++n}`, listingId: l.id, posterId: l.userId, requesterId: `r${o.r ?? ++rn}`, status: 'confirmed', rating: 5, review: 'Great', flags: [], confirmedAt: new Date(new Date(l.postedAt).getTime() + DAY).toISOString(), ...o });
const giveaways = (k, lo, xo) => { const ls = Array.from({ length: k }, () => listing(lo)); return { ls, xs: ls.map((l) => exchange(l, xo)) }; };
const many = (k, o) => giveaways(k, o).ls; // listings only (no pickups)
const user = (o = {}) => ({ id: 'u1', subscription: { status: 'free' }, ...o });

(async () => {
  const calc = (g, extra = {}, u = user()) => R.compute({ user: u, listings: g.ls, exchanges: g.xs, reports: [], now: NOW, ...extra });
  await t('flag is off unless REWARDS=on', () => { delete process.env.REWARDS; assert.strictEqual(R.enabled(), false); process.env.REWARDS = 'on'; assert.strictEqual(R.enabled(), true); });
  await t('tiers: 10 = 1 month, 40 = 4, 50 = free year (12), 60 = 13', () => {
    assert.deepStrictEqual([0, 9, 10, 20, 40, 49, 50, 60, 100].map(R.monthsEarned), [0, 0, 1, 2, 4, 4, 12, 13, 24]);
  });
  await t('a listing with no pickup never counts (even after 24h+); selected-but-unconfirmed shows as awaiting', () => {
    const l1 = listing(), l2 = listing();
    const x = exchange(l2, { status: 'selected', rating: undefined, confirmedAt: undefined });
    const r = R.approvedListingIds({ userId: 'u1', listings: [l1, l2], exchanges: [x], reports: [], now: NOW });
    assert.deepStrictEqual(r.approved, []); assert.deepStrictEqual(r.awaiting, [l2.id]);
  });
  await t('a confirmed pickup with 3+ stars from a different user counts', () => {
    assert.strictEqual(calc(giveaways(1)).progress.approved, 1);
    const g = giveaways(1, {}, { rating: 3 }); assert.strictEqual(calc(g).progress.approved, 1);
  });
  await t('ratings of 1 or 2 stars do not count toward rewards', () => {
    assert.strictEqual(calc(giveaways(2, {}, { rating: 2 })).progress.approved, 0);
    assert.strictEqual(calc(giveaways(1, {}, { rating: 1 })).progress.approved, 0);
  });
  await t('the recipient can never be the poster’s own account', () => {
    const g = giveaways(1, {}, { r: 'u1' }); g.xs[0].requesterId = 'u1';
    assert.strictEqual(calc(g).progress.approved, 0);
  });
  await t('someone else’s pickup record cannot be claimed (poster mismatch)', () => {
    const g = giveaways(1); g.xs[0].posterId = 'u2'; assert.strictEqual(calc(g).progress.approved, 0);
  });
  await t('flagged (same device / same network) or voided pickups do not count', () => {
    assert.strictEqual(calc(giveaways(1, {}, { flags: ['same-device'] })).progress.approved, 0);
    assert.strictEqual(calc(giveaways(1, {}, { flags: ['same-ip'] })).progress.approved, 0);
    assert.strictEqual(calc(giveaways(1, {}, { voided: true })).progress.approved, 0);
  });
  await t('listing must have been posted at least 1 hour before the pickup was confirmed', () => {
    const l = listing({ postedAt: iso(2 * DAY) });
    const fast = exchange(l, { confirmedAt: new Date(new Date(l.postedAt).getTime() + 30 * 60e3).toISOString() });
    assert.strictEqual(calc({ ls: [l], xs: [fast] }).progress.approved, 0);
    const ok = exchange(l, { confirmedAt: new Date(new Date(l.postedAt).getTime() + 61 * 60e3).toISOString() });
    assert.strictEqual(calc({ ls: [l], xs: [ok] }).progress.approved, 1);
  });
  await t('no 24-hour wait any more: a pickup confirmed 2 hours after posting counts immediately', () => {
    const l = listing({ postedAt: iso(3 * 3600e3) });
    const x = exchange(l, { confirmedAt: iso(1 * 3600e3) });
    assert.strictEqual(calc({ ls: [l], xs: [x] }).progress.approved, 1);
  });
  await t('photo and real description are still required', () => {
    assert.strictEqual(calc(giveaways(1, { hasPhoto: false, image: '/img/sofa.jpg' })).progress.approved, 0);
    assert.strictEqual(calc(giveaways(1, { description: 'nice chair' })).progress.approved, 0);
  });
  await t('reported listings, and listings removed before pickup, do not count; removed AFTER pickup still counts', () => {
    const g = giveaways(3); const rep = [{ id: g.ls[0].id }];
    g.ls[1].removed = true;            // removed, never picked up
    g.ls[2].removed = true; g.ls[2].pickedUpAt = iso(DAY); // given away, then removed
    const r = R.compute({ user: user(), listings: g.ls, exchanges: g.xs, reports: rep, now: NOW });
    assert.strictEqual(r.progress.approved, 1);
  });
  await t('duplicates of your own recent listing do not count', () => {
    const a = listing({ title: 'Oak dresser', postedAt: iso(5 * DAY) }), b = listing({ title: 'Oak  Dresser!', postedAt: iso(4 * DAY) });
    const xs = [exchange(a), exchange(b)];
    assert.strictEqual(calc({ ls: [a, b], xs }).progress.approved, 1);
  });
  await t('the same recipient counts for at most 2 of your giveaways', () => {
    const g = giveaways(4, {}, { r: 'same' }); g.xs.forEach((x) => { x.requesterId = 'same'; });
    assert.strictEqual(calc(g).progress.approved, R.MAX_PER_RECIPIENT);
  });
  await t('other people’s listings are ignored', () => {
    assert.strictEqual(calc(giveaways(2, { userId: 'u2' })).progress.approved, 0);
  });
  await t('approved giveaways stay counted after the listing is removed; moderators can void them', () => {
    const g = giveaways(1);
    const first = R.approvedListingIds({ userId: 'u1', listings: g.ls, exchanges: g.xs, reports: [], now: NOW });
    const later = R.approvedListingIds({ userId: 'u1', listings: [{ ...g.ls[0], removed: true }], exchanges: g.xs, reports: [], known: first.approved, now: NOW });
    assert.deepStrictEqual(later.approved, [g.ls[0].id]);
    const voided = R.approvedListingIds({ userId: 'u1', listings: g.ls, exchanges: [{ ...g.xs[0], voided: true }], reports: [], known: first.approved, now: NOW });
    assert.deepStrictEqual(voided.approved, []);
  });
  await t('progress data: 7 of 10 completed giveaways toward next month', () => {
    const { progress, grantMonths } = calc(giveaways(7));
    assert.strictEqual(progress.approved, 7); assert.deepStrictEqual(progress.toNextMonth, { have: 7, need: 10 }); assert.strictEqual(grantMonths, 0);
  });
  await t('10 completed giveaways grant 1 month; granting twice does not double up', () => {
    const g = giveaways(10); const u = user();
    const a = calc(g, {}, u); assert.strictEqual(a.grantMonths, 1);
    const u2 = { ...u, rewards: { ...a.rewards, grants: [{ at: new Date(NOW).toISOString(), months: 1 }] } };
    assert.strictEqual(calc(g, {}, u2).grantMonths, 0);
  });
  await t('cap: 12 months in a rolling year; the rest stays pending and unlocks later', () => {
    const g = giveaways(100); const u = user();
    const a = calc(g, {}, u);
    assert.strictEqual(a.grantMonths, 12); assert.strictEqual(a.progress.monthsPending, 12);
    const u2 = { ...u, rewards: { ...a.rewards, grants: [{ at: new Date(NOW).toISOString(), months: 12 }] } };
    assert.strictEqual(calc(g, { now: NOW + 100 * DAY }, u2).grantMonths, 0);
    assert.strictEqual(calc(g, { now: NOW + 366 * DAY }, u2).grantMonths, 12);
  });
  await t('revoked accounts earn nothing', () => {
    assert.strictEqual(calc(giveaways(50), {}, user({ rewards: { revoked: true } })).grantMonths, 0);
  });
  await t('addMonths clamps month ends', () => { assert.strictEqual(R.addMonths(new Date('2027-01-31T00:00:00Z'), 1).toISOString().slice(0, 10), '2027-02-28'); });

  const fakeAuth = (u) => { const store = [u]; return { users: () => store, updateUser: (id, patch) => { Object.assign(store[0], patch); return store[0]; } }; };
  const pu = (g, over = {}) => ({ userId: 'u1', listings: g.ls, exchanges: g.xs, reports: [], now: NOW, ...over });
  await t('processUser extends local premiumUntil for a free user', async () => {
    const u = user(); const p = await R.processUser({ ...pu(giveaways(10)), auth: fakeAuth(u), extendStripe: null });
    assert.strictEqual(p.lastGrant.months, 1); assert.strictEqual(p.lastGrant.method, 'local');
    assert.strictEqual(u.premiumUntil.slice(0, 10), '2027-01-01'); assert.strictEqual(u.rewards.grants.length, 1);
  });
  await t('processUser stacks onto existing premiumUntil', async () => {
    const u = user({ premiumUntil: '2027-03-15T00:00:00.000Z' });
    await R.processUser({ ...pu(giveaways(10)), auth: fakeAuth(u) });
    assert.strictEqual(u.premiumUntil.slice(0, 10), '2027-04-15');
  });
  await t('active Stripe subscriber gets a billing extension instead of local time (and falls back if Stripe fails)', async () => {
    const calls = []; const g = giveaways(10);
    const u = user({ subscription: { status: 'active', mode: 'stripe', id: 'sub_test_1' } });
    await R.processUser({ ...pu(g), auth: fakeAuth(u), extendStripe: async (usr, m) => { calls.push(m); return true; } });
    assert.deepStrictEqual(calls, [1]); assert.strictEqual(u.premiumUntil, undefined); assert.strictEqual(u.rewards.grants[0].method, 'stripe-trial');
    const u2 = user({ subscription: { status: 'active', mode: 'stripe', id: 'sub_test_2' } });
    await R.processUser({ ...pu(g), auth: fakeAuth(u2), extendStripe: async () => { throw new Error('stripe down'); } });
    assert.ok(u2.premiumUntil); assert.strictEqual(u2.rewards.grants[0].method, 'local');
  });
  await t('isPremium honors premiumUntil', () => {
    const { isPremium } = require('../src/auth');
    assert.strictEqual(isPremium({ subscription: { status: 'free' }, premiumUntil: new Date(Date.now() + DAY).toISOString() }), true);
    assert.strictEqual(isPremium({ subscription: { status: 'free' }, premiumUntil: new Date(Date.now() - DAY).toISOString() }), false);
  });
  console.log(failed ? `${failed} FAILED` : 'all rewards tests passed'); process.exit(failed ? 1 : 0);
})();
