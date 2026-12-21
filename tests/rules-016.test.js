'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const P=require('../server/physics'),M=require('../public/js/modes'),Camera=require('../public/js/camera'),Comfort=require('../public/js/comfort');
const AI=require('../server/match-bots'),Activity=require('../server/match-activity');
const {createStore,BOXES,CATALOG}=require('../server/store'),{createPostgresStore}=require('../server/postgres-store');
const {PGlite}=require('@electric-sql/pglite'),{poolFor}=require('./helpers/pglite');
const {createApp}=require('../server'),{WebSocket}=require('ws');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,timeout=4500){const end=Date.now()+timeout;while(Date.now()<end){const r=fn();if(r)return r;await wait(10);}throw Error('Condition timed out');}
async function setup(t,opts={}){
 const app=createApp({port:0,dbPath:':memory:',env:{},logger:false,physicsOptions:{countdown:0},...opts});await app.listen();t.after(()=>app.close());
 const base='http://127.0.0.1:'+app.address().port;
 const api=async(path,token,body,headers={})=>{const r=await fetch(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,...await r.json()};};
 const user=async name=>api('/api/dev/session',null,{name});
 const connect=async(u,mode='ranked',extra={})=>{const r=await api('/api/ws-ticket',u.token,{mode,...extra});assert.equal(r.status,200);const ws=new WebSocket(base.replace('http','ws')+'/ws?ticket='+r.ticket),messages=[];ws.on('error',()=>{});ws.on('message',raw=>messages.push(JSON.parse(raw)));t.after(()=>ws.terminate());return {ws,messages,next:(type,filter=()=>true)=>until(()=>messages.find(m=>m.type===type&&filter(m)))};};
 return {app,api,user,connect};
}
test('Four camera rotations invert every corner, both player sides, touch offset and canvas matrix',()=>{
 for(const [w,h] of [[1000,1600],[1400,1800]])for(const angle of [0,90,180,270])for(const side of ['blue','red']){
  const size=Camera.rotatedSize(w,h,angle),rect={left:13,top:72,width:size.width*.31,height:size.height*.31};
  for(const world of [{x:0,y:0},{x:w,y:0},{x:0,y:h},{x:w,y:h},{x:345,y:1100}]){
   const own=Camera.worldToView(world,side,w,h),rotated=Camera.rotate(own,w,h,angle);
   const screen={x:13+rotated.x*.31,y:72+rotated.y*.31+42};
   const back=Camera.viewToWorld(Camera.screenPoint(screen,rect,w,h,angle,42),side,w,h);
   assert(Math.hypot(back.x-world.x,back.y-world.y)<1e-8);
   const [a,b,c,d,e,f]=Camera.matrix(rect.width,rect.height,w,h,angle);
   assert(Math.abs(a*own.x+c*own.y+e-rotated.x*.31)<1e-8);assert(Math.abs(b*own.x+d*own.y+f-rotated.y*.31)<1e-8);
  }
 }
 assert.equal(Comfort.normalize({boardRotation:90}).boardRotation,90);assert.equal(Comfort.normalize({boardRotation:12}).boardRotation,0);
});
test('AFK is exactly ten seconds of active simulation; identical targets and automatic movement do not reset it',()=>{
 const m=P.createMatch({countdown:0}),activity=Activity.create(m,['blue','red']);
 m.playingTicks=1199;assert.equal(Activity.expired(activity,m).length,0);
 P.input(m,'blue',{seq:1,x:m.blue.targetX,y:m.blue.targetY});Activity.moved(activity,m,'blue');
 m.blue.x+=10; m.playingTicks=1200;assert.equal(Activity.expired(activity,m).length,2);
 P.input(m,'blue',{seq:2,x:m.blue.targetX+10,y:m.blue.targetY});Activity.moved(activity,m,'blue');
 assert.deepEqual(Activity.expired(activity,m).map(x=>x.slot),['red']);
 m.tick+=100000;m.elapsed+=100;assert.equal(Activity.status(activity,m)[0].remaining_ms,10000);
 m.playingTicks+=1200;assert.equal(Activity.expired(activity,m).length,2);
});
test('Bots scale with rank, obey the same half and speed, and run deterministically at different frame rates',()=>{
 const low=AI.profile('x','red',0),high=AI.profile('x','red',40000);assert(high.ai.speed>low.ai.speed);assert(high.ai.reactionTicks<low.ai.reactionTicks);assert(high.ai.error<low.ai.error);assert(high.ai.speed<P.constants.malletMaxSpeed);
 function run(hz){const m=P.createMatch({mode:'ricochet_duo',seed:48,countdown:0,unlimited:true,noGoalLimit:true}),bots=Object.fromEntries(M.slots(4).map((slot,i)=>[slot,AI.profile('x',slot,i*100)])),think=AI.controller(bots);
  for(let i=0;i<hz*25;i++){P.step(m,1/hz,think);for(const key of P.keys(m)){assert(Number.isFinite(m[key].x));assert(m[key].x>=m.board.left+P.constants.malletRadius-1e-6);assert(m[key].x<=m.board.right-P.constants.malletRadius+1e-6);assert(M.team(key)==='blue'?m[key].y>=m.board.height/2+P.constants.malletRadius-1e-6:m[key].y<=m.board.height/2-P.constants.malletRadius+1e-6);}assert(Math.hypot(m.puck.vx,m.puck.vy)<=P.constants.puckMaxSpeed+1e-4);}
  return P.snapshot(m);
 }
 const baseline=run(30);for(const hz of [60,120,144])assert.deepEqual(run(hz),baseline);
});
for(const kind of ['SQLite','PostgreSQL'])test(kind+': free cases preserve wallets and earned cases; bots settle once without account rows',async()=>{
 const s=kind==='SQLite'?createStore(':memory:'):await createPostgresStore({pool:poolFor(new PGlite()),exclusive:false});
  await require('./helpers/free-event.cjs')(s);
 try{
  await s.createUser({id:'human',name:'Игрок'});await s.db.prepare('UPDATE users SET balance=?,owned=?,stats=? WHERE id=?').run(321,JSON.stringify(CATALOG.map(i=>i.id)),JSON.stringify({...((await s.user('human')).stats),cases:{club:3}}),'human');
  for(const box of BOXES){const key=randomUUID();const many=await Promise.all(Array.from({length:5},()=>s.openBox('human',box.id,key)));assert.equal(new Set(many.map(r=>r.id)).size,1);assert.equal(many[0].currency,'promo');assert.equal(many[0].refund,0);assert.equal(many[0].spent,0);assert.equal(many[0].duplicate,true);}
  assert.equal((await s.user('human')).balance,321);assert.equal((await s.user('human')).stats.cases.club,3);
  const bot=AI.profile('game','red',0);await s.beginMatch('game','human',bot.id,{bots:{red:bot}});
  const result={winner:'blue',score:{blue:5,red:2},reason:'goals',elapsed:80};const all=await Promise.all(Array.from({length:5},()=>s.finishMatch('game',result)));
  assert.equal(all.filter(r=>!r.duplicate).length,1);assert.equal(all[0].players.blue.delta,8);assert.equal(all[0].players.blue.opponent_bots,1);
  assert.equal((await s.history('human')).length,1);assert.equal((await s.leaderboard(false)).length,1);assert.equal(await s.user(bot.id),null);
  const before=await s.user('human');await s.equip('human','paddle-solar',randomUUID());assert.equal((await s.user('human')).balance,before.balance);
 }finally{await s.close();}
});
test('AFK teammate preserves rating; active opponents gain capped RP; duplicate settlement changes nothing',()=>{
 const s=createStore(':memory:');try{for(const id of ['a','b','c','d']){s.createUser({id});s.db.prepare('UPDATE users SET rating=120 WHERE id=?').run(id);}s.beginMatch('afk','a','b',{mode:'duo',roster:{blue:'a',red:'b',blue2:'c',red2:'d'}});
 const r=s.finishMatch('afk',{winner:'red',reason:'afk',leaver:'a',afk_ids:['a'],score:{blue:0,red:0},elapsed:10});assert(r.players.blue.delta<0);assert.equal(r.players.blue2.delta,0);assert.equal(r.players.blue2.ratingRule,'teammate_afk');assert.equal(r.players.red.delta,2);assert.equal(r.players.red2.delta,2);assert.equal(r.players.red.reward,0);
 const before=s.user('b');assert(s.finishMatch('afk',{winner:'blue'}).duplicate);assert.deepEqual(s.user('b'),before);
 }finally{s.close();}
});
test('Human arrives within timeout: human match wins priority; private room never auto-fills',async t=>{
 const {app,user,connect,api}=await setup(t,{botWaitMs:900});const a=await user('A'),b=await user('B');const sa=await connect(a);await sa.next('searching');const sb=await connect(b);const m=await sa.next('matched');assert.equal(m.bot_count,0);assert.equal((await sb.next('matched')).match_id,m.match_id);sa.ws.send(JSON.stringify({type:'leave'}));await sb.next('result');
 const code=(await api('/api/rooms',a.token,{mode:'friend_duo'})).code;const alone=await connect(a,'friend_duo',{room_code:code});await alone.next('searching');await wait(1200);assert(!alone.messages.some(m=>m.type==='matched'));assert.equal(app.rooms.size,0);
});
test('Empty queue fills 2v2 with labeled bots; reconnect retains slot and bot roster; no paid GO section or wide-goal mode',async t=>{
 const {app,user,connect,api}=await setup(t,{botWaitMs:50});const a=await user('A');const u=await api('/api/shop');assert.equal(u.subscriptions.length,0);assert(!u.modes.some(m=>m.id==='open_ice'));assert(u.modes.some(m=>m.id==='ricochet_duo'&&m.size===4));assert(u.boxes.every(b=>b.free&&b.price===0));
 const sa=await connect(a,'open_ice');const m=await sa.next('matched');assert.equal(m.mode,'ricochet_duo');assert.equal(m.bot_count,3);assert.equal(Object.keys(m.players).length,4);assert.equal(Object.values(m.players).filter(p=>p.is_bot).length,3);const room=app.rooms.get(m.match_id);assert.equal(room.ids.length,1);assert.equal(room.physics.size,4);assert.equal(room.physics.board.width,1400);
 sa.ws.terminate();await until(()=>room.paused);const tick=room.physics.tick;await wait(100);assert.equal(room.physics.tick,tick);
 const back=await connect(a,'ricochet_duo',{resume_match_id:m.match_id});const resumed=await back.next('matched');assert.equal(resumed.slot,m.slot);assert.deepEqual(resumed.players,m.players);back.ws.send(JSON.stringify({type:'leave'}));const result=await back.next('result');assert.equal(result.delta,0);assert.equal(result.rematch_code,undefined);assert.equal(app.rooms.size,0);
});
test('Connected but idle opponent loses after timeout, with warning; repeated stationary input cannot evade it',async t=>{
 const {app,user,connect}=await setup(t,{afkMs:500});const a=await user('A'),b=await user('B');const sa=await connect(a),sb=await connect(b);const m=await sa.next('matched'),other=await sb.next('matched');let seq=0;
 const timer=setInterval(()=>{if(sa.ws.readyState===1)sa.ws.send(JSON.stringify({type:'input',protocol:1,match_id:m.match_id,seq:++seq,x:400+(seq%2)*100,y:m.side==='blue'?1300:300}));if(sb.ws.readyState===1)sb.ws.send(JSON.stringify({type:'input',protocol:1,match_id:m.match_id,seq:seq+10,x:500,y:other.side==='blue'?1270:330}));},40);t.after(()=>clearInterval(timer));
 const r=await sa.next('result');clearInterval(timer);assert.equal(r.reason,'afk');assert.equal(r.winner,m.side);assert.equal(r.delta,2);assert(sa.messages.some(m=>m.type==='snapshot'&&m.activity?.players.some(p=>p.remaining_ms<450)));assert.equal(app.store.history(a.user.id).length,1);
});
test('Both sides idle voids instead of farming rating; countdown and offline pause consume no AFK time',async t=>{
 const {app,user,connect}=await setup(t,{afkMs:250,physicsOptions:{countdown:1},reconnectGraceMs:2000});const a=await user('A'),b=await user('B');const sa=await connect(a),sb=await connect(b);const m=await sa.next('matched');await sb.next('matched');const room=app.rooms.get(m.match_id);await wait(350);assert.equal(Activity.status(room.activity,room.physics)[0].remaining_ms,250);
 sb.ws.terminate();await until(()=>room.paused);const activity=Activity.status(room.activity,room.physics);await wait(350);assert.deepEqual(Activity.status(room.activity,room.physics),activity);
 await connect(b,'ranked',{resume_match_id:m.match_id});const r=await sa.next('result');assert.equal(r.reason,'double_afk');assert.equal(r.void,true);assert.equal(r.delta,0);assert.equal(app.store.user(a.user.id).stats.matches,0);
});
test('ranked clocks start at three minutes in both formats and settle one draw on expiry',async t=>{
 const {app,user,connect}=await setup(t);
 for(const mode of ['ranked','duo']){
  const size=M.get(mode).size;
  const users=await Promise.all(Array.from({length:size},(_,i)=>user(mode+i)));
  const clients=await Promise.all(users.map(u=>connect(u,mode)));
  const initial=await clients[0].next('snapshot',s=>s.phase==='playing');
  assert(initial.remaining>178 && initial.remaining<=180);
  const room=app.rooms.get(initial.match_id);
  assert.equal(room.physics.duration,180);
  // Jump the authoritative counter to the last tick, keeping the clock in sync.
  room.physics.clockTicks=180*120-1;
  room.physics.elapsed=room.physics.clockTicks/120;
  const results=await Promise.all(clients.map(c=>c.next('result')));
  assert(results.every(r=>r.reason==='timeout'&&r.winner==='draw'));
  for(const u of users)assert.equal((await app.store.history(u.user.id)).filter(m=>m.id===room.id).length,1);
  clients.forEach(c=>c.ws.terminate());
 }
});
