// Shared header/footer, helpers and listing cards.
const LOGO = `<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="19" fill="#0f766e"/><path d="M11 21c0-5 4-9 9-9s9 4 9 9-4 8-9 8c-3 0-5-1-6.5-2.5" fill="none" stroke="#fde68a" stroke-width="3" stroke-linecap="round"/><path d="M13.5 26.5 9 31" stroke="#fde68a" stroke-width="3" stroke-linecap="round"/><circle cx="20" cy="21" r="3.2" fill="#f97352"/></svg>`;
const LOGO_XMAS = `<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="19" fill="#157a3a"/><path d="M11 21c0-5 4-9 9-9s9 4 9 9-4 8-9 8c-3 0-5-1-6.5-2.5" fill="none" stroke="#fde68a" stroke-width="3" stroke-linecap="round"/><path d="M13.5 26.5 9 31" stroke="#fde68a" stroke-width="3" stroke-linecap="round"/><circle cx="20" cy="21" r="3.2" fill="#c41e3a"/></svg>`;
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function api(url, opts = {}) {
  const r = await fetch(url, { headers: { 'content-type': 'application/json' }, credentials: 'same-origin', ...opts, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'Something went wrong'), { status: r.status, data: j });
  return j;
}
// ---- Show/hide password (eye) button on every password box ----
const EYE = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.9 10.9 0 0 1 12 19C5 19 1 12 1 12a19.8 19.8 0 0 1 5.06-5.94M9.9 4.24A10.4 10.4 0 0 1 12 4c7 0 11 8 11 8a19.9 19.9 0 0 1-3.17 4.19M14.12 14.12A3 3 0 1 1 9.88 9.88"/><path d="M1 1l22 22"/></svg>';
function passwordToggle(input) {
  if (!input || input._pwt) return; input._pwt = true;
  const wrap = document.createElement('span'); wrap.className = 'pw-wrap';
  input.parentNode.insertBefore(wrap, input); wrap.appendChild(input);
  const label = input.id ? (document.querySelector(`label[for="${input.id}"]`)?.textContent || 'password').replace(/\(.*?\)/g, '').trim().toLowerCase() : 'password';
  const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'pw-toggle';
  if (input.id) btn.setAttribute('aria-controls', input.id);
  const paint = (show) => { btn.innerHTML = show ? EYE_OFF : EYE; btn.setAttribute('aria-label', `${show ? 'Hide' : 'Show'} ${label}`); btn.setAttribute('aria-pressed', String(show)); btn.title = `${show ? 'Hide' : 'Show'} password`; };
  btn.onclick = () => { const show = input.type === 'password'; input.type = show ? 'text' : 'password'; paint(show); };
  paint(false); wrap.appendChild(btn);
}
document.addEventListener('DOMContentLoaded', () => document.querySelectorAll('input[type="password"]').forEach(passwordToggle));
// ---- Place autocomplete (cities + ZIPs, served from the bundled offline dataset: /api/places) ----
function placeAutocomplete(input) {
  if (!input || input._pl) return; input._pl = true;
  const wrap = input.parentElement; if (getComputedStyle(wrap).position === 'static') wrap.style.position = 'relative';
  const ul = document.createElement('ul'); ul.className = 'place-sug'; ul.setAttribute('role', 'listbox'); ul.hidden = true; wrap.appendChild(ul);
  input.setAttribute('autocomplete', 'off'); input.setAttribute('autocapitalize', 'words'); input.setAttribute('spellcheck', 'false');
  input.setAttribute('role', 'combobox'); input.setAttribute('aria-autocomplete', 'list'); input.setAttribute('aria-expanded', 'false');
  let items = [], sel = -1, timer, seq = 0;
  const close = () => { ul.hidden = true; sel = -1; input.setAttribute('aria-expanded', 'false'); };
  const paint = () => { ul.innerHTML = items.map((p, i) => `<li role="option" data-i="${i}" class="${i === sel ? 'on' : ''}">${esc(p.label)}</li>`).join(''); ul.hidden = !items.length; input.setAttribute('aria-expanded', String(!!items.length)); };
  const pick = (i) => { if (!items[i]) return; input.value = items[i].value; close(); input.dispatchEvent(new Event('change', { bubbles: true })); };
  input.addEventListener('input', () => {
    clearTimeout(timer); const v = input.value.trim(); if (v.length < 2) { items = []; close(); return; }
    timer = setTimeout(async () => { const my = ++seq; try { const r = await fetch('/api/places?q=' + encodeURIComponent(v)); const j = await r.json(); if (my !== seq) return; items = j.places || []; sel = -1; paint(); } catch { /* typing a full city or ZIP still works */ } }, 120);
  });
  input.addEventListener('keydown', (e) => {
    if (ul.hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % items.length; paint(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + items.length) % items.length; paint(); }
    else if (e.key === 'Enter' && sel >= 0) { e.preventDefault(); pick(sel); }
    else if (e.key === 'Escape') close();
  });
  ul.addEventListener('mousedown', (e) => { const li = e.target.closest('li'); if (li) { e.preventDefault(); pick(Number(li.dataset.i)); } });
  input.addEventListener('blur', () => setTimeout(close, 150));
}
document.addEventListener('DOMContentLoaded', () => document.querySelectorAll('input[data-place]').forEach(placeAutocomplete));
// Check the city/state/ZIP box (no free search is used). Shows the error under the box; resolves true when it is a real place.
const NO_LOC = 'No location found. Enter a city, state, or ZIP code.';
async function checkLocation(input) {
  const field = input.parentElement; let err = field.querySelector('.field-error');
  if (!err) { err = document.createElement('div'); err.className = 'field-error'; err.id = `${input.id || 'loc'}Err`; err.setAttribute('role', 'alert'); field.appendChild(err); input.setAttribute('aria-describedby', err.id); }
  const show = (m) => { err.textContent = m; input.setAttribute('aria-invalid', m ? 'true' : 'false'); return !m; };
  const v = input.value.trim();
  if (!v || !/[a-z0-9]/i.test(v)) return show(NO_LOC);
  try { const r = await fetch('/api/location?loc=' + encodeURIComponent(v), { credentials: 'same-origin' }); return show(r.ok ? '' : NO_LOC); }
  catch { return show(''); } // offline blip: let the server decide
}
// Remember the last place searched on this device only (localStorage, never sent anywhere until you search).
const savedPlace = () => { try { return localStorage.getItem('yf_loc') || ''; } catch { return ''; } };
const rememberPlace = (v) => { try { if (v) localStorage.setItem('yf_loc', String(v).slice(0, 60)); } catch { /* optional */ } };
// Top banner. Logo position is one switch: 'left' (default) or 'center'.
const LOGO_POSITION = 'left';
const IC = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON_BELL = IC('<path d="M6 9a6 6 0 1 1 12 0c0 5 2 6.5 2 6.5H4S6 14 6 9z"/><path d="M10 19a2 2 0 0 0 4 0"/>');
const ICON_INBOX = IC('<path d="M3 13l2.5-7.5A2 2 0 0 1 7.4 4h9.2a2 2 0 0 1 1.9 1.5L21 13"/><path d="M3 13v5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5h-5.5a2.5 2.5 0 0 1-5 0H3z"/>');
const XMAS_TREE = `<span class="xmas-tree" aria-hidden="true"><svg viewBox="0 0 32 36"><polygon points="16,2 27,16 5,16" fill="#157a3a"/><polygon points="16,10 29,26 3,26" fill="#0f5132"/><rect x="13.5" y="26" width="5" height="7" rx="1" fill="#7c4a1e"/><polygon points="16,1 17.2,4.2 20.6,4.2 17.9,6.2 18.9,9.4 16,7.4 13.1,9.4 14.1,6.2 11.4,4.2 14.8,4.2" fill="#f5c542"/><circle cx="12" cy="14" r="1.5" fill="#c41e3a"/><circle cx="20" cy="15" r="1.5" fill="#f5c542"/><circle cx="16" cy="21" r="1.6" fill="#c41e3a"/><circle cx="11" cy="22" r="1.4" fill="#f8fafc"/><circle cx="21" cy="22.5" r="1.4" fill="#c41e3a"/></svg></span>`;
const CANDY_BURGER = `<svg class="candy-burger" viewBox="0 0 42 32" width="36" height="26" aria-hidden="true"><g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M5 7h24c4.2 0 6.5 2.2 6.5 5.2" stroke="#9f1239" stroke-width="5.2"/><path d="M5 7h24c4.2 0 6.5 2.2 6.5 5.2" stroke="#fff7f4" stroke-width="2.1" stroke-dasharray="3.2 3.6"/><path d="M5 15h24c4.2 0 6.5 2.2 6.5 5.2" stroke="#0f5132" stroke-width="5.2"/><path d="M5 15h24c4.2 0 6.5 2.2 6.5 5.2" stroke="#fff7f4" stroke-width="2.1" stroke-dasharray="3.2 3.6"/><path d="M5 23h24c4.2 0 6.5 2.2 6.5 5.2" stroke="#9f1239" stroke-width="5.2"/><path d="M5 23h24c4.2 0 6.5 2.2 6.5 5.2" stroke="#fff7f4" stroke-width="2.1" stroke-dasharray="3.2 3.6"/></g></svg>`;
function xmasOn() { return document.documentElement.classList.contains('xmas'); }
function logoMark() { return xmasOn() ? LOGO_XMAS : LOGO; }
function header() {
  const xmas = xmasOn();
  return `<header class="site-header logo-${LOGO_POSITION}"><div class="container nav">
  <a class="brand brand-sm" href="/">${logoMark()}${xmas ? XMAS_TREE : ''}<span>Yup<b>Free</b></span></a>
  <nav class="nav-links" id="navLinks" aria-label="Main"><a href="/search">Find free stuff</a><a href="/post">Give something</a><a href="/pricing">Pricing</a><a href="/safety">Safety</a><a href="/faq">FAQ</a><a class="nav-signup" href="/signup">Sign up free</a></nav>
  <div class="nav-actions">
   <a class="nav-ic" id="navAlerts" href="/account#wanted" title="Alerts: matches for your “Alert me when it’s free” items">${ICON_BELL}<span class="nav-lbl">Alerts</span><b class="nav-badge" id="badgeAlerts" hidden></b></a>
   <a class="nav-ic" id="navMsgs" href="/account#pickups" title="Messages: pickup requests and intros">${ICON_INBOX}<span class="nav-lbl">Messages</span><b class="nav-badge" id="badgeMsgs" hidden></b></a>
   <span id="authLinks"><a class="btn btn-green btn-sm" href="/login">Log in</a></span>
   <button class="menu-btn" id="menuBtn" type="button" aria-label="Menu" aria-expanded="false" aria-controls="navLinks">${xmas ? CANDY_BURGER : '☰'}</button>
  </div></div>${xmas ? '<p class="xmas-verse">For unto us a child is born…</p>' : ''}</header>`;
}
function wireHeader() {
  const btn = document.getElementById('menuBtn'), nav = document.getElementById('navLinks');
  if (btn && nav) btn.onclick = (e) => { e.stopPropagation(); const o = nav.classList.toggle('open'); btn.setAttribute('aria-expanded', String(o)); };
  document.addEventListener('click', (e) => {
    if (nav && !e.target.closest('#navLinks, #menuBtn')) { nav.classList.remove('open'); btn && btn.setAttribute('aria-expanded', 'false'); }
    if (!e.target.closest('.acct')) document.querySelector('.acct-menu')?.setAttribute('hidden', '');
  });
}
function accountMenu(user, premium) {
  const el = document.getElementById('authLinks'); if (!el) return;
  const name = esc(user.name || 'Account');
  el.innerHTML = `<div class="acct"><button class="btn btn-ghost btn-sm acct-btn" id="acctBtn" type="button" aria-haspopup="true" aria-expanded="false"><span class="acct-name">${premium ? '⭐ ' : ''}${name}</span> <span aria-hidden="true">▾</span></button>
   <div class="acct-menu" id="acctMenu" hidden><a href="/account">My account</a><a href="/account#wanted">Alerts</a><a href="/account#pickups">Messages (requests &amp; pickups)</a><a href="/post">Post a free item</a><button type="button" id="acctOut">Log out</button></div></div>`;
  const b = document.getElementById('acctBtn'), m = document.getElementById('acctMenu');
  b.onclick = (e) => { e.stopPropagation(); m.hidden = !m.hidden; b.setAttribute('aria-expanded', String(!m.hidden)); };
  document.getElementById('acctOut').onclick = async () => { try { await api('/api/logout', { method: 'POST' }); } catch {} location.href = '/'; };
}
function setBadge(id, n) { const b = document.getElementById(id); if (!b) return; n = Number(n) || 0; b.hidden = !n; b.textContent = n > 9 ? '9+' : String(n); }
function footer() {
  return `<footer class="site-footer"><div class="container"><div class="footer-grid">
  <div><a class="brand" href="/" style="color:#fff">${logoMark()}${xmasOn() ? XMAS_TREE : ''}<span>Yup<b>Free</b></span></a><p style="max-width:320px;font-size:14px">Yup, it's free. One search across community giveaways, partner networks and the big marketplaces, anywhere in the US.</p></div>
  <div><h4>Product</h4><a href="/search">Search</a><a href="/free-stuff">Free stuff by city</a><a href="/free-stuff-near-me">Free stuff near me</a><a href="/free-stuff-on-offerup-and-marketplace">OfferUp &amp; Marketplace searches</a><a href="/curb-alerts-near-me">Curb alerts near me</a><a href="/post">Post a free item</a><a href="/pricing">Pricing</a><a href="/account">My account &amp; alerts</a><a href="#share" data-share="footer">Share YupFree</a></div>
  <div><h4>Help</h4><a href="/about">About &amp; our story</a><a href="/safety">Safety tips</a><a href="/community">Community guidelines</a><a href="/faq">FAQ</a><a href="/about-data">Where listings come from</a><a href="mailto:support@yupfree.com">Contact support</a></div>
  <div><h4>Legal</h4><a href="/terms">Terms of Use</a><a href="/privacy">Privacy Policy</a><a href="/community#prohibited">Prohibited items</a><a href="/terms#subscription">Cancel anytime policy</a><a href="/privacy#ccpa">Do Not Sell or Share My Info</a></div></div>
  <div class="elist" id="footerList"></div><div class="legal-line"><img class="boa-logo" src="/img/theboaco-logo-footer.png" alt="TheBOAco LLC logo" width="18" height="18" loading="lazy"> © 2026 TheBOAco LLC · 12650 N Beach St Ste 114 PMB 6003, Fort Worth, TX 76244. YupFree is a service of TheBOAco LLC. YupFree is not affiliated with, endorsed by, or sponsored by Facebook/Meta, Craigslist, Nextdoor, OfferUp, Freecycle, Buy Nothing or Trash Nothing. Links to those sites open their own search pages; we do not copy or scrape their listings. Items are offered by individuals “as is.” Check recalls at <a style="display:inline" href="https://www.cpsc.gov/Recalls" target="_blank" rel="noopener">CPSC.gov</a>.</div></div></footer>`;
}
async function mountChrome() {
  document.body.insertAdjacentHTML('afterbegin', header());
  document.body.insertAdjacentHTML('beforeend', footer());
  wireHeader();
  try {
    const { user, premium, pendingPickups, wantedUnread } = await api('/api/me');
    window.ME = { user, premium, pendingPickups };
    if (user) { accountMenu(user, premium); const nl = document.querySelector('.nav-signup'); if (nl) nl.remove(); }
    setBadge('badgeAlerts', wantedUnread); setBadge('badgeMsgs', pendingPickups);
    window.ME.wantedUnread = wantedUnread;
    document.dispatchEvent(new CustomEvent('me', { detail: window.ME }));
  } catch {}
  const fl = document.getElementById('footerList'); if (fl) emailListForm(fl, 'footer');
}
function timeAgo(l) {
  const h = l.postedHoursAgo ?? Math.max(0, Math.round((Date.now() - new Date(l.postedAt)) / 36e5));
  return h < 1 ? 'just now' : h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
}
const SRC_LABEL = { community: 'YupFree', trashnothing: 'via Trash Nothing' };
function card(l) {
  return `<article class="card" tabindex="0" data-id="${esc(l.id)}">
   <div class="img"><img loading="lazy" src="${esc(l.image)}" alt="${esc(l.title)}"><span class="badge">FREE</span><span class="badge src">${esc(SRC_LABEL[l.source] || l.source)}</span></div>
   <div class="body"><h3>${esc(l.title)}</h3>
   <div class="meta"><span>📍 ${esc(l.neighborhood || '')}${l.distance != null ? ` · ${l.distance} mi` : ''}</span><span>🕒 ${timeAgo(l)}</span></div>${giverLine(l.poster,true)}
   <div class="desc">${esc(l.description)}</div>
   <div class="foot"><span class="tag">${esc(l.category)}</span><span class="hint">${esc(l.condition || '')}</span></div></div></article>`;
}
function openListing(l) {
  let m = $('#listingModal');
  if (!m) { document.body.insertAdjacentHTML('beforeend', '<div class="modal" id="listingModal" onclick="if(event.target===this)this.classList.remove(\'open\')"><div class="box"></div></div>'); m = $('#listingModal'); }
  const viewName = l.source === 'trashnothing' ? 'Trash Nothing' : (SRC_LABEL[l.source] || 'source');
  const contact = l.source === 'community' ? '' : l.url ? `<a class="btn btn-green" target="_blank" rel="noopener" href="${esc(l.url)}">View on ${esc(viewName)} ↗</a>`
    : `<button class="btn btn-green" onclick="alert('Messaging is coming soon. In this prototype, contact relay is a stub.')">Message giver</button>`;
  m.querySelector('.box').innerHTML = `<img src="${esc(l.image)}" alt=""><div class="in">
      <h2 style="margin:0 0 6px">${esc(l.title)}</h2><div class="meta hint">📍 ${esc(l.neighborhood)}${l.distance != null ? ` · ${l.distance} mi away` : ''} · ${esc(l.pickup || '')} · Condition: ${esc(l.condition || 'n/a')}</div>
   <p>${esc(l.description)}</p>${l.source === 'community' ? giverLine(l.poster) + '<div id="xbox" class="xbox">Loading…</div>' : ''}
   <div class="banner warn">Safety first: meet in daylight, bring a friend for big items, inspect before you take it, and check <a href="https://www.cpsc.gov/Recalls" target="_blank" rel="noopener">CPSC recalls</a> for cribs, car seats, strollers and appliances. <a href="/safety">More tips</a></div>
   <div style="display:flex;gap:10px;flex-wrap:wrap">${contact}<button class="btn btn-ghost" onclick="reportListing('${esc(l.id)}')">Report</button><button class="btn btn-ghost" onclick="document.getElementById('listingModal').classList.remove('open')">Close</button></div></div>`;
  m.classList.add('open');
  if (l.source === 'community') loadListingActions(l);
}
function showReportLoginPrompt() {
  let m = document.getElementById('reportLoginModal');
  if (!m) {
    document.body.insertAdjacentHTML('beforeend', '<div class="modal" id="reportLoginModal" onclick="if(event.target===this)this.classList.remove(\'open\')"><div class="box"><div class="in" id="reportLoginBody"></div></div></div>');
    m = document.getElementById('reportLoginModal');
  }
  m.querySelector('#reportLoginBody').innerHTML = `<h2 style="margin:0 0 8px">Log in to report a listing</h2>
    <p>You need a free YupFree account to report a listing. Signing in helps us stop fake or repeat reports.</p>
    <div style="display:flex;gap:10px;flex-wrap:wrap">
      <a class="btn btn-primary" href="/login">Log in</a>
      <a class="btn btn-green" href="/signup">Sign up free</a>
      <button type="button" class="btn btn-ghost" onclick="document.getElementById('reportLoginModal').classList.remove('open')">Cancel</button>
    </div>`;
  m.classList.add('open');
}
async function reportListing(id) {
  if (!window.ME || !window.ME.user) { showReportLoginPrompt(); return; }
  const reason = prompt('What is wrong with this listing? (e.g. not free, unsafe, recalled, prohibited)');
  if (!reason) return;
  try { await api(`/api/listings/${encodeURIComponent(id)}/report`, { method: 'POST', body: { reason } }); alert('Thanks, our team will review it.'); }
  catch (e) { if (e.status === 401) showReportLoginPrompt(); else alert(e.message); }
}
function bindCards(container, list) {
  container.querySelectorAll('.card').forEach((el) => el.addEventListener('click', () => openListing(list.find((x) => x.id === el.dataset.id))));
}
document.addEventListener('DOMContentLoaded', mountChrome);
// Keep an explicit Christmas preview flag on in-site links so owner review can move between pages.
document.addEventListener('DOMContentLoaded', () => {
  const flag = new URLSearchParams(location.search).get('xmas');
  if (flag !== 'preview' && flag !== 'off' && flag !== '1' && flag !== '0') return;
  document.querySelectorAll('a[href^="/"]').forEach((a) => {
    try {
      const u = new URL(a.getAttribute('href'), location.origin);
      if (u.origin !== location.origin) return;
      u.searchParams.set('xmas', flag);
      a.setAttribute('href', u.pathname + u.search + u.hash);
    } catch {}
  });
});

