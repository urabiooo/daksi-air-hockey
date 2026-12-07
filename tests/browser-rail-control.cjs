'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  try {
    const mobile = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
    const page = await browser.newPage(mobile);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(process.env.LEURA_PUBLIC_URL || pathToFileURL(path.resolve(__dirname, '../LEURA_PLAY.html')).href);
    await page.locator('[data-drill=receive]').click();
    await page.waitForFunction(() => window.LeuraGame?.phase === 'playing');
    await checkRail(page);
    if (!process.env.LEURA_PUBLIC_URL) {
      const app = require('../server').createApp({ port: 0, dbPath: ':memory:', env: { ALLOW_DEV_AUTH: 'true' }, logger: false });
      await app.listen();
      try {
        const players = await Promise.all(['left', 'right'].map(async id => {
          const user = app.store.createUser({ id, name: id, dev: true });
          const p = await browser.newPage(mobile);
          p.on('pageerror', e => errors.push(e.message));
          await p.addInitScript(token => sessionStorage.setItem('leura.dev.session', token), app.store.session(user.id));
          await p.goto('http://127.0.0.1:' + app.address().port);
          await p.locator('#quickMatchBtn:enabled').click();
          return p;
        }));
        await Promise.all(players.map(p => p.waitForFunction(() => LeuraGame.phase === 'playing')));
        const ids = await Promise.all(players.map(p => p.evaluate(() => LeuraGame.getDiagnostics().matchID)));
        assert.equal(ids[0], ids[1]);
        for (const p of players) { await p.bringToFront(); await checkRail(p); }
      } finally { await app.close(); }
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})();

async function checkRail(page) {
    const rect = await page.locator('#gameCanvas').boundingBox();
    const cdp = await page.context().newCDPSession(page);
    const position = () => page.evaluate(() => window.LeuraGame.getDiagnostics().snapshot.local.x);
    const touch = (type, fraction) => cdp.send('Input.dispatchTouchEvent', {
      type, touchPoints: type === 'touchEnd' ? [] : [{ x: rect.x + rect.width * fraction, y: rect.y + rect.height * .72 }]
    });
    await touch('touchStart', .18);
    await touch('touchMove', .85);
    await page.waitForFunction(() => window.LeuraGame.getDiagnostics().snapshot.local.x >= 860);
    const atRail = await position();
    await touch('touchMove', .81);
    await page.waitForTimeout(120);
    const reversed = await position();
    await touch('touchEnd');
    console.log(JSON.stringify({ atRail, reversed, movement: atRail - reversed, screenPx: +(rect.width * .04).toFixed(2) }));
    assert(Math.abs(atRail - reversed - 40) < 2, 'First reverse drag must move the mallet back by the finger displacement');
}
