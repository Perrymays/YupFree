// Unit tests for the Trash Nothing adapter. Network is always mocked; the real API is never called.
const assert = require('assert');
const path = require('path');
const os = require('os');
const fs = require('fs');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'yupfree-tn-'));
process.env.TRASHNOTHING_API_KEY = 'test-key-not-real';
process.env.TN_CACHE_TTL_MS = '600000';

const tn = require('../src/sources/trashnothing');
const { expand } = require('../src/spell');
const { runSearch } = require('../src/search');

let failed = 0;
const t = (name, fn) => Promise.resolve().then(fn).then(() => console.log('PASS ', name)).catch((e) => { failed++; console.log('FAIL ', name, '-', e.stack || e.message); });

const SOFA = {
  post_id: '47438041',
  title: 'Gray sofa with throw pillows (Keller)',
  content: 'Clean and still comfortable. Porch pickup.',
  date: '2026-11-20T15:10:21',
  type: 'offer', outcome: null,
  latitude: 32.931, longitude: -97.284,
  photos: [{ thumbnail: 'https://example.com/t.jpg', url: 'https://example.com/full.jpg', images: [
    { url: 'https://example.com/90.jpg', width: 90, height: 90 },
    { url: 'https://example.com/375.jpg', width: 375, height: 375 },
  ] }],
  url: 'https://trashnothing.com/post/47438041/gray-sofa-keller',
};
const CHAIR = {
  post_id: '47111111',
  title: 'OFFER: Wooden rocking chair',
  content: 'Sturdy, minor scratches.',
  date: '2026-11-22T12:00:00',
  type: 'offer', outcome: null,
  latitude: 32.93, longitude: -97.28,
  photos: null,
  url: 'https://trashnothing.com/post/47111111/wooden-rocking-chair',
};
const GONE = { ...CHAIR, post_id: '9', title: 'Taken sofa', outcome: 'satisfied' };
const NOMAP = { ...CHAIR, post_id: '8', title: 'No map chair', latitude: null, longitude: null };

function mockFetch(handler) {
  const calls = [];
  global.fetch = async (url) => {
    const u = String(url);
    if (/api_key=/.test(u) && !u.includes('test-key-not-real')) throw new Error('unexpected key in URL');
    if (!/api_key=/.test(u)) throw new Error('api_key missing from request');
    const redacted = u.replace(/api_key=[^&]+/g, 'api_key=REDACTED');
    if (redacted.includes('test-key-not-real')) throw new Error('key leaked into logged URL');
    calls.push(redacted);
    return handler(redacted, u);
  };
  return calls;
}
const json = (status, body) => ({
  ok: status >= 200 && status < 300, status,
  json: async () => body,
  text: async () => JSON.stringify(body),
});

