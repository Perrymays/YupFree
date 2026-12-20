// Marketplace-style landing + search page (used by / and /search): sidebar on the left, photo-card grid on the right.
// YupFree listings first, then Trash Nothing (with attribution). Other sites are links only.
const f = document.getElementById('sform'), params = new URLSearchParams(location.search);
const CATS = ['Furniture', 'Kitchen', 'Appliances', 'Kids & Baby', 'Books & Media', 'Garden & Plants', 'Sports & Outdoors', 'Music', 'Office', 'Moving & Packing'];
const QUICK = ['Dallas, TX', 'Fort Worth, TX', 'Houston, TX', 'Chicago, IL', 'New York, NY', 'Los Angeles, CA', 'Atlanta, GA', 'Denver, CO'];
['loc', 'q', 'desc', 'radius', 'category'].forEach((k) => { if (params.get(k)) f[k].value = params.get(k); });
if (!f.loc.value) f.loc.value = savedPlace();
const $id = (i) => document.getElementById(i);
const rv = $id('radiusVal'); const setR = () => { rv.textContent = f.radius.value + (f.radius.value == 1 ? ' mile' : ' miles'); }; f.radius.oninput = setR; setR();
f.onsubmit = (e) => { e.preventDefault(); go({ nocorrect: '' }); };
f.radius.onchange = () => go();
f.loc.addEventListener('input', () => { f.loc.setAttribute('aria-invalid', 'false'); const x = f.loc.parentElement.querySelector('.field-error'); if (x) x.textContent = ''; });

// Drawers: always open on desktop; on a phone the location box opens until the first results, and the extras stay closed.
const drawers = [$id('mkLoc'), $id('mkMore')], wide = matchMedia('(min-width: 900px)');
const syncDrawers = () => { if (wide.matches) drawers.forEach((d) => { d.open = true; }); };
if (wide.addEventListener) wide.addEventListener('change', syncDrawers);
if (!wide.matches) { $id('mkMore').open = false; if (params.get('loc') || savedPlace()) $id('mkLoc').open = false; }
const closeLocOnPhone = () => { if (!wide.matches) $id('mkLoc').open = false; };

function paintCats() {
  const cur = f.category.value;
  $id('mkCats').innerHTML = ['All', ...CATS].map((c) => { const v = c === 'All' ? '' : c; return `<button type="button" class="mk-cat${v === cur ? ' on' : ''}" data-cat="${esc(v)}" aria-pressed="${v === cur}">${esc(c)}</button>`; }).join('');
  $id('mkCats').querySelectorAll('[data-cat]').forEach((b) => { b.onclick = () => { f.category.value = b.dataset.cat; paintCats(); go(); }; });
}
paintCats();

