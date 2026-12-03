'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
const { createApp } = require('../server');
const { diagnose, publicHttpsURL } = require('./diagnose');
const { atomicJSON, paymentsRequested } = require('./telegram-bot');

function productionEnvironment(input = process.env) {
  if (paymentsRequested(input) || input.PAYMENTS_OWNER_APPROVED === 'true') {
    throw new Error('Этот запуск предназначен для Mini App с выключенными платежами.');
  }
  if (!/^\d+:[a-z0-9_-]+$/i.test(input.BOT_TOKEN || '')) throw new Error('Добавь BOT_TOKEN в секреты сервера. Значение не выводится.');
  const directory = path.resolve(input.DATA_DIR || path.join(__dirname, '../data'));
  const env = { ...input, NODE_ENV: 'production', HOST: input.HOST || '0.0.0.0',
    PUBLIC_URL: input.PUBLIC_URL || input.RENDER_EXTERNAL_URL || '',
    DATA_DIR: directory, DATA_FILE: input.DATA_FILE || path.join(directory, 'leura.sqlite'),
    ALLOW_DEV_AUTH: 'false', ENABLE_REAL_PAYMENTS: 'false', ENABLE_PAYMENTS: 'false', PAYMENTS_OWNER_APPROVED: 'false' };
  if (input.RENDER === 'true' && !input.DATA_DIR) throw new Error('На Render укажи DATA_DIR на постоянном диске.');
  return env;
}

function safeLog(value, token) {
  return String(value).replaceAll(token || '__NO_TOKEN__', '[redacted]').replace(/\d{5,}:[a-z0-9_-]{15,}/gi, '[redacted]');
}

async function startProduction(options = {}) {
  const env = productionEnvironment(options.env);
  await (options.validateURL || publicHttpsURL)(env.PUBLIC_URL);
  fs.mkdirSync(env.DATA_DIR, { recursive: true, mode: 0o700 });
  const app = (options.createApp || createApp)({ env });
  try { await app.listen(); } catch (error) { await app.close(); throw error; }
  const log = value => (options.log || console.log)(safeLog(value, env.BOT_TOKEN));
  const fingerprint = createHash('sha256').update(env.BOT_TOKEN + '\0' + env.PUBLIC_URL).digest('hex');
  let stopping = false, child, firstProbe, monitor, probing = null, closePromise, lastBotError = '';
  const recordBotFailure = message => {
    if (stopping) return;
    atomicJSON(path.join(env.DATA_DIR, 'bot-runtime.json'), { state: 'error', configFingerprint: fingerprint,
      updatedAt: new Date().toISOString(), lastError: safeLog(message, env.BOT_TOKEN).slice(0, 300) });
    log(message);
  };
  let botExited;
  const botFailure = new Promise(resolve => { botExited = resolve; });
  try {
    if (options.startBot !== false) {
    child = (options.spawn || spawn)(process.execPath, [path.join(__dirname, 'telegram-bot.js')], {
      cwd: path.join(__dirname, '..'), env, stdio: ['ignore', 'pipe', 'pipe']
    });
    child.stdout?.on('data', data => log(data.toString().trim()));
    child.stderr?.on('data', data => { lastBotError = safeLog(data.toString().trim().split(/\r?\n/).at(-1), env.BOT_TOKEN).slice(0, 300); log(data.toString().trim()); });
    child.once('error', error => { recordBotFailure('Бот не запущен: ' + error.message); botExited(error); });
    child.once('exit', (code, signal) => { const error = new Error(`Обработчик бота остановлен (${signal || code}). ${lastBotError || 'Проверь конфликт polling или webhook.'}`); recordBotFailure(error.message); botExited(error); });
    }
  } catch (error) { await app.close(); throw error; }

  function runDiagnostics() {
    if (stopping) return Promise.resolve();
    if (probing) return probing;
    probing = (async () => {
      try {
        const report = await (options.diagnose || diagnose)(env);
        if (!stopping) atomicJSON(path.join(env.DATA_DIR, 'diagnostics.json'), report);
        return report;
      } catch (error) { log('Диагностика: ' + error.message); }
    })().finally(() => { probing = null; });
    return probing;
  }
  if (options.monitor !== false) {
    // Keep independent public probes fresh, without delaying the HTTP listener.
    firstProbe = setTimeout(runDiagnostics, 10000);
    monitor = setInterval(runDiagnostics, 240000);
    firstProbe.unref(); monitor.unref();
  }
  function close() {
    if (closePromise) return closePromise;
    stopping = true; clearTimeout(firstProbe); clearInterval(monitor);
    closePromise = (async () => {
      const stopped = new Promise(resolve => {
        if (!child || child.exitCode !== null || child.signalCode !== null) return resolve();
        const timer = setTimeout(() => { child.kill('SIGKILL'); resolve(); }, 5000);
        child.once('exit', () => { clearTimeout(timer); resolve(); });
        child.kill('SIGTERM');
      });
      await Promise.all([app.close(), stopped]);
    })();
    return closePromise;
  }
  log('LEURA: сервер игры запущен; платежи выключены. Проверки бота и публичного HTTPS выполняются отдельно.');
  return { app, child, env, close, runDiagnostics, botFailure };
}

if (require.main === module) {
  let instance, stopRequested = false;
  const stop = async () => { stopRequested = true; if (instance) { await instance.close(); process.exit(); } };
  process.once('SIGINT', stop); process.once('SIGTERM', stop);
  startProduction().then(async running => { instance = running; if (stopRequested) await stop(); })
    .catch(error => { console.error(safeLog(error.message, process.env.BOT_TOKEN)); process.exitCode = 1; });
}
module.exports = { productionEnvironment, startProduction, safeLog };