(async () => {
  await t('mapPost keeps a link back, attribution, photo and neighborhood', () => {
    const l = tn.mapPost(SOFA);
    assert.strictEqual(l.source, 'trashnothing');
    assert.strictEqual(l.attribution, 'via Trash Nothing');
    assert.strictEqual(l.url, SOFA.url);
    assert.strictEqual(l.image, 'https://example.com/375.jpg');
    assert.strictEqual(l.neighborhood, 'Keller');
    assert.strictEqual(l.category, 'Furniture');
    assert.strictEqual(l.sample, false);
    assert.ok(l.id.startsWith('tn-'));
  });
  await t('mapPost drops taken or unmapped posts and strips OFFER: prefix', () => {
    assert.strictEqual(tn.mapPost(GONE), null);
    assert.strictEqual(tn.mapPost(NOMAP), null);
    assert.strictEqual(tn.mapPost(CHAIR).title, 'Wooden rocking chair');
    assert.strictEqual(tn.mapPost(CHAIR).category, 'Furniture');
  });
  await t('buildUrl hits GET /posts with required params and radius in meters, no key', () => {
    const u = new URL(tn.buildUrl({ lat: 32.931, lon: -97.284, radiusMiles: 50 }));
    assert.strictEqual(u.origin + u.pathname, 'https://trashnothing.com/api/v1.4/posts');
    assert.strictEqual(u.searchParams.get('types'), 'offer');
    assert.strictEqual(u.searchParams.get('sources'), 'trashnothing,open_archive_groups');
    assert.strictEqual(u.searchParams.get('latitude'), '32.931');
    assert.strictEqual(u.searchParams.get('longitude'), '-97.284');
    assert.strictEqual(u.searchParams.get('radius'), '80467');
    assert.strictEqual(u.searchParams.get('per_page'), '100');
    assert.strictEqual(u.searchParams.get('device_pixel_ratio'), '2');
    assert.strictEqual(u.searchParams.get('sort_by'), 'distance');
    assert.ok(!u.searchParams.has('api_key'));
    assert.ok(!/search/.test(u.pathname));
  });
  await t('"furniture" expands to sofa, chair, table and other furniture words', () => {
    const terms = expand(['furniture']);
    for (const w of ['sofa', 'couch', 'chair', 'table', 'desk', 'dresser', 'bed', 'bookshelf']) assert.ok(terms.includes(w), w);
  });

  await t('search caches by location and radius; a second call does not hit the network', async () => {
    tn.resetForTests();
    let hits = 0;
    const calls = mockFetch(() => { hits++; return json(200, { posts: [SOFA, CHAIR, GONE, NOMAP], num_posts: 4 }); });
    const a = await tn.search({ lat: 32.93, lon: -97.28, radiusMiles: 50 });
    const b = await tn.search({ lat: 32.93, lon: -97.28, radiusMiles: 50 });
    assert.strictEqual(hits, 1);
    assert.strictEqual(a.length, 2);
    assert.strictEqual(b.length, 2);
    assert.ok(a.every((l) => l.url && l.attribution === 'via Trash Nothing'));
    assert.ok(calls[0].includes('api_key=REDACTED'));
    assert.ok(calls[0].includes('/posts?'));
  });

  await t('429 with a cached area serves the cached listings instead of throwing', async () => {
    tn.resetForTests();
    let n = 0;
    mockFetch(() => {
      n++;
      if (n === 1) return json(200, { posts: [CHAIR] });
      return json(429, { error: 'rate limited' });
    });
    const a = await tn.search({ lat: 32.93, lon: -97.28, radiusMiles: 25 });
    assert.strictEqual(a[0].title, 'Wooden rocking chair');
    tn.ageCacheForTests();
    const b = await tn.search({ lat: 32.93, lon: -97.28, radiusMiles: 25 });
    assert.strictEqual(n, 2);
    assert.strictEqual(b[0].title, 'Wooden rocking chair');
  });

  await t('429 with no cache throws a key-free error', async () => {
    tn.resetForTests();
    mockFetch(() => json(429, { error: 'rate limited' }));
    let err;
    try { await tn.search({ lat: 32.93, lon: -97.28, radiusMiles: 10 }); } catch (e) { err = e; }
    assert.ok(err && err.status === 429);
    assert.ok(!/test-key/.test(String(err.message)));
  });

  await t('runSearch for Keller + furniture includes a Trash Nothing sofa (not just demo items)', async () => {
    tn.resetForTests();
    mockFetch(() => json(200, { posts: [SOFA, CHAIR], num_posts: 2 }));
    const r = await runSearch({ loc: '76244', radius: 50, q: 'furniture' });
    const tnHits = r.results.filter((x) => x.source === 'trashnothing');
    assert.ok(tnHits.length >= 2, `expected TN sofa and chair, got ${tnHits.map((x) => x.title).join('; ')}`);
    assert.ok(tnHits.every((x) => x.url.startsWith('https://trashnothing.com/post/')));
    assert.ok(r.sources.find((s) => s.id === 'trashnothing' && s.ok));
  });

  await t('errors thrown by the adapter never include the API key', async () => {
    tn.resetForTests();
    mockFetch(() => json(500, { error: 'nope' }));
    let err;
    try { await tn.search({ lat: 1, lon: 2, radiusMiles: 10 }); } catch (e) { err = e; }
    assert.ok(err);
    assert.ok(!JSON.stringify(err, Object.getOwnPropertyNames(err)).includes('test-key-not-real'));
  });

  console.log(failed ? `${failed} FAILED` : 'all trashnothing tests passed');
  process.exit(failed ? 1 : 0);
})();
