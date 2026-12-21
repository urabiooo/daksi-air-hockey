'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { productionEnvironment, startProduction, safeLog } = require('../scripts/start-production');
const { connectBot } = require('../scripts/connect-bot');
const { acquireBotLock } = require('../scripts/telegram-bot');
const token = '123456:production_test_not_a_real_token';
const goodReport = () => ({ bot: { state: 'ready' }, miniApp: { state: 'reachable', applicationReady: true,
  probes: { websocket: { state: 'unauthorized_expected' } } } });
const goodHealth = () => ({ service: 'LEURA', server: { ready: true }, bot_runtime: { ready: true }, dev_auth: false, payments: { enabled: false } });
const healthyFetch = async () => new Response(JSON.stringify(goodHealth()));
function directory(t) { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'leura-production-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; }
function environment(t) { return { BOT_TOKEN: token, PUBLIC_URL: 'https://leura.example', DATA_DIR: directory(t), PORT: '0' }; }
function mockChild() {
  const child = new EventEmitter(); child.stdout = new PassThrough(); child.stderr = new PassThrough();
  child.exitCode = null; child.signalCode = null; child.signals = [];
  child.kill = signal => { child.signals.push(signal); child.signalCode = signal; queueMicrotask(() => child.emit('exit', null, signal)); return true; };
  return child;
}

test('production uses Render URL and forces dev authentication and payments off', t => {
  const input = { ...environment(t), PUBLIC_URL: '', RENDER_EXTERNAL_URL: 'https://actual.onrender.com', ALLOW_DEV_AUTH: 'true' };
  const env = productionEnvironment(input);
  assert.equal(env.PUBLIC_URL, input.RENDER_EXTERNAL_URL); assert.equal(env.HOST, '0.0.0.0');
  assert.equal(env.ALLOW_DEV_AUTH, 'false'); assert.equal(env.ENABLE_REAL_PAYMENTS, 'false'); assert.equal(env.PAYMENTS_OWNER_APPROVED, 'false');
  assert.equal(env.DATA_FILE, path.join(input.DATA_DIR, 'leura.sqlite')); assert.equal(input.ALLOW_DEV_AUTH, 'true');
});

test('production fails closed on a missing token, missing Render disk, or enabled payment flags', t => {
  const env = environment(t);
  assert.throws(() => productionEnvironment({ ...env, BOT_TOKEN: '' }), /BOT_TOKEN/);
  assert.throws(() => productionEnvironment({ ...env, RENDER: 'true', DATA_DIR: '' }), /постоянном диске/);
  for (const key of ['ENABLE_REAL_PAYMENTS', 'ENABLE_PAYMENTS', 'PAYMENTS_OWNER_APPROVED']) {
    assert.throws(() => productionEnvironment({ ...env, [key]: 'true' }), /выключенными платежами/);
  }
  assert(!safeLog('upstream https://api.telegram.org/bot' + token + '/getMe', token).includes(token));
});

test('real production HTTP server keeps progress across a restart and denies dev login', async t => {
  const env = environment(t); let closed = false, child = mockChild();
  const options = { env, validateURL: async () => new URL(env.PUBLIC_URL), spawn: () => child, monitor: false, log: () => {} };
  let running = await startProduction(options); t.after(async () => { if (!closed) await running.close(); });
  const url = 'http://127.0.0.1:' + running.app.address().port;
  const health = await fetch(url + '/api/health').then(r => r.json());
  assert.equal(health.payments.enabled, false); assert.equal(health.dev_auth, false);
  assert.equal((await fetch(url + '/api/dev/session', { method: 'POST', body: '{}' })).status, 403);
  running.app.store.createUser({ id: 'tg_42', telegramId: '42', name: 'Saved player' });
  const { CATALOG } = require('../server/store');
  const item = CATALOG.find(item => item.price > 0 && item.price <= 600);
  running.app.store.purchase('tg_42', item.id, 'production-purchase-key');
  running.app.store.equip('tg_42', item.id, 'production-equip-key');
  const before = running.app.store.user('tg_42');
  assert.equal(before.balance,600-require('../server/club-economy').value(item)); assert(before.owned.includes(item.id));
  await running.close(); assert.deepEqual(child.signals, ['SIGTERM']);
  child = mockChild(); running = await startProduction(options);
  const after = running.app.store.user('tg_42');
  assert.equal(after.id, before.id); assert.equal(after.name, before.name); assert.equal(after.rating, before.rating); assert.equal(after.balance, before.balance);
  assert.deepEqual(after.owned, before.owned); assert.deepEqual(after.equipped, before.equipped);
  assert.equal(running.app.store.purchase('tg_42', item.id, 'production-purchase-key').user.balance, before.balance);
  await running.close(); closed = true;
});

test('bot failure remains visible independently while the game server stays up', async t => {
  const env = environment(t), child = mockChild(), logs = [];
  const running = await startProduction({ env, validateURL: async () => {}, spawn: () => child, monitor: false, log: line => logs.push(line) });
  t.after(() => running.close());
  child.emit('error', new Error('Rejected ' + token));
  const status = running.app.health();
  assert.equal(status.server.ready, true); assert.equal(status.bot_runtime.ready, false); assert.equal(status.bot_runtime.status, 'error');
  assert(!JSON.stringify(status).includes(token)); assert(!logs.join('').includes(token));
});

test('public diagnostics cannot overlap or write after shutdown', async t => {
  const env = environment(t), child = mockChild(); let finish, count = 0;
  const running = await startProduction({ env, validateURL: async () => {}, spawn: () => child, monitor: false, log: () => {},
    diagnose: () => { count++; return new Promise(resolve => { finish = resolve; }); } });
  const first = running.runDiagnostics(), second = running.runDiagnostics(); assert.equal(first, second); assert.equal(count, 1);
  await running.close(); finish(goodReport()); await first;
  assert(!fs.existsSync(path.join(env.DATA_DIR, 'diagnostics.json')));
});

test('Render instance replacement recovers a persisted bot lock despite a reused PID', t => {
  const dir = directory(t);
  const oldRelease = acquireBotLock(dir, 123, () => true, 'old-render-instance');
  const release = acquireBotLock(dir, 123, () => true, 'new-render-instance');
  assert.throws(() => acquireBotLock(dir, 123, () => true, 'new-render-instance'), /уже запущен/);
  oldRelease(); assert(fs.existsSync(path.join(dir, 'bot-123.lock'))); release();
});

test('managed local polling is not duplicated when the game server starts', async t => {
  let spawns = 0;
  const instance = await startProduction({ env: environment(t), validateURL: async () => {}, startBot: false, monitor: false, log: () => {}, spawn: () => { spawns++; throw new Error('Unexpected second polling process'); } });
  try { assert.equal(spawns, 0); assert.equal(instance.child, undefined); assert.equal(instance.app.health().server.ready, true); }
  finally { await instance.close(); }
});

function botMock() {
  const calls = [], state = { menu: { type: 'commands' }, commands: [{ command: 'existing', description: 'Existing feature' }] };
  return { calls, state, call: async (_, method, body) => {
    calls.push({ method, body });
    if (method === 'getMe') return { id: 123456, username: 'test_bot' };
    if (method === 'getWebhookInfo') return { url: '' };
    if (method === 'getChatMenuButton') return structuredClone(state.menu);
    if (method === 'getMyCommands') return structuredClone(state.commands);
    if (method === 'setMyCommands') state.commands = body.commands;
    if (method === 'setChatMenuButton') state.menu = body.menu_button;
    return true;
  } };
}

test('connecting bot requires actual public assets and WSS probe before any bot mutation', async t => {
  const env = environment(t), mock = botMock();
  for (const report of [{ bot: { state: 'ready' }, miniApp: { state: 'not_configured' } },
    { ...goodReport(), miniApp: { state: 'reachable', applicationReady: false } },
    { ...goodReport(), miniApp: { state: 'reachable', applicationReady: true, probes: {} } }]) {
    await assert.rejects(connectBot(env, { diagnose: async () => report, telegramCall: mock.call }), /не прошли проверку/);
  }
  assert.equal(mock.calls.length, 0);
});

test('existing webhook is preserved without bot menu changes', async t => {
  const env = environment(t), mock = botMock();
  await assert.rejects(connectBot(env, { diagnose: async () => goodReport(), fetch: healthyFetch, telegramCall: (_, method, body) =>
    method === 'getWebhookInfo' ? { url: 'https://existing.example/hook' } : mock.call(_, method, body) }), /есть webhook/);
  assert(!mock.calls.some(call => call.method.startsWith('set')));
});

test('verified connection preserves other commands and original menu across retries', async t => {
  const env = environment(t), mock = botMock(), dependencies = { diagnose: async () => goodReport(), fetch: healthyFetch, telegramCall: mock.call };
  const first = await connectBot(env, dependencies); const second = await connectBot(env, dependencies);
  assert.equal(first.menuConfirmed, true); assert.equal(second.deviceVerified, false);
  assert.equal(mock.state.commands.filter(item => item.command === 'start').length, 1);
  assert(mock.state.commands.some(item => item.command === 'existing'));
  const launch=new URL(mock.state.menu.web_app.url);assert.equal(launch.origin,'https://leura.example');assert.equal(launch.searchParams.get('leura'),'lobby');assert.equal(launch.searchParams.get('launch'),'telegram');assert.equal(launch.searchParams.get('v'),require('../package.json').version);
  const backup = JSON.parse(fs.readFileSync(path.join(env.DATA_DIR, 'bot-menu-before-123456.json'), 'utf8'));
  assert.equal(backup.menu.type, 'commands'); assert.equal(backup.commands.length, 1);
  assert(!JSON.stringify(backup).includes(token));
});

test('public bot readiness and disabled payments must be verified before changing the menu', async t => {
  const env = environment(t), mock = botMock();
  for (const health of [{ ...goodHealth(), bot_runtime: { ready: false } }, { ...goodHealth(), dev_auth: true },
    { ...goodHealth(), payments: { enabled: true } }]) {
    await assert.rejects(connectBot(env, { diagnose: async () => goodReport(), telegramCall: mock.call,
      fetch: async () => new Response(JSON.stringify(health)) }), /Меню не изменено/);
  }
  assert.equal(mock.calls.length, 0);
});