// ---- Profile photos: required to post or ask; shown only to the other person in an exchange ----
const SAFETY_HEAD = 'For your safety: know who you’re meeting.';
const SAFETY_LINE = 'Your photo helps you and the other person recognize each other at a public pickup spot.';
const EMAIL_SHARE_REQUEST = 'If the giver picks you, YupFree emails both of you an introduction and shares your email addresses so you can arrange pickup. We only share them with each other, and only when you’re picked.';
const EMAIL_SHARE_PICK = 'When you pick someone, YupFree emails both of you an introduction and shares your email addresses so you can arrange pickup. We only share them with each other, and only when you pick.';
const photoSafetyNote = () => `<div class="photo-safety" role="note"><b>${SAFETY_HEAD}</b><span>${SAFETY_LINE}</span></div>`;
/** Round photo (or an initial when there is none). Photos load from an access-checked route, never a public URL. */
function avatar(id, name, has, size) {
  const init = esc((String(name || '?').trim()[0] || '?').toUpperCase());
  return has ? `<img class="who-photo ${size || ''}" src="/api/users/${encodeURIComponent(id)}/photo" alt="Photo of ${esc(name)}" loading="lazy">` : `<span class="who-photo none ${size || ''}" title="No photo yet" aria-label="${esc(name)} has no photo yet">${init}</span>`;
}
/** Shown instead of the Post / I want this form when the signed-in user has no profile photo yet. */
function needsPhotoPrompt(next) {
  return `<div class="photo-prompt" role="alert"><div class="pp-ico" aria-hidden="true">📷</div><div><h3>Add your photo to continue</h3>${photoSafetyNote()}
   <p class="hint" style="margin:8px 0 12px">A clear photo of you is required before you can post an item or ask for one. Only the other person in an exchange sees it. We never show it publicly.</p>
   <a class="btn btn-green" href="/account?photo=needed&next=${encodeURIComponent(next || location.pathname + location.search)}#photo">Add my photo</a></div></div>`;
}
async function reportPhoto(userId, listingId) {
  const reason = prompt('What’s wrong with this photo? (for example: it isn’t a clear photo of a person)'); if (!reason) return;
  try { await api(`/api/users/${encodeURIComponent(userId)}/photo/report`, { method: 'POST', body: { reason, listingId } }); alert('Thanks. Our team will review this photo.'); } catch (e) { alert(e.message); }
}

