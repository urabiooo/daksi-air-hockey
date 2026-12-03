'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawn } = require('node:child_process');
// This is the bundled executable from the archive reported by the owner.
// Its hash matches the upstream release; that does NOT establish an AV verdict.
// Do not silently restore or run it while the reported detection is unresolved.
const UNDER_REVIEW_SHA256 = new Set(['555b46c85582461d189cac30d14ad05480d612613801be9f110b8ce08c5b2113']);
function sha256(file) {
  const hash = createHash('sha256'), buffer = Buffer.alloc(65536), fd = fs.openSync(file, 'r');
  try { let size; while ((size = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) hash.update(buffer.subarray(0, size)); }
  finally { fs.closeSync(fd); }
  return hash.digest('hex');
}
function inspectInstalledBinary(file, root, blockedHashes = UNDER_REVIEW_SHA256) {
  if (!path.isAbsolute(file)) throw new Error('CLOUDFLARED_PATH должен быть абсолютным путём к отдельно установленному компоненту.');
  const actual = fs.realpathSync(file), project = fs.realpathSync(root);
  const relative = path.relative(project, actual);
  if (!relative || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative))) {
    throw new Error('Запуск EXE из папки LEURA отключён. Не восстанавливай файл из заблокированного архива.');
  }
  if (!fs.statSync(actual).isFile()) throw new Error('Компонент HTTPS должен быть обычным файлом.');
  if (blockedHashes.has(sha256(actual))) throw new Error('Этот компонент совпадает с EXE из архива, на который сработала защита. До уточнения названия угрозы его запуск отключён.');
  return actual;
}
async function ensureCloudflared(options = {}) {
  const env = options.env || process.env, platform = options.platform || process.platform;
  const root = options.root || path.resolve(__dirname, '..');
  if (env.CLOUDFLARED_PATH) return inspectInstalledBinary(env.CLOUDFLARED_PATH, root);
  const name = platform === 'win32' ? 'cloudflared.exe' : 'cloudflared';
  const directories = String(env.PATH || env.Path || '').split(platform === 'win32' ? ';' : ':');
  for (const directory of directories) {
    // Never search the working directory or relative PATH entries.
    if (!directory || !path.isAbsolute(directory)) continue;
    const candidate = path.join(directory, name);
    if (!fs.existsSync(candidate)) continue;
    return inspectInstalledBinary(candidate, root);
  }
  throw new Error('Отдельно установленный cloudflared не найден. В 0.12.2 EXE и его автозагрузка удалены после сообщения антивируса. Сначала уточни название угрозы и затронутый файл в журнале защиты. Для локальной игры доступен START_LEURA.bat.');
}
function tunnelAddress(text) {
  // The service API is api.trycloudflare.com, not a published game URL.
  const match = String(text).match(/https:\/\/[a-z0-9]+(?:-[a-z0-9]+)+\.trycloudflare\.com(?=[/\s"'|]|$)/i);
  return match ? new URL(match[0]).origin : null;
}
function startTunnel(binary, target, options = {}) {
  if (!options.spawn) binary = inspectInstalledBinary(binary, options.root || path.resolve(__dirname, '..'));
  const directory = options.directory || path.resolve(__dirname, '../data/tunnel');
  fs.mkdirSync(directory, { recursive: true });
  // Explicit empty config prevents another Cloudflare account/config on this PC
  // from changing this temporary tunnel's destination or credentials.
  const config = path.join(directory, 'quick-tunnel.yml'); fs.writeFileSync(config, '{}\n');
  const child = (options.spawn || spawn)(binary, ['tunnel', '--config', config, '--no-autoupdate',
    '--protocol', 'http2', '--edge-ip-version', '4', '--url', target], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let buffer = '', lastLines = [], ready = false, closed = false, resolveExit, rejectReady, resolveReady, timer, stopPromise;
  const exited = new Promise(resolve => { resolveExit = resolve; });
  const url = new Promise((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
  const consume = chunk => {
    buffer += chunk.toString();
    const address = tunnelAddress(buffer);
    if (address && !ready) { ready = true; clearTimeout(timer); resolveReady(address); }
    const lines = buffer.split(/\r?\n/); buffer = lines.pop().slice(-4096);
    for (const line of lines) if (line.trim()) { lastLines.push(line.slice(0, 1000)); lastLines = lastLines.slice(-12); options.log?.(line); }
  };
  for (const stream of [child.stdout, child.stderr]) stream?.on('data', consume);
  const finish = error => { if (closed) return; closed = true; clearTimeout(timer); if (!ready) rejectReady(error); resolveExit(error); };
  child.once('error', error => finish(new Error('Не удалось запустить HTTPS: ' + error.message)));
  child.once('exit', (code, signal) => finish(new Error(`HTTPS-туннель завершился (${signal || code}). ${lastLines.at(-1) || ''}`)));
  timer = setTimeout(() => { rejectReady(new Error('Cloudflare не выдал HTTPS-адрес за 60 секунд. Проверь интернет; подробности в data/telegram-launch.log.')); child.kill('SIGTERM'); }, options.timeoutMs || 60000);
  function stop() {
    if (stopPromise) return stopPromise;
    stopPromise = (async () => {
      clearTimeout(timer); if (closed) return;
      const killTimer = setTimeout(() => child.kill('SIGKILL'), 3000);
      child.kill('SIGTERM'); await exited; clearTimeout(killTimer);
    })();
    return stopPromise;
  }
  return { child, url, exited, stop, lastLines: () => [...lastLines] };
}
module.exports = { sha256, inspectInstalledBinary, ensureCloudflared, tunnelAddress, startTunnel, UNDER_REVIEW_SHA256 };
