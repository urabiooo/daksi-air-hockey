'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const http = require('node:http');
const { createHash } = require('node:crypto');
const { main, botMenu, createUpdateProcessor } = require('../scripts/telegram-bot');
const { startLocalTelegram } = require('../scripts/start-telegram-local');
const { parkBotMenu } = require('../scripts/connect-bot');
const token = '123456:synthetic_independent_bot_fixture';
const cleanup = new WeakMap();
function cleanupFor(t) {
  if (!cleanup.has(t)) {
    const entry = { tasks: [], paths: [] }; cleanup.set(t, entry);
    t.after(async () => { for (const task of entry.tasks.reverse()) await task(); for (const p of entry.paths) fs.rmSync(p, { recursive: true, force: true }); });
  }
  return cleanup.get(t);
}
function dispose(t, fn) { cleanupFor(t).tasks.push(fn); }
function temp(t) { const p = fs.mkdtempSync(path.join(os.tmpdir(), 'leura-independent-')); cleanupFor(t).paths.push(p); return p; }
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(condition) { const end = Date.now() + 2500; while (!condition()) { if (Date.now() > end) throw new Error('Expected state did not arrive'); await wait(5); } }
function apiFixture() {
  const requests = [], queued = []; let poll;
  const push = value => { if (poll) { const current = poll; poll = null; current(value); } else queued.push(value); };
  return { requests, push, call: async (method, body = {}, config = {}) => {
    requests.push({ method, body: structuredClone(body) });
    if (method === 'getMe') return { id: 123456, username: 'synthetic_leura_bot' };
    if (method === 'getWebhookInfo') return { url: '' };
    if (method === 'getChatMenuButton') return { type: 'commands' };
    if (method === 'getMyCommands') return [];
    if (method !== 'getUpdates') return true;
    if (queued.length) { const next = queued.shift(); if (next instanceof Error) throw next; return next; }
    if (body.timeout === 0) return [];
    return new Promise((resolve, reject) => {
      const done = value => { config.signal?.removeEventListener('abort', abort); poll = null; value instanceof Error ? reject(value) : resolve(value); };
      const abort = () => done(new Error('Polling aborted'));
      poll = done; config.signal?.addEventListener('abort', abort, { once: true }); if (config.signal?.aborted) abort();
    });
  } };
}
function startUpdate(id = 1) { return { update_id: id, message: { chat: { id: 42, type: 'private' }, text: '/start' } }; }
function fixture(t, overrides = {}) {
  const root = temp(t), api = apiFixture(), events = [], never = new Promise(() => {});
  fs.writeFileSync(path.join(root, '.env'), 'BOT_TOKEN=' + token + '\nPUBLIC_URL=\n');
  const running = { app: { health: () => ({ bot_runtime: { ready: true } }) }, botFailure: never,
    runDiagnostics: async () => ({ bot: { state: 'ready' }, miniApp: { state: 'reachable', applicationReady: true, probes: { websocket: { state: 'unauthorized_expected' } } } }),
    close: async () => { events.push('server-stop'); } };
  const options = { root, env: { BOT_TOKEN: token, PORT: '0' }, log: () => {}, retryDelay: 60000,
    telegramCall: (_token, method, body) => api.call(method, body),
    runBot: args => main({ ...args, call: api.call }),
    parkBotMenu: async () => { events.push('park-menu'); },
    reservePort: async () => ({ port: 18787, close: async () => { events.push('release-port'); } }),
    ensureBinary: async () => { events.push('find-ssh'); return {}; },
    startTunnel: (_binary, _target, opts) => {
      assert.equal(opts.provider, 'serveo');
      return { url: Promise.resolve('https://leura-test.serveousercontent.com'), exited: never, browserReviewRequired: true, stop: async () => events.push('tunnel-stop') };
    },
    startProduction: async args => { assert.equal(args.startBot, false); events.push('server-start'); return running; },
    connectBot: async () => { events.push('publish-menu'); }, ...overrides };
  return { root, api, events, running, options };
}

test('pending bot menu never links to stale or unverified game URLs', () => {
  const pending = botMenu(null);
  assert.match(pending.text, /Бот на связи/);
  assert.equal(pending.reply_markup.inline_keyboard[0][0].callback_data, 'leura_status');
  assert(!JSON.stringify(pending).includes('web_app'));
  const ready = botMenu('https://leura-test.serveousercontent.com', 'start', { browserReviewRequired: true });
  assert.match(ready.text, /предупреждение/); assert(ready.reply_markup.inline_keyboard[0][0].web_app);
});

