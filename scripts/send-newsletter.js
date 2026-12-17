// Send an approved YupFree newsletter to confirmed (subscribed) list members only.
// Reuses src/email.js (Resend/Brevo adapter, EMAIL_FROM, MAILING_ADDRESS).
//
//   node scripts/send-newsletter.js --html PATH --text PATH [--subject "…"]
//   node scripts/send-newsletter.js --send --html PATH --text PATH
//
// Default is a dry run: nothing is submitted to the provider.
// Recipients: status === "subscribed", not hold, not unsubscribed, not test/internal
// (mail.grokbot.com, example/test domains, obvious test local-parts). Each message
// is sent individually with a per-recipient unsubscribe URL and List-Unsubscribe
// + List-Unsubscribe-Post headers. Caps at 100 sends per run (Resend free daily limit).
'use strict';
const fs = require('fs');
const path = require('path');
const email = require('../src/email');
const emaillist = require('../src/emaillist');

const BASE = () => process.env.BASE_URL || 'https://yupfree.com';
const LIMIT = 100;
const TEST_DOMAINS = new Set([
  'mail.grokbot.com', 'example.com', 'example.org', 'example.net',
  'test.com', 'test.org', 'test.net', 'localhost', 'email.test', 'example.test', 'resend.dev',
]);

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  if (i === -1) return fallback;
  if (name === '--send' || name === '--dry-run') return true;
  return process.argv[i + 1];
}

function isTestOrInternal(addr) {
  const e = String(addr || '').trim().toLowerCase();
  const d = e.split('@')[1] || '';
  if (!d) return true;
  if (d === 'mail.grokbot.com' || d.endsWith('.mail.grokbot.com')) return true;
  if (TEST_DOMAINS.has(d) || /\.(test|invalid|localhost|example)$/.test(d)) return true;
  if (/^(test|demo|fake|noreply|no-reply|foo|bar)([+._-].*)?@/.test(e)) return true;
  return false;
}

function mask(addr) {
  const [u, d] = String(addr || '').toLowerCase().split('@');
  if (!d) return '?';
  return `${u.slice(0, 2)}***@${d}`;
}

function loadHtml(file) {
  const raw = fs.readFileSync(file, 'utf8');
  return raw.split(/\r?\n/).filter((line) => !line.trim().startsWith('<!--')).join('\n').trim();
}

function loadText(file) {
  const raw = fs.readFileSync(file, 'utf8');
  const idx = raw.indexOf('Hi there,');
  if (idx === -1) throw new Error(`Could not find "Hi there," in ${file}`);
  return raw.slice(idx).trim();
}

function subjectFrom(file, fallback) {
  try {
    const m = /(?:^|\n)\*\*Subject:\*\*\s*(.+)\s*$/m.exec(fs.readFileSync(file, 'utf8'));
    if (m) return m[1].trim();
  } catch {}
  return fallback;
}

function recipients() {
  const counts = { total: 0, subscribed: 0, pending: 0, unsubscribed: 0, hold: 0, test: 0, sendable: 0 };
  const sendable = [];
  for (const e of emaillist.all()) {
    counts.total++;
    counts[e.status] = (counts[e.status] || 0) + 1;
    if (e.hold) counts.hold++;
    const test = isTestOrInternal(e.email);
    if (test) counts.test++;
    const ok = e.status === 'subscribed' && !e.hold && !e.unsubscribedAt && !test;
    if (ok) { counts.sendable++; sendable.push(e); }
  }
  return { counts, sendable };
}

function buildMessage(entry, htmlTpl, textTpl) {
  const unsubUrl = `${BASE()}/unsubscribe?t=${encodeURIComponent(emaillist.unsubscribeToken(entry))}`;
  const addr = email.mailingAddress();
  const fill = (s) => s.replaceAll('{{unsubscribe_url}}', unsubUrl).replaceAll('{{mailing_address}}', addr);
  return {
    to: entry.email,
    subject: subjectFrom(arg('--text'), 'Free stuff, all in one place'),
    text: fill(textTpl),
    html: fill(htmlTpl),
    headers: { 'List-Unsubscribe': `<${unsubUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}

(async () => {
  const doSend = Boolean(arg('--send'));
  const htmlPath = arg('--html');
  const textPath = arg('--text') || htmlPath;
  if (!htmlPath || !textPath) {
    console.error('Usage: node scripts/send-newsletter.js [--send] --html PATH --text PATH');
    process.exit(2);
  }
  const htmlTpl = loadHtml(htmlPath);
  const textTpl = loadText(textPath);
  if (htmlTpl.includes('{{') && !htmlTpl.includes('{{unsubscribe_url}}')) {
    console.error('Unexpected merge fields in HTML template');
    process.exit(2);
  }
  const { counts, sendable } = recipients();
  const queued = Math.max(0, sendable.length - LIMIT);
  const batch = sendable.slice(0, LIMIT);
  const summary = {
    mode: doSend ? 'send' : 'dry-run',
    provider: email.providerName(),
    emailEnabled: email.enabled(),
    mailingAddress: email.mailingAddress(),
    counts,
    wouldSend: batch.length,
    queued,
    results: [],
  };
  console.log(JSON.stringify({ ...summary, note: 'emails omitted; results use masked addresses' }, null, 2));
  if (!doSend) {
    console.log(`Dry run: would send ${batch.length}, queue ${queued}. Pass --send to submit.`);
    process.exit(0);
  }
  if (batch.length === 0) {
    console.log('Nothing to send (zero confirmed real subscribers).');
    process.exit(0);
  }
  if (!email.enabled()) {
    console.error('Email is disabled (need EMAIL_PROVIDER, API key, EMAIL_FROM). Aborting.');
    process.exit(1);
  }
  if (!process.env.MAILING_ADDRESS) {
    console.error('MAILING_ADDRESS is not set. Aborting so a placeholder is never sent.');
    process.exit(1);
  }
  const started = new Date().toISOString();
  for (const entry of batch) {
    const msg = buildMessage(entry, htmlTpl, textTpl);
    if (msg.text.includes('{{') || msg.html.includes('{{')) {
      console.error('Unfilled merge field; aborting before any further sends.');
      process.exit(1);
    }
    const r = await email.send(msg);
    summary.results.push({ id: entry.id, to: mask(entry.email), sent: r.sent, providerId: r.id || null, reason: r.reason || null });
    console.log(JSON.stringify(summary.results[summary.results.length - 1]));
  }
  const finished = new Date().toISOString();
  const sent = summary.results.filter((r) => r.sent).length;
  const failed = summary.results.filter((r) => !r.sent);
  console.log(JSON.stringify({ started, finished, sent, failed: failed.length, queued, failedRows: failed }, null, 2));
  process.exit(failed.length ? 1 : 0);
})().catch((err) => { console.error(String(err && err.message || err)); process.exit(1); });
