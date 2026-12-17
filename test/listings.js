// End-to-end: listing edits (owner only), photo add/remove, status, post-confirm lock,
// wanted rematch on material edits only, and login-required listing reports.
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const PORT = 3153, BASE = `http://localhost:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'yf-listings-'));
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const PNG2 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
let failed = 0; const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) failed++; };
function client(ip) {
  const jar = {};
  const call = async (p, method = 'GET', body, headers = {}) => {
    const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', 'fly-client-ip': ip, cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...headers }, body: body == null ? undefined : (headers['content-type'] && headers['content-type'] !== 'application/json' ? body : JSON.stringify(body)) });
    for (const c of r.headers.getSetCookie?.() || []) { const [kv] = c.split(';'); const i = kv.indexOf('='); const v = kv.slice(i + 1); if (c.includes('Max-Age=0')) delete jar[kv.slice(0, i)]; else jar[kv.slice(0, i)] = v; }
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  return { call };
}
let n = 0;
async function newUser(name, ip) {
  const c = client(ip);
  const r = await c.call('/api/signup', 'POST', { name, email: `${name.replace(/\W/g, '').toLowerCase()}${++n}@example.com`, password: 'password123', agreeTerms: true, agreeAge: true });
  c.id = r.body.user.id; await c.call('/api/me/photo', 'POST', { photo: require('./photo-fixture') }); return c;
}
const setUser = (id, patch) => { const f = path.join(DATA, 'users.json'); const us = JSON.parse(fs.readFileSync(f)); Object.assign(us.find((u) => u.id === id), patch); fs.writeFileSync(f, JSON.stringify(us)); };
const future = () => new Date(Date.now() + 30 * 86400e3).toISOString();
const DESC = 'Sturdy oak bookshelf with five shelves in a nice gray finish, easy porch pickup any evening.';
const fields = (over = {}) => ({ title: 'Oak bookshelf, gray', description: DESC, category: 'Furniture', condition: 'Good', zip: '60614', pickup: 'Porch pickup', status: 'available', confirmFree: true, confirmSafe: true, ...over });
const notes = (id) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, 'notifications.json'))).filter((n) => n.userId === id); } catch { return []; } };

async function main() {
  const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT, DATA_DIR: DATA, STRIPE_SECRET_KEY: '', EMAIL_PROVIDER: '', REWARDS: '', TRASHNOTHING_API_KEY: '' }, stdio: 'ignore' });
  try {
    for (let i = 0; i < 40; i++) { try { if ((await fetch(BASE + '/health')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 250)); }
    const anon = client('9.9.9.1'), Poster = await newUser('Pat Poster', '10.2.0.1'), Other = await newUser('Olly Other', '10.2.0.2'), Prem = await newUser('Pam Premium', '10.2.0.3');
    setUser(Prem.id, { premiumUntil: future() });

    ok((await anon.call('/api/listings', 'POST', fields())).status === 401, 'posting requires login');
    ok((await anon.call('/api/listings/x', 'PATCH', fields())).status === 401, 'editing requires login');
    ok((await anon.call('/api/listings/x')).status === 401, 'loading a listing for edit requires login');

    let r = await Poster.call('/api/listings', 'POST', fields({ photo: PNG }));
    const L = r.body.listing; ok(r.status === 200 && L && /^\/uploads\//.test(L.image) && !('userId' in L), 'poster creates a listing with a photo, no raw userId in the response');
    const firstPhoto = L.image;

    r = await Other.call(`/api/listings/${L.id}`, 'PATCH', fields({ title: 'Hijacked' }));
    ok(r.status === 404, 'another user cannot edit this listing');
    r = await Other.call(`/api/listings/${L.id}`);
    ok(r.status === 404, 'another user cannot load the edit form');

    r = await Poster.call(`/api/listings/${L.id}`, 'PATCH', { title: 'No confirm' });
    ok(r.status === 400 && /confirm/i.test(r.body.error || ''), 'edits use the same confirm-free and confirm-safe checks as create');
    r = await Poster.call(`/api/listings/${L.id}`, 'PATCH', fields({ title: 'Free rifle' }));
    ok(r.status === 400 && /prohibited/i.test(r.body.error || ''), 'prohibited titles are blocked on edit');
    r = await Poster.call(`/api/listings/${L.id}`, 'PATCH', fields({ zip: '12' }));
    ok(r.status === 400, 'invalid ZIP is blocked on edit');

    r = await Poster.call(`/api/listings/${L.id}`, 'PATCH', fields({ title: 'Gray oak bookshelf (updated)', images: [firstPhoto] }));
    ok(r.status === 200 && r.body.listing.title.includes('updated') && r.body.listing.image === firstPhoto, 'owner can edit the title and keep the existing photo');

    r = await Poster.call(`/api/listings/${L.id}`, 'PATCH', fields({ title: 'Gray oak bookshelf (updated)', images: [firstPhoto], photo: PNG2 }));
    ok(r.status === 200 && r.body.listing.images.length === 2 && r.body.listing.images[0] === firstPhoto, `owner can add a second photo (${(r.body.listing.images || []).length})`);
    const two = r.body.listing.images;
    r = await Poster.call(`/api/listings/${L.id}`, 'PATCH', fields({ title: 'Gray oak bookshelf (updated)', images: [two[1]] }));
    ok(r.status === 200 && r.body.listing.images.length === 1 && r.body.listing.image === two[1], 'owner can remove a photo');
    ok(!fs.existsSync(path.join(DATA, 'uploads', path.basename(firstPhoto))), 'removed photo is deleted from disk');

    r = await Poster.call(`/api/listings/${L.id}`, 'PATCH', fields({ title: 'Gray oak bookshelf (updated)', images: [] }));
    ok(r.status === 200 && r.body.listing.images.length === 0 && r.body.listing.image.startsWith('/img/') && r.body.listing.hasPhoto === false, 'removing the last photo falls back to the category image');

    r = await Poster.call(`/api/listings/${L.id}`, 'PATCH', fields({ status: 'unavailable', images: [] }));
    ok(r.status === 200 && r.body.listing.status === 'unavailable', 'owner can mark the listing no longer available');
    const hidden = await anon.call('/api/search?loc=60614&radius=10&q=bookshelf');
    ok(!(hidden.body.results || []).some((x) => x.id === L.id), 'unavailable listings are hidden from search');
    r = await Poster.call(`/api/listings/${L.id}`, 'PATCH', fields({ status: 'available', images: [] }));
    ok(r.status === 200 && r.body.listing.status === 'available', 'owner can make it available again');

    // CSRF: a cross-site form POST is not treated as a JSON edit
    r = await Poster.call(`/api/listings/${L.id}`, 'PATCH', 'title=Hacked&confirmFree=true&confirmSafe=true&zip=60614&status=available', { 'content-type': 'application/x-www-form-urlencoded' });
    ok(r.status === 400 || r.body.listing?.title !== 'Hacked', `form-encoded PATCH is not accepted as a JSON edit (${r.status})`);

    // ---- wanted rematch ----
    r = await Prem.call('/api/wanted', 'POST', { name: 'Gray oak bookshelf', keywords: 'bookshelf, oak', identifiers: { color: 'gray, grey' }, exclude: 'broken', zip: '60614', radius: 10, email: true });
    ok(r.status === 200, 'Premium user creates a wanted-item alert');
    // existing listing already matches; currentMatches are listed, but no notification until a material edit or new post
    const before = notes(Prem.id).length;

    r = await Poster.call('/api/listings', 'POST', fields({ title: 'White dresser, IKEA', description: 'A white six-drawer dresser, porch pickup.', category: 'Furniture', zip: '60614' }));
    const L2 = r.body.listing;
    ok(notes(Prem.id).length === before, 'a non-matching new listing does not notify');

    r = await Poster.call(`/api/listings/${L2.id}`, 'PATCH', fields({ title: 'Oak bookshelf, gray', description: DESC, images: [] }));
    ok(r.status === 200, 'owner changes the title and description so the listing now matches');
    const afterEdit = notes(Prem.id);
    ok(afterEdit.length === before + 1 && afterEdit.some((n) => n.listingId === L2.id), 'a material edit that starts matching sends one notification');

    r = await Poster.call(`/api/listings/${L2.id}`, 'PATCH', fields({ title: 'Oak bookshelf, gray', description: DESC + ' Porch is open after 5.', images: [] }));
    ok(notes(Prem.id).filter((n) => n.listingId === L2.id).length === 1, 'a later material edit does not re-notify the same alert for the same listing');

    const mid = notes(Prem.id).length;
    r = await Poster.call(`/api/listings/${L2.id}`, 'PATCH', fields({ title: 'Oak bookshelf, gray', description: DESC + ' Porch is open after 5.', images: [], photo: PNG }));
    ok(r.status === 200 && notes(Prem.id).length === mid, 'a photo-only change is not a material edit and does not notify');

    // ---- lock after confirmed pickup ----
    r = await Other.call(`/api/listings/${L2.id}/request`, 'POST', { message: 'Tonight works' });
    ok(r.status === 200, 'someone requests the edited listing');
    r = await Poster.call(`/api/listings/${L2.id}/pickup`, 'POST', { requesterId: Other.id });
    ok(r.status === 200, 'poster selects the recipient');
    const pending = (await Other.call('/api/pickups/pending')).body.pickups[0];
    r = await Other.call(`/api/pickups/${pending.id}/confirm`, 'POST', { rating: 5, review: 'Great giveaway' });
    ok(r.status === 200, 'recipient confirms the pickup');
    r = await Poster.call(`/api/listings/${L2.id}`, 'PATCH', fields({ title: 'Should not save', images: L2.images || [] }));
    ok(r.status === 409 && /confirmed/i.test(r.body.error || ''), 'edits are blocked after the pickup is confirmed');
    const locked = (await Poster.call(`/api/listings/${L2.id}`)).body.listing;
    ok(locked && locked.canEdit === false && locked.confirmed === true && locked.title !== 'Should not save', 'edit form is marked read-only after confirmation');

    // ---- reports ----
    r = await anon.call(`/api/listings/${L.id}/report`, 'POST', { reason: 'not free, looks like a sale' });
    ok(r.status === 401 && r.body.login, 'logged-out visitors cannot report a listing');
    r = await Poster.call(`/api/listings/${L.id}/report`, 'POST', { reason: 'not free, looks like a sale' });
    ok(r.status === 400 && /own listing/i.test(r.body.error || ''), 'you cannot report your own listing');
    r = await Other.call(`/api/listings/${L.id}/report`, 'POST', { reason: 'x' });
    ok(r.status === 400, 'a reason is required');
    r = await Other.call(`/api/listings/${L.id}/report`, 'POST', { reason: 'Not actually free, they asked for a deposit.' });
    ok(r.status === 200, 'a signed-in user can report a listing once');
    r = await Other.call(`/api/listings/${L.id}/report`, 'POST', { reason: 'Not actually free, they asked for a deposit.' });
    ok(r.status === 409, 'a second report from the same user is refused');
    r = await Prem.call(`/api/listings/${L.id}/report`, 'POST', { reason: 'Unsafe, recalled stroller parts mixed in.' });
    ok(r.status === 200, 'a different user can also report it');
    const Reporter = await newUser('Rita Reporter', '10.2.0.8');
    let codes = [];
    for (let i = 0; i < 11; i++) {
      const item = (await Poster.call('/api/listings', 'POST', fields({ title: 'Lamp number ' + i, description: 'A working desk lamp, number ' + i + ', free porch pickup tonight.' }))).body.listing;
      codes.push((await Reporter.call(`/api/listings/${item.id}/report`, 'POST', { reason: 'Looks like spam to me, number ' + i })).status);
    }
    ok(codes.slice(0, 10).every((c) => c === 200) && codes[10] === 429, `listing reports are rate-limited to 10 per user per hour (${codes.join(',')})`);
    const reports = JSON.parse(fs.readFileSync(path.join(DATA, 'reports.json')));
    ok(reports.length >= 2 && reports.every((x) => x.userId && x.reason && x.id), 'each report stores the user, reason and listing id ('+reports.length+')');
  } finally { srv.kill(); fs.rmSync(DATA, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
  console.log(failed ? `\n${failed} listing check(s) failed` : '\nall listing tests passed');
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
