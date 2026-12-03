'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { diagnose, limitedBody } = require('../scripts/diagnose');
const { validateConfig } = require('../scripts/setup-telegram');
const { loadCheckpoint, atomicJSON, acquireBotLock, createUpdateProcessor } = require('../scripts/telegram-bot');

const env = { BOT_TOKEN: '123456:unit_test_token_do_not_use', PUBLIC_URL: 'https://leura.example', ALLOW_DEV_AUTH: 'false' };
const wasm = Buffer.from([0,97,115,109,1,0,0,0]);
const html = '<!DOCTYPE html><title>LEURA test</title><link rel="stylesheet" href="style.css"><canvas id="gameCanvas"></canvas><script src="js/game.js"></script><script src="js/bootstrap.js"></script>';
function mockDependencies(overrides = {}) {
  const calls = [];
  return {
    calls,
    lookup: async () => [{ address: '93.184.216.34', family: 4 }],
    telegramCallImpl: async (_token, method) => { assert.equal(method, 'getMe'); return { id: 123456, username: 'LEURA_TEST' }; },
    webSocketProbe: async () => ({ state: 'unauthorized_expected', status: 401, authenticated: false, upgradeVerified: false }),
    fetchImpl: async (url, options) => {
      calls.push(url.pathname); assert.equal(options.redirect, 'error');
      if (url.pathname === '/api/health') return new Response(JSON.stringify({ service: 'LEURA', ok: true }), { headers: { 'content-type': 'application/json' } });
      if (url.pathname === '/') return new Response(html, { headers: { 'content-type': 'text/html' } });
      if (url.pathname === '/style.css') return new Response('body { color: white; }', { headers: { 'content-type': 'text/css' } });
      if (url.pathname === '/engine.wasm') return new Response(wasm, { headers: { 'content-type': 'application/wasm' } });
      if (url.pathname.startsWith('/js/')) return new Response('"use strict"; window.LEURA = true;', { headers: { 'content-type': 'text/javascript' } });
      throw new Error(`Unexpected mock request ${url.pathname}`);
    },
    ...overrides
  };
}

test('Offline setup does not access network or leak secrets', () => {
  const result = validateConfig({ ...env, TELEGRAM_WEBHOOK_SECRET: 'private_webhook_secret_must_stay_hidden' });
  assert.equal(result.mode, 'offline'); assert.equal(result.networkChecked, false);
  assert.equal(result.status, 'ready_for_network_check');
  const json = JSON.stringify(result);
  assert(!json.includes(env.BOT_TOKEN)); assert(!json.includes('private_webhook_secret'));
  assert.equal(validateConfig({}).status, 'incomplete');
});

test('Offline setup flags insecure/malformed/local public URL and missing payment approval', () => {
  for (const PUBLIC_URL of ['http://example.com', 'https://127.0.0.1', 'https://[::1]', 'https://localhost', 'https://server', 'https://u:secret@example.com', 'https://example.com?token=x']) assert.equal(validateConfig({ ...env, PUBLIC_URL }).publicUrl.formatValid, false);
  const result = validateConfig({ ...env, ENABLE_REAL_PAYMENTS: 'true', PAYMENTS_OWNER_APPROVED: 'false' });
  assert.equal(result.payments.enabledByConfig, false); assert(result.problems.length >= 2);
});

test('Diagnostics validates active JS engine and referenced CSS without requiring obsolete WASM or claiming device/WSS verification', async () => {
  const dependencies = mockDependencies(); const result = await diagnose(env, dependencies);
  assert.equal(result.bot.state, 'ready'); assert.equal(result.bot.pollingVerified, false);
  assert.equal(result.miniApp.state, 'reachable'); assert.equal(result.miniApp.applicationReady, true);
  assert.equal(result.miniApp.probes.javascript.items.length, 2); assert.equal(result.miniApp.probes.stylesheets.items.length, 1); assert.equal(result.miniApp.probes.wasm.state, 'not_required');
  assert.equal(result.miniApp.probes.websocket.upgradeVerified, false); assert.equal(result.device.state, 'not_tested');
  assert.equal(result.configFingerprint, createHash('sha256').update(env.BOT_TOKEN + '\0' + env.PUBLIC_URL).digest('hex'));
  assert(dependencies.calls.includes('/js/game.js')); assert(dependencies.calls.includes('/style.css')); assert(!dependencies.calls.includes('/engine.wasm'));
});

test('Legacy WASM is probed only when loaded HTML or JavaScript references it', async () => {
  const good = mockDependencies();
  const result = await diagnose(env, mockDependencies({ fetchImpl: (url, options) => url.pathname === '/js/bootstrap.js' ? Promise.resolve(new Response("fetch('engine.wasm');", { headers: { 'content-type': 'text/javascript' } })) : good.fetchImpl(url, options) }));
  assert.equal(result.miniApp.applicationReady, true); assert.equal(result.miniApp.probes.wasm.required, true); assert.equal(result.miniApp.probes.wasm.items[0].bytes, 8); assert(good.calls.includes('/engine.wasm'));
});