// ---- Giver trust line, requests, pickups and reviews ----
const stars = (n) => '★'.repeat(Math.round(n)) + '☆'.repeat(5 - Math.round(n));
function giverLine(p, compact) {
  if (!p) return '';
  const r = p.completed ? `<span class="stars" title="${p.average} out of 5">${stars(p.average)}</span> <b>${p.average}</b> · ${p.completed} completed giveaway${p.completed === 1 ? '' : 's'}` : 'New giver · no reviews yet';
  return compact ? `<div class="giver compact">${p.completed ? `<span class="stars">★</span> ${p.average} · ${p.completed} giveaway${p.completed === 1 ? '' : 's'}` : 'New giver'}</div>`
    : `<div class="giver">🎁 Given by <a href="/u/${esc(p.id)}">${esc(p.name)}</a> · ${r}</div>`;
}
const when = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
function ownerRequests(st, id) {
  if (st.pickedUp && !(st.requests || []).some((x) => x.status === 'selected' || x.status === 'confirmed')) return '<p class="hint">Marked as picked up.</p>';
  const rows = (st.requests || []).map((x) => `<div class="req"><div class="req-who">${avatar(x.requesterId, x.name, x.hasPhoto, 'lg')}<div><b>${esc(x.name)}</b> <span class="hint">· asked ${when(x.at)}${x.received ? ` · received ${x.received} item${x.received === 1 ? '' : 's'} on YupFree` : ' · new here'}</span>${x.message ? `<div class="hint">“${esc(x.message)}”</div>` : ''}${x.hasPhoto ? `<button type="button" class="linkbtn" data-rp="${esc(x.requesterId)}">Report photo</button>` : '<div class="hint">No photo yet</div>'}</div></div>
    <div>${x.status === 'confirmed' ? `<span class="pill ok">✅ Picked up · rated ${x.rating}★</span>` : x.status === 'selected' ? `<span class="pill">⏳ Picked up by ${esc(x.name)} · waiting for them to confirm</span><div class="hint" style="margin-top:4px">Look for the person in this photo at pickup.</div>` : `<button class="btn btn-green btn-sm" data-pick="${esc(x.requesterId)}">Picked up by ${esc(x.name)}</button>`}</div></div>`).join('');
  const reopen = (st.requests || []).some((x) => x.status === 'selected') ? `<p><button class="btn btn-ghost btn-sm" data-reopen="1">Not picked up? Put it back up for requests</button></p>` : '';
  return rows ? `<h4 style="margin:12px 0 6px">${st.requests.length} request${st.requests.length === 1 ? '' : 's'}: who picked it up?</h4><p class="hint">${EMAIL_SHARE_PICK}</p>${photoSafetyNote()}${rows}${reopen}` : '<p class="hint">No requests yet. When someone taps “I want this”, they show up here.</p>';
}
async function renderOwner(id, el, after) {
  const st = await api(`/api/listings/${encodeURIComponent(id)}/state`);
  el.innerHTML = ownerRequests(st, id);
  el.querySelectorAll('[data-pick]').forEach((b) => b.onclick = async () => {
    if (!confirm(`Mark this item as picked up by ${b.textContent.replace('Picked up by ', '')}? We'll email both of you an introduction and share your email addresses so you can arrange pickup. They will also be asked to confirm and rate the pickup.`)) return;
    try { await api(`/api/listings/${encodeURIComponent(id)}/pickup`, { method: 'POST', body: { requesterId: b.dataset.pick } }); renderOwner(id, el, after); after && after(); } catch (e) { alert(e.message); }
  });
  el.querySelectorAll('[data-rp]').forEach((b) => b.onclick = () => reportPhoto(b.dataset.rp, id));
  el.querySelectorAll('[data-reopen]').forEach((b) => b.onclick = async () => { await api(`/api/listings/${encodeURIComponent(id)}/reopen`, { method: 'POST' }); renderOwner(id, el, after); after && after(); });
}
async function loadListingActions(l) {
  const box = document.getElementById('xbox'); if (!box) return;
  try {
    const st = await api(`/api/listings/${encodeURIComponent(l.id)}/state`);
    if (st.isOwner) { box.innerHTML = '<div class="hint">This is your listing.</div><div id="ownerReq"></div>'; return renderOwner(l.id, box.querySelector('#ownerReq')); }
    if (st.pickedUp) { box.innerHTML = '<div class="banner warn">This item has been picked up.</div>'; return; }
    if (!st.signedIn) { box.innerHTML = `<button class="btn btn-green" id="wantBtn">🙋 I want this</button> <span class="hint">Free account needed (it takes a minute).</span>`; box.querySelector('#wantBtn').onclick = () => { location.href = '/signup'; }; return; }
    if (st.myRequest === 'selected') { box.innerHTML = `<div class="banner ok">🎉 The giver marked this as picked up by you. <a href="/account#pickups"><b>Confirm pickup &amp; rate</b></a></div><p class="hint">${EMAIL_SHARE_REQUEST}</p><div class="req-who" style="margin-top:10px">${avatar(st.poster.id, st.poster.name, st.poster.hasPhoto, 'lg')}<div><b>${esc(st.poster.name)}</b> is the giver. Look for them at pickup.</div></div>${photoSafetyNote()}`; return; }
    if (st.myRequest === 'requested') { box.innerHTML = `<div class="banner ok">✅ You asked for this. The giver chooses who gets it, and you will see a “Confirm pickup &amp; rate” prompt in your account if it is you. <button class="btn btn-ghost btn-sm" id="unwant">Withdraw</button></div><p class="hint">${EMAIL_SHARE_REQUEST}</p>`; box.querySelector('#unwant').onclick = async () => { await api(`/api/listings/${encodeURIComponent(l.id)}/request`, { method: 'DELETE' }); loadListingActions(l); }; return; }
    if (st.needsPhoto) { box.innerHTML = needsPhotoPrompt(location.pathname + location.search); return; }
    box.innerHTML = `<textarea id="wantMsg" aria-label="Optional note to the giver" maxlength="200" rows="2" placeholder="Optional note to the giver (when you can pick up…)" style="width:100%;margin-bottom:8px"></textarea><button class="btn btn-green" id="wantBtn">🙋 I want this</button> <span class="hint" id="wantErr"></span><p class="hint" style="margin:10px 0 0">${EMAIL_SHARE_REQUEST}</p>`;
    box.querySelector('#wantBtn').onclick = async () => { try { await api(`/api/listings/${encodeURIComponent(l.id)}/request`, { method: 'POST', body: { message: box.querySelector('#wantMsg').value } }); loadListingActions(l); } catch (e) { if (e.data && e.data.needsPhoto) box.innerHTML = needsPhotoPrompt(location.pathname + location.search); else box.querySelector('#wantErr').textContent = e.message; } };
  } catch (e) { box.textContent = ''; }
}
// Recipient prompt: confirm pickup + 1-5 stars + optional short review.
async function renderPickups(el) {
  const { pickups } = await api('/api/pickups/pending');
  if (!pickups.length) { el.innerHTML = '<p class="hint">Nothing waiting. When a giver marks an item as picked up by you, it shows up here.</p>'; return 0; }
  el.innerHTML = pickups.map((p) => `<div class="pickup" data-id="${esc(p.id)}"><img src="${esc(p.image || '/img/boxes.jpg')}" alt=""><div class="pk-body">
    <div class="req-who" style="margin-bottom:8px">${avatar(p.posterId, p.poster, p.posterHasPhoto, 'lg')}<div><b>${esc(p.poster)}</b> is the giver. Look for them at pickup.</div></div><p class="hint">${EMAIL_SHARE_REQUEST}</p>${photoSafetyNote()}
    <h4 style="margin:10px 0 2px">Did you pick up “${esc(p.title)}” from ${esc(p.poster)}?</h4>
    <div class="hint">Confirm it and rate the pickup. Only confirm if it really happened.</div>
    <div class="starpick" role="radiogroup" aria-label="Rating">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="star" data-v="${n}" aria-label="${n} star${n > 1 ? 's' : ''}">★</button>`).join('')}<span class="hint starlabel">Tap to rate</span></div>
    <textarea maxlength="500" rows="3" placeholder="Short review (optional): was the pickup easy? Was the item as described?" style="width:100%"></textarea>
    <div class="hint"><span class="cnt">0</span>/500</div><div class="pk-err banner warn" style="display:none"></div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:8px"><button class="btn btn-green go">Confirm pickup &amp; rate</button><button class="btn btn-ghost btn-sm no">I didn’t pick this up</button></div></div></div>`).join('');
  const labels = ['', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];
  el.querySelectorAll('.pickup').forEach((box) => {
    let v = 0; const ta = box.querySelector('textarea'), err = box.querySelector('.pk-err');
    const paint = () => { box.querySelectorAll('.star').forEach((b) => b.classList.toggle('on', Number(b.dataset.v) <= v)); box.querySelector('.starlabel').textContent = v ? `${v} star${v > 1 ? 's' : ''} · ${labels[v]}` : 'Tap to rate'; };
    box.querySelectorAll('.star').forEach((b) => b.onclick = () => { v = Number(b.dataset.v); paint(); });
    ta.oninput = () => { box.querySelector('.cnt').textContent = ta.value.length; };
    box.querySelector('.go').onclick = async () => {
      err.style.display = 'none'; if (!v) { err.textContent = 'Tap a star rating first.'; err.style.display = ''; return; }
      try { await api(`/api/pickups/${encodeURIComponent(box.dataset.id)}/confirm`, { method: 'POST', body: { rating: v, review: ta.value } }); box.innerHTML = '<div class="banner ok">Thank you! Your pickup is confirmed and your rating was saved.</div>'; document.querySelector('.pickup-banner')?.remove(); }
      catch (e) { err.textContent = e.message; err.style.display = ''; }
    };
    box.querySelector('.no').onclick = async () => { if (!confirm('Tell the giver you did not pick this up?')) return; await api(`/api/pickups/${encodeURIComponent(box.dataset.id)}/decline`, { method: 'POST' }); box.remove(); document.querySelector('.pickup-banner')?.remove(); };
  });
  return pickups.length;
}
document.addEventListener('me', ({ detail }) => {
  const n = detail && detail.pendingPickups; if (!n || document.querySelector('.pickup-banner')) return;
  document.querySelector('.site-header')?.insertAdjacentHTML('afterend', `<div class="pickup-banner">📦 You have ${n} pickup${n === 1 ? '' : 's'} to confirm. <a href="/account#pickups"><b>Confirm pickup &amp; rate →</b></a></div>`);
});

