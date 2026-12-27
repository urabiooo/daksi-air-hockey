'use strict';
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const {createHash}=require('node:crypto');
const dns = require('node:dns/promises');
const { telegramCall } = require('../server/telegram');
const { tunnelProbeHeaders } = require('./tunnel-probe-headers');

function privateIP(ip) {
  if (net.isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || b === 0)) || (a === 198 && (b === 18 || b === 19));
  }
  const lower = ip.toLowerCase();
  if (lower.startsWith('::ffff:')) return privateIP(lower.slice(7));
  return lower === '::' || lower === '::1' || /^(fc|fd|fe[89ab]|ff)/.test(lower) || !net.isIP(ip);
}

async function publicHttpsURL(value, lookup = dns.lookup) {
  let url;
  try { url = new URL(value); } catch { throw new Error('PUBLIC_URL не настроен: нужен публичный HTTPS-адрес Mini App'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || url.search) throw new Error('PUBLIC_URL должен быть HTTPS без логина, пароля, query и #');
  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local') || !hostname.includes('.') && !net.isIP(hostname)) throw new Error('Локальный адрес не подтверждает доступность Mini App с телефона');
  if (net.isIP(hostname)) { if (privateIP(hostname)) throw new Error('PUBLIC_URL указывает на локальный или зарезервированный IP'); }
  else {
    let addresses;
    try { addresses = await lookup(hostname, { all: true }); } catch (error) { throw new Error(`DNS: ${error.code || 'не удалось определить адрес'}`); }
    if (!addresses.length || addresses.some(({ address }) => privateIP(address))) throw new Error('DNS PUBLIC_URL указывает на локальную сеть');
  }
  return url;
}

async function limitedBody(response, limit) {
  const declared = Number(response.headers.get('content-length'));
  if (declared > limit) { if (response.body) await response.body.cancel().catch(() => {}); throw new Error('Ответ превышает лимит диагностики'); }
  const reader = response.body?.getReader();
  if (!reader) { const body = Buffer.from(await response.arrayBuffer()); if (body.length > limit) throw new Error('Ответ превышает лимит диагностики'); return body; }
  const chunks = []; let total = 0;
  try {
    for (;;) { const { done, value } = await reader.read(); if (done) break; total += value.length; if (total > limit) throw new Error('Ответ превышает лимит диагностики'); chunks.push(Buffer.from(value)); }
  } catch (error) { await reader.cancel().catch(() => {}); throw error; }
  return Buffer.concat(chunks, total);
}

async function resourceProbe(fetchImpl, url, type) {
  const started = performance.now();
  const response = await fetchImpl(url, { redirect: 'error', signal: AbortSignal.timeout(10000), headers: { Accept: type === 'health' ? 'application/json' : '*/*', ...tunnelProbeHeaders(url) } });
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${url.pathname}`);
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const body = await limitedBody(response, type === 'wasm' ? 16 * 1024 * 1024 : 2 * 1024 * 1024);
  const text = type === 'wasm' ? '' : body.toString('utf8');
  if (type === 'health') {
    if (!contentType.includes('application/json')) throw new Error('HTTPS отвечает HTML вместо API: возможно, страница туннеля или неверная маршрутизация');
    let data; try { data = JSON.parse(text); } catch { throw new Error('API вернул некорректный JSON'); }
    if (!(data.service === 'LEURA' || data.service === 'leura' || data.app === 'LEURA') || !(data.ok === true || data.status === 'ok')) throw new Error('Ответ HTTPS не подтверждает работу LEURA API');
  } else if (type === 'index') {
    if (!contentType.includes('text/html') || !/<title>[^<]*LEURA/i.test(text) || !/id=["']gameCanvas["']/i.test(text)) throw new Error('Страница не содержит интерфейс LEURA: проверь URL и reverse proxy');
  } else if (type === 'javascript') {
    if (!/(javascript|ecmascript)/.test(contentType) || /^\s*(<!doctype|<html)/i.test(text) || !body.length) throw new Error(`Вместо JavaScript получен другой ответ: ${url.pathname}`);
  } else if (type === 'stylesheet') {
    if (!contentType.includes('text/css') || /^\s*(<!doctype|<html)/i.test(text) || !body.length) throw new Error(`Вместо CSS получен другой ответ: ${url.pathname}`);
  } else if (type === 'wasm') {
    if (!contentType.includes('application/wasm') || body.length < 8 || !body.subarray(0, 8).equals(Buffer.from([0,97,115,109,1,0,0,0]))) throw new Error('Файл engine.wasm недоступен или имеет неверный формат/MIME');
  }
  return { state: 'ready', path: url.pathname, bytes: body.length, latencyMs: Math.round(performance.now() - started), text };
}

/** This checks only the unauthenticated Upgrade boundary, not a playable socket. */
function probeWebSocket(url) {
  const WebSocket = require('ws');
  return new Promise(resolve => {
    const endpoint = new URL('/ws?ticket=diagnostic-no-session', url); endpoint.protocol = 'wss:';
    const socket = new WebSocket(endpoint, { origin: url.origin, handshakeTimeout: 5000, followRedirects: false, headers: tunnelProbeHeaders(url) });
    let settled = false;
    const finish = result => { if (settled) return; settled = true; try { socket.terminate(); } catch {} resolve({ ...result, authenticated: false, upgradeVerified: false }); };
    socket.on('unexpected-response', (_request, response) => {
      response.resume();
      finish(response.statusCode === 401 ? { state: 'unauthorized_expected', status: 401, note: 'Запрос Upgrade без билета отклонён. Авторизованный WSS-матч этим не проверен.' } : { state: 'error', status: response.statusCode, reason: 'Неожиданный ответ маршрута /ws. Проверь WebSocket-прокси.' });
    });
    socket.on('open', () => finish({ state: 'error', reason: 'WSS открылся без авторизации: проверь конфигурацию сервера.' }));
    socket.on('error', error => finish({ state: 'error', reason: error.message }));
    socket.on('close', () => finish({ state: 'error', reason: 'WSS закрыт до завершения проверки.' }));
  });
}

async function probeApplication(url, { fetchImpl, webSocketProbe }) {
  const probes = {};
  const attempt = async (key, target, type) => {
    try { const result = await resourceProbe(fetchImpl, target, type); const { text, ...summary } = result; probes[key] = summary; return text; }
    catch (error) { probes[key] = { state: 'error', path: target.pathname, reason: error.message }; return null; }
  };
  const [, html] = await Promise.all([attempt('health', new URL('/api/health', url), 'health'), attempt('index', url, 'index')]);
  probes.javascript = { state: 'not_tested', items: [] };
  probes.stylesheets = { state: 'not_tested', items: [] };
  const loadedJavaScript = [];
  const assetGroup = async (sources, type) => {
    const unique = [...new Set(sources)];
    const targets = unique.map(source => { try { return new URL(source, url); } catch { return null; } });
    const sameOrigin = targets.filter(target => target?.origin === url.origin);
    const externalSkipped = unique.length - sameOrigin.length;
    // The unbundled 0.54 client loads 51 local scripts. Keep a finite
    // budget per group and the same four-request concurrency ceiling.
    const limit = type === 'javascript' ? 56 : 48;
    if (sameOrigin.length > limit) return { state: 'error', reason: 'Превышен лимит файлов в диагностике.', items: [], externalSkipped };
    const items = [];
    // Bounded parallel groups avoid a burst to the public server.
    for (let index = 0; index < sameOrigin.length; index += 4) {
      const group = await Promise.all(sameOrigin.slice(index, index + 4).map(async target => {
        try { const { text, ...result } = await resourceProbe(fetchImpl, target, type); if (type === 'javascript') loadedJavaScript.push(text); return result; }
        catch (error) { return { state: 'error', path: target.pathname, reason: error.message }; }
      }));
      items.push(...group);
    }
    return { state: items.every(item => item.state === 'ready') && !externalSkipped ? 'ready' : 'error', items, externalSkipped };
  };
  if (html !== null) {
    const sources = [...html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi)].map(match => match[1]);
    probes.javascript = sources.length ? await assetGroup(sources, 'javascript') : { state: 'error', reason: 'Не найден ожидаемый список скриптов LEURA.', items: [] };
    probes.javascript.externalScriptsSkipped = probes.javascript.externalSkipped || 0;
    const styles = [...html.matchAll(/<link\b([^>]*)>/gi)].filter(match => /\brel\s*=\s*["']stylesheet["']/i.test(match[1])).map(match => /\bhref\s*=\s*["']([^"']+)["']/i.exec(match[1])?.[1]).filter(Boolean);
    probes.stylesheets = await assetGroup(styles, 'stylesheet');
  }
  const wasmSources = [html || '', ...loadedJavaScript].flatMap(text => [...text.matchAll(/["'`]([^"'`\r\n]{0,300}(?:browser-)?engine\.wasm(?:\?[^"'`\r\n]{0,200})?)["'`]/gi)].map(match => match[1]));
  probes.wasm = wasmSources.length ? { ...await assetGroup(wasmSources, 'wasm'), required: true } : { state: 'not_required', required: false, items: [], note: 'Загруженная страница и JS не ссылаются на engine.wasm. Движок 0.10 работает на JavaScript.' };
  try { probes.websocket = await webSocketProbe(url); }
  catch (error) { probes.websocket = { state: 'error', authenticated: false, upgradeVerified: false, reason: error.message }; }
  const applicationReady = ['health', 'index', 'javascript', 'stylesheets'].every(key => probes[key]?.state === 'ready') && ['ready', 'not_required'].includes(probes.wasm.state);
  return { probes, applicationReady, browserReviewRequired: !!tunnelProbeHeaders(url)['serveo-skip-browser-warning'] };
}

async function diagnose(env = process.env, dependencies = {}) {
  const fetchImpl = dependencies.fetchImpl || fetch;
  const lookup = dependencies.lookup || dns.lookup;
  const telegramCallImpl = dependencies.telegramCallImpl || telegramCall;
  const webSocketProbe = dependencies.webSocketProbe || probeWebSocket;
  const configFingerprint=createHash('sha256').update((env.BOT_TOKEN||'')+'\0'+(env.PUBLIC_URL||'')).digest('hex');
  const status = { configFingerprint, checkedAt: new Date().toISOString(), bot: { state: 'not_configured' }, miniApp: { state: 'not_configured' }, device: { state: 'not_tested', note: 'Проверка HTTPS с сервера не заменяет запуск на телефоне и Telegram Desktop.' } };
  await Promise.all([
    (async () => {
      if (!env.BOT_TOKEN) return;
      try { const me = await telegramCallImpl(env.BOT_TOKEN, 'getMe'); status.bot = { state: 'ready', username: me.username || null, checked: 'getMe', pollingVerified: false }; }
      catch (error) { status.bot = { state: 'error', reason: error.message }; }
    })(),
    (async () => {
      if (!env.PUBLIC_URL) return;
      try {
        const url = await publicHttpsURL(env.PUBLIC_URL, lookup);
        const started = performance.now();
        const { probes, applicationReady } = await probeApplication(url, { fetchImpl, webSocketProbe });
        status.miniApp = { state: probes.health.state === 'ready' ? 'reachable' : 'error', url: url.origin, checked: 'external_https_from_this_host', latencyMs: Math.round(performance.now() - started), phoneVerified: false, browserExecutionVerified: false, readinessScope: 'http_assets_only', applicationReady, probes };
        if (!applicationReady) status.miniApp.reason = Object.values(probes).find(probe => probe.state === 'error')?.reason || 'API доступен, но не все файлы приложения прошли проверку.';
      } catch (error) {
        const code = error?.cause?.code || error?.code;
        status.miniApp = { state: 'error', reason: code ? `${error.message} (${code})` : error.message };
      }
    })()
  ]);
  return status;
}

function diagnosticExitCode(status) {
  const probes = status?.miniApp?.probes || {};
  const failed = status?.bot?.state === 'error' || status?.miniApp?.state === 'error' ||
    status?.miniApp?.applicationReady === false || Object.values(probes).some(probe => probe?.state === 'error');
  if (failed) return 1;
  if (status?.bot?.state === 'not_configured' || status?.miniApp?.state === 'not_configured') return 2;
  return 0;
}

function redactText(value, env = process.env) {
  let text = String(value || '');
  if (env.BOT_TOKEN) text = text.replaceAll(env.BOT_TOKEN, '[токен скрыт]');
  // Also redact token-shaped strings if an unexpected upstream error includes a URL.
  text = text.replace(/\d{5,}:[A-Za-z0-9_-]{15,}/g, '[токен скрыт]');
  return text.replace(/https?:\/\/[^\s<>"']+/gi, candidate => {
    try { const url = new URL(candidate); if (!url.username && !url.password && !url.search && !url.hash) return candidate; url.username = ''; url.password = ''; url.search = ''; url.hash = ''; return url.href; }
    catch { return '[адрес скрыт]'; }
  });
}

function renderSummary(status, env = process.env) {
  const bot = status?.bot || {}, app = status?.miniApp || {}, probes = app.probes || {};
  const lines = ['LEURA — проверка подключения Telegram', ''];
  const reason = text => text ? lines.push('  Причина: ' + redactText(text, env).replace(/[\r\n]+/g, ' ').slice(0, 400)) : undefined;
  if (bot.state === 'not_configured') {
    lines.push('Бот Telegram (Bot API): НЕ НАСТРОЕН', '  BOT_TOKEN ещё не заполнен. Это не означает, что токен неверный.');
  } else if (bot.state === 'ready') {
    lines.push('Бот Telegram (Bot API): ДОСТУПЕН — токен принят.', '  Ответ на команду /start этим не проверяется.');
  } else {
    lines.push('Бот Telegram (Bot API): ОШИБКА ПРОВЕРКИ'); reason(bot.reason);
  }
  lines.push('');
  if (app.state === 'not_configured') {
    lines.push('Mini App — публичный HTTPS/API: НЕ НАСТРОЕН', '  PUBLIC_URL ещё не заполнен.', 'Файлы игры (страница, JS/CSS): НЕ ПРОВЕРЕНЫ');
  } else {
    lines.push('Mini App — публичный HTTPS/API: ' + (app.state === 'reachable' ? 'ДОСТУПЕН' : 'ОШИБКА ПРОВЕРКИ'));
    if (app.state !== 'reachable') reason(app.reason || probes.health?.reason);
    lines.push('Файлы игры (страница, JS/CSS): ' + (app.applicationReady === true ? 'ДОСТУПНЫ' : app.applicationReady === false ? 'ОШИБКА ПРОВЕРКИ' : 'НЕ ПРОВЕРЕНЫ'));
    if (app.applicationReady === false) {
      const assetFailure = ['index', 'javascript', 'stylesheets', 'wasm'].map(key => probes[key]).find(probe => probe?.state === 'error');
      const firstFile = assetFailure?.items?.find(item => item.state === 'error');
      reason(firstFile?.reason || assetFailure?.reason || app.reason);
    }
  }
  const ws = probes.websocket || {};
  if (ws.state === 'unauthorized_expected') {
    lines.push('WebSocket (WSS): МАРШРУТ ОТВЕЧАЕТ', '  Запрос без входа отклонён правильно. Реальный сетевой матч ещё нужно проверить.');
  } else if (ws.state === 'error') {
    lines.push('WebSocket (WSS): ОШИБКА ПРОВЕРКИ'); reason(ws.reason);
  } else lines.push('WebSocket (WSS): НЕ ПРОВЕРЕН');
  lines.push('');
  if (bot.state === 'not_configured' || app.state === 'not_configured') {
    lines.push('Следующий шаг: запусти SETUP_TELEGRAM.bat и заполни недостающие настройки.',
      'После сохранения снова запусти DIAGNOSE.bat.',
      'Для локальной игры без Telegram запускай START_LEURA.bat.');
  } else if (diagnosticExitCode(status) === 1) {
    lines.push('Следующий шаг: исправь указанную причину и снова запусти DIAGNOSE.bat.',
      'Изменить токен или адрес можно через SETUP_TELEGRAM.bat.');
  } else {
    lines.push('Следующий шаг: запусти START_BOT.bat, отправь боту /start и открой LEURA.',
      'Проверь игру с телефона и в Telegram Desktop: эта диагностика их не заменяет.');
  }
  return lines.join('\n');
}

async function main(args = process.argv.slice(2), env = process.env) {
  const status = await diagnose(env);
  const dataDir = path.resolve(env.DATA_DIR || path.join(__dirname, '../data'));
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, 'diagnostics.json');
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(status, null, 2)); fs.renameSync(`${file}.tmp`, file);
  if (args.includes('--json')) {
    const output = { ...status, bot: { ...status.bot } };
    delete output.bot.username;
    console.log(redactText(JSON.stringify(output, null, 2), env));
  } else console.log(renderSummary(status, env));
  process.exitCode = diagnosticExitCode(status);
}
if (require.main === module) main().catch(error => { console.error('Не удалось завершить диагностику: ' + redactText(error.message)); process.exitCode = 1; });
module.exports = { privateIP, publicHttpsURL, diagnose, probeApplication, resourceProbe, limitedBody, probeWebSocket, renderSummary, diagnosticExitCode };
