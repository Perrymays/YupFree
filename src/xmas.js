// Temporary Christmas look: on from Dec 20 through the end of Dec 26, 2026, America/Chicago.
// The browser uses the same window in public/js/xmas.js so the site returns to normal on Dec 27
// without a redeploy. Preview is query-only (?xmas=preview / ?xmas=off) and is not the live default.
const START = '2026-12-20';
const END = '2026-12-26';
const TZ = 'America/Chicago';

function chicagoYmd(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

function previewMode(search) {
  const q = new URLSearchParams(String(search || '').replace(/^\?/, '')).get('xmas');
  if (q === 'preview' || q === '1') return 'on';
  if (q === 'off' || q === '0') return 'off';
  return '';
}

function xmasActive(now = new Date(), preview = '') {
  if (preview === 'on' || preview === 'preview' || preview === '1') return true;
  if (preview === 'off' || preview === '0') return false;
  const day = chicagoYmd(now);
  return day >= START && day <= END;
}

module.exports = { START, END, TZ, chicagoYmd, previewMode, xmasActive };