// ---- Opt-in email list form (footer + account). Checkbox is never pre-ticked. ----
const LIST_CONSENT = 'Yes, email me YupFree news and tips. I can unsubscribe at any time.';
function emailListForm(el, source, prefill) {
  el.innerHTML = `<form class="elform" novalidate><strong>Get YupFree news &amp; tips <span class="hint">(optional)</span></strong>
   <div class="elrow"><input type="email" name="email" required placeholder="you@example.com" autocomplete="email" aria-label="Email address" value="${esc(prefill || '')}"><button class="btn btn-primary btn-sm" type="submit">Sign me up</button></div>
   <input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px;opacity:0">
   <label class="elcheck"><input type="checkbox" name="consent"> <span>${esc(LIST_CONSENT)}</span></label>
   <div class="elmsg" role="status"></div><small>We only email you if you tick the box, and every email has a one-click unsubscribe. <a href="/privacy#email">How we use your email</a></small></form>`;
  const form = el.querySelector('form'), msg = el.querySelector('.elmsg');
  form.onsubmit = async (e) => {
    e.preventDefault(); msg.className = 'elmsg';
    try {
      const r = await api('/api/email-list', { method: 'POST', body: { email: form.email.value, consent: form.consent.checked, source, website: form.website.value } });
      msg.textContent = r.message; msg.classList.add('ok'); form.consent.checked = false;
    } catch (err) { msg.textContent = err.message; msg.classList.add('bad'); }
  };
}

