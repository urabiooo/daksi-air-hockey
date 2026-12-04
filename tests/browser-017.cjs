'use strict';

// Project regression test. Runs only against this process's isolated local app.
const { chromium } = require('playwright');
const { createApp } = require('../server');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');

const desktop = { width: 1440, height: 900 };
const mobile = { width: 390, height: 844 };
const output = process.env.LEURA_BROWSER_QA_DIR || path.join(__dirname, '../docs/screenshots/018');
const evidence = { version: require('../package.json').version, checks: [], screenshots: [], errors: [], startedAt: new Date().toISOString() };
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function shot(page, name) {
  await page.evaluate(() => document.fonts.ready);
  const animate = name.startsWith('arena-') || name.startsWith('case-opening') || name.startsWith('case-waiting');
  await page.screenshot({ path: path.join(output, name + '.jpg'), quality: 88, animations: animate ? 'allow' : 'disabled' });
  evidence.screenshots.push(name + '.jpg');
}
async function startPage(browser, app, viewport, touch) {
  const context = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1, reducedMotion: 'no-preference' });
  const page = await context.newPage();
  page.setDefaultTimeout(7500);
  page.on('pageerror', error => evidence.errors.push(error.message));
  await page.goto('http://127.0.0.1:' + app.address().port);
  await page.locator('#quickMatchBtn:enabled').waitFor();
  return { context, page };
}

async function validateLayout(page, screen, name) {
  const metrics = await screen.evaluate(element => {
    const box = element.getBoundingClientRect();
    const outside = [...element.querySelectorAll('button,input,select,h1,h2')].filter(n => {
      if (!n.getClientRects().length) return false;
      const r = n.getBoundingClientRect();
      return r.top < innerHeight && r.bottom > 0 && (r.right > innerWidth + 1 || r.left < -1);
    }).map(n => n.id || n.textContent.trim().slice(0,80));
    return { width: innerWidth, sectionWidth: box.width, pageWidth: document.documentElement.scrollWidth, outside };
  });
  evidence.checks.push({ name, ...metrics });
  assert.equal(metrics.pageWidth, metrics.width, name + ' horizontal overflow');
  assert.deepEqual(metrics.outside, [], name + ' clipped controls');
}

async function validateCase(page) {
  await page.locator('[data-open-section="cases"]:visible').first().click();
  const picker = page.locator('[data-pick-case]');
  for(const chip of await picker.all()){const id=await chip.getAttribute('data-pick-case');await chip.click();await page.locator('[data-case="'+id+'"] .case-photograph').waitFor();}
  await page.locator('[data-pick-case="club"]').click();
  const box = page.locator('[data-case="club"]');
  await box.locator('[data-open-box]:enabled').waitFor();
  await box.locator('summary').click();
  const odds = await box.locator('.odds-row').allTextContents();
  assert(odds.length >= 3, 'Case odds absent');
  await shot(page, 'cases-mobile');
  await box.locator('[data-open-box]').click();
  // Introduce network latency but keep the real server, transaction and response.
  const networkDelay = 900;
  await page.route('**/api/boxes/open', async route => {
    const answer = await route.fetch();
    await delay(networkDelay);
    await route.fulfill({ response: answer });
  }, { times: 1 });
  const receive = page.waitForResponse(r => r.url().endsWith('/api/boxes/open') && r.request().method() === 'POST');
  receive.catch(()=>{}); // Page teardown must preserve the first assertion failure.
  await page.locator('#onlinePurchaseConfirm').click();
  const waitingStage = page.locator('#rewardModal[data-phase="waiting"] #caseOpeningStage');
  await waitingStage.waitFor({ timeout: networkDelay });
  assert.equal(await page.locator('#rewardClose').isDisabled(), true);
  assert.equal(await waitingStage.locator('.case-lid').isVisible(), true);
  assert.equal(await page.locator('#rewardProduct').isVisible(), false);
  await shot(page, 'case-waiting-mobile');
  const response = await receive;
  assert.equal(response.status(), 200);
  const receipt = await response.json();
  assert.equal(receipt.currency, 'promo');
  assert.equal(receipt.spent, 0);
  const reel = page.locator('#rewardReel .reward-track');
  await reel.waitFor();
  const initialX = await reel.evaluate(el => el.getBoundingClientRect().x);
  await page.waitForFunction(initial => {
    const track = document.querySelector('#rewardReel .reward-track');
    return track && Math.abs(track.getBoundingClientRect().x - initial) > 20;
  }, initialX, { timeout: 7000 });
  const midX = await reel.evaluate(el => el.getBoundingClientRect().x);
  await shot(page, 'case-opening-mobile');
  await page.locator('#rewardClose:enabled').waitFor({ timeout: 12000 });
  const resultName = await page.locator('#rewardTitle').innerText();
  assert.equal(resultName, receipt.item.name);
  await page.locator('#rewardProduct .studio-art').waitFor();
  await shot(page, 'case-reward-mobile');
  const errorPx = await page.locator('#rewardReel').evaluate(el => {
    const reel = el.getBoundingClientRect(), item = el.querySelector('.chosen').getBoundingClientRect();
    return Math.abs(item.x + item.width / 2 - (reel.x + reel.width / 2));
  });
  assert(errorPx <= 4, 'Reel winner off-centre by ' + errorPx);
  await page.locator('#rewardClose').click();
  await page.locator('.case-history-row').first().waitFor();
  await page.reload();
  await page.locator('#quickMatchBtn:enabled').waitFor();
  await page.locator('[data-open-section="cases"]:visible').first().click();
  const history = page.locator('.case-history-row');
  await history.first().waitFor();
  assert.equal(await history.count(), 1);
  assert((await history.innerText()).includes(resultName));
  evidence.checks.push({ name: 'Free case through visible UI; waiting chamber, real receipt, moving reel, selected item, persistent history', simulatedResponseDelayMs: networkDelay, item: resultName, initialX, midX, centeringErrorPx: errorPx, price: receipt.spent, oddsRows: odds.length });
}

