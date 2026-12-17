'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');const {mkdtempSync,rmSync}=require('node:fs');const {tmpdir}=require('node:os');const path=require('node:path');
const {createPostgresStore}=require('../server/postgres-store');
// Runs PostgreSQL itself in WASM, not a SQL mock. One connection is serialized
// because PGlite is single-session; hosted pg pool/network are checked separately.
const {poolFor}=require('./helpers/pglite');
async function open(dir){return createPostgresStore({pool:poolFor(new PGlite(dir)),exclusive:false});}
test('PostgreSQL wallet, concurrent receipts, rollback, gifts and restart persistence',async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'leura-pg-'));let s;try{
 s=await open(dir);await Promise.all(Array.from({length:4},()=>s.createUser({id:'a',telegramId:'101',name:'A'})));await s.createUser({id:'b',telegramId:'102',name:'B'});
const season=require('../server/season-control');
 await season.save(s,'fixture',{...season.fresh(),freeCosmetics:false},require('../server/store').CATALOG,require('../server/store').BOXES);
  const copies=await Promise.all(Array.from({length:8},()=>s.purchase('a','paddle-volt','same_purchase')));assert.equal(copies.filter(x=>!x.duplicate_request).length,1);assert.equal((await s.user('a')).balance,200);
 await assert.rejects(s.purchase('a','arena-frost','same_purchase'),e=>e.status===409);
 await s.equip('a','paddle-volt','equip_once');await s.gift('a','b','paddle-volt','gift_once');assert.equal((await s.user('b')).owned.filter(x=>x==='paddle-volt').length,1);
 await assert.rejects(s.tx(async()=>{await s.db.prepare('UPDATE users SET balance=0 WHERE id=?').run('a');throw Error('rollback');}));assert.equal((await s.user('a')).balance,200);
 const box=await s.openBox('b','club','box_once');assert.equal((await s.openBox('b','club','box_once')).id,box.id);
 await s.beginMatch('m','a','b');const results=await Promise.all(Array.from({length:5},()=>s.finishMatch('m',{winner:'blue',reason:'timeout',elapsed:180,score:{blue:3,red:1}})));assert.equal(results.filter(x=>!x.duplicate).length,1);assert.equal((await s.history('a')).length,1);assert.equal((await s.leaderboard(false)).length,2);
 const before=await s.user('a');await s.beginMatch('interrupted','a','b');await s.close();s=await open(dir);assert.deepEqual(await s.user('a'),before);assert.equal((await s.db.prepare('SELECT status FROM matches WHERE id=?').get('interrupted')).status,'interrupted');assert.equal((await s.purchase('a','paddle-volt','same_purchase')).duplicate_request,true);
 }finally{await s?.close();rmSync(dir,{recursive:true,force:true});}
});
test('PostgreSQL payment fulfillment is exactly once with concurrent delivery',async()=>{const s=await open();try{
 const u=await s.createUser({id:'p',telegramId:'201',name:'P'});const product={kind:'layrs',pack:{id:'test',stars:1,chips:250}};
 const receipt=await s.createInvoice(u,'invoice_123',{action:'invoice',pack_id:'test'},product);const order=await s.db.prepare('SELECT * FROM invoices WHERE id=?').get(receipt.id);
 await Promise.all(Array.from({length:5},()=>s.settlePayment(order,{chargeId:'verified_fixture_charge'})));assert.equal((await s.user('p')).balance,850);assert.equal((await s.audits()).filter(x=>x.action==='payment').length,1);
 }finally{await s.close();}});
test('PostgreSQL server: two WebSocket players, timed result, failed save retried without duplicates',async()=>{
 const {createApp}=require('../server'),{WebSocket}=require('ws');const s=await open();let app;
 try{
 let writes=0;const settle=s.finishMatch;s.finishMatch=async(...args)=>{if(++writes===1)throw Error('Synthetic transient storage error');return settle(...args);};
 app=createApp({store:s,port:0,env:{},logger:false,physicsOptions:{countdown:0,duration:.15}});await app.listen();const base='http://127.0.0.1:'+app.address().port;
 const api=async(route,token,body)=>{const r=await fetch(base+route,{method:body===undefined?'GET':'POST',headers:{...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});assert.equal(r.status,200);return r.json();};
 const a=await api('/api/dev/session',null,{name:'PG A'}),b=await api('/api/dev/session',null,{name:'PG B'});
 async function play(token){const {ticket}=await api('/api/ws-ticket',token,{});const ws=new WebSocket(base.replace('http','ws')+'/ws?ticket='+ticket);return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{ws.terminate();reject(Error('No result'));},7000);ws.on('error',reject);ws.on('message',raw=>{const m=JSON.parse(raw);if(m.type==='result'){clearTimeout(timer);resolve(m);}});});}
 const [ra,rb]=await Promise.all([play(a.token),play(b.token)]);assert.equal(ra.match_id,rb.match_id);assert.equal(ra.reason,'timeout');assert.equal(writes,2);assert.equal((await api('/api/history',a.token)).matches.length,1);assert.equal((await api('/api/me',a.token)).balance,645);
 }finally{if(app)await app.close();else await s.close();}
});
test('SQLite migration preserves wallet and refuses nonempty target without changes',async()=>{
 const {createStore}=require('../server/store'),{migrate}=require('../scripts/migrate-sqlite-to-postgres');
 const dir=mkdtempSync(path.join(tmpdir(),'leura-migration-')),file=path.join(dir,'source.sqlite'),pgdir=path.join(dir,'target');
 let local=createStore(file), target;
 try{
  const u=local.createUser({id:'migration-fixture',name:'Migration fixture',dev:true});local.db.prepare('UPDATE users SET balance=731 WHERE id=?').run(u.id);local.close();local=null;
  target=await open(pgdir);await target.close();target=null;
  const count=await migrate(file,{pool:poolFor(new PGlite(pgdir)),exclusive:false});assert.equal(count.users,1);
  await assert.rejects(migrate(file,{pool:poolFor(new PGlite(pgdir)),exclusive:false}),/не пуста/);
  target=await open(pgdir);assert.equal((await target.user(u.id)).balance,731);
 }finally{local?.close();await target?.close();rmSync(dir,{recursive:true,force:true});}
});