// ---- Wanted-item alerts: "Alert me when it's free" (Premium; YupFree + Trash Nothing official API) ----
const ALERT_RADII = [5, 10, 25, 50, 100];
const DEFAULT_ALERT_RADIUS = 25;
function snapAlertRadius(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return DEFAULT_ALERT_RADIUS;
  return ALERT_RADII.reduce((best, a) => Math.abs(a - x) < Math.abs(best - x) ? a : best, DEFAULT_ALERT_RADIUS);
}
function parseKeywordList(s) {
  const parts = (Array.isArray(s) ? s : String(s || '').split(/[,\n;]+/)).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const seen = new Set(), out = [];
  for (const p of parts) { const k = p.toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(p.slice(0, 40)); } }
  return out;
}
function wantedPrefill(over) {
  const searchForm = document.getElementById('sform');
  const f = searchForm || document.getElementById('heroSearch');
  const o = { name: '', keywords: '', zip: '', radius: DEFAULT_ALERT_RADIUS, ...over };
  if (f) {
    const q = ((f.q && f.q.value) || '').trim();
    o.name = o.name || q;
    o.keywords = o.keywords || q.split(/\s+/).filter(Boolean).join(', ');
    const loc = ((f.loc && f.loc.value) || '').trim();
    o.zip = o.zip || (loc && !/^\d{1,4}$|^\d{3}$/.test(loc) ? loc : '');
    // Inherit radius from a real search; the homepage slider's default of 10 should not override the alert default of 25.
    if (searchForm && f.radius && f.radius.value !== '') o.radius = snapAlertRadius(f.radius.value);
    else o.radius = snapAlertRadius(o.radius);
  } else {
    o.radius = snapAlertRadius(o.radius);
  }
  return o;
}
function bindKeywordChips(box, hidden, initial) {
  const chips = box.querySelector('.kw-chips');
  const input = box.querySelector('input[type="text"]');
  const count = box.parentElement.querySelector('.kw-count');
  let words = parseKeywordList(initial);
  const render = (msg) => {
    chips.innerHTML = words.map((w, i) => `<span class="kw-chip">${esc(w)} <button type="button" data-i="${i}" aria-label="Remove ${esc(w)}">×</button></span>`).join('');
    hidden.value = words.join(', ');
    if (count) { count.textContent = msg || `${words.length} / 10 keywords`; count.classList.toggle('bad', Boolean(msg)); }
    chips.querySelectorAll('button[data-i]').forEach((b) => { b.onclick = () => { words.splice(Number(b.dataset.i), 1); render(); input.focus(); }; });
  };
  const addFrom = (raw) => {
    const incoming = parseKeywordList(raw);
    if (!incoming.length) return true;
    const next = parseKeywordList([...words, ...incoming]);
    if (next.length > 10) { render('You can enter up to 10 keywords.'); return false; }
    words = next; render(); return true;
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); if (addFrom(input.value)) input.value = ''; }
    else if (e.key === 'Backspace' && !input.value && words.length) { words.pop(); render(); }
  });
  input.addEventListener('input', () => {
    if (input.value.includes(',') || input.value.includes(';')) {
      const parts = input.value.split(/[,;]+/);
      const rest = parts.pop();
      if (addFrom(parts.join(','))) input.value = rest || '';
    }
  });
  input.addEventListener('blur', () => { if (addFrom(input.value)) input.value = ''; });
  render();
  return () => { if (addFrom(input.value)) input.value = ''; return parseKeywordList(hidden.value); };
}
function openWanted(pre = {}) {
  let m = document.getElementById('wantedModal');
  if (!m) { document.body.insertAdjacentHTML('beforeend', '<div class="modal" id="wantedModal" onclick="if(event.target===this)this.classList.remove(\'open\')"><div class="box wanted-box"></div></div>'); m = document.getElementById('wantedModal'); }
  const me = window.ME || {}, premium = Boolean(me.premium), signedIn = Boolean(me.user);
  const gate = premium ? '' : `<div class="banner warn upsell"><b>🔒 Premium feature.</b> ${signedIn ? 'Upgrade to Premium ($2.99/month) to get notified the moment a matching item is posted on YupFree or Trash Nothing.' : 'Create a free account, then upgrade to Premium ($2.99/month) to get notified the moment a matching item is posted on YupFree or Trash Nothing.'} <a class="btn btn-green btn-sm" href="${signedIn ? '/pricing' : '/signup'}">${signedIn ? 'See Premium' : 'Sign up free'}</a> <a href="/pricing">See pricing</a></div>`;
  const id = pre.identifiers || {};
  const radius = snapAlertRadius(pre.radius);
  const radiusOpts = ALERT_RADII.map((n) => `<option value="${n}"${n === radius ? ' selected' : ''}>${n} miles</option>`).join('');
  m.querySelector('.box').innerHTML = `<div class="in"><h2 style="margin:0 0 4px">🔔 Alert me when it’s free</h2>
   <p class="hint" style="margin:0 0 10px">We’ll even alert you when the free item you want becomes available. We watch <b>YupFree</b> listings and <b>Trash Nothing</b> posts (official API, each result links back to its post) near the location you save.</p>${gate}
   <form id="wForm"><fieldset ${premium ? '' : 'disabled'} style="border:0;padding:0;margin:0">
   <label>Item name<input name="name" required maxlength="80" placeholder="Queen bed frame" value="${esc(pre.name || '')}"></label>
   <label>Keywords <span class="hint">(up to 10; all must match)</span>
    <div class="kw-box" id="kwBox"><span class="kw-chips"></span><input type="text" id="kwInput" maxlength="40" placeholder="Type a word, then Enter or comma" autocomplete="off"></div>
    <input type="hidden" name="keywords" value="${esc(Array.isArray(pre.keywords) ? pre.keywords.join(', ') : (pre.keywords || ''))}">
    <div class="kw-count">0 / 10 keywords</div></label>
   <div class="idgrid"><label>Brand<input name="brand" placeholder="IKEA" value="${esc((id.brand || []).join(', '))}"></label><label>Model<input name="model" placeholder="Malm" value="${esc((id.model || []).join(', '))}"></label>
   <label>Size<input name="size" placeholder="queen" value="${esc((id.size || []).join(', '))}"></label><label>Color<input name="color" placeholder="gray, grey" value="${esc((id.color || []).join(', '))}"></label></div>
   <p class="hint" style="margin:0 0 8px">Identifiers are optional. If you fill one in, a listing must mention it. A comma means “or” inside one field (gray, grey).</p>
   <label>Skip listings that mention <span class="hint">(optional, commas)</span><input name="exclude" placeholder="broken, needs repair" value="${esc((pre.exclude || []).join(', '))}"></label>
   <div class="idgrid"><label>City, state or ZIP<input name="zip" required data-place maxlength="60" placeholder="Denver, CO or 80202" value="${esc(pre.zip || '')}"></label>
   <label>How far will you travel?<select name="radius">${radiusOpts}</select></label></div>
   <label class="elcheck"><input type="checkbox" name="email" checked> <span>Also email me when a match is found <span class="hint">(you can turn this off later in your account)</span></span></label>
   <div id="wErr" class="banner warn" style="display:none"></div>
   <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px"><button class="btn btn-green" type="submit">Alert me when it’s free</button><button class="btn btn-ghost" type="button" id="wClose">Close</button></div></fieldset></form></div>`;
  const form = m.querySelector('#wForm'), err = m.querySelector('#wErr');
  placeAutocomplete(form.zip);
  const getKeywords = bindKeywordChips(m.querySelector('#kwBox'), form.keywords, form.keywords.value);
  m.querySelector('#wClose').onclick = () => m.classList.remove('open');
  form.onsubmit = async (e) => {
    e.preventDefault(); err.style.display = 'none';
    const keywords = getKeywords();
    if (!keywords.length) { err.textContent = 'Add at least one keyword.'; err.style.display = ''; return; }
    if (keywords.length > 10) { err.textContent = 'You can enter up to 10 keywords.'; err.style.display = ''; return; }
    try {
      const r = await api('/api/wanted', { method: 'POST', body: { name: form.name.value, keywords, identifiers: { brand: form.brand.value, model: form.model.value, size: form.size.value, color: form.color.value }, exclude: form.exclude.value, zip: form.zip.value, radius: Number(form.radius.value), email: form.email.checked } });
      const now = (r.availableNow || []).map((l) => `<li>${esc(l.title)}${l.source === 'trashnothing' ? ' <span class="hint">(via Trash Nothing)</span>' : ''}</li>`).join('');
      m.querySelector('.in').innerHTML = `<h2 style="margin:0 0 6px">✅ We’re watching for “${esc(r.alert.name)}”</h2><p>We’ll tell you in your account (and in a banner at the top of the site) as soon as a matching item is posted on YupFree or Trash Nothing within ${r.alert.radius} miles of ${esc(r.alert.label || r.alert.zip)}.</p>${now ? `<div class="banner ok"><b>Already available now:</b><ul style="margin:6px 0 0 18px">${now}</ul>Search for it to see ${r.availableNow.length === 1 ? 'it' : 'them'}.</div>` : ''}<div style="display:flex;gap:10px;flex-wrap:wrap"><a class="btn btn-green" href="/account#wanted">Manage my alerts</a><button class="btn btn-ghost" onclick="document.getElementById('wantedModal').classList.remove('open')">Close</button></div>`;
      document.dispatchEvent(new CustomEvent('wanted-changed'));
    } catch (ex) {
      err.innerHTML = esc(ex.message) + (ex.data && ex.data.upsell ? ` <a href="${signedIn ? '/pricing' : '/signup'}"><b>${signedIn ? 'See Premium' : 'Sign up free'}</b></a>` : ''); err.style.display = '';
    }
  };
  m.classList.add('open');
}

