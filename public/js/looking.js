(function () {
  const side = document.getElementById('lookingSide');
  if (side) {
    const refresh = async () => {
      const loc = (document.getElementById('loc') || {}).value || savedPlace();
      if (!loc) { side.innerHTML = '<p class="hint">Set a location to see what neighbors are looking for nearby.</p>'; return; }
      try {
        const { city } = await api('/api/major-city?loc=' + encodeURIComponent(loc));
        if (!city) { side.innerHTML = '<p class="hint">Looking for boards are on major city pages. <a href="/free-stuff">Find your city</a>.</p>'; return; }
        const data = await api('/api/looking?slug=' + encodeURIComponent(city.slug));
        const rows = (data.requests || []).slice(0, 4);
        side.innerHTML = '<h3>Looking for in ' + esc(city.name) + '</h3>'
          + (rows.length ? '<ul class="looking-mini">' + rows.map((r) => '<li>' + esc(r.item) + '</li>').join('') + '</ul>' : '<p class="hint">No Looking for posts in ' + esc(city.name) + ' yet.</p>')
          + '<p><a class="btn btn-ghost btn-sm" href="/free-stuff/' + esc(city.slug) + '/looking">Open the Looking for board</a></p>'
          + '<p class="hint">Say what you need nearby. Givers can see real demand. No public chat, and no contact details.</p>';
      } catch { side.innerHTML = '<p class="hint">The Looking for board is unavailable right now.</p>'; }
    };
    window.refreshLookingSide = refresh;
    document.addEventListener('me', refresh);
    refresh();
  }
  const box = document.getElementById('lookingBoard'); if (!box) return;
  const slug = box.dataset.slug, city = box.dataset.city;
  const paint = (data) => {
    const rows = data.requests || [];
    const list = rows.length
      ? '<ul class="looking-list">' + rows.map((r) => '<li><b>' + esc(r.item) + '</b>'
        + (r.note ? '<span class="hint"> · ' + esc(r.note) + '</span>' : '')
        + '<small>' + esc(r.name) + ' · ' + timeAgo({ postedAt: r.at }) + '</small>'
        + (r.mine ? ' <button type="button" class="linkbtn" data-rm="' + esc(r.id) + '">Remove</button>' : ' <button type="button" class="linkbtn" data-rep="' + esc(r.id) + '">Report</button>')
        + '</li>').join('') + '</ul>'
      : '<p class="hint">Nobody has posted a Looking for request in ' + esc(city) + ' yet. If you need something nearby, add it below so givers can see it.</p>';
    box.innerHTML = list
      + '<form class="form looking-form" id="lookingForm">'
      + '<div class="field"><label for="lookingItem">What are you looking for?</label><input id="lookingItem" maxlength="80" required placeholder="e.g. twin bed frame"></div>'
      + '<div class="field"><label for="lookingNote">Optional note (no phone, email, or street address)</label><input id="lookingNote" maxlength="200" placeholder="Size, pickup timing…"></div>'
      + '<div class="error" id="lookingErr"></div>'
      + '<button class="btn btn-primary" type="submit">Post to the Looking for board</button>'
      + '<p class="hint">A free account is required so we can moderate spam. Search stays free with no sign-up.</p></form>'
      + '<p><a class="btn btn-ghost btn-sm" href="/post">Have one of these? Post a free item</a></p>';
    const form = document.getElementById('lookingForm'), err = document.getElementById('lookingErr');
    form.onsubmit = async (e) => {
      e.preventDefault(); err.textContent = '';
      try {
        await api('/api/looking', { method: 'POST', body: { slug, item: form.lookingItem.value, note: form.lookingNote.value } });
        load();
      } catch (ex) {
        err.textContent = ex.status === 401 ? 'Log in or create a free account to post on this board.' : ex.message;
        if (ex.status === 401) err.innerHTML = 'Log in or <a href="/signup">create a free account</a> to post on this board. Search stays free with no sign-up.';
      }
    };
    box.querySelectorAll('[data-rm]').forEach((b) => b.onclick = async () => { await api('/api/looking/' + b.dataset.rm, { method: 'DELETE' }); load(); });
    box.querySelectorAll('[data-rep]').forEach((b) => b.onclick = async () => {
      const reason = prompt('Why are you reporting this post? (spam, personal info, abuse…)'); if (!reason) return;
      try { await api('/api/looking/' + b.dataset.rep + '/report', { method: 'POST', body: { reason } }); b.textContent = 'Reported'; b.onclick = null; }
      catch (ex) { alert(ex.status === 401 ? 'Log in to report a post.' : ex.message); }
    });
  };
  const load = () => fetch('/api/looking?slug=' + encodeURIComponent(slug), { credentials: 'same-origin' }).then((r) => r.json()).then((data) => {
    if (data.error) { box.innerHTML = '<p class="hint">' + esc(data.error) + '</p>'; return; }
    paint(data);
  }).catch(() => { box.innerHTML = '<p class="hint">The Looking for board is unavailable right now.</p>'; });
  load();
})();
