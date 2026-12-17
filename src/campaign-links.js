// One source of truth for every tracked marketing link. Short links (/go/<code>) redirect to the landing page
// with UTM tags, so printed QR codes and captions stay short. Edit this file to add a channel.
const BASE = process.env.BASE_URL || 'https://yupfree.com';
const L = (code, label, path, source, medium, campaign, content) => ({ code, label, path, utm: { utm_source: source, utm_medium: medium, utm_campaign: campaign, utm_content: content } });
const C = 'launch_dfw';
const links = [
  L('fb-keller', 'Facebook group: Keller / north Tarrant (only where admins allow it)', '/free-stuff/keller-tx', 'facebook', 'group', C, 'keller'),
  L('fb-fortworth', 'Facebook group: Fort Worth', '/free-stuff/fort-worth-tx', 'facebook', 'group', C, 'fort_worth'),
  L('fb-dfw', 'Facebook group: general DFW / frugal / free stuff', '/free-stuff', 'facebook', 'group', C, 'dfw'),
  L('fb-page', 'Facebook Page post or bio', '/', 'facebook', 'page', C, 'bio'),
  L('nd-keller', 'Nextdoor Business Page post (Keller area)', '/free-stuff/keller-tx', 'nextdoor', 'business_post', C, 'keller'),
  L('nd-dfw', 'Nextdoor Business Page post (other DFW cities)', '/free-stuff', 'nextdoor', 'business_post', C, 'dfw'),
  L('tt-bio', 'TikTok bio link', '/free-stuff', 'tiktok', 'video', C, 'bio'),
  L('tt-1', 'TikTok video 1 caption', '/free-stuff/keller-tx', 'tiktok', 'video', C, 'video_1'),
  L('ig-bio', 'Instagram bio link', '/free-stuff', 'instagram', 'reels', C, 'bio'),
  L('ig-1', 'Instagram Reel caption', '/free-stuff/keller-tx', 'instagram', 'reels', C, 'reel_1'),
  L('yt-bio', 'YouTube channel / Shorts description', '/free-stuff', 'youtube', 'shorts', C, 'bio'),
  L('yt-1', 'YouTube Short description', '/free-stuff/keller-tx', 'youtube', 'shorts', C, 'short_1'),
  L('pin', 'Pinterest pins', '/free-stuff', 'pinterest', 'pin', C, 'pins'),
  L('reddit', 'Reddit comment (only when someone asks)', '/', 'reddit', 'comment', C, 'dfw'),
  L('flyer-keller', 'Printed flyer, Keller (library, coffee shops, boards)', '/free-stuff/keller-tx', 'flyer', 'print', C, 'keller'),
  L('flyer-dfw', 'Printed flyer, general DFW', '/free-stuff', 'flyer', 'print', C, 'dfw'),
  L('card', 'Handout cards or stickers', '/', 'card', 'print', C, 'handout'),
  L('apt', 'Apartment manager / HOA bulletin', '/free-stuff', 'apartment', 'bulletin', C, 'manager'),
  L('college', 'College move-out contacts (UNT, TCU, TWU, UTA)', '/free-stuff', 'college', 'outreach', C, 'moveout'),
  L('press', 'Press pitch email', '/', 'press', 'email', C, 'pitch'),
  L('email', 'Email list (when sending is on)', '/', 'email', 'newsletter', C, 'list'),
  L('producthunt', 'Product Hunt', '/', 'producthunt', 'launch', C, 'listing'),
  L('hn', 'Show HN', '/', 'hackernews', 'launch', C, 'show_hn'),
  L('share', 'In-site Share YupFree button', '/', 'share', 'referral', 'user_share', 'button'),
];
const byCode = Object.fromEntries(links.map((l) => [l.code, l]));
const longUrl = (l) => `${BASE}${l.path}?${new URLSearchParams(l.utm).toString()}`;
const shortUrl = (l) => `${BASE}/go/${l.code}`;
module.exports = { links, byCode, longUrl, shortUrl, BASE };