test('real polling loop starts with no public URL and replies to /start', async t => {
  const directory = temp(t), api = apiFixture(), stop = new AbortController(); let ready = false;
  const task = main({ env: { BOT_TOKEN: token, DATA_DIR: directory }, signal: stop.signal, log: () => {}, call: api.call, getConnection: () => ({ url: null }), onReady: () => { ready = true; } });
  dispose(t, async () => { stop.abort(); await task; });
  await until(() => ready); api.push([startUpdate()]);
  await until(() => api.requests.some(x => x.method === 'sendMessage'));
  const reply = api.requests.find(x => x.method === 'sendMessage').body;
  assert.equal(reply.chat_id, 42); assert.match(reply.text, /Бот на связи/); assert(!JSON.stringify(reply).includes('web_app'));
  assert.equal(api.requests.find(x => x.method === 'getUpdates').body.timeout, 0);
  assert(api.requests.find(x => x.method === 'getUpdates').body.allowed_updates.includes('callback_query'));
});

test('standalone bot mode also works without PUBLIC_URL or HTTPS validation', async t => {
  const directory = temp(t), api = apiFixture(), stop = new AbortController(); let ready = false, validation = 0;
  const task = main({ env: { BOT_TOKEN: token, DATA_DIR: directory }, signal: stop.signal, log: () => {}, call: api.call,
    validateURL: async () => { validation++; throw new Error('URL must not be required'); }, onReady: () => { ready = true; } });
  dispose(t, async () => { stop.abort(); await task; });
  await until(() => ready); assert.equal(validation, 0); api.push([startUpdate()]);
  await until(() => api.requests.some(x => x.method === 'sendMessage'));
  assert(!JSON.stringify(api.requests.find(x => x.method === 'sendMessage').body).includes('web_app'));
});

test('production bot status fingerprints the exact configured URL without adding a slash', async t => {
  const directory = temp(t), api = apiFixture(), stop = new AbortController(); let ready = false;
  const publicURL = 'https://synthetic.example';
  const task = main({ env: { BOT_TOKEN: token, DATA_DIR: directory, PUBLIC_URL: publicURL }, signal: stop.signal, log: () => {}, call: api.call,
    validateURL: async value => new URL(value), onReady: () => { ready = true; } });
  dispose(t, async () => { stop.abort(); await task; });
  await until(() => ready);
  const runtime = JSON.parse(fs.readFileSync(path.join(directory, 'bot-runtime.json')));
  assert.equal(runtime.configFingerprint, createHash('sha256').update(token + '\0' + publicURL).digest('hex'));
});

test('temporary Telegram connection errors are reported as retrying and then recover', async t => {
  const directory = temp(t), api = apiFixture(), stop = new AbortController(), states = []; let ready = false;
  const task = main({ env: { BOT_TOKEN: token, DATA_DIR: directory }, signal: stop.signal, log: () => {}, call: api.call,
    onStatus: value => states.push(value.state), onReady: () => { ready = true; } });
  dispose(t, async () => { stop.abort(); await task; });
  await until(() => ready); api.push(Object.assign(new Error('Temporary API network error'), { retryAfter: .02 }));
  await until(() => states.includes('retrying')); api.push([]);
  await until(() => states.at(-1) === 'polling');
  assert.deepEqual(states.slice(0, 4), ['starting', 'polling', 'retrying', 'polling']);
});

test('status button switches to the verified current URL without restarting the bot', async () => {
  const calls = [], checkpoint = { offset: 0, handled: [] }; let connection = { url: null };
  const process = createUpdateProcessor({ botId: 123456, username: 'synthetic_leura_bot', getConnection: () => connection,
    checkpoint, persist: () => {}, call: async (method, body) => calls.push({ method, body }) });
  const old = botMenu(null);
  connection = { url: 'https://current.serveousercontent.com', browserReviewRequired: true };
  const callback = { update_id: 2, callback_query: { id: 'query', data: 'leura_status', from: { id: 42 }, message: { chat: { id: 42, type: 'private' }, message_id: 7, ...old } } };
  await process(callback); await process(callback);
  assert.deepEqual(calls.map(x => x.method), ['answerCallbackQuery', 'editMessageText']);
  assert(calls[1].body.reply_markup.inline_keyboard[0][0].web_app.url.startsWith(connection.url));
});

test('expired status callback does not trap polling on the same update', async () => {
  const checkpoint = { offset: 0, handled: [] }, pending = botMenu(null);
  const handle = createUpdateProcessor({ botId: 1, getConnection: () => ({ url: null }), checkpoint, persist() {},
    call: async method => { if (method === 'answerCallbackQuery') throw Object.assign(new Error('query is too old'), { telegramCode: 400 }); } });
  await handle({ update_id: 5, callback_query: { id: 'old', data: 'leura_status', from: { id: 42 }, message: { chat: { id: 42, type: 'private' }, ...pending } } });
  assert.equal(checkpoint.offset, 6);
});

