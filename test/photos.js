// Required profile photo: gate on posting/asking, upload processing (EXIF stripped, resized), access control
// (only the other person in an exchange), reports/auto-suspend, and the photo link in the "item wanted" email.
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs'), os = require('os'), path = require('path');
const sharp = require('sharp');
const PERSON = require('./photo-fixture');
const PORT = 3181, MOCK = 3182, BASE = `http://localhost:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'yf-photos-'));
let failed = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failed++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dataUrl = (buf, mime = 'image/jpeg') => `data:${mime};base64,${buf.toString('base64')}`;

function client(ip) {
  const jar = {};
  const call = async (p, method = 'GET', body, raw) => {
    const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', 'fly-client-ip': ip, cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body ? JSON.stringify(body) : undefined });
    for (const c of r.headers.getSetCookie?.() || []) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }
    if (raw) return { status: r.status, type: r.headers.get('content-type'), buf: Buffer.from(await r.arrayBuffer()) };
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  return { call };
}
let n = 0;
async function newUser(name, ip, photo = true) {
  const c = client(ip), email = `${name.toLowerCase().replace(/\W/g, '')}${++n}@example.com`;
  const r = await c.call('/api/signup', 'POST', { name, email, password: 'password123', confirmPassword: 'password123', agreeTerms: true, agreeAge: true });
  c.id = r.body.user.id; c.email = email;
  if (photo) await c.call('/api/me/photo', 'POST', { photo: PERSON });
  return c;
}
const listingBody = (title, zip = '60614') => ({ title, description: 'Sturdy item in good shape, easy porch pickup any evening this week.', category: 'Furniture', zip, confirmFree: true, confirmSafe: true });

async function main() {
  const sent = [];
  const mock = http.createServer((req, res) => { let b = ''; req.on('data', (d) => { b += d; }); req.on('end', () => { sent.push(JSON.parse(b)); res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"id":"m"}'); }); }).listen(MOCK);
  const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT, DATA_DIR: DATA, STRIPE_SECRET_KEY: '', REWARDS: '', TRASHNOTHING_API_KEY: '', DEMO_DATA: '', EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 'k', EMAIL_FROM: 'YupFree <h@example.test>', RESEND_API_URL: `http://localhost:${MOCK}/e`, BASE_URL: 'https://yupfree.com' }, stdio: 'ignore' });
  try {
    for (let i = 0; i < 40; i++) { try { if ((await fetch(BASE + '/health')).ok) break; } catch {} await sleep(250); }
    const anon = client('9.9.9.9');
    ok((await anon.call('/api/me/photo', 'POST', { photo: PERSON })).status === 401, 'uploading a photo requires login');
    ok((await anon.call('/api/users/x/photo', 'GET', undefined, true)).status === 401, 'viewing a photo requires login');

    // ---- Gate ----
    const Giver = await newUser('Gia Giver', '10.7.0.1', false), Taker = await newUser('Tom Taker', '10.7.0.2', false);
    let r = await Giver.call('/api/listings', 'POST', listingBody('Desk lamp'));
    ok(r.status === 403 && r.body.needsPhoto === true && /photo/i.test(r.body.error), 'posting without a photo is blocked (403, needsPhoto)');
    ok((await Giver.call('/api/me')).body.user.hasPhoto === false, '/api/me says hasPhoto:false');

    // ---- Upload validation ----
    const gif = await sharp({ create: { width: 300, height: 300, channels: 3, background: '#888' } }).gif().toBuffer();
    r = await Giver.call('/api/me/photo', 'POST', { photo: dataUrl(gif, 'image/gif') }); ok(r.status === 400 && /JPEG, PNG or WebP/.test(r.body.error), 'GIF is refused');
    r = await Giver.call('/api/me/photo', 'POST', { photo: dataUrl(Buffer.from('not really an image at all'), 'image/jpeg') }); ok(r.status === 400, 'a fake image is refused');
    const tiny = await sharp({ create: { width: 80, height: 80, channels: 3, background: '#888' } }).jpeg().toBuffer();
    r = await Giver.call('/api/me/photo', 'POST', { photo: dataUrl(tiny) }); ok(r.status === 400 && /too small/.test(r.body.error), 'a tiny image is refused');
    const huge = Buffer.alloc(5 * 1024 * 1024 + 10, 1);
    r = await Giver.call('/api/me/photo', 'POST', { photo: dataUrl(huge) }); ok(r.status === 400 && /under 5 MB/.test(r.body.error), 'over 5 MB is refused with a clear message');
    ok((await Giver.call('/api/me')).body.user.hasPhoto === false, 'refused uploads did not set a photo');

    // ---- EXIF/GPS stripped + resized + large (~4.8 MB) accepted ----
    const exifJpeg = await sharp({ create: { width: 2400, height: 1800, channels: 3, noise: { type: 'gaussian', mean: 128, sigma: 60 } } })
      .withExif({ IFD0: { Make: 'SecretCam', Software: 'GPSApp' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '32/1 55/1 35/1', GPSLongitudeRef: 'W', GPSLongitude: '97/1 16/1 12/1' } }).jpeg({ quality: 86 }).toBuffer();
    const inMeta = await sharp(exifJpeg).metadata();
    ok(Boolean(inMeta.exif), `test image really carries EXIF/GPS (${(exifJpeg.length / 1048576).toFixed(1)} MB)`);
    if (exifJpeg.length > 5 * 1024 * 1024) throw new Error('fixture too large, lower quality');
    r = await Giver.call('/api/me/photo', 'POST', { photo: dataUrl(exifJpeg) });
    ok(r.status === 200 && r.body.user.hasPhoto === true && !('photo' in r.body.user) && !JSON.stringify(r.body.user).includes('.jpg'), 'big photo accepted; response never exposes the stored file name');
    const stored = fs.readdirSync(path.join(DATA, 'profile-photos'));
    ok(stored.length === 1, 'exactly one stored file');
    const sf = fs.readFileSync(path.join(DATA, 'profile-photos', stored[0])); const sm = await sharp(sf).metadata();
    ok(!sm.exif && !sm.icc && !sf.includes(Buffer.from('SecretCam')) && !sf.includes(Buffer.from('GPS')), 'stored file has NO EXIF/GPS/camera metadata');
    ok(Math.max(sm.width, sm.height) <= 800 && sf.length < exifJpeg.length / 4, `stored file is resized (${sm.width}x${sm.height}) and compressed (${Math.round(sf.length / 1024)} KB)`);
    ok((await anon.call(`/uploads/${stored[0]}`, 'GET', undefined, true)).status === 404, 'profile photos are NOT served from the public /uploads folder');
    // replace deletes the old file
    await Giver.call('/api/me/photo', 'POST', { photo: PERSON });
    const after = fs.readdirSync(path.join(DATA, 'profile-photos')); ok(after.length === 1 && after[0] !== stored[0], 'replacing a photo deletes the old file');
    await Taker.call('/api/me/photo', 'POST', { photo: PERSON });

    // ---- Access control ----
    r = await Giver.call('/api/listings', 'POST', { ...listingBody('Desk lamp'), photo: PERSON }); const L = r.body.listing; ok(r.status === 200, 'posting works once a photo is on file');
    const Nosy = await newUser('Nora Nosy', '10.7.0.3');
    ok((await Giver.call(`/api/users/${Taker.id}/photo`, 'GET', undefined, true)).status === 404, 'giver cannot see a stranger’s photo before any request');
    ok((await Taker.call(`/api/users/${Giver.id}/photo`, 'GET', undefined, true)).status === 404, 'taker cannot see the giver’s photo before asking');
    const noPhotoAsker = await newUser('Pete NoPhoto', '10.7.0.4', false);
    r = await noPhotoAsker.call(`/api/listings/${L.id}/request`, 'POST', {}); ok(r.status === 403 && r.body.needsPhoto, 'asking for an item without a photo is blocked');
    ok((await noPhotoAsker.call(`/api/listings/${L.id}/state`)).body.needsPhoto === true, 'state tells the page to show the add-photo prompt');
    r = await Taker.call(`/api/listings/${L.id}/request`, 'POST', { message: 'Saturday works' }); ok(r.status === 200, 'asking works with a photo');
    let img = await Giver.call(`/api/users/${Taker.id}/photo`, 'GET', undefined, true);
    ok(img.status === 200 && /image\/jpeg/.test(img.type) && img.buf.length > 500, 'giver can see the requester’s photo');
    ok((await Nosy.call(`/api/users/${Taker.id}/photo`, 'GET', undefined, true)).status === 404, 'a third person cannot see it');
    ok((await Taker.call(`/api/users/${Giver.id}/photo`, 'GET', undefined, true)).status === 404, 'requester still cannot see the giver’s photo until picked');
    let st = (await Giver.call(`/api/listings/${L.id}/state`)).body;
    ok(st.requests[0].hasPhoto === true && st.requests[0].name === 'Tom T.', 'owner’s request list says the requester has a photo and shows first name + last initial');
    ok(!JSON.stringify(st).includes('@') && !/phone|email/i.test(JSON.stringify(st.requests)), 'no email or phone in the owner’s state');
    r = await Giver.call(`/api/listings/${L.id}/pickup`, 'POST', { requesterId: Taker.id }); ok(r.status === 200, 'giver picks the requester');
    ok((await Taker.call(`/api/users/${Giver.id}/photo`, 'GET', undefined, true)).status === 200, 'after being picked, the requester can see the giver’s photo');
    const pend = (await Taker.call('/api/pickups/pending')).body.pickups[0];
    ok(pend.posterId === Giver.id && pend.posterHasPhoto === true && !JSON.stringify(pend).includes('@'), 'pending pickup carries the giver’s id + hasPhoto (no email)');
    ok((await Taker.call(`/api/listings/${L.id}/state`)).body.poster.hasPhoto === true, 'requester’s state shows the giver has a photo once picked');
    ok((await Nosy.call(`/api/users/${Giver.id}/photo`, 'GET', undefined, true)).status === 404, 'a third person still cannot see the giver’s photo');

    // ---- Reports + auto-suspend ----
    ok((await Nosy.call(`/api/users/${Giver.id}/photo/report`, 'POST', { reason: 'fake' })).status === 404, 'only people who can see a photo can report it');
    ok((await Taker.call(`/api/users/${Giver.id}/photo/report`, 'POST', { reason: 'x' })).status === 400, 'a report needs a reason');
    ok((await Taker.call(`/api/users/${Giver.id}/photo/report`, 'POST', { reason: 'Not a clear photo of a person' })).status === 200, 'requester can report the giver’s photo');
    ok((await Taker.call(`/api/users/${Giver.id}/photo/report`, 'POST', { reason: 'again again' })).status === 409, 'duplicate report is refused');
    ok((await Giver.call('/api/me')).body.user.hasPhoto === true, 'one report does not suspend a photo');
    const Taker2 = await newUser('Tess Taker', '10.7.0.5');
    r = await Giver.call('/api/listings', 'POST', listingBody('Garden chair')); const L2 = r.body.listing;
    await Taker2.call(`/api/listings/${L2.id}/request`, 'POST', {}); await Giver.call(`/api/listings/${L2.id}/pickup`, 'POST', { requesterId: Taker2.id });
    ok((await Taker2.call(`/api/users/${Giver.id}/photo/report`, 'POST', { reason: 'Looks like a cartoon, not a person' })).status === 200, 'a second person reports it');
    ok((await Giver.call('/api/me')).body.user.hasPhoto === false, 'two different reporters automatically suspend the photo');
    ok((await Taker.call(`/api/users/${Giver.id}/photo`, 'GET', undefined, true)).status === 404, 'a suspended photo is no longer served');
    r = await Giver.call('/api/listings', 'POST', listingBody('Another')); ok(r.status === 403 && r.body.needsPhoto, 'a suspended photo means the user must upload a new one before posting');
    ok(fs.existsSync(path.join(DATA, 'photo-reports.json')) && JSON.parse(fs.readFileSync(path.join(DATA, 'photo-reports.json'))).length === 2, 'reports are stored for moderators');
    await Giver.call('/api/me/photo', 'POST', { photo: PERSON });
    ok((await Giver.call('/api/me')).body.user.hasPhoto === true, 'uploading a new photo clears the suspension');
    // delete
    await Nosy.call('/api/me/photo', 'DELETE'); ok((await Nosy.call('/api/me')).body.user.hasPhoto === false && fs.readdirSync(path.join(DATA, "profile-photos")).length === 3, 'a user can delete their photo (file removed)');

    // ---- Email carries a link to the requester's photo ----
    const Taker3 = await newUser('Tina Taker', '10.7.0.6');
    r = await Giver.call('/api/listings', 'POST', listingBody('Oak stool')); const L3 = r.body.listing;
    sent.length = 0; await Taker3.call(`/api/listings/${L3.id}/request`, 'POST', { message: 'Sunday?' });
    for (let i = 0; i < 20 && !sent.length; i++) await sleep(100);
    const m = sent[0]; const link = m && /https:\/\/yupfree\.com(\/api\/photo-link\/[^\s"]+)/.exec(m.text);
    ok(m && link && m.html.includes('/api/photo-link/') && /For your safety: know who you.re meeting/.test(m.text) && /recognize each other at a public pickup spot/.test(m.text), 'email shows a photo link + the safety message');
    ok(m && !JSON.stringify(m).includes(Taker3.email), 'email still has no requester email address');
    img = await anon.call(link[1], 'GET', undefined, true); ok(img.status === 200 && /image\/jpeg/.test(img.type), 'the signed email link serves the photo');
    ok((await anon.call('/api/photo-link/rphoto.x_y.badsig', 'GET', undefined, true)).status === 404, 'a forged photo link is refused');
    await Taker3.call(`/api/listings/${L3.id}/request`, 'DELETE');
    ok((await anon.call(link[1], 'GET', undefined, true)).status === 404, 'the email link stops working once the request is withdrawn');

    // ---- Static pages ----
    ok(/recognize each other at a public meetup/.test(await (await fetch(BASE + '/safety')).text()), 'safety page explains photos help people recognize each other at a public meetup');
    const acct = await (await fetch(BASE + '/account')).text(); ok(/id="photoFile"/.test(acct) && /photoSafetyNote/.test(acct), 'account page has the photo upload + safety message');
    const js = await (await fetch(BASE + '/js/app.js')).text(); ok(/For your safety: know who you.re meeting\./.test(js) && /recognize each other at a public pickup spot/.test(js), 'safety heading + line are in the shared UI code');
  } finally { srv.kill(); mock.close(); }
  console.log(failed ? `\n${failed} FAILED` : '\nAll photo tests passed'); process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