document.addEventListener('me', ({ detail }) => {
  const n = detail && detail.wantedUnread; if (!n || document.querySelector('.wanted-banner')) return;
  document.querySelector('.site-header')?.insertAdjacentHTML('afterend', `<div class="pickup-banner wanted-banner">🔔 ${n} new match${n === 1 ? '' : 'es'} for your wanted items. <a href="/account#wanted"><b>See what’s available →</b></a></div>`);
});

// ---- Campaign attribution: remembers the UTM tags for this tab only (sessionStorage, no cookie) so signup can record which link brought someone in ----
(function () {
  try {
    const p = new URLSearchParams(location.search);
    if (p.get('utm_source') || p.get('utm_medium') || p.get('utm_campaign')) {
      sessionStorage.setItem('yf_acq', JSON.stringify({ source: p.get('utm_source') || '', medium: p.get('utm_medium') || '', campaign: p.get('utm_campaign') || '', content: p.get('utm_content') || '', landing: location.pathname }));
    }
  } catch { /* storage blocked: attribution is optional */ }
})();
function yfAcq() { try { return JSON.parse(sessionStorage.getItem('yf_acq') || 'null'); } catch { return null; } }

// ---- Share YupFree (no rewards attached). Uses the phone's share sheet when available, otherwise a small dialog. ----
const SHARE_TEXT = 'Found a site that searches free furniture and household items near you. Yup, it’s free:';
function shareLink(surface) { return `${location.origin}/?utm_source=share&utm_medium=referral&utm_campaign=user_share&utm_content=${encodeURIComponent(surface || 'site')}`; }
function trackShare(channel) { try { fetch('/api/track', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ event: 'share_click', channel }), keepalive: true }); } catch {} }
async function openShare(surface) {
  const url = shareLink(surface);
  if (navigator.share) {
    try { trackShare('native'); await navigator.share({ title: 'YupFree: yup, it’s free', text: SHARE_TEXT, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  let m = document.getElementById('shareModal'); if (m) m.remove();
  const enc = encodeURIComponent, body = `${SHARE_TEXT} ${url}`;
  document.body.insertAdjacentHTML('beforeend', `<div class="modal" id="shareModal" role="dialog" aria-modal="true" aria-label="Share YupFree" onclick="if(event.target===this)this.classList.remove('open')"><div class="box"><div class="in">
   <h2 style="margin:0 0 6px">Share YupFree</h2><p class="hint" style="margin:0 0 14px">Know someone who could use free furniture or wants to give something away? Send them this link. Sharing is just sharing: no rewards, no tracking of your friends.</p>
   <div class="elrow"><input type="text" readonly value="${esc(url)}" aria-label="Share link" id="shareUrl" style="flex:1;font:inherit;padding:10px 12px;border:1.5px solid var(--line);border-radius:12px;min-width:0"><button class="btn btn-green" type="button" id="shareCopy">Copy link</button></div>
   <div class="share-row"><a class="btn btn-ghost btn-sm" data-ch="facebook" target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u=${enc(url)}">Facebook</a><a class="btn btn-ghost btn-sm" data-ch="x" target="_blank" rel="noopener" href="https://twitter.com/intent/tweet?text=${enc(SHARE_TEXT)}&url=${enc(url)}">X</a><a class="btn btn-ghost btn-sm" data-ch="email" href="mailto:?subject=${enc('Free stuff near you')}&body=${enc(body)}">Email</a><a class="btn btn-ghost btn-sm" data-ch="sms" href="sms:?&body=${enc(body)}">Text</a></div>
   <p style="margin:14px 0 0"><button class="btn btn-ghost btn-sm" type="button" id="shareClose">Close</button></p></div></div></div>`);
  m = document.getElementById('shareModal');
  m.querySelector('#shareClose').onclick = () => m.classList.remove('open');
  m.querySelector('#shareCopy').onclick = async (ev) => {
    const input = m.querySelector('#shareUrl');
    try { await navigator.clipboard.writeText(url); } catch { input.select(); document.execCommand('copy'); }
    ev.target.textContent = 'Copied!'; trackShare('copy');
  };
  m.querySelectorAll('[data-ch]').forEach((a) => a.addEventListener('click', () => trackShare(a.dataset.ch)));
  m.classList.add('open'); m.querySelector('#shareCopy').focus();
}
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('[data-share]'); if (!b) return;
  e.preventDefault(); openShare(b.dataset.share);
});