test('tunnel failure preserves working polling and the bot answers after the failure', async t => {
  const d = fixture(t, { ensureBinary: async () => { throw Object.assign(new Error('SSH connection timed out'), { code: 'SSH_CONNECTION' }); } });
  const instance = await startLocalTelegram(d.options); dispose(t, () => instance.close());
  assert.equal(instance.publicURL, null); assert(!d.events.includes('server-start')); assert(!d.events.includes('publish-menu'));
  const state = JSON.parse(fs.readFileSync(path.join(d.root, 'data/local-telegram.json')));
  assert.equal(state.botReady, true); assert.equal(state.httpsReady, false); assert.equal(state.code, 'SSH_CONNECTION');
  d.api.push([startUpdate(1)]); await until(() => d.api.requests.some(x => x.method === 'sendMessage'));
  assert.match(d.api.requests.find(x => x.method === 'sendMessage').body.text, /Игра пока недоступна/);
  await instance.close();
  assert.equal(fs.existsSync(path.join(d.root, 'data/bot-123456.lock')), false);
});

test('automatic retry connects the game without creating another polling process', async t => {
  let attempts = 0, botStarts = 0;
  const d = fixture(t, { retryDelay: 10, ensureBinary: async () => { if (++attempts === 1) throw new Error('temporary tunnel failure'); return {}; } });
  d.options.runBot = args => { botStarts++; return main({ ...args, call: d.api.call }); };
  const instance = await startLocalTelegram(d.options); dispose(t, () => instance.close());
  await until(() => instance.publicURL !== null);
  assert.equal(botStarts, 1); assert.equal(attempts, 2); assert.equal(d.events.filter(x => x === 'publish-menu').length, 1);
  d.api.push([startUpdate()]); await until(() => d.api.requests.some(x => x.method === 'sendMessage'));
  const body = d.api.requests.find(x => x.method === 'sendMessage').body;
  assert(body.reply_markup.inline_keyboard[0][0].web_app.url.startsWith(instance.publicURL));
  assert.match(body.text, /предупреждение/);
});

test('failed public checks keep polling up and never publish the game button', async t => {
  const d = fixture(t, { readinessTimeout: 6, delay: () => wait(8) });
  d.running.runDiagnostics = async () => ({ bot: { state: 'ready' }, miniApp: { state: 'error', reason: 'public TLS unavailable' } });
  const instance = await startLocalTelegram(d.options); dispose(t, () => instance.close());
  assert.equal(instance.publicURL, null); assert(!d.events.includes('publish-menu')); assert(d.events.includes('server-stop'));
  const state = JSON.parse(fs.readFileSync(path.join(d.root, 'data/local-telegram.json'))); assert.equal(state.botReady, true); assert.equal(state.httpsReady, false);
});

test('shutdown cancels pending polling, retries, game and tunnel', async t => {
  const d = fixture(t); const instance = await startLocalTelegram(d.options);
  const start = Date.now(); await instance.close(); await instance.close();
  assert(Date.now() - start < 1000);
  assert.equal(d.events.filter(x => x === 'server-stop').length, 1); assert.equal(d.events.filter(x => x === 'tunnel-stop').length, 1);
  const calls = d.api.requests.length; await wait(20); assert.equal(d.api.requests.length, calls);
  assert.equal(JSON.parse(fs.readFileSync(path.join(d.root, 'data/local-telegram.json'))).botReady, false);
});

test('an existing webhook prevents polling and all menu mutations', async t => {
  const d = fixture(t); let started = false;
  d.options.telegramCall = async (_, method) => method === 'getMe' ? { id: 123456 } : { url: 'https://existing.example' };
  d.options.runBot = () => { started = true; };
  await assert.rejects(startLocalTelegram(d.options), /webhook/); assert.equal(started, false); assert.deepEqual(d.events, []);
});

test('a fatal polling conflict is surfaced and stops the connection loop', async t => {
  const d = fixture(t); const instance = await startLocalTelegram(d.options);
  d.api.push(Object.assign(new Error('Conflict'), { telegramCode: 409 }));
  await assert.rejects(instance.failure, /Другой процесс/); await instance.close();
  assert.equal(d.events.filter(x => x === 'server-stop').length, 1);
});

