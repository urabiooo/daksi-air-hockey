'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { telegramCall } = require('../server/telegram');
const { diagnose, diagnosticExitCode } = require('./diagnose');
const { productionEnvironment, safeLog } = require('./start-production');
const { atomicJSON } = require('./telegram-bot');
const { tunnelProbeHeaders } = require('./tunnel-probe-headers');

const COMMANDS = [
  ['start', 'Открыть LEURA'], ['play', 'Играть в аэрохоккей'], ['profile', 'Мой профиль'],
  ['rank', 'Мой рейтинг'], ['shop', 'Магазин'], ['roulette', 'Рулетка'], ['help', 'Помощь']
].map(([command, description]) => ({ command, description }));

async function connectBot(input = process.env, dependencies = {}) {
  const env = productionEnvironment(input);
  const call = (method, body) => (dependencies.telegramCall || telegramCall)(env.BOT_TOKEN, method, body);
  const report = await (dependencies.diagnose || diagnose)(env);
  if (diagnosticExitCode(report) !== 0 || report.bot?.state !== 'ready' || report.miniApp?.applicationReady !== true ||
    report.miniApp?.probes?.websocket?.state !== 'unauthorized_expected') {
    throw new Error('Бот, публичный HTTPS, файлы игры или маршрут WSS не прошли проверку. Меню бота сохранено без изменений.');
  }
  const healthResponse = await (dependencies.fetch || fetch)(new URL('/api/health', env.PUBLIC_URL), {
    redirect: 'error', signal: AbortSignal.timeout(12000), headers: tunnelProbeHeaders(env.PUBLIC_URL)
  });
  const health = healthResponse.ok ? await healthResponse.json() : null;
  if (health?.service !== 'LEURA' || health?.server?.ready !== true || health?.bot_runtime?.ready !== true ||
    health?.dev_auth !== false || health?.payments?.enabled !== false) {
    throw new Error('Публичный сервер ещё не подтвердил обработчик бота и безопасную конфигурацию. Меню не изменено.');
  }
  const me = await call('getMe');
  const webhook = await call('getWebhookInfo');
  if (webhook.url) throw new Error('У бота есть webhook. Существующая интеграция сохранена; этот запуск использует polling.');
  const previous = { menu: await call('getChatMenuButton'), commands: await call('getMyCommands') };
  const known = new Set(COMMANDS.map(item => item.command));
  const commands = [...COMMANDS, ...previous.commands.filter(item => !known.has(item.command))];
  if (commands.length > 100) throw new Error('У бота слишком много команд. Существующее меню не изменено.');
  const launch = new URL(env.PUBLIC_URL); launch.searchParams.set('leura', 'lobby');
  const menu = { type: 'web_app', text: 'ИГРАТЬ В LEURA', web_app: { url: launch.href } };
  fs.mkdirSync(env.DATA_DIR, { recursive: true, mode: 0o700 });
  const backup = path.join(env.DATA_DIR, `bot-menu-before-${me.id}.json`);
  // Preserve the original settings even when a deployment is retried.
  if (!fs.existsSync(backup)) atomicJSON(backup, { botId: String(me.id), savedAt: new Date().toISOString(), ...previous });
  await call('setMyCommands', { commands });
  await call('setChatMenuButton', { menu_button: menu });
  const actual = await call('getChatMenuButton');
  if (actual.type !== 'web_app' || actual.web_app?.url !== menu.web_app.url) throw new Error('Telegram не подтвердил адрес кнопки. Проверь меню бота.');
  atomicJSON(path.join(env.DATA_DIR, 'bot-connection.json'), { botId: String(me.id), username: me.username,
    publicUrl: env.PUBLIC_URL, checkedAt: new Date().toISOString(), menuConfirmed: true,
    publicAssetsConfirmed: true, deviceVerified: false, paymentsEnabled: false });
  return { username: me.username, url: env.PUBLIC_URL, menuConfirmed: true, deviceVerified: false };
}
async function parkBotMenu(input, botId, dependencies = {}) {
  if (!/^\d+$/.test(String(botId))) throw new Error('Некорректный ID бота.');
  const call = (method, body) => (dependencies.telegramCall || telegramCall)(input.BOT_TOKEN, method, body);
  const menu = await call('getChatMenuButton');
  if (menu.type !== 'web_app') return;
  const directory = input.DATA_DIR || path.join(__dirname, '../data'); fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const backup = path.join(directory, `bot-menu-before-${botId}.json`);
  if (!fs.existsSync(backup)) atomicJSON(backup, { botId: String(botId), savedAt: new Date().toISOString(), menu, commands: await call('getMyCommands') });
  await call('setChatMenuButton', { menu_button: { type: 'commands' } });
}
if (require.main === module) connectBot().then(result => console.log(JSON.stringify(result, null, 2)))
  .catch(error => { console.error(safeLog(error.message, process.env.BOT_TOKEN)); process.exitCode = 1; });
module.exports = { connectBot, parkBotMenu, COMMANDS };
