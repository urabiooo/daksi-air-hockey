'use strict';
const Gifts56=require('./season-gifts');
const Showcase=require('./window-offer');
const Club=require('./club-economy');

const Cup = require('./cup');
const Season = require('./season-control');
const Missions = require('./missions');
const SeasonPass = require('./season-pass');
const {DatabaseSync}=require('node:sqlite');
const {randomUUID,createHash,randomBytes,randomInt}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const Leaders=require('./leaderboard');
const {displayName,safePhoto,parseProfile}=require('./identity');
const Modes=require('../public/js/modes');
const Physics=require('../public/js/physics');
const {settlePlayer}=require('./match-rewards');
const Ranks=require('../public/js/ranks.js');
const CATALOG=require('../public/js/economy.js').getCatalog();
const Pucks=require('../public/js/pucks');
const DEFAULTS={puck:Pucks.starter,paddle:'paddle-ion',trail:'trail-clean',arena:'arena-graphite',surround:'surround-club'};
const BOXES=[{id:'club',name:'Импульс',description:'Одна рулетка — один предмет. Дубликат возвращает 25% цены предмета в лэйрах. Все награды — косметика.',price:250,stars:1,rewards:[{item_id:'trail-photon',probability:.60},{item_id:'arena-dusk',probability:.25},{item_id:'paddle-cryo',probability:.10},{item_id:'paddle-solar',probability:.05}]}];
BOXES.push({id:'neon',name:'Неон',description:'Следы шайбы. Дубликат: 25% цены предмета.',price:350,stars:1,rewards:[{item_id:'trail-photon',probability:.55},{item_id:'trail-plasma',probability:.35},{item_id:'trail-flare',probability:.10}]},{id:'arena',name:'Арена',description:'Покрытия поля. Только оформление, без преимущества.',price:400,stars:1,rewards:[{item_id:'arena-dusk',probability:.55},{item_id:'arena-frost',probability:.35},{item_id:'arena-circuit',probability:.10}]});
Object.assign(BOXES[0],{rarity:'Редкий',color:'#89b9e5'});Object.assign(BOXES[1],{rarity:'Эпический',color:'#bb95ef'});Object.assign(BOXES[2],{rarity:'Эпический',color:'#79cbdc'});
BOXES.push(...[{"id": "titan", "name": "Титан", "rarity": "Редкий", "color": "#7aa9e4", "price": 300, "stars": 1, "description": "Матовые биты новой коллекции. Дубликат возвращает 25% цены.", "rewards": [{"item_id": "paddle-nova", "probability": 0.4}, {"item_id": "paddle-copper", "probability": 0.35}, {"item_id": "paddle-cobalt", "probability": 0.2}, {"item_id": "paddle-eclipse", "probability": 0.05}]}, {"id": "elite", "name": "Элита", "rarity": "Легендарный", "color": "#edc981", "price": 900, "stars": 1, "description": "Коллекции ROYAL, ECLIPSE и AURORA. Все предметы доступны и в магазине.", "rewards": [{"item_id": "paddle-eclipse", "probability": 0.35}, {"item_id": "trail-royal", "probability": 0.3}, {"item_id": "arena-royal", "probability": 0.2}, {"item_id": "paddle-aurora", "probability": 0.1}, {"item_id": "trail-aurora", "probability": 0.05}]}, {"id": "aurora", "name": "Аврора", "rarity": "Мифический", "color": "#b4f7de", "price": 1200, "stars": 1, "description": "Северная палитра: нефрит, прилив и редкое сияние.", "rewards": [{"item_id": "paddle-jade", "probability": 0.3}, {"item_id": "trail-tide", "probability": 0.3}, {"item_id": "arena-aurora", "probability": 0.2}, {"item_id": "paddle-aurora", "probability": 0.15}, {"item_id": "trail-aurora", "probability": 0.05}]}]);
BOXES.push({id:'winter',name:'Зимний сейф',description:'Коллекция первого сезона',rarity:'Сезонный',color:'#b85b64',price:600,stars:1,rewards:[
 {item_id:'paddle-ribbon',probability:.31},{item_id:'trail-snow',probability:.25},{item_id:'surround-pines',probability:.20},
 {item_id:'arena-solstice',probability:.15},{item_id:'surround-auroralake',probability:.07},{item_id:'surround-gala',probability:.02}
]});
function puckBox(id,name,model,rarity,color,entries) {
 const rewards=entries.map(([face,weight])=>({item_id:'puck-'+face,probability:weight/100}));
 return {id,name,model,rarity,color,price:500,stars:1,rewards};
}
BOXES.push(
 puckBox('faces','Фабрика масок','winter','Сезонный','#df92b7',[['corgi',26],['lucky',20],['axolotl',17],['pop',12],['moon',10],['ninja',8],['mask',5],['globe',2]]),
 puckBox('pitlane','Пит-лейн','titan','Эпический','#e3a961',[['fox',28],['frog',24],['vinyl',17],['turbine',14],['ninja',8],['panther',5],['koi',3],['dragon',1]])
);
const glassItems=CATALOG.filter(item=>item.glass);
for(const [id,name,model,includes] of [
 ['glass-heroes','Герои под стеклом','winter',n=>n<=12||n>=37],
 ['glass-street','Ночные улицы','titan',n=>n>=13&&n<=24],
 ['glass-worlds','Дальние миры','aurora',n=>n>=25&&n<=36]
]){
 const entries=glassItems.filter(i=>includes(Number(i.glass)));
 const weight=i=>({'Редкая':62,'Эпическая':30,'Легендарная':7,'Мифическая':1})[i.rarity];
 const total=entries.reduce((sum,i)=>sum+weight(i),0);
 BOXES.push({id,name,model,color:'#969fdd',rarity:'Коллекционный',price:500,stars:0,
  rewards:entries.map(i=>({item_id:i.id,probability:weight(i)/total}))});
}
BOXES.push(...require('../public/js/regalia').boxes);
// Trade eligibility belongs to the underlying collectible, not the current promo price.
const rewardIds=new Set(BOXES.flatMap(b=>b.rewards.map(r=>r.item_id)));
const starters=new Set(Object.values(DEFAULTS));
function transferable(item){
 return !!item && !item.leagueOnly && !starters.has(item.id) && item.type!=='surround' &&
   (rewardIds.has(item.id)||(!item.seasonExclusive&&item.price>0));
}
function marketOffer(base,season){
 const offer=Season.itemOffer(base,season);
 return {...offer,marketable:transferable(base)&&!season.hiddenItems.includes(base.id)&&season.shop};
}
// Access is by daily choice or earned ticket. Never charge for opening.
for(const box of BOXES)Object.assign(box,{regular_price:box.price,price:0,free:true,
 description:'Ежедневный выбор или заработанный кейс. Повторы дают фрагменты.'});
