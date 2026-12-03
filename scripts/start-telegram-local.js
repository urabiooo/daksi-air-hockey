'use strict';
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { parseEnv } = require('node:util');
const { telegramCall } = require('../server/telegram');
const { startProduction, safeLog } = require('./start-production');
const { startNodeTunnel } = require('./node-ssh-tunnel');
const { version } = require('../package.json');
const { connectBot, parkBotMenu } = require('./connect-bot');
const { acquireBotLock, atomicJSON, main: runPollingBot } = require('./telegram-bot');
const { updateText } = require('./setup-ui');
const { diagnosticExitCode } = require('./diagnose');

function delay(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
function reservePort(port) {
  return new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.once('error', error => reject(new Error(error.code === 'EADDRINUSE' ?
      `Порт ${port} занят. Закрой старое окно LEURA или START_LEURA.bat и запусти START_TELEGRAM.bat снова.` : error.message)));
    let closing;
    socket.listen({ host: '127.0.0.1', port, exclusive: true }, () => resolve({
      port: socket.address().port, close: () => closing ||= new Promise(done => socket.close(done))
    }));
  });
}
function savePublicURL(root, url) {
  const file = path.join(root, '.env');
  const original = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (parseEnv(original).PUBLIC_URL === url) return;
  const next = updateText(original, { PUBLIC_URL: url });
  const backup = path.join(root, 'data', 'config-backups'); fs.mkdirSync(backup, { recursive: true, mode: 0o700 });
  if (original) fs.writeFileSync(path.join(backup, 'before-local-telegram-' + Date.now() + '.bak'), original, { mode: 0o600 });
  const temp = file + '.launch.tmp'; fs.writeFileSync(temp, next, { mode: 0o600 }); fs.renameSync(temp, file);
}

