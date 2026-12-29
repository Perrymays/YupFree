// Listing points rewards: every knob lives here so the owner can change the defaults in one place.
// Promotion window, anti-abuse limits, the 50-point Premium year, and the 100-point drawing.

const TZ = 'America/Chicago';

const CONFIG = {
  enabled: () => process.env.POINTS_PROMO !== 'off',
  live: () => process.env.PROMO_LIVE === 'on',
  timezone: TZ,
  // PROMO_START is an ISO date or datetime. If unset, the first boot time is stored in points.json.
  promoStartEnv: () => process.env.PROMO_START || '',
  promoEndIso: '2027-11-30T23:59:59.999-06:00', // Nov 30, 2027 11:59 PM America/Chicago
  drawingDateLabel: 'December 1, 2027',
  drawingDateIso: '2027-12-01',
  pointsPerListing: 1,
  requirePhoto: true,
  pendingHours: 48,
  maxPointsPerDay: 10,
  revokeDeleteWithinHours: 48,
  reward50Threshold: 50,
  reward50Months: 12,
  reward50Label: 'One free year of YupFree Premium',
  reward50Limit: 1,
  drawingThreshold: 100,
  drawingEntriesPerPerson: 1,
  prizeLabel: '$100 Amazon.com gift card',
  premiumMonthlyCents: 299,
  bannerCopy: 'Earn 1 point for every free item you list. 100 points enters you in the $100 gift card drawing.',
  drawingEnteredCopy: "You're entered in the Dec 1, 2027 drawing for a $100 gift card",
};

CONFIG.premiumAnnualCents = CONFIG.premiumMonthlyCents * CONFIG.reward50Months;
CONFIG.premiumAnnualLabel = `$${(CONFIG.premiumAnnualCents / 100).toFixed(2)}`;

function chicagoDayKey(ms = Date.now()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(ms));
}

function promoEndMs() {
  return Date.parse(CONFIG.promoEndIso);
}

function adminEmails() {
  return String(process.env.ADMIN_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
}

function isAdmin(user) {
  return Boolean(user && user.email && adminEmails().includes(String(user.email).toLowerCase()));
}

module.exports = { CONFIG, TZ, chicagoDayKey, promoEndMs, adminEmails, isAdmin };
