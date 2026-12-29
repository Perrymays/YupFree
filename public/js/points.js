// Listing points UI: homepage/post banner stays truthful, account "My points" loads from /api/points.
(function () {
  const pct = (h, n) => Math.max(0, Math.min(100, Math.round(100 * (Number(h) || 0) / (Number(n) || 1))));
  async function loadPoints() {
    try { return await api('/api/points'); } catch { return null; }
  }
  function applyRulesLabels(cfg) {
    const live = Boolean(cfg && cfg.live);
    const bannerLabel = live ? 'Official Rules' : 'See the draft rules';
    document.querySelectorAll('#pointsBanner a[href="/rewards/rules"]').forEach((a) => { a.textContent = bannerLabel; });
    document.querySelectorAll('a[href="/rewards/rules"]').forEach((a) => {
      if (a.closest('.site-footer') && /Official Rules/.test(a.textContent)) a.textContent = live ? 'Official Rules' : 'Official Rules (draft)';
    });
  }
  document.addEventListener('DOMContentLoaded', async () => {
    try { const cfg = await api('/api/config'); applyRulesLabels(cfg.points || {}); } catch { /* keep the draft labels already in the HTML */ }
  });
  document.addEventListener('me', async () => {
    const box = document.getElementById('pointsBox');
    if (!box) return;
    const g = await loadPoints();
    if (!g || g.enabled === false) { box.innerHTML = '<p class="hint">Listing points are not open right now. Search stays free, and listing stays free.</p>'; return; }
    applyRulesLabels(g);
    const rulesLabel = g.rulesPageLabel || (g.live ? 'Official Rules' : 'Draft Official Rules');
    if (!g.emailVerified) {
      box.innerHTML = `<div class="banner warn" id="pointsVerifyBanner"><b>Verify your email to start earning points.</b> Search, listing, and the rest of YupFree still work as usual. Listings posted before you verify do not earn points later.</div>
        <p><button class="btn btn-green btn-sm" type="button" id="pointsResendVerify">Resend verification email</button> <span class="hint" id="pointsVerifyMsg"></span></p>
        <p class="hint">Search stays unlimited and free with no sign-up. Listing stays free. <a href="/rewards/rules">${rulesLabel}</a></p>`;
      const btn = document.getElementById('pointsResendVerify');
      if (btn) btn.onclick = async () => {
        btn.disabled = true;
        try { const r = await api('/api/verify-email/resend', { method: 'POST', body: {} }); document.getElementById('pointsVerifyMsg').textContent = r.message || 'Sent.'; }
        catch (e) { document.getElementById('pointsVerifyMsg').textContent = e.message; btn.disabled = false; }
      };
      if (location.hash === '#points') document.getElementById('pointsPanel')?.scrollIntoView();
      return;
    }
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
      <p class="hint" style="margin:12px 0">A point stays pending for ${g.pendingHours || 48} hours unless the pickup is confirmed sooner. Up to ${g.maxPointsPerDay || 10} points per day. Search stays unlimited and free with no sign-up. Listing stays free. <a href="/rewards/rules">${rulesLabel}</a></p>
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
