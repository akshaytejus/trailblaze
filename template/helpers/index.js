// Bridge to the Trailblaze skill's helpers.js (human-emulation + robustness):
// humanType, humanClick, humanScroll, gotoResilient, dismissOverlays, visibleDrag, ...
// skillDir is recorded in e2e.config.json at install time.
const fs = require('fs');
const path = require('path');

const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'e2e.config.json'), 'utf8'));
const skillHelpers = require(path.join(cfg.skillDir, 'helpers.js'));

module.exports = { ...skillHelpers, e2eConfig: cfg };
