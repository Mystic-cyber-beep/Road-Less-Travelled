// Renders scripts/icon/*.svg to PNG with the pre-installed Chromium (node scripts/icon/render.js <svgDir> <outDir>).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
(async () => {
  const [src, out] = process.argv.slice(2);
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
  const jobs = [
    ['icon.svg', 'icon.png', 1024, false],
    ['adaptive-background.svg', 'android-icon-background.png', 1024, false],
    ['adaptive-foreground.svg', 'android-icon-foreground.png', 1024, true],
    ['monochrome.svg', 'android-icon-monochrome.png', 1024, true],
    ['splash.svg', 'splash-icon.png', 1024, true],
    ['notification.svg', 'notification-icon.png', 192, true],
    ['icon.svg', 'favicon.png', 48, false],
  ];
  for (const [svg, png, size, transparent] of jobs) {
    await p.setViewportSize({ width: size, height: size });
    const body = fs.readFileSync(path.join(src, svg), 'utf8').replace('width="1024" height="1024"', `width="${size}" height="${size}"`);
    await p.setContent(`<html><body style="margin:0;background:transparent">${body}</body></html>`);
    await p.screenshot({ path: path.join(out, png), omitBackground: transparent, clip: { x: 0, y: 0, width: size, height: size } });
  }
  await b.close();
})();
