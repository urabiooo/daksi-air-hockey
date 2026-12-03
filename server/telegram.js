'use strict';
const { createHmac, timingSafeEqual } = require('node:crypto');

function reject(message) { const error = new Error(message); error.status = 401; throw error; }

/** Validate raw Telegram.WebApp.initData on the trusted backend only.
 * now is milliseconds; auth_date and maxAge/futureSkew are seconds.
 * HMAC covers every field except hash, including signature when supplied.
 */
function validateInitData(initData, token, { now = Date.now(), maxAge = 3600, futureSkew = 30 } = {}) {
  if (typeof token !== 'string' || !token) reject('Telegram авторизация не настроена');
  if (typeof initData !== 'string' || !initData || Buffer.byteLength(initData) > 16384) reject('Некорректные данные Telegram');
  if (/%(?![0-9a-f]{2})/i.test(initData)) reject('Некорректное кодирование данных');
  const params = new URLSearchParams(initData);
  const fields = new Map();
  for (const [key, value] of params) {
    if (!/^[a-z_]+$/.test(key) || fields.has(key) || /[\r\n]/.test(key)) reject('Повторяющиеся или некорректные поля');
    fields.set(key, value);
  }
  const hash = fields.get('hash');
  if (typeof hash !== 'string' || !/^[0-9a-f]{64}$/i.test(hash)) reject('Некорректная подпись Telegram');
  fields.delete('hash');
  const check = [...fields].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(token).digest();
  const expected = createHmac('sha256', secret).update(check).digest();
  if (!timingSafeEqual(Buffer.from(hash, 'hex'), expected)) reject('Подпись Telegram не совпадает');
  const authDate = fields.get('auth_date');
  if (!/^\d{1,12}$/.test(authDate || '')) reject('Некорректное время авторизации');
  const seconds = Number(authDate), nowSeconds = Math.floor(now / 1000);
  if (!Number.isSafeInteger(seconds) || seconds > nowSeconds + futureSkew || seconds < nowSeconds - maxAge) reject('Сессия Telegram устарела. Открой Mini App заново.');
  let user;
  try { user = JSON.parse(fields.get('user')); } catch { reject('Не найден пользователь Telegram'); }
  if (!user || Array.isArray(user) || !Number.isSafeInteger(user.id) || user.id <= 0 || user.is_bot === true || typeof user.first_name !== 'string') reject('Некорректный пользователь Telegram');
  const name = [user.first_name, typeof user.last_name === 'string' ? user.last_name : ''].join(' ').replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 80) || 'Игрок';
  const username = typeof user.username === 'string' && /^[a-z0-9_]{1,64}$/i.test(user.username) ? user.username : '';
  return { id: String(user.id), name, username, photo:require('./identity').safePhoto(user.photo_url), authDate: seconds };
}

async function telegramCall(token, method, body = {}, { timeout = 12000, signal } = {}) {
  if (typeof token !== 'string' || !/^\d+:[a-z0-9_-]+$/i.test(token)) throw new Error('BOT_TOKEN не настроен или имеет неверный формат');
  if (!/^[a-z][a-z0-9]+$/i.test(method)) throw new Error('Некорректный метод Telegram');
  let response;
  try {
    // MenuButton is a JSON-serialized parameter. Use the form encoding verified
    // against the live Bot API, including for restoring a chat's default menu.
    const menuForm=method==='setChatMenuButton';
    const encoded=menuForm?new URLSearchParams(Object.entries(body).filter(([,v])=>v!==undefined).map(([k,v])=>[k,v&&typeof v==='object'?JSON.stringify(v):String(v)])):JSON.stringify(body);
    response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST', headers: { 'Content-Type': menuForm?'application/x-www-form-urlencoded':'application/json' }, body: encoded,
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeout)]) : AbortSignal.timeout(timeout), redirect: 'error'
    });
  } catch (error) {
    const code = error?.cause?.code || error?.code || error?.name || 'NETWORK';
    throw new Error(`Telegram: ошибка соединения (${String(code).replace(/[^a-z0-9_]/gi, '').slice(0, 50)})`);
  }
  let data;
  try { data = await response.json(); } catch { throw new Error(`Telegram: некорректный JSON, HTTP ${response.status}`); }
  if (!response.ok || data?.ok !== true) {
    // Never return request URLs or bot token in diagnostics.
    const description = String(data?.description || 'Запрос отклонён').replaceAll(token, '[redacted]').slice(0, 200);
    const error = new Error(`Telegram: ${description} (HTTP ${response.status})`);
    error.telegramCode = data?.error_code;
    error.retryAfter = Math.min(60, Math.max(1, Number(data?.parameters?.retry_after) || 1));
    throw error;
  }
  return data.result;
}

function validatePreCheckout(query, invoice) {
  if (!query || !invoice || !Number.isSafeInteger(invoice.stars) || invoice.stars <= 0 || !invoice.payload || !invoice.telegramId) throw new Error('Счёт не найден');
  if (query.currency !== 'XTR' || query.total_amount !== invoice.stars || query.invoice_payload !== invoice.payload || String(query.from?.id) !== String(invoice.telegramId)) throw new Error('Данные платежа не соответствуют счёту');
  return true;
}

function validatePayment(update, invoice) {
  const message = update?.message;
  const payment = message?.successful_payment;
  if (!payment) throw new Error('Нет подтверждения successful_payment');
  validatePreCheckout({ ...payment, from: message.from }, invoice);
  if (payment.is_recurring || payment.is_first_recurring) throw new Error('Повторяющаяся подписка не поддерживается этим счётом');
  if (typeof payment.telegram_payment_charge_id !== 'string' || !payment.telegram_payment_charge_id || payment.telegram_payment_charge_id.length > 256) throw new Error('Некорректный идентификатор платежа');
  return { chargeId: payment.telegram_payment_charge_id, payload: invoice.payload, telegramId: String(invoice.telegramId), stars: invoice.stars };
}

function verifyWebhookSecret(actual, expected) {
  if (typeof actual !== 'string' || typeof expected !== 'string' || !expected || expected.length < 24) return false;
  const a = Buffer.from(actual), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

module.exports = { validateInitData, telegramCall, validatePreCheckout, validatePayment, verifyWebhookSecret };