test('Missing referenced CSS prevents application readiness even with healthy API and scripts', async () => {
  const good = mockDependencies();
  const result = await diagnose(env, mockDependencies({ fetchImpl: (url, options) => url.pathname === '/style.css' ? Promise.resolve(new Response('missing', { status: 404 })) : good.fetchImpl(url, options) }));
  assert.equal(result.miniApp.state, 'reachable'); assert.equal(result.miniApp.applicationReady, false); assert.equal(result.miniApp.probes.stylesheets.state, 'error');
});

test('Healthy API with missing JavaScript stays HTTP reachable but is not application ready', async () => {
  const good = mockDependencies();
  const result = await diagnose(env, mockDependencies({ fetchImpl: (url, options) => url.pathname === '/js/game.js' ? Promise.resolve(new Response('not found', { status: 404 })) : good.fetchImpl(url, options) }));
  assert.equal(result.miniApp.state, 'reachable'); assert.equal(result.miniApp.applicationReady, false);
  assert.equal(result.miniApp.probes.javascript.state, 'error');
});

test('HTML fallback masquerading as JS and corrupt WASM are diagnosed', async () => {
  const good = mockDependencies();
  const result = await diagnose(env, mockDependencies({ fetchImpl: (url, options) => url.pathname === '/js/game.js' ? Promise.resolve(new Response('<html>proxy</html>', { headers: { 'content-type': 'text/html' } })) : url.pathname === '/js/bootstrap.js' ? Promise.resolve(new Response("fetch('engine.wasm');", { headers: { 'content-type': 'text/javascript' } })) : url.pathname === '/engine.wasm' ? Promise.resolve(new Response('bad wasm', { headers: { 'content-type': 'application/wasm' } })) : good.fetchImpl(url, options) }));
  assert.equal(result.miniApp.probes.javascript.state, 'error'); assert.equal(result.miniApp.probes.wasm.state, 'error'); assert.equal(result.miniApp.applicationReady, false);
});

test('Bot failure is independent from working public application', async () => {
  const result = await diagnose(env, mockDependencies({ telegramCallImpl: async () => { throw new Error('Bot API unreachable'); } }));
  assert.equal(result.bot.state, 'error'); assert.equal(result.miniApp.state, 'reachable'); assert.equal(result.miniApp.applicationReady, true);
});

test('Public API failure does not change independent bot success', async () => {
  const good = mockDependencies();
  const result = await diagnose(env, mockDependencies({ fetchImpl: (url, options) => url.pathname === '/api/health' ? Promise.resolve(new Response('proxy', { status: 502 })) : good.fetchImpl(url, options) }));
  assert.equal(result.bot.state, 'ready'); assert.equal(result.miniApp.state, 'error'); assert.equal(result.miniApp.probes.index.state, 'ready');
});

test('Invalid public DNS stops every HTTP/WebSocket probe', async () => {
  const fail = async () => { throw new Error('Must not contact network'); };
  const result = await diagnose({ PUBLIC_URL: env.PUBLIC_URL }, { lookup: async () => [{ address: '127.0.0.1' }], fetchImpl: fail, webSocketProbe: fail, telegramCallImpl: fail });
  assert.equal(result.bot.state, 'not_configured'); assert.equal(result.miniApp.state, 'error'); assert.match(result.miniApp.reason, /локальную сеть/);
});

test('Diagnostics never follows external script sources from HTML', async () => {
  const good = mockDependencies(); let externalRequested = false;
  const result = await diagnose(env, mockDependencies({ fetchImpl: (url, options) => {
    if (url.origin !== env.PUBLIC_URL) externalRequested = true;
    if (url.pathname === '/') return Promise.resolve(new Response(html + '<script src="https://untrusted.example/steal.js"></script>', { headers: { 'content-type': 'text/html' } }));
    return good.fetchImpl(url, options);
  } }));
  assert.equal(externalRequested, false); assert.equal(result.miniApp.probes.javascript.externalScriptsSkipped, 1);
});

test('Resource limit blocks oversized response bodies', async () => {
  await assert.rejects(limitedBody(new Response('123456'), 5), /лимит/);
  await assert.rejects(limitedBody(new Response('x', { headers: { 'content-length': '100' } }), 5), /лимит/);
});

