'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseEnv } = require('node:util');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { createHash } = require('node:crypto');
const { sha256, inspectInstalledBinary, ensureCloudflared, tunnelAddress, startTunnel, UNDER_REVIEW_SHA256 } = require('../scripts/free-tunnel');
const { startGameConnection: startLocalTelegram, reservePort, savePublicURL } = require('../scripts/start-telegram-local');
const { botCommand } = require('../scripts/telegram-bot');
const token = '123456:fake_local_launch_token_only';
function temp(t) { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'leura-local-')); t.after(() => fs.rmSync(root, { recursive: true, force: true })); return root; }
function report() { return { bot: { state: 'ready' }, miniApp: { state: 'reachable', applicationReady: true, probes: { websocket: { state: 'unauthorized_expected' } } } }; }
function dependencies(t) {
  const root = temp(t), events = [], log = [], never = new Promise(() => {});
  fs.writeFileSync(path.join(root, '.env'), '# keep settings\nBOT_TOKEN=' + token + '\nADMIN_TELEGRAM_IDS=42\nPUBLIC_URL=\n');
  const running = { app: { health: () => ({ bot_runtime: { ready: true } }) }, runDiagnostics: async () => { events.push('probe'); return report(); },
    botFailure: never, close: async () => { events.push('server-stop'); } };
  const tunnel = { url: Promise.resolve('https://leura-test.lhr.life'), exited: never, stop: async () => { events.push('tunnel-stop'); } };
  return { root, events, log, running, tunnel, options: {
    root, env: { BOT_TOKEN: token, PORT: '0', ALLOW_DEV_AUTH: 'true' }, log: text => log.push(text),
    telegramCall: async (_, method) => { events.push(method); return method === 'getMe' ? { id: 123456, username: 'local_test_bot' } : { url: '' }; },
    reservePort: async () => ({ port: 18787, close: async () => { events.push('release-port'); } }),
    ensureBinary: async () => { events.push('binary'); return { ssh: '/fake/ssh', keyscan: '/fake/ssh-keyscan' }; },
    startTunnel: () => { events.push('tunnel-start'); return tunnel; },
    startProduction: async ({ env }) => { events.push('server-start'); assert.equal(env.HOST, '127.0.0.1'); assert.equal(env.ALLOW_DEV_AUTH, 'false'); assert.equal(env.ENABLE_REAL_PAYMENTS, 'false'); return running; },
    connectBot: async () => { events.push('connect-menu'); }
  } };
}

test('temporary address parser rejects non-TLS, false suffixes and arbitrary hosts', () => {
  assert.equal(tunnelAddress('INF | https://one-two-three.trycloudflare.com |'), 'https://one-two-three.trycloudflare.com');
  for (const text of ['http://x-y.trycloudflare.com', 'https://example.com', 'https://x-y.trycloudflare.com.evil.test', 'https://x-y.trycloudflare.com:8443', 'Post "https://api.trycloudflare.com/tunnel": DNS failed']) assert.equal(tunnelAddress(text), null);
});

test('older game commands still open the matching LEURA sections', () => {
  for (const [alias, expected] of Object.entries({ app: 'start', menu: 'start', hockey: 'play', aero: 'play', leaders: 'rank', prizes: 'rank', vault: 'profile' })) {
    assert.equal(botCommand({ chat: { type: 'private' }, text: '/' + alias }, 'own_bot'), expected);
    assert.equal(botCommand({ chat: { type: 'private' }, text: '/' + alias + '@different_bot' }, 'own_bot'), '');
  }
});

test('missing HTTPS dependency never downloads a binary or executes a command', async t => {
  const root = temp(t); let downloads = 0;
  await assert.rejects(ensureCloudflared({ root, env: { PATH: '' }, fetch: async () => { downloads++; throw new Error('Unexpected network'); } }), /автозагрузка удалены/);
  assert.equal(downloads, 0); assert.deepEqual(fs.readdirSync(root), []);
});

test('project-local executables and symlinks into the project are not used', async t => {
  const root = temp(t), outside = temp(t), binary = path.join(root, 'cloudflared'); fs.writeFileSync(binary, 'fixture, not executable');
  await assert.rejects(ensureCloudflared({ root, env: { CLOUDFLARED_PATH: binary } }), /из папки LEURA отключён/);
  const link = path.join(outside, 'cloudflared'); fs.symlinkSync(binary, link);
  await assert.rejects(ensureCloudflared({ root, env: { PATH: outside } }), /из папки LEURA отключён/);
});

