// Demo/sample listings. Clearly labeled as SAMPLE DATA in the UI.
// Images are AI-generated for this prototype (see /public/img/LICENSE.md).
const path = require('path');
const fs = require('fs');
module.exports = {
  id: 'demo', name: 'Sample listings (demo data)', kind: 'demo',
  legalBasis: 'Fictional sample data created for this prototype. Off unless DEMO_DATA=on. Never enable in production.',
  enabled: () => process.env.DEMO_DATA === 'on',
  async fetch() {
    return JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'data', 'demo-listings.json'), 'utf8'));
  },
};