test('parking a stale bot menu preserves its original value and existing commands', async t => {
  const directory = temp(t), calls = [], original = { type: 'web_app', text: 'LEURA', web_app: { url: 'https://old.example' } };
  let menu = structuredClone(original);
  const call = async (_, method, body) => { calls.push(method); if (method === 'getChatMenuButton') return menu; if (method === 'getMyCommands') return [{ command: 'custom', description: 'Keep' }]; if (method === 'setChatMenuButton') menu = body.menu_button; };
  await parkBotMenu({ BOT_TOKEN: token, DATA_DIR: directory }, 123456, { telegramCall: call });
  await parkBotMenu({ BOT_TOKEN: token, DATA_DIR: directory }, 123456, { telegramCall: call });
  const saved = JSON.parse(fs.readFileSync(path.join(directory, 'bot-menu-before-123456.json')));
  assert.deepEqual(saved.menu, original); assert.equal(saved.commands[0].command, 'custom');
  assert.equal(menu.type, 'commands'); assert.equal(calls.filter(x => x === 'setChatMenuButton').length, 1); assert(!calls.includes('setMyCommands'));
});

test('the production Bot API request code sends /start reply through a local HTTP fixture and cancels long polling', async t => {
  const directory = temp(t), requests = [], replies = []; let polls = 0;
  const server = http.createServer(async (request, response) => {
    let raw = ''; for await (const chunk of request) raw += chunk;
    const method = request.url.slice(1), body = JSON.parse(raw || '{}'); requests.push({ method, body });
    let result;
    if (method === 'getMe') result = { id: 123456, username: 'local_http_qa_bot' };
    else if (method === 'getWebhookInfo') result = { url: '' };
    else if (method === 'getUpdates') { if (++polls === 1) result = [startUpdate()]; else return; }
    else if (method === 'sendMessage') { replies.push(body); result = { message_id: 7 }; }
    else result = true;
    response.writeHead(200, { 'content-type': 'application/json' }); response.end(JSON.stringify({ ok: true, result }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const originalFetch = global.fetch, endpoint = 'http://127.0.0.1:' + server.address().port;
  global.fetch = (url, options) => originalFetch(endpoint + '/' + new URL(url).pathname.split('/').at(-1), options);
  const stop = new AbortController();
  const task = main({ env: { BOT_TOKEN: token, DATA_DIR: directory }, signal: stop.signal, getConnection: () => ({ url: null }), log: () => {} });
  dispose(t, async () => { stop.abort(); await task; global.fetch = originalFetch; server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  await until(() => replies.length === 1 && polls === 2);
  assert.match(replies[0].text, /Бот на связи/); assert(!JSON.stringify(replies[0]).includes('web_app'));
  assert.equal(requests.find(x => x.method === 'getUpdates').body.timeout, 0);
  const before = Date.now(); stop.abort(); await task; assert(Date.now() - before < 1000);
  assert.equal(JSON.parse(fs.readFileSync(path.join(directory, 'bot-runtime.json'))).state, 'stopped');
});

test('losing a ready tunnel withdraws its link while polling survives and a new URL is verified', async t => {
  let disconnect, attempt = 0, botStarts = 0;
  const d = fixture(t, { retryDelay: 80, startTunnel: () => {
    const first = ++attempt === 1;
    return { url: Promise.resolve(first ? 'https://first.serveousercontent.com' : 'https://second.serveousercontent.com'),
      exited: first ? new Promise(resolve => { disconnect = resolve; }) : new Promise(() => {}), stop: async () => {}, browserReviewRequired: true };
  } });
  d.options.runBot = args => { botStarts++; return main({ ...args, call: d.api.call }); };
  const instance = await startLocalTelegram(d.options); dispose(t, () => instance.close());
  assert.equal(instance.publicURL, 'https://first.serveousercontent.com');
  disconnect(new Error('Tunnel disconnected')); await until(() => instance.publicURL === null);
  d.api.push([startUpdate()]); await until(() => d.api.requests.some(x => x.method === 'sendMessage'));
  assert(!JSON.stringify(d.api.requests.find(x => x.method === 'sendMessage').body).includes('web_app'));
  await until(() => instance.publicURL === 'https://second.serveousercontent.com');
  assert.equal(botStarts, 1); assert.equal(d.events.filter(x => x === 'publish-menu').length, 2);
});

test('after SSH authentication refusal the launcher publishes the checked backup URL', async t => {
  const providers = [];
  const d = fixture(t, { startTunnel(_binary, _target, opts) {
    providers.push(opts.provider);
    const url = opts.provider === 'serveo'
      ? Promise.reject(Object.assign(new Error('authentication refused'), { code: 'SSH_AUTH' }))
      : Promise.resolve('https://backup.lhr.life');
    return { url, exited: new Promise(() => {}), stop: async () => {} };
  } });
  const app = await startLocalTelegram(d.options);
  try {
    assert.deepEqual(providers, ['serveo', 'localhost']);
    assert.equal(app.publicURL, 'https://backup.lhr.life');
    assert.equal(JSON.parse(fs.readFileSync(path.join(d.root, 'data/local-telegram.json'))).tunnelProvider, 'localhost');
  } finally { await app.close(); }
});
