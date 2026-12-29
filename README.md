# YupFree (prototype)

**Yup, it's free.** Search free items by ZIP code or area code, distance,
item name and description, with automatic spelling correction. $2.99/month Premium adds
unlimited searches, saved searches and alerts. Cancel anytime.

Planned domain: [yupfree.com](https://yupfree.com) (not yet purchased).

> ⚖️ The Terms of Use and Privacy Policy in `public/terms.html` and `public/privacy.html` are
> **drafts that must be reviewed by a licensed attorney** before launch.

## Run it
```bash
cd freebie-app
npm install
npm start               # http://localhost:3000
npm test                # end-to-end smoke test (server must be running)
npm run screenshots     # headless screenshots -> screenshots-final/ (needs Chrome; CHROME_PATH to override)
```
Node 18+ required. Environment variables are listed in `.env.example` (all optional for the demo;
export them in your shell or host. For Stripe, set `STRIPE_SECRET_KEY` to a **test** key (`sk_test_...`); the app will not call Stripe with any other prefix. Do not put the key in a committed file.

## How data sources are handled legally
Pluggable adapters live in `src/sources/` (see `src/sources/index.js` for the interface):

| Adapter | Kind | What it does |
|---|---|---|
| `demo.js` | demo | Optional fictional catalog, off unless `DEMO_DATA=on`. Never enabled in production. |
| `community.js` | native | Items posted on YupFree by users under our Terms. |
| `trashnothing.js` | api | Official Trash Nothing REST API v1.4. Disabled until `TRASHNOTHING_API_KEY` is set. |
| `deeplinks.js` | deeplink | Facebook Marketplace, Craigslist, Nextdoor, OfferUp, Freecycle, Buy Nothing: **links only**. Builds a URL to the site's own search page; the user's browser opens it. Nothing is fetched, scraped, or stored. |

Rule for new adapters: only add one that fetches data if the source's terms, an official API,
or a written partnership allow it.

## Features
- Nationwide: search, post and watch by US city + state (e.g. Denver, CO), 5-digit ZIP or 3-digit area code, with offline autocomplete (`/api/places`). Cities are derived from the GeoNames ZIP dataset (41k ZIPs, ~30k cities); a city resolves to its centroid, so radius search works with lat/lng. Craigslist links use the nearest of 409 bundled regional sites (`data/craigslist-areas.json`); other platforms get generic links. Dallas–Fort Worth SEO guides (`/free-stuff/<city>-tx`) are an add-on, not a limit. Last place searched is remembered in the browser only (localStorage `yf_loc`).
- Search by 5-digit ZIP (GeoNames offline dataset, 41k ZIPs) or 3-digit area code (offline dataset + metro overrides), 1–50 mile radius slider, item name, description keywords, category.
- Spelling correction: dictionary from listing vocabulary + ~400 household words, Damerau-Levenshtein + phonetic squash + frequency ranking, synonyms (couch↔sofa, bike↔bicycle). “Showing results for X · Search instead for Y.” Optional LLM hook (`LLM_SPELL_URL`).
- Search is free and unlimited for everyone, no sign-up (since Dec 2026; only a per-network anti-abuse burst limit, `SEARCH_ABUSE_MAX` per 5 min, default 90). Premium is optional: wanted-item “Alert me when it’s free” alerts (in-app + optional email) and up to 20 saved searches (saved-search alert delivery is still a logged stub in `data/alert-log.json`).
- Signup with required “I agree” to Terms/Privacy (incl. arbitration) + 18+ checkbox; consent version, timestamp, IP, user agent stored (clickwrap audit trail).
- Checkout: when a Stripe test key is set, real Stripe Checkout (subscription mode) for $2.99/month (Price lookup_key `freeroundup_premium_monthly`, created on first start). Success is confirmed by retrieving the Checkout Session on the return URL (webhooks cannot reach localhost). Without a key, checkout is simulated in demo mode. Auto-renew acknowledgment checkbox required. One-click cancel at period end in Account, plus a Stripe Customer Portal link when available. Webhook handler is ready at `/api/stripe/webhook` for production (`STRIPE_WEBHOOK_SECRET`).
- Post a free item (photo upload, location jittered ~0.3 mi, prohibited-item filter, recall confirmation), report listing.
- Pages: home, search, pricing, signup/login, account, post, safety tips, FAQ, data sources, Terms, Privacy. Mobile responsive.
- Listing-growth preview (owner approval required before merge or deploy): major city pages have **Our proud founders** (`/free-stuff/<city>/founders`, hub at `/founders`). The first 100 distinct people who post a community listing in that city can opt in; only opted-in display names are shown. A **Looking for** board sits near “Alert me when it’s free” so neighbors can say what they need, without a public chat or contact details. After a confirmed pickup, YupFree asks the recipient to pass something on. Posting can start with one photo, a title, and a location filled in from the browser or account. Opted-in founders get a small badge. The newest local community listing from the last 3 days is featured on its city page. Search stays unlimited and free, with no sign-up. Premium pricing is unchanged.

## Data & image licenses
- ZIP coordinates: GeoNames postal codes, CC BY 4.0 (https://www.geonames.org). Attribution required.
- Area code coordinates: github.com/ravisorg/Area-Code-Geolocation-Database (compiled from public NANPA + GeoNames data). **The repo has no explicit license; verify or replace before commercial launch.**
- Images: AI-generated for this prototype, stored locally (see `public/img/LICENSE.md`).

## Stripe: test by default, live only on purpose
`STRIPE_MODE` unset = **test mode** (only `sk_test_` keys are accepted). **Live mode** needs `STRIPE_MODE=live` set explicitly, then uses `STRIPE_LIVE_SECRET_KEY` (`sk_live_` or restricted `rk_live_`), `STRIPE_LIVE_WEBHOOK_SECRET` and `STRIPE_LIVE_PRICE_ID`, refuses test keys, and never creates products or prices (provision the live catalog once by hand). Switch on: `fly secrets set STRIPE_MODE=live -a yupfree`. Switch back: `fly secrets unset STRIPE_MODE -a yupfree`. Live and test webhooks both point at `/api/stripe/webhook`; the app verifies with the secret for the active mode.

### Test mode
Set `STRIPE_SECRET_KEY` to a test-mode secret key. On first start the app looks up (or creates) a Product named "YupFree Premium" and a $2.99 USD/month Price with lookup_key `freeroundup_premium_monthly`.

After deploy: add a webhook endpoint for `https://YOUR_DOMAIN/api/stripe/webhook` (events: `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`, `customer.subscription.created`) and set `STRIPE_WEBHOOK_SECRET`. Enable the Customer Portal in the Stripe Dashboard (Settings → Billing → Customer portal) if the in-app "Manage billing" link errors.

## Before launch
See the launch checklist in the project report; storage is JSON files in `data/` and must move to a real database.

## Listing points rewards (preview, not deployed)

Preview only. Do not merge or deploy until the owner approves. Search stays unlimited and free with no sign-up. Listing stays free.

- 1 point per eligible free-item listing posted on or after `PROMO_START` (defaults to first boot / deploy time). Older listings do not count. Promotion ends November 30, 2027 at 11:59 PM America/Chicago. Drawing on December 1, 2027.
- Anti-abuse defaults live in `src/points-config.js`: photo required, point pending for 48 hours or until pickup is confirmed, max 10 points per day, revoke if deleted within 48 hours or removed for reports / by an admin, one account per email.
- Points are stored in an append-only ledger at `DATA_DIR/points.json`.
- 50 confirmed points: claim one free year of YupFree Premium, once per account. Claiming sets `premiumUntil` for 12 months with no auto-renew and no Stripe charge. If the account already has paid Premium, the free year is stacked after the current paid period.
- 100 confirmed points: one automatic drawing entry per person. Mail-in entry is also available.
- Pages: `/rewards`, `/rewards/rules` (draft), account **My points**, admin tools at `/admin/rewards` when the signed-in email is in `ADMIN_EMAILS`.
- Official rules: `content/official-rules.md`. `[START DATE]` is filled from `PROMO_START`. With `PROMO_LIVE=on`, draft labels are removed. Until then the rules page shows **Draft - not yet in effect**. Mail-in drawing entries do not require a YupFree account.
- Points require a verified account email. Signup sends a 48-hour single-use verification link. Unverified accounts can still search and list; they earn no points, and verification does not backfill earlier listings.

## Free to list + listing rewards

**Posting is always free**: unlimited listings, no subscription, search is unlimited as well. Covered by `test/smoke.js` and `test/copy.js`.

**Rewards program** (`src/rewards.js`) is built but **off** unless `REWARDS=on` (leave it unset in `fly.toml`/production until launch; `GET /api/config` reports `rewards`).

- 1 free month of Premium per 10 approved listings; at 50 approved listings the total is a free year (12 months, including the monthly rewards earned on the way). Beyond that it repeats (every 50 = 12 months, plus 1 month per extra 10).
- A **completed giveaway** (what counts toward rewards) = the poster marked the item "Picked up by <requester>", that person confirmed the pickup and rated it **3+ stars**, the recipient is a different account, the pickup is not flagged (same device cookie or same network as the poster) or voided, the listing was posted at least 1 hour before the confirmation, it has an uploaded photo and a real description (40+ chars, 6+ words), it was not reported or removed before pickup, and it is not a duplicate (same title or description) of the poster's own listing from the previous 30 days. The same recipient counts for at most 2 of a poster's giveaways. There is no separate 24-hour wait: it counts at confirmation. Once counted it stays counted unless moderators void it.
- Cap: 12 free months per account in any rolling 365 days. Months over the cap stay pending and are granted when room opens.
- Tracked on the user record (`rewards.approvedIds`, `rewards.grants[]`). `rewards.revoked = true` stops an account earning.
- Granting: local `premiumUntil` (honored by `isPremium`). If the user has an active Stripe subscription (test mode only in this build), the next billing date is pushed back by setting `trial_end` with no proration (`stripe.extendBillingByMonths`), so they are not charged during the free time. If Stripe fails, it falls back to local `premiumUntil`.
- Runs on `GET /api/rewards` (account page) and hourly in the background. Account page shows "7 of 10 listings toward your next free month". Terms section 11A covers no cash value, revocation and program changes.

## Requests, pickups and reviews

`src/exchanges.js` (data in `exchanges.json`, review reports in `review-reports.json`). Works with or without the rewards flag.

1. **I want this**: signed-in user requests a community listing (`POST /api/listings/:id/request`, optional 200-char note). Own listings are refused.
2. **Poster picks the recipient**: `POST /api/listings/:id/pickup {requesterId}` marks "Picked up by <name>" and hides the item from search. `POST /api/listings/:id/reopen` undoes it before confirmation.
3. **Recipient confirms and rates**: `GET /api/pickups/pending`, `POST /api/pickups/:id/confirm {rating 1-5, review?}` (review max 500 chars, basic profanity filter plus no links/emails/phone numbers) or `/decline`. Only the selected recipient, once per listing. Prompt shows on the account page (`/account#pickups`) and as a banner on every page via `/api/me.pendingPickups`. No email yet.
4. **Trust**: giver rating and completed giveaways are shown on listing cards and the modal; `/u/<id>` is the public profile with reviews; signed-in users can report a review (`POST /api/reviews/:id/report`).
5. **Anti-abuse**: same account blocked; same device cookie (`fr_dev`) or same network (hashed IP, `Fly-Client-IP`) as the poster is flagged. Flagged pickups complete but never count for rewards; same-device ones are also kept out of the public rating. Moderate with `node scripts/moderate.js` (reports, remove-review, void-pickup, clear-flags, revoke-rewards).

## Wanted-item alerts ("Notify me when it's available") and the email list

**Wanted alerts** (`src/wanted.js`, Premium only, max 10 per user): the user enters an item name, required keywords (ALL must match), optional identifiers (brand, model, size, color; a comma inside a field means "or"), words to exclude, ZIP and radius. They match **only YupFree community listings** (never Trash Nothing/external). A new listing is checked the moment it is posted and again every 5 minutes with the alert job. Notifications are in-app (account page + site banner via `/api/me.wantedUnread`). Alerts can be paused or deleted; when Premium lapses they stop (status "Premium ended") and resume automatically if Premium returns (7-day catch-up).

**Email channel** (`src/email.js`): disabled until configured. Set `EMAIL_PROVIDER=resend` (+ `RESEND_API_KEY`) or `brevo` (+ `BREVO_API_KEY`), and `EMAIL_FROM`. Alert emails then send for alerts with `email: true` (each has a one-click stop link). Marketing/confirmation mail also needs `MAILING_ADDRESS` (CAN-SPAM) and `EMAIL_LIST_CONFIRMATIONS=on`. Without these, nothing is ever sent.

**Email list** (`src/emaillist.js`, `email-list.json`): opt-in form in the footer and account page (box never pre-ticked), stores consent text/version, timestamp, source and a hashed IP. Status `pending` -> `subscribed` (double opt-in link) -> `unsubscribed` (signed one-click link at `/unsubscribe?t=...`, also POST for List-Unsubscribe-Post). Export on the server only: `node scripts/export-email-list.js [--all|--status=subscribed]`.

Uploaded photos are stored in `DATA_DIR/uploads` (served at `/uploads`) so they survive redeploys.

## Profile photos and the open contact-method question (Nov 27, 2026)
- A clear profile photo is required to post a listing or tap "I want this" (`src/profile-photo.js`, `POST /api/me/photo`).
  Photos are re-encoded server-side (EXIF/GPS stripped, max 800px), stored in `DATA_DIR/profile-photos` (not the public /uploads),
  and shown only to the other person in an exchange: the giver sees each requester's photo; a requester sees the giver's photo
  once the giver picks them. Reports: `POST /api/users/:id/photo/report` (2 distinct reporters auto-suspend); moderate with
  `node scripts/moderate.js photo-reports | remove-photo <userId> | restore-photo <userId>`.
- YupFree cannot verify a photo shows a real face. Reports + moderation are the only control for now.
- **Contact method (approved Nov 27, 2026):** when a giver picks a requester, YupFree emails both people an introduction
  (`email.introEmail`, `notifyIntro` in server.js) with the item title, each other’s first name and last initial and
  photo (short-lived signed `/api/photo-link/iphoto.*` link, 14 days), safety tips, the city safe-exchange link, and
  each other’s email address so they can arrange pickup. Emails are shared only at that step, only between those two.
  Phone numbers are never shared. The request/pick UI tells both sides this in advance. With no email provider the
  pick still works; the skip is logged and recorded as `introEmail: { poster: 'off', requester: 'off' }`.
- "Item wanted" and intro emails are built but OFF until an email provider is configured (Resend secrets are set
  separately; do not invent keys).
