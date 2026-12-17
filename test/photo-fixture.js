// A small valid portrait-ish JPEG (320x320) used by tests to satisfy the required-profile-photo rule.
const fs = require('fs'), path = require('path');
module.exports = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(__dirname, 'fixtures', 'person.jpg')).toString('base64');