test('a separately installed path is inspected without running it', async t => {
  const root = temp(t), outside = temp(t), binary = path.join(outside, 'cloudflared'); fs.writeFileSync(binary, 'fixture, never executed');
  assert.equal(await ensureCloudflared({ root, env: { PATH: outside } }), binary);
  assert.equal(sha256(binary), createHash('sha256').update('fixture, never executed').digest('hex'));
  await assert.rejects(ensureCloudflared({ root, env: { CLOUDFLARED_PATH: './cloudflared' } }), /абсолютным/);
});

test('under-review executable hashes are rejected even outside the project', t => {
  const root = temp(t), outside = temp(t), binary = path.join(outside, 'cloudflared'); fs.writeFileSync(binary, 'fixture');
  assert(UNDER_REVIEW_SHA256.has('555b46c85582461d189cac30d14ad05480d612613801be9f110b8ce08c5b2113'));
  assert.throws(() => inspectInstalledBinary(binary, root, new Set([sha256(binary)])), /совпадает с EXE/);
});

test('tunnel accepts a URL split across output chunks and closes its child', async t => {
  const child = new EventEmitter(); child.stdout = new PassThrough(); child.stderr = new PassThrough();
  child.kill = signal => { queueMicrotask(() => child.emit('exit', 0, signal)); return true; };
  let args;
  const tunnel = startTunnel('/fake/cloudflared', 'http://127.0.0.1:8787', { directory: temp(t), spawn: (_, a) => { args = a; return child; } });
  child.stderr.write('URL https://leura-'); child.stderr.write('test.trycloudflare.com\n');
  assert.equal(await tunnel.url, 'https://leura-test.trycloudflare.com');
  assert(args.includes('--no-autoupdate')); assert(args.includes('http2'));
  await tunnel.stop(); await tunnel.stop();
});

test('tunnel timeout fails instead of reporting HTTPS ready', async t => {
  const child = new EventEmitter(); child.stdout = new PassThrough(); child.stderr = new PassThrough();
  child.kill = () => { queueMicrotask(() => child.emit('exit', 1)); return true; };
  const tunnel = startTunnel('/fake/cloudflared', 'http://127.0.0.1:8787', { directory: temp(t), spawn: () => child, timeoutMs: 5 });
  await assert.rejects(tunnel.url, /не выдал HTTPS/); await tunnel.stop();
});

test('saving a temporary HTTPS URL preserves token, comments and other configuration', t => {
  const root = temp(t); fs.writeFileSync(path.join(root, '.env'), '# unchanged\r\nBOT_TOKEN=' + token + '\r\nCUSTOM=x\r\nPUBLIC_URL=old\r\n');
  savePublicURL(root, 'https://new.trycloudflare.com');
  const text = fs.readFileSync(path.join(root, '.env'), 'utf8'), env = parseEnv(text);
  assert.equal(env.BOT_TOKEN, token); assert.equal(env.CUSTOM, 'x'); assert.equal(env.PUBLIC_URL, 'https://new.trycloudflare.com'); assert(text.includes('# unchanged\r\n'));
  assert.equal(fs.readdirSync(path.join(root, 'data/config-backups')).length, 1);
  savePublicURL(root, env.PUBLIC_URL); assert.equal(fs.readdirSync(path.join(root, 'data/config-backups')).length, 1);
});

test('game connection updates the bot menu only after public checks; stop is complete', async t => {
  const d = dependencies(t); const instance = await startLocalTelegram(d.options);
  assert(d.events.indexOf('connect-menu') > d.events.indexOf('probe'));
  assert(d.events.indexOf('server-start') > d.events.indexOf('tunnel-start'));
  assert(d.log.some(line => line.includes('ГОТОВО'))); assert(!d.log.join('').includes(token));
  assert.equal(parseEnv(fs.readFileSync(path.join(d.root, '.env'), 'utf8')).PUBLIC_URL, instance.publicURL);
  await instance.close(); await instance.close();
  assert.equal(d.events.filter(e => e === 'server-stop').length, 1); assert.equal(d.events.filter(e => e === 'tunnel-stop').length, 1);
});