async function startGameConnection(options = {}) {
  const root = options.root || path.resolve(__dirname, '..');
  const input = options.env || process.env;
  const directory = path.resolve(input.DATA_DIR || path.join(root, 'data'));
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const logfile = path.join(directory, 'telegram-launch.log');
  if (!options.appendLog) fs.writeFileSync(logfile, `LEURA ${version} · local Telegram start · Serveo :443 / Node SSH\n`);
  const log = value => { const clean = safeLog(value, input.BOT_TOKEN); fs.appendFileSync(logfile, clean + '\n'); (options.log || console.log)(clean); };
  const debug = value => { if (fs.statSync(logfile).size < 512000) fs.appendFileSync(logfile, safeLog(value, input.BOT_TOKEN) + '\n'); };
  let running, tunnel, reservation, release, closed = false, closePromise, tokenValid = false, phase = 'bot';
  const assertActive = () => { if (closed) throw new Error('Запуск остановлен.'); };
  let provider = 'serveo';
  const state = value => atomicJSON(path.join(directory, 'local-telegram.json'), {
    version, checkedAt: new Date().toISOString(), tunnelProvider: provider, phase,
    botTokenValid: tokenValid, botReady: false, httpsReady: false, phoneVerified: false, paymentsEnabled: false, ...value,
    ...(options.isBotReady ? { botReady: options.isBotReady() } : {})
  });
  state({ state: 'starting' });
  const close = () => {
    if (closePromise) return closePromise;
    closed = true;
    closePromise = (async () => {
      await Promise.allSettled([running?.close(), tunnel?.stop(), reservation?.close()]);
      release?.();
    })();
    return closePromise;
  };
  options.onCloseReady?.(close);
  try {
    if (!options.appendLog) log(`LEURA ${version} by DAKSI · Telegram с этого компьютера\nОставь это окно открытым. Остановка: Ctrl+C.`);
    if (!/^\d+:[a-z0-9_-]+$/i.test(input.BOT_TOKEN || '')) throw new Error('Не найден токен. Открой SETUP_TELEGRAM.bat и вставь токен бота в поле «Токен».');
    if (!options.managedBot) log('Проверяем бота Telegram…');
    const call = options.telegramCall || telegramCall;
    const me = options.knownBot || await call(input.BOT_TOKEN, 'getMe');
    assertActive(); tokenValid = true;
    const hook = options.knownHook || await call(input.BOT_TOKEN, 'getWebhookInfo');
    assertActive();
    if (hook.url) throw new Error('У бота настроен webhook другого запуска. Он сохранён; сначала отключи прежний запуск бота.');
    const lockDir = path.join(directory, 'launcher'); fs.mkdirSync(lockDir, { recursive: true });
    release = acquireBotLock(lockDir, me.id);
    if (!options.managedBot) log('Бот: @' + me.username + ' — токен принят.');
    reservation = await (options.reservePort || reservePort)(Number(input.PORT || 8787));
    if (closed) { await reservation.close(); reservation = null; assertActive(); }
    const port = reservation.port;
    phase = 'https'; state({ state: 'starting', username: me.username });
    log('Подключаем игру к Telegram…'); debug('Tunnel provider: serveo.net, Node SSH port 443 (no child process).');
    const binary = await (options.ensureBinary || (async () => null))({ root, log, env: input });
    if (closed) throw new Error('Запуск остановлен.');
    const openTunnel = () => (options.startTunnel || startNodeTunnel)(binary, 'http://127.0.0.1:' + port,
      { root, env: input, provider, directory: path.join(directory, 'tunnel'), log: debug });
    let publicURL;
    tunnel = openTunnel();
    try {
      publicURL = await tunnel.url;
    } catch (primaryError) {
      if (primaryError.code !== 'SSH_AUTH') throw primaryError;
      await tunnel.stop();
      assertActive();
      provider = 'localhost';
      state({ state: 'starting', username: me.username });
      log(primaryError.message + ' Подключаем резервный адрес через localhost.run.');
      tunnel = openTunnel();
      try {
        publicURL = await tunnel.url;
      } catch (backupError) {
        backupError.message = primaryError.message + ' Резервный localhost.run: ' + backupError.message;
        backupError.tunnelProvider = provider;
        throw backupError;
      }
    }
    options.setConnection?.({ baseURL: publicURL, url: null, browserReviewRequired: !!tunnel.browserReviewRequired });
    log('Адрес получен. Проверяем, открывается ли по нему сама игра.');
    await reservation.close(); reservation = null;
    if (closed) throw new Error('Запуск остановлен.');
    const env = { ...input, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: directory, PUBLIC_URL: publicURL,
      ENABLE_REAL_PAYMENTS: 'false', ENABLE_PAYMENTS: 'false', PAYMENTS_OWNER_APPROVED: 'false', ALLOW_DEV_AUTH: 'false' };
    log('Запускаем сервер игры…');
    running = await (options.startProduction || startProduction)({ env, monitor: false, startBot: !options.managedBot, log: debug });
    if (closed) { await running.close(); running = null; assertActive(); }
    let terminalError;
    const failure = new Promise((_, reject) => {
      const failed = error => { terminalError = error; reject(error); };
      tunnel.exited.then(failed, failed); (options.managedBotFailure || running.botFailure).then(failed, failed);
    });
    // Attach a handler immediately; the same promise is awaited throughout startup.
    failure.catch(() => {});
    log('Проверяем доступность игры…');
    phase = 'public_checks';
    let report, lastReason = 'HTTPS ещё запускается.';
    const deadline = Date.now() + (options.readinessTimeout || 240000);
    while (!closed && Date.now() < deadline) {
      report = await Promise.race([running.runDiagnostics(), failure]);
      if (terminalError) throw terminalError;
      const runtime = running.app.health().bot_runtime;
      if (report && diagnosticExitCode(report) === 0 && report.miniApp?.applicationReady === true &&
        report.miniApp?.probes?.websocket?.state === 'unauthorized_expected' && runtime.ready) break;
      lastReason = report?.bot?.reason || report?.miniApp?.reason || runtime.hint || 'Ожидаем доступность HTTPS.';
      log('Ещё не готово: ' + lastReason);
      await Promise.race([(options.delay || delay)(3000), failure]);
    }
    if (closed) throw new Error('Запуск остановлен.');
    if (!report || diagnosticExitCode(report) !== 0 || report.miniApp?.applicationReady !== true ||
      report.miniApp?.probes?.websocket?.state !== 'unauthorized_expected' || !running.app.health().bot_runtime.ready) {
      throw new Error('Mini App не прошёл проверку: ' + lastReason + '\nПодробности: data/telegram-launch.log и data/diagnostics.json.');
    }
    log('Добавляем кнопку игры в Telegram…');
    phase = 'bot_menu';
    if (terminalError) throw terminalError;
    await Promise.race([(options.connectBot || connectBot)(env, { diagnose: async () => report }), failure]);
    assertActive();
    if (terminalError) throw terminalError;
    (options.saveURL || savePublicURL)(root, publicURL);
    options.setConnection?.({ baseURL: publicURL, url: publicURL, browserReviewRequired: !!tunnel.browserReviewRequired });
    phase = 'ready';
    state({ state: 'ready', startedAt: new Date().toISOString(), username: me.username, publicURL, port, botReady: true, httpsReady: true, browserReviewRequired: !!tunnel.browserReviewRequired });
    log('\nГОТОВО\nБот: https://t.me/' + me.username + '\nОткрой бота → /start → ИГРАТЬ В LEURA.\nHTTPS: ' + publicURL +
      '\nБот: работает. Mini App: HTTPS и файлы проверены.\nПлатежи: выключены. Сохранения: папка data/.\nПроверку на телефоне выполни открытием игры из бота.');
    if (tunnel.browserReviewRequired) log('При первом входе Serveo может показать предупреждение о внешнем сайте. Прочитай его в Telegram и продолжай только при согласии открыть игру.');
    const monitor = setInterval(() => running.runDiagnostics().catch(error => debug(error.message)), 240000);
    monitor.unref();
    return { publicURL, username: me.username, running, tunnel,
      failure, close: async () => {
        clearInterval(monitor);
        if (!closed) state({ state: terminalError ? 'error' : 'stopped',
          ...(terminalError ? { code: terminalError.code || 'CONNECTION_STOPPED', reason: safeLog(terminalError.message, input.BOT_TOKEN) } : {}) });
        await close();
      } };
  } catch (error) {
    error.tunnelProvider = provider;
    state({ state: 'error', code: error.code || 'STARTUP_FAILED', reason: safeLog(error.message, input.BOT_TOKEN) });
    await close(); throw error;
  }
}

