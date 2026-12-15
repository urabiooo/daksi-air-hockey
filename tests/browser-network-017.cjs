'use strict';

// Exercise the same signed-in lobby and network renderer as an online player,
// using independent browser profiles and the localhost-only test account route.
const {chromium} = require('playwright');
const {createApp} = require('../server');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

async function run() {
  const app = createApp({port: 0, dbPath: ':memory:', env: {ALLOW_DEV_AUTH:'true'}, afkMs:45000, logger: false});
  let browser;
  try {
    await app.listen();
    const origin = 'http://127.0.0.1:' + app.address().port;
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || undefined,
      args: ['--no-sandbox', '--disable-dev-shm-usage']
    });
    const clients = await Promise.all([0, 1].map(async (_,i) => {
      const context = await browser.newContext({viewport: {width: 390, height: 844}});
      const page = await context.newPage();
      const errors = [], frames = {base: 0, updates: 0};
      page.on('pageerror', e => errors.push(e.message));
      page.on('websocket', ws => ws.on('framereceived', ({payload}) => {
        const message = JSON.parse(payload);
        if (message.type === 'snapshot') frames.base++;
        if (message.type === 'frame') frames.updates++;
      }));
      const user=app.store.createUser({id:'local_'+i,name:'Test '+i,dev:true});
      await page.addInitScript(token=>sessionStorage.setItem('leura.dev.session',token),app.store.session(user.id));
      await page.goto(origin);
      await page.locator('#quickMatchBtn:enabled').waitFor();
      return {context, page, errors, frames};
    }));
    await Promise.all(clients.map(({page}) => page.locator('#quickMatchBtn').click()));
    await Promise.all(clients.map(({page}) =>
      page.waitForFunction(() => window.LeuraGame.phase === 'playing')));
    const [first, second] = clients;
    const canvas = await first.page.locator('#gameCanvas').boundingBox();
    const current = page => page.evaluate(() => window.LeuraGame.getDiagnostics());
    const before = await current(first.page);
    const other = await current(second.page);
    assert.equal(before.matchID, other.matchID);
    assert.notEqual(before.side, other.side);
    const x = canvas.x + canvas.width * .55, y = canvas.y + canvas.height * .76;
    await first.page.mouse.move(x, y);
    await first.page.mouse.down();
    await first.page.mouse.move(x - canvas.width * .25, y - canvas.height * .08, {steps: 14});
    await first.page.mouse.up();
    await first.page.waitForFunction(x =>
      Math.abs(window.LeuraGame.getDiagnostics().snapshot.local.x - x) > 45, before.snapshot.local.x);
    console.log('before outage',(await current(first.page)).metrics);
    await second.context.setOffline(true);
    await first.page.waitForFunction(() => window.LeuraGame.phase === 'paused', null, {timeout: 18000});
    await second.context.setOffline(false);
    await second.page.reload();
    await Promise.all(clients.map(({page}) =>
      page.waitForFunction(() => window.LeuraGame.phase === 'playing', null, {timeout: 18000})));
    assert.equal((await current(second.page)).matchID, before.matchID);
    second.page.once('dialog', d => d.accept());
    await second.page.locator('#rinkMenu').click();await second.page.locator('#leaveBtn').click();
    await Promise.all(clients.map(({page}) => page.locator('#resultModal.show').waitFor()));
    for (const client of clients) {
      assert(client.frames.base >= 1 && client.frames.updates > 0);
      assert.deepEqual(client.errors, []);
    }
    const result = {
      version: require('../package.json').version, chromium: browser.version(),
      environment: 'Two independent Chromium contexts, localhost, isolated database',
      mixedSides: true, newWireFormat: clients.map(c => c.frames), mouseMovementConfirmed: true,
      reconnectSameMatch: true, resultOnBothScreens: true, errors: []
    };
    const output = path.resolve(process.env.LEURA_NETWORK_QA_DIR || 'docs/screenshots/018');
    await fs.mkdir(output, {recursive: true});
    await first.page.screenshot({path: path.join(output,'result-network-mobile.jpg'), quality: 88});
    await fs.writeFile(path.join(output, 'network-browser-018.json'), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result));
  } finally {
    await browser?.close();
    await app.close();
  }
}
run().catch(e => {console.error(e); process.exitCode = 1;});