test('existing webhook aborts local startup without downloading, tunnelling or menu mutations', async t => {
  const d = dependencies(t); d.options.telegramCall = async (_, method) => method === 'getMe' ? { id: 123456 } : { url: 'https://existing.example/hook' };
  await assert.rejects(startLocalTelegram(d.options), /webhook/);
  assert.equal(d.events.length, 0); assert(!d.log.some(line => line.includes('ГОТОВО')));
});

test('bot failure stops the tunnel and leaves old bot menu and env URL untouched', async t => {
  const d = dependencies(t); d.running.botFailure = Promise.resolve(new Error('409 another polling process'));
  await assert.rejects(startLocalTelegram(d.options), /409/);
  assert(d.events.includes('server-stop')); assert(d.events.includes('tunnel-stop')); assert(!d.events.includes('connect-menu'));
  assert.equal(parseEnv(fs.readFileSync(path.join(d.root, '.env'), 'utf8')).PUBLIC_URL, '');
});

test('unreachable public HTTPS never becomes a successful launch', async t => {
  const d = dependencies(t); d.options.readinessTimeout = 10; d.options.delay = () => new Promise(resolve => setTimeout(resolve, 12));
  d.running.runDiagnostics = async () => ({ bot: { state: 'ready' }, miniApp: { state: 'error', reason: 'TLS failed' } });
  await assert.rejects(startLocalTelegram(d.options), /TLS failed/);
  assert(!d.events.includes('connect-menu')); assert(!d.log.some(line => line.includes('ГОТОВО'))); assert(d.events.includes('tunnel-stop'));
});

test('a real occupied local port gives an actionable error and can be released', async () => {
  const first = await reservePort(0);
  try { await assert.rejects(reservePort(first.port), /Закрой старое окно LEURA/); } finally { await first.close(); }
  const again = await reservePort(first.port); await again.close();
});

test('failed HTTPS keeps token validity distinct from running bot and reachable Mini App', async t => {
  const d = dependencies(t);
  d.tunnel.url = Promise.reject(Object.assign(new Error('DNS failed'), { code: 'SSH_DNS' }));
  await assert.rejects(startLocalTelegram(d.options), /DNS failed/);
  const state = JSON.parse(fs.readFileSync(path.join(d.root, 'data/local-telegram.json'), 'utf8'));
  assert.equal(state.botTokenValid, true); assert.equal(state.botReady, false); assert.equal(state.httpsReady, false);
  assert.equal(state.code, 'SSH_DNS'); assert.equal(state.phase, 'https');
  assert.equal(state.tunnelProvider, 'serveo'); assert(!d.events.includes('server-start')); assert(!d.events.includes('connect-menu'));
});

test('normal shutdown clears the saved ready state', async t => {
  const d = dependencies(t), instance = await startLocalTelegram(d.options);
  const file = path.join(d.root, 'data/local-telegram.json');
  assert.equal(JSON.parse(fs.readFileSync(file)).httpsReady, true);
  await instance.close();
  const state = JSON.parse(fs.readFileSync(file)); assert.equal(state.state, 'stopped'); assert.equal(state.botReady, false); assert.equal(state.httpsReady, false);
});

test('stop while a port is being reserved releases the late resource', async t => {
  const d = dependencies(t); let stop, releasePort, closingCount = 0;
  d.options.onCloseReady = value => { stop = value; };
  d.options.reservePort = () => new Promise(resolve => { releasePort = resolve; });
  const pending = startLocalTelegram(d.options);
  await new Promise(resolve => setImmediate(resolve)); await stop();
  releasePort({ port: 18787, close: async () => { closingCount++; } });
  await assert.rejects(pending, /остановлен/); assert.equal(closingCount, 1);
  assert(!d.events.includes('binary')); assert(!d.events.includes('server-start'));
});

test('stop while the game server starts also closes the late server', async t => {
  const d = dependencies(t); let stop, releaseServer;
  d.options.onCloseReady = value => { stop = value; };
  d.options.startProduction = () => new Promise(resolve => { releaseServer = resolve; });
  const pending = startLocalTelegram(d.options);
  await new Promise(resolve => setImmediate(resolve)); await stop(); releaseServer(d.running);
  await assert.rejects(pending, /остановлен/);
  assert.equal(d.events.filter(x => x === 'server-stop').length, 1); assert(!d.events.includes('connect-menu'));
});
