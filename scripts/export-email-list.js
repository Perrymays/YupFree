// Server-side CSV export of the opt-in email list. There is deliberately NO web endpoint for this.
//   fly ssh console -a yupfree -C "node scripts/export-email-list.js" > list.csv
//   node scripts/export-email-list.js --all                 include unsubscribed (your suppression list)
//   node scripts/export-email-list.js --status=subscribed   only confirmed (double opt-in) addresses
// Columns: email, status, consent_at, confirmed_at, unsubscribed_at, source, ip_hash, consent_version, consent_text.
// Default = subscribed + pending. NEVER email anyone whose status is "unsubscribed".
const list = require('../src/emaillist');
const args = process.argv.slice(2);
const st = args.find((a) => a.startsWith('--status='));
const statuses = args.includes('--all') ? ['subscribed', 'pending', 'unsubscribed'] : st ? st.slice(9).split(',') : undefined;
process.stdout.write(list.csv({ statuses }));
