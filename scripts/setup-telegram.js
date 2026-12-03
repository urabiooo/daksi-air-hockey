'use strict';
const { privateIP } = require('./diagnose');
const net = require('node:net');

/** Pure offline inspection. It does not perform DNS, API requests or writes. */
function validateConfig(env = process.env) {
  const problems = [], warnings = [];
  const bot = { configured: Boolean(env.BOT_TOKEN), formatValid: /^\d+:[a-z0-9_-]+$/i.test(env.BOT_TOKEN || '') };
  if (!bot.configured) problems.push('Укажи BOT_TOKEN в локальном .env.');
  else if (!bot.formatValid) problems.push('BOT_TOKEN имеет неверный формат. Значение скрыто.');
  const publicUrl = { configured: Boolean(env.PUBLIC_URL), formatValid: false };
  try {
    const url = new URL(env.PUBLIC_URL);
    const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    const local = hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local') || (!hostname.includes('.') && !net.isIP(hostname)) || (net.isIP(hostname) && privateIP(hostname));
    publicUrl.formatValid = url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash && !local;
    if (publicUrl.formatValid) { publicUrl.origin = url.origin; if (url.pathname !== '/') warnings.push('PUBLIC_URL содержит путь. Проверь относительные JS/WASM-файлы через diagnose.'); }
  } catch {}
  if (!publicUrl.formatValid) problems.push('PUBLIC_URL должен быть публичным HTTPS-адресом без query, пароля и #. DNS здесь не проверяется.');
  if (env.ALLOW_DEV_AUTH !== 'false') warnings.push('Перед публичным запуском установи ALLOW_DEV_AUTH=false.');
  const payments = { requested: env.ENABLE_REAL_PAYMENTS === 'true', ownerApproved: env.PAYMENTS_OWNER_APPROVED === 'true', secretConfigured: Boolean(env.TELEGRAM_WEBHOOK_SECRET), enabledByConfig: false };
  if (payments.requested) {
    if (!payments.ownerApproved) problems.push('Платежи запрошены без PAYMENTS_OWNER_APPROVED=true; оставь оба флага false до отдельного согласования.');
    if (!/^[a-z0-9_-]{24,256}$/i.test(env.TELEGRAM_WEBHOOK_SECRET || '')) problems.push('Для платежей нужен webhook secret из 24–256 допустимых символов. Значение скрыто.');
    payments.enabledByConfig = payments.ownerApproved && bot.formatValid && /^[a-z0-9_-]{24,256}$/i.test(env.TELEGRAM_WEBHOOK_SECRET || '');
    warnings.push('Платёжная конфигурация требует единого webhook. Этот помощник ничего не включает и не проверяет оплату.');
  }
  return {
    mode: 'offline', status: problems.length ? 'incomplete' : 'ready_for_network_check', networkChecked: false,
    bot, publicUrl, payments, problems, warnings,
    steps: ['Настрой .env вручную; не отправляй токен в чат и не добавляй его в public/.', 'После отдельного разрешения на размещение настрой HTTPS reverse proxy с WebSocket Upgrade.', 'В BotFather укажи HTTPS-адрес Mini App и меню этого же бота.', 'Запусти npm run diagnose для независимых проверок бота, API и файлов приложения.', 'При отключённых платежах запусти npm run bot; проверь /start и кнопку Mini App.', 'Проверь телефон через мобильный интернет и Telegram Desktop. Эти проверки не заменяются localhost.']
  };
}
if (require.main === module) {
  const result = validateConfig();
  console.log('LEURA · настройка Telegram Mini App');
  console.log('Проверка формата конфигурации на этом компьютере.');
  console.log('Токен бота: '+(result.bot.formatValid?'формат верный, Bot API ещё не проверен':'не указан или неверный формат'));
  console.log('HTTPS-адрес: '+(result.publicUrl.formatValid?'формат верный, доступность ещё не проверена':'не указан или неверный формат'));
  console.log('Реальные платежи: '+(result.payments.requested?'запрошены в конфигурации':'выключены'));
  for(const problem of result.problems)console.log('Нужно исправить: '+problem);
  for(const warning of result.warnings)console.log('Примечание: '+warning);
  if(!result.problems.length)console.log('Формат настройки принят. После разрешённого размещения запусти DIAGNOSE.bat, затем START_BOT.bat.');
  if (result.problems.length) process.exitCode = 1;
}
module.exports = { validateConfig };