let LAST = null;
function yupfreeBlock(own, d, hasOther) {
  // No YupFree posts but partner photos exist: one slim line (the photos are the star); the full three-button empty state only shows when there is nothing at all.
  if (!own.length && hasOther) return `<div class="mk-yf-none" style="grid-column:1/-1"><span><b>On YupFree:</b> no neighbors have posted near here yet.</span> <a class="btn btn-sm btn-primary" href="/post">🎁 Be the first to post a free item</a></div>`;
  const head = `<div class="group-head"><h3>On YupFree</h3><span class="hint">${own.length ? own.length + ' from neighbors on YupFree, listed first' : 'Nothing from neighbors on YupFree yet'}</span></div>`;
  return head + (own.length ? own.map(card).join('') : emptyState(d));
}
function partnerBlocks(other) {
  if (!other.length) return '';
  const order = [], by = {}; for (const l of other) { if (!by[l.source]) { by[l.source] = []; order.push(l.source); } by[l.source].push(l); }
  const title = { trashnothing: 'From Trash Nothing', demo: 'Sample listings' };
  const hint = { trashnothing: 'Shown with permission from the Trash Nothing official API. Each listing links back to its post on Trash Nothing.', demo: 'Sample data for testing only.' };
  return order.map((src) => { const items = by[src]; const name = title[src] || ('From ' + (SRC_LABEL[src] || src));
    return `<div class="group-head"><h3>${esc(name)}</h3><span class="hint">${esc(hint[src] || (items.length + ' from a partner network'))}</span></div>` + items.map(card).join(''); }).join('');
}
// Sidebar list of the "other places" deep links (we only link out: nothing is fetched or copied from these sites).
function dlList(d) {
  const p = d.panel || {};
  const rows = (d.deepLinks || []).map((l) => `<div class="dl-row-wrap"><a class="dl-row" target="_blank" rel="noopener noreferrer" href="${esc(l.url)}" style="--brand:${esc(l.color)}"><span class="dl-badge sm" aria-hidden="true">${esc(l.initial || (l.name || '?')[0])}</span><span class="dl-row-body"><strong>${esc(l.name)}</strong><span class="dl-filter">${esc(l.filter || '')}</span></span><span class="dl-go" aria-hidden="true">→</span></a>${l.more && l.more.length ? `<div class="more-areas">Also nearby: ${l.more.map((m) => `<a target="_blank" rel="noopener noreferrer" href="${esc(m.url)}">${esc(m.name)}</a>`).join(' · ')}</div>` : ''}</div>`).join('');
  return `<div class="dl-list">${rows}</div><p class="dl-foot">${esc(p.footnote || 'Opens each site’s own search in a new tab. Some sites ask you to sign in.')}</p>`;
}
function emptyState(d) {
  const zip = d.location.zip || (d.location.kind === 'zip' ? d.location.code : '');
  return `<div class="empty empty-rich" style="grid-column:1/-1"><h3>Nothing on YupFree within ${d.radius} miles yet</h3><p>YupFree is new in your area. Free items from partner networks (when we have them) show up here, and search links for other sites are in the left column. Here is how to get more:</p>
  <p class="free-banner" style="text-align:left"><b>Free to list. Unlimited listings. No subscription needed.</b></p>
  <div class="empty-actions"><a class="btn btn-primary" href="/post${zip ? `?zip=${zip}` : ''}">🎁 Be the first to post a free item in your area</a>
  <button class="btn btn-primary" type="button" onclick="openWanted(wantedPrefill())">🔔 Alert me when it's free</button>
  <button class="btn btn-green" type="button" onclick="document.getElementById('saveBtn').click()">🔖 Save this search</button></div>
  <p class="empty-alert-line">We'll even alert you when the free item you want becomes available.</p>
  <p class="empty-invite"><button class="btn btn-ghost" type="button" onclick="invite()">👋 Invite neighbors</button></p>
  <p class="hint" style="margin-top:14px">Tip: try a wider distance or fewer words. <span id="inviteMsg2"></span></p></div>`;
}
function welcome() {
  return `<div class="empty mk-welcome" style="grid-column:1/-1"><h3>Free stuff near you, in one place</h3><p>Enter your city or ZIP in the box on the left to see free items from YupFree neighbors and Trash Nothing. Or try a big city:</p>
  <div class="mk-quick">${document.documentElement.classList.contains('xmas') ? `<a class="chip big" href="/north-pole" data-xmas-link>North Pole</a>` : ''}${QUICK.map((c) => `<button type="button" class="chip big" data-loc="${esc(c)}">${esc(c)}</button>`).join('')}</div></div>`;
}
async function invite() {
  const zip = LAST && (LAST.location.zip || (LAST.location.kind === 'zip' ? LAST.location.code : '')) || '';
  const url = `${location.origin}/post${zip ? `?zip=${zip}&` : '?'}utm_source=invite`;
  const text = "I'm using YupFree to find free stuff nearby. Got something to give away? Post it here so neighbors can find it:";
  const say = (m) => ['inviteMsg', 'inviteMsg2'].forEach((i) => { const e = $id(i); if (e) e.textContent = m; });
  try { if (navigator.share) { await navigator.share({ title: 'YupFree: free stuff near you', text, url }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(`${text} ${url}`); say('Link copied!'); } catch { prompt('Copy this invite link:', url); }
}
function go(over = {}) {
  const p = new URLSearchParams({ loc: f.loc.value, radius: f.radius.value, q: f.q.value, desc: f.desc.value, category: f.category.value, nocorrect: params.get('nocorrect') || '', ...over });
  params.set('nocorrect', p.get('nocorrect') || '');
  for (const [k, v] of [...p]) if (!v) p.delete(k);
  const xmas = params.get('xmas'); if (xmas) p.set('xmas', xmas);
  history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : '')); run(p);
}
// Remember the same search for 10 minutes in this tab so a refresh or coming back to the page does not use another free search.
const CKEY = (p) => 'yf_run:' + p.toString();
const cached = (p) => { try { const c = JSON.parse(sessionStorage.getItem(CKEY(p)) || 'null'); return c && Date.now() - c.at < 600e3 ? c.d : null; } catch { return null; } };
const remember = (p, d) => { try { sessionStorage.setItem(CKEY(p), JSON.stringify({ at: Date.now(), d })); } catch { /* optional */ } };
const setTitle = (t, s) => { $id('rtitle').textContent = t; $id('rsub').textContent = s || ''; };
async function run(p, { useCache = false } = {}) {
  const Y = $id('yfResults'), R = $id('results');
  const clearExtra = () => ['dym', 'banners', 'rsub', 'usage'].forEach((i) => { const e = $id(i); if (e) e.textContent = ''; });
  if (!p.get('loc')) {
    Y.innerHTML = welcome(); R.innerHTML = ''; clearExtra(); setTitle('Free items near you');
    Y.querySelectorAll('[data-loc]').forEach((b) => { b.onclick = () => { f.loc.value = b.dataset.loc; go(); }; });
    return;
  }
  if (!await checkLocation(f.loc)) { Y.innerHTML = `<div class="empty" style="grid-column:1/-1" role="alert"><b>${esc(NO_LOC)}</b><br><span class="hint">Try something like Denver, CO or 80202. Type what you’re looking for in the “Item name” box.</span></div>`; R.innerHTML = ''; clearExtra(); setTitle('Free items near you'); f.loc.focus(); return; }
  Y.innerHTML = '<div class="empty" style="grid-column:1/-1">Rounding up free stuff…</div>'; R.innerHTML = ''; $id('dym').innerHTML = ''; $id('banners').innerHTML = '';
  try {
    const d = (useCache && cached(p)) || await api('/api/search?' + p);
    remember(p, d);
    rememberPlace(f.loc.value);
    setTitle(`${d.count} free ${d.count === 1 ? 'item' : 'items'} near ${d.location.label}`, `within ${d.radius} mi · free items only`);
    $id('mkNear').textContent = d.location.label;
    $id('mkSummary').textContent = `${d.location.label} · ${d.radius} mi`;
    closeLocOnPhone();
    if (d.correction) {
      $id('dym').innerHTML = `<div class="dym">✨ Showing results for <b>${esc(d.correction.corrected)}</b> <span class="hint">(you typed “${esc(d.correction.original)}”${d.correction.llmUsed ? ', fixed by AI' : ''})</span>. Search instead for <a href="#" id="useOrig">“${esc(d.correction.original)}”</a></div>`;
      $id('useOrig').onclick = (e) => { e.preventDefault(); go({ nocorrect: '1' }); };
    }
    const b = $id('banners');
    $id('usage').textContent = d.usage.premium ? '⭐ Premium' : 'Unlimited free searches';
    LAST = d;
    const own = (d.results || []).filter((l) => l.source === 'community'), other = (d.results || []).filter((l) => l.source !== 'community');
    Y.innerHTML = yupfreeBlock(own, d, other.length > 0);
    R.innerHTML = partnerBlocks(other);
    $id('dlSide').innerHTML = dlList(d);
    bindCards(Y, own); bindCards(R, other);
    $id('sourceList').innerHTML = d.sources.map((s) => `<div style="margin:6px 0">${s.ok ? '✅' : s.disabled ? '⏸️' : '⚠️'} ${esc(s.name)}${s.disabled ? ' <i>(needs API key)</i>' : ''}</div>`).join('');
  } catch (e) { Y.innerHTML = `<div class="empty" style="grid-column:1/-1">${esc(e.message)}</div>`; R.innerHTML = ''; }
}
$id('wantedBtn').onclick = () => openWanted(wantedPrefill());
$id('saveBtn').onclick = async () => {
  try {
    await api('/api/alerts', { method: 'POST', body: { loc: f.loc.value, radius: f.radius.value, q: f.q.value, desc: f.desc.value } });
    $id('banners').innerHTML = `<div class="banner ok">🔖 Saved! Re-run it any time from <a href="/account">your account</a>. For a notification when a match appears, use “Alert me when it’s free.”</div>`;
  } catch (e) { $id('banners').innerHTML = `<div class="banner warn">${esc(e.message)} ${e.status === 401 ? '<a href="/signup">Sign up free</a>' : e.status === 402 ? '<a href="/pricing"><b>Upgrade for $2.99/mo</b></a>' : ''}</div>`; }
  $id('banners').scrollIntoView({ block: 'nearest' });
};
{ const p = new URLSearchParams({ loc: f.loc.value, radius: f.radius.value, q: f.q.value, desc: f.desc.value, category: f.category.value, nocorrect: params.get('nocorrect') || '' }); for (const [k, v] of [...p]) if (!v) p.delete(k); run(p, { useCache: true }); }
