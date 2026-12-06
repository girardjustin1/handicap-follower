const { chromium } = require(require.resolve('playwright', { paths: [process.cwd()] }));
(async () => {
  const dir = process.argv[2];
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 2 });
  for (const ad of process.argv.slice(3)) {
    await p.goto(`file://${dir}/ad.html?ad=${ad}`, { waitUntil: 'networkidle' });
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${dir}/roar-ad-${ad}.jpg`, type: 'jpeg', quality: 90 });
    console.log('wrote', ad);
  }
  await b.close();
})();
