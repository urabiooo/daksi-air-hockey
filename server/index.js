'use strict';
const Showcase=require('./window-offer');
const Club=require('./club-economy');

const Flair=require('../public/js/flair');
const MatchPucks = require('../public/js/pucks');

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {
  randomUUID,
  randomBytes,
  timingSafeEqual,
  createHash
} = require('node:crypto');
const {
  WebSocketServer,
  WebSocket
} = require('ws');
const {
  createStore,
  CATALOG,
  BOXES,marketOffer,
  PACKS,
  fail
} = require('./store.js');
const Physics = require('./physics.js');
const Modes=require('../public/js/modes');
const Ranks = require('../public/js/ranks.js');
const MatchBots = require('./match-bots');
const Activity = require('./match-activity');
const {snapshotEncoder} = require('../public/js/client_helpers');
const Cup = require('./cup');
const Missions = require('./missions');
const Gifts56=require('./season-gifts');
const VERSION = require('../package.json').version;
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
function json(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(JSON.stringify(data));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '',
      done = false;
    req.on('data', chunk => {
      if (done) return;
      data += chunk;
      if (Buffer.byteLength(data) > 16384) {
        done = true;
        reject(Object.assign(new Error('Запрос слишком большой.'), {
          status: 413
        }));
        req.resume();
      }
    });
    req.on('end', () => {
      if (done) return;
      try {
        const parsed = data ? JSON.parse(data) : {};
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Object required');
        resolve(parsed);
      } catch {
        reject(Object.assign(new Error('Некорректный JSON.'), {
          status: 400
        }));
      }
    });
    req.on('error', reject);
  });
}
function safeSend(ws, data) {
  if (ws?.readyState !== WebSocket.OPEN || ws.bufferedAmount >= 128 * 1024) return;
  // Position updates supersede earlier ones. Avoid filling a slow connection
  // with stale positions while keeping room for match events and results.
  if (data.type === 'snapshot' && ws.bufferedAmount >= 4096) return;
  const packet = data.type === 'snapshot' && ws.encodeSnapshot ? ws.encodeSnapshot(data) : data;
  ws.send(JSON.stringify(packet));
}
function createApp(options = {}) {
  const env = options.env || process.env;
  const host = options.host || env.HOST || '127.0.0.1';
  const port = options.port ?? Number(env.PORT || 8787);
  const dbPath = options.dbPath || env.DATA_FILE || path.join(__dirname, '../data/leura.sqlite');
  if (env.RENDER && !options.store) throw new Error('Облачный запуск требует DATABASE_URL и npm run start:cloud. SQLite на временном диске запрещён.');
  const store = options.store || createStore(dbPath);
  const Season=require('./season-control');
  const loadSeason=async()=>Season.parse(await Season.read(store.db));
  let ownerTelegram=null;
  const token = env.BOT_TOKEN || '';
  const devEnabled = env.ALLOW_DEV_AUTH !== 'false' && env.NODE_ENV !== 'production';
  const adminIds = new Set((env.ADMIN_TELEGRAM_IDS || '').split(',').map(s => s.trim()).filter(Boolean));
  const publicUrl = env.PUBLIC_URL || '';
  const frontendOrigins = new Set((env.FRONTEND_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean).map(x => new URL(x).origin));
  const paymentsEnabled = env.ENABLE_REAL_PAYMENTS === 'true' && env.PAYMENTS_OWNER_APPROVED === 'true' && !!token && typeof env.TELEGRAM_WEBHOOK_SECRET === 'string' && env.TELEGRAM_WEBHOOK_SECRET.length >= 24;
  let packs = [];
  try {
    packs = JSON.parse(env.PAYMENT_PACKS_JSON || '[]').filter(p => typeof p.id === 'string' && /^[a-z0-9_-]{1,40}$/.test(p.id) && Number.isSafeInteger(p.stars) && p.stars > 0 && p.stars < 100000 && Number.isSafeInteger(p.chips) && p.chips > 0 && p.chips < 1000000);
  } catch {}
  if (!packs.length) packs = PACKS;
  const callTelegram = options.telegramCall || ((...args) => require('./telegram.js').telegramCall(...args));
  const originStatus = options.originStatus;
  const botStatus = require('./bot-status').createBotStatus({token,publicUrl,frontendUrl:env.MINI_APP_URL,call:(method,body,config)=>callTelegram(token,method,body,config)});
  const grace = options.reconnectGraceMs ?? 30000;
  const botWaitMs = options.botWaitMs ?? 10000;
  const slots = new Map(),
    rooms = new Map(),
    friendRooms = new (require('./friend-rooms').FriendRooms)(),
    tickets = new Map(),
    rate = new Map();
  const botReplies = new Map();
  const pendingTasks=new Set();
  function background(promise){const task=Promise.resolve(promise).catch(e=>{if(options.logger!==false)console.error('[LEURA async]',String(e.message).replaceAll(token||'__NONE__','[redacted]'));}).finally(()=>pendingTasks.delete(task));pendingTasks.add(task);return task;}
  function safeAsync(fn){return (...args)=>background(Promise.resolve().then(()=>fn(...args)));}
  let closing = false,
    lastTick = performance.now(),
    lastMatchmake = 0;
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 2048,
    perMessageDeflate: false
  });
  const publicDir = options.publicDir || path.join(__dirname, '../public');
  const ui = options.publicDir ? null : require('./ui-assets').uiAssets();
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.wasm': 'application/wasm',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
    '.woff2': 'font/woff2',
    '.ico': 'image/x-icon',
    '.json': 'application/json'
  };
  function admin(user) {
    return !!user && !user.dev && (String(user.telegram_id)===ownerTelegram || adminIds.has(String(user.telegram_id)));
  }
  function publicUser(user) {
    return {
      ...user,
      is_admin: admin(user),
      isAdmin: admin(user),
      server_account: true
    };
  }
  async function auth(req) {
    const raw = req.headers.authorization || '';
    if (!raw.startsWith('Bearer ')) fail(401, 'Нужно подключить серверный аккаунт.', 'auth_required');
    const user = await store.authenticate(raw.slice(7));
    if(user && !user.dev && ownerTelegram===null)ownerTelegram=(await store.db.prepare('SELECT value FROM meta WHERE key=?').get('season.owner.telegram'))?.value||null;
    if (!user) fail(401, 'Сессия истекла. Подключись снова.', 'session_expired');
    if (user.banned) fail(403, 'Этот аккаунт заблокирован.', 'banned');
    return user;
  }
  function limited(key, limit = 180, windowMs = 60000) {
    const now = Date.now();
    let r = rate.get(key);
    if (!r || r.until < now) {
      r = {
        n: 0,
        until: now + windowMs
      };
      rate.set(key, r);
    }
    r.n++;
    return r.n > limit;
  }
  function allowedOrigin(req) {
    const origin = req.headers.origin;
    if (!origin) return true;
    try {
      const u = new URL(origin);
      const serverHost = req.headers.host;
      return u.host === serverHost || frontendOrigins.has(u.origin) || publicUrl && u.origin === new URL(publicUrl).origin;
    } catch {
      return false;
    }
  }
  function health() {
    const result = {
      service: 'LEURA',
      ok: true,
      version: VERSION,
      server: {
        ready: true,
        status: 'ready',
        physics: 'authoritative-120hz',
        active_matches: rooms.size,
        queue: [...slots.values()].filter(s => !s.matchId && s.ws).length
      },
      bot: {
        configured: !!token,
        ready: false,
        status: token ? 'unchecked' : 'not_configured',
        hint: token ? 'Проверь Bot API командой npm run diagnose. Получение /start проверяется отдельно.' : 'BOT_TOKEN не задан.'
      },
      bot_runtime: {
        configured: !!token,
        ready: false,
        status: token ? 'unchecked' : 'not_configured',
        hint: 'Процесс получения команд бота ещё не подтверждён.'
      },
      public_https: {
        configured: !!publicUrl,
        url: (() => {
          try {
            return new URL(publicUrl).origin;
          } catch {
            return null;
          }
        })(),
        ready: false,
        status: publicUrl ? 'unchecked' : 'not_configured',
        api_reachable: false,
        application_ready: false,
        device_verified: false,
        hint: 'Локальный запуск не подтверждает доступ с телефона. Проверка HTTPS выполняется отдельно.'
      },
      payments: {
        enabled: paymentsEnabled,
        status: paymentsEnabled ? 'configured' : 'disabled'
      },
      dev_auth: devEnabled
    };
    const directory = env.DATA_DIR || path.join(__dirname, '../data');
    const fingerprint = createHash('sha256').update(token + '\0' + publicUrl).digest('hex');
    const clean = value => String(value || '').replaceAll(token || '__NO_TOKEN__', '[redacted]').slice(0, 250);
    try {
      const report = JSON.parse(fs.readFileSync(path.join(directory, 'diagnostics.json'), 'utf8'));
      const age = Date.now() - Date.parse(report.checkedAt);
      if (report.configFingerprint === fingerprint && Number.isFinite(age) && age >= 0) {
        const recent = age < 300000,
          applicationReady = report.miniApp?.applicationReady === true,
          wsState = report.miniApp?.probes?.websocket?.state || 'not_tested';
        result.last_diagnostic = {
          checked_at: report.checkedAt,
          age_seconds: Math.floor(age / 1000),
          recent,
          device_tested: false,
          bot: report.bot?.state || 'unchecked',
          public_https: report.miniApp?.state || 'unchecked',
          application_ready: applicationReady,
          websocket_auth_boundary: wsState,
          authenticated_websocket_verified: false
        };
        if (result.bot.configured) {
          result.bot.checked_at = report.checkedAt;
          result.bot.ready = recent && report.bot?.state === 'ready';
          result.bot.status = recent ? report.bot?.state === 'ready' ? 'last_probe_passed' : report.bot?.state || 'unchecked' : 'stale_probe';
          result.bot.hint = report.bot?.reason ? clean(report.bot.reason) : 'Только последняя проверка getMe. Получение команд /start показано отдельным статусом.';
        }
        if (result.public_https.configured) {
          const apiReachable = report.miniApp?.state === 'reachable';
          const wsFailed = wsState === 'error';
          Object.assign(result.public_https, {
            checked_at: report.checkedAt,
            api_reachable: recent && apiReachable,
            application_ready: recent && applicationReady,
            ready: recent && apiReachable && applicationReady && !wsFailed,
            websocket_auth_boundary: wsState,
            authenticated_websocket_verified: false
          });
          result.public_https.status = !recent ? 'stale_probe' : !apiReachable ? 'error' : !applicationReady ? report.miniApp?.applicationReady === false ? 'assets_error' : 'api_only' : wsFailed ? 'websocket_error' : 'last_probe_passed';
          result.public_https.hint = report.miniApp?.reason ? clean(report.miniApp.reason) : !applicationReady ? 'Проверен только API; файлы интерфейса ещё не подтверждены. Запусти новую диагностику.' : wsFailed ? 'Файлы доступны, но проверка маршрута WebSocket завершилась ошибкой.' : 'HTTPS, страница и файлы прошли последнюю проверку с сервера. Авторизованный WSS и телефон ещё требуют проверки.';
        }
      }
    } catch {}
    try {
      const runtime = JSON.parse(fs.readFileSync(path.join(directory, 'bot-runtime.json'), 'utf8'));
      const age = Date.now() - Date.parse(runtime.updatedAt);
      if (token && runtime.configFingerprint === fingerprint && Number.isFinite(age) && age >= 0) {
        const recent = age < 90000,
          ready = recent && runtime.state === 'polling';
        result.bot_runtime = {
          configured: true,
          ready,
          status: !recent ? 'stale_runtime' : ready ? 'polling' : runtime.state || 'unchecked',
          checked_at: runtime.updatedAt,
          age_seconds: Math.floor(age / 1000),
          hint: runtime.lastError ? clean(runtime.lastError) : ready ? 'Процесс получает getUpdates. Доставка /start на конкретное устройство отдельно не проверена.' : !recent ? 'Обновления статуса polling не приходили более 90 секунд. Проверь процесс бота.' : 'Процесс бота пока не получает команды.'
        };
      }
    } catch {}
    botStatus.apply(result);return originStatus ? originStatus.apply(result) : result;
  }
  async function handle(req, res) {
    try {
      if (limited('ip:' + req.socket.remoteAddress, 600)) fail(429, 'Слишком много запросов. Попробуй через минуту.', 'rate_limit');
      if (!allowedOrigin(req)) fail(403, 'Недопустимый источник запроса.', 'origin_rejected');
      const origin = req.headers.origin;
      if (origin) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
      }
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Authorization, Content-Type, Idempotency-Key',
          'Access-Control-Max-Age': '600'
        });
        return res.end();
      }
      const url = new URL(req.url, 'http://localhost'),
        route = url.pathname;
      if(route==='/api/ready'&&req.method==='GET'){await store.db.prepare('SELECT 1 AS ok').get();return json(res,200,{ok:!closing,storage:store.db.kind||'sqlite'});}
      if (route === '/api/connection-status' && req.method === 'GET') {
        if (originStatus) await Promise.all([originStatus.refresh(),botStatus.refreshIfDue()]);
        return json(res,200,health());
      }
      if (route === '/api/health' && req.method === 'GET') return json(res, 200, health());
      if (route === '/api/shop' && req.method === 'GET') { const live=await loadSeason();return json(res, 200, {
        club:live,enabled: live.shop,serverNow:Date.now(),
        payments_enabled: paymentsEnabled,
        modes:Modes.publicModes,maps:Modes.publicMaps,
        matchmaking:{bot_after_seconds:botWaitMs/1000,bot_rating:true,afk_seconds:Activity.LIMIT_MS/1000},
        drops:{chance:.2,guaranteed_at:5,min_seconds:45,tiers:[{box_id:'club',probability:.7},{box_id:'neon',probability:.25},{box_id:'elite',probability:.05}]},
        items: CATALOG.filter(i=>i.type!=='surround').map(i=>marketOffer(i,live)),
        crafting:{enabled:true,costs:Missions.craftingCosts,fragments_from_earned_duplicates:true},
        boxes: Season.baseBoxes(BOXES,live).map(b=>Season.boxOffer(b,live)).filter(Boolean).map(b=>({...b,offer:Showcase.offer(b,live,CATALOG)})).sort((a,b)=>Number(b.id==='winter')-Number(a.id==='winter')),
        packs,
        ranks: Ranks.TIERS,
        rating_rules: {
          version: Ranks.VERSION,
          initial: 0,
          win_max: 8,
          loss_max: 5,
          draw: 0,
          high_rank_from: Ranks.TIERS[6].base,
          early_exit_10: -9,
          early_exit_60: -6,
          match_seconds: null,
          goal_limit: 5,
          pair_limit: 3
        },
        subscriptions: [],
        economy: {
          starter: 600,
          win: 80,
          loss: 30,
          draw: 45,
          daily_rewarded_matches: 20, daily_choice:live.freeCosmetics?null:1, prices:Club.prices, rarities:Club.rarities,
          paid_currency_import: false,
          currency: 'лэйры',
          short_match_rewards: false
        },
        season: Cup.season()
      });}
      if (route === '/api/dev/session' && req.method === 'POST') {
        if (!devEnabled || !LOOPBACK.has(req.socket.remoteAddress) || !['localhost', '127.0.0.1', '[::1]'].includes(new URL('http://' + req.headers.host).hostname) || req.headers['x-forwarded-for'] || req.headers.forwarded) fail(403, 'Тестовый вход доступен только на localhost.', 'dev_auth_disabled');
        if (limited('auth:' + req.socket.remoteAddress, 30)) fail(429, 'Слишком много входов.');
        const b = await readBody(req);
        const user = await store.createUser({
          id: 'dev_' + randomUUID(),
          name: typeof b.name === 'string' ? b.name : 'Игрок',
          dev: true
        });
        return json(res, 200, {
          token: await store.session(user.id),
          user: publicUser(Club.pending(user)?await store.grantLeague(user.id):user)
        });
      }
      if (route === '/api/auth' && req.method === 'POST') {
        if (!token) fail(503, 'Владелец ещё не подключил Telegram-бота.', 'bot_not_configured');
        if (limited('auth:' + req.socket.remoteAddress, 30)) fail(429, 'Слишком много входов.');
        const b = await readBody(req);
        let identity;
        try {
          identity = require('./telegram.js').validateInitData(b.initData, token);
        } catch {
          fail(401, 'Telegram не подтвердил вход. Открой приложение заново из бота.', 'telegram_auth_failed');
        }
        const user = await store.createUser({
          id: 'tg_' + identity.id,
          telegramId: identity.id,
          name: identity.name,
          username: identity.username,
          photo:identity.photo
        });
        ownerTelegram=(await store.db.prepare('SELECT value FROM meta WHERE key=?').get('season.owner.telegram'))?.value||null;
        if (user.banned) fail(403, 'Аккаунт заблокирован.', 'banned');
        return json(res, 200, {
          token: await store.session(user.id),
          user: publicUser(Club.pending(user)?await store.grantLeague(user.id):user)
        });
      }
      if (route === '/api/telegram/webhook' && req.method === 'POST') return await webhook(req, res);
      if (route.startsWith('/api/')) {
        const u = await auth(req);
        if (req.method === 'GET') {
          if (route === '/api/me' || route === '/api/profile' || route === '/api/shop/wallet') return json(res, 200, publicUser(u));
          if (route === '/api/leaderboard') return json(res, 200, {
            players: await store.leaderboard(u.dev),
            season: Cup.season(),
            dev: u.dev
          });
          if(route==='/api/rooms/status')return json(res,200,friendRooms.view(url.searchParams.get('code'),u));
          if (route === '/api/cup') return json(res, 200, await store.cup(u));
          if (route === '/api/history') return json(res, 200, {
            matches: await store.history(u.id)
          });
          if (route === '/api/boxes/history') return json(res, 200, {
            history: await store.boxHistory(u.id)
          });
          if (route === '/api/market') return json(res,200,{listings:await store.marketBrowse(u.dev,{type:url.searchParams.get('type')||'all',sort:url.searchParams.get('sort')||'newest'}),mine:await store.marketMine(u.id),commission:0});
          const challengeRead=/^\/api\/challenges\/([a-f0-9]{32})$/.exec(route);
          if(challengeRead)return json(res,200,await store.getChallenge(challengeRead[1],u.dev));
          if (route === '/api/missions') return json(res,200,await store.getMissions(u.id));
          if (route === '/api/season-gifts') return json(res,200,Gifts56.status(u.stats));
          if (route === '/api/season-pass') return json(res,200,await store.getSeasonPass(u.id));
          if(route==='/api/admin/season'){if(!admin(u))fail(403,'Нужны права администратора.');return json(res,200,{config:await loadSeason(),items:CATALOG,boxes:BOXES});}
          if (route === '/api/admin/users') {
            if (!admin(u)) fail(403, 'Нужны права администратора.');
            return json(res, 200, {
              users: await store.users((url.searchParams.get('q') || '').slice(0, 80))
            });
          }
          if (route === '/api/admin/audit') {
            if (!admin(u)) fail(403, 'Нужны права администратора.');
            return json(res, 200, {
              events: await store.audits()
            });
          }
          if (route === '/api/admin/status') {
            if (!admin(u)) fail(403, 'Нужны права администратора.');
            return json(res, 200, health());
          }
        }
        if (req.method === 'POST') {
          if (limited('mutation:' + u.id, 100)) fail(429, 'Слишком много действий.');
          const b = await readBody(req),
            key = req.headers['idempotency-key'];
          if(route==='/api/admin/season'){if(!admin(u))fail(403,'Нужны права администратора.');const config=await Season.save(store,u.id,b,CATALOG,BOXES);return json(res,200,{config});}
          if(route==='/api/profile/privacy'){
            const changed=await store.setPrivacy(u.id,b.hide_photo);
            friendRooms.refreshCard(changed);
            return json(res,200,{user:publicUser(changed)});
          }
          if(route==='/api/rooms'){
            if(limited('room:'+u.id,5))fail(429,'Слишком много комнат. Подожди минуту.');
            const mode=b.mode==='friend_duo'?'friend_duo':'friend';if(!(await loadSeason()).friends)fail(409,'Комнаты временно закрыты.');const code=friendRooms.create([u.id],u.dev,mode,b.lobby===true?u:null);return json(res,200,{code,link:'https://t.me/test_daksi_bot?start=room_'+code});
          }
          if(route==='/api/rooms/join'){
            if(limited('join:'+u.id,14))fail(429,'Слишком много попыток. Подожди минуту.');
            const code=friendRooms.join(b.code,u);return json(res,200,friendRooms.view(code,u));
          }
          if(route==='/api/rooms/configure')return json(res,200,friendRooms.configure(b.code,u,b));
          if(route==='/api/rooms/react')return json(res,200,friendRooms.react(b.code,u,b.reaction));
          if(['/api/rooms/ready','/api/rooms/start','/api/rooms/leave'].includes(route))return json(res,200,friendRooms.act(b.code,u,route.split('/').pop(),b.ready));
          if (route === '/api/ws-ticket') {
            const ticket = randomBytes(24).toString('base64url');
            if (b.resume_match_id !== undefined && (typeof b.resume_match_id !== 'string' || b.resume_match_id.length > 80)) fail(400, 'Некорректный ID матча.');
            if(b.room_code&&!friendRooms.allowed(b.room_code,u.id))fail(403,'Сначала войди в комнату.');
            if(b.room_code&&friendRooms.get(b.room_code)?.owner&&!friendRooms.get(b.room_code).started)fail(409,'Капитан ещё не начал матч.');
            const mode=b.room_code?friendRooms.get(b.room_code)?.mode:Modes.canonical(b.mode||'ranked');
            if(!Modes.modes[mode]||Modes.get(mode).friendly&&!b.room_code)fail(400,'Выбери доступный режим.');
            tickets.set(ticket, {
              mode,
              id: u.id,
              resume: b.resume_match_id || null,
              roomCode:b.room_code||null,
              expires: Date.now() + 30000
            });
            return json(res, 200, {
              ticket,
              expires_in: 30
            });
          }
          if (route === '/api/shop/purchase') return json(res, 200, await store.purchase(u.id, b.item_id, key, b.expected_price??(u.dev?undefined:0)));
          if (route === '/api/profile/title') return json(res, 200, await store.equipTitle(u.id, b.title_id, key));
          if (route === '/api/shop/dress') return json(res,200,await store.dress(u.id,b.gear,key));
          if (route === '/api/shop/equip') return json(res, 200, await store.equip(u.id, b.item_id, key));
          if (route === '/api/boxes/showcase') return json(res,200,await store.buyShowcase(u.id,b.box_id,key,{day:b.day,item_id:b.item_id,price:b.expected_price}));
          if (route === '/api/boxes/open') return json(res, 200, await store.openBox(u.id, b.box_id, key,b.use_inventory===true,b.promo_only===true));
          if (route === '/api/missions/claim') return json(res,200,await store.claimMission(u.id,b.mission_id,key));
          if (route === '/api/league/claim') return json(res,200,await store.claimLeague(u.id,b.stage,key));
          if (route === '/api/season-gifts/claim-all') return json(res,200,await store.claimAllSeasonGifts(u.id,key));
          if (route === '/api/season-gifts/claim') return json(res,200,await store.claimSeasonGift(u.id,b.day,b.track,key));
          if (route === '/api/season-pass/claim') return json(res,200,await store.claimSeasonLevel(u.id,b.level,key));
          if (route === '/api/season-pass/task') return json(res,200,await store.claimSeasonTask(u.id,b.task_id,key));
          if (route === '/api/collection/craft') return json(res,200,await store.craftItem(u.id,b.item_id,key));
          if (route === '/api/collection/puck-art') {
            const result=await store.savePuckArt(u.id,b.puck,b.stickers,key,b.finish);
            return json(res,200,result);
          }
          if (route === '/api/collection/outfits/save') return json(res,200,await store.saveOutfit(u.id,b.slot,key));
          if (route === '/api/collection/outfits/apply') return json(res,200,await store.applyOutfit(u.id,b.slot,key));
          if (route === '/api/gifts') return json(res, 200, await store.gift(u.id, b.recipient_id, b.item_id, key));
          if (route === '/api/market/list') return json(res,200,await store.marketCreate(u.id,b.item_id,b.price,key));
          if (route === '/api/market/buy') return json(res,200,await store.marketBuy(u.id,b.listing_id,key));
          if (route === '/api/market/cancel') return json(res,200,await store.marketCancel(u.id,b.listing_id,key));
          if(route==='/api/challenges'){
            if(limited('challenge-create:'+u.id,5))fail(429,'Слишком много вызовов. Попробуй позже.');
            const created=await store.createChallenge(u.id,b.match_id,key);
            return json(res,201,{...created,link:'https://t.me/test_daksi_bot?start=challenge_'+created.id});
          }
          const challengeResult=/^\/api\/challenges\/([a-f0-9]{32})\/result$/.exec(route);
          if(challengeResult){
            if(limited('challenge-result:'+u.id,12))fail(429,'Слишком много попыток. Подожди немного.');
            return json(res,200,await store.submitChallengeResult(challengeResult[1],u.id,b.runs,key));
          }
          if (route === '/api/admin/ban') {
            if (!admin(u)) fail(403, 'Нужны права администратора.');
            if (typeof b.banned !== 'boolean' || typeof b.reason !== 'string' || b.reason.length < 3 || b.reason.length > 300) fail(400, 'Укажи причину (3–300 символов).');
            const result = await store.ban(u.id, b.user_id, b.banned, b.reason, key);
            const slot = slots.get(b.user_id);
            if (b.banned && !result.duplicate_request && (await store.user(b.user_id))?.banned && slot) {
              if (slot.matchId) await endRoom(rooms.get(slot.matchId), slot.side === 'blue' ? 'red' : 'blue', 'moderation');
              slot.ws?.close(4003, 'Account banned');
            }
            return json(res, 200, result);
          }
          if (route === '/api/shop/invoice') return await invoice(req, res, u, b, key);
        }
        fail(404, 'Метод API не найден.');
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') fail(405, 'Метод недоступен.');
      let file;
      try {
        file = decodeURIComponent(route);
      } catch {
        fail(400, 'Неверный путь.');
      }
      if (file === '/') file = '/index.html';
      const target = path.resolve(publicDir, '.' + file);
      if (!target.startsWith(path.resolve(publicDir) + path.sep)) fail(403, 'Недоступный файл.');
      const resource = ui?.get(file);
      const gzip = resource && /(?:^|,)\s*gzip\s*(?:,|$)/i.test(req.headers['accept-encoding'] || '');
      const payload = resource && (gzip ? resource.gz : resource.raw);
      let stat;
      try {
        if (!resource) stat = fs.statSync(target);
      } catch {
        fail(404, 'Файл не найден.');
      }
      if (!resource && !stat.isFile()) fail(404, 'Файл не найден.');
      res.writeHead(200, {
        'Content-Type': mime[path.extname(target)] || 'application/octet-stream',
        'Content-Length': payload ? payload.length : stat.size,
        ...(resource ? {Vary: 'Origin, Accept-Encoding'} : {}),
        ...(gzip ? {'Content-Encoding': 'gzip'} : {}),
        'Cache-Control': resource && file!=='/index.html' ? 'public, max-age=31536000, immutable' :
          file.endsWith('.wasm') ? 'public, max-age=3600' : 'no-cache',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' https://telegram.org; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self' ws: wss:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self' https://web.telegram.org https://*.telegram.org; worker-src 'self' blob:"
      });
      if (req.method === 'HEAD') res.end();
      else if (payload) res.end(payload);
      else fs.createReadStream(target).pipe(res);
    } catch (e) {
      if (!res.headersSent) json(res, e.status || 500, {
        error: e.status ? e.message : 'Ошибка сервера. Попробуй ещё раз.',
        code: e.code || 'server_error'
      });else res.end();
      if (!e.status && options.logger !== false) console.error('[LEURA]', e.message);
    }
  }
  async function invoice(req, res, u, b, key) {
    if (!paymentsEnabled) fail(403, 'Реальные платежи выключены владельцем.', 'payments_disabled');
    if (u.dev || !u.telegram_id) fail(403, 'Покупки Stars доступны только подтверждённому Telegram-аккаунту.');
    const pass=b.season_pass===Gifts56.ID;
    if (Number(!!b.box_id)+Number(!!b.pack_id)+Number(pass)!==1) fail(400, 'Выбери один товар.');
    if(pass&&(!Gifts56.status(u.stats).active||Gifts56.state(u.stats).pass))fail(409,'Пропуск уже активен или сезон завершён.');
    const box = BOXES.find(p => p.id === b.box_id),
      pack = packs.find(p => p.id === b.pack_id);
    if (!box && !pack && !pass) fail(404, 'Товар не найден.');
    const product = pass?{kind:'season-pass',season:Gifts56.ID,pack:{stars:1,chips:0}}:box ? {
      kind: 'box',
      box
    } : {
      kind: 'layrs',
      pack
    };
    const signature = pass?{action:'season-pass',season:Gifts56.ID}:box ? {
      action: 'invoice_box',
      box_id: box.id
    } : {
      action: 'invoice',
      pack_id: pack.id
    };
    if(box?.free){
      // A receipt created before the free event can still be recovered after
      // its Telegram webhook settles it. Never issue a new paid case invoice.
      const receipt=typeof key==='string'?await store.db.prepare('SELECT * FROM receipts WHERE user_id=? AND key=?').get(u.id,key):null;
      if(receipt&&receipt.request_hash===createHash('sha256').update(JSON.stringify(signature)).digest('hex')){
        const oldId=JSON.parse(receipt.response).id;
        const paid=await store.db.prepare("SELECT * FROM invoices WHERE id=? AND user_id=? AND status='paid'").get(oldId,u.id);
        if(paid)return json(res,200,{ok:true,paid:true,order_id:paid.id,fulfillment:paid.fulfillment?JSON.parse(paid.fulfillment):null,user:publicUser(await store.user(u.id))});
      }
      fail(409,'Сейчас все кейсы бесплатны. Открой кейс без оплаты.','case_is_free');
    }
    const created = await store.createInvoice(u, key, signature, product);
    const order = await store.db.prepare('SELECT * FROM invoices WHERE id=?').get(created.id);
    if (order.status === 'paid') return json(res, 200, {
      ok: true,
      paid: true,
      order_id: order.id,
      fulfillment: order.fulfillment ? JSON.parse(order.fulfillment) : null,
      user: publicUser(await store.user(u.id))
    });
    if (Date.now() - order.created_at > 900000) fail(409, 'Счёт истёк. Создай новый заказ.');
    const saved = order.product ? JSON.parse(order.product) : {
      kind: 'layrs'
    };
    const title = saved.kind==='season-pass'?'LEURA · Полярная ночь':saved.kind === 'box' ? 'LEURA · ' + saved.box.name : 'LEURA · лэйры';
    const description = saved.kind==='season-pass'?'Дополнительная дорожка ежедневных фиксированных наград текущего сезона.':saved.kind === 'box' ? 'Один случайный косметический предмет. Вероятности в приложении. Дубликат: 25% цены предмета в лэйрах.' : `${order.chips} лэйров для косметики`;
    let invoiceUrl = order.url;
    if (!invoiceUrl) {
      invoiceUrl = await callTelegram(token, 'createInvoiceLink', {
        title,
        description,
        payload: order.payload,
        provider_token: '',
        currency: 'XTR',
        prices: [{
          label: saved.kind==='season-pass'?'Сезонный пропуск':saved.kind === 'box' ? '1 открытие' : `${order.chips} лэйров`,
          amount: order.stars
        }]
      });
      if (typeof invoiceUrl !== 'string' || !/^https:\/\/t\.me\//.test(invoiceUrl)) throw new Error('Unexpected invoice URL');
      await store.db.prepare('UPDATE invoices SET url=? WHERE id=?').run(invoiceUrl, order.id);
    }
    return json(res, 200, {
      ok: true,
      url: invoiceUrl,
      order_id: order.id
    });
  }
  async function webhook(req, res) {
    const tg = require('./telegram.js');
    if (!token || !env.TELEGRAM_WEBHOOK_SECRET || env.TELEGRAM_WEBHOOK_SECRET.length < 24) fail(403, 'Webhook не настроен.', 'webhook_disabled');
    if (!tg.verifyWebhookSecret(req.headers['x-telegram-bot-api-secret-token'], env.TELEGRAM_WEBHOOK_SECRET)) fail(403, 'Неверный webhook secret.');
    botStatus.received();
    const update = await readBody(req);
    if (!paymentsEnabled && (update.pre_checkout_query || update.message?.successful_payment)) fail(403, 'Платежи выключены.', 'payments_disabled');
    if (update.pre_checkout_query) {
      let ok = false;
      try {
        await store.acceptCheckout(update.pre_checkout_query);
        ok = true;
      } catch {}
      await callTelegram(token, 'answerPreCheckoutQuery', {
        pre_checkout_query_id: update.pre_checkout_query.id,
        ok,
        ...(!ok ? {
          error_message: 'Счёт истёк, уже оплачен или данные не совпадают.'
        } : {})
      });
    }
    if (update.message?.successful_payment) {
      const payment = update.message.successful_payment;
      const order = await store.db.prepare('SELECT * FROM invoices WHERE payload=?').get(payment.invoice_payload);
      if (!order) fail(400, 'Неизвестный счёт.');
      let verified;
      try {
        verified = tg.validatePayment(update, {
          payload: order.payload,
          telegramId: order.telegram_id,
          stars: order.stars
        });
      } catch {
        fail(400, 'Параметры оплаты не совпадают.');
      }
      await store.settlePayment(order, verified);
    }
    if (!update.pre_checkout_query && !update.message?.successful_payment) {
      const {
          botCommand,
          botMenu
        } = require('../scripts/telegram-bot'),
        command = botCommand(update.message, env.BOT_USERNAME);
      if (command) {
        if (!Number.isSafeInteger(update.update_id) || update.update_id < 0) fail(400, 'Некорректное обновление Telegram.');
        let url;
        try {
          url = new URL(env.MINI_APP_URL||publicUrl);
          const invitation=String(update.message?.text||'').match(/^\/start(?:@\w+)? room_([0-9]{5}|[a-f0-9]{16})$/);if(invitation)url.searchParams.set('room',invitation[1]);
          const duel=String(update.message?.text||'').match(/^\/start(?:@\w+)? challenge_([a-f0-9]{32})$/);
          if(duel)url.searchParams.set('challenge',duel[1]);
          if (url.protocol !== 'https:' || url.username || url.password) throw Error();
        } catch {
          fail(503, 'Публичный HTTPS-адрес Mini App не настроен.');
        }
        const key = token.split(':')[0] + ':' + update.update_id;
        if (!(await store.db.prepare("SELECT id FROM audit WHERE actor='telegram' AND action='bot_reply' AND target=?").get(key))) {
          if (!botReplies.has(key)) botReplies.set(key, (async () => {
            await callTelegram(token, 'sendMessage', {
              chat_id: update.message.chat.id,
              ...botMenu(url, command)
            });
            // Bot API has no idempotency key for messages: a crash precisely after
            // sending may repeat a greeting, but never changes the wallet or awards.
            await store.audit('telegram', 'bot_reply', key, {
              command
            });
            if(['start','play'].includes(command))await require('./bot-launch').restoreOwnMenu(
              (method,body,config)=>callTelegram(token,method,body,config),update.message);
          })());
          const pending = botReplies.get(key);
          try {
            await pending;
          } finally {
            if (botReplies.get(key) === pending) botReplies.delete(key);
          }
        }
      }
    }
    return json(res, 200, {
      ok: true
    });
  }
  const server = options.server || http.createServer();
  server.on('request',handle);
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  server.on('upgrade', safeAsync(async (req, socket, head) => {
    try {
      if (closing || !allowedOrigin(req)) throw new Error('Origin');
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname !== '/ws') throw new Error('Path');
      if (limited('ws:' + req.socket.remoteAddress, 100)) throw new Error('Rate');
      const ticket = url.searchParams.get('ticket'),
        t = tickets.get(ticket);
      if (!t || t.expires < Date.now()) throw new Error('Ticket');
      tickets.delete(ticket);
      const user = await store.user(t.id);
      if (!user || user.banned) throw new Error('User');
      wss.handleUpgrade(req, socket, head, ws => {
        const stream=url.searchParams.get('stream');
        if (stream==='2'||stream==='3') ws.encodeSnapshot=snapshotEncoder(Number(stream));
        background(connect(ws, user, t.resume, t.roomCode, t.mode));
      });
    } catch {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
    }
  }));
  async function connect(ws, u, resumeId = null,roomCode=null,mode='ranked') {
    if (resumeId && !rooms.has(resumeId)) {
      const ended = await store.db.prepare('SELECT * FROM matches WHERE id=?').get(resumeId);
      const metadata=JSON.parse((await store.db.prepare('SELECT value FROM meta WHERE key=?').get('match:'+resumeId))?.value||'{}');
      const roster=metadata.roster||(ended?{blue:ended.blue_id,red:ended.red_id}:{});
      if (!ended || !Object.values(roster).includes(u.id)) {
        safeSend(ws, {
          type: 'error',
          code: 'match_not_found',
          message: 'Матч не найден. Вернись в лобби.'
        });
        ws.close(4004, 'Match not found');
        return;
      }
      const player=Object.keys(roster).find(key=>roster[key]===u.id),side=Modes.team(player);
      if (ended.status === 'finished') {
        const result = JSON.parse(ended.result),
          record = result.players?.[player];
        safeSend(ws, {
          type: 'matched',
          name: 'human',
          match_id: resumeId,
          side,
          reconnect: true,slot:player,mode:metadata.mode||'ranked',bot_count:Object.keys(metadata.bots||{}).length
        });
        safeSend(ws, {
          type: 'result',
          match_id: resumeId,
          side: result.winner,
          winner: result.winner,
          score: result.score,
          delta: record?.delta || 0,
          reward: record?.reward || 0,
          rating: record?.ratingAfter ?? u.rating,
          record,
          reason: result.reason,
          void: !!result.void,
          friendly:!!result.friendly,
          has_shot:!!result.shots?.[player]&&!result.void,mode:metadata.mode,metrics:result.metrics,recovered: true
        });
        ws.close(1000, 'Result recovered');
        return;
      }
      safeSend(ws, {
        type: 'error',
        code: 'match_interrupted',
        message: 'Матч прерван перезапуском сервера. Рейтинг и баланс сохранены.'
      });
      ws.close(4004, 'Match interrupted');
      return;
    }
    if (resumeId && rooms.has(resumeId) && !rooms.get(resumeId).ids.includes(u.id)) {
      safeSend(ws, {
        type: 'error',
        code: 'match_not_found',
        message: 'Матч не найден.'
      });
      ws.close(4004, 'Match not found');
      return;
    }
    let slot = slots.get(u.id);
    if (slot?.matchId && slot.disconnectedAt && Date.now() - slot.disconnectedAt + (slot.offlineUsedMs || 0) >= grace) {
      const oldMatch = slot.matchId,
        room = rooms.get(oldMatch),
        bothMissing = room && new Set(room.ids.map(id=>slots.get(id)).filter(s=>!s?.ws).map(s=>s?.side)).size>1;
      await endRoom(room, bothMissing ? 'draw' : slot.side === 'blue' ? 'red' : 'blue', bothMissing ? 'double_disconnect' : 'disconnect',u.id);
      return await connect(ws, u, resumeId || oldMatch);
    }
    if (slot?.ws) {
      const previous = slot.ws;
      slot.ws = null;
      safeSend(previous, {
        type: 'error',
        code: 'session_replaced',
        message: 'Матч открыт в другом окне.'
      });
      previous.close(4001, 'Session replaced');
    }
    if (!slot) {
      slot = {
        id: u.id,
        ws: null,
        queueAt: Date.now(),
        roomCode,mode,player:null,
        matchId: null,
        side: null,
        disconnectedAt: 0,
        offlineUsedMs: 0,
        inputSecond: 0,
        inputCount: 0
      };
      slots.set(u.id, slot);
    }
    if(!slot.matchId){slot.roomCode=roomCode;slot.mode=mode;}
    if (slot.disconnectedAt) slot.offlineUsedMs = (slot.offlineUsedMs || 0) + Date.now() - slot.disconnectedAt;
    slot.ws = ws;
    slot.disconnectedAt = 0;
    ws.isAlive = true;
    ws.on('pong', () => ws.isAlive = true);
    ws.on('message', safeAsync(async raw => {
      if (slot.ws !== ws) return;
      const now = Date.now();
      if (now - slot.inputSecond >= 1000) {
        slot.inputSecond = now;
        slot.inputCount = 0;
      }
      if (++slot.inputCount > 180) {
        ws.close(4008, 'Input rate exceeded');
        return;
      }
      let m;
      try {
        m = JSON.parse(raw);
      } catch {
        return;
      }
      if (!m || typeof m !== 'object' || Array.isArray(m)) return;
      if (m.type === 'ping') {
        safeSend(ws, {
          type: 'pong',
          sent_at: m.sent_at,
          server_at: now
        });
        return;
      }
      if (m.type === 'leave') {
        if (slot.matchId) await endRoom(rooms.get(slot.matchId), slot.side === 'blue' ? 'red' : 'blue', 'forfeit',u.id);else slots.delete(u.id);
        ws.close(1000, 'Left queue');
        return;
      }
      const room = rooms.get(slot.matchId);
      if (m.type === 'reaction') {
        // This is a room event, never movement, activity credit, or a chat payload.
        if (!room || room.id!==m.match_id || room.paused || room.starting || room.finished ||
            !['playing','countdown'].includes(room.physics.phase) ||
            !(Modes.reactions.includes(m.icon)||Flair.reaction(m.icon,room.cards[slot.player||slot.side]?.flair?.emote)) ||
            now<(slot.nextReactionAt||0)) return;
        slot.nextReactionAt=now+Modes.reactionDelay;
        const event={type:'reaction',match_id:room.id,slot:slot.player||slot.side,icon:m.icon};
        for(const id of room.ids){
          const peer=slots.get(id);
          if(peer!==slot&&peer?.matchId===room.id&&peer.ws?.bufferedAmount<4096)safeSend(peer.ws,event);
        }
        return;
      }
      if (m.type === 'input' && m.protocol === 1 && room && m.match_id === room.id && !room.paused) {
        const player=slot.player||slot.side;
        if(Physics.input(room.physics,player,{seq:m.seq,x:m.x,y:m.y}))Activity.moved(room.activity,room.physics,player);
      }
    }));
    ws.on('error', () => {});
    ws.on('close', () => {
      if (slot.ws !== ws) return;
      slot.ws = null;
      if (closing) return;
      if (slot.matchId) {
        slot.disconnectedAt = Date.now();
        const room = rooms.get(slot.matchId);
        if (room) {
          room.paused = true;
          for (const id of room.ids) safeSend(slots.get(id)?.ws, {
            type: 'disconnected',
            side: slot.side,
            grace_seconds: Math.max(0, Math.ceil((grace - (slot.offlineUsedMs || 0)) / 1000)),
            pause: pauseState(room),
            player:slot.player,message: 'Игрок потерял соединение. Матч приостановлен.'
          });
        }
      } else slots.delete(u.id);
    });
    if (slot.matchId && rooms.has(slot.matchId)) {
      const room = rooms.get(slot.matchId);
      room.paused = !room.ids.every(id => slots.get(id)?.ws);
      safeSend(ws, {
        type: 'matched',
        name: 'human',
        match_id: room.id,
        side: slot.side,slot:slot.player,mode:room.mode,
        reconnect: true,
        players: playerCards(room),bot_count:Object.keys(room.bots).length
      });
      for (const id of room.ids) {
        const peer = slots.get(id);
        safeSend(peer?.ws, {type:'reconnected', match_id:room.id, player:slot.player, resumed:!room.paused});
        if (peer?.ws) safeSend(peer.ws, clientSnapshot(room, peer.player||peer.side));
      }
    } else {
      slot.matchId = null;
      slot.side = null;
      slot.queueAt = Date.now();
      safeSend(ws, {
        type: 'searching',
        rating: u.rating,
        range: Ranks.range(0),
        humans_only: !!roomCode,bot_after_ms:roomCode?null:botWaitMs
      });
      await matchmake();
    }
  }
  function playerCards(room) {
    return room.cards;
  }
  function pauseState(room) {
    const now = Date.now();
    const missing = room.ids.map(id => slots.get(id)).filter(slot => slot && !slot.ws).map(slot => ({
      slot: slot.player || slot.side, side: slot.side,
      name: room.cards[slot.player || slot.side]?.name || 'Игрок',
      remaining_ms: Math.max(0, grace - (slot.offlineUsedMs || 0) - (slot.disconnectedAt ? now - slot.disconnectedAt : 0))
    }));
    return {missing, remaining_ms: missing.length ? Math.min(...missing.map(p => p.remaining_ms)) : 0};
  }
  function clientSnapshot(room, player, activity) {
    const side=Modes.team(player),state=Physics.snapshot(room.physics,player);
    room.opponentMeta ||= Object.fromEntries(['blue','red'].map(team=>{const opponents=Object.entries(room.cards).filter(([key])=>Modes.team(key)!==team).map(([,v])=>v);return [team,{opponent:opponents.map(p=>p.name).join(' + '),opponent_rating:Math.round(opponents.reduce((sum,p)=>sum+p.rating,0)/opponents.length),opponent_rank:opponents.length===2?'Команда':opponents[0]?.rankLabel}];}));
    const turn=room.physics.goalSequence;
    const face=room.puckFaces[turn % room.puckFaces.length];
    const designs=room.designs.filter(d=>d.puck===face);
    const design=designs.length ? designs[Math.floor(turn/room.puckFaces.length)%designs.length] : null;
    if(room.think?.checkpoint&&Object.keys(room.bots).length){
      state.bot_profiles=room.think.profiles;
      state.bot_state=room.think.checkpoint();
    }
    if(room.physics.slowTicks||room.physics.horizontalTicks){
      state.idle_ticks=[room.physics.slowTicks,room.physics.horizontalTicks];
    }
    return {...state,puck_skin:face,puck_owner:design?.slot||null,kind:'human',...room.opponentMeta[side],
      players:room.cards,phase:room.paused?'paused':state.phase,paused:room.paused,
      bot_count:Object.keys(room.bots).length,activity:activity||{limit_ms:room.activity.limitMs,players:Activity.status(room.activity,room.physics)},
      ...(room.paused?{pause:pauseState(room)}:{}),connection:room.paused?'reconnecting':'connected'};
  }
  let matchmaking = false;
  async function matchmake() {
    if (matchmaking || closing) return;
    matchmaking = true;
    try {
      const waiting = [...slots.values()].filter(s => s.ws?.readyState === WebSocket.OPEN && !s.matchId).sort((a, b) => a.queueAt - b.queueAt);
      const profiles = new Map(await Promise.all(waiting.map(async s => [s.id, await store.user(s.id)])));
      const eligible = s => !closing && slots.get(s.id) === s && s.ws?.readyState === WebSocket.OPEN && !s.matchId && profiles.get(s.id) && !profiles.get(s.id).banned;
      for (const a of waiting) {
        if (!eligible(a)) continue;
        const ua = profiles.get(a.id),
          rangeA = Ranks.range(Date.now() - a.queueAt);
        const rule=Modes.get(a.mode),size=rule.size;
        const group=[a];
        for(const candidate of waiting){
          if(group.length===size)break;
          if(candidate===a||!eligible(candidate)||candidate.mode!==a.mode||candidate.roomCode!==a.roomCode)continue;
          const ub=profiles.get(candidate.id);if(ub.dev!==ua.dev)continue;
          if(!a.roomCode&&group.some(g=>Math.abs(profiles.get(g.id).rating-ub.rating)>Math.min(Ranks.range(Date.now()-g.queueAt),Ranks.range(Date.now()-candidate.queueAt))))continue;
          group.push(candidate);
        }
        if(group.length<size&&(a.roomCode||Date.now()-a.queueAt<botWaitMs)){
          safeSend(a.ws,{type:'searching',mode:rule.id,needed:size,found:group.length,rating:ua.rating,range:rangeA,wait_seconds:Math.floor((Date.now()-a.queueAt)/1000),humans_only:!!a.roomCode,bot_after_ms:a.roomCode?null:Math.max(0,botWaitMs-(Date.now()-a.queueAt))});continue;
        }
        const id=randomUUID(),bots={};
        const average=Math.round(group.reduce((n,s)=>n+profiles.get(s.id).rating,0)/group.length);
        while(group.length<size){const key=Modes.slots(size)[group.length],bot=MatchBots.profile(id,key,average,rule.ranked);profiles.set(bot.id,bot);group.push({id:bot.id,isBot:true});}
        // For four independent queued players, strongest + weakest face the middle pair.
        if(size===4&&!a.roomCode){group.sort((x,y)=>profiles.get(y.id).rating-profiles.get(x.id).rating);const last=group[3];group[3]=group[2];group[2]=last;}
        const party=a.roomCode && friendRooms.get(a.roomCode);
        if(party?.owner){
          const seats=[...party.ids];
          group.sort((x,y)=>seats.indexOf(x.id)-seats.indexOf(y.id));
        }
        const playerKeys=Modes.slots(size),roster=Object.fromEntries(group.map((s,i)=>[playerKeys[i],s.id]));
        const cards=Object.fromEntries(group.map((s,i)=>{const u=profiles.get(s.id);if(s.isBot)bots[playerKeys[i]]=u;return [playerKeys[i],{name:u.name,avatar_url:u.avatar_url,rating:u.rating,rankLabel:u.rankLabel,title:u.title,titleColor:u.title_color||u.titleColor,color:u.color,rankId:u.rankId,division:u.division,is_bot:!!s.isBot,bot_level:u.bot_level,surround:u.equipped?.surround,puck:u.equipped?.puck||MatchPucks.starter,finish:u.stats?.finishes?.[u.equipped?.puck],stickers:u.stats?.puckArt?.[u.equipped?.puck]||[],flair:u.equipped?.flair,design:u.equipped?.design,crest:u.equipped?.crest,edge:u.equipped?.edge,paddle:u.equipped?.paddle}];}));
        const room = {
            id,
            ids: group.filter(s=>!s.isBot).map(s=>s.id),roster,mode:rule.id,bots,think:MatchBots.controller(bots),
            cards,puckFaces:MatchPucks.matchFaces(cards),partyCode:party?.owner?a.roomCode:null,
            designs:playerKeys.filter(slot=>cards[slot].stickers.length||cards[slot].finish?.some(Boolean)).map(slot=>({slot,puck:cards[slot].puck})),
            friendly:!!a.roomCode,dev:ua.dev,
            physics: Physics.createMatch({
              id,mode:rule.id,
              seed: randomBytes(4).readUInt32LE(),
              countdown: 3.5,
              unlimited: !rule.ranked && !Number.isFinite(options.physicsOptions?.duration),
              goalLimit: 5,
              clockDuringReset: true,
              ...(options.physicsOptions || {})
            }),
            paused: false,
            lastSnapshot: 0,
            starting: true
          };
        require('../public/js/highlights').attach(room.physics,Physics.board(room.physics),playerKeys);
        room.activity=Activity.create(room.physics,playerKeys.filter(key=>!bots[key]),options.afkMs??Activity.LIMIT_MS);
        rooms.set(id, room);
        group.forEach((slot,i)=>{if(!slot.isBot){slot.matchId=id;slot.player=playerKeys[i];slot.side=Modes.team(slot.player);slot.offlineUsedMs=0;slot.nextReactionAt=0;}});
        room.ready=Promise.resolve().then(()=>store.beginMatch(id,roster.blue,roster.red,{roster,mode:rule.id,bots}));
        try {
          await room.ready;
        } catch (e) {
          rooms.delete(id);
          for (const slot of group) {
            if(slot.isBot)continue;
            slot.matchId = null;
            slot.side = null;
            safeSend(slot.ws, {
              type: 'error',
              code: 'storage_unavailable',
              message: 'Не удалось сохранить матч. Повтори поиск.'
            });
            slot.ws?.close(1011, 'Storage unavailable');
          }
          throw e;
        } finally {
          room.starting = false;
        }
        for (const slot of group) {
          if(slot.isBot)continue;
          safeSend(slot.ws, {
            type: 'matched',
            name: 'human',
            side: slot.side,slot:slot.player,mode:rule.id,
            match_id: id,
            opponent: cards[slot.side === 'blue' ? 'red' : 'blue'].name,
            players: cards,bot_count:Object.keys(bots).length
          });
          safeSend(slot.ws, clientSnapshot(room, slot.player||slot.side));
        }
      }
    } finally {
      matchmaking = false;
    }
  }
  async function endRoom(room, winner, reason, leaver=null) {
    if (!room || room.finished || room.retryAt > Date.now()) return;
    room.finished = true;
    room.leaver??=leaver;
    try {
      await room.ready;
      room.physics.phase = 'ended';
      room.physics.winner = winner;
      room.physics.reason = reason;
      const shots=Object.fromEntries(Object.entries(room.physics.observer?.shots||{}).filter(([,s])=>{
        try{return require('./store').validateChallengeShot(s)&&require('../public/js/shot_challenge').deadline(s)>0}catch{return false}
      }));
      const settled = await store.finishMatch(room.id, {
        shots,
        winner,
        reason,
        score: {
          ...room.physics.score
        },
        elapsed: room.physics.elapsed,metrics:room.physics.observer?.report(),pucks:Object.fromEntries(Object.entries(room.cards).map(([k,v])=>[k,v.puck])),
        void: ['double_disconnect','double_afk'].includes(reason),
        friendly:room.friendly,leaver:room.leaver,afk_ids:room.afkIds||[],mode:room.mode
      });
      if(room.partyCode)room.returnCode=friendRooms.reopen(room.partyCode,room.ids);
      if(!Object.keys(room.bots).length&&!room.returnCode)room.rematchCode ||= friendRooms.create(room.ids,room.dev,room.ids.length===4?'friend_duo':'friend');
      for (const [i, id] of room.ids.entries()) {
        const slot = slots.get(id),
          player=Object.keys(room.roster).find(key=>room.roster[key]===id),side=Modes.team(player);
        if (slot) {
          safeSend(slot.ws, clientSnapshot(room, player));
          const r = settled.players?.[player];
          safeSend(slot.ws, {
            type: 'result',
            has_shot:!!settled.shots?.[player]&&!settled.void,metrics:settled.metrics,replay:room.physics.observer?.replay(),return_code:room.returnCode,rematch_code:room.rematchCode,friendly:room.friendly,mode:room.mode,
            match_id: room.id,
            side: winner,
            winner,
            score: {
              ...room.physics.score
            },
            delta: r?.delta || 0,
            reward: r?.reward || 0,
            rating: r?.ratingAfter ?? room.cards[player]?.rating,
            record: r,
            reason,
            void: !!settled.void
          });
          slot.matchId = null;
          slot.side = null;
          slot.disconnectedAt = 0;
          const finishedSocket = slot.ws;
          slot.ws = null;
          finishedSocket?.close(1000, 'Match finished');
          slots.delete(id);
        }
      }
      rooms.delete(room.id);
    } catch (e) {
      room.finished = false;
      room.retryAt = Date.now() + 2000;
      for (const id of room.ids) safeSend(slots.get(id)?.ws, {
        type: 'error',
        code: 'result_pending',
        message: 'Сохраняем результат. Соединение с базой восстанавливается.'
      });
      throw e;
    }
  }
  function tick() {
    const now = performance.now(),
      elapsed = Math.min(.1, Math.max(0, (now - lastTick) / 1000));
    lastTick = now;
    if (closing) return;
    for (const room of rooms.values()) {
      if (room.starting || room.finished || room.retryAt > Date.now()) continue;
      if(room.physics.phase==='ended'){background(endRoom(room,room.physics.winner,room.physics.reason));continue;}
      const missing = room.ids.map(id => slots.get(id)).filter(s => !s?.ws);
      if (missing.length) {
        room.paused = true;
        const expired = missing.filter(s => s && Date.now() - s.disconnectedAt + (s.offlineUsedMs || 0) >= grace);
        if (expired.length) {
          if(new Set(missing.map(s=>s?.side)).size>1)background(endRoom(room,'draw','double_disconnect'));else background(endRoom(room,expired[0].side==='blue'?'red':'blue','disconnect',expired[0].id));
        } else if (now - (room.lastPauseSnapshot || 0) >= 1000) {
          room.lastPauseSnapshot = now;
          for (const id of room.ids) {
            const peer = slots.get(id);
            if (peer?.ws) safeSend(peer.ws, clientSnapshot(room, peer.player||peer.side));
          }
        }
        continue;
      }
      room.paused = false;
      Physics.step(room.physics, elapsed,room.think);
      if (room.physics.phase === 'ended') {
        background(endRoom(room, room.physics.winner, room.physics.reason));
        continue;
      }
      const inactive=Activity.expired(room.activity,room.physics);
      if(inactive.length){
        room.afkIds=inactive.map(p=>room.roster[p.slot]);
        const both=new Set(inactive.map(p=>p.side)).size>1;
        background(endRoom(room,both?'draw':inactive[0].side==='blue'?'red':'blue',both?'double_afk':'afk',room.afkIds[0]));continue;
      }
      // Send a contact or restart on this physics tick instead of waiting
      // for the periodic deadline. Keep the ordinary 30 Hz cadence, avoid
      // back-to-back packets when a contact lands just before the deadline.
      const period=1000/30, since=now-room.lastSnapshot;
      const change=room.lastImpact!==room.physics.impactSeq || room.lastPhase!==room.physics.phase;
      if (since >= period || (change && since>=1000/90)) {
        room.lastImpact=room.physics.impactSeq;
        room.lastPhase=room.physics.phase;
        // Keep the 30 Hz deadline aligned even when the 8 ms timer wakes late. Send at most one current state.
        room.lastSnapshot = since < period ? now : now - since % period;
        const activity={limit_ms:room.activity.limitMs,players:Activity.status(room.activity,room.physics)};
        for (const id of room.ids) {
          const slot = slots.get(id);
          if(slot?.ws?.readyState!==WebSocket.OPEN||slot.ws.bufferedAmount>=4096)continue;
          safeSend(slot.ws, clientSnapshot(room, slot.player||slot.side,activity));
        }
      }
    }
    if (now - lastMatchmake > 1000) {
      lastMatchmake = now;
      background(matchmake());
      const wall=Date.now();
      for (const [t, v] of tickets) if (v.expires < wall) tickets.delete(t);
      for (const [k, v] of rate) if (v.until < wall) rate.delete(k);
    }
  }
  const timer = setInterval(tick, 8);
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 5000);
  function listen() {
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => resolve(server.address()));
    });
  }
  async function close() {
    if (closing) return;
    closing = true;
    clearInterval(timer);
    clearInterval(heartbeat);
    for (const ws of wss.clients) ws.terminate();
    await new Promise(resolve => server.close(resolve));
    wss.close();
    await Promise.allSettled([...pendingTasks]);
    await store.close();
  }
  return {
    server,
    wss,
    store,
    listen,
    close,
    health,
    verifyBot: () => background(botStatus.refresh()),
    verifyOrigin: () => originStatus && background(originStatus.refresh()),
    handle,
    address: () => server.address(),
    rooms,
    slots,
    config: {
      host,
      port,
      paymentsEnabled
    }
  };
}
if (require.main === module) {
  const app = createApp();
  app.listen().then(a => console.log(`LEURA ${VERSION}: http://${a.address.includes(':') ? '[' + a.address + ']' : a.address}:${a.port}\nReal payments: ${app.config.paymentsEnabled ? 'configured' : 'OFF'} | public HTTPS: not verified`)).catch(async e => {
    console.error(e.message);
    await app.close();
    process.exitCode = 1;
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => app.close().then(() => process.exit()));
}
module.exports = {
  createApp,
  VERSION
};

