// Required profile photo ("a clear photo of the person") so a giver and a taker can recognize each other
// at a public pickup. Privacy rules:
//  * The image is decoded and RE-ENCODED server-side (sharp): EXIF/GPS/camera metadata is dropped, orientation
//    is baked in, and it is resized to max 800px and compressed. The original upload is never stored.
//  * Files live under DATA_DIR/profile-photos (the persistent volume), NOT under the public /uploads folder.
//    They are served only through authenticated routes (see server.js: who may see whose photo).
//  * Never exposes email or phone. YupFree cannot verify that a photo shows a face; reports + moderation cover abuse.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_EDGE = 800;
const DIR = path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'profile-photos');
const fail = (status, error) => Object.assign(new Error(error), { status, error });

function decode(dataUrl) {
  const m = /^data:image\/(png|jpe?g|webp);base64,/i.exec(String(dataUrl || ''));
  if (!m) throw fail(400, 'Use a JPEG, PNG or WebP photo.');
  const buf = Buffer.from(String(dataUrl).slice(m[0].length), 'base64');
  if (!buf.length) throw fail(400, 'That photo looks empty.');
  if (buf.length > MAX_BYTES) throw fail(400, 'Photo must be under 5 MB. Try a smaller one.');
  return buf;
}

/** Validate, strip metadata, resize and compress. Returns the stored file name. */
async function save(dataUrl) {
  const buf = decode(dataUrl);
  let out;
  try {
    const img = sharp(buf, { limitInputPixels: 80e6 });
    const meta = await img.metadata();
    if (!meta.width || !meta.height || meta.width < 200 || meta.height < 200) throw fail(400, 'That photo is too small. Use a clear photo at least 200 × 200 pixels.');
    // rotate() applies EXIF orientation; output without withMetadata() carries no EXIF/GPS/ICC tags.
    out = await img.rotate().resize(MAX_EDGE, MAX_EDGE, { fit: 'cover', position: 'attention' }).flatten({ background: '#ffffff' }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  } catch (e) {
    if (e.status) throw e;
    throw fail(400, 'We couldn’t read that image. Try a different JPEG, PNG or WebP photo.');
  }
  fs.mkdirSync(DIR, { recursive: true });
  const file = `${crypto.randomUUID()}.jpg`;
  fs.writeFileSync(path.join(DIR, file), out);
  return file;
}
const remove = (file) => { if (file && file === path.basename(file)) { try { fs.unlinkSync(path.join(DIR, file)); } catch { /* gone */ } } };
const pathOf = (file) => (file && file === path.basename(file) ? path.join(DIR, file) : null);

module.exports = { save, remove, pathOf, MAX_BYTES, DIR };
