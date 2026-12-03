'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { HOST_FINGERPRINT, PROVIDERS, ensureSsh, childEnvironment, verifyHostKey, tunnelAddress, networkError, startSshTunnel } = require('../scripts/ssh-tunnel');
const { tunnelProbeHeaders } = require('../scripts/tunnel-probe-headers');

function temp(t) { const p = fs.mkdtempSync(path.join(os.tmpdir(), 'leura-ssh-')); t.after(() => fs.rmSync(p, { recursive: true, force: true })); return p; }
const key = Buffer.concat([Buffer.from([0, 0, 0, 11]), Buffer.from('ssh-ed25519'), Buffer.from([0, 0, 0, 32]), Buffer.alloc(32, 7)]);
const fixtureKey = 'localhost.run ssh-ed25519 ' + key.toString('base64') + '\n';
const fixtureFingerprint = 'SHA256:' + createHash('sha256').update(key).digest('base64').replace(/=+$/, '');
const tick = () => new Promise(resolve => setImmediate(resolve));
function fakeChild() {
  const child = new EventEmitter(); child.stdout = new PassThrough(); child.stderr = new PassThrough(); child.exitCode = null;
  child.kills = [];
  child.finish = code => { child.exitCode = code; child.stdout.end(); child.stderr.end(); queueMicrotask(() => child.emit('close', code)); };
  child.kill = signal => { child.kills.push(signal); child.finish(0); return true; };
  return child;
}
function setup(t, overrides = {}) {
  const root = temp(t), calls = [], scan = fakeChild(), ssh = fakeChild();
  const options = { root, directory: path.join(root, 'data folder', 'туннель'), hostFingerprint: fixtureFingerprint,
    env: { PATH: '/usr/bin', BOT_TOKEN: 'secret-token', SSH_AUTH_SOCK: '/private/agent', PAYMENT_KEY: 'secret' },
    spawn: (binary, args, opts) => {
      calls.push({ binary, args, opts });
      if (binary === '/fake/ssh-keyscan') {
        queueMicrotask(() => { scan.stdout.write(fixtureKey); scan.finish(0); }); return scan;
      }
      return ssh;
    }, ...overrides };
  const tunnel = startSshTunnel({ ssh: '/fake/ssh', keyscan: '/fake/ssh-keyscan' }, 'http://127.0.0.1:8787', options);
  tunnel.url.catch(() => {});
  t.after(() => tunnel.stop());
  return { tunnel, calls, scan, ssh, options };
}
test('SSH preflight discovers only a separately installed client and scanner', t => {
  const root = temp(t), installed = temp(t);
  fs.writeFileSync(path.join(installed, 'ssh'), 'test client'); fs.writeFileSync(path.join(installed, 'ssh-keyscan'), 'test scanner');
  assert.deepEqual(ensureSsh({ root, env: { PATH: '.:' + installed } }), { ssh: path.join(installed, 'ssh'), keyscan: path.join(installed, 'ssh-keyscan') });
  assert.throws(() => ensureSsh({ root, env: { PATH: '' } }), /OpenSSH/);
  assert.throws(() => ensureSsh({ root, env: { PATH: '', LEURA_SSH_PATH: './ssh' } }), /полный путь/);
  assert.throws(() => ensureSsh({ root, platform: 'win32', env: { PATH: '' } }), /Клиент OpenSSH/);
});
test('SSH preflight never launches executables or symlinks from inside the project', t => {
  const root = temp(t), external = temp(t);
  fs.writeFileSync(path.join(root, 'ssh'), 'test'); fs.writeFileSync(path.join(root, 'ssh-keyscan'), 'test');
  assert.throws(() => ensureSsh({ root, env: { PATH: root } }), /из папки LEURA отключён/);
  fs.symlinkSync(path.join(root, 'ssh'), path.join(external, 'ssh'));
  fs.symlinkSync(path.join(root, 'ssh-keyscan'), path.join(external, 'ssh-keyscan'));
  assert.throws(() => ensureSsh({ root, env: { PATH: external } }), /из папки LEURA отключён/);
});
test('official host fingerprint is pinned; unverified, malformed and different host keys fail', () => {
  assert.equal(HOST_FINGERPRINT, 'SHA256:pG6qrBxubYfWa1Zadu/V0NUgjEDiBds/7e2xzte/QNM');
  assert.equal(verifyHostKey('# comment\n' + fixtureKey, fixtureFingerprint), fixtureKey);
  for (const text of [fixtureKey, '', fixtureKey.replace('localhost.run', 'evil.test'), 'localhost.run ssh-ed25519 ABCD']) {
    assert.throws(() => verifyHostKey(text), { code: 'SSH_HOST_KEY' });
  }
});
test('SSH never inherits bot tokens, application secrets or SSH agent details', () => {
  assert.deepEqual(childEnvironment({ PATH: '/usr/bin', SystemRoot: 'C:\\Windows', TMP: '/tmp', BOT_TOKEN: 'x', SSH_AUTH_SOCK: 'y', NODE_OPTIONS: '--require bad', HTTPS_PROXY: 'private' }),
    { PATH: '/usr/bin', SystemRoot: 'C:\\Windows', TMP: '/tmp' });
});
test('published address parser accepts provider events but rejects links in help and errors', () => {
  assert.equal(tunnelAddress('{"address":"abc123.lhr.life"}'), 'https://abc123.lhr.life');
  assert.equal(tunnelAddress('{"address":"https://abc-123.localhost.run"}'), 'https://abc-123.localhost.run');
  assert.equal(tunnelAddress('abc123.lhr.rocks tunneled with tls termination, https://abc123.lhr.rocks'), 'https://abc123.lhr.rocks');
  for (const line of ['Read https://localhost.run/docs', 'failed https://abc123.lhr.life', '{"url":"https://abc123.lhr.life"}',
    ...['https://abc.lhr.life.evil.test', 'https://evil.test', 'http://abc.lhr.life', 'https://abc.lhr.life:8080', 'https://a:b@abc.lhr.life', 'https://abc.lhr.life/path', 'https://abc.lhr.life/?x', 'https://api.localhost.run', 'abc.lhr.life#x'].map(address => JSON.stringify({ address }))]) {
    assert.equal(tunnelAddress(line), null, line);
  }
});
test('keyscan is verified before SSH, configuration isolates credentials, fragmented JSON yields URL', async t => {
  const d = setup(t); await tick();
  assert.equal(d.calls.length, 2);
  assert.deepEqual(d.calls[0].args, ['-4', '-T', '12', '-t', 'ed25519', 'localhost.run']);
  const config = fs.readFileSync(path.join(d.options.directory, 'localhost-run-ssh-config'), 'utf8');
  assert.match(config, /StrictHostKeyChecking yes/); assert.match(config, /IdentityAgent none/);
  assert.match(config, /PubkeyAuthentication no/); assert.match(config, /PermitLocalCommand no/);
  assert.match(config, /UserKnownHostsFile ".*data folder\/туннель/);
  assert.equal(fs.readFileSync(path.join(d.options.directory, 'localhost-run-known-hosts'), 'utf8'), fixtureKey);
  assert(d.calls[1].args.includes('80:127.0.0.1:8787')); assert(d.calls[1].args.includes('nokey@localhost.run'));
  assert(!Object.hasOwn(d.calls[1].opts.env, 'BOT_TOKEN')); assert.equal(d.calls[1].opts.shell, undefined);
  d.ssh.stdout.write('{"address":"abc'); d.ssh.stderr.write('unrelated diagnostic\n'); d.ssh.stdout.write('123.lhr.life"}\n');
  assert.equal(await d.tunnel.url, 'https://abc123.lhr.life');
  await d.tunnel.stop(); await d.tunnel.stop(); assert.equal(d.ssh.kills.length, 1);
});
test('host key mismatch stops before connecting or writing trusted-host files', async t => {
  const d = setup(t, { hostFingerprint: HOST_FINGERPRINT });
  await assert.rejects(d.tunnel.url, { code: 'SSH_HOST_KEY' });
  assert.equal(d.calls.length, 1); assert.deepEqual(fs.readdirSync(d.options.directory), []);
});
test('a DNS or connection error is classified separately from bot authorization', () => {
  assert.equal(networkError('getaddrinfo localhost.run: Temporary failure in name resolution').code, 'SSH_DNS');
  assert.equal(networkError('Could not resolve hostname localhost.run').code, 'SSH_DNS');
  assert.equal(networkError('Connection reset by peer').code, 'SSH_CONNECTION');
  assert.equal(networkError('Host key verification failed').code, 'SSH_HOST_KEY');
});
test('failed keyscan does not start SSH or accept any HTTPS address', async t => {
  const scan = fakeChild(); let calls = 0;
  const d = setup(t, { spawn: () => { calls++; queueMicrotask(() => { scan.stderr.write('getaddrinfo: Temporary failure in name resolution'); scan.finish(1); }); return scan; } });
  await assert.rejects(d.tunnel.url, { code: 'SSH_DNS' }); assert.equal(calls, 1);
});
test('cancel during keyscan stops the scanner and never starts SSH', async t => {
  const scan = fakeChild(); let calls = 0;
  const d = setup(t, { spawn: () => { calls++; return scan; } });
  await d.tunnel.stop(); await assert.rejects(d.tunnel.url, { code: 'SSH_STOPPED' });
  assert.equal(calls, 1); assert.deepEqual(scan.kills, ['SIGTERM']);
});
test('a stalled keyscan times out and is terminated', async t => {
  const scan = fakeChild(); const d = setup(t, { scanTimeoutMs: 8, spawn: () => scan });
  await assert.rejects(d.tunnel.url, { code: 'SSH_CONNECTION' }); assert.equal(scan.kills.length, 1);
});
test('stop waits until the scanner process actually closes', async t => {
  const scan = fakeChild(); let release;
  scan.kill = () => { release = () => scan.finish(0); return true; };
  const d = setup(t, { spawn: () => scan }); let stopped = false;
  const pending = d.tunnel.stop().then(() => { stopped = true; });
  await tick(); assert.equal(stopped, false); release(); await pending;
  assert.equal(stopped, true); await assert.rejects(d.tunnel.url, { code: 'SSH_STOPPED' });
});
test('a tunnel that produces only a help URL fails instead of becoming ready', async t => {
  const d = setup(t, { timeoutMs: 10 }); await tick();
  d.ssh.stdout.write('See https://localhost.run/docs\n');
  await assert.rejects(d.tunnel.url, { code: 'SSH_URL_TIMEOUT' }); assert.equal(d.ssh.kills.length, 1);
});
test('connection loss and domain rotation invalidate the published address', async t => {
  const d = setup(t); await tick(); d.ssh.stdout.write('{"address":"first.lhr.life"}\n'); await d.tunnel.url;
  d.ssh.stdout.write('{"address":"second.lhr.life"}\n');
  assert.equal((await d.tunnel.exited).code, 'SSH_DOMAIN_CHANGED'); assert.equal(d.ssh.kills.length, 1);
  const e = setup(t); await tick(); e.ssh.stdout.write('{"address":"first.lhr.life"}\n'); await e.tunnel.url;
  e.ssh.stderr.write('Connection reset by peer\n'); e.ssh.finish(255);
  assert.equal((await e.tunnel.exited).code, 'SSH_CONNECTION');
});
test('SSH forwarding rejects destinations other than the local game server', () => {
  for (const target of ['http://example.com:8787', 'https://127.0.0.1:8787', 'http://127.0.0.1:8787/a', 'http://user@127.0.0.1:8787']) {
    assert.throws(() => startSshTunnel({}, target), { code: 'SSH_TARGET' });
  }
});

test('Serveo collects and pins its key with regular SSH on port 443', async t => {
  const scan = fakeChild(), ssh = fakeChild(), calls = [];
  const d = setup(t, { provider: 'serveo', spawn: (name, args, opts) => {
    calls.push({ name, args, opts });
    if (args.includes('-N')) {
      const config = fs.readFileSync(args[args.indexOf('-F') + 1], 'utf8');
      const candidate = config.match(/UserKnownHostsFile "([^"\n]+)"/)[1];
      assert.match(config, /ClearAllForwardings yes/);
      assert(!args.includes('-R')); assert(!opts.env.BOT_TOKEN);
      queueMicrotask(() => { fs.writeFileSync(candidate, fixtureKey.replace('localhost.run', '[serveo.net]:443')); scan.finish(255); }); return scan;
    }
    return ssh;
  } });
  await tick();
  assert.equal(PROVIDERS.serveo.fingerprint, 'SHA256:GnmVK+70U6GqbupoV+gg7LnHHUsW1IjrK0cLqvDJxIk');
  assert.deepEqual(calls[0].args.slice(-3), ['-p', '443', 'leura@serveo.net']);
  assert(calls[1].args.includes('443')); assert(calls[1].args.includes('leura@serveo.net'));
  assert.match(fs.readFileSync(path.join(d.options.directory, 'serveo-known-hosts'), 'utf8'), /^\[serveo.net\]:443 /);
  ssh.stdout.write('\x1b[32mForwarding HTTP traffic from https://qa.serveousercontent.com\x1b[0m\n');
  assert.equal(await d.tunnel.url, 'https://qa.serveousercontent.com'); assert.equal(d.tunnel.browserReviewRequired, true);
});
test('SSH host keys are bound to the exact hostname and port', () => {
  assert.throws(() => verifyHostKey(fixtureKey, fixtureFingerprint, 'serveo.net', 443), { code: 'SSH_HOST_KEY' });
  assert.throws(() => verifyHostKey(fixtureKey.replace('localhost.run', 'serveo.net'), fixtureFingerprint, 'serveo.net', 443), { code: 'SSH_HOST_KEY' });
  assert(verifyHostKey(fixtureKey.replace('localhost.run', '[serveo.net]:443'), fixtureFingerprint, 'serveo.net', 443));
});
test('Serveo parser accepts only an allocated provider address', () => {
  assert.equal(tunnelAddress('Forwarding HTTP traffic from https://qa.serveo.net', 'serveo'), 'https://qa.serveo.net');
  for (const text of ['https://serveo.net/docs', 'Forwarding HTTP traffic from https://qa.serveo.net.evil.test',
    'Forwarding HTTP traffic from http://qa.serveo.net', 'Forwarding HTTP traffic from https://qa.lhr.life']) assert.equal(tunnelAddress(text, 'serveo'), null);
});
test('automated probe access is scoped to Serveo and is never added to Mini App links', () => {
  assert.deepEqual(tunnelProbeHeaders('https://qa.serveousercontent.com/api/health'), { 'serveo-skip-browser-warning': 'true' });
  for (const address of ['https://qa.serveousercontent.com.evil.test', 'https://serveo.net', 'http://qa.serveo.net', 'https://qa.lhr.life']) assert.deepEqual(tunnelProbeHeaders(address), {});
  const { botMenu } = require('../scripts/telegram-bot');
  assert(!JSON.stringify(botMenu('https://qa.serveousercontent.com')).includes('serveo-skip-browser-warning'));
});
for (const scenario of ['valid-timeout', 'wrong-key', 'no-key', 'cancel']) {
  test('regular SSH host probe: ' + scenario, async t => {
    const root = temp(t), controller = new AbortController(), child = fakeChild();
    const { probeHostKey } = require('../scripts/ssh-tunnel');
    const pending = probeHostKey('/fake/ssh', root, PROVIDERS.serveo, {
      signal: controller.signal, provider: PROVIDERS.serveo, timeoutMs: 15,
      fingerprint: scenario === 'wrong-key' ? 'SHA256:wrong' : fixtureFingerprint,
      env: { BOT_TOKEN: 'secret', SSH_AUTH_SOCK: 'secret' },
      spawn: (binary, args, opts) => {
        assert.equal(binary, '/fake/ssh'); assert(args.includes('-N')); assert(!args.includes('-R'));
        assert.deepEqual(opts.env, {});
        const config = fs.readFileSync(args[args.indexOf('-F') + 1], 'utf8');
        for (const item of ['IdentityFile none', 'IdentityAgent none', 'PubkeyAuthentication no', 'PasswordAuthentication no', 'ClearAllForwardings yes']) assert(config.includes(item));
        if (scenario !== 'no-key') fs.writeFileSync(config.match(/UserKnownHostsFile "([^"\n]+)"/)[1], fixtureKey.replace('localhost.run', '[serveo.net]:443'));
        if (scenario === 'cancel') queueMicrotask(() => controller.abort());
        return child;
      }
    });
    if (scenario === 'valid-timeout') assert.match(await pending, /^\[serveo.net\]:443 ssh-ed25519 /);
    else await assert.rejects(pending, { code: scenario === 'cancel' ? 'SSH_STOPPED' : scenario === 'wrong-key' ? 'SSH_HOST_KEY' : 'SSH_CONNECTION' });
    assert.equal(fs.readdirSync(root).length, 0); assert(child.kills.includes('SIGTERM'));
  });
}
