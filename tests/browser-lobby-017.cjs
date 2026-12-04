'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const {createApp} = require('../server');

async function main() {
  const output = process.env.LEURA_QA_OUTPUT || path.resolve(__dirname, '../docs/screenshots/017');
  const app = createApp({port: 0, dbPath: ':memory:', env: {}, logger: false});
  await app.listen();
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox']
  });
  const report = {browser: await browser.version(), viewports: [], scope: 'Desktop Chromium with mobile viewport and synthetic touch input'};
  try {
    await fs.mkdir(output, {recursive: true});
    for (const [width, height] of [[320,568],[844,390]]) {
      const context = await browser.newContext({viewport: {width, height}, isMobile: true, hasTouch: true});
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto('http://127.0.0.1:' + app.address().port);
      await page.waitForFunction(() => !document.querySelector('#quickMatchBtn').disabled);
      await page.locator('.club-feature-photo').evaluate(image => image.decode());
      await page.locator('#arenaLobby').evaluate(node => Promise.all(node.getAnimations().map(animation => animation.finished)));
      const dimensions = await page.evaluate(() => {
        const content = document.querySelector('.arena-content');
        const rect = selector => {
          const box = document.querySelector(selector).getBoundingClientRect();
          return {top: box.top, left: box.left, width: box.width, height: box.height, right: box.right, bottom: box.bottom};
        };
        return {contentWidth: content.clientWidth, scrollWidth: content.scrollWidth, play: rect('#quickMatchBtn'), practice: rect('#botMatchBtn'), settings: rect('.topbar-settings')};
      });
      assert(dimensions.scrollWidth <= dimensions.contentWidth + 1);
      assert(dimensions.settings.right <= width + 1);
      for (const bounds of [dimensions.play, dimensions.practice]) {
        assert(bounds.height >= 44 && bounds.width >= 44);
        assert(bounds.left >= 0 && bounds.right <= width + 1);
        assert(bounds.top >= 0 && bounds.bottom <= height);
      }
      await page.screenshot({path: path.join(output, 'lobby-' + width + '.jpg'), type:'jpeg', quality:85});
      const picker = page.locator('#clubModePicker');
      if (await picker.getAttribute('open') === null) await picker.locator('summary').tap();
      await page.locator('[data-arena-mode="ricochet_duo"]').tap();
      assert.equal(await page.locator('#clubModeTitle').textContent(), 'Орбита команд');
      assert.equal(await page.locator('[data-arena-mode="ricochet_duo"]').getAttribute('aria-pressed'), 'true');
      if (width < 700) assert.equal(await picker.getAttribute('open'), null);
      await page.locator('#friendOpen').tap();
      assert(await page.locator('#friendDialog').isVisible());
      assert.deepEqual(errors, []);
      report.viewports.push({width,height,...dimensions,selection:true,friendDialog:true,errors});
      await context.close();
    }
    if (process.env.LEURA_OFFLINE_FILE) {
      const page = await browser.newPage({viewport:{width:320,height:568}});
      await page.goto(pathToFileURL(path.resolve(process.env.LEURA_OFFLINE_FILE)).href);
      await page.waitForFunction(() => !document.querySelector('#botMatchBtn').disabled);
      const embedded = await page.locator('.club-feature-photo').evaluate(async img => {
        await img.decode(); return img.src.startsWith('data:image/webp;base64,') && img.naturalWidth > 0;
      });
      assert(embedded);
      assert(await page.locator('.club-telegram-play').isVisible());
      await page.locator('#botMatchBtn').click();
      await page.waitForFunction(() => window.LeuraGame?.phase === 'playing');
      report.offlineEmbeddedArtAndPractice = true;
    }
    await fs.writeFile(path.join(output,'lobby-layout-check.json'), JSON.stringify(report,null,2)+'\n');
    console.log(JSON.stringify(report));
  } finally {await browser.close(); await app.close();}
}
main().catch(error => {console.error(error); process.exitCode = 1;});
