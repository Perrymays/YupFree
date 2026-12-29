// Email channel behind a provider adapter. DISABLED by default: nothing is ever sent unless
// EMAIL_PROVIDER is set (resend | brevo) AND its API key AND EMAIL_FROM are configured.
// Marketing mail additionally needs MAILING_ADDRESS (CAN-SPAM) and, for list confirmations,
// EMAIL_LIST_CONFIRMATIONS=on. Keys are only read from the environment and never logged.
const BASE = () => process.env.BASE_URL || 'https://yupfree.com';
const PLACEHOLDER_ADDRESS = '[MAILING ADDRESS NEEDED: add your business’s physical postal address before sending any marketing email]';

const providers = {
  // Test/dev only: records messages on DATA_DIR and never calls a network provider.
  log: {
    ready: () => true,
    async send(m) {
      const { load, save } = require('./store');
      const list = load('email-outbox.json', []);
      list.push({ at: new Date().toISOString(), to: m.to, subject: m.subject, text: m.text, html: m.html });
      save('email-outbox.json', list.slice(-300));
      return { id: 'log' };
    },
  },
  resend: {
    ready: () => Boolean(process.env.RESEND_API_KEY),
    async send(m) {
      const r = await fetch(process.env.RESEND_API_URL || 'https://api.resend.com/emails', { method: 'POST', headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: m.from, to: [m.to], subject: m.subject, text: m.text, html: m.html, headers: m.headers }) });
      const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`resend ${r.status}`); return { id: j.id };
    },
  },
  brevo: {
    ready: () => Boolean(process.env.BREVO_API_KEY),
    async send(m) {
      const from = /^(.*)<(.+)>$/.exec(m.from); const sender = from ? { name: from[1].trim().replace(/^"|"$/g, ''), email: from[2] } : { email: m.from };
      const r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': process.env.BREVO_API_KEY, 'content-type': 'application/json' },
        body: JSON.stringify({ sender, to: [{ email: m.to }], subject: m.subject, textContent: m.text, htmlContent: m.html, headers: m.headers }) });
      const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`brevo ${r.status}`); return { id: j.messageId };
    },
  },
};
const providerName = () => String(process.env.EMAIL_PROVIDER || 'none').toLowerCase();
const current = () => providers[providerName()];
const enabled = () => Boolean(current() && current().ready() && process.env.EMAIL_FROM);
const listEnabled = () => enabled() && Boolean(process.env.MAILING_ADDRESS) && process.env.EMAIL_LIST_CONFIRMATIONS === 'on';
const mailingAddress = () => process.env.MAILING_ADDRESS || PLACEHOLDER_ADDRESS;

/** Send one message. Returns { sent:false, reason } (never throws) when disabled or on provider errors. */
async function send(msg) {
  if (!enabled()) return { sent: false, reason: 'email-disabled' };
  try { const r = await current().send({ from: process.env.EMAIL_FROM, ...msg }); return { sent: true, id: r.id }; }
  catch (e) { return { sent: false, reason: String(e.message || 'error').slice(0, 60) }; }
}

