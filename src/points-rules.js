// Render the official rules for /rewards/rules. PROMO_LIVE=on removes draft labels.
const fs = require('fs');
const path = require('path');
const { CONFIG } = require('./points-config');
const points = require('./points');

const RULES = path.join(__dirname, '..', 'content', 'official-rules.md');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function launchDateLabel() {
  const data = points.read();
  const ms = points.promoStartMs(data);
  return new Intl.DateTimeFormat('en-US', { timeZone: CONFIG.timezone, month: 'long', day: 'numeric', year: 'numeric' }).format(new Date(ms));
}

function launchDateTimeLabel() {
  const data = points.read();
  const ms = points.promoStartMs(data);
  const date = launchDateLabel();
  const time = new Intl.DateTimeFormat('en-US', { timeZone: CONFIG.timezone, hour: 'numeric', minute: '2-digit' }).format(new Date(ms));
  return `${date} at ${time} CT`;
}

function stripComments(md) {
  return String(md).replace(/<!--[\s\S]*?-->/g, '');
}

function fillKnown(md) {
  const date = launchDateLabel();
  const withTime = launchDateTimeLabel();
  return stripComments(md)
    .replace(/\[START DATE\] at[^\n,]*/g, withTime)
    .replace(/\[START DATE\]/g, date);
}

function inline(s) {
  return esc(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
}

function mdToHtml(md) {
  const lines = String(md).replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let list = null;
  const closeList = () => { if (list) { out.push(list === 'ol' ? '</ol>' : '</ul>'); list = null; } };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) { closeList(); continue; }
    if (line.startsWith('# ')) { closeList(); out.push(`<h1>${inline(line.slice(2))}</h1>`); continue; }
    if (line.startsWith('## ')) { closeList(); out.push(`<h2>${inline(line.slice(3))}</h2>`); continue; }
    if (/^\*\*[^*]+\*\*$/.test(line.trim())) { closeList(); out.push(`<h3>${inline(line.trim().slice(2, -2))}</h3>`); continue; }
    if (line.startsWith('- ')) {
      if (list !== 'ul') { closeList(); out.push('<ul>'); list = 'ul'; }
      out.push(`<li>${inline(line.slice(2))}</li>`);
      continue;
    }
    const numbered = /^(\d+)\.\s+(.*)$/.exec(line);
    if (numbered) {
      if (list !== 'ol') { closeList(); out.push('<ol>'); list = 'ol'; }
      out.push(`<li>${inline(numbered[2])}</li>`);
      continue;
    }
    closeList();
    out.push(`<p>${inline(line)}</p>`);
  }
  closeList();
  return out.join('\n');
}

function rulesHtml() {
  const live = CONFIG.live();
  let md = fillKnown(fs.readFileSync(RULES, 'utf8'));
  if (!live) md = md.replace('Official Rules', 'Official Rules (DRAFT)');
  const draftNote = live ? '' : '<p class="draft-note" role="status"><b>Draft - not yet in effect.</b> These Official Rules are for review. The promotion is not open.</p>';
  return `<section class="page-pad"><div class="doc">
   ${draftNote}
   ${mdToHtml(md)}
   <p class="hint"><a href="/rewards">Back to points rewards</a></p>
  </div></section>`;
}

function overviewHtml() {
  const live = CONFIG.live();
  const start = launchDateLabel();
  const draftNote = live ? '' : '<p class="draft-note" role="status"><b>Draft preview - not yet in effect.</b> This page describes the planned listing points program. Search stays unlimited and free with no sign-up. Listing stays free.</p>';
  const rulesLabel = live ? 'Read the Official Rules' : 'Read the Official Rules (draft)';
  return `<section class="page-pad"><div class="container" style="max-width:820px">
   ${draftNote}
   <h1 class="section-title">Listing points rewards</h1>
   <p class="section-sub">${esc(CONFIG.bannerCopy)}</p>
   <div class="panel">
    <h3>How points work</h3>
    <ul>
     <li>1 point for each eligible free-item listing posted on or after ${esc(start)}.</li>
     <li>Verify the email on your account before a listing can earn a point. Listings posted before verification do not earn points later.</li>
     <li>A listing needs at least one photo of the item. The point stays pending for ${CONFIG.pendingHours} hours, or confirms sooner if the pickup is confirmed.</li>
     <li>Up to ${CONFIG.maxPointsPerDay} points per day per account. Points are tied to the registered email on the account.</li>
     <li>If you delete a listing while its point is pending or within 48 hours, the point is reversed. An admin removal or an upheld report reverses the point at any time.</li>
    </ul>
   </div>
   <div class="panel">
    <h3>50 points</h3>
    <p>${esc(CONFIG.reward50Label)}. Limit one per account. Claiming it grants ${CONFIG.reward50Months} months of Premium starting at claim time, with no auto-renew and no charge. Approximate retail value: ${esc(CONFIG.premiumAnnualLabel)}.</p>
   </div>
   <div class="panel">
    <h3>100 points</h3>
    <p>One automatic drawing entry per person when the account reaches 100 points. The drawing is on or about ${esc(CONFIG.drawingDateLabel)} for one ${esc(CONFIG.prizeLabel)}. Odds depend on the number of eligible entries. You can also enter by mail without listing items and without an account. See the Official Rules.</p>
   </div>
   <p><a class="btn btn-primary" href="/rewards/rules">${rulesLabel}</a> <a class="btn btn-ghost" href="/account#points">My points</a></p>
   <p class="hint">Promotion runs from ${esc(start)} through November 30, 2027 at 11:59 PM Central Time. Drawing on or about ${esc(CONFIG.drawingDateLabel)}.</p>
  </div></section>`;
}

module.exports = { rulesHtml, overviewHtml, fillKnown, mdToHtml, launchDateLabel, stripComments, RULES, DRAFT: RULES };
