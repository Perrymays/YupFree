// Cookie-free, privacy-friendly analytics stored in the existing JSON store (data/analytics.json).
// - No cookies, no local identifiers, no third parties. Only aggregate daily counters are saved.
// - "Unique visitors" are estimated with a one-way hash of IP + browser + a salt that changes every day;
//   the hashes live only in memory (never written to disk) and are discarded at midnight.
// - Requests that send Do Not Track or Global Privacy Control are not counted at all.
// - Bots and link-preview fetchers are ignored.
const crypto = require('crypto');
const { load, save } = require('./store');

const TZ = 'America/Chicago';
const KEEP_DAYS = 400;
const MAX_KEYS = 150; // per counter per day; overflow goes to "(other)" so the file cannot grow without bound
const SECRET = process.env.SESSION_SECRET || 'dev-only-change-me';
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|curl|wget|python|monitor|uptime|pingdom|go-http|node-fetch|axios|okhttp|java\//i;

let data = load('analytics.json', { days: {} });
if (!data.days) data.days = {};
let dirty = false;
let seenDay = null, seenSet = new Set(), seenBySource = new Map();

const dayKey = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: TZ });
const clean = (v, n = 40) => String(v == null ? '' : v).toLowerCase().replace(/[^a-z0-9_.\-+ ]/g, '').trim().slice(0, n);
function bump(obj, key, by = 1) {
  if (!(key in obj) && Object.keys(obj).length >= MAX_KEYS) key = '(other)';
  obj[key] = (obj[key] || 0) + by;
}
function today() {
  const k = dayKey();
  if (seenDay !== k) { seenDay = k; seenSet = new Set(); seenBySource = new Map(); }
  if (!data.days[k]) data.days[k] = { pv: 0, uv: 0, pages: {}, sources: {}, referrers: {}, utm: {}, devices: {}, events: {} };
  return data.days[k];
}
const optedOut = (req) => req.headers['dnt'] === '1' || req.headers['sec-gpc'] === '1';
const isBot = (req) => !req.headers['user-agent'] || BOT.test(req.headers['user-agent']);

// Collapse variable paths so counters stay small and contain no personal data.
function normPath(p) {
  p = String(p || '/').split('?')[0].replace(/\/+$/, '') || '/';
  if (/^\/u\/[^/]+$/.test(p)) return '/u/:id';
  if (/^\/free-stuff\/[^/]+\/founders$/.test(p)) return '/free-stuff/:slug/founders';
  if (/^\/free-stuff\/[^/]+\/looking$/.test(p)) return '/free-stuff/:slug/looking';
  return p.slice(0, 80).toLowerCase();
}
const REF_NAMES = [
  [/(^|\.)google\./, 'google'], [/(^|\.)bing\.com$/, 'bing'], [/duckduckgo\.com$/, 'duckduckgo'], [/(^|\.)yahoo\./, 'yahoo'],
  [/(^|\.)facebook\.com$|(^|\.)fb\.com$|^fb\.me$/, 'facebook'], [/(^|\.)instagram\.com$/, 'instagram'], [/(^|\.)nextdoor\.com$/, 'nextdoor'],
  [/(^|\.)reddit\.com$/, 'reddit'], [/(^|\.)tiktok\.com$/, 'tiktok'], [/(^|\.)t\.co$|(^|\.)twitter\.com$|(^|\.)x\.com$/, 'x'],
  [/(^|\.)pinterest\./, 'pinterest'], [/(^|\.)youtube\.com$|^youtu\.be$/, 'youtube'], [/(^|\.)linkedin\.com$/, 'linkedin'],
];
function refHost(req) {
  const ref = req.headers.referer || req.headers.referrer || '';
  try { return new URL(ref).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; }
}
function classify(req) {
  const q = req.query || {};
  const utm = { source: clean(q.utm_source), medium: clean(q.utm_medium), campaign: clean(q.utm_campaign), content: clean(q.utm_content) };
  const host = refHost(req);
  const own = host === 'yupfree.com' || /^localhost/.test(host);
  let source = utm.source;
  if (!source && host && !own) { source = (REF_NAMES.find(([re]) => re.test(host)) || [null, host])[1]; }
  if (!source) source = 'direct';
  return { utm, source, host: own ? '' : host, hasUtm: Boolean(utm.source || utm.medium || utm.campaign) };
}

/** Count one page view. Safe to call on any GET that returns an HTML page. */
function pageview(req) {
  try {
    if (optedOut(req) || isBot(req)) return;
    const d = today(), c = classify(req);
    const fp = crypto.createHash('sha256').update(`${seenDay}|${SECRET}|${req.headers['fly-client-ip'] || req.ip || ''}|${req.headers['user-agent'] || ''}`).digest('hex').slice(0, 20);
    const isNew = !seenSet.has(fp); if (isNew) { seenSet.add(fp); d.uv++; }
    d.pv++;
    bump(d.pages, normPath(req.path));
    bump(d.sources, c.source);
    if (c.host) bump(d.referrers, c.host);
    if (c.hasUtm) {
      const key = [c.utm.source || '-', c.utm.medium || '-', c.utm.campaign || '-', c.utm.content || '-'].join('|');
      if (!(key in d.utm) && Object.keys(d.utm).length >= MAX_KEYS) d.utm['(other)'] = d.utm['(other)'] || { pv: 0, uv: 0 };
      const slot = d.utm[key] || d.utm['(other)'] || (d.utm[key] = { pv: 0, uv: 0 });
      slot.pv++;
      const sk = `${key}|${fp}`; if (!seenBySource.has(sk)) { seenBySource.set(sk, 1); slot.uv++; }
    }
    bump(d.devices, /mobi|android|iphone|ipad/i.test(req.headers['user-agent'] || '') ? 'mobile' : 'desktop');
    dirty = true;
  } catch { /* analytics must never break a page */ }
}
/** Count a named event (search, signup, listing_posted, share_click:native, ...). */
function event(req, name) {
  try {
    if (req && (optedOut(req) || isBot(req))) return;
    bump(today().events, String(name || '').toLowerCase().replace(/[^a-z0-9_:\-]/g, '').slice(0, 40) || 'unknown'); dirty = true;
  } catch {}
}
/** Sanitize an attribution object sent by the browser at signup. */
function sanitizeAcq(a) {
  if (!a || typeof a !== 'object') return null;
  const o = { source: clean(a.source), medium: clean(a.medium), campaign: clean(a.campaign), content: clean(a.content), landing: normPath(String(a.landing || '').slice(0, 80)) };
  return (o.source || o.medium || o.campaign) ? o : null;
}

function flush() {
  if (!dirty) return;
  dirty = false;
  const cutoff = dayKey(new Date(Date.now() - KEEP_DAYS * 864e5));
  for (const k of Object.keys(data.days)) if (k < cutoff) delete data.days[k];
  try { save('analytics.json', data); } catch {}
}
setInterval(flush, 15000).unref();
process.on('SIGTERM', () => { flush(); process.exit(0); });
process.on('SIGINT', () => { flush(); process.exit(0); });

module.exports = { pageview, event, sanitizeAcq, flush, classify, normPath, TZ, dayKey, _data: () => data };