async function validatePlay(page, touch) {
  const name = touch ? 'mobile' : 'desktop';
  await page.locator('#botMatchBtn').click();
  await page.waitForFunction(() => window.LeuraGame?.phase === 'playing');
  const field = page.locator('#gameCanvas');
  const r = await field.boundingBox();
  await page.waitForFunction(() => window.LeuraGame.getDiagnostics().metrics.samples >= 150);
  const initial = await page.evaluate(() => window.LeuraGame.getDiagnostics().snapshot.local);
  const point = (x, y) => ({ x: r.x + x * r.width, y: r.y + y * r.height });
  const start = point(.5,.8);
  if(touch) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...start,id:1}]});
    for(let i=1;i<=12;i++) {
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...point(.5-.25*i/12,.8-.1*i/12),id:1}]});
      await delay(18);
    }
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await cdp.detach();
  } else {
    await page.mouse.move(start.x,start.y);
    await page.mouse.down();
    const end = point(.23,.65);
    await page.mouse.move(end.x,end.y,{steps:14});
    await page.mouse.up();
  }
  await page.waitForFunction(start => {
    const local = window.LeuraGame.getDiagnostics().snapshot.local;
    return Math.hypot(local.x - start.x, local.y - start.y) > 8;
  }, initial);
  const diagnostic = await page.evaluate(() => window.LeuraGame.getDiagnostics());
  const moved = Math.hypot(diagnostic.snapshot.local.x-initial.x,diagnostic.snapshot.local.y-initial.y);
  assert(moved>8,'Input did not reach paddle');
  await shot(page,'arena-'+name);
  await page.locator('#pauseBtn').click();
  await page.locator('#browserPause').waitFor();
  const tick = () => page.evaluate(() => window.LeuraGame.getDiagnostics().snapshot.tick);
  const before = await tick();
  await delay(220);
  assert.equal(await tick(),before);
  await page.locator('#resumeBtn').click();
  await page.waitForFunction(t => window.LeuraGame.getDiagnostics().snapshot.tick > t,before);
  evidence.checks.push({ name:'Practice paddle and pause '+name, field:r, movement:moved, metrics:diagnostic.metrics });
  await page.locator('#leaveBtn').click();
  await page.locator('#arenaLobby').waitFor();
}

async function validateCompactLayouts(browser, app) {
  for (const viewport of [{width: 320, height: 640}, {width: 844, height: 390}]) {
    const { context, page } = await startPage(browser, app, viewport, true);
    const name = viewport.width + 'x' + viewport.height;
    await validateLayout(page, page.locator('#arenaLobby'), 'Lobby ' + name);
    await page.locator('#botMatchBtn').click();
    await page.waitForFunction(() => window.LeuraGame.phase === 'playing');
    const board = await page.locator('#gameCanvas').boundingBox();
    assert(board.x >= -1 && board.y >= -1, 'Field is clipped at ' + name);
    assert(board.x + board.width <= viewport.width + 1 && board.y + board.height <= viewport.height + 1, 'Field is outside ' + name);
    await page.locator('#pauseBtn').click();
    await page.locator('#resumeBtn').click();
    evidence.checks.push({ name: 'Field and pause controls ' + name, board });
    await context.close();
  }
}