test('PostgreSQL player market escrows items and settles a sale exactly once',async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'leura-market-pg-'));let s;
 try{
  s=await open(dir);await s.createUser({id:'market_seller',name:'Seller',dev:true});await s.createUser({id:'market_buyer',name:'Buyer',dev:true});
  const season=require('../server/season-control');
  await season.save(s,'fixture',{...season.fresh(),freeCosmetics:false},require('../server/store').CATALOG,require('../server/store').BOXES);
  await s.purchase('market_seller','paddle-volt','market_buy_item');
  await s.equip('market_seller','paddle-volt','market_equip_item');
  const created=await s.marketCreate('market_seller','paddle-volt',275,'market_create_lot');
  assert.equal(created.user.owned.includes('paddle-volt'),false);
  assert.equal(created.user.equipped.paddle,'paddle-ion');
  assert.equal((await s.marketBrowse(true)).length,1);
  assert.equal((await s.marketMine('market_seller'))[0].status,'active');
  const results=await Promise.allSettled([
   s.marketBuy('market_buyer',created.listing.id,'market_buyer_one'),
   s.marketBuy('market_buyer',created.listing.id,'market_buyer_two')
  ]);
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(results.filter(x=>x.status==='rejected').length,1);
  assert.equal((await s.user('market_buyer')).balance,325);
  assert.equal((await s.user('market_seller')).balance,475);
  assert.equal((await s.user('market_buyer')).owned.includes('paddle-volt'),true);
  assert.equal((await s.marketBrowse(true)).length,0);
  assert.equal((await s.marketMine('market_seller'))[0].status,'sold');
  const cancelItem=await s.purchase('market_seller','trail-photon','market_buy_second_item');
  assert.equal(cancelItem.user.owned.includes('trail-photon'),true);
  const lot=await s.marketCreate('market_seller','trail-photon',100,'market_create_cancel_lot');
  const cancelled=await s.marketCancel('market_seller',lot.listing.id,'market_cancel_lot');
  assert.equal(cancelled.user.owned.includes('trail-photon'),true);
  assert.equal(cancelled.listing.status,'cancelled');
 }finally{await s?.close();rmSync(dir,{recursive:true,force:true});}
});

test('PostgreSQL shot challenges share shots and retain best results',async()=>{
 const dir=mkdtempSync(path.join(tmpdir(),'leura-challenge-pg-'));let s;
 try{
  s=await open(dir);await s.createUser({id:'challenge_creator',name:'Challenge creator',dev:true});await s.createUser({id:'challenge_player',name:'Challenge player',dev:true});
  const shot={map:'classic',x:500,y:900,vx:120,vy:980};
  const runs=n=>Array.from({length:3},(_,i)=>i<n?[[0,590,1600]]:[]);
  await s.beginMatch('pgmatch','challenge_creator','challenge_player');
  await s.finishMatch('pgmatch',{winner:'blue',score:{blue:5,red:2},reason:'goals',elapsed:90,shots:{blue:shot}});
  const created=await s.createChallenge('challenge_creator','pgmatch','pg_challenge_create');
  assert.match(created.id,/^[a-f0-9]{32}$/);
  assert.deepEqual((await s.getChallenge(created.id,true)).shot,shot);
  const first=await s.submitChallengeResult(created.id,'challenge_player',runs(1),'pg_challenge_result_1');
  assert.equal(first.personal_best,1);
  const best=await s.submitChallengeResult(created.id,'challenge_player',runs(3),'pg_challenge_result_3');
  assert.equal(best.personal_best,3);
  const lower=await s.submitChallengeResult(created.id,'challenge_player',runs(2),'pg_challenge_result_2');
  assert.equal(lower.personal_best,3);
  assert.equal((await s.getChallenge(created.id,true)).results[0].saves,3);
  await s.createUser({id:'challenge_real',name:'Real player',dev:false});
  await assert.rejects(s.getChallenge(created.id,false),error=>error.status===404);
  await assert.rejects(s.createChallenge('challenge_creator',{...shot,vy:-100},'pg_challenge_bad_shot'),error=>error.status===400);
 }finally{await s?.close();rmSync(dir,{recursive:true,force:true});}
});
