(function () {
  const hub = document.getElementById('foundersHub');
  const cityBox = document.getElementById('foundersCity');
  if (hub) {
    fetch('/api/founders').then((r) => r.json()).then(({ cities }) => {
      hub.innerHTML = '<ul class="founders-city-list">' + (cities || []).map((c) => {
        const names = (c.names || []).filter(Boolean);
        const line = names.length ? names.map((n) => esc(n)).join(', ') : 'Be the first founder here. List a free item and opt in.';
        return '<li><a href="/free-stuff/' + esc(c.slug) + '/founders"><b>' + esc(c.name) + ', ' + esc(c.st) + '</b></a><span>' + line + '</span></li>';
      }).join('') + '</ul>';
    }).catch(() => { hub.innerHTML = '<p class="hint">The founders list is unavailable right now.</p>'; });
  }
  if (!cityBox) return;
  const slug = cityBox.dataset.slug, city = cityBox.dataset.city;
  const paint = (data) => {
    const founders = data.founders || [];
    let html = '';
    if (!founders.length) {
      html += '<div class="founders-invite"><h2>Be a YupFree founder for ' + esc(city) + '</h2>'
        + '<p>No one has opted in to be named a founder for this city yet. The first 100 people who list a free item here can be founders, in the order they first listed, if they say yes.</p>'
        + '<p><a class="btn btn-primary" href="/post">List a free item</a></p></div>';
    } else {
      html += '<ol class="founders-list">' + founders.map((f) => '<li><a href="/u/' + esc(f.profileId) + '">' + esc(f.name) + '</a> <span class="founder-badge">Founder</span></li>').join('') + '</ol>';
      if (data.openSpots > 0) {
        html += '<div class="founders-invite"><p>Open founder spots remain. List a free item in ' + esc(city) + ' and you can opt in if you are among the first 100 people to list here.</p>'
          + '<p><a class="btn btn-primary" href="/post">List a free item</a></p></div>';
      }
    }
    if (data.canOptIn) {
      html += '<div class="banner info" id="founderAsk"><p><b>' + esc(data.question || 'Want to be named a YupFree founder for your city?') + '</b></p>'
        + '<p class="hint">We would show your display name only, never your email, phone, or street address.</p>'
        + '<button class="btn btn-green" type="button" id="founderYes">Yes, name me a founder</button> '
        + '<button class="btn btn-ghost" type="button" id="founderNo">No thanks</button></div>';
    } else if (data.optedIn) {
      html += '<p class="hint">You are named as a founder for this city. Your display name is on this list.</p>';
    }
    cityBox.innerHTML = html;
    const yes = document.getElementById('founderYes'), no = document.getElementById('founderNo');
    const send = async (optIn) => {
      try { await api('/api/founders/opt-in', { method: 'POST', body: { slug, optIn } }); load(); }
      catch (e) { alert(e.status === 401 ? 'Log in to answer.' : e.message); }
    };
    if (yes) yes.onclick = () => send(true);
    if (no) no.onclick = () => send(false);
  };
  const load = () => fetch('/api/founders/' + encodeURIComponent(slug), { credentials: 'same-origin' }).then((r) => r.json()).then(paint)
    .catch(() => { cityBox.innerHTML = '<p class="hint">The founders list is unavailable right now.</p>'; });
  load();
})();
