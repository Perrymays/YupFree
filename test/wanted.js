// Unit tests: wanted-item matching, caps, pause/lapse, email adapter (disabled by default), email list, tokens.
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'yf-wanted-'));
process.env.SESSION_SECRET = 'test-secret';
for (const k of ['EMAIL_PROVIDER', 'RESEND_API_KEY', 'BREVO_API_KEY', 'EMAIL_FROM', 'MAILING_ADDRESS', 'EMAIL_LIST_CONFIRMATIONS']) delete process.env[k];
const W = require('../src/wanted'), E = require('../src/email'), L = require('../src/emaillist'), T = require('../src/tokens');
let failed = 0;
const t = (name, fn) => Promise.resolve().then(fn).then(() => console.log('PASS ', name)).catch((e) => { failed++; console.log('FAIL ', name, '-', e.stack || e.message); });
const NOW = Date.parse('2026-12-01T12:00:00Z');
const lst = (o = {}) => ({ id: `c-${Math.random().toString(36).slice(2, 8)}`, source: 'community', userId: 'poster', title: 'Oak bookshelf, gray', description: 'Solid five shelf bookshelf in a nice gray finish, porch pickup.', category: 'Furniture', condition: 'Good', lat: 41.92, lon: -87.65, postedAt: new Date(NOW).toISOString(), ...o });
const mk = (o = {}) => ({ name: 'Bookshelf', keywords: 'bookshelf, oak', identifiers: {}, exclude: '', zip: '60614', radius: 10, ...o });
const alertFor = (o) => W.create({ id: 'u1' }, mk(o), NOW - 3600e3);
const text = (a, l) => W.textMatches(a, l);

