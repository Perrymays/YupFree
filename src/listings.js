// Shared validation and photo handling for creating and editing community listings.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { resolveLocation } = require('./geo');

const MAX_PHOTOS = 5;
const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
const PROHIBITED = /\b(gun|guns|firearm|ammo|ammunition|rifle|pistol|weapon|drug|drugs|marijuana|cannabis|vape|alcohol|beer|wine|liquor|prescription|pills|medication|tobacco|cigarette|live animal|puppy|puppies|kitten|kittens|recalled|counterfeit|explosive|fireworks)\b/i;
const CATEGORIES = ['Furniture', 'Kitchen', 'Appliances', 'Kids & Baby', 'Books & Media', 'Garden & Plants', 'Sports & Outdoors', 'Music', 'Office', 'Moving & Packing', 'Other'];
const CONDITIONS = ['Like new', 'Good', 'Fair', 'For parts / needs repair'];
const PICKUPS = ['Porch pickup', 'Curbside', 'Meet at a public spot'];
const STATUSES = ['available', 'unavailable'];
const CAT_IMG = { Furniture: '/img/sofa.jpg', Kitchen: '/img/dishes.jpg', Appliances: '/img/mixer.jpg', 'Kids & Baby': '/img/toys.jpg', 'Books & Media': '/img/bookshelf.jpg', 'Garden & Plants': '/img/plants.jpg', 'Sports & Outdoors': '/img/bicycle.jpg', Music: '/img/guitar.jpg', Office: '/img/desk.jpg' };

const fail = (status, error) => Object.assign(new Error(error), { status, error });
const defaultImage = (category) => CAT_IMG[category] || '/img/boxes.jpg';
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

function validate(b, { statusRequired = false } = {}) {
  if (!b || !b.confirmFree || !b.confirmSafe) throw fail(400, 'Please confirm the item is free and not recalled or prohibited.');
  const title = String(b.title || '').trim().slice(0, 90);
  const description = String(b.description || '').trim().slice(0, 1200);
  if (title.length < 3) throw fail(400, 'Add a short title.');
  if (PROHIBITED.test(`${title} ${description}`)) throw fail(400, "That item looks like a prohibited item (see Terms, section 9). It can't be posted.");
  const loc = resolveLocation(b.zip);
  if (!loc || (loc.kind !== 'zip' && loc.kind !== 'city')) throw fail(400, 'Enter the ZIP code, or the city and state (like Denver, CO), where the item is.');
  const category = CATEGORIES.includes(b.category) ? b.category : (b.category ? String(b.category).slice(0, 40) : 'Other');
  const condition = CONDITIONS.includes(b.condition) ? b.condition : 'Good';
  const pickup = PICKUPS.includes(b.pickup) ? b.pickup : 'Porch pickup';
  let status = 'available';
  if (statusRequired || (b.status != null && b.status !== '')) {
    if (!STATUSES.includes(b.status)) throw fail(400, 'Choose whether the listing is still available.');
    status = b.status;
  }
  return { title, description, category, condition, pickup, loc, status };
}

function decodePhoto(dataUrl) {
  const m = /^data:image\/(png|jpe?g|webp);base64,/.exec(String(dataUrl || ''));
  if (!m) throw fail(400, 'Photos must be a PNG, JPEG or WebP image.');
  const buf = Buffer.from(String(dataUrl).split(',')[1] || '', 'base64');
  if (!buf.length) throw fail(400, 'That photo looks empty.');
  if (buf.length > MAX_PHOTO_BYTES) throw fail(400, 'Photo must be under 4 MB.');
  return { buf, ext: m[1].replace('jpeg', 'jpg') };
}

function savePhoto(dataUrl, uploadDir) {
  const { buf, ext } = decodePhoto(dataUrl);
  const name = `${crypto.randomUUID()}.${ext}`;
  fs.mkdirSync(uploadDir, { recursive: true });
  fs.writeFileSync(path.join(uploadDir, name), buf);
  return `/uploads/${name}`;
}

function userPhotos(listing) {
  const raw = Array.isArray(listing && listing.images) && listing.images.length
    ? listing.images
    : (listing && listing.image ? [listing.image] : []);
  return [...new Set(raw.filter((u) => typeof u === 'string' && u.startsWith('/uploads/')))];
}

function applyPhotos(listing, body, uploadDir) {
  let keep = userPhotos(listing);
  if (Array.isArray(body.images)) {
    const allowed = new Set(userPhotos(listing));
    keep = body.images.filter((u) => allowed.has(u));
  }
  const incoming = [];
  if (typeof body.photo === 'string' && body.photo.startsWith('data:')) incoming.push(body.photo);
  if (Array.isArray(body.photos)) incoming.push(...body.photos.filter((p) => typeof p === 'string' && p.startsWith('data:')));
  if (incoming.length > 1) throw fail(400, 'Add photos one at a time (each under 4 MB).');
  if (keep.length + incoming.length > MAX_PHOTOS) throw fail(400, `You can add up to ${MAX_PHOTOS} photos.`);
  const added = incoming.map((p) => savePhoto(p, uploadDir));
  const images = [...keep, ...added];
  const category = (body && body.category) || (listing && listing.category);
  return { images, image: images[0] || defaultImage(category), hasPhoto: images.length > 0 };
}

function materialChange(before, after) {
  return norm(before.title) !== norm(after.title)
    || norm(before.description) !== norm(after.description)
    || String(before.category || '') !== String(after.category || '')
    || String(before.condition || '') !== String(after.condition || '')
    || String(before.zip || '') !== String(after.zip || '')
    || (before.status === 'unavailable') !== (after.status === 'unavailable');
}

const isConfirmed = (xs, listingId) => (xs || []).some((x) => x.listingId === listingId && x.status === 'confirmed' && !x.voided);

function unlinkRemoved(before, after, uploadDir) {
  const keep = new Set(userPhotos(after));
  for (const u of userPhotos(before)) {
    if (keep.has(u)) continue;
    const name = path.basename(u);
    if (!name || name !== u.replace(/^\/uploads\//, '')) continue;
    try { fs.unlinkSync(path.join(uploadDir, name)); } catch { /* already gone */ }
  }
}

module.exports = {
  PROHIBITED, MAX_PHOTOS, CATEGORIES, CONDITIONS, PICKUPS, STATUSES, CAT_IMG,
  validate, savePhoto, userPhotos, defaultImage, applyPhotos, materialChange, isConfirmed, unlinkRemoved,
};