async function validateOnline(browser, app) {
  const [a, b] = await Promise.all([startPage(browser, app, mobile, false), startPage(browser, app, desktop, false)]);
  const players = [a.page, b.page];
  await Promise.all(players.map(page => page.locator('#quickMatchBtn').click()));
  await Promise.all(players.map(page => page.waitForFunction(() => window.LeuraGame.phase === 'playing')));
  const ids = await Promise.all(players.map(page => page.evaluate(() => window.LeuraGame.getDiagnostics().matchID)));
  assert(ids[0] && ids[0] === ids[1], 'Players joined different matches');
  const firstTick = await a.page.evaluate(() => window.LeuraGame.getDiagnostics().snapshot.tick);
  // Real page reload closes the second WebSocket and exercises authenticated resume.
  await b.page.reload();
  await b.page.waitForFunction(matchID => window.LeuraGame?.phase === 'playing' && window.LeuraGame.getDiagnostics().matchID === matchID, ids[0]);
  const resumedTick = await b.page.evaluate(() => window.LeuraGame.getDiagnostics().snapshot.tick);
  assert(resumedTick >= firstTick);
  const bounds = await a.page.locator('#gameCanvas').boundingBox();
  const position = fraction => [bounds.x + bounds.width * fraction, bounds.y + bounds.height * .78];
  await a.page.mouse.move(...position(.5));
  await a.page.mouse.down();
  for (let i = 0; i < 32 && !(await a.page.locator('#resultModal').isVisible()); i++) {
    await a.page.mouse.move(...position(i % 2 ? .3 : .7), {steps: 4});
    await delay(500);
  }
  await a.page.mouse.up();
  for (const page of players) await page.locator('#resultModal').waitFor();
  assert.equal(await a.page.locator('#resultTitle').innerText(), 'ПОБЕДА');
  assert.equal(await b.page.locator('#resultTitle').innerText(), 'ПОРАЖЕНИЕ');
  const win = await a.page.locator('#drDelta').innerText();
  assert.match(win, /\+[1-9]\d* RP/);
  assert.match(win, /10 секунд без движения/);
  await shot(a.page, 'result-mobile');
  evidence.checks.push({ name: 'Two real clients matched, one reloaded and resumed the same live match, active player earned RP for AFK win', firstTick, resumedTick, win });
  await Promise.all([a.context.close(), b.context.close()]);
}

async function run() {
  const app = createApp({ port:0, dbPath:':memory:', env:{ALLOW_DEV_AUTH:'true'},logger:false });
  let browser;
  try {
    await app.listen();
    await fs.mkdir(output, {recursive:true});
    browser = await chromium.launch({ ...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}), args:['--no-sandbox','--disable-dev-shm-usage'] });
    evidence.chromium = await browser.version();
    for(const [viewport, touch] of [[desktop,false],[mobile,true]]){
      const {context,page} = await startPage(browser,app,viewport,touch);
      const name = touch?'mobile':'desktop';
      await validateLayout(page,page.locator('#arenaLobby'),'Lobby '+name);
      await shot(page,'lobby-'+name);
      await validatePlay(page,touch);
      if(touch){
        for(const [view,id] of [['rating','arenaRating'],['profile','arenaProfile'],['collection','arenaCollection'],['shop','arenaShop']]){
          await page.locator('.arena-nav [data-view="'+view+'"]').click();
          const section=page.locator('#'+id);
          await section.waitFor();
          await validateLayout(page,section,view);
          await shot(page,view+'-mobile');
        }
        await page.locator('.arena-nav [data-view="lobby"]').click();
        await validateCase(page);
      }
      await context.close();
    }
    await validateCompactLayouts(browser, app);
    await validateOnline(browser, app);
    assert.deepEqual(evidence.errors,[]);
    evidence.success = true;
  } catch(error) {
    evidence.success=false;
    evidence.failure=error.message;
    throw error;
  } finally {
    await browser?.close();
    await app.close();
    await fs.writeFile(path.join(output,'browser-018.json'),JSON.stringify(evidence,null,2)+'\n');
  }
}

run().catch(e=>{ console.error(e);process.exitCode=1; });