// ---- Templates ----
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function footer(unsubUrl, why) {
  return { text: `\n\n--\n${why}\nStop these emails: ${unsubUrl}\n${mailingAddress()}`, html: `<hr><p style="font-size:12px;color:#666">${esc(why)}<br><a href="${esc(unsubUrl)}">Stop these emails</a><br>${esc(mailingAddress())}</p>` };
}
function wantedMatchEmail({ user, alert, listing, unsubUrl }) {
  const yf = `${BASE()}/search?loc=${encodeURIComponent(alert.zip)}&radius=${alert.radius}&q=${encodeURIComponent(listing.title)}`;
  const isTn = listing && listing.source === 'trashnothing';
  const postUrl = (isTn && listing.url && /^https?:\/\//i.test(listing.url)) ? listing.url : yf;
  const f = footer(unsubUrl, `You asked YupFree to notify you about “${alert.name}”.`);
  const where = isTn ? 'on Trash Nothing (shown on YupFree with permission from their official API)' : 'on YupFree';
  const subject = isTn ? `New match for “${alert.name}”: ${listing.title}` : `New on YupFree: ${listing.title}`;
  const viewLabel = isTn ? 'View the post on Trash Nothing' : 'View it on YupFree';
  return { to: user.email, subject, text: `A free item matching “${alert.name}” was just posted near ${alert.zip} ${where}:\n\n${listing.title}\n${postUrl}\n\nAlso see this search on YupFree: ${yf}${f.text}`,
    html: `<p>A free item matching <b>${esc(alert.name)}</b> was just posted near ${esc(alert.zip)} ${esc(where)}:</p><p><b>${esc(listing.title)}</b><br><a href="${esc(postUrl)}">${esc(viewLabel)}</a>${isTn ? `<br><a href="${esc(yf)}">See this search on YupFree</a>` : ''}</p>${f.html}`,
    headers: { 'List-Unsubscribe': `<${unsubUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } };
}
function verifyAccountEmail({ user, verifyUrl }) {
  const name = String(user.name || '').trim().split(/\s+/)[0] || 'there';
  return {
    to: user.email,
    subject: 'Verify your YupFree email',
    text: `Hi ${name},\n\nPlease verify your YupFree email by opening this link. It expires in 48 hours and can be used once:\n${verifyUrl}\n\nIf you did not create a YupFree account, you can ignore this email.\n\n--\n${mailingAddress()}`,
    html: `<p>Hi ${esc(name)},</p><p>Please verify your YupFree email. This link expires in 48 hours and can be used once:</p><p><a href="${esc(verifyUrl)}">Verify my email</a></p><p>If you did not create a YupFree account, you can ignore this email.</p><hr><p style="font-size:12px;color:#666">${esc(mailingAddress())}</p>`,
  };
}
function confirmEmail({ entry, confirmUrl, unsubUrl }) {
  const f = footer(unsubUrl, 'You (or someone using this address) asked to get YupFree news and tips.');
  return { to: entry.email, subject: 'Confirm your YupFree email updates', text: `Please confirm you want YupFree news and tips by opening this link:\n${confirmUrl}\n\nIf this wasn’t you, ignore this email and you won’t hear from us.${f.text}`,
    html: `<p>Please confirm you want YupFree news and tips:</p><p><a href="${esc(confirmUrl)}">Yes, confirm my email</a></p><p>If this wasn’t you, ignore this email and you won’t hear from us.</p>${f.html}`,
    headers: { 'List-Unsubscribe': `<${unsubUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } };
}

// ---- Transactional: "someone wants your item" (sent to the person who listed it) ----
// Does NOT include the requester's email, phone or address. The lister sees the requester's first name
// + last initial, photo and note in their account and chooses who gets the item. Emails are shared only
// later, in the intro email, when the giver picks a requester.
const SAFETY_TIPS = [
  'Meet in a public, well-lit place in daylight. Many police stations have a “safe exchange” spot.',
  'Bring a friend, and tell someone where you’re going and when.',
  'You don’t need to share your home address until you’re comfortable. A porch or curb pickup at a time you choose is fine.',
  'Free means free. Never accept or pay a deposit, fee or gift card, and never share codes sent to your phone.',
  'Trust your gut. If something feels off, call it off, and tap Report on the listing.',
];
function itemWantedEmail({ lister, listing, requesterName, requesterPhotoUrl, message, safeUrl, safeLabel }) {
  const base = BASE(), account = `${base}/account`, safety = `${base}/safety`;
  const name = String(lister.name || '').trim().split(/\s+/)[0] || 'there';
  const note = message ? String(message).slice(0, 200) : '';
  const safeLine = safeUrl ? `Safe-exchange info for ${safeLabel}: ${safeUrl}` : '';
  const text = `Hi ${name},\n\n${requesterName} wants your free item on YupFree: “${listing.title}”.${note ? `\n\nTheir note: “${note}”` : ''}${requesterPhotoUrl ? `\n\nTheir photo (so you can recognize them at pickup): ${requesterPhotoUrl}` : ''}\n\nFor your safety: know who you're meeting. Your photo helps you and the other person recognize each other at a public pickup spot.\n\nOpen your account to see who has asked and to choose who gets it:\n${account}\n\nWhen you arrange the pickup, please do it safely:\n${SAFETY_TIPS.map((t) => `- ${t}`).join('\n')}\n\n${safeLine ? `${safeLine}\n` : ''}All safety tips: ${safety}\n\nThanks for giving instead of tossing,\nYupFree\n\n--\nYou are getting this because someone asked for an item you listed on YupFree.\n${mailingAddress()}`;
  const html = `<div style="font-family:system-ui,Arial,sans-serif;max-width:560px;color:#1f2937;line-height:1.5"><p>Hi ${esc(name)},</p>
<p><b>${esc(requesterName)}</b> wants your free item on YupFree: <b>${esc(listing.title)}</b>.</p>${note ? `<p style="background:#f3f4f6;border-radius:8px;padding:10px 12px">Their note: “${esc(note)}”</p>` : ''}
${requesterPhotoUrl ? `<p><img src="${esc(requesterPhotoUrl)}" alt="Photo of ${esc(requesterName)}" width="120" height="120" style="border-radius:12px;object-fit:cover;display:block"><span style="font-size:13px;color:#555">${esc(requesterName)}, so you can recognize them at pickup</span></p>` : ''}<p style="background:#fff8e1;border:1px solid #f2d27a;border-radius:8px;padding:10px 12px"><b>For your safety: know who you’re meeting.</b><br>Your photo helps you and the other person recognize each other at a public pickup spot.</p>
<p><a href="${esc(account)}" style="display:inline-block;background:#0f766e;color:#fff;text-decoration:none;font-weight:700;padding:10px 16px;border-radius:10px">See who asked &amp; choose who gets it</a></p>
<h3 style="margin:22px 0 6px">Arrange the pickup safely</h3><ul style="padding-left:20px;margin:0">${SAFETY_TIPS.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
<p>${safeUrl ? `<a href="${esc(safeUrl)}">Safe-exchange info for ${esc(safeLabel)}</a> · ` : ''}<a href="${esc(safety)}">All safety tips</a></p><p>Thanks for giving instead of tossing,<br>YupFree</p>
<hr><p style="font-size:12px;color:#666">You are getting this because someone asked for an item you listed on YupFree.<br>${esc(mailingAddress())}</p></div>`;
  return { to: lister.email, subject: `Someone wants your free item: ${listing.title}`.slice(0, 120), text, html };
}

// ---- Transactional: introduction when the giver picks a requester (emailed to BOTH people) ----
// Approved share: each person's email address is included, only at this step, only with the other person.
// Never includes a phone number. The other person's photo is a short-lived signed link (14 days).
const SAFETY_HEAD = 'For your safety: know who you’re meeting.';
const SAFETY_LINE = 'Your photo helps you and the other person recognize each other at a public pickup spot.';
function firstName(u) { return String((u && u.name) || '').trim().split(/\s+/)[0] || 'there'; }
function introEmail({ toUser, otherName, otherEmail, otherPhotoUrl, listing, role, safeUrl, safeLabel }) {
  const base = BASE(), account = `${base}/account`, safety = `${base}/safety`;
  const name = firstName(toUser);
  const item = listing && listing.title ? String(listing.title) : 'this item';
  const picked = role === 'poster';
  const lead = picked
    ? `You’ve chosen ${otherName} to pick up your free item on YupFree: “${item}”.`
    : `${otherName} has chosen you to pick up a free item on YupFree: “${item}”.`;
  const safeLine = safeUrl ? `Safe-exchange info for ${safeLabel}: ${safeUrl}` : '';
  const why = 'You are getting this because a giver on YupFree chose who picks up an item. We shared each of your email addresses only with the other person, and only at this step.';
  const text = `Hi ${name},\n\n${lead}\n\n${otherName}’s email, so you can arrange the pickup: ${otherEmail}${otherPhotoUrl ? `\n\nTheir photo (so you can recognize them at pickup): ${otherPhotoUrl}` : ''}\n\n${SAFETY_HEAD} ${SAFETY_LINE}\n\nWhen you arrange the pickup, please do it safely:\n${SAFETY_TIPS.map((t) => `- ${t}`).join('\n')}\n\n${safeLine ? `${safeLine}\n` : ''}All safety tips: ${safety}\n\nOpen your account: ${account}\n\nThanks for using YupFree.\n\n--\n${why}\n${mailingAddress()}`;
  const html = `<div style="font-family:system-ui,Arial,sans-serif;max-width:560px;color:#1f2937;line-height:1.5"><p>Hi ${esc(name)},</p>
<p>${esc(lead)}</p>
<p style="background:#f3f4f6;border-radius:8px;padding:12px 14px"><b>${esc(otherName)}’s email, so you can arrange the pickup:</b><br><a href="mailto:${esc(otherEmail)}" style="color:#0f766e;font-weight:700">${esc(otherEmail)}</a></p>
${otherPhotoUrl ? `<p><img src="${esc(otherPhotoUrl)}" alt="Photo of ${esc(otherName)}" width="120" height="120" style="border-radius:12px;object-fit:cover;display:block"><span style="font-size:13px;color:#555">${esc(otherName)}, so you can recognize them at pickup</span></p>` : ''}
<p style="background:#fff8e1;border:1px solid #f2d27a;border-radius:8px;padding:10px 12px"><b>${esc(SAFETY_HEAD)}</b><br>${esc(SAFETY_LINE)}</p>
<h3 style="margin:22px 0 6px">Arrange the pickup safely</h3><ul style="padding-left:20px;margin:0">${SAFETY_TIPS.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
<p>${safeUrl ? `<a href="${esc(safeUrl)}">Safe-exchange info for ${esc(safeLabel)}</a> · ` : ''}<a href="${esc(safety)}">All safety tips</a></p>
<p><a href="${esc(account)}" style="display:inline-block;background:#0f766e;color:#fff;text-decoration:none;font-weight:700;padding:10px 16px;border-radius:10px">Open your account</a></p>
<p>Thanks for using YupFree.</p>
<hr><p style="font-size:12px;color:#666">${esc(why)}<br>${esc(mailingAddress())}</p></div>`;
  return { to: toUser.email, subject: `Arrange pickup of “${item}” with ${otherName}`.slice(0, 120), text, html };
}
module.exports = { itemWantedEmail, introEmail, SAFETY_HEAD, SAFETY_LINE, SAFETY_TIPS, enabled, listEnabled, providerName, send, wantedMatchEmail, confirmEmail, verifyAccountEmail, mailingAddress, PLACEHOLDER_ADDRESS };