const PACKS=[{id:'layrs_250',stars:1,chips:250},{id:'layrs_1250',stars:5,chips:1250},{id:'layrs_2500',stars:10,chips:2500}];
const SEASON={id:'2026-preseason',title:'Предсезон · Восхождение',endsAt:null,rewards:Ranks.TITLES.filter(t=>t.stat==='peakRating').map(t=>({title:t.name,rating:t.need})),note:'Титулы за достигнутый ранг остаются в коллекции. Сброс рейтинга и призовой фонд пока не объявлены.'};
const league=Ranks.rank;
// Old accounts acquire the starter in their inventory view. No rating or wallet migration.
function equipmentFor(row) {
 const owned = [...new Set([...JSON.parse(row.owned),Pucks.starter])];
 return {owned,inventory:[...owned],equipped:{puck:Pucks.starter,...JSON.parse(row.equipped)}};
}
function hash(value){return createHash('sha256').update(value).digest('hex');}
function fail(status,message,code='invalid_request'){const e=new Error(message);e.status=status;e.code=code;throw e;}

function validateChallengeShot(shot){
 if(!shot||typeof shot!=='object')fail(400,'Не удалось подготовить удар для вызова.');
 const map=String(shot.map||'classic');
 if(!Modes.maps[map])fail(400,'Для этого корта нельзя создать вызов.');
 const field=Modes.geometry(map),x=Number(shot.x),y=Number(shot.y),vx=Number(shot.vx),vy=Number(shot.vy),speed=Math.hypot(vx,vy);
 if(![x,y,vx,vy].every(Number.isFinite)||x<field.left+50||x>field.right-50||y<field.top+100||y>field.bottom-150||vy<160||speed<300||speed>Physics.constants.puckMaxSpeed+100)
  fail(400,'Траектория удара не подходит для испытания.');
 return {map,x:Math.round(x),y:Math.round(y),vx:Math.round(vx),vy:Math.round(vy)};
}
function challengeView(record){
 return {id:record.id,creator_name:record.creator_name,shot:{...record.shot},created_at:record.created_at,expires_at:record.expires_at,
  results:(record.results||[]).slice().sort((a,b)=>b.saves-a.saves||a.played_at-b.played_at).slice(0,20)
   .map(r=>({name:r.player_name,saves:r.saves,played_at:r.played_at}))};
}
function createStore(filename='data/leura.sqlite'){
 if(filename!==':memory:')fs.mkdirSync(path.dirname(path.resolve(filename)),{recursive:true});
 const db=new DatabaseSync(filename);db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, telegram_id TEXT UNIQUE, name TEXT NOT NULL, dev INTEGER NOT NULL DEFAULT 0, rating INTEGER NOT NULL DEFAULT 0, balance INTEGER NOT NULL DEFAULT 600 CHECK(balance>=0), owned TEXT NOT NULL, equipped TEXT NOT NULL, stats TEXT NOT NULL, banned INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),expires_at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS receipts(user_id TEXT NOT NULL, key TEXT NOT NULL, request_hash TEXT NOT NULL, response TEXT NOT NULL,created_at INTEGER NOT NULL,PRIMARY KEY(user_id,key));
 CREATE TABLE IF NOT EXISTS matches(id TEXT PRIMARY KEY,blue_id TEXT NOT NULL,red_id TEXT NOT NULL,status TEXT NOT NULL,result TEXT,created_at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS history(match_id TEXT NOT NULL,user_id TEXT NOT NULL,data TEXT NOT NULL,created_at INTEGER NOT NULL,PRIMARY KEY(match_id,user_id));
 CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT,actor TEXT NOT NULL,action TEXT NOT NULL,target TEXT NOT NULL,data TEXT NOT NULL,created_at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS boxes(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,data TEXT NOT NULL,created_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS market_listings(id TEXT PRIMARY KEY,seller_id TEXT NOT NULL REFERENCES users(id),item_id TEXT NOT NULL,price INTEGER NOT NULL CHECK(price>0),status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','sold','cancelled')),buyer_id TEXT REFERENCES users(id),created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS market_active_created ON market_listings(status,created_at DESC);
  CREATE INDEX IF NOT EXISTS market_seller_created ON market_listings(seller_id,created_at DESC);
 CREATE TABLE IF NOT EXISTS invoices(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,payload TEXT UNIQUE NOT NULL,telegram_id TEXT NOT NULL,stars INTEGER NOT NULL,chips INTEGER NOT NULL,url TEXT,status TEXT NOT NULL,charge_id TEXT UNIQUE,created_at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS rating_migrations(user_id TEXT PRIMARY KEY,before INTEGER NOT NULL,after INTEGER NOT NULL,at INTEGER NOT NULL);
 `);
 const userColumns=db.prepare('PRAGMA table_info(users)').all().map(c=>c.name);
 if(!userColumns.includes('title_id'))db.exec("ALTER TABLE users ADD COLUMN title_id TEXT NOT NULL DEFAULT 'rookie'");
 for(const field of ['telegram_username','telegram_name'])if(!userColumns.includes(field))db.exec(`ALTER TABLE users ADD COLUMN ${field} TEXT NOT NULL DEFAULT ''`);
 const invoiceColumns=db.prepare('PRAGMA table_info(invoices)').all().map(c=>c.name);
 if(!invoiceColumns.includes('product'))db.exec("ALTER TABLE invoices ADD COLUMN product TEXT");
 if(!invoiceColumns.includes('fulfillment'))db.exec("ALTER TABLE invoices ADD COLUMN fulfillment TEXT");
 if(!db.prepare("SELECT value FROM meta WHERE key='rating_system'").get())tx(()=>{
  const at=Date.now();
  for(const u of db.prepare('SELECT id,rating,stats FROM users').all()){
   const rating=Math.max(0,u.rating-1000),stats=JSON.parse(u.stats);stats.peakRating=rating;
   db.prepare('INSERT OR IGNORE INTO rating_migrations VALUES(?,?,?,?)').run(u.id,u.rating,rating,at);
   db.prepare('UPDATE users SET rating=?,stats=? WHERE id=?').run(rating,JSON.stringify(stats),u.id);
  }
  // Historical receipts/scores remain immutable evidence of the old rating system.
  db.prepare("INSERT INTO meta VALUES('rating_system','2')").run();
 });
 // No live simulation can survive a process restart. Preserve interrupted records without rating or reward changes.
 db.prepare("UPDATE matches SET status='interrupted',result=? WHERE status='active'").run(JSON.stringify({reason:'server_restart',void:true}));
 function tx(fn){db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}
 function row(id){return db.prepare('SELECT * FROM users WHERE id=?').get(id);}
 function user(id){
  const u=row(id);if(!u)return null;const profile=parseProfile(db.prepare('SELECT value FROM meta WHERE key=?').get('profile:'+id)?.value);const stats=JSON.parse(u.stats);stats.peakRating=Math.max(stats.peakRating||0,u.rating);
  const titles=Ranks.titles(stats),selected=titles.find(t=>t.id===u.title_id&&t.unlocked)||titles[0];
  return {id:u.id,telegram_id:u.telegram_id,name:displayName(u),display_name:displayName(u),avatar_url:profile.hide_photo?'':profile.photo,hide_photo:profile.hide_photo,telegram_username:u.telegram_username,telegram_name:u.telegram_name,dev:!!u.dev,rating:u.rating,dr:u.rating,...league(u.rating),ratingSystem:Ranks.VERSION,
   balance:u.balance,chips:u.balance,currency:'лэйры',...equipmentFor(u),stats,matches:stats.matches,wins:stats.wins,losses:stats.losses,banned:!!u.banned,
   title:selected.name,title_id:selected.id,title_color:selected.color,titles,created_at:u.created_at};
 }
 function createUser({id,telegramId=null,name='Игрок',username='',photo='',dev=false}){
  // Only the verified initData route supplies Telegram identity. Never identify
  // accounts by a mutable username, or accept a client-selected competitive name.
  const clean=Array.from(String(name).replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').trim()).slice(0,48).join('')||'Игрок';
  const handle=telegramId&&typeof username==='string'&&/^[a-z0-9_]{1,64}$/i.test(username)?username:'';
  const display=clean;
  const exists=row(id);if(!exists){db.prepare('INSERT INTO users(id,telegram_id,name,dev,rating,owned,equipped,stats,created_at,telegram_username,telegram_name) VALUES(?,?,?,?,0,?,?,?,?,?,?)').run(id,telegramId,display,Number(dev),JSON.stringify(Object.values(DEFAULTS)),JSON.stringify(DEFAULTS),JSON.stringify({matches:0,wins:0,losses:0,draws:0,goalsFor:0,goalsAgainst:0,xp:0,level:1,peakRating:0}),Date.now(),handle,telegramId?clean:'');}
  else if(telegramId){db.prepare('UPDATE users SET name=?,telegram_username=?,telegram_name=? WHERE id=?').run(display,handle,clean,id);}
  const oldProfile=parseProfile(db.prepare('SELECT value FROM meta WHERE key=?').get('profile:'+id)?.value);if(telegramId)db.prepare('INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run('profile:'+id,JSON.stringify({...oldProfile,photo:safePhoto(photo)}));return user(id);
 }
 function setPrivacy(id,hide){if(typeof hide!=='boolean')fail(400,'Нужен переключатель приватности.');return tx(()=>{const p=parseProfile(db.prepare('SELECT value FROM meta WHERE key=?').get('profile:'+id)?.value);db.prepare('INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run('profile:'+id,JSON.stringify({...p,hide_photo:hide}));return user(id);});}
 function session(id){const token=randomBytes(32).toString('base64url');db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash(token),id,Date.now()+86400000);db.prepare('DELETE FROM sessions WHERE expires_at<?').run(Date.now());return token;}
 function authenticate(token){if(typeof token!=='string'||token.length>150)return null;const s=db.prepare('SELECT user_id FROM sessions WHERE token_hash=? AND expires_at>?').get(hash(token),Date.now());return s?user(s.user_id):null;}
 function audit(actor,action,target,data={}){db.prepare('INSERT INTO audit(actor,action,target,data,created_at) VALUES(?,?,?,?,?)').run(actor,action,target,JSON.stringify(data),Date.now());}
 function idempotent(id,key,request,fn){if(typeof key!=='string'||!/^[A-Za-z0-9_.:-]{8,128}$/.test(key))fail(400,'Нужен корректный Idempotency-Key.','idempotency_required');const digest=hash(JSON.stringify(request));return tx(()=>{const old=db.prepare('SELECT * FROM receipts WHERE user_id=? AND key=?').get(id,key);if(old){if(old.request_hash!==digest)fail(409,'Этот ключ уже использован для другого действия.','idempotency_conflict');return {...JSON.parse(old.response),duplicate_request:true};}const result=fn();db.prepare('INSERT INTO receipts VALUES(?,?,?,?,?)').run(id,key,digest,JSON.stringify(result),Date.now());return result;});}
 function purchase(id,itemId,key,expected){return idempotent(id,key,{action:'purchase',itemId},()=>{const u=user(id),base=CATALOG.find(i=>i.id===itemId),item=base&&Season.itemOffer(base,Season.parse(Season.read(db)));if(!item)fail(404,'Предмет не найден.');if(u.owned.includes(itemId))return {ok:true,already_owned:true,user:u};if(!item.for_sale)fail(409,'Продажа этого предмета закрыта.');Club.checkPrice(item,expected,fail);if(u.balance<item.price)fail(409,'Недостаточно лэйров.','insufficient_funds');u.owned.push(itemId);db.prepare('UPDATE users SET balance=balance-?,owned=? WHERE id=?').run(item.price,JSON.stringify(u.owned),id);audit(id,'purchase',itemId,{spent:item.price});return {ok:true,item,spent:item.price,user:user(id)};});}
 function dress(id,gear,key){
    return idempotent(id,key,{action:'dress',gear},()=>{
      
      const u=user(id), next=require('./dress')(u,gear,CATALOG,fail);
      db.prepare('UPDATE users SET equipped=? WHERE id=?').run(JSON.stringify(next),id);
      audit(id,'dress',next.paddle);
      return {ok:true,user:user(id)};
    });
  }
  function equip(id,itemId,key){return idempotent(id,key,{action:'equip',itemId},()=>{const u=user(id),item=CATALOG.find(i=>i.id===itemId);if(!item||item.type==='surround'||!u.owned.includes(itemId))fail(409,'Предмет отсутствует в доступной косметике.');u.equipped[item.type]=itemId;db.prepare('UPDATE users SET equipped=? WHERE id=?').run(JSON.stringify(u.equipped),id);audit(id,'equip',itemId);return {ok:true,user:user(id)};});}
 function equipTitle(id,titleId,key){return idempotent(id,key,{action:'title',titleId},()=>{const title=user(id).titles.find(t=>t.id===titleId&&t.unlocked);if(!title)fail(409,'Этот титул ещё не заслужен.','title_locked');db.prepare('UPDATE users SET title_id=? WHERE id=?').run(titleId,id);audit(id,'title',titleId);return {ok:true,user:user(id)};});}
 // Called only within an enclosing transaction: currency purchase or verified payment.
 function awardBox(id,box,{currency='layr',spent=box.price,order_id=null}={}){
  const u=user(id),cost=currency==='layr'?spent:0;
  if(u.balance<cost)fail(409,'Недостаточно лэйров.','insufficient_funds');
  const roll=randomInt(1000000)/1000000;let total=0;
  const reward=box.rewards.find(r=>(total+=r.probability)>roll)||box.rewards.at(-1),item=CATALOG.find(i=>i.id===reward.item_id);
  const duplicate=u.owned.includes(item.id),refund=duplicate?Club.refund(item,currency):0;
  const fragments=duplicate?Missions.rewardDuplicate(item,currency):0;
  if(fragments)u.stats.fragments=Math.min(1000000000,Math.max(0,Number(u.stats.fragments)||0)+fragments);
  if(!duplicate)u.owned.push(item.id);
  db.prepare('UPDATE users SET balance=balance-?+?,owned=?,stats=? WHERE id=?').run(cost,refund,JSON.stringify(u.owned),JSON.stringify(u.stats),id);
  const result={ok:true,id:randomUUID(),at:Date.now(),box_id:box.id,item,duplicate,refund,fragments,probability:reward.probability,currency,spent,order_id};
  db.prepare('INSERT INTO boxes VALUES(?,?,?,?)').run(result.id,id,JSON.stringify(result),result.at);
  audit(id,'box',result.id,{boxId:box.id,item_id:item.id,refund,fragments,currency,spent,order_id});return result;
 }
 function buyShowcase(id,boxId,key,expected){
  return idempotent(id,key,{action:'showcase',boxId,...expected},()=>{
   const live=Season.parse(Season.read(db)),u=user(id);
   const box=Showcase.reserve(u,Season.findBox(boxId,BOXES,live),live,CATALOG,expected,fail);
   db.prepare('UPDATE users SET stats=? WHERE id=?').run(JSON.stringify(u.stats),id);
   return {...awardBox(id,box,{currency:'layr',spent:box.price}),user:user(id)};
  });
 }
 function openBox(id,boxId,key,useInventory=false,promoOnly=false){return idempotent(id,key,{action:'box',boxId,...(promoOnly?{promoOnly:true}:{}),...(useInventory?{useInventory:true}:{})},()=>{
  const box=Season.findBox(boxId,BOXES,Season.parse(Season.read(db)));if(!box)fail(404,'Ящик не найден.');
  const u=user(id),currency=Club.openSource(u.stats,box,useInventory,promoOnly,fail);
  if(currency!=='promo')db.prepare('UPDATE users SET stats=? WHERE id=?').run(JSON.stringify(u.stats),id);
  return {...awardBox(id,box,{currency,spent:0}),user:user(id)};
 });}
 function gift(id,recipientId,itemId,key){return idempotent(id,key,{action:'gift',recipientId,itemId},()=>{if(id===recipientId)fail(400,'Выбери другого получателя.');const from=user(id),to=user(recipientId),item=CATALOG.find(i=>i.id===itemId);if(!to||to.banned)fail(404,'Получатель не найден.');if(from.dev!==to.dev)fail(403,'Тестовые и реальные аккаунты имеют отдельную экономику.');if(!transferable(item) || !from.owned.includes(itemId))fail(409,'Выбери предмет из своих вещей, который можно передать.');if(to.owned.includes(itemId))fail(409,'У получателя уже есть этот предмет.');from.owned=from.owned.filter(x=>x!==itemId);if(from.equipped[item.type]===itemId)from.equipped[item.type]=DEFAULTS[item.type];to.owned.push(itemId);db.prepare('UPDATE users SET owned=?,equipped=? WHERE id=?').run(JSON.stringify(from.owned),JSON.stringify(from.equipped),id);db.prepare('UPDATE users SET owned=? WHERE id=?').run(JSON.stringify(to.owned),to.id);audit(id,'gift',to.id,{item_id:itemId});return {ok:true,item,recipient:{id:to.id,name:to.name},user:user(id)};});}

 function marketView(r){
  if(!r)return null;
  const item=CATALOG.find(x=>x.id===r.item_id),seller=user(r.seller_id),buyer=r.buyer_id?user(r.buyer_id):null;
  return {id:r.id,item_id:r.item_id,item:item?{...item}:null,price:Number(r.price),status:r.status,created_at:Number(r.created_at),updated_at:Number(r.updated_at),seller:seller?{id:seller.id,name:seller.name,avatar_url:seller.avatar_url}:null,buyer:buyer?{id:buyer.id,name:buyer.name}:null};
 }
 function marketBrowse(dev,{type='all',sort='newest'}={}){
  const order=({newest:'l.created_at DESC',price_low:'l.price ASC,l.created_at DESC',price_high:'l.price DESC,l.created_at DESC'})[sort]||'l.created_at DESC';
  const allowed=['all','puck','paddle','trail','arena','crest'];if(!allowed.includes(type))type='all';
  const rows=db.prepare(`SELECT l.* FROM market_listings l JOIN users s ON s.id=l.seller_id WHERE l.status='active' AND s.dev=? AND s.banned=0 ORDER BY ${order} LIMIT 100`).all(Number(dev));
  return rows.map(marketView).filter(x=>x&&x.item&&(type==='all'||x.item.type===type));
 }
 function marketMine(id){return db.prepare('SELECT * FROM market_listings WHERE seller_id=? ORDER BY created_at DESC LIMIT 50').all(id).map(marketView);}
 function marketCreate(id,itemId,price,key){return idempotent(id,key,{action:'market_create',itemId,price},()=>{
  if(!Number.isSafeInteger(price)||price<1||price>1000000)fail(400,'Цена должна быть целым числом от 1 до 1 000 000 лэйров.');
  const seller=user(id),base=CATALOG.find(i=>i.id===itemId),item=base&&marketOffer(base,Season.parse(Season.read(db)));
  if(!item?.marketable)fail(409,'Этот предмет нельзя выставить на рынок.');
  if(db.prepare("SELECT id FROM market_listings WHERE seller_id=? AND item_id=? AND status='active'").get(id,itemId))fail(409,'Этот предмет уже выставлен на рынок.');
    if(!seller.owned.includes(itemId))fail(409,'Предмет должен находиться в твоей коллекции.');
  if(db.prepare("SELECT COUNT(*) AS n FROM market_listings WHERE seller_id=? AND status='active'").get(id).n>=10)fail(409,'Можно одновременно выставить не более 10 предметов.');
  const now=Date.now(),listing={id:randomUUID(),seller_id:id,item_id:itemId,price,status:'active',buyer_id:null,created_at:now,updated_at:now};
  seller.owned=seller.owned.filter(x=>x!==itemId);if(seller.equipped[item.type]===itemId)seller.equipped[item.type]=DEFAULTS[item.type];
  db.prepare('UPDATE users SET owned=?,equipped=? WHERE id=?').run(JSON.stringify(seller.owned),JSON.stringify(seller.equipped),id);
  db.prepare('INSERT INTO market_listings(id,seller_id,item_id,price,status,buyer_id,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)').run(listing.id,id,itemId,price,'active',null,now,now);
  audit(id,'market_list',listing.id,{item_id:itemId,price});return {ok:true,listing:marketView(listing),user:user(id)};
 });}
 function marketCancel(id,listingId,key){return idempotent(id,key,{action:'market_cancel',listingId},()=>{
  const listing=db.prepare('SELECT * FROM market_listings WHERE id=?').get(listingId);
  if(!listing||listing.seller_id!==id)fail(404,'Активное объявление не найдено.');
  if(listing.status!=='active')fail(409,'Это объявление уже закрыто.');
  const seller=user(id);if(!seller.owned.includes(listing.item_id))seller.owned.push(listing.item_id);const now=Date.now();
  db.prepare('UPDATE users SET owned=? WHERE id=?').run(JSON.stringify(seller.owned),id);
  db.prepare("UPDATE market_listings SET status='cancelled',updated_at=? WHERE id=? AND status='active'").run(now,listingId);
  audit(id,'market_cancel',listingId,{item_id:listing.item_id});return {ok:true,listing:marketView({...listing,status:'cancelled',updated_at:now}),user:user(id)};
 });}
 function marketBuy(id,listingId,key){return idempotent(id,key,{action:'market_buy',listingId},()=>{
  const listing=db.prepare('SELECT * FROM market_listings WHERE id=?').get(listingId);
  if(!listing||listing.status!=='active')fail(404,'Предложение уже недоступно.');
  if(listing.seller_id===id)fail(409,'Нельзя купить собственное объявление.');
  const buyer=user(id),seller=user(listing.seller_id),item=CATALOG.find(x=>x.id===listing.item_id);
  if(!seller||seller.banned)fail(409,'Продавец временно недоступен.');
  if(buyer.dev!==seller.dev)fail(403,'Тестовые и реальные аккаунты имеют отдельный рынок.');
  if(!transferable(item))fail(409,'Предмет больше нельзя передать.');
  if(buyer.owned.includes(item.id))fail(409,'Этот предмет уже есть в твоей коллекции.');
  if(buyer.balance<listing.price)fail(409,'Недостаточно лэйров.','insufficient_funds');
  buyer.owned.push(item.id);
  db.prepare('UPDATE users SET balance=balance-?,owned=? WHERE id=?').run(listing.price,JSON.stringify(buyer.owned),id);
  db.prepare('UPDATE users SET balance=balance+? WHERE id=?').run(listing.price,seller.id);
  const now=Date.now();db.prepare("UPDATE market_listings SET status='sold',buyer_id=?,updated_at=? WHERE id=? AND status='active'").run(id,now,listingId);
  audit(id,'market_buy',listingId,{item_id:item.id,price:listing.price,seller_id:seller.id});audit(seller.id,'market_sale',listingId,{item_id:item.id,price:listing.price,buyer_id:id});
  return {ok:true,item,price:Number(listing.price),listing:marketView({...listing,status:'sold',buyer_id:id,updated_at:now}),user:user(id),seller:{name:seller.name}};
 });}

 function readChallenge(id,dev){
  if(typeof id!=='string'||!/^[a-f0-9]{32}$/.test(id))fail(404,'Вызов не найден.');
  const key='shot_challenge:'+id,row=db.prepare('SELECT value FROM meta WHERE key=?').get(key);
  if(!row)fail(404,'Вызов не найден или уже завершён.');
  const record=JSON.parse(row.value);
  if(record.expires_at<=Date.now()){db.prepare('DELETE FROM meta WHERE key=?').run(key);fail(410,'Срок действия вызова закончился.');}
  if(record.dev!==!!dev)fail(404,'Вызов не найден.');
  return {key,record};
 }
 function createChallenge(id,matchId,key){return idempotent(id,key,{action:'challenge_create',matchId},()=>{
  if(typeof matchId!=='string'||!matchId||matchId.length>128)fail(400,'Укажи завершённый матч.');
  const row=db.prepare("SELECT result FROM matches WHERE id=? AND status='finished'").get(matchId);
  const match=JSON.parse(row?.result||'{}');
  const slot=Object.keys(match.roster||{}).find(k=>match.roster[k]===id);
  if(!slot||match.void||!match.shots?.[slot])fail(404,'Для тебя нет гола в этом матче.');
  const shot=match.shots[slot];
  const owner=user(id),clean=validateChallengeShot(shot),now=Date.now(),challengeId=randomUUID().replace(/-/g,'');
  if(!require('../public/js/shot_challenge').deadline(clean))fail(400,'Этот гол нельзя повторить.');
  const record={id:challengeId,creator_id:id,creator_name:owner.name,dev:!!owner.dev,shot:clean,created_at:now,expires_at:now+7*24*60*60*1000,results:[]};
  db.prepare('INSERT INTO meta(key,value) VALUES(?,?)').run('shot_challenge:'+challengeId,JSON.stringify(record));
  audit(id,'challenge_create',challengeId,{map:clean.map});
  return {ok:true,id:challengeId,challenge:challengeView(record)};
 });}
 function getChallenge(id,dev){return challengeView(readChallenge(id,dev).record);}
 function submitChallengeResult(id,playerId,runs,key){return idempotent(playerId,key,{action:'challenge_result',id,runs},()=>{
  if(!Array.isArray(runs))fail(400,'Нужны три попытки.');
  const player=user(playerId),{key:storageKey,record}=readChallenge(id,player.dev),now=Date.now();
  const saves=require('../public/js/shot_challenge').verify(record.shot,runs);
  if(saves===null)fail(400,'Повтор попытки повреждён.');
  const previous=record.results.find(x=>x.player_id===playerId);
  if(!previous||saves>previous.saves){
   record.results=record.results.filter(x=>x.player_id!==playerId);
   record.results.push({player_id:playerId,player_name:player.name,saves,played_at:now});
  }
  record.results=record.results.slice(-100);
  db.prepare('UPDATE meta SET value=? WHERE key=?').run(JSON.stringify(record),storageKey);
  audit(playerId,'challenge_result',id,{saves});
  return {ok:true,saves,personal_best:Math.max(saves,previous?.saves||0),challenge:challengeView(record)};
 });}
 function claimLeague(id,stage,key){
  return idempotent(id,key,{action:'league_collect',stage},()=>{
   
   const u=user(id),prize=Club.collectStage(u.stats,stage);
   if(!prize)fail(409,'Приз закрыт или уже получен.','league_unavailable');
   db.prepare('UPDATE users SET balance=balance+?,stats=? WHERE id=?').run(prize.kind==='layrs'?prize.amount:0,JSON.stringify(u.stats),id);
   audit(id,'league_collect',String(stage),prize);
   return {ok:true,prize};
  });
 }
 function grantLeague(id){return tx(()=>{
   const u=user(id);
   if(!u||u.banned)fail(403,'Профиль недоступен.');
   const grant=Club.advance(u);
   if(!grant)return u;
   db.prepare('UPDATE users SET balance=balance+?,owned=?,stats=? WHERE id=?').run(grant.coins,JSON.stringify(u.owned),JSON.stringify(u.stats),id);
   audit(id,'league_catchup',String(grant.end),grant);
   return user(id);
 });}
 function beginMatch(id,blue,red,context={}){return tx(()=>{
  const roster=context.roster||{blue,red};
  if(![2,4].includes(Object.keys(roster).length)||new Set(Object.values(roster)).size!==Object.keys(roster).length)fail(400,'Состав матча некорректен.');
  db.prepare("INSERT INTO matches VALUES(?,?,?,'active',NULL,?)").run(id,blue,red,Date.now());
  db.prepare('INSERT INTO meta(key,value) VALUES(?,?)').run('match:'+id,JSON.stringify({roster,mode:context.mode||'ranked',bots:context.bots||{}}));
 });}
 function finishMatch(id,result){return tx(()=>{
  const m=db.prepare('SELECT * FROM matches WHERE id=?').get(id);if(!m)fail(404,'Матч не найден.');
  if(m.status!=='active')return {duplicate:true,...JSON.parse(m.result||'{}')};
  const metadata=JSON.parse((db.prepare('SELECT value FROM meta WHERE key=?').get('match:'+id))?.value||'{}');
  const roster=metadata.roster||{blue:m.blue_id,red:m.red_id},mode=Modes.get(metadata.mode||'ranked');
  const at=Date.now(),data={...result,id,at,mode:mode.id,roster,ratingSystem:Ranks.VERSION,players:{}},users={};
  for(const [slot,uid] of Object.entries(roster))users[slot]=metadata.bots?.[slot]||user(uid);
  for(const [slot,u] of Object.entries(users)){
   if(u.is_bot)continue;
   const opponents=Object.entries(users).filter(([key])=>Modes.team(key)!==Modes.team(slot)).map(([,v])=>v);
   const previous=(db.prepare('SELECT data FROM history WHERE user_id=? AND created_at>=?').all(u.id,at-86400000)).map(r=>JSON.parse(r.data));
   const planned=settlePlayer({id,at,result,mode,slot,user:u,opponents,previous,roll:{chance:randomInt(1000000)/1000000,tier:randomInt(1000000)/1000000}});
   if(planned.record.delta>0){
     const grants=Club.advance({stats:planned.stats,rating:planned.rating,owned:u.owned},true);
     if(grants)planned.record.league=grants;
   }
   const cupRow=Cup.entry(u,planned,Object.keys(metadata.bots||{}).length>0);
   if(cupRow)db.prepare(Cup.saveSQL).run(...cupRow);
   db.prepare('UPDATE users SET rating=?,balance=balance+?,stats=?,owned=? WHERE id=?').run(planned.rating,planned.reward+(planned.record.league?.coins||0),JSON.stringify(planned.stats),JSON.stringify(u.owned),u.id);
   db.prepare('INSERT INTO history VALUES(?,?,?,?)').run(id,u.id,JSON.stringify(planned.record),at);
   data.players[slot]=planned.record;
  }
  db.prepare("UPDATE matches SET status='finished',result=? WHERE id=?").run(JSON.stringify(data),id);
  audit('server','match_result',id,{winner:result.winner,reason:result.reason,mode:mode.id});return data;
 });}
 function history(id){return db.prepare('SELECT data FROM history WHERE user_id=? ORDER BY created_at DESC LIMIT 100').all(id).map(r=>{const m=JSON.parse(r.data);if(!m.opponent_ids||m.opponent_ids.length===1)m.opponent=displayName(row(m.opponent_id)||{name:m.opponent});return m;});}
 function boxHistory(id){return db.prepare('SELECT data FROM boxes WHERE user_id=? ORDER BY created_at DESC LIMIT 100').all(id).map(r=>JSON.parse(r.data));}


 function savePuckArt(id,puck,entries,key,finish) {
    const art = require('./puck-art');
    const stickers = art.validate(puck,entries);
    return idempotent(id,key,{action:'puck_art',puck,stickers,finish},()=>{
      
      const stats = art.update(user(id),puck,stickers,finish);
      db.prepare('UPDATE users SET stats=? WHERE id=?').run(stats,id);
      return {ok:true,puck,stickers};
    });
  }

  function saveOutfit(id,slot,key){return idempotent(id,key,{action:'save_outfit',slot},()=>{
  if(!Number.isInteger(slot)||slot<0||slot>2)fail(400,'Выбери один из трёх слотов.');
  const u=user(id),types=['puck','paddle','trail','arena'],gear={};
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
  db.prepare('UPDATE users SET stats=? WHERE id=?').run(JSON.stringify(u.stats),id);
  audit(id,'outfit_save',String(slot),{gear});
  return {ok:true,slot,user:user(id)};
 });}
 function applyOutfit(id,slot,key){return idempotent(id,key,{action:'apply_outfit',slot},()=>{
  if(!Number.isInteger(slot)||slot<0||slot>2)fail(400,'Выбери один из трёх слотов.');
  const u=user(id),gear=u.stats.loadouts?.[slot]?.gear;
  if(!gear||typeof gear!=='object')fail(409,'В этом слоте ещё нет комплекта.');
  for(const type of ['puck','paddle','trail','arena']){
   const itemId=gear[type],item=CATALOG.find(x=>x.id===itemId);
   if(!item||item.type!==type||!u.owned.includes(itemId))fail(409,'В комплекте есть предмет, которого уже нет в коллекции.');
  }
  db.prepare('UPDATE users SET equipped=? WHERE id=?').run(JSON.stringify(require('./dress')(u,{flair:{},...gear},CATALOG,fail)),id);
  audit(id,'outfit_apply',String(slot),{gear});
  return {ok:true,slot,user:user(id)};
 });}


 function claimSeasonGift(id,day,track,key,at=Date.now()){
  return idempotent(id,key,{action:'season_gift56',day,track},()=>{
   const u=user(id),reward=Gifts56.claim(u.stats,day,track,at);
   if(!reward)fail(409,'Подарок ещё закрыт или уже получен.','gift_unavailable');
   db.prepare('UPDATE users SET balance=balance+?,stats=? WHERE id=?').run(reward.kind==='layrs'?reward.amount:0,JSON.stringify(u.stats),id);
   audit(id,'season_gift56',String(day),{track,reward});
   return {ok:true,reward,gifts:Gifts56.status(u.stats,at)};
  });
 }
  function claimAllSeasonGifts(id,key,at=Date.now()){
    return idempotent(id,key,{action:'season_gift_all57'},()=>{
      
      const u=user(id),result=Gifts56.claimAll(u.stats,at);
      if(result.rewards.length){
        db.prepare('UPDATE users SET balance=balance+?,stats=? WHERE id=?').run(result.layrs,JSON.stringify(u.stats),id);
        audit(id,'season_gift_all57',Gifts56.ID,result);
      }
      return {ok:true,...result,gifts:Gifts56.status(u.stats,at)};
    });
  }
 function getSeasonPass(id,at=Date.now()){
  const u=user(id);if(!u)fail(404,'Игрок не найден.');
  const records=db.prepare('SELECT data FROM history WHERE user_id=? AND created_at>=? AND created_at<?')
    .all(id,SeasonPass.START,SeasonPass.END).map(r=>JSON.parse(r.data));
  return SeasonPass.status(u.stats,records,at);
 }
 function claimSeasonLevel(id,level,key,at=Date.now()){return idempotent(id,key,{action:'season_level',level},()=>{
  const u=user(id),view=getSeasonPass(id,at);
  const reward=SeasonPass.claimLevel(u.stats,level,view,u.owned,CATALOG);
  if(!reward)fail(409,'Уровень ещё закрыт, уже получен или сезон завершён.','season_level_unavailable');
  const coins=reward.kind==='layrs'?reward.amount:0;
  db.prepare('UPDATE users SET balance=balance+?,owned=?,stats=? WHERE id=?')
    .run(coins,JSON.stringify(u.owned),JSON.stringify(u.stats),id);
  audit(id,'season_level',String(level),{season:SeasonPass.ID,reward});
  return {ok:true,reward,user:user(id),pass:getSeasonPass(id)};
 });}
 function claimSeasonTask(id,taskId,key,at=Date.now()){return idempotent(id,key,{action:'season_task',taskId},()=>{
  const u=user(id),view=getSeasonPass(id,at),reward=SeasonPass.claimTask(u.stats,taskId,view);
  if(!reward)fail(409,'Задание ещё не выполнено или награда уже получена.','season_task_unavailable');
  db.prepare('UPDATE users SET stats=? WHERE id=?').run(JSON.stringify(u.stats),id);
  audit(id,'season_task',taskId,{season:SeasonPass.ID,day:new Date(view.serverTime).toISOString().slice(0,10),xp:reward.xp});
  return {ok:true,reward,user:user(id),pass:getSeasonPass(id)};
 });}

 function getMissions(id,at=Date.now()){
  const u=user(id);if(!u)fail(404,'Игрок не найден.');
  const lower=Date.parse(new Date(at).toISOString().slice(0,10)+'T00:00:00.000Z');
  const records=db.prepare('SELECT data FROM history WHERE user_id=? AND created_at>=?').all(id,lower).map(r=>JSON.parse(r.data));
  return Missions.status(u.stats,records,at);
 }
 function claimMission(id,missionId,key){return idempotent(id,key,{action:'mission',missionId},()=>{
  const u=user(id),at=Date.now(),status=getMissions(id,at);
  const grant=Missions.claimStats(u.stats,missionId,status);
  if(!grant)fail(409,'Задание ещё не выполнено или награда уже получена.','mission_unavailable');
  const coins=grant.kind==='layrs'?grant.amount:0;
  db.prepare('UPDATE users SET balance=balance+?,stats=? WHERE id=?').run(coins,JSON.stringify(u.stats),id);
  audit(id,'daily_mission',missionId,{day:status.day,grant});
  return {ok:true,mission_id:missionId,reward:grant,user:user(id),missions:getMissions(id,at)};
 });}
 function craftItem(id,itemId,key){return idempotent(id,key,{action:'craft',itemId},()=>{
  const u=user(id),item=CATALOG.find(x=>x.id===itemId);
  const cost=Missions.craftCost(item);
  if(!item||!cost||!['puck','paddle','trail','arena'].includes(item.type))fail(400,'Этот предмет нельзя собрать из фрагментов.');
  if(u.owned.includes(itemId))fail(409,'Этот предмет уже есть в коллекции.');
  const season=Season.parse(Season.read(db)),offer=Season.itemOffer(item,season);
  if(!offer.for_sale)fail(409,'Этот предмет временно недоступен.');
  if((Number(u.stats.fragments)||0)<cost)fail(409,'Не хватает фрагментов.','not_enough_fragments');
  u.stats.fragments-=cost;u.owned.push(itemId);
  db.prepare('UPDATE users SET stats=?,owned=? WHERE id=?').run(JSON.stringify(u.stats),JSON.stringify(u.owned),id);
  audit(id,'craft',itemId,{fragments:cost});
  return {ok:true,item,cost,user:user(id)};
 });}

 function leaderboard(dev){
  return db.prepare(Leaders.query).all(Number(dev)).map(Leaders.player);
 }
 function users(q=''){return db.prepare('SELECT id FROM users WHERE name LIKE ? OR id LIKE ? ORDER BY created_at DESC LIMIT 100').all('%'+q+'%','%'+q+'%').map(r=>user(r.id));}
 function ban(actor,id,banned,reason,key){return idempotent(actor,key,{action:'ban',id,banned,reason},()=>{if(!row(id))fail(404,'Игрок не найден.');if(actor===id)fail(400,'Нельзя заблокировать свой аккаунт.');db.prepare('UPDATE users SET banned=? WHERE id=?').run(Number(banned),id);audit(actor,banned?'ban':'unban',id,{reason});return {ok:true,user:user(id)};});}
 function audits(){return db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 150').all().map(r=>({...r,data:JSON.parse(r.data)}));}
 function createInvoice(u,key,signature,product){return idempotent(u.id,key,signature,()=>{
  const id=randomUUID(),payload='leura:'+id,box=product.kind==='box'?product.box:null,pack=product.pack;
  db.prepare("INSERT INTO invoices(id,user_id,payload,telegram_id,stars,chips,status,created_at,product) VALUES(?,?,?,?,?,?,'pending',?,?)").run(id,u.id,payload,u.telegram_id,box?box.stars:pack.stars,box?0:pack.chips,Date.now(),JSON.stringify(product));
  return {ok:true,id,payload};
 });}
 function acceptCheckout(q){return tx(()=>{
  const tg=require('./telegram.js'),order=db.prepare('SELECT * FROM invoices WHERE payload=?').get(q.invoice_payload);
  if(!order||user(order.user_id)?.banned||order.status==='paid'||Date.now()-order.created_at>900000)fail(409,'Счёт истёк или уже оплачен.');
  if(order.product&&JSON.parse(order.product).kind==='season-pass'){
   if(Gifts56.state(user(order.user_id).stats).pass||!Gifts56.status({},Date.now()).active)fail(409,'Пропуск уже активен или сезон завершён.');
   const other=db.prepare("SELECT i.id FROM invoices i JOIN audit a ON a.target=i.id AND a.action='checkout' WHERE i.user_id=? AND i.id<>? AND i.status='pending' AND i.product LIKE ?").get(order.user_id,order.id,'%"kind":"season-pass"%');
   if(other)fail(409,'Подождите завершения предыдущего платежа.');
  }
  tg.validatePreCheckout(q,{payload:order.payload,telegramId:order.telegram_id,stars:order.stars});
  const previous=db.prepare("SELECT data FROM audit WHERE action='checkout' AND target=? ORDER BY id DESC LIMIT 1").get(order.id);
  if(previous&&JSON.parse(previous.data).query_id!==q.id)fail(409,'Счёт уже используется.');
  if(!previous)audit('telegram','checkout',order.id,{query_id:q.id});
 });}
 function settlePayment(order,verified){return tx(()=>{
  const fresh=db.prepare('SELECT * FROM invoices WHERE id=?').get(order.id);
  if(fresh.status==='paid'){if(fresh.charge_id!==verified.chargeId)audit('telegram','duplicate_charge_alert',fresh.id,{charge_id:verified.chargeId});return;}
  const used=db.prepare('SELECT id FROM invoices WHERE charge_id=?').get(verified.chargeId);
  if(used&&used.id!==order.id)fail(409,'Этот платёж уже обработан.','charge_already_used');
  db.prepare("UPDATE invoices SET status='paid',charge_id=? WHERE id=?").run(verified.chargeId,order.id);
  const product=fresh.product?JSON.parse(fresh.product):{kind:'layrs'};let fulfillment;
  if(product.kind==='box')fulfillment=awardBox(order.user_id,product.box,{currency:'XTR',spent:order.stars,order_id:order.id});
  else if(product.kind==='season-pass'){const u=user(order.user_id);Gifts56.activate(u.stats,product.season);db.prepare('UPDATE users SET stats=? WHERE id=?').run(JSON.stringify(u.stats),order.user_id);fulfillment={kind:'season-pass',season:product.season};}
  else{db.prepare('UPDATE users SET balance=balance+? WHERE id=?').run(order.chips,order.user_id);fulfillment={kind:'layrs',amount:order.chips};}
  db.prepare('UPDATE invoices SET fulfillment=? WHERE id=?').run(JSON.stringify(fulfillment),order.id);
  audit('telegram','payment',order.id,{kind:product.kind,chips:order.chips,stars:order.stars});
 });}
 return {cup:(u,at)=>Cup.forUser(db,u,at),setPrivacy,createInvoice,acceptCheckout,settlePayment,db,tx,user,row,createUser,session,authenticate,audit,idempotent,purchase,dress,equip,equipTitle,buyShowcase,openBox,awardBox,gift,marketBrowse,marketMine,marketCreate,marketCancel,marketBuy,createChallenge,getChallenge,submitChallengeResult,claimLeague,grantLeague,beginMatch,finishMatch,history,boxHistory,claimSeasonGift,claimAllSeasonGifts,getSeasonPass,claimSeasonLevel,claimSeasonTask,getMissions,claimMission,craftItem,savePuckArt,saveOutfit,applyOutfit,leaderboard,users,ban,audits,close:()=>db.close()};
}
module.exports={marketOffer,transferable,equipmentFor,createStore,CATALOG,BOXES,PACKS,DEFAULTS,SEASON,league,hash,fail,validateChallengeShot,challengeView};

