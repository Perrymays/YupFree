#!/usr/bin/env node
// Marketing report from YupFree's cookie-free analytics + account data. Prints aggregates only (never emails or names).
//   node scripts/analytics-report.js            last 30 days
//   node scripts/analytics-report.js --days=7   last 7 days
//   node scripts/analytics-report.js --json     machine-readable
// On Fly:  ~/.fly/bin/flyctl ssh console -a yupfree -C "node scripts/analytics-report.js --days=7"
const fs = require('fs');
const path = require('path');
const DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const rd = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); } catch { return d; } };
const arg = (n, d) => { const a = process.argv.find((x) => x.startsWith(`--${n}=`)); return a ? a.split('=')[1] : d; };
const DAYS = Math.max(1, Number(arg('days', 30)));
const AS_JSON = process.argv.includes('--json');
const TZ = 'America/Chicago';
const dayKey = (d) => d.toLocaleDateString('en-CA', { timeZone: TZ });
const since = dayKey(new Date(Date.now() - (DAYS - 1) * 864e5));

const an = rd('analytics.json', { days: {} }).days || {};
const users = rd('users.json', []);
const list = rd('email-list.json', []);
const listings = rd('community-listings.json', []);
const days = Object.keys(an).filter((k) => k >= since).sort();
const sum = (f) => days.reduce((a, k) => a + (f(an[k]) || 0), 0);
const merge = (get) => { const o = {}; for (const k of days) for (const [name, v] of Object.entries(get(an[k]) || {})) o[name] = (o[name] || 0) + (typeof v === 'number' ? v : v.pv || 0); return o; };
const top = (o, n = 12) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n);

const premiumNow = (u) => ['active', 'trialing'].includes(u.subscription?.status) || (u.subscription?.status === 'canceling' && new Date(u.subscription.currentPeriodEnd) > new Date());
const recent = users.filter((u) => dayKey(new Date(u.createdAt)) >= since);
const acqKey = (u) => (u.acq ? [u.acq.source || '-', u.acq.medium || '-', u.acq.campaign || '-', u.acq.content || '-'].join('|') : '(no campaign link)');
const bySignup = {};
for (const u of recent) { const k = acqKey(u); bySignup[k] = bySignup[k] || { signups: 0, premium: 0 }; bySignup[k].signups++; if (premiumNow(u)) bySignup[k].premium++; }
const utm = {};
for (const k of days) for (const [key, v] of Object.entries(an[k].utm || {})) { utm[key] = utm[key] || { visits: 0, uniques: 0 }; utm[key].visits += v.pv || 0; utm[key].uniques += v.uv || 0; }
const events = merge((d) => d.events);
const out = {
  period: { from: since, to: dayKey(new Date()), days: DAYS, daysWithData: days.length },
  totals: { pageviews: sum((d) => d.pv), estimatedVisitors: sum((d) => d.uv), searches: events.search || 0, limitedSearches: events.search_limited || 0, signups: events.signup || 0, listingsPosted: events.listing_posted || 0, emailListSignups: events.email_signup || 0,
    shareClicks: Object.entries(events).filter(([k]) => k.startsWith('share_click')).reduce((a, [, v]) => a + v, 0) },
  accounts: { total: users.length, newInPeriod: recent.length, premiumNow: users.filter(premiumNow).length, premiumFromPeriodSignups: recent.filter(premiumNow).length },
  emailList: { total: list.length, subscribed: list.filter((e) => e.status === 'subscribed').length, pending: list.filter((e) => e.status === 'pending').length, unsubscribed: list.filter((e) => e.status === 'unsubscribed').length },
  communityListings: { total: listings.length, available: listings.filter((l) => l.status === 'available').length },
  sources: top(merge((d) => d.sources)), referrers: top(merge((d) => d.referrers)), pages: top(merge((d) => d.pages), 15), devices: merge((d) => d.devices), events,
  campaigns: Object.entries(utm).map(([key, v]) => ({ key, ...v, ...(bySignup[key] || { signups: 0, premium: 0 }) })).sort((a, b) => b.visits - a.visits),
  signupsByCampaign: Object.entries(bySignup).map(([key, v]) => ({ key, ...v })).sort((a, b) => b.signups - a.signups),
  daily: days.map((k) => ({ day: k, pageviews: an[k].pv, visitors: an[k].uv, searches: (an[k].events || {}).search || 0, signups: (an[k].events || {}).signup || 0 })),
};
if (AS_JSON) { console.log(JSON.stringify(out, null, 2)); process.exit(0); }

const pad = (s, n) => String(s).padEnd(n), rpad = (s, n) => String(s).padStart(n);
const row = (arr, w) => arr.map((c, i) => (i === 0 ? pad(c, w[i]) : rpad(c, w[i]))).join('  ');
const hr = (t) => console.log(`\n== ${t} ==`);
console.log(`YupFree marketing report: ${out.period.from} to ${out.period.to} (${out.period.daysWithData} day(s) with data of the last ${DAYS}, Central time)`);
console.log('Visitors are estimates (hashed network+browser per day). Visits from Do Not Track / Global Privacy Control browsers and bots are not counted.');
hr('Totals'); const t = out.totals;
console.log(`Pageviews ${t.pageviews} | Est. visitors ${t.estimatedVisitors} | Searches ${t.searches} (+${t.limitedSearches} hit the free limit) | Signups ${t.signups} | Listings posted ${t.listingsPosted} | Email-list signups ${t.emailListSignups} | Share clicks ${t.shareClicks}`);
console.log(`Accounts: ${out.accounts.total} total, ${out.accounts.newInPeriod} new in period, ${out.accounts.premiumNow} Premium now (${out.accounts.premiumFromPeriodSignups} of them signed up in this period)`);
console.log(`Email list: ${out.emailList.total} total (${out.emailList.subscribed} subscribed, ${out.emailList.pending} pending, ${out.emailList.unsubscribed} unsubscribed) | Community listings: ${out.communityListings.total} (${out.communityListings.available} available)`);
hr('Visits by source'); for (const [k, v] of out.sources) console.log(row([k, v], [28, 7]));
hr('Visits by campaign link (UTM: source|medium|campaign|content)');
if (!out.campaigns.length) console.log('(none yet)'); else { console.log(row(['campaign link', 'visits', 'uniq', 'signups', 'premium'], [58, 7, 6, 8, 8])); for (const c of out.campaigns.slice(0, 25)) console.log(row([c.key, c.visits, c.uniques, c.signups, c.premium], [58, 7, 6, 8, 8])); }
hr('Signups by campaign link'); for (const c of out.signupsByCampaign.slice(0, 15)) console.log(row([c.key, c.signups, c.premium], [58, 8, 8]));
hr('Top pages'); for (const [k, v] of out.pages) console.log(row([k, v], [48, 7]));
if (out.referrers.length) { hr('Top referring sites'); for (const [k, v] of out.referrers) console.log(row([k, v], [40, 7])); }
hr('Devices'); console.log(Object.entries(out.devices).map(([k, v]) => `${k}: ${v}`).join(' | ') || '(none)');
hr('Events'); for (const [k, v] of top(out.events, 30)) console.log(row([k, v], [28, 7]));
hr('Daily'); console.log(row(['day', 'views', 'visitors', 'searches', 'signups'], [12, 7, 9, 9, 8])); for (const d of out.daily) console.log(row([d.day, d.pageviews, d.visitors, d.searches, d.signups], [12, 7, 9, 9, 8]));
