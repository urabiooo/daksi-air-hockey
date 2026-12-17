'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { telegramCall } = require('../server/telegram');
const { publicHttpsURL } = require('./diagnose');
const {launchURL,restoreOwnMenu,label:launchLabel}=require('../server/bot-launch');

function atomicJSON(file, value) {
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(value), { mode: 0o600 }); fs.renameSync(temp, file);
}

function loadCheckpoint(directory, botId) {
  if (!/^\d+$/.test(String(botId))) throw new Error('Telegram вернул некорректный ID бота');
  const file = path.join(directory, `bot-offset-${botId}.json`);
  let checkpoint = { version: 2, botId: String(botId), offset: 0, handled: [] };
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (saved.version === 2 && saved.botId === String(botId) && Number.isSafeInteger(saved.offset) && saved.offset >= 0) {
      checkpoint = { version: 2, botId: String(botId), offset: saved.offset, handled: Array.isArray(saved.handled) ? saved.handled.filter(id => Number.isSafeInteger(id) && id >= 0).slice(-128) : [] };
    }
  } catch (error) { if (error.code && error.code !== 'ENOENT') throw error; }
  return { file, checkpoint };
}

function acquireBotLock(directory, botId, isAlive = pid => { try { process.kill(pid, 0); return true; } catch (error) { return error.code !== 'ESRCH'; } }, instanceId = process.env.RENDER_INSTANCE_ID || '') {
  if (!/^\d+$/.test(String(botId))) throw new Error('Некорректный ID бота');
  const file = path.join(directory, `bot-${botId}.lock`), nonce = randomUUID();
  for (let attempt = 0; attempt < 2; attempt++) {
    try { fs.writeFileSync(file, JSON.stringify({ pid: process.pid, nonce, instanceId }), { flag: 'wx', mode: 0o600 }); break; }
    catch (error) {
      if (error.code !== 'EEXIST') throw error;
      let previous; try { previous = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { throw new Error('Файл блокировки бота повреждён. Проверь, что процесс остановлен, и удали его вручную.'); }
      const sameInstance = !instanceId || !previous.instanceId || previous.instanceId === instanceId;
      if (!Number.isSafeInteger(previous.pid) || previous.pid <= 0 || (sameInstance && isAlive(previous.pid)) || attempt) throw new Error('Этот бот уже запущен из этой папки. Останови второй процесс.');
      fs.unlinkSync(file);
    }
  }
  return () => { try { const current = JSON.parse(fs.readFileSync(file, 'utf8')); if (current.nonce === nonce) fs.unlinkSync(file); } catch {} };
}

function createUpdateProcessor({ botId, username, url, getConnection, checkpoint, persist, call }) {
  return async update => {
    if (!update || !Number.isSafeInteger(update.update_id) || update.update_id < 0) throw new Error('Некорректное обновление Telegram');
    if (update.update_id < checkpoint.offset || checkpoint.handled.includes(update.update_id)) return { skipped: true };
    const message = update.message;
    if (message?.successful_payment || update.pre_checkout_query) {
      const error = new Error('Получено платёжное обновление. Polling остановлен без его подтверждения: настрой единый платёжный webhook.'); error.fatal = true; throw error;
    }
    const callback = update.callback_query;
    const statusButton = callback?.data === 'leura_status' && callback.message?.chat?.type === 'private' &&
      String(callback.from?.id) === String(callback.message.chat.id);
    const command = statusButton ? 'start' : botCommand(message,username);
    let replied = false;
    if (command) {
      const connection = getConnection ? getConnection() : { url };
      const room=/^\/start(?:@[a-z0-9_]+)?\s+room_([0-9]{5}|[a-f0-9]{16})$/i.exec(message?.text||'');
      const challenge=/^\/start(?:@[a-z0-9_]+)?\s+challenge_([a-f0-9]{32})$/i.exec(message?.text||'');
      const target=connection.url?new URL(connection.url):null;
      if(target&&room)target.searchParams.set('room',room[1]);
      if(target&&challenge)target.searchParams.set('challenge',challenge[1]);
      const menu=botMenu(target?.href||connection.url,command,connection);
      if (statusButton) {
        try { await call('answerCallbackQuery', { callback_query_id: callback.id, text: connection.url ? 'Ссылка на игру готова' : 'Игра ещё подключается' }); }
        catch (error) { if (!(error.telegramCode === 400 && /query is too old|query id is invalid/i.test(error.message))) throw error; }
        if (callback.message.text !== menu.text || JSON.stringify(callback.message.reply_markup) !== JSON.stringify(menu.reply_markup)) {
          try { await call('editMessageText', { chat_id: callback.message.chat.id, message_id: callback.message.message_id, ...menu }); }
          catch (error) { if (!/message is not modified/i.test(error.message)) throw error; }
        }
      } else {
        await call('sendMessage', { chat_id: message.chat.id, ...menu });
        if(connection.url&&['start','play'].includes(command))await restoreOwnMenu(call,message);
      }
      replied = true;
    }
    const next = { ...checkpoint, offset: update.update_id + 1, handled: [...checkpoint.handled, update.update_id].slice(-128), botId: String(botId) };
    // Telegram sendMessage has no idempotency key. A crash between send and this
    // write can cause a repeated greeting; no payment/award is issued here.
    try { persist(next); } catch (error) { error.fatal = true; throw error; }
    Object.assign(checkpoint, next);
    return { replied, skipped: false };
  };
}

function botCommand(message,username='') {
  if(message?.chat?.type!=='private')return '';
  const command=/^\/(start|play|profile|rank|shop|roulette|help|app|menu|hockey|aero|leaders|prizes|vault)(?:@([a-z0-9_]+))?(?:\s|$)/i.exec(message.text||'');
  if(!command||(command[2]&&command[2].toLowerCase()!==(username||'').toLowerCase()))return '';
  const name=command[1].toLowerCase();
  return ({app:'start',menu:'start',hockey:'play',aero:'play',leaders:'rank',prizes:'rank',vault:'profile'})[name]||name;
}

function botMenu(baseURL,command='start',connection={}) {
  if (!baseURL) return { text: 'LEURA by DAKSI\n\nБот на связи. Игра пока недоступна — подключение ещё не установлено.\n\nКогда игра подключится, здесь появится кнопка входа. Нажми «Проверить подключение», чтобы обновить статус.',
    reply_markup: { inline_keyboard: [[{ text: 'Проверить подключение', callback_data: 'leura_status' }]] } };
  const route=({profile:'profile',rank:'rating',shop:'shop',roulette:'cases'})[command]||'lobby';
  const launch=(text,screen)=>({text,web_app:{url:launchURL(baseURL,screen).href}});
  const labels={lobby:launchLabel,profile:'Мой профиль ↗',rating:'Мой рейтинг ↗',shop:'Магазин ↗',cases:'Открыть рулетку ↗'};
  return {text:'LEURA by DAKSI\n\n1 × 1 · до 5 голов · твой путь к вершине.\nРейтинговые матчи с людьми. Тренировка с ИИ — отдельный режим.\n\nНик берём из Telegram. Рейтинг, коллекция и лэйры сохраняются в аккаунте.'+
    (['start','play'].includes(command)?'\n\nАктуальный вход — кнопка под этим сообщением. Старые сообщения могут содержать прежний адрес.':'')+
    (connection.browserReviewRequired ? '\n\nПеред первым входом сервис Serveo может показать предупреждение о внешнем сайте. Прочитай его; продолжай, только если согласен открыть игру.' : '')+
    (command==='help'?'\n\n/play — арена\n/rank — рейтинг\n/profile — профиль\n/shop — магазин\n/roulette — рулетка\n\nИмя меняется в настройках Telegram; затем открой Mini App заново.':''),
    reply_markup:{inline_keyboard:[[launch(labels[route],route)],[launch('Рейтинг','rating'),launch('Профиль','profile')],[launch('Магазин','shop'),launch('Рулетка','cases')]]}};
}

async function main(options = {}) {
  const env = options.env || process.env, token = env.BOT_TOKEN;
  if (!token) throw new Error('Добавь BOT_TOKEN в .env. Токен хранится только на сервере.');
  if (paymentsRequested(env)) throw new Error('При платежах нужен единый webhook-процесс. Long polling не запускается, чтобы не потерять платёжные обновления.');
  const controller = new AbortController();
  const call = (method, body, config = {}) => (options.call || ((m, b, c) => telegramCall(token, m, b, c)))(method, body, { ...config, signal: controller.signal });
  const log = value => (options.log || console.log)(String(value).replaceAll(token, '[redacted]'));
  let running = true, heartbeat, announced = false, firstPoll = true;
  const stop = () => { running = false; controller.abort(); };
  if (options.signal) { options.signal.addEventListener('abort', stop, { once: true }); if (options.signal.aborted) stop(); }
  else { process.on('SIGINT', stop); process.on('SIGTERM', stop); }
  let release;
  try {
  // Managed local startup deliberately has no URL until the public probes pass.
  const url = options.getConnection || !env.PUBLIC_URL ? null : await (options.validateURL || publicHttpsURL)(env.PUBLIC_URL);
  const getConnection = options.getConnection || (() => ({ url, baseURL: env.PUBLIC_URL || '' }));
  const info = await call('getWebhookInfo');
  if (info.url) throw new Error('У бота уже установлен webhook. Не запускай два способа получения обновлений одновременно. Существующий webhook сохранён.');
  const me = await call('getMe');
  const dataDir = path.resolve(env.DATA_DIR || path.join(__dirname, '../data'));
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const { file: offsetFile, checkpoint } = loadCheckpoint(dataDir, me.id);
  release = acquireBotLock(dataDir, me.id);
  const processUpdate = createUpdateProcessor({ botId: me.id, username: me.username, url, getConnection, checkpoint, persist: value => atomicJSON(offsetFile, value), call });
  const runtimeFile = path.join(dataDir, 'bot-runtime.json');
  const runtime = { botId: String(me.id), state: 'starting', miniAppVerified: false };
  const recordStatus = values => {
    const connection = getConnection();
    Object.assign(runtime, values, { updatedAt: new Date().toISOString(), miniAppVerified: !!connection.url,
      configFingerprint: createHash('sha256').update(token + '\0' + (connection.baseURL || env.PUBLIC_URL || '')).digest('hex') });
    atomicJSON(runtimeFile, runtime);
    options.onStatus?.({ ...runtime });
  };
  recordStatus({}); heartbeat = setInterval(() => { try { recordStatus({}); } catch (error) { log(error.message); stop(); } }, 5000); heartbeat.unref();
  log(`Bot API @${me.username || me.id} ответил. Запускаем приём команд независимо от HTTPS.`);
   while (running) {
    try {
      const updates = await call('getUpdates', { offset: checkpoint.offset, timeout: firstPoll ? 0 : 25, allowed_updates: ['message', 'callback_query'] }, { timeout: 35000 });
      if (!running) break;
      firstPoll = false;
      recordStatus({ state: 'polling', lastPollAt: new Date().toISOString(), lastError: null });
      if (!announced) { announced = true; options.onReady?.({ username: me.username, id: me.id }); }
      for (const update of updates) {
        const result = await processUpdate(update);
        if (!result.skipped) recordStatus({ lastUpdateAt: new Date().toISOString() });
      }
    } catch (error) {
      if (!running) break;
      recordStatus({ state: error.fatal || [401, 403, 409].includes(error.telegramCode) ? 'error' : 'retrying', lastError: error.message.replaceAll(token, '[redacted]').slice(0, 300) });
      if (error.fatal) throw error;
      log(error.message);
      if (error.telegramCode === 409) throw new Error('Другой процесс уже получает обновления этого бота. Останови дубликат.');
      if ([401, 403].includes(error.telegramCode)) throw new Error('Telegram отклонил доступ бота. Проверь токен и права; polling остановлен.');
      await new Promise(resolve => {
        const done = () => { clearTimeout(timer); controller.signal.removeEventListener('abort', done); resolve(); };
        const timer = setTimeout(done, Math.min(10000, (error.retryAfter || 2) * 1000));
        controller.signal.addEventListener('abort', done, { once: true }); if (controller.signal.aborted) done();
      });
    }
   }
   recordStatus({ state: 'stopped' });
  } finally {
    clearInterval(heartbeat); release?.();
    options.signal?.removeEventListener('abort', stop);
    if (!options.signal) { process.removeListener('SIGINT', stop); process.removeListener('SIGTERM', stop); }
  }
}
function paymentsRequested(env) {
  return [env.ENABLE_REAL_PAYMENTS, env.ENABLE_PAYMENTS].some(value => value === 'true' || value === '1');
}
if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { main, paymentsRequested, atomicJSON, loadCheckpoint, acquireBotLock, createUpdateProcessor, botMenu, botCommand };
