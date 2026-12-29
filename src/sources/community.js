// Listings posted directly on YupFree by our own users ("Post a free item").
// We own this data: users grant us a license to display it when they accept the Terms.
const path = require('path');
const fs = require('fs');
const DIR = process.env.DATA_DIR || path.join(__dirname, '..', '..', 'data');
try { fs.mkdirSync(DIR, { recursive: true }); } catch {}
const FILE = path.join(DIR, 'community-listings.json');
function readAll() { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return []; } }
module.exports = {
  id: 'community', name: 'YupFree community posts', kind: 'native',
  legalBasis: 'First-party content posted by our users under our Terms of Use.',
  enabled: () => true,
  async fetch() { return readAll().filter((l) => !l.removed && !l.pickedUpAt && l.status !== 'unavailable' && !l.sample); },
  all() { return readAll(); },
  remove(id, userId) { const all = readAll(); const l = all.find((x) => x.id === id && x.userId === userId); if (!l) return false; l.removed = true; l.removedAt = new Date().toISOString(); fs.writeFileSync(FILE, JSON.stringify(all, null, 1)); return true; },
  adminRemove(id) { const all = readAll(); const l = all.find((x) => x.id === id); if (!l) return false; l.removed = true; l.adminRemoved = true; l.removedAt = new Date().toISOString(); fs.writeFileSync(FILE, JSON.stringify(all, null, 1)); return true; },
  update(id, patch) { const all = readAll(); const l = all.find((x) => x.id === id); if (!l) return null; Object.assign(l, patch); for (const k of Object.keys(patch)) if (patch[k] === undefined) delete l[k]; fs.writeFileSync(FILE, JSON.stringify(all, null, 1)); return l; },
  add(listing) { const all = readAll(); all.unshift(listing); fs.writeFileSync(FILE, JSON.stringify(all, null, 1)); return listing; },
};