async function startLocalTelegram(options = {}) {
  const root = options.root || path.resolve(__dirname, '..'), input = options.env || process.env;
  const directory = path.resolve(input.DATA_DIR || path.join(root, 'data'));
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const logfile = path.join(directory, 'telegram-launch.log');
  fs.writeFileSync(logfile, `LEURA ${version} · Telegram с этого компьютера\n`);
  const log = value => { const clean = safeLog(value, input.BOT_TOKEN); if (fs.statSync(logfile).size < 512000) fs.appendFileSync(logfile, clean + '\n'); (options.log || console.log)(clean); };
  const controller = new AbortController();
  const stopped = new Promise(resolve => controller.signal.addEventListener('abort', resolve, { once: true }));
  let closed = false, botReady = false, tokenValid = false, botTask, loopTask, pendingClose, game, closePromise, connection = { url: null, baseURL: '' };
  const state = extra => atomicJSON(path.join(directory, 'local-telegram.json'), {
    version, checkedAt: new Date().toISOString(), state: closed ? 'stopped' : 'bot_only', phase: 'https',
    botTokenValid: tokenValid, botReady: botReady && !closed, httpsReady: false, phoneVerified: false,
    paymentsEnabled: false, tunnelProvider: 'serveo', ...extra
  });
  function close() {
    if (closePromise) return closePromise;
    closed = true; controller.abort(); connection = { url: null, baseURL: '' };
    closePromise = (async () => {
      await Promise.allSettled([pendingClose?.(), game?.close()]);
      await Promise.allSettled([botTask, loopTask]);
      botReady = false; state({ state: 'stopped', phase: 'stopped' });
    })();
    return closePromise;
  }
  state({ state: 'starting', phase: 'bot' });
  options.onCloseReady?.(close);
  const active = () => { if (closed) throw new Error('Запуск остановлен.'); };
  const pause = ms => new Promise(resolve => {
    const done = () => { clearTimeout(timer); controller.signal.removeEventListener('abort', done); resolve(); };
    const timer = setTimeout(done, ms); controller.signal.addEventListener('abort', done, { once: true });
    if (controller.signal.aborted) done();
  });
  try {
    log(`LEURA ${version} by DAKSI · Telegram с этого компьютера\nОставь это окно открытым. Остановка: Ctrl+C.`);
    if (!/^\d+:[a-z0-9_-]+$/i.test(input.BOT_TOKEN || '')) throw new Error('Открой SETUP_TELEGRAM.bat и вставь токен в поле «Токен».');
    const call = options.telegramCall || telegramCall;
    log('Проверяем бота Telegram…');
    const me = await call(input.BOT_TOKEN, 'getMe'); active(); tokenValid = true;
    const hook = await call(input.BOT_TOKEN, 'getWebhookInfo'); active();
    if (hook.url) throw new Error('У бота настроен webhook другого запуска. Существующая интеграция сохранена; сначала останови прежний запуск.');
    let announce;
    const ready = new Promise(resolve => { announce = resolve; });
    const env = { ...input, DATA_DIR: directory, PUBLIC_URL: '', ALLOW_DEV_AUTH: 'false',
      ENABLE_REAL_PAYMENTS: 'false', ENABLE_PAYMENTS: 'false', PAYMENTS_OWNER_APPROVED: 'false' };
    botTask = (options.runBot || runPollingBot)({ env, signal: controller.signal, log,
      getConnection: () => connection, onReady: () => { botReady = true; announce(); },
      onStatus: runtime => {
        const next = runtime.state === 'polling';
        if (next === botReady) return;
        botReady = next;
        if (!closed) {
          const file = path.join(directory, 'local-telegram.json');
          let current = {}; try { current = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
          atomicJSON(file, { ...current, checkedAt: new Date().toISOString(), botReady });
        }
      } });
    const failure = Promise.resolve(botTask).then(() => { throw new Error('Приём команд бота остановлен.'); }, error => { throw error; });
    failure.catch(() => {});
    let readyTimer;
    try {
      await Promise.race([ready, failure, new Promise((_, reject) => { readyTimer = setTimeout(() => reject(new Error('Telegram не подтвердил приём команд за 45 секунд.')), options.botTimeout || 45000); })]);
    } finally { clearTimeout(readyTimer); }
    active();
    log(`БОТ РАБОТАЕТ: https://t.me/${me.username}\nУже можно отправить /start. Подключение игры проверяется отдельно.`);
    state({ username: me.username });
    const park = () => (options.parkBotMenu || parkBotMenu)(env, me.id, { telegramCall: call }).catch(error => log('Не удалось скрыть старую кнопку игры: ' + error.message));
    await park(); active();
    let first;
    const firstAttempt = new Promise(resolve => { first = resolve; });
    loopTask = (async () => {
      while (!closed) {
        let instance;
        try {
          instance = await startGameConnection({ ...options, root, env: input, appendLog: true, knownBot: me, knownHook: hook,
            managedBot: true, managedBotFailure: failure, isBotReady: () => botReady && !closed,
            log: options.log || console.log, setConnection: value => { connection = value; },
            onCloseReady: fn => { pendingClose = fn; } });
          game = instance; first();
          await Promise.race([instance.failure, failure, stopped]);
        } catch (error) {
          if (!closed) {
            connection = { url: null, baseURL: '' };
            state({ tunnelProvider: error.tunnelProvider || 'serveo', code: error.code || 'MINI_APP_UNAVAILABLE', reason: safeLog(error.message, input.BOT_TOKEN), username: me.username });
            log('Бот продолжает работать. Игра пока недоступна: ' + (error.code ? '[' + error.code + '] ' : '') + error.message);
            log('Повтор подключения через 30 секунд. Окно можно оставить открытым.');
          }
        } finally {
          connection = { url: null, baseURL: '' };
          await instance?.close(); game = null; pendingClose = null; first();
          if (instance && !closed) await park();
        }
        if (!closed) await Promise.race([pause(options.retryDelay ?? 30000), failure]);
      }
    })();
    loopTask.catch(() => {});
    // A fatal bot error stops retrying; tunnel errors alone never kill polling.
    failure.catch(() => { if (!closed) close(); });
    await Promise.race([firstAttempt, failure]); active();
    return { username: me.username, failure, close, get publicURL() { return connection.url; },
      get running() { return game?.running; }, get tunnel() { return game?.tunnel; } };
  } catch (error) {
    await close(); state({ state: 'error', code: error.code || 'BOT_START_FAILED', reason: safeLog(error.message, input.BOT_TOKEN) });
    throw error;
  }
}
if (require.main === module) {
  let close, stopping = false;
  const stop = async () => { if (stopping) return; stopping = true; await close?.(); process.exit(0); };
  process.once('SIGINT', stop); process.once('SIGTERM', stop);
  startLocalTelegram({ onCloseReady: fn => { close = fn; } }).then(async instance => {
    close = instance.close;
    try { await instance.failure; } catch (error) { if (!stopping) console.error('\nСоединение остановлено: ' + safeLog((error.code ? '[' + error.code + '] ' : '') + error.message, process.env.BOT_TOKEN)); }
    await instance.close(); if (!stopping) process.exitCode = 1;
  }).catch(error => { if (!stopping) { console.error('\nНе удалось запустить: ' + safeLog((error.code ? '[' + error.code + '] ' : '') + error.message, process.env.BOT_TOKEN)); process.exitCode = 1; } });
}
module.exports = { startLocalTelegram, startGameConnection, reservePort, savePublicURL };
