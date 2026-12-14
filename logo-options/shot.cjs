const { chromium } = require('playwright');
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 2 }); await p.goto('file://' + process.argv[2] + '/sheet.html'); await p.screenshot({ path: process.argv[2] + '/logo-options.png', fullPage: true }); await b.close(); })();
