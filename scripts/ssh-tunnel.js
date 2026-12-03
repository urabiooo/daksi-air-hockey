'use strict';
// Free HTTPS via the OS OpenSSH client. No bundled executables or downloads.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawn } = require('node:child_process');
const { inspectInstalledBinary } = require('./free-tunnel');

const HOST = 'localhost.run';
// Published at https://localhost.run/docs/security, checked 2026-12-02.
const HOST_FINGERPRINT = 'SHA256:pG6qrBxubYfWa1Zadu/V0NUgjEDiBds/7e2xzte/QNM';
const PROVIDERS = Object.freeze({
  localhost: { id: 'localhost', host: HOST, port: 22, user: 'nokey', fingerprint: HOST_FINGERPRINT, browserReviewRequired: false },
  serveo: { id: 'serveo', host: 'serveo.net', port: 443, user: 'leura',
    fingerprint: 'SHA256:GnmVK+70U6GqbupoV+gg7LnHHUsW1IjrK0cLqvDJxIk', browserReviewRequired: true }
});

function fault(code, message) { return Object.assign(new Error(message), { code }); }
function childEnvironment(env = process.env) {
  // Do not forward the bot token, payment keys, SSH agent or application secrets.
  const allowed = /^(PATH|SYSTEMROOT|SYSTEMDRIVE|WINDIR|TEMP|TMP|LANG|LC_ALL|USERNAME|USERPROFILE|HOMEDRIVE|HOMEPATH)$/i;
  return Object.fromEntries(Object.entries(env).filter(([key]) => allowed.test(key)));
}
function ensureSsh(options = {}) {
  const env = options.env || process.env, platform = options.platform || process.platform;
  const root = options.root || path.resolve(__dirname, '..'), windows = platform === 'win32';
  const name = windows ? 'ssh.exe' : 'ssh', scanName = windows ? 'ssh-keyscan.exe' : 'ssh-keyscan';
  const directories = [];
  if (windows && (env.SystemRoot || env.SYSTEMROOT)) directories.push(path.join(env.SystemRoot || env.SYSTEMROOT, 'System32', 'OpenSSH'));
  directories.push(...String(env.PATH || env.Path || '').split(windows ? ';' : ':'));
  const candidates = env.LEURA_SSH_PATH ? [env.LEURA_SSH_PATH] : directories.filter(p => p && path.isAbsolute(p)).map(p => path.join(p, name));
  for (const candidate of candidates) {
    if (!path.isAbsolute(candidate)) throw fault('SSH_PATH', 'LEURA_SSH_PATH должен содержать полный путь к установленному ssh.');
    if (!fs.existsSync(candidate)) continue;
    const scanner = path.join(path.dirname(candidate), scanName);
    if (!fs.existsSync(scanner)) continue;
    return { ssh: inspectInstalledBinary(candidate, root), keyscan: inspectInstalledBinary(scanner, root) };
  }
  throw fault('SSH_MISSING', windows ?
    'Не найден компонент Windows «Клиент OpenSSH». Открой Параметры → Дополнительные компоненты → Добавить компонент → Клиент OpenSSH. После установки снова открой START_TELEGRAM.bat. Сервер OpenSSH не нужен.' :
    'Не найден системный OpenSSH: нужны ssh и ssh-keyscan. Установи клиент OpenSSH средствами своей ОС и повтори запуск.');
}
function verifyHostKey(output, fingerprint = HOST_FINGERPRINT, host = HOST, port = 22) {
  const hostField = port === 22 ? host : `[${host}]:${port}`;
  for (const line of String(output).split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/);
    if (parts.length !== 3 || parts[0] !== hostField || parts[1] !== 'ssh-ed25519' || !/^[A-Za-z0-9+/]+={0,2}$/.test(parts[2])) continue;
    const key = Buffer.from(parts[2], 'base64');
    // OpenSSH ed25519 wire format: string("ssh-ed25519"), string(32-byte key).
    if (key.length !== 51 || key.readUInt32BE(0) !== 11 || key.subarray(4, 15).toString() !== 'ssh-ed25519' || key.readUInt32BE(15) !== 32) continue;
    const actual = 'SHA256:' + createHash('sha256').update(key).digest('base64').replace(/=+$/, '');
    if (actual === fingerprint) return `${hostField} ssh-ed25519 ${key.toString('base64')}\n`;
  }
  throw fault('SSH_HOST_KEY', `Ключ ${host} не совпал с опубликованным ключом сервиса. Соединение остановлено; автоматического принятия нового ключа нет.`);
}
function tunnelAddress(line, provider = 'localhost') {
  line = String(line).replace(/\x1b\[[0-9;]*m/g, '');
  let address;
  try { address = JSON.parse(line).address; } catch {
    address = provider === 'serveo' ? line.match(/Forwarding HTTP traffic from\s+(https:\/\/[^\s,]+)/i)?.[1] :
      line.match(/tunneled with tls termination,\s*(https:\/\/[^\s,]+)/i)?.[1];
  }
  if (typeof address !== 'string' || !address || address !== address.trim()) return null;
  if (!address.includes('://')) address = 'https://' + address;
  try {
    const u = new URL(address);
    if (u.protocol !== 'https:' || u.username || u.password || u.port || u.pathname !== '/' || u.search || u.hash) return null;
    const domains = provider === 'serveo' ? /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)\.(?:serveo\.net|serveousercontent\.com)$/ :
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.(?:lhr\.life|lhr\.rocks|localhost\.run)$/;
    if (!domains.test(u.hostname)) return null;
    if (/^(?:www|api|admin|docs)\./.test(u.hostname)) return null;
    return u.origin;
  } catch { return null; }
}
function networkError(text, provider = PROVIDERS.localhost) {
  const detail = String(text).trim().slice(-1200);
  if (/getaddrinfo|could not resolve|name resolution|name or service not known|no such host/i.test(detail)) {
    return fault('SSH_DNS', `Не удалось найти ${provider.host} через DNS этой сети. Токен бота менять не нужно.\n` + detail);
  }
  if (/host key verification failed|remote host identification has changed/i.test(detail)) return fault('SSH_HOST_KEY', `Проверка ключа ${provider.host} не пройдена. Подключение остановлено.\n` + detail);
  return fault('SSH_CONNECTION', `Нет ответа от ${provider.host} по SSH (порт ${provider.port}). Причина может быть в доступности сервиса или ограничении сети.\n` + (detail || 'Сервис не ответил до истечения времени ожидания.'));
}
function terminate(child) {
  if (!child || child.exitCode != null || child.signalCode) return;
  const timer = setTimeout(() => child.kill('SIGKILL'), 1500); timer.unref();
  child.once('close', () => clearTimeout(timer));
  child.kill('SIGTERM');
}
function capture(binary, args, options) {
  return new Promise((resolve, reject) => {
    let stdout = '', stderr = '', settled = false;
    const child = options.spawn(binary, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: childEnvironment(options.env) });
    const finish = (error, result) => {
      if (settled) return; settled = true; clearTimeout(timer); options.signal.removeEventListener('abort', abort);
      if (error) { terminate(child); reject(error); } else resolve(result);
    };
    const abort = () => finish(fault('SSH_STOPPED', 'Запуск HTTPS остановлен.'));
    const timer = setTimeout(() => finish(networkError(stderr, options.provider)), options.timeoutMs || 18000);
    options.signal.addEventListener('abort', abort, { once: true });
    if (options.signal.aborted) return abort();
    child.stdout?.on('data', b => { stdout = (stdout + b).slice(-16384); });
    child.stderr?.on('data', b => { stderr = (stderr + b).slice(-8192); });
    child.once('error', error => finish(fault('SSH_EXEC', 'Не удалось запустить OpenSSH: ' + error.message)));
    child.once('close', code => finish(null, { stdout, stderr, code }));
  });
}
function quotedSshPath(file) {
  if (/[\r\n"\0]/.test(file)) throw fault('SSH_PATH', 'Путь к папке игры содержит неподдерживаемый символ. Перенеси LEURA в другую папку.');
  return '"' + file.replace(/\\/g, '/') + '"';
}
// Collect only a public host key with the regular SSH handshake. No forwarding,
// session, credentials or agent is allowed. The collected key is NOT trusted
// until verifyHostKey matches the independently published fingerprint.
async function probeHostKey(binary, directory, provider, options) {
  const dir = fs.mkdtempSync(path.join(directory, 'host-probe-'));
  const hosts = path.join(dir, 'candidate'), config = path.join(dir, 'config');
  fs.writeFileSync(config, [
    'Host *', '  BatchMode yes', '  IdentityFile none', '  IdentityAgent none',
    '  PubkeyAuthentication no', '  PasswordAuthentication no', '  KbdInteractiveAuthentication no',
    '  GSSAPIAuthentication no', '  HostbasedAuthentication no',
    '  ForwardAgent no', '  ForwardX11 no', '  ClearAllForwardings yes',
    '  PermitLocalCommand no', '  ProxyCommand none', '  ProxyJump none',
    '  StrictHostKeyChecking accept-new', '  HashKnownHosts no',
    '  HostKeyAlgorithms ssh-ed25519', '  GlobalKnownHostsFile none',
    '  UserKnownHostsFile ' + quotedSshPath(hosts), '  UpdateHostKeys no',
    '  ConnectTimeout 10', '  ConnectionAttempts 1', ''
  ].join('\n'), { mode: 0o600 });
  let result, failure;
  try {
    try {
      result = await capture(binary, ['-4', '-N', '-T', '-F', config, '-p', String(provider.port), provider.user + '@' + provider.host], options);
    } catch (error) { failure = error; }
    if (options.signal.aborted) throw fault('SSH_STOPPED', 'Проверка ключа остановлена.');
    if (!fs.existsSync(hosts)) throw failure || networkError(result?.stderr, provider);
    return verifyHostKey(fs.readFileSync(hosts, 'utf8'), options.fingerprint || provider.fingerprint, provider.host, provider.port);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
function startSshTunnel(binaries, target, options = {}) {
  const provider = PROVIDERS[options.provider || 'localhost'];
  if (!provider) throw fault('SSH_PROVIDER', 'Неизвестный сервис туннеля.');
  const u = new URL(target);
  if (u.protocol !== 'http:' || u.hostname !== '127.0.0.1' || !u.port || u.username || u.password || u.pathname !== '/' || u.search || u.hash) throw fault('SSH_TARGET', 'Туннель может вести только к локальному серверу игры.');
  const root = options.root || path.resolve(__dirname, '..');
  if (!options.spawn) binaries = { ssh: inspectInstalledBinary(binaries.ssh, root), keyscan: inspectInstalledBinary(binaries.keyscan, root) };
  const env = options.env || process.env, processes = new Map();
  const spawnProcess = (...args) => {
    const process = (options.spawn || spawn)(...args);
    const closed = new Promise(resolve => process.once('close', resolve));
    processes.set(process, closed); closed.then(() => processes.delete(process));
    return process;
  };
  const directory = options.directory || path.join(root, 'data', 'tunnel');
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const controller = new AbortController(), lastLines = [];
  let child, published = null, ended = false, resolveURL, rejectURL, resolveExit, timer;
  const url = new Promise((resolve, reject) => { resolveURL = resolve; rejectURL = reject; });
  const exited = new Promise(resolve => { resolveExit = resolve; });
  const finish = error => {
    if (ended) return; ended = true; clearTimeout(timer); controller.abort();
    if (!published) rejectURL(error);
    resolveExit(error);
    terminate(child);
  };
  const consumeLine = line => {
    if (!line.trim() || ended) return;
    lastLines.push(line.slice(0, 1000)); if (lastLines.length > 12) lastLines.shift();
    options.log?.(line.slice(0, 1000));
    const address = tunnelAddress(line, provider.id);
    if (!address) return;
    if (published && address !== published) return finish(fault('SSH_DOMAIN_CHANGED', 'Бесплатный адрес сменился. Закрой Mini App и снова запусти START_TELEGRAM.bat: кнопка бота получит новый адрес после проверки.'));
    if (!published) { published = address; clearTimeout(timer); resolveURL(address); }
  };
  const startup = (async () => {
    let verified;
    if (provider.id === 'serveo') {
      options.log?.('Проверяем ключ Serveo обычным SSH, без открытия туннеля.');
      verified = await probeHostKey(binaries.ssh, directory, provider, {
        spawn: spawnProcess, env, signal: controller.signal, provider,
        timeoutMs: options.scanTimeoutMs || 12000, fingerprint: options.hostFingerprint
      });
    } else {
      const scan = await capture(binaries.keyscan, ['-4', '-T', '12', '-t', 'ed25519', provider.host],
        { spawn: spawnProcess, env, signal: controller.signal, provider, timeoutMs: options.scanTimeoutMs });
      if (scan.code !== 0 || !scan.stdout.trim()) throw networkError(scan.stderr, provider);
      verified = verifyHostKey(scan.stdout, options.hostFingerprint || provider.fingerprint, provider.host, provider.port);
    }
    if (ended) return;
    const prefix = provider.id === 'localhost' ? 'localhost-run' : 'serveo';
    const hosts = path.join(directory, prefix + '-known-hosts');
    const config = path.join(directory, prefix + '-ssh-config');
    fs.writeFileSync(hosts, verified, { mode: 0o600 });
    // An isolated config prevents private keys, agents, ProxyCommand and local
    // commands from the user's own ~/.ssh/config from being applied here.
    fs.writeFileSync(config, [
      'Host *', '  BatchMode yes', '  IdentitiesOnly yes', '  IdentityFile none', '  IdentityAgent none',
      '  PubkeyAuthentication no', '  PasswordAuthentication no', '  KbdInteractiveAuthentication no',
      '  GSSAPIAuthentication no', '  HostbasedAuthentication no', '  ForwardAgent no', '  ForwardX11 no',
      '  PermitLocalCommand no', '  ProxyCommand none', '  ProxyJump none',
      '  StrictHostKeyChecking yes', '  HostKeyAlgorithms ssh-ed25519', '  GlobalKnownHostsFile none',
      '  UserKnownHostsFile ' + quotedSshPath(hosts), '  UpdateHostKeys no',
      '  ExitOnForwardFailure yes', '  ConnectTimeout 15', '  ConnectionAttempts 1',
      '  ServerAliveInterval 20', '  ServerAliveCountMax 3', '  LogLevel ERROR', ''
    ].join('\n'), { mode: 0o600 });
    if (ended) return;
    const sshArgs = ['-4', '-T', '-F', config, ...(provider.port === 22 ? [] : ['-p', String(provider.port)]), '-R', '80:127.0.0.1:' + u.port];
    if (provider.id === 'serveo') sshArgs.push('--', provider.user + '@' + provider.host, '--https-only');
    else sshArgs.push(provider.user + '@' + provider.host, '--', '--output', 'json');
    child = spawnProcess(binaries.ssh, sshArgs,
      { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: childEnvironment(env) });
    for (const stream of [child.stdout, child.stderr]) {
      let buffer = '';
      stream?.on('data', chunk => {
        buffer += chunk.toString();
        const lines = buffer.split(/\r?\n/); buffer = lines.pop().slice(-16384);
        for (const line of lines) consumeLine(line);
      });
      stream?.on('end', () => { if (buffer) consumeLine(buffer); });
    }
    child.once('error', error => finish(fault('SSH_EXEC', 'Не удалось запустить OpenSSH: ' + error.message)));
    child.once('close', () => finish(networkError(lastLines.join('\n'), provider)));
    timer = setTimeout(() => finish(fault('SSH_URL_TIMEOUT', provider.host + ' не выдал HTTPS-адрес. Подробности: data/telegram-launch.log.')), options.timeoutMs || 45000);
  })().catch(finish);
  // Stop also waits for preflight cancellation; no SSH scan is left running.
  let stopPromise;
  function stop() {
    if (!stopPromise) stopPromise = (async () => {
      finish(fault('SSH_STOPPED', 'HTTPS остановлен.'));
      await startup; await Promise.allSettled([...processes.values()]);
    })();
    return stopPromise;
  }
  return { url, exited, stop, provider, browserReviewRequired: provider.browserReviewRequired, lastLines: () => [...lastLines], get child() { return child; } };
}
module.exports = { probeHostKey, HOST, HOST_FINGERPRINT, PROVIDERS, ensureSsh, childEnvironment, verifyHostKey, tunnelAddress, networkError, startSshTunnel };
