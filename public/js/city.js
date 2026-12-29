// City landing pages: live preview of nearby free items and the distance label. No cookies, no tracking.
(function () {
  const r = document.getElementById('radius'), rv = document.getElementById('radiusVal');
  if (r && rv) r.oninput = () => { rv.textContent = r.value + (r.value == 1 ? ' mile' : ' miles'); };
  featuredLocal();
  const box = document.getElementById('live'); if (!box) return;
  const { zip, radius, city, mode, kind, slug, cat } = box.dataset;
  if (mode === 'cached') return cachedPreview(box, { zip, radius, city, kind, slug, cat });
  fetch('/api/featured?loc=' + encodeURIComponent(zip))
    .then((x) => x.json())
    .then(({ results }) => {
      const cutoff = Date.now() - 30 * 864e5; // only show posts from the last 30 days, newest first
      const items = (results || []).filter((l) => new Date(l.postedAt).getTime() >= cutoff).sort((a, b) => ((a.source === 'community' ? 0 : 1) - (b.source === 'community' ? 0 : 1)) || (new Date(b.postedAt) - new Date(a.postedAt))).slice(0, 6);
      if (!items.length) {
        box.innerHTML = '<p>Nothing from YupFree neighbors or Trash Nothing came up in this quick preview for ' + esc(city) + '. Run the full search above, or <a href="/post">list something you are giving away</a> so the next person nearby finds it.</p>';
        return;
      }
      box.innerHTML = '<ul class="live-list">' + items.map((l) => {
        const q = encodeURIComponent((l.title || '').split(' ').slice(0, 2).join(' '));
        return '<li><a href="/search?loc=' + esc(zip) + '&radius=' + esc(radius) + '&q=' + q + '">' + esc(l.title) + '</a><small>' + esc((SRC_LABEL[l.source] || l.source) + (l.distance != null ? ' · ' + l.distance + ' mi' : '') + ' · ' + timeAgo(l)) + '</small></li>';
      }).join('') + '</ul>';
    })
    .catch(() => { box.innerHTML = '<p class="hint">The live preview is unavailable right now. The full search above still works.</p>'; });
})();

function featuredLocal() {
  const box = document.getElementById('featuredLocal'); if (!box) return;
  fetch('/api/city-featured?slug=' + encodeURIComponent(box.dataset.slug || ''))
    .then((x) => x.json())
    .then(({ listing }) => {
      if (!listing) { box.hidden = true; box.innerHTML = ''; return; }
      const badge = listing.poster && listing.poster.founder ? ' <span class="founder-badge">Founder</span>' : '';
      box.hidden = false;
      box.innerHTML = '<div class="featured-local"><p class="featured-kicker">Newest local community listing</p>'
        + '<a class="featured-card" href="/search?loc=' + encodeURIComponent(listing.zip || '') + '&q=' + encodeURIComponent((listing.title || '').split(' ')[0] || '') + '">'
        + '<img src="' + esc(listing.image || '/img/boxes.jpg') + '" alt="">'
        + '<span><b>' + esc(listing.title) + '</b>' + badge
        + '<small>' + esc(listing.neighborhood || '') + ' · ' + timeAgo(listing) + '</small></span></a></div>';
    })
    .catch(() => { box.hidden = true; });
}

// Hidden-until-ready pages (expansion cities, categories, moving) read a cached index only, never the live APIs.
function cachedPreview(box, d) {
  fetch('/api/area-preview?' + new URLSearchParams({ kind: d.kind || 'city', slug: d.slug || '', cat: d.cat || '' }))
    .then((x) => x.json())
    .then(({ results }) => {
      const items = (results || []).slice(0, 6);
      if (!items.length) {
        box.innerHTML = '<p>No recent listings near ' + esc(d.city) + ' have come through YupFree yet. Run the search above (it checks again live), or <a href="/post">list something you are giving away</a>.</p>';
        return;
      }
      box.innerHTML = '<ul class="live-list">' + items.map((l) => {
        const ext = /^https?:/.test(l.url || '');
        const href = l.url || ('/search?loc=' + encodeURIComponent(d.zip) + '&radius=' + encodeURIComponent(d.radius));
        return '<li><a href="' + esc(href) + '"' + (ext ? ' rel="noopener nofollow" target="_blank"' : '') + '>' + esc(l.title) + '</a><small>' + esc((SRC_LABEL[l.source] || l.source) + ' · ' + l.distance + ' mi · ' + timeAgo(l) + ' · may be taken') + '</small></li>';
      }).join('') + '</ul>';
    })
    .catch(() => { box.innerHTML = '<p class="hint">The preview is unavailable right now. The search above still works.</p>'; });
}
