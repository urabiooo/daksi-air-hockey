'use strict';
const Gifts56=require('./season-gifts');
const Showcase=require('./window-offer');
const Club=require('./club-economy');

const Cup = require('./cup');
const Season = require('./season-control');
const Missions = require('./missions');
const SeasonPass = require('./season-pass');

// PostgreSQL implementation of the same LEURA economy rules as store.js.
const {
  randomUUID,
  randomBytes,
  randomInt
} = require('node:crypto');
const Leaders=require('./leaderboard');
const {displayName,safePhoto,parseProfile}=require('./identity');
const Modes=require('../public/js/modes');
const {settlePlayer}=require('./match-rewards');
const Ranks = require('../public/js/ranks.js');
const {
  equipmentFor,
  CATALOG,
  BOXES,
  PACKS,
  DEFAULTS,marketOffer,transferable,
  SEASON,
  league,
  hash,
  fail
} = require('./store.js');
const {
  createPostgresDatabase
} = require('./postgres-db.js');
const {validateChallengeShot,challengeView}=require('./store.js');
async function createPostgresStore(options = {}) {
  const db = await createPostgresDatabase(options);
  const tx = async fn => await db.transaction(fn);
  async function row(id) {
    return await db.prepare('SELECT * FROM users WHERE id=?').get(id);
  }
  async function user(id) {
    const u = await row(id);
    if (!u) return null;
    const profile=parseProfile((await db.prepare('SELECT value FROM meta WHERE key=?').get('profile:'+id))?.value);
    const stats = JSON.parse(u.stats);
    stats.peakRating = Math.max(stats.peakRating || 0, u.rating);
    const titles = Ranks.titles(stats),
      selected = titles.find(t => t.id === u.title_id && t.unlocked) || titles[0];
    return {
      id: u.id,
      telegram_id: u.telegram_id,
      name: displayName(u),
      display_name: displayName(u),
      avatar_url:profile.hide_photo?'':profile.photo,hide_photo:profile.hide_photo,
      telegram_username: u.telegram_username,
      telegram_name: u.telegram_name,
      dev: !!u.dev,
      rating: u.rating,
      dr: u.rating,
      ...league(u.rating),
      ratingSystem: Ranks.VERSION,
      balance: u.balance,
      chips: u.balance,
      currency: 'лэйры',
      ...equipmentFor(u),
      stats,
      matches: stats.matches,
      wins: stats.wins,
      losses: stats.losses,
      banned: !!u.banned,
      title: selected.name,
      title_id: selected.id,
      title_color: selected.color,
      titles,
      created_at: u.created_at
    };
  }
  async function createUser({
    id,
    telegramId = null,
    name = 'Игрок',
    username = '',
    photo = '',
    dev = false
  }) {
    return tx(async()=>{
    // Only the verified initData route supplies Telegram identity. Never identify
    // accounts by a mutable username, or accept a client-selected competitive name.
    const clean = Array.from(String(name).replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim()).slice(0, 48).join('') || 'Игрок';
    const handle = telegramId && typeof username === 'string' && /^[a-z0-9_]{1,64}$/i.test(username) ? username : '';
    const display = clean;
    const exists = await row(id);
    if (!exists) {
      await db.prepare('INSERT INTO users(id,telegram_id,name,dev,rating,owned,equipped,stats,created_at,telegram_username,telegram_name) VALUES(?,?,?,?,0,?,?,?,?,?,?)').run(id, telegramId, display, Number(dev), JSON.stringify(Object.values(DEFAULTS)), JSON.stringify(DEFAULTS), JSON.stringify({
        matches: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        xp: 0,
        level: 1,
        peakRating: 0
      }), Date.now(), handle, telegramId ? clean : '');
    } else if (telegramId) {
      await db.prepare('UPDATE users SET name=?,telegram_username=?,telegram_name=? WHERE id=?').run(display, handle, clean, id);
    }
    const oldProfile=parseProfile((await db.prepare('SELECT value FROM meta WHERE key=?').get('profile:'+id))?.value);
    if(telegramId)await db.prepare('INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run('profile:'+id,JSON.stringify({...oldProfile,photo:safePhoto(photo)}));
    return await user(id);
    });
  }
  async function setPrivacy(id,hide){if(typeof hide!=='boolean')fail(400,'Нужен переключатель приватности.');return tx(async()=>{const p=parseProfile((await db.prepare('SELECT value FROM meta WHERE key=?').get('profile:'+id))?.value);await db.prepare('INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run('profile:'+id,JSON.stringify({...p,hide_photo:hide}));return user(id);});}
  async function session(id) {
    const token = randomBytes(32).toString('base64url');
    await db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash(token), id, Date.now() + 86400000);
    await db.prepare('DELETE FROM sessions WHERE expires_at<?').run(Date.now());
    return token;
  }
  async function authenticate(token) {
    if (typeof token !== 'string' || token.length > 150) return null;
    const s = await db.prepare('SELECT user_id FROM sessions WHERE token_hash=? AND expires_at>?').get(hash(token), Date.now());
    return s ? await user(s.user_id) : null;
  }
  async function audit(actor, action, target, data = {}) {
    await db.prepare('INSERT INTO audit(actor,action,target,data,created_at) VALUES(?,?,?,?,?)').run(actor, action, target, JSON.stringify(data), Date.now());
  }
  async function idempotent(id, key, request, fn) {
    if (typeof key !== 'string' || !/^[A-Za-z0-9_.:-]{8,128}$/.test(key)) fail(400, 'Нужен корректный Idempotency-Key.', 'idempotency_required');
    const digest = hash(JSON.stringify(request));
    return await tx(async () => {
      const old = await db.prepare('SELECT * FROM receipts WHERE user_id=? AND key=?').get(id, key);
      if (old) {
        if (old.request_hash !== digest) fail(409, 'Этот ключ уже использован для другого действия.', 'idempotency_conflict');
        return {
          ...JSON.parse(old.response),
          duplicate_request: true
        };
      }
      const result = await fn();
      await db.prepare('INSERT INTO receipts VALUES(?,?,?,?,?)').run(id, key, digest, JSON.stringify(result), Date.now());
      return result;
    });
  }
  async function purchase(id, itemId, key,expected) {
    return await idempotent(id, key, {
      action: 'purchase',
      itemId
    }, async () => {
      const u = await user(id),
        base = CATALOG.find(i => i.id === itemId), item = base && Season.itemOffer(base,Season.parse(await Season.read(db)));
      if (!item) fail(404, 'Предмет не найден.');
      if (u.owned.includes(itemId)) return {
        ok: true,
        already_owned: true,
        user: u
      };
      if (!item.for_sale) fail(409,'Продажа этого предмета закрыта.');Club.checkPrice(item,expected,fail);
      if (u.balance < item.price) fail(409, 'Недостаточно лэйров.', 'insufficient_funds');
      u.owned.push(itemId);
      await db.prepare('UPDATE users SET balance=balance-?,owned=? WHERE id=?').run(item.price, JSON.stringify(u.owned), id);
      await audit(id, 'purchase', itemId, {
        spent: item.price
      });
      return {
        ok: true,
        item,
        spent: item.price,
        user: await user(id)
      };
    });
  }
  async function dress(id,gear,key){
    return await idempotent(id,key,{action:'dress',gear},async ()=>{
      await db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(id);
      const u=await user(id), next=require('./dress')(u,gear,CATALOG,fail);
      await db.prepare('UPDATE users SET equipped=? WHERE id=?').run(JSON.stringify(next),id);
      await audit(id,'dress',next.paddle);
      return {ok:true,user:await user(id)};
    });
  }
  async function equip(id, itemId, key) {
    return await idempotent(id, key, {
      action: 'equip',
      itemId
    }, async () => {
      const u = await user(id),
        item = CATALOG.find(i => i.id === itemId);
      if (!item || item.type==='surround' || !u.owned.includes(itemId)) fail(409, 'Предмет отсутствует в доступной косметике.');
      u.equipped[item.type] = itemId;
      await db.prepare('UPDATE users SET equipped=? WHERE id=?').run(JSON.stringify(u.equipped), id);
      await audit(id, 'equip', itemId);
      return {
        ok: true,
        user: await user(id)
      };
    });
  }
  async function equipTitle(id, titleId, key) {
    return await idempotent(id, key, {
      action: 'title',
      titleId
    }, async () => {
      const title = (await user(id)).titles.find(t => t.id === titleId && t.unlocked);
      if (!title) fail(409, 'Этот титул ещё не заслужен.', 'title_locked');
      await db.prepare('UPDATE users SET title_id=? WHERE id=?').run(titleId, id);
      await audit(id, 'title', titleId);
      return {
        ok: true,
        user: await user(id)
      };
    });
  }
  // Called only within an enclosing transaction: currency purchase or verified payment.
  async function awardBox(id, box, {
    currency = 'layr',
    spent = box.price,
    order_id = null
  } = {}) {
    const u = await user(id),
      cost = currency === 'layr' ? spent : 0;
    if (u.balance < cost) fail(409, 'Недостаточно лэйров.', 'insufficient_funds');
    const roll = randomInt(1000000) / 1000000;
    let total = 0;
    const reward = box.rewards.find(r => (total += r.probability) > roll) || box.rewards.at(-1),
      item = CATALOG.find(i => i.id === reward.item_id);
    const duplicate = u.owned.includes(item.id),
      refund = duplicate?Club.refund(item,currency):0;
    const fragments=duplicate?Missions.rewardDuplicate(item,currency):0;
    if(fragments)u.stats.fragments=Math.min(1000000000,Math.max(0,Number(u.stats.fragments)||0)+fragments);
    if (!duplicate) u.owned.push(item.id);
    await db.prepare('UPDATE users SET balance=balance-?+?,owned=?,stats=? WHERE id=?').run(cost, refund, JSON.stringify(u.owned),JSON.stringify(u.stats), id);
    const result = {
      ok: true,
      id: randomUUID(),
      at: Date.now(),
      box_id: box.id,
      item,
      duplicate,
      refund,
      fragments,
      probability: reward.probability,
      currency,
      spent,
      order_id
    };
    await db.prepare('INSERT INTO boxes VALUES(?,?,?,?)').run(result.id, id, JSON.stringify(result), result.at);
    await audit(id, 'box', result.id, {
      boxId: box.id,
      item_id: item.id,
      refund,
      fragments,
      currency,
      spent,
      order_id
    });
    return result;
  }
 async function buyShowcase(id,boxId,key,expected){
  return await idempotent(id,key,{action:'showcase',boxId,...expected},async ()=>{
   await db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(id);
   const live=Season.parse(await Season.read(db)),u=await user(id);
   const box=Showcase.reserve(u,Season.findBox(boxId,BOXES,live),live,CATALOG,expected,fail);
   await db.prepare('UPDATE users SET stats=? WHERE id=?').run(JSON.stringify(u.stats),id);
   return {...await awardBox(id,box,{currency:'layr',spent:box.price}),user:await user(id)};
  });
 }
 async function openBox(id,boxId,key,useInventory=false,promoOnly=false){return await idempotent(id,key,{action:'box',boxId,...(promoOnly?{promoOnly:true}:{}),...(useInventory?{useInventory:true}:{})},async ()=>{
  const box=Season.findBox(boxId,BOXES,Season.parse(await Season.read(db)));if(!box)fail(404,'Ящик не найден.');
  const u=await user(id),currency=Club.openSource(u.stats,box,useInventory,promoOnly,fail);
  if(currency!=='promo')await db.prepare('UPDATE users SET stats=? WHERE id=?').run(JSON.stringify(u.stats),id);
  return {...await awardBox(id,box,{currency,spent:0}),user:await user(id)};
 });}
  async function gift(id, recipientId, itemId, key) {
    return await idempotent(id, key, {
      action: 'gift',
      recipientId,
      itemId
    }, async () => {
      if (id === recipientId) fail(400, 'Выбери другого получателя.');
      const from = await user(id),
        to = await user(recipientId),
        item = CATALOG.find(i => i.id === itemId);
      if (!to || to.banned) fail(404, 'Получатель не найден.');
      if (from.dev !== to.dev) fail(403, 'Тестовые и реальные аккаунты имеют отдельную экономику.');
      if (!transferable(item) || !from.owned.includes(itemId)) fail(409, 'Выбери предмет из своих вещей, который можно передать.');
      if (to.owned.includes(itemId)) fail(409, 'У получателя уже есть этот предмет.');
      from.owned = from.owned.filter(x => x !== itemId);
      if (from.equipped[item.type] === itemId) from.equipped[item.type] = DEFAULTS[item.type];
      to.owned.push(itemId);
      await db.prepare('UPDATE users SET owned=?,equipped=? WHERE id=?').run(JSON.stringify(from.owned), JSON.stringify(from.equipped), id);
      await db.prepare('UPDATE users SET owned=? WHERE id=?').run(JSON.stringify(to.owned), to.id);
      await audit(id, 'gift', to.id, {
        item_id: itemId
      });
      return {
        ok: true,
        item,
        recipient: {
          id: to.id,
          name: to.name
        },
        user: await user(id)
      };
    });
  }
 
  async function marketView(r){
    if(!r)return null;
    const item=CATALOG.find(x=>x.id===r.item_id),seller=await user(r.seller_id),buyer=r.buyer_id?await user(r.buyer_id):null;
    return {id:r.id,item_id:r.item_id,item:item?{...item}:null,price:Number(r.price),status:r.status,created_at:Number(r.created_at),updated_at:Number(r.updated_at),seller:seller?{id:seller.id,name:seller.name,avatar_url:seller.avatar_url}:null,buyer:buyer?{id:buyer.id,name:buyer.name}:null};
  }
  async function marketBrowse(dev,{type='all',sort='newest'}={}){
    const order=({newest:'l.created_at DESC',price_low:'l.price ASC,l.created_at DESC',price_high:'l.price DESC,l.created_at DESC'})[sort]||'l.created_at DESC';
    const allowed=['all','puck','paddle','trail','arena','crest'];if(!allowed.includes(type))type='all';
    const rows=await db.prepare(`SELECT l.* FROM market_listings l JOIN users s ON s.id=l.seller_id WHERE l.status='active' AND s.dev=? AND s.banned=0 ORDER BY ${order} LIMIT 100`).all(Number(dev));
    const views=await Promise.all(rows.map(marketView));return views.filter(x=>x&&x.item&&(type==='all'||x.item.type===type));
  }
  async function marketMine(id){const rows=await db.prepare('SELECT * FROM market_listings WHERE seller_id=? ORDER BY created_at DESC LIMIT 50').all(id);return Promise.all(rows.map(marketView));}
  async function marketCreate(id,itemId,price,key){return await idempotent(id,key,{action:'market_create',itemId,price},async()=>{
    if(!Number.isSafeInteger(price)||price<1||price>1000000)fail(400,'Цена должна быть целым числом от 1 до 1 000 000 лэйров.');
    const seller=await user(id),base=CATALOG.find(i=>i.id===itemId),item=base&&marketOffer(base,Season.parse(await Season.read(db)));
    if(!item?.marketable)fail(409,'Этот предмет нельзя выставить на рынок.');
    if(await db.prepare("SELECT id FROM market_listings WHERE seller_id=? AND item_id=? AND status='active'").get(id,itemId))fail(409,'Этот предмет уже выставлен на рынок.');
    if(!seller.owned.includes(itemId))fail(409,'Предмет должен находиться в твоей коллекции.');
    const active=(await db.prepare("SELECT COUNT(*) AS n FROM market_listings WHERE seller_id=? AND status='active'").get(id)).n;
    if(active>=10)fail(409,'Можно одновременно выставить не более 10 предметов.');
    const now=Date.now(),listing={id:randomUUID(),seller_id:id,item_id:itemId,price,status:'active',buyer_id:null,created_at:now,updated_at:now};
    seller.owned=seller.owned.filter(x=>x!==itemId);if(seller.equipped[item.type]===itemId)seller.equipped[item.type]=DEFAULTS[item.type];
    await db.prepare('UPDATE users SET owned=?,equipped=? WHERE id=?').run(JSON.stringify(seller.owned),JSON.stringify(seller.equipped),id);
    await db.prepare('INSERT INTO market_listings(id,seller_id,item_id,price,status,buyer_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)').run(listing.id,id,itemId,price,'active',null,now,now);
    await audit(id,'market_list',listing.id,{item_id:itemId,price});return {ok:true,listing:await marketView(listing),user:await user(id)};
  });}
  async function marketCancel(id,listingId,key){return await idempotent(id,key,{action:'market_cancel',listingId},async()=>{
    const listing=await db.prepare('SELECT * FROM market_listings WHERE id=?').get(listingId);
    if(!listing||listing.seller_id!==id)fail(404,'Активное объявление не найдено.');if(listing.status!=='active')fail(409,'Это объявление уже закрыто.');
    const seller=await user(id);if(!seller.owned.includes(listing.item_id))seller.owned.push(listing.item_id);const now=Date.now();
    await db.prepare('UPDATE users SET owned=? WHERE id=?').run(JSON.stringify(seller.owned),id);
    await db.prepare("UPDATE market_listings SET status='cancelled',updated_at=? WHERE id=? AND status='active'").run(now,listingId);
    await audit(id,'market_cancel',listingId,{item_id:listing.item_id});return {ok:true,listing:await marketView({...listing,status:'cancelled',updated_at:now}),user:await user(id)};
  });}
  async function marketBuy(id,listingId,key){return await idempotent(id,key,{action:'market_buy',listingId},async()=>{
    const listing=await db.prepare('SELECT * FROM market_listings WHERE id=?').get(listingId);if(!listing||listing.status!=='active')fail(404,'Предложение уже недоступно.');
    if(listing.seller_id===id)fail(409,'Нельзя купить собственное объявление.');
    const buyer=await user(id),seller=await user(listing.seller_id),item=CATALOG.find(x=>x.id===listing.item_id);
    if(!seller||seller.banned)fail(409,'Продавец временно недоступен.');if(buyer.dev!==seller.dev)fail(403,'Тестовые и реальные аккаунты имеют отдельный рынок.');
    if(!transferable(item))fail(409,'Предмет больше нельзя передать.');
    if(buyer.owned.includes(item.id))fail(409,'Этот предмет уже есть в твоей коллекции.');
    if(buyer.balance<listing.price)fail(409,'Недостаточно лэйров.','insufficient_funds');
    buyer.owned.push(item.id);
    await db.prepare('UPDATE users SET balance=balance-?,owned=? WHERE id=?').run(listing.price,JSON.stringify(buyer.owned),id);
    await db.prepare('UPDATE users SET balance=balance+? WHERE id=?').run(listing.price,seller.id);
    const now=Date.now();await db.prepare("UPDATE market_listings SET status='sold',buyer_id=?,updated_at=? WHERE id=? AND status='active'").run(id,now,listingId);
    await audit(id,'market_buy',listingId,{item_id:item.id,price:listing.price,seller_id:seller.id});await audit(seller.id,'market_sale',listingId,{item_id:item.id,price:listing.price,buyer_id:id});
    return {ok:true,item,price:Number(listing.price),listing:await marketView({...listing,status:'sold',buyer_id:id,updated_at:now}),user:await user(id),seller:{name:seller.name}};
  });}

  async function readChallenge(id,dev,lock=false){
    if(typeof id!=='string'||!/^[a-f0-9]{32}$/.test(id))fail(404,'Вызов не найден.');
    const key='shot_challenge:'+id,row=await db.prepare('SELECT value FROM meta WHERE key=?'+(lock?' FOR UPDATE':'')).get(key);
    if(!row)fail(404,'Вызов не найден или уже завершён.');
    const record=JSON.parse(row.value);
    if(record.expires_at<=Date.now()){await db.prepare('DELETE FROM meta WHERE key=?').run(key);fail(410,'Срок действия вызова закончился.');}
    if(record.dev!==!!dev)fail(404,'Вызов не найден.');
    return {key,record};
  }
  async function createChallenge(id,matchId,key){return await idempotent(id,key,{action:'challenge_create',matchId},async()=>{
    if(typeof matchId!=='string'||!matchId||matchId.length>128)fail(400,'Укажи завершённый матч.');
  const row=await db.prepare("SELECT result FROM matches WHERE id=? AND status='finished'").get(matchId);
  const match=JSON.parse(row?.result||'{}');
  const slot=Object.keys(match.roster||{}).find(k=>match.roster[k]===id);
  if(!slot||match.void||!match.shots?.[slot])fail(404,'Для тебя нет гола в этом матче.');
  const shot=match.shots[slot];
  const owner=await user(id),clean=validateChallengeShot(shot),now=Date.now(),challengeId=randomUUID().replace(/-/g,'');
    if(!require('../public/js/shot_challenge').deadline(clean))fail(400,'Этот гол нельзя повторить.');
  const record={id:challengeId,creator_id:id,creator_name:owner.name,dev:!!owner.dev,shot:clean,created_at:now,expires_at:now+7*24*60*60*1000,results:[]};
    await db.prepare('INSERT INTO meta(key,value) VALUES(?,?)').run('shot_challenge:'+challengeId,JSON.stringify(record));
    await audit(id,'challenge_create',challengeId,{map:clean.map});
    return {ok:true,id:challengeId,challenge:challengeView(record)};
  });}
  async function getChallenge(id,dev){return challengeView((await readChallenge(id,dev)).record);}
  async function submitChallengeResult(id,playerId,runs,key){return await idempotent(playerId,key,{action:'challenge_result',id,runs},async()=>{
    if(!Array.isArray(runs))fail(400,'Нужны три попытки.');
    await db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(playerId);
    const player=await user(playerId),{key:storageKey,record}=await readChallenge(id,player.dev,true),now=Date.now();
    const saves=require('../public/js/shot_challenge').verify(record.shot,runs);
  if(saves===null)fail(400,'Повтор попытки повреждён.');
  const previous=record.results.find(x=>x.player_id===playerId);
    if(!previous||saves>previous.saves){
      record.results=record.results.filter(x=>x.player_id!==playerId);
      record.results.push({player_id:playerId,player_name:player.name,saves,played_at:now});
    }
    record.results=record.results.slice(-100);
    await db.prepare('UPDATE meta SET value=? WHERE key=?').run(JSON.stringify(record),storageKey);
    await audit(playerId,'challenge_result',id,{saves});
    return {ok:true,saves,personal_best:Math.max(saves,previous?.saves||0),challenge:challengeView(record)};
  });}
async function claimLeague(id,stage,key){
  return idempotent(id,key,{action:'league_collect',stage},async ()=>{
   await db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(id);
   const u=await user(id),prize=Club.collectStage(u.stats,stage);
   if(!prize)fail(409,'Приз закрыт или уже получен.','league_unavailable');
   await db.prepare('UPDATE users SET balance=balance+?,stats=? WHERE id=?').run(prize.kind==='layrs'?prize.amount:0,JSON.stringify(u.stats),id);
   await audit(id,'league_collect',String(stage),prize);
   return {ok:true,prize};
  });
 }
 async function grantLeague(id){return tx(async ()=>{
   const u=await user(id);
   if(!u||u.banned)fail(403,'Профиль недоступен.');
   const grant=Club.advance(u);
   if(!grant)return u;
   await db.prepare('UPDATE users SET balance=balance+?,owned=?,stats=? WHERE id=?').run(grant.coins,JSON.stringify(u.owned),JSON.stringify(u.stats),id);
   await audit(id,'league_catchup',String(grant.end),grant);
   return user(id);
 });}
 async function beginMatch(id,blue,red,context={}){return await tx(async ()=>{
  const roster=context.roster||{blue,red};
  if(![2,4].includes(Object.keys(roster).length)||new Set(Object.values(roster)).size!==Object.keys(roster).length)fail(400,'Состав матча некорректен.');
  await db.prepare("INSERT INTO matches VALUES(?,?,?,'active',NULL,?)").run(id,blue,red,Date.now());
  await db.prepare('INSERT INTO meta(key,value) VALUES(?,?)').run('match:'+id,JSON.stringify({roster,mode:context.mode||'ranked',bots:context.bots||{}}));
 });}
 async function finishMatch(id,result){return await tx(async ()=>{
  const m=await db.prepare('SELECT * FROM matches WHERE id=?').get(id);if(!m)fail(404,'Матч не найден.');
  if(m.status!=='active')return {duplicate:true,...JSON.parse(m.result||'{}')};
  const metadata=JSON.parse((await db.prepare('SELECT value FROM meta WHERE key=?').get('match:'+id))?.value||'{}');
  const roster=metadata.roster||{blue:m.blue_id,red:m.red_id},mode=Modes.get(metadata.mode||'ranked');
  const at=Date.now(),data={...result,id,at,mode:mode.id,roster,ratingSystem:Ranks.VERSION,players:{}},users={};
  for(const [slot,uid] of Object.entries(roster))users[slot]=metadata.bots?.[slot]||await user(uid);
  for(const [slot,u] of Object.entries(users)){
   if(u.is_bot)continue;
   const opponents=Object.entries(users).filter(([key])=>Modes.team(key)!==Modes.team(slot)).map(([,v])=>v);
   const previous=(await db.prepare('SELECT data FROM history WHERE user_id=? AND created_at>=?').all(u.id,at-86400000)).map(r=>JSON.parse(r.data));
   const planned=settlePlayer({id,at,result,mode,slot,user:u,opponents,previous,roll:{chance:randomInt(1000000)/1000000,tier:randomInt(1000000)/1000000}});
   if(planned.record.delta>0){
     const grants=Club.advance({stats:planned.stats,rating:planned.rating,owned:u.owned},true);
     if(grants)planned.record.league=grants;
   }
   const cupRow=Cup.entry(u,planned,Object.keys(metadata.bots||{}).length>0);
   if(cupRow)await db.prepare(Cup.saveSQL).run(...cupRow);
   await db.prepare('UPDATE users SET rating=?,balance=balance+?,stats=?,owned=? WHERE id=?').run(planned.rating,planned.reward+(planned.record.league?.coins||0),JSON.stringify(planned.stats),JSON.stringify(u.owned),u.id);
   await db.prepare('INSERT INTO history VALUES(?,?,?,?)').run(id,u.id,JSON.stringify(planned.record),at);
   data.players[slot]=planned.record;
  }
  await db.prepare("UPDATE matches SET status='finished',result=? WHERE id=?").run(JSON.stringify(data),id);
  await audit('server','match_result',id,{winner:result.winner,reason:result.reason,mode:mode.id});return data;
 });}
  async function history(id) {
    return Promise.all((await db.prepare('SELECT data FROM history WHERE user_id=? ORDER BY created_at DESC LIMIT 100').all(id)).map(async r=>{const m=JSON.parse(r.data);if(!m.opponent_ids||m.opponent_ids.length===1)m.opponent=displayName(await row(m.opponent_id)||{name:m.opponent});return m;}));
  }
  async function boxHistory(id) {
    return (await db.prepare('SELECT data FROM boxes WHERE user_id=? ORDER BY created_at DESC LIMIT 100').all(id)).map(r => JSON.parse(r.data));
  }
  async function leaderboard(dev) {
    return (await db.prepare(Leaders.query).all(Number(dev))).map(Leaders.player);
  }
  async function savePuckArt(id,puck,entries,key,finish) {
    const art = require('./puck-art');
    const stickers = art.validate(puck,entries);
    return idempotent(id,key,{action:'puck_art',puck,stickers,finish},async ()=>{
      await db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(id);
      const stats = art.update(await user(id),puck,stickers,finish);
      await db.prepare('UPDATE users SET stats=? WHERE id=?').run(stats,id);
      return {ok:true,puck,stickers};
    });
  }

  async function saveOutfit(id,slot,key){return await idempotent(id,key,{action:'save_outfit',slot},async()=>{
    if(!Number.isInteger(slot)||slot<0||slot>2)fail(400,'Выбери один из трёх слотов.');
    await db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(id);
    const u=await user(id),types=['puck','paddle','trail','arena'],gear={};
    for(const type of types){
      const itemId=u.equipped[type],item=CATALOG.find(x=>x.id===itemId);
      if(!item||item.type!==type||!u.owned.includes(itemId))fail(409,'Нельзя сохранить комплект: часть предметов отсутствует.');
      gear[type]=itemId;
    }
    if(u.equipped.crest)gear.crest=u.equipped.crest;
    if(u.equipped.flair)gear.flair=u.equipped.flair;
    if(u.equipped.design)gear.design=u.equipped.design;
    if(u.equipped.edge)gear.edge=u.equipped.edge;
    const slots=Array.isArray(u.stats.loadouts)?u.stats.loadouts.slice(0,3):[null,null,null];
    while(slots.length<3)slots.push(null);
    slots[slot]={gear,at:Date.now()};
    u.stats.loadouts=slots;
    await db.prepare('UPDATE users SET stats=? WHERE id=?').run(JSON.stringify(u.stats),id);
    await audit(id,'outfit_save',String(slot),{gear});
    return {ok:true,slot,user:await user(id)};
  });}
  async function applyOutfit(id,slot,key){return await idempotent(id,key,{action:'apply_outfit',slot},async()=>{
    if(!Number.isInteger(slot)||slot<0||slot>2)fail(400,'Выбери один из трёх слотов.');
    await db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(id);
    const u=await user(id),gear=u.stats.loadouts?.[slot]?.gear;
    if(!gear||typeof gear!=='object')fail(409,'В этом слоте ещё нет комплекта.');
    for(const type of ['puck','paddle','trail','arena']){
      const itemId=gear[type],item=CATALOG.find(x=>x.id===itemId);
      if(!item||item.type!==type||!u.owned.includes(itemId))fail(409,'В комплекте есть предмет, которого уже нет в коллекции.');
    }
    await db.prepare('UPDATE users SET equipped=? WHERE id=?').run(JSON.stringify(require('./dress')(u,{flair:{},...gear},CATALOG,fail)),id);
    await audit(id,'outfit_apply',String(slot),{gear});
    return {ok:true,slot,user:await user(id)};
  });}


  async function claimSeasonGift(id,day,track,key,at=Date.now()){
    return idempotent(id,key,{action:'season_gift56',day,track},async()=>{
      await db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(id);
      const u=await user(id),reward=Gifts56.claim(u.stats,day,track,at);
      if(!reward)fail(409,'Подарок ещё закрыт или уже получен.','gift_unavailable');
      await db.prepare('UPDATE users SET balance=balance+?,stats=? WHERE id=?').run(reward.kind==='layrs'?reward.amount:0,JSON.stringify(u.stats),id);
      await audit(id,'season_gift56',String(day),{track,reward});
      return {ok:true,reward,gifts:Gifts56.status(u.stats,at)};
    });
  }
  async function claimAllSeasonGifts(id,key,at=Date.now()){
    return idempotent(id,key,{action:'season_gift_all57'},async ()=>{
      await db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(id);
      const u=await user(id),result=Gifts56.claimAll(u.stats,at);
      if(result.rewards.length){
        await db.prepare('UPDATE users SET balance=balance+?,stats=? WHERE id=?').run(result.layrs,JSON.stringify(u.stats),id);
        await audit(id,'season_gift_all57',Gifts56.ID,result);
      }
      return {ok:true,...result,gifts:Gifts56.status(u.stats,at)};
    });
  }
  async function getSeasonPass(id,at=Date.now()){
    const u=await user(id);if(!u)fail(404,'Игрок не найден.');
    const records=(await db.prepare('SELECT data FROM history WHERE user_id=? AND created_at>=? AND created_at<?')
      .all(id,SeasonPass.START,SeasonPass.END)).map(r=>JSON.parse(r.data));
    return SeasonPass.status(u.stats,records,at);
  }
  async function claimSeasonLevel(id,level,key,at=Date.now()){return await idempotent(id,key,{action:'season_level',level},async()=>{
    await db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(id);
    const u=await user(id),view=await getSeasonPass(id,at);
    const reward=SeasonPass.claimLevel(u.stats,level,view,u.owned,CATALOG);
    if(!reward)fail(409,'Уровень ещё закрыт, уже получен или сезон завершён.','season_level_unavailable');
    const coins=reward.kind==='layrs'?reward.amount:0;
    await db.prepare('UPDATE users SET balance=balance+?,owned=?,stats=? WHERE id=?')
      .run(coins,JSON.stringify(u.owned),JSON.stringify(u.stats),id);
    await audit(id,'season_level',String(level),{season:SeasonPass.ID,reward});
    return {ok:true,reward,user:await user(id),pass:await getSeasonPass(id)};
  });}
  async function claimSeasonTask(id,taskId,key,at=Date.now()){return await idempotent(id,key,{action:'season_task',taskId},async()=>{
    await db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(id);
    const u=await user(id),view=await getSeasonPass(id,at),reward=SeasonPass.claimTask(u.stats,taskId,view);
    if(!reward)fail(409,'Задание ещё не выполнено или награда уже получена.','season_task_unavailable');
    await db.prepare('UPDATE users SET stats=? WHERE id=?').run(JSON.stringify(u.stats),id);
    await audit(id,'season_task',taskId,{season:SeasonPass.ID,day:new Date(view.serverTime).toISOString().slice(0,10),xp:reward.xp});
    return {ok:true,reward,user:await user(id),pass:await getSeasonPass(id)};
  });}

  async function getMissions(id,at=Date.now()){
    const u=await user(id);if(!u)fail(404,'Игрок не найден.');
    const lower=Date.parse(new Date(at).toISOString().slice(0,10)+'T00:00:00.000Z');
    const records=(await db.prepare('SELECT data FROM history WHERE user_id=? AND created_at>=?').all(id,lower)).map(r=>JSON.parse(r.data));
    return Missions.status(u.stats,records,at);
  }
  async function claimMission(id,missionId,key){return await idempotent(id,key,{action:'mission',missionId},async()=>{
    // Different idempotency keys still serialize all account reward mutations.
    await db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(id);
    const u=await user(id),at=Date.now(),state=await getMissions(id,at);
    const grant=Missions.claimStats(u.stats,missionId,state);
    if(!grant)fail(409,'Задание ещё не выполнено или награда уже получена.','mission_unavailable');
    const coins=grant.kind==='layrs'?grant.amount:0;
    await db.prepare('UPDATE users SET balance=balance+?,stats=? WHERE id=?').run(coins,JSON.stringify(u.stats),id);
    await audit(id,'daily_mission',missionId,{day:state.day,grant});
    return {ok:true,mission_id:missionId,reward:grant,user:await user(id),missions:await getMissions(id,at)};
  });}
  async function craftItem(id,itemId,key){return await idempotent(id,key,{action:'craft',itemId},async()=>{
    await db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(id);
    const u=await user(id),item=CATALOG.find(x=>x.id===itemId),cost=Missions.craftCost(item);
    if(!item||!cost||!['puck','paddle','trail','arena'].includes(item.type))fail(400,'Этот предмет нельзя собрать из фрагментов.');
    if(u.owned.includes(itemId))fail(409,'Этот предмет уже есть в коллекции.');
    const season=Season.parse(await Season.read(db)),offer=Season.itemOffer(item,season);
    if(!offer.for_sale)fail(409,'Этот предмет временно недоступен.');
    if((Number(u.stats.fragments)||0)<cost)fail(409,'Не хватает фрагментов.','not_enough_fragments');
    u.stats.fragments-=cost;u.owned.push(itemId);
    await db.prepare('UPDATE users SET stats=?,owned=? WHERE id=?').run(JSON.stringify(u.stats),JSON.stringify(u.owned),id);
    await audit(id,'craft',itemId,{fragments:cost});
    return {ok:true,item,cost,user:await user(id)};
  });}

  async function users(q = '') {
    return await Promise.all((await db.prepare('SELECT id FROM users WHERE name LIKE ? OR id LIKE ? ORDER BY created_at DESC LIMIT 100').all('%' + q + '%', '%' + q + '%')).map(async r => await user(r.id)));
  }
  async function ban(actor, id, banned, reason, key) {
    return await idempotent(actor, key, {
      action: 'ban',
      id,
      banned,
      reason
    }, async () => {
      if (!(await row(id))) fail(404, 'Игрок не найден.');
      if (actor === id) fail(400, 'Нельзя заблокировать свой аккаунт.');
      await db.prepare('UPDATE users SET banned=? WHERE id=?').run(Number(banned), id);
      await audit(actor, banned ? 'ban' : 'unban', id, {
        reason
      });
      return {
        ok: true,
        user: await user(id)
      };
    });
  }
  async function audits() {
    return (await db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 150').all()).map(r => ({
      ...r,
      data: JSON.parse(r.data)
    }));
  }
  async function createInvoice(u, key, signature, product) {
    return await idempotent(u.id, key, signature, async () => {
      const id = randomUUID(),
        payload = 'leura:' + id,
        box = product.kind === 'box' ? product.box : null,
        pack = product.pack;
      await db.prepare("INSERT INTO invoices(id,user_id,payload,telegram_id,stars,chips,status,created_at,product) VALUES(?,?,?,?,?,?,'pending',?,?)").run(id, u.id, payload, u.telegram_id, box ? box.stars : pack.stars, box ? 0 : pack.chips, Date.now(), JSON.stringify(product));
      return {
        ok: true,
        id,
        payload
      };
    });
  }
  async function acceptCheckout(q) {
    return await tx(async () => {
      const tg = require('./telegram.js'),
        order = await db.prepare('SELECT * FROM invoices WHERE payload=?').get(q.invoice_payload);
      if (!order || (await user(order.user_id))?.banned || order.status === 'paid' || Date.now() - order.created_at > 900000) fail(409, 'Счёт истёк или уже оплачен.');
      if(order.product&&JSON.parse(order.product).kind==='season-pass'){
        await db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(order.user_id);
        if(Gifts56.state((await user(order.user_id)).stats).pass||!Gifts56.status({},Date.now()).active)fail(409,'Пропуск уже активен или сезон завершён.');
        const other=await db.prepare("SELECT i.id FROM invoices i JOIN audit a ON a.target=i.id AND a.action='checkout' WHERE i.user_id=? AND i.id<>? AND i.status='pending' AND i.product LIKE ?").get(order.user_id,order.id,'%"kind":"season-pass"%');
        if(other)fail(409,'Подождите завершения предыдущего платежа.');
      }
      tg.validatePreCheckout(q, {
        payload: order.payload,
        telegramId: order.telegram_id,
        stars: order.stars
      });
      const previous = await db.prepare("SELECT data FROM audit WHERE action='checkout' AND target=? ORDER BY id DESC LIMIT 1").get(order.id);
      if (previous && JSON.parse(previous.data).query_id !== q.id) fail(409, 'Счёт уже используется.');
      if (!previous) await audit('telegram', 'checkout', order.id, {
        query_id: q.id
      });
    });
  }
  async function settlePayment(order, verified) {
    return await tx(async () => {
      const fresh = await db.prepare('SELECT * FROM invoices WHERE id=?').get(order.id);
      if (fresh.status === 'paid') {
        if (fresh.charge_id !== verified.chargeId) await audit('telegram', 'duplicate_charge_alert', fresh.id, {
          charge_id: verified.chargeId
        });
        return;
      }
      const used = await db.prepare('SELECT id FROM invoices WHERE charge_id=?').get(verified.chargeId);
      if (used && used.id !== order.id) fail(409, 'Этот платёж уже обработан.', 'charge_already_used');
      await db.prepare("UPDATE invoices SET status='paid',charge_id=? WHERE id=?").run(verified.chargeId, order.id);
      const product = fresh.product ? JSON.parse(fresh.product) : {
        kind: 'layrs'
      };
      let fulfillment;
      if (product.kind === 'box') fulfillment = await awardBox(order.user_id, product.box, {
        currency: 'XTR',
        spent: order.stars,
        order_id: order.id
      });else if(product.kind==='season-pass'){
        await db.prepare('SELECT id FROM users WHERE id=? FOR UPDATE').get(order.user_id);
        const u=await user(order.user_id);Gifts56.activate(u.stats,product.season);
        await db.prepare('UPDATE users SET stats=? WHERE id=?').run(JSON.stringify(u.stats),order.user_id);
        fulfillment={kind:'season-pass',season:product.season};
      }else {
        await db.prepare('UPDATE users SET balance=balance+? WHERE id=?').run(order.chips, order.user_id);
        fulfillment = {
          kind: 'layrs',
          amount: order.chips
        };
      }
      await db.prepare('UPDATE invoices SET fulfillment=? WHERE id=?').run(JSON.stringify(fulfillment), order.id);
      await audit('telegram', 'payment', order.id, {
        kind: product.kind,
        chips: order.chips,
        stars: order.stars
      });
    });
  }
  return {
    setPrivacy,
    createInvoice,
    acceptCheckout,
    settlePayment,
    db,
    tx,
    user,
    row,
    createUser,
    session,
    authenticate,
    audit,
    idempotent,
    purchase,
    dress,
    equip,
    equipTitle,
    buyShowcase,openBox,
    awardBox,
    gift,
    marketBrowse,marketMine,marketCreate,marketCancel,marketBuy,createChallenge,getChallenge,submitChallengeResult,
    claimLeague,grantLeague,beginMatch,
    cup:(u,at)=>Cup.forUser(db,u,at),
    finishMatch,
    history,
    boxHistory,
    claimSeasonGift,claimAllSeasonGifts,getSeasonPass,
    claimSeasonLevel,
    claimSeasonTask,
    getMissions,
    claimMission,
    craftItem,
    savePuckArt,saveOutfit,
    applyOutfit,
    leaderboard,
    users,
    ban,
    audits,
    close: async () => await db.close()
  };
}
module.exports = {
  createPostgresStore
};

