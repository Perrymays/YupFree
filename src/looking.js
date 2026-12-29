// City "Looking for" board: neighbors say what they need nearby so givers can see demand.
// Not a public chat. No emails, phones, or street addresses. Basic spam/profanity checks.
const crypto = require('crypto');
const { load, save } = require('./store');
const { hasProfanity, hasContactInfo } = require('./profanity');
const { displayName } = require('./exchanges');
const founders = require('./founders');

const FILE = 'looking.json';
const REPORTS = 'looking-reports.json';
const MAX_ITEM = 80, MAX_NOTE = 200, MAX_OPEN = 8;
const TTL_MS = 14 * 24 * 3600e3;
const SPAM = /\b(viagra|cialis|crypto|bitcoin|forex|casino|porn|onlyfans|seo service|buy followers|work from home \$|click here|make money fast)\b/i;

const fail = (status, error) => Object.assign(new Error(error), { status, error });
const now = () => new Date().toISOString();
const all = () => load(FILE, []);
const persist = (list) => save(FILE, list);

function clean(s, max) {
  return String(s || '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function looksSpam(text) {
  const t = String(text || '');
  if (SPAM.test(t)) return true;
  if (/(.)\1{8,}/.test(t)) return true;
  if ((t.match(/https?:\/\//gi) || []).length) return true;
  const letters = t.replace(/[^a-z]/gi, '');
  if (letters.length >= 12 && letters === letters.toUpperCase()) return true;
  return false;
}

function active(list = all()) {
  const cutoff = Date.now() - TTL_MS;
  return list.filter((x) => !x.removed && new Date(x.at).getTime() >= cutoff);
}

function publicRow(x, users, viewerId) {
  const u = (users || []).find((y) => y.id === x.userId);
  return {
    id: x.id,
    item: x.item,
    note: x.note || '',
    name: displayName(u),
    at: x.at,
    mine: Boolean(viewerId && viewerId === x.userId),
  };
}

function listFor(slug, users, viewerId) {
  const city = founders.majorCity(slug);
  if (!city) throw fail(404, 'That city does not have a Looking for board.');
  const rows = active().filter((x) => x.slug === city.slug).sort((a, b) => new Date(b.at) - new Date(a.at));
  return { city: { slug: city.slug, name: city.name, st: city.st }, requests: rows.map((x) => publicRow(x, users, viewerId)) };
}

function add({ user, slug, item, note }) {
  if (!user) throw fail(401, 'Log in to post what you are looking for.');
  const city = founders.majorCity(slug);
  if (!city) throw fail(404, 'That city does not have a Looking for board.');
  const title = clean(item, MAX_ITEM);
  const extra = clean(note, MAX_NOTE);
  if (title.length < 3) throw fail(400, 'Say what you are looking for, in a few words.');
  const blob = `${title} ${extra}`;
  if (hasProfanity(blob)) throw fail(400, 'Please keep this friendly: remove the rude or offensive words and try again.');
  if (hasContactInfo(blob)) throw fail(400, 'Please leave out links, emails, phone numbers and street addresses.');
  if (/\b\d{1,5}\s+[A-Za-z0-9.'-]+\s+(st|street|ave|avenue|rd|road|blvd|drive|dr|ln|lane|way|ct|court)\b/i.test(blob)) {
    throw fail(400, 'Please leave out street addresses. City or ZIP is enough.');
  }
  if (looksSpam(blob)) throw fail(400, 'That looks like spam. Describe the item you need, without ads or links.');
  const list = all();
  const mine = active(list).filter((x) => x.userId === user.id);
  if (mine.length >= MAX_OPEN) throw fail(400, `You can have up to ${MAX_OPEN} open Looking for posts.`);
  if (mine.some((x) => x.slug === city.slug && x.item.toLowerCase() === title.toLowerCase())) {
    throw fail(409, 'You already posted that on this city’s board.');
  }
  const row = { id: crypto.randomUUID(), userId: user.id, slug: city.slug, item: title, note: extra, at: now() };
  list.unshift(row);
  persist(list.slice(0, 4000));
  return publicRow(row, [user], user.id);
}

function remove({ id, user }) {
  if (!user) throw fail(401, 'Log in first.');
  const list = all();
  const row = list.find((x) => x.id === id);
  if (!row || row.removed) throw fail(404, 'Post not found.');
  if (row.userId !== user.id) throw fail(403, 'You can only remove your own post.');
  row.removed = true;
  row.removedAt = now();
  persist(list);
  return { ok: true };
}

function report({ id, user, reason }) {
  if (!user) throw fail(401, 'Log in to report a post.');
  const row = all().find((x) => x.id === id && !x.removed);
  if (!row) throw fail(404, 'Post not found.');
  if (row.userId === user.id) throw fail(400, 'You can’t report your own post.');
  const why = clean(reason, 300);
  if (why.length < 3) throw fail(400, 'Please say what’s wrong with this post.');
  const log = load(REPORTS, []);
  if (log.some((r) => r.id === id && r.userId === user.id)) throw fail(409, 'You already reported this post.');
  log.push({ id, userId: user.id, reason: why, at: now() });
  save(REPORTS, log);
  const reports = log.filter((r) => r.id === id).length;
  if (reports >= 2) {
    const list = all();
    const hit = list.find((x) => x.id === id);
    if (hit) { hit.removed = true; hit.removedAt = now(); persist(list); }
  }
  return { ok: true };
}

module.exports = { listFor, add, remove, report, MAX_ITEM, MAX_NOTE, MAX_OPEN };
