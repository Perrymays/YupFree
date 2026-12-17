#!/usr/bin/env node
// How many hidden-until-ready pages exist and how many currently pass the quality gate (no API calls).
//   node scripts/gate-report.js          summary
//   node scripts/gate-report.js --list   also list every indexable page
// On Fly: ~/.fly/bin/flyctl ssh console -a yupfree -C "node scripts/gate-report.js"
const gobig = require('../src/gobig');
const s = gobig.summary();
console.log('Go Big pages (built / indexable now; by checked facts / by real listings):');
for (const k of ['cities', 'categories', 'moving', 'total']) console.log(`  ${k.padEnd(10)} ${String(s[k].built).padStart(5)} built  ${String(s[k].indexable).padStart(4)} indexable  (${s[k].byFacts} facts, ${s[k].byListings} listings)`);
console.log(`Gate index: ${s.gate.points} Trash Nothing points + ${s.gate.community} YupFree posts from the last ${s.gate.windowDays} days; a page needs ${s.gate.minListings}+ listings or checked local facts.`);
if (process.argv.includes('--list')) for (const x of gobig.inventory().filter((i) => i.indexable)) console.log(`  ${x.path}  (${x.reason}${x.reason === 'listings' ? `: ${x.listings}` : ''})`);
