// Temporary Christmas look: America/Chicago window, preview flags, and homepage markup.
const fs = require('fs'), path = require('path');
const { START, END, TZ, chicagoYmd, previewMode, xmasActive } = require('../src/xmas');
let bad = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${m}`); if (!c) bad++; };

ok(START === '2026-12-20' && END === '2026-12-26' && TZ === 'America/Chicago', 'Christmas window is Dec 20–26, 2026, America/Chicago');
ok(chicagoYmd(new Date('2026-12-20T18:00:00Z')) === '2026-12-20', 'Chicago date on Dec 20 afternoon UTC is still Dec 20');
ok(chicagoYmd(new Date('2026-12-27T05:59:00Z')) === '2026-12-26', '11:59pm Chicago on Dec 26 is still Dec 26');
ok(chicagoYmd(new Date('2026-12-27T06:00:00Z')) === '2026-12-27', 'midnight Chicago on Dec 27 is Dec 27');
ok(xmasActive(new Date('2026-12-20T18:00:00Z')) === true, 'Christmas look is on during Dec 20 Chicago');
ok(xmasActive(new Date('2026-12-26T23:00:00-06:00')) === true, 'Christmas look stays on through the evening of Dec 26 Chicago');
ok(xmasActive(new Date('2026-12-27T00:00:00-06:00')) === false, 'Christmas look turns off at the start of Dec 27 Chicago');
ok(xmasActive(new Date('2026-12-19T18:00:00-06:00')) === false, 'Christmas look is off before Dec 20');
ok(xmasActive(new Date('2026-12-27T12:00:00-06:00'), previewMode('xmas=preview')) === true, '?xmas=preview forces the Christmas look after the window');
ok(xmasActive(new Date('2026-12-20T12:00:00-06:00'), previewMode('xmas=off')) === false, '?xmas=off forces the normal look during the window');
ok(previewMode('') === '' && previewMode('loc=60614') === '', 'ordinary URLs do not turn preview on');

const pub = (f) => fs.readFileSync(path.join(__dirname, '../public', f), 'utf8');
const browser = pub('js/xmas.js');
ok(browser.includes("START = '2026-12-20'") && browser.includes("END = '2026-12-26'") && browser.includes('America/Chicago'), 'browser date check uses the same Chicago window');
ok(browser.includes("q === 'preview'") && browser.includes("q === 'off'"), 'browser preview flags are xmas=preview and xmas=off');
ok(pub('index.html').includes('/js/xmas.js') && pub('search.html').includes('/js/xmas.js'), 'home and search load the Christmas date check in the head');
ok(pub('partials/market.html').includes('href="/north-pole"') && pub('partials/market.html').includes('North Pole'), 'search sidebar has a North Pole location button');
ok(pub('js/market.js').includes('href="/north-pole"') && pub('js/market.js').includes('North Pole'), 'welcome location buttons include North Pole during Christmas');
ok(pub('js/app.js').includes('For unto us a child is born…') && pub('js/app.js').includes('xmas-tree') && pub('js/app.js').includes('candy-burger') && pub('js/app.js').includes('LOGO_XMAS'), 'header adds the tree, the verse, and the candy-cane burger');
ok(pub('css/styles.css').includes('html.xmas') && pub('css/styles.css').includes('#mkLoc'), 'Christmas CSS themes the site and garlands the search section');
ok(fs.existsSync(path.join(__dirname, '../public/img/nativity.jpg')), 'nativity photo is a static asset');
ok(pub('north-pole.html').includes('/img/nativity.jpg'), 'North Pole page shows the nativity photo');
ok(pub('partials/market.html').includes('100% free, unlimited searches, no sign-up.') && pub('partials/market.html').includes('Search free items'), 'Christmas work leaves unlimited-search copy and the search button label unchanged');

console.log(bad ? `${bad} FAILED` : 'all Christmas tests passed');
process.exit(bad ? 1 : 0);
