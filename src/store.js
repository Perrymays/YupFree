// Tiny JSON-file store for the prototype. Swap for Postgres/SQLite before launch.
const fs = require('fs');
const path = require('path');
// Writable data lives in DATA_DIR (a Fly volume in production); defaults to ./data locally.
const DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
try { fs.mkdirSync(DIR, { recursive: true }); } catch {}
function load(name, fallback) { try { return JSON.parse(fs.readFileSync(path.join(DIR, name), 'utf8')); } catch { return fallback; } }
function save(name, data) { fs.writeFileSync(path.join(DIR, name), JSON.stringify(data, null, 1)); }
module.exports = { load, save };