(async () => {
  await t('all keywords must match (whole words, plurals ok)', () => {
    const a = W.validate(mk({ keywords: 'oak, bookshelf' })); assert.ok(text(a, lst()));
    assert.ok(!text(W.validate(mk({ keywords: 'bookshelves' })), lst()), 'no stemming beyond s/es: "bookshelves" does not match "bookshelf"');
    assert.ok(!text(W.validate(mk({ keywords: 'oak, desk' })), lst()), 'missing keyword = no match');
    assert.ok(!text(W.validate(mk({ keywords: 'bed' })), lst({ title: 'Bedding set', description: 'Soft bedding' })), '"bed" must not match "bedding"');
    assert.ok(text(W.validate(mk({ keywords: 'bookshelf' })), lst({ title: 'Bookshelfs free' })), 'plural-ish ok');
  });
  await t('phrases and size-like tokens match (bunk bed, 2x4, 5x7 rug)', () => {
    assert.ok(text(W.validate(mk({ keywords: 'bunk bed' })), lst({ title: 'Wooden bunk-bed frame' })));
    assert.ok(text(W.validate(mk({ keywords: '5x7' })), lst({ title: 'Area rug 5x7' })));
    assert.ok(!text(W.validate(mk({ keywords: '5x7' })), lst({ title: 'Area rug 15x70' })));
  });
  await t('identifiers: every filled field must match; commas are alternatives', () => {
    const a = W.validate(mk({ keywords: 'bookshelf', identifiers: { color: 'grey, gray', brand: 'ikea' } }));
    assert.ok(!text(a, lst()), 'brand missing');
    assert.ok(text(a, lst({ description: 'IKEA Billy bookshelf in gray, easy pickup.' })));
    assert.ok(text(W.validate(mk({ keywords: 'bookshelf', identifiers: { color: 'grey, gray' } })), lst()), 'alternative matches');
    assert.ok(!text(W.validate(mk({ keywords: 'bookshelf', identifiers: { size: 'tall' } })), lst()));
  });
  await t('excluded words reject a listing', () => {
    const a = W.validate(mk({ keywords: 'bookshelf', exclude: 'broken, needs repair' }));
    assert.ok(text(a, lst())); assert.ok(!text(a, lst({ description: 'One shelf is broken but usable' })));
    assert.ok(!text(a, lst({ description: 'Needs  repair, free.' })));
  });
  await t('radius and ZIP: only listings inside the radius', () => {
    const a = alertFor({ zip: '60614', radius: 5 });
    assert.ok(W.matches(a, lst())); assert.ok(!W.matches(a, lst({ lat: 42.4, lon: -87.9 })), 'about 35 mi away');
  });
  await t('YupFree and Trash Nothing listings match; scraped/deeplink sources never do', () => {
    const a = alertFor({});
    assert.ok(W.matches(a, lst()), 'community');
    assert.ok(W.matches(a, lst({ source: 'trashnothing', url: 'https://trashnothing.com/post/1' })), 'trashnothing');
    for (const source of ['demo', 'craigslist', 'facebook']) assert.ok(!W.matches(a, lst({ source })), source);
  });
  await t('removed, picked-up and own listings never match', () => {
    const a = alertFor({});
    assert.ok(!W.matches(a, lst({ removed: true }))); assert.ok(!W.matches(a, lst({ pickedUpAt: 'x' }))); assert.ok(!W.matches(a, lst({ userId: 'u1' })));
  });
  await t('validation: needs a name, a keyword and a 5-digit ZIP; radius snaps to 5/10/25/50/100, default 25', () => {
    assert.throws(() => W.validate(mk({ name: '' })), /name/i); assert.throws(() => W.validate(mk({ keywords: '' })), /keyword/i);
    assert.throws(() => W.validate(mk({ zip: '12' })), /ZIP/);
    assert.strictEqual(W.validate(mk({ radius: 999 })).radius, 100);
    assert.strictEqual(W.validate(mk({ radius: 5 })).radius, 5);
    const noRad = { ...mk() }; delete noRad.radius; assert.strictEqual(W.validate(noRad).radius, 25);
  });
  await t('keywords: at most 10, arrays or comma lists, 11th is rejected', () => {
    const ten = Array.from({ length: 10 }, (_, i) => `word${i}`);
    assert.strictEqual(W.validate(mk({ keywords: ten })).keywords.length, 10);
    assert.strictEqual(W.validate(mk({ keywords: ten.join(', ') })).keywords.length, 10);
    assert.throws(() => W.validate(mk({ keywords: [...ten, 'word10'] })), /up to 10 keywords/i);
    assert.throws(() => W.parseKeywords(ten.concat('extra')), /up to 10/);
  });
  await t('scan notifies for a new Trash Nothing match once', () => {
    const a = W.create({ id: 'u-tn' }, mk(), NOW - 1000);
    const l = lst({ id: 'tn-abc', source: 'trashnothing', postedAt: new Date(NOW).toISOString(), url: 'https://trashnothing.com/post/abc' });
    const got = [];
    const run = () => W.scan({ listings: [l], users: [{ id: 'u-tn' }], isPremium: () => true, onMatch: (u, al, li) => got.push(li.id), now: NOW + 5000 });
    assert.strictEqual(run(), 1); assert.strictEqual(run(), 0); assert.deepStrictEqual(got, [l.id]);
  });
  await t('cap: at most 10 alerts per user; delete frees a slot; other users unaffected', () => {
    for (let i = 0; i < 9; i++) W.create({ id: 'u2' }, mk({ name: `Item ${i}` }));
    const last = W.create({ id: 'u2' }, mk({ name: 'Item 9' }));
    assert.throws(() => W.create({ id: 'u2' }, mk({ name: 'Item 10' })), /up to 10/);
    W.remove(last.id, 'u2'); W.create({ id: 'u2' }, mk({ name: 'Item 10' }));
    W.create({ id: 'u3' }, mk());
  });
  await t('only the owner can pause or delete an alert', () => {
    const a = W.create({ id: 'u4' }, mk());
    assert.throws(() => W.patch(a.id, 'u5', { paused: true }), /not found/i); assert.throws(() => W.remove(a.id, 'u5'), /not found/i);
  });
  await t('scan notifies once for a new match and never twice', () => {
    const a = W.create({ id: 'u6' }, mk(), NOW - 1000); const l = lst({ postedAt: new Date(NOW).toISOString() }); const got = [];
    const run = () => W.scan({ listings: [l], users: [{ id: 'u6' }], isPremium: () => true, onMatch: (u, al, li) => got.push(li.id), now: NOW + 5000 });
    assert.strictEqual(run(), 1); assert.strictEqual(run(), 0); assert.deepStrictEqual(got, [l.id]);
    assert.strictEqual(W.all().find((x) => x.id === a.id).matchCount, 1);
  });
  await t('listings posted BEFORE the alert existed do not notify (they are shown as "available now")', () => {
    const a = W.create({ id: 'u7' }, mk(), NOW); const old = lst({ postedAt: new Date(NOW - 86400e3).toISOString() });
    assert.strictEqual(W.scan({ listings: [old], users: [{ id: 'u7' }], isPremium: () => true, onMatch: () => assert.fail('should not notify'), now: NOW + 1000 }), 0);
    assert.strictEqual(W.currentMatches(a, [old]).length, 1);
  });
  await t('pausing stops alerts; resuming catches up on the last 7 days only', () => {
    const a = W.create({ id: 'u8' }, mk(), NOW); const got = [];
    W.patch(a.id, 'u8', { paused: true });
    const old = lst({ postedAt: new Date(NOW + 2 * 86400e3).toISOString() }), fresh = lst({ postedAt: new Date(NOW + 19 * 86400e3).toISOString() });
    const scan = (n) => W.scan({ listings: [old, fresh], users: [{ id: 'u8' }], isPremium: () => true, onMatch: (u, al, li) => got.push(li.id), now: n });
    assert.strictEqual(scan(NOW + 3 * 86400e3), 0, 'paused = nothing'); assert.strictEqual(scan(NOW + 20 * 86400e3), 0, 'still paused');
    W.patch(a.id, 'u8', { paused: false });
    scan(NOW + 20 * 86400e3); assert.deepStrictEqual(got, [fresh.id], 'only the last 7 days are caught up');
  });
  await t('alerts stop when Premium lapses, and resume (status active) if it returns', () => {
    const a = W.create({ id: 'u9' }, mk(), NOW); const l = lst({ postedAt: new Date(NOW + 1000).toISOString() }); let n = 0;
    const scan = (premium) => W.scan({ listings: [l], users: [{ id: 'u9' }], isPremium: () => premium, onMatch: () => n++, now: NOW + 2000 });
    assert.strictEqual(scan(false), 0); assert.strictEqual(W.status(a, false), 'lapsed'); assert.strictEqual(W.status(a, true), 'active');
    assert.strictEqual(scan(true), 1); assert.strictEqual(n, 1);
  });

  // ---- email adapter ----
  await t('email is disabled by default and send() does nothing', async () => {
    assert.strictEqual(E.enabled(), false); assert.strictEqual(E.listEnabled(), false);
    const real = global.fetch; let called = 0; global.fetch = async () => { called++; return { ok: true, json: async () => ({}) }; };
    const r = await E.send({ to: 'a@b.co', subject: 's', text: 't' }); global.fetch = real;
    assert.deepStrictEqual(r, { sent: false, reason: 'email-disabled' }); assert.strictEqual(called, 0, 'no network call');
  });
  await t('a provider without its key or EMAIL_FROM stays disabled', () => {
    process.env.EMAIL_PROVIDER = 'resend'; assert.strictEqual(E.enabled(), false);
    process.env.RESEND_API_KEY = 're_fake'; assert.strictEqual(E.enabled(), false, 'still needs EMAIL_FROM');
    delete process.env.RESEND_API_KEY; delete process.env.EMAIL_PROVIDER;
  });
  await t('when configured (mocked), the Resend and Brevo adapters send the right payloads; list mail also needs an address', async () => {
    const real = global.fetch, calls = []; global.fetch = async (url, o) => { calls.push({ url, o }); return { ok: true, json: async () => ({ id: 'm1', messageId: 'm2' }) }; };
    try {
      Object.assign(process.env, { EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 're_fake', EMAIL_FROM: 'YupFree <alerts@mail.example.com>' });
      const msg = E.wantedMatchEmail({ user: { email: 'u@x.co' }, alert: { name: 'Shelf', zip: '60614', radius: 10 }, listing: { title: 'Oak shelf' }, unsubUrl: 'https://yupfree.com/api/wanted/email-off?t=abc' });
      assert.ok(msg.headers['List-Unsubscribe'].includes('email-off') && msg.text.includes('Stop these emails'));
      assert.strictEqual(E.enabled(), true); assert.strictEqual(E.listEnabled(), false, 'no mailing address / confirmations flag');
      assert.deepStrictEqual(await E.send(msg), { sent: true, id: 'm1' });
      assert.strictEqual(calls[0].url, 'https://api.resend.com/emails'); assert.deepStrictEqual(JSON.parse(calls[0].o.body).to, ['u@x.co']);
      Object.assign(process.env, { EMAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'xkeysib-fake' });
      assert.deepStrictEqual(await E.send(msg), { sent: true, id: 'm2' });
      assert.strictEqual(JSON.parse(calls[1].o.body).sender.email, 'alerts@mail.example.com');
      Object.assign(process.env, { MAILING_ADDRESS: '1 Test St, Testville', EMAIL_LIST_CONFIRMATIONS: 'on' }); assert.strictEqual(E.listEnabled(), true);
      global.fetch = async () => ({ ok: false, status: 500, json: async () => ({}) });
      assert.strictEqual((await E.send(msg)).sent, false, 'provider errors are swallowed, never thrown');
    } finally { global.fetch = real; for (const k of ['EMAIL_PROVIDER', 'RESEND_API_KEY', 'BREVO_API_KEY', 'EMAIL_FROM', 'MAILING_ADDRESS', 'EMAIL_LIST_CONFIRMATIONS']) delete process.env[k]; }
  });
  await t('marketing emails carry the CAN-SPAM footer: unsubscribe link + a mailing-address placeholder until configured', () => {
    const m = E.confirmEmail({ entry: { email: 'a@b.co' }, confirmUrl: 'https://x/c', unsubUrl: 'https://x/u' });
    assert.ok(m.text.includes('https://x/u') && m.text.includes('MAILING ADDRESS NEEDED') && m.headers['List-Unsubscribe-Post'] === 'List-Unsubscribe=One-Click');
  });
  await t('when MAILING_ADDRESS is set, email footers use it (no placeholder, no doubled YupFree)', () => {
    process.env.MAILING_ADDRESS = 'TheBOAco LLC, 12650 N Beach St Ste 114 PMB 6003, Fort Worth, TX 76244';
    try {
      const m = E.confirmEmail({ entry: { email: 'a@b.co' }, confirmUrl: 'https://x/c', unsubUrl: 'https://x/u' });
      const w = E.wantedMatchEmail({ user: { email: 'u@x.co' }, alert: { name: 'Shelf', zip: '60614', radius: 10 }, listing: { title: 'Oak shelf' }, unsubUrl: 'https://x/u' });
      const tn = E.wantedMatchEmail({ user: { email: 'u@x.co' }, alert: { name: 'Shelf', zip: '60614', radius: 10 }, listing: { title: 'Oak shelf', source: 'trashnothing', url: 'https://trashnothing.com/post/1' }, unsubUrl: 'https://x/u' });
      assert.ok(/trashnothing.com\/post\/1/.test(tn.text) && /Trash Nothing/.test(tn.html) && /See this search on YupFree/.test(tn.html), 'TN email links back to the post');

      for (const msg of [m, w]) {
        assert.ok(msg.text.includes(process.env.MAILING_ADDRESS) && msg.html.includes(process.env.MAILING_ADDRESS));
        assert.ok(!msg.text.includes('MAILING ADDRESS NEEDED') && !msg.text.includes('YupFree, YupFree'));
      }
    } finally { delete process.env.MAILING_ADDRESS; }
  });

  // ---- tokens + list ----
  await t('signed tokens: valid verifies, tampered or wrong-kind does not', () => {
    const k = T.make('unsub', 'e-1'); assert.strictEqual(T.verify(k, 'unsub'), 'e-1');
    assert.strictEqual(T.verify(k, 'confirm'), null); assert.strictEqual(T.verify(k.slice(0, -2) + 'xx', 'unsub'), null); assert.strictEqual(T.verify('junk', 'unsub'), null);
  });
  await t('email list: consent required; stores timestamp, source, hashed IP and consent text; double opt-in; unsubscribe is final until re-consent', () => {
    assert.throws(() => L.subscribe({ email: 'a@b.co', consent: false, source: 'footer', ipHash: 'h' }), /tick the box/);
    assert.throws(() => L.subscribe({ email: 'nope', consent: true, source: 'footer', ipHash: 'h' }), /valid email/);
    const { entry } = L.subscribe({ email: ' Fan@Example.com ', consent: true, source: 'footer', ipHash: 'abc123', termsVersion: 'v1' });
    assert.strictEqual(entry.status, 'pending'); assert.strictEqual(entry.email, 'fan@example.com');
    assert.ok(entry.consentAt && entry.source === 'footer' && entry.ipHash === 'abc123' && /unsubscribe/.test(entry.consentText) && entry.consentVersion === 'v1');
    assert.strictEqual(L.confirm(L.confirmToken(entry)).status, 'subscribed');
    assert.strictEqual(L.unsubscribe(L.unsubscribeToken(entry)).status, 'unsubscribed');
    assert.strictEqual(L.confirm(L.confirmToken(entry)), null, 'cannot re-confirm after unsubscribing');
    assert.strictEqual(L.subscribe({ email: 'fan@example.com', consent: true, source: 'account', ipHash: 'z' }).entry.status, 'pending', 'fresh consent starts over');
  });
  await t('CSV export: default excludes unsubscribed; header and quoting are right', () => {
    const a = L.subscribe({ email: 'keep@example.com', consent: true, source: 'account', ipHash: 'k' }).entry;
    const b = L.subscribe({ email: 'gone@example.com', consent: true, source: 'footer', ipHash: 'g' }).entry; L.unsubscribe(L.unsubscribeToken(b));
    const csv = L.csv(); assert.ok(csv.startsWith('email,status,consent_at,confirmed_at,unsubscribed_at,source,ip_hash,consent_version,consent_text'));
    assert.ok(csv.includes('keep@example.com') && !csv.includes('gone@example.com'));
    assert.ok(L.csv({ statuses: ['unsubscribed'] }).includes('gone@example.com')); assert.ok(a.id);
  });
  fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
  console.log(failed ? `${failed} FAILED` : 'all wanted/email tests passed'); process.exit(failed ? 1 : 0);
})();
