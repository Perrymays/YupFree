// Listing points UI: homepage/post banner stays truthful, account "My points" loads from /api/points.
(function () {
  const pct = (h, n) => Math.max(0, Math.min(100, Math.round(100 * (Number(h) || 0) / (Number(n) || 1))));
  async function loadPoints() {
    try { return await api('/api/points'); } catch { return null; }
  }
  function bannerHtml() {
    return `<p>Earn 1 point for every free item you list. 100 points enters you in the $100 gift card drawing.</p><a href="/rewards/rules">See the draft rules</a>`;
  }
  document.addEventListener('DOMContentLoaded', () => {
    const banner = document.getElementById('pointsBanner');
    if (banner && !banner.innerHTML.trim()) banner.innerHTML = bannerHtml();
  });
  document.addEventListener('me', async () => {
    const box = document.getElementById('pointsBox');
    if (!box) return;
    const g = await loadPoints();
    if (!g || g.enabled === false) { box.innerHTML = '<p class="hint">Listing points are not open right now. Search stays free, and listing stays free.</p>'; return; }
    const reward = g.reward50 || {};
    const drawing = g.drawing || {};
    const claimBtn = reward.unlocked && !reward.claimed
      ? '<button class="btn btn-primary btn-sm" type="button" id="claim50">Claim one free year of Premium</button>'
      : '';
    const claimed = reward.claimed
      ? `<p class="banner ok">You claimed one free year of YupFree Premium. It does not auto-renew.${reward.premiumUntil ? ` Premium from this reward runs through <b>${esc(new Date(reward.premiumUntil).toLocaleDateString())}</b>.` : ''}</p>`
      : (reward.unlocked ? '<p>You reached 50 points. Claim one free year of YupFree Premium. Limit one per account. No charge and no auto-renew.</p>' : '');
    const entered = drawing.entered ? `<p class="banner ok">${esc(drawing.message || "You're entered in the Dec 1, 2027 drawing for a $100 gift card")}</p>` : '';
    const rows = (g.listings || []).length
      ? g.listings.map((l) => `<div class="points-row"><span><b>${esc(l.title || 'Listing')}</b> <span class="hint">· ${esc(l.status)}${l.reason ? ` · ${esc(l.reason)}` : ''}</span></span><span>${l.status === 'confirmed' ? '+1' : l.status === 'pending' ? 'pending' : '0'}</span></div>`).join('')
      : '<p class="hint">No listing points yet. Post a free item with a photo to start.</p>';
    box.innerHTML = `
      <p class="points-total">${g.confirmed || 0} confirmed</p>
      <p class="hint" style="margin:0 0 10px">${g.pending || 0} pending · tied to ${esc(g.email || 'your registered email')}</p>
      <p style="margin:0 0 4px"><b>${g.progress50?.have || 0} of ${g.progress50?.need || 50}</b> toward the free year of Premium</p>
      <div class="progress"><i style="width:${pct(g.progress50?.have, g.progress50?.need)}%"></i></div>
      <p style="margin:12px 0 4px"><b>${g.progress100?.have || 0} of ${g.progress100?.need || 100}</b> toward the gift card drawing</p>
      <div class="progress"><i style="width:${pct(g.progress100?.have, g.progress100?.need)}%"></i></div>
      ${claimed}${claimBtn}${entered}
      <p class="hint" style="margin:12px 0">A point stays pending for ${g.pendingHours || 48} hours unless the pickup is confirmed sooner. Up to ${g.maxPointsPerDay || 10} points per day. Search stays unlimited and free with no sign-up. Listing stays free. <a href="/rewards/rules">Draft Official Rules</a></p>
      <h4 style="margin:16px 0 6px">Listings and points</h4>${rows}`;
    const btn = document.getElementById('claim50');
    if (btn) btn.onclick = async () => {
      btn.disabled = true;
      try { await api('/api/points/claim-50', { method: 'POST', body: {} }); location.reload(); }
      catch (e) { btn.disabled = false; alert(e.message); }
    };
    if (location.hash === '#points') document.getElementById('pointsPanel')?.scrollIntoView();
  });
})();
