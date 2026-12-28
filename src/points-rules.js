// Render the official rules draft for /rewards/rules. Known owner decisions are filled in;
// remaining brackets stay visible. The page always shows that this is a draft.
const fs = require('fs');
const path = require('path');
const { CONFIG, promoEndMs } = require('./points-config');
const points = require('./points');

const DRAFT = path.join(__dirname, '..', 'content', 'official-rules-draft.md');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function launchDateLabel() {
  const data = points.read();
  const ms = points.promoStartMs(data);
  return new Intl.DateTimeFormat('en-US', { timeZone: CONFIG.timezone, month: 'long', day: 'numeric', year: 'numeric' }).format(new Date(ms));
}

function fillKnown(md) {
  return String(md)
    .replace(/\[LAUNCH DATE\]/g, launchDateLabel())
    .replace(/\[48 hours\]/g, `${CONFIG.pendingHours} hours`)
    .replace(/\[10\]/g, String(CONFIG.maxPointsPerDay))
    .replace(/\[\$ PREMIUM ANNUAL PRICE\]/g, CONFIG.premiumAnnualLabel);
}

function mdToHtml(md) {
  const lines = String(md).replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let list = false;
  const closeList = () => { if (list) { out.push('</ul>'); list = false; } };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) { closeList(); continue; }
    if (line.startsWith('# ')) { closeList(); out.push(`<h1>${esc(line.slice(2))}</h1>`); continue; }
    if (line.startsWith('## ')) { closeList(); out.push(`<h2>${esc(line.slice(3))}</h2>`); continue; }
    if (line.startsWith('- ')) {
      if (!list) { out.push('<ul>'); list = true; }
      out.push(`<li>${esc(line.slice(2))}</li>`);
      continue;
    }
    closeList();
    out.push(`<p>${esc(line)}</p>`);
  }
  closeList();
  return out.join('\n');
}

function rulesHtml() {
  const md = fillKnown(fs.readFileSync(DRAFT, 'utf8'));
  return `<section class="page-pad"><div class="doc">
   <p class="draft-note" role="status"><b>Draft - not yet in effect.</b> These Official Rules are for review. Bracketed items still need a decision. The promotion is not open.</p>
   ${mdToHtml(md)}
   <p class="hint"><a href="/rewards">Back to points rewards</a></p>
  </div></section>`;
}

function overviewHtml() {
  const cfg = points.publicConfig();
  const start = new Intl.DateTimeFormat('en-US', { timeZone: CONFIG.timezone, month: 'long', day: 'numeric', year: 'numeric' }).format(new Date(cfg.promoStart));
  return `<section class="page-pad"><div class="container" style="max-width:820px">
   <p class="draft-note" role="status"><b>Draft preview - not yet in effect.</b> This page describes the planned listing points program. Search stays unlimited and free with no sign-up. Listing stays free.</p>
   <h1 class="section-title">Listing points rewards</h1>
   <p class="section-sub">${esc(CONFIG.bannerCopy)}</p>
   <div class="panel">
    <h3>How points work</h3>
    <ul>
     <li>1 point for each eligible free-item listing posted on or after ${esc(start)}.</li>
     <li>A listing needs at least one photo of the item. The point stays pending for ${CONFIG.pendingHours} hours, or confirms sooner if the pickup is confirmed.</li>
     <li>Up to ${CONFIG.maxPointsPerDay} points per day per account. Points are tied to the registered email on the account.</li>
     <li>If a listing is deleted within ${CONFIG.revokeDeleteWithinHours} hours, or removed for reports or by an admin, its point is taken back.</li>
    </ul>
   </div>
   <div class="panel">
    <h3>50 points</h3>
    <p>${esc(CONFIG.reward50Label)}. Limit one per account. Claiming it grants ${CONFIG.reward50Months} months of Premium starting at claim time, with no auto-renew and no charge. Approximate retail value: ${esc(CONFIG.premiumAnnualLabel)}.</p>
   </div>
   <div class="panel">
    <h3>100 points</h3>
    <p>One automatic drawing entry per person when the account reaches 100 points. The drawing is on or about ${esc(CONFIG.drawingDateLabel)} for a ${esc(CONFIG.prizeLabel)}. You can also enter by mail without listing items. See the Official Rules.</p>
   </div>
   <p><a class="btn btn-primary" href="/rewards/rules">Read the Official Rules (draft)</a> <a class="btn btn-ghost" href="/account#points">My points</a></p>
   <p class="hint">Promotion ends November 30, 2027 at 11:59 PM Central Time. Drawing on or about ${esc(CONFIG.drawingDateLabel)}.</p>
  </div></section>`;
}

module.exports = { rulesHtml, overviewHtml, fillKnown, mdToHtml, launchDateLabel, DRAFT };
