'use strict';
// Public temporary HTTPS/WSS + actual Chromium. Synthetic Telegram identities;
// this test never reads the owner's .env, polls the bot or changes its menu.
const { createApp } = require('../server');
const { ensureSsh, startSshTunnel } = require('../scripts/ssh-tunnel');
const { reservePort } = require('../scripts/start-telegram-local');
const { diagnose } = require('../scripts/diagnose');
const { createHmac, randomBytes } = require('node:crypto');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), assert = require('node:assert/strict');
const out = path.join(__dirname, '../docs'), temp = fs.mkdtempSync(path.join(os.tmpdir(), 'leura-public-'));
const token = '123456:' + randomBytes(24).toString('hex');
const result = { testedAt: new Date().toISOString(), version: require('../package.json').version,
  scope: 'Temporary public Serveo port 443 HTTPS/WSS from Linux, real Chromium with emulated Telegram SDK; no owner bot changes, no physical phone', checks: [], errors: [] };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
function pass(name, data = {}) { result.checks.push({ name, ...data, passed: true }); console.log('PASS', name); }
function identity(id) {
  const user = { id, first_name: 'LEURA QA', username: 'public_qa_' + id };
  const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify(user) });
  p.set('hash', createHmac('sha256', createHmac('sha256', 'WebAppData').update(token).digest()).update([...p].sort().map(([k, v]) => k + '=' + v).join('\n')).digest('hex'));
  return { initData: p.toString(), user };
}
function sdk(f) {
  window.Telegram = { WebApp: { initData: f.initData, initDataUnsafe: { user: f.user }, version: '8.0', platform: 'android', isActive: true,
    safeAreaInset: { top: 24, bottom: 12, left: 0, right: 0 }, contentSafeAreaInset: { top: 28, bottom: 0, left: 0, right: 0 },
    get viewportHeight() { return innerHeight; }, get viewportStableHeight() { return innerHeight; },
    ready() {}, expand() {}, setHeaderColor() {}, setBackgroundColor() {}, setBottomBarColor() {}, disableVerticalSwipes() {}, enableVerticalSwipes() {},
    enableClosingConfirmation() {}, disableClosingConfirmation() {}, onEvent() {}, offEvent() {}, BackButton: { show() {}, hide() {}, onClick() {}, offClick() {} },
    HapticFeedback: { impactOccurred() {}, selectionChanged() {}, notificationOccurred() {} } } };
}
(async () => {
  let tunnel, app, browser, reserved;
  try {
    reserved = await reservePort(0); const port = reserved.port;
    tunnel = startSshTunnel(ensureSsh(), 'http://127.0.0.1:' + port, { provider: 'serveo', directory: path.join(temp, 'tunnel'), log: line => fs.appendFileSync(path.join(temp, 'ssh-tunnel.log'), line + '\n') });
    const url = await tunnel.url; result.publicUrlDuringTest = url; console.log('Temporary HTTPS assigned');
    await reserved.close(); reserved = null;
    const env = { PUBLIC_URL: url, BOT_TOKEN: token, ALLOW_DEV_AUTH: 'false', DATA_DIR: temp };
    app = createApp({ port, env, dbPath: path.join(temp, 'test.sqlite'), logger: false }); await app.listen();
    let report;
    for (let attempt = 0; attempt < 12; attempt++) {
      report = await diagnose({ PUBLIC_URL: url });
      if (report.miniApp.applicationReady && report.miniApp.probes.websocket.state === 'unauthorized_expected') break;
      console.log('Waiting for public HTTPS:', report.miniApp.reason || report.miniApp.probes?.websocket?.reason || report.miniApp.state);
      await wait(3000);
    }
    result.https = report.miniApp;
    assert.equal(report.miniApp.applicationReady, true); assert.equal(report.miniApp.probes.websocket.state, 'unauthorized_expected');
    pass('Public HTTPS, HTML, JavaScript, stylesheets and unauthorized WSS boundary respond');
    assert.equal((await fetch(url + '/api/dev/session', { method: 'POST', body: '{}' })).status, 403);
    pass('Public test login is forbidden');
    const { chromium } = require('playwright');
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    result.browser = await browser.version();
    const contexts = await Promise.all([browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), browser.newContext({ viewport: { width: 1280, height: 900 } })]);
    const pages = await Promise.all(contexts.map(c => c.newPage()));
    for (const [index, page] of pages.entries()) { await page.addInitScript(sdk, identity(91001 + index)); page.on('pageerror', error => result.errors.push(error.message)); }
    await Promise.all(pages.map(p => p.goto(url, { timeout: 45000 })));
    await Promise.all(pages.map(p => p.waitForFunction(() => window.LeuraOnline?.getProfile() && !document.querySelector('#quickMatchBtn').disabled, null, { timeout: 30000 })));
    pass('Two browser accounts authenticate over public HTTPS with server-verified synthetic signatures');
    await pages[0].screenshot({ path: path.join(out, 'screenshots/31_public_https_mobile_0124.png'), animations: 'disabled' });
    await Promise.all(pages.map(p => p.locator('#quickMatchBtn').click()));
    await Promise.all(pages.map(p => p.waitForFunction(() => window.LeuraGame?.phase === 'playing', null, { timeout: 25000 })));
    assert.equal(app.rooms.size, 1); const room = [...app.rooms.values()][0], match = room.id;
    for (const page of pages) { const box = await page.locator('#gameCanvas').boundingBox(); await page.mouse.move(box.x + box.width * .5, box.y + box.height * .75); await page.mouse.down(); await page.mouse.move(box.x + box.width * .6, box.y + box.height * .65, { steps: 6 }); await page.mouse.up(); }
    await wait(1000);
    assert(room.ids.every(id => require('../server/physics').snapshot(room.physics, app.slots.get(id).side).input_ack > 0));
    pass('Authenticated public WSS matches two humans and acknowledges input from both');
    await pages[1].screenshot({ path: path.join(out, 'screenshots/32_public_wss_match_0124.png'), animations: 'disabled' });
    await pages[0].reload(); await pages[0].waitForFunction(() => window.LeuraGame?.phase === 'playing', null, { timeout: 20000 });
    assert.equal([...app.rooms.values()][0].id, match); pass('Reload resumes the same match through public WSS');
    pages[0].once('dialog', dialog => dialog.accept()); await pages[0].locator('#leaveBtn').click();
    await pages[1].locator('#resultModal').waitFor({ state: 'visible', timeout: 20000 });
    assert.equal(app.store.history('tg_91001').length, 1); assert.equal(app.store.history('tg_91002').length, 1);
    pass('Public match forfeit settles once for both accounts'); assert.deepEqual(result.errors, []);
    result.success = true;
  } catch (error) { result.success = false; result.failure = error.message; result.failureCode = error.code || null; console.error(error.message); process.exitCode = 1; }
  finally {
    await browser?.close(); await app?.close(); await tunnel?.stop(); await reserved?.close();
    if (fs.existsSync(path.join(temp, 'ssh-tunnel.log'))) fs.copyFileSync(path.join(temp, 'ssh-tunnel.log'), path.join(out, 'public-tunnel-0124.log'));
    fs.writeFileSync(path.join(out, 'public-tunnel-0124.json'), JSON.stringify(result, null, 2)); fs.rmSync(temp, { recursive: true, force: true });
  }
})();
