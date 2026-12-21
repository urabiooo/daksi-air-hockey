'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createStore,BOXES,CATALOG}=require('../server/store');
const {createPostgresStore}=require('../server/postgres-store');
const {poolFor}=require('./helpers/pglite'),{PGlite}=require('@electric-sql/pglite');
const {FriendRooms}=require('../server/friend-rooms');
const {safePhoto}=require('../server/identity');
const C=require('../public/js/comfort');
const P=require('../server/physics');
const {createPracticeEngine}=require('../public/js/practice_socket');
const {createApp}=require('../server');const {WebSocket}=require('ws');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){for(let i=0;i<300;i++){const r=fn();if(r)return r;await sleep(20);}throw Error('Condition timed out');}

test('Relative control starts without a jump, respects sensitivity and bounded prediction',()=>{
 const rect={width:375,height:600},start={x:500,y:1270},origin={x:20,y:490};
 assert.deepEqual(C.move(start,origin,origin,rect,2),start);
 assert.deepEqual(C.move(start,origin,{x:57.5,y:460},rect,1.5),{x:650,y:1150});
 const next=C.predict(start,{x:900,y:874},1/60);assert(Math.abs(Math.hypot(next.x-500,next.y-1270)-2800/60)<1e-7);
 assert(C.predict(start,{x:900,y:874},10).x<610);
 assert.equal(C.normalize({sensitivity:99}).sensitivity,2);assert.equal(C.normalize({sensitivity:'x'}).sensitivity,1);
});
test('Avatar sources reject non-image hosts, credentials, HTTP and scripts',()=>{
 for(const s of ['javascript:alert(1)','http://t.me/i/userpic/a','https://evil.test/i/userpic/a','https://t.me/login','https://x:y@t.me/i/userpic/a'])assert.equal(safePhoto(s),'');
 assert.equal(safePhoto('https://t.me/i/userpic/320/a.jpg'),'https://t.me/i/userpic/320/a.jpg');
});
for(const kind of ['SQLite','PostgreSQL'])test(kind+': names/privacy/cases preserve existing progress; friend matches do not consume ranked limits',async()=>{
 const s=kind==='SQLite'?createStore(':memory:'):await createPostgresStore({pool:poolFor(new PGlite()),exclusive:false});
  await require('./helpers/free-event.cjs')(s);
 try{
  const photo='https://t.me/i/userpic/320/test.jpg';
  await s.createUser({id:'a',telegramId:'101',name:'Старое имя',username:'private_handle',photo});
  await s.createUser({id:'b',telegramId:'102',name:'Сестра'});
  await s.db.prepare('UPDATE users SET rating=?,balance=? WHERE id=?').run(228,10000,'a');
  const old=await s.user('a');
  await s.setPrivacy('a',true);
  const renamed=await s.createUser({id:'a',telegramId:'101',name:'Новый ник',username:'new_handle',photo});
  for(const key of ['id','rating','balance','owned','equipped','stats'])assert.deepEqual(renamed[key],old[key]);
  assert.equal(renamed.name,'Новый ник');assert.equal(renamed.avatar_url,'');assert.equal(renamed.hide_photo,true);
  assert.equal((await s.leaderboard(false)).find(u=>u.id==='a').avatar_url,'');
  await s.setPrivacy('a',false);assert.equal((await s.user('a')).avatar_url,photo);
  for(const box of BOXES){assert(Math.abs(box.rewards.reduce((a,b)=>a+b.probability,0)-1)<1e-12);assert(box.rewards.every(r=>CATALOG.some(i=>i.id===r.item_id)));
   const key='box_014_'+box.id;const r=await s.openBox('a',box.id,key),balance=(await s.user('a')).balance;
   assert.equal((await s.openBox('a',box.id,key)).id,r.id);assert.equal((await s.user('a')).balance,balance);
   await s.equip('a',r.item.id,'equip_014_'+box.id);assert.equal((await s.user('a')).equipped[r.item.type],r.item.id);
  }
  const before=await s.user('a');
  for(let i=0;i<21;i++){await s.beginMatch('friend'+i,'a','b');const r=await s.finishMatch('friend'+i,{winner:'blue',reason:'goals',elapsed:90,score:{blue:5,red:3},friendly:true});assert.equal(r.players.blue.delta,0);assert.equal(r.players.blue.reward,0);assert.equal(r.players.blue.ratingRule,'friendly');}
  for(const key of ['rating','balance','stats'])assert.deepEqual((await s.user('a'))[key],before[key]);
  await s.beginMatch('ranked','a','b');const ranked=await s.finishMatch('ranked',{winner:'blue',reason:'goals',elapsed:90,score:{blue:5,red:3}});assert(ranked.players.blue.delta>0);assert.equal(ranked.players.blue.reward,80);
  await s.createUser({id:'b',telegramId:'102',name:'Новое имя сестры',username:'hidden'});
  assert((await s.history('a')).every(h=>h.opponent==='Новое имя сестры'));
 }finally{await s.close();}
});
test('Room codes isolate two members, dev accounts, expired invitations and capacity',()=>{
 const r=new FriendRooms(),code=r.create(['a'],false);assert.equal(r.allowed(code,'a'),true);assert.equal(r.allowed(code,'b'),false);
 assert.throws(()=>r.join(code,{id:'x',dev:true}),e=>e.status===404);
 assert.equal(r.join(code,{id:'b',dev:false}),code);assert.throws(()=>r.join(code,{id:'c',dev:false}),e=>e.status===409);
 r.rooms.get(code).expires=0;assert.equal(r.allowed(code,'a'),false);
});
test('Three practice drills start with concrete exercises, recycle shots and never award a match result',()=>{
 for(const kind of ['accuracy','banks','defense']){
  const engine=createPracticeEngine(P);const first=JSON.parse(engine.start(42,'drill-'+kind));
  assert.equal(first.snapshot.drill.kind,kind);assert.equal(first.snapshot.phase,'playing');assert.equal(first.snapshot.drill.attempts,0);
  for(let i=0;i<130;i++){const frame=JSON.parse(engine.advance(.1));assert.equal(frame.result,undefined);}
  assert(engine.getSnapshot().drill.attempts>=1);engine.stop();
 }
});
test('Two real WebSockets: isolated friend room, reconnect, first to five and mutual rematch',async()=>{
 const app=createApp({port:0,dbPath:':memory:',env:{},logger:false}),sockets=[];await app.listen();
 const base='http://127.0.0.1:'+app.address().port;
 const api=async(path,token,body)=>{const r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});assert.equal(r.status,200,await r.clone().text());return r.json();};
 async function connect(u,body={}){const t=await api('/api/ws-ticket',u.token,body);const ws=new WebSocket(base.replace('http','ws')+'/ws?ticket='+t.ticket);const messages=[];ws.on('message',b=>messages.push(JSON.parse(b)));sockets.push(ws);await until(()=>ws.readyState===1);return {ws,messages};}
 try{
  const a=await api('/api/dev/session',null,{name:'Первый'}),b=await api('/api/dev/session',null,{name:'Второй'}),c=await api('/api/dev/session',null,{name:'Публичный'});
  const room=await api('/api/rooms',a.token,{});await api('/api/rooms/join',b.token,{code:room.code});
  const pa=await connect(a,{room_code:room.code}),pc=await connect(c);await sleep(100);assert.equal(pa.messages.some(m=>m.type==='matched'),false);
  let pb=await connect(b,{room_code:room.code});const matched=await until(()=>pa.messages.find(m=>m.type==='matched'));const match=app.rooms.get(matched.match_id);assert.equal(match.physics.goalLimit,5);assert.equal(match.physics.duration,Infinity);
  pb.ws.terminate();await until(()=>pa.messages.some(m=>m.type==='disconnected'));pb=await connect(b,{resume_match_id:matched.match_id});await until(()=>pb.messages.some(m=>m.type==='reconnected'));
  for(let goal=1;goal<=5;goal++){match.physics.phase='playing';match.physics.serveNeeded=false;match.physics.puck={x:500,y:35,vx:0,vy:-650};await until(()=>match.physics.score.blue===goal);}
  const ra=await until(()=>pa.messages.find(m=>m.type==='result')),rb=await until(()=>pb.messages.find(m=>m.type==='result'));
  assert.equal(ra.reason,'goals');assert.equal(ra.score.blue,5);assert.equal(ra.rematch_code,rb.rematch_code);assert.equal(ra.delta,0);assert.equal(ra.reward,0);assert.equal((await api('/api/me',a.token)).rating,0);
  await api('/api/rooms/join',a.token,{code:ra.rematch_code});const againA=await connect(a,{room_code:ra.rematch_code});await sleep(100);assert.equal(againA.messages.some(m=>m.type==='matched'),false);
  await api('/api/rooms/join',b.token,{code:ra.rematch_code});const againB=await connect(b,{room_code:ra.rematch_code});await until(()=>againB.messages.some(m=>m.type==='matched'));
  assert.equal(pc.messages.some(m=>m.type==='matched'),false);assert.equal((await api('/api/history',a.token)).matches.length,1);
 }finally{for(const ws of sockets)ws.terminate();await app.close();}
});
test('Cloud handover advertises 503 until exclusive store is acquired; no reset before lease',async()=>{
 const {startCloud}=require('../server/cloud');let address,attempts=0,release;const ready=new Promise(r=>release=r);let app;
 const starting=startCloud({PORT:'0',CLOUD_HANDOVER:'true',DATABASE_URL:'synthetic',BOT_TOKEN:'123:synthetic',TELEGRAM_WEBHOOK_SECRET:'x'.repeat(30),PUBLIC_URL:'https://example.test'}, {onListening:a=>address=a,retryMs:5,createStore:async()=>{attempts++;await ready;return createStore(':memory:');}});
 try{await until(()=>address);const origin='http://127.0.0.1:'+address.port;const pending=await fetch(origin+'/api/ready');assert.equal(pending.status,503);assert.equal((await pending.json()).server.ready,false);assert.equal(attempts,1);release();app=await starting;assert.equal((await fetch(origin+'/api/ready')).status,200);}finally{release();app=app||await starting;await app.close();}
});
test('Cloud handover retries only a busy lease and fails closed on database errors',async()=>{
 const {startCloud}=require('../server/cloud');const env={PORT:'0',CLOUD_HANDOVER:'true',DATABASE_URL:'synthetic',BOT_TOKEN:'123:synthetic',TELEGRAM_WEBHOOK_SECRET:'x'.repeat(30),PUBLIC_URL:'https://example.test'};
 let calls=0;const app=await startCloud(env,{retryMs:1,createStore:async()=>{if(++calls<3)throw Object.assign(Error('busy'),{code:'LEURA_LEASE_BUSY'});return createStore(':memory:');}});
 assert.equal(calls,3);await app.close();calls=0;
 await assert.rejects(startCloud(env,{retryMs:1,createStore:async()=>{calls++;throw Error('database unavailable');}}),/database unavailable/);assert.equal(calls,1);
});

test('Telegram presentation never substitutes public handles for display names',()=>{
 const {identity}=require('../public/js/telegram_identity'),{init}=require('../public/js/telegram_bridge');
 const tg={initDataUnsafe:{user:{first_name:'Дакси',last_name:'Игрок',username:'private_handle'}}};
 const bridge=init({Telegram:{WebApp:tg}});assert.equal(identity(tg).name,'Дакси Игрок');assert.equal(bridge.userHint.name,'Дакси Игрок');
 tg.initDataUnsafe.user={username:'private_handle'};
 assert.equal(identity(tg).name,'Игрок');assert.equal(bridge.userHint.name,'Игрок');bridge.destroy();
});