test('Current packaged 0.10 page resolves its actual local JS and CSS and has no mandatory WASM request', async () => {
  const publicRoot = path.resolve(__dirname, '../public');
  const dependencies = mockDependencies({ fetchImpl: async url => {
    if (url.pathname === '/api/health') return new Response(JSON.stringify({ service: 'LEURA', ok: true }), { headers: { 'content-type': 'application/json' } });
    const file = path.resolve(publicRoot, '.' + (url.pathname === '/' ? '/index.html' : url.pathname));
    assert(file.startsWith(publicRoot + path.sep));
    const type = file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : file.endsWith('.js') ? 'text/javascript' : 'application/wasm';
    try { return new Response(fs.readFileSync(file), { headers: { 'content-type': type } }); }
    catch { return new Response('missing', { status: 404 }); }
  } });
  const result = await diagnose({ PUBLIC_URL: env.PUBLIC_URL }, dependencies);
  assert.equal(result.miniApp.applicationReady, true, JSON.stringify(result.miniApp.probes));
  assert.equal(result.miniApp.probes.wasm.state, 'not_required');
  assert(result.miniApp.probes.javascript.items.some(item => item.path === '/js/physics.js'));
  assert(result.miniApp.probes.stylesheets.items.length > 0);
});

function temp(t) { const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'leura-telegram-')); t.after(() => fs.rmSync(directory, { recursive: true, force: true })); return directory; }
test('Bot offsets are isolated by verified bot identity and ignore unbound legacy checkpoint', t => {
  const dir = temp(t);
  fs.writeFileSync(path.join(dir, 'bot-offset.json'), JSON.stringify({ offset: 999999 }));
  const first = loadCheckpoint(dir, 123); assert.equal(first.checkpoint.offset, 0);
  atomicJSON(first.file, { version: 2, botId: '123', offset: 100, handled: [99] });
  assert.equal(loadCheckpoint(dir, 123).checkpoint.offset, 100);
  assert.equal(loadCheckpoint(dir, 456).checkpoint.offset, 0);
  assert.throws(() => loadCheckpoint(dir, '../wrong'));
});

test('Local bot process lock prevents concurrent polling and recovers a stale lock', t => {
  const dir = temp(t); const release = acquireBotLock(dir, 123);
  assert.throws(() => acquireBotLock(dir, 123), /уже запущен/);
  release(); const releaseAgain = acquireBotLock(dir, 123); releaseAgain();
  fs.writeFileSync(path.join(dir, 'bot-123.lock'), JSON.stringify({ pid: 99999999, nonce: 'old' }));
  acquireBotLock(dir, 123, () => false)();
});

test('Repeated delivered /start update sends once and persists offset', async () => {
  const checkpoint = { version: 2, botId: '123', offset: 0, handled: [] }, calls = [], saved = [];
  const processUpdate = createUpdateProcessor({ botId: 123, username: 'leura', url: new URL(env.PUBLIC_URL), checkpoint, persist: value => saved.push(structuredClone(value)), call: async (method, body) => calls.push({ method, body }) });
  const update = { update_id: 42, message: { chat: { id: 7, type: 'private' }, text: '/start' } };
  assert.equal((await processUpdate(update)).replied, true); assert.equal((await processUpdate(update)).skipped, true);
  assert.equal(calls.length, 1); assert.equal(saved[0].offset, 43); assert.equal(checkpoint.offset, 43);
  const u=new URL(calls[0].body.reply_markup.inline_keyboard[0][0].web_app.url);assert.equal(u.origin,env.PUBLIC_URL);assert.equal(u.searchParams.get('leura'),'lobby');assert.equal(u.searchParams.get('launch'),'telegram');assert.equal(u.searchParams.get('v'),require('../package.json').version);
});

test('Polling neither handles another bot command nor acknowledges payments', async () => {
  const checkpoint = { version: 2, botId: '123', offset: 0, handled: [] }, calls = [];
  const processUpdate = createUpdateProcessor({ botId: 123, username: 'leura', url: new URL(env.PUBLIC_URL), checkpoint, persist: () => {}, call: async (...args) => calls.push(args) });
  await processUpdate({ update_id: 1, message: { chat: { id: 7, type: 'private' }, text: '/start@otherbot' } });
  assert.equal(calls.length, 0);
  await assert.rejects(processUpdate({ update_id: 2, message: { successful_payment: {} } }), error => error.fatal === true);
  assert.equal(checkpoint.offset, 2);
});

test('Checkpoint persistence failure stops processing without advancing in-memory acknowledgement', async () => {
  const checkpoint = { version: 2, botId: '123', offset: 0, handled: [] };
  const processUpdate = createUpdateProcessor({ botId: 123, username: 'leura', url: new URL(env.PUBLIC_URL), checkpoint, persist: () => { throw new Error('Disk full'); }, call: async () => {} });
  await assert.rejects(processUpdate({ update_id: 1, message: { text: 'ignored' } }), error => error.fatal === true);
  assert.equal(checkpoint.offset, 0);
});
