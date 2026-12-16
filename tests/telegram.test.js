'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const { validateInitData, validatePayment, validatePreCheckout, verifyWebhookSecret } = require('../server/telegram');
const { privateIP, publicHttpsURL, diagnose } = require('../scripts/diagnose');
const { paymentsRequested, createUpdateProcessor } = require('../scripts/telegram-bot');
const TOKEN = '123456:test_token_for_unit_test';
const NOW = 1800000000000;
function signed(overrides = {}) {
  const p = new URLSearchParams({ auth_date: String(NOW / 1000), user: JSON.stringify({ id: 1234567890123, first_name: 'Дакси', username: 'daksi' }), query_id: 'test-query', ...overrides });
  const check = [...p].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(TOKEN).digest();
  p.set('hash', createHmac('sha256', secret).update(check).digest('hex'));
  return p.toString();
}
test('Telegram HMAC validates unicode identity and full size safe user ID', () => {
  assert.deepEqual(validateInitData(signed(), TOKEN, { now: NOW }), { id: '1234567890123', name: 'Дакси', username: 'daksi', photo: '', authDate: NOW / 1000 });
});
test('Telegram signature field remains part of bot-token HMAC', () => {
  assert.equal(validateInitData(signed({ signature: 'some_ED25519_signature' }), TOKEN, { now: NOW }).name, 'Дакси');
});
test('Tampering and another bot token fail', () => {
  assert.throws(() => validateInitData(signed().replace('test-query', 'tampered'), TOKEN, { now: NOW }));
  assert.throws(() => validateInitData(signed(), `${TOKEN}x`, { now: NOW }));
});
test('Expired and future initData fail', () => {
  assert.throws(() => validateInitData(signed({ auth_date: String(NOW / 1000 - 3601) }), TOKEN, { now: NOW }));
  assert.throws(() => validateInitData(signed({ auth_date: String(NOW / 1000 + 31) }), TOKEN, { now: NOW }));
  assert.equal(validateInitData(signed({ auth_date: String(NOW / 1000 - 3599) }), TOKEN, { now: NOW }).name, 'Дакси');
});
test('Duplicate, oversized, missing, bot and invalid identity payloads fail', () => {
  for (const value of [`${signed()}&user=x`, 'x'.repeat(16385), signed({ user: '{}' }), signed({ user: '{' }), signed({ user: JSON.stringify({ id: 1, first_name: 'bot', is_bot: true }) }), signed({ user: JSON.stringify({ id: 1.1, first_name: 'invalid' }) }), `${signed()}&hash=xx`, 'foo=%xx']) assert.throws(() => validateInitData(value, TOKEN, { now: NOW }));
});
const invoice = { payload: 'invoice-1', telegramId: '123', stars: 10 };
const update = { message: { from: { id: 123 }, successful_payment: { currency: 'XTR', total_amount: 10, invoice_payload: 'invoice-1', telegram_payment_charge_id: 'charge-1' } } };
test('Payment validation returns verified immutable credit identity', () => {
  assert.deepEqual(validatePayment(update, invoice), { chargeId: 'charge-1', payload: 'invoice-1', telegramId: '123', stars: 10 });
  assert.equal(validatePreCheckout({ ...update.message.successful_payment, from: { id: 123 } }, invoice), true);
});
test('Wrong payment owner, amount, payload, currency and recurrence fail', () => {
  for (const mismatch of [{ currency: 'USD' }, { total_amount: 9 }, { invoice_payload: 'other' }, { telegram_payment_charge_id: '' }, { is_recurring: true }]) assert.throws(() => validatePayment({ message: { ...update.message, successful_payment: { ...update.message.successful_payment, ...mismatch } } }, invoice));
  assert.throws(() => validatePayment({ message: { ...update.message, from: { id: 456 } } }, invoice));
  assert.throws(() => validatePayment({}, invoice));
});
test('Webhook secret is required, length guarded and compared exactly', () => {
  const secret = 'a'.repeat(32);
  assert.equal(verifyWebhookSecret(secret, secret), true);
  assert.equal(verifyWebhookSecret(`${secret}x`, secret), false);
  assert.equal(verifyWebhookSecret('b'.repeat(32), secret), false);
  assert.equal(verifyWebhookSecret('', ''), false);
});
test('Public readiness refuses local addresses and insecure URLs', async () => {
  for (const address of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.16.0.1', '100.64.0.1', '::1', 'fd00::1', '::ffff:127.0.0.1']) assert.equal(privateIP(address), true);
  for (const url of ['http://example.com', 'https://localhost', 'https://127.0.0.1', 'https://[::1]', 'https://user:pass@example.com']) await assert.rejects(publicHttpsURL(url));
  await assert.rejects(publicHttpsURL('https://example.com', async () => [{ address: '192.168.0.1' }]));
  assert.equal((await publicHttpsURL('https://example.com', async () => [{ address: '93.184.216.34' }])).hostname, 'example.com');
});
test('Missing configuration remains unverified independently without network requests', async () => {
  const original = global.fetch;
  global.fetch = () => { throw new Error('Unexpected network call'); };
  try {
  const result = await diagnose({});
  assert.equal(result.bot.state, 'not_configured');
  assert.equal(result.miniApp.state, 'not_configured');
  assert.equal(result.device.state, 'not_tested');
  } finally { global.fetch = original; }
});
test('Polling refuses modern and legacy payment enable flags even before owner approval', () => {
  assert.equal(paymentsRequested({}), false);
  assert.equal(paymentsRequested({ ENABLE_REAL_PAYMENTS: 'false', PAYMENTS_OWNER_APPROVED: 'false' }), false);
  assert.equal(paymentsRequested({ ENABLE_REAL_PAYMENTS: 'true', PAYMENTS_OWNER_APPROVED: 'false' }), true);
  assert.equal(paymentsRequested({ ENABLE_REAL_PAYMENTS: 'true', PAYMENTS_OWNER_APPROVED: 'true' }), true);
  assert.equal(paymentsRequested({ ENABLE_PAYMENTS: 'true' }), true);
});

test('Telegram challenge deep links preserve the challenge ID in the Mini App URL',async()=>{
 const checkpoint={offset:0,handled:[]},challengeId='a'.repeat(32);let sent;
 const process=createUpdateProcessor({botId:42,username:'test_daksi_bot',getConnection:()=>({url:'https://leura.example/game'}),checkpoint,persist:()=>{},call:async(method,args)=>{if(method==='sendMessage')sent=args;if(method==='setChatMenuButton')return true;return true;}});
 await process({update_id:1,message:{chat:{id:77,type:'private'},from:{id:77},text:'/start challenge_'+challengeId}});
 const url=sent.reply_markup.inline_keyboard[0][0].web_app.url;
 assert.equal(new URL(url).searchParams.get('challenge'),challengeId);
 assert.equal(new URL(url).searchParams.get('launch'),'telegram');
});
