'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const P=require('../server/physics'),M=require('../public/js/modes'),V=require('../public/js/presentation'),C=require('../public/js/client_helpers');
const {createStore,BOXES,CATALOG}=require('../server/store'),{settlePlayer}=require('../server/match-rewards');
const {createPostgresStore}=require('../server/postgres-store'),{PGlite}=require('@electric-sql/pglite'),{poolFor}=require('./helpers/pglite');
const {createApp}=require('../server'),{WebSocket}=require('ws'),{randomUUID}=require('node:crypto');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,timeout=4000){const end=Date.now()+timeout;while(Date.now()<end){const x=fn();if(x)return x;await wait(10);}throw Error('Condition timed out');}
async function fixture(t,opts={}){const app=createApp({port:0,dbPath:':memory:',env:{},logger:false,physicsOptions:{countdown:0},...opts});await app.listen();t.after(()=>app.close());const base='http://127.0.0.1:'+app.address().port;
 const api=async(path,token,body,headers={})=>{const r=await fetch(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,...await r.json()};};
 const user=async name=>api('/api/dev/session',null,{name});
 const connect=async(u,mode,extra={})=>{const r=await api('/api/ws-ticket',u.token,{mode,...extra});assert.equal(r.status,200);const ws=new WebSocket(base.replace('http','ws')+'/ws?ticket='+r.ticket),messages=[];ws.on('error',()=>{});ws.on('message',raw=>messages.push(JSON.parse(raw)));t.after(()=>ws.terminate());return {ws,messages,next:(type,filter=()=>true)=>until(()=>messages.find(m=>m.type===type&&filter(m)))};};return {app,api,user,connect};}

test('Larger two-team map and wider mouths use one authoritative geometry',()=>{
 assert.equal(P.constants.goalRight-P.constants.goalLeft,380);
 for(const mode of M.publicModes){const m=P.createMatch({mode:mode.id});assert.equal(P.keys(m).length,mode.size);assert.equal(m.board.id,mode.map);for(const key of P.keys(m)){assert(P.input(m,key,{seq:1,x:1e8,y:M.team(key)==='blue'?1e8:-1e8}));P.step(m,.1);const p=m[key];assert(p.x<=m.board.right-74);assert(M.team(key)==='blue'?p.y>=m.board.height/2+74:p.y<=m.board.height/2-74);}}
 const duo=P.createMatch({mode:'duo'});assert.equal(duo.board.width,1400);assert.equal(duo.board.height,1800);assert.equal(duo.board.goalRight-duo.board.goalLeft,520);
});
test('2v2 fixed-step trajectories identical at 30/60/120/144Hz with four moving inputs',()=>{
 function run(fps){const m=P.createMatch({mode:'duo',seed:43,countdown:0,unlimited:true});for(let n=0;n<fps*12;n++)P.step(m,1/fps,m=>P.keys(m).forEach((key,i)=>P.input(m,key,{seq:m.tick+1,x:150+(Math.sin(m.tick*.012+i)+1)*540,y:M.team(key)==='blue'?1300:500})));return P.snapshot(m,'red2');}
 const base=JSON.stringify(run(30));for(const hz of [60,120,144])assert.equal(JSON.stringify(run(hz)),base);
});
test('Four mallets, corner pins and ricochet bumpers remain finite, bounded and separated',()=>{
 for(const mode of ['duo','ricochet']){const m=P.createMatch({mode,seed:55,countdown:0,unlimited:true,noGoalLimit:true});for(let tick=0;tick<18000;tick++){
  P.keys(m).forEach((key,i)=>P.input(m,key,{seq:tick+1,x:((tick*137+i*223)%1800)-100,y:M.team(key)==='blue'?1000+tick%800:tick%800}));P.step(m);
  for(const value of Object.values(m.puck))assert(Number.isFinite(value));assert(Math.hypot(m.puck.vx,m.puck.vy)<=P.constants.puckMaxSpeed+.00001);
  if(m.phase==='playing'){assert(m.puck.x>=m.board.left+P.constants.puckRadius-1e-4&&m.puck.x<=m.board.right-P.constants.puckRadius+1e-4);for(const key of P.keys(m))assert(Math.hypot(m.puck.x-m[key].x,m.puck.y-m[key].y)>=P.constants.malletRadius+P.constants.puckRadius-1e-3,'puck overlaps '+key);}
 }}
 const m=P.createMatch({mode:'ricochet',countdown:0});m.serveNeeded=false;m.puck={x:280,y:650,vx:0,vy:1000};for(let i=0;i<20;i++)P.step(m);assert(m.puck.vy<0,'bumper must really reflect the puck');
});
test('Visible own mallet and puck use shared collision prediction under 0–100ms packet ages',()=>{
 for(const mode of ['ranked','duo'])for(const player of M.slots(M.get(mode).size))for(const age of [0,.016,.035,.06,.1]){
  const m=P.createMatch({mode,countdown:0});m.serveNeeded=false;const p=m[player],blue=M.team(player)==='blue';m.puck={x:p.x,y:p.y+(blue?-130:130),vx:0,vy:blue?900:-900};
  const original=P.snapshot(m,player),copy=JSON.stringify(original),pred=V.predict(original,{x:p.x,y:p.y+(blue?-70:70)},age);
  assert.equal(JSON.stringify(original),copy,'presentation must not mutate authoritative state');assert.deepEqual(pred.score,original.score);
  const v=C.toViewSnapshot(pred,m.board.width,m.board.height);for(const q of v.paddles)assert(Math.hypot(v.puck.x-q.x,v.puck.y-q.y)>=P.constants.malletRadius+P.constants.puckRadius-1e-4);
 }
 const m=P.createMatch({countdown:0});m.serveNeeded=false;m.puck={x:500,y:45,vx:0,vy:-1500};const s=P.snapshot(m),v=V.predict(s,null,.1);assert.deepEqual(v.score,{blue:0,red:0});assert.equal(v.phase,'playing');assert(v.puck.y<m.board.top-P.constants.puckRadius,'predicted goal waits for the authoritative score');
});
test('2v2 waits for exactly four people, separates queues, balances teams and resumes the correct paddle',async t=>{
 const {app,api,user,connect}=await fixture(t,{reconnectGraceMs:1500});const users=await Promise.all(['A','B','C','D','Solo'].map(user));const sockets=[];
 for(let i=0;i<3;i++)sockets.push(await connect(users[i],'duo'));
 const solo=await connect(users[4],'ranked');await wait(100);assert(sockets.every(s=>!s.messages.some(m=>m.type==='matched')));assert.equal(app.rooms.size,0);
 sockets.push(await connect(users[3],'duo'));const matched=await Promise.all(sockets.map(s=>s.next('matched')));assert.equal(new Set(matched.map(m=>m.match_id)).size,1);assert.deepEqual(new Set(matched.map(m=>m.slot)),new Set(['blue','red','blue2','red2']));assert(!solo.messages.some(m=>m.type==='matched'));
 const i=matched.findIndex(m=>m.slot==='blue2'),own=matched[i];sockets[i].ws.send(JSON.stringify({type:'input',protocol:1,match_id:own.match_id,slot:'red',seq:91,x:1200,y:1400}));const snap=await sockets[i].next('snapshot',m=>m.input_ack===91);assert.equal(snap.paddles.blue2.seq,91);assert.notEqual(snap.paddles.red.seq,91);assert.equal(snap.board.width,1400);
 sockets[i].ws.terminate();await sockets[(i+1)%4].next('disconnected');const back=await connect(users[i],'duo',{resume_match_id:own.match_id});assert.equal((await back.next('matched')).slot,'blue2');assert.equal((await back.next('snapshot')).input_ack,91);
 back.ws.send(JSON.stringify({type:'leave'}));const results=await Promise.all(sockets.filter((_,j)=>j!==i).map(s=>s.next('result')));assert(results.every(r=>r.winner==='red'));for(const u of users.slice(0,4))assert.equal((await api('/api/history',u.token)).matches.length,1);
 const recovered=await connect(users[i],'ranked',{resume_match_id:own.match_id});const rr=await recovered.next('result');assert.equal(rr.recovered,true);assert.equal(rr.record.slot,'blue2');assert.equal(rr.record.opponent_ids.length,2);
 assert.equal((await api('/api/ws-ticket',users[4].token,{mode:'made_up'})).status,400);
});
test('2v2 goal completion yields one result to all four clients; a mixed team outage voids the match',async t=>{
 const {app,api,user,connect}=await fixture(t,{reconnectGraceMs:100});const us=await Promise.all(['P','Q','R','S'].map(user)),ss=[];for(const u of us)ss.push(await connect(u,'duo'));
 const all=await Promise.all(ss.map(s=>s.next('matched'))),room=app.rooms.get(all[0].match_id);
 // Boundary regression: five whole-puck goal crossings, with actual server ticks delivering snapshots/results.
 for(let i=0;i<5;i++){room.physics.phase='playing';room.physics.serveNeeded=false;room.physics.puck={x:700,y:32,vx:0,vy:-1000};await until(()=>room.physics.score.blue===i+1);}
 const rs=await Promise.all(ss.map(s=>s.next('result')));assert(rs.every(r=>r.score.blue===5&&r.reason==='goals'));assert.equal(new Set(rs.map(r=>r.record.id)).size,1);
 for(const u of us){const h=await api('/api/history',u.token);assert.equal(h.matches.length,1);}
 const next=[];for(const u of us)next.push(await connect(u,'duo'));const second=await Promise.all(next.map(s=>s.next('matched')));
 const blue=second.findIndex(m=>m.side==='blue'),red=second.findIndex(m=>m.side==='red');next[blue].ws.terminate();next[red].ws.terminate();const remaining=next.find((_,i)=>i!==blue&&i!==red);assert.equal((await remaining.next('result')).void,true);
 for(const u of us)assert.equal((await api('/api/me',u.token)).stats.matches,1);
});
for(const kind of ['SQLite','PostgreSQL'])test(kind+': team settlement, casual coins, earned cases and receipts are atomic and preserve existing progress',async()=>{
 const s=kind==='SQLite'?createStore(':memory:'):await createPostgresStore({pool:poolFor(new PGlite()),exclusive:false});try{
  for(const id of ['a','b','c','d'])await s.createUser({id,name:id,dev:true});
  const roster={blue:'a',red:'b',blue2:'c',red2:'d'};
  const original=await s.user('a');original.stats.dropPity=4;await s.db.prepare('UPDATE users SET stats=?,rating=? WHERE id=?').run(JSON.stringify(original.stats),220,'a');
  const credited=await s.grantLeague('a');
  assert.equal(credited.stats.leagueStage,8);assert.equal(credited.stats.cases['club'],1);
  await s.beginMatch('team','a','b',{roster,mode:'duo'});const result={winner:'blue',reason:'goals',elapsed:100,score:{blue:5,red:3}};
  const replies=await Promise.all(Array.from({length:5},()=>s.finishMatch('team',result)));assert.equal(replies.filter(r=>!r.duplicate).length,1);assert.equal(Object.keys(replies[0].players).length,4);
  const a=await s.user('a');assert(a.rating>220);assert.equal(a.balance,680);assert.equal(Object.values(a.stats.cases).reduce((n,x)=>n+x,0),2);assert.deepEqual(a.owned,credited.owned);assert.deepEqual(a.equipped,original.equipped);
  const box=replies[0].players.blue.drop.box_id,key=randomUUID(),opened=await s.openBox('a',box,key,true),balance=(await s.user('a')).balance;assert.equal(opened.currency,'reward');assert.equal(opened.spent,0);assert.equal((await s.openBox('a',box,key,true)).id,opened.id);assert.equal((await s.user('a')).balance,balance);assert.equal((await s.user('a')).stats.cases[box],credited.stats.cases[box]||0);
  if(credited.stats.cases[box])await s.openBox('a',box,randomUUID(),true);
  await assert.rejects(Promise.resolve().then(()=>s.openBox('a',box,randomUUID(),true)),e=>e.code==='case_not_owned');
  await s.beginMatch('casual','a','b',{mode:'casual'});const before=await s.user('a');const casual=await s.finishMatch('casual',result);assert.equal(casual.players.blue.delta,0);assert.equal(casual.players.blue.reward,40);assert.equal((await s.user('a')).rating,before.rating);
  for(const u of ['a','b','c','d'])assert.equal((await s.history(u)).filter(h=>h.id==='team').length,1);
 }finally{await s.close();}
});
test('Drop tier bounds, pity guarantee and teammate exit protection are explicit',()=>{
 const R=require('../public/js/ranks'),u={id:'a',name:'A',rating:R.TIERS[6].base,stats:{matches:0,wins:0,losses:0,draws:0,goalsFor:0,goalsAgainst:0,xp:0,dropPity:4}},opp=[{...u,id:'b'}];
 const base={id:'test',at:Date.now(),result:{winner:'blue',reason:'goals',score:{blue:5,red:4},elapsed:80},mode:M.get('duo'),slot:'blue',user:u,opponents:opp,previous:[],roll:{chance:.99,tier:.96}};
 assert.equal(settlePlayer(base).record.drop.box_id,'elite');assert.equal(settlePlayer({...base,result:{...base.result,elapsed:20}}).record.drop,null);
 const loss={...base,result:{winner:'red',reason:'forfeit',elapsed:4,leaver:'ally',score:{blue:0,red:0}}};assert(settlePlayer(loss).record.delta>=-5);assert.equal(settlePlayer({...loss,result:{...loss.result,leaver:'a'}}).record.delta,-9);
 for(const box of BOXES){assert(Math.abs(box.rewards.reduce((n,x)=>n+x.probability,0)-1)<1e-9);assert(box.rewards.every(r=>CATALOG.some(i=>i.id===r.item_id)));}
 assert.equal(new Set(CATALOG.map(i=>i.id)).size,CATALOG.length);assert.equal(CATALOG.filter(i=>!i.glass&&!i.seasonExclusive&&i.collection!=='Полярная ночь'&&i.type!=='puck').length,36);
});

test('2v2 partial reconnect keeps everyone informed, freezes physics and preserves cumulative offline allowance',async t=>{
 const {app,user,connect}=await fixture(t,{reconnectGraceMs:6000});const us=await Promise.all(['Один','Два','Три','Четыре'].map(user)),ss=[];
 for(const u of us)ss.push(await connect(u,'duo'));
 const matched=await Promise.all(ss.map(s=>s.next('matched'))),id=matched[0].match_id;
 ss[0].ws.terminate();ss[1].ws.terminate();
 const paused=await ss[2].next('snapshot',m=>m.phase==='paused'&&m.pause?.missing.length===2);
 assert.equal(new Set(paused.pause.missing.map(p=>p.name)).size,2);assert(paused.pause.remaining_ms<=6000);
 const frozen=JSON.stringify(app.rooms.get(id).physics.puck),tick=app.rooms.get(id).physics.tick;
 const update=await ss[2].next('snapshot',m=>m.phase==='paused'&&m.pause.remaining_ms<paused.pause.remaining_ms-700);
 assert.equal(update.tick,tick);assert.equal(JSON.stringify(app.rooms.get(id).physics.puck),frozen);
 const back=await connect(us[0],'duo',{resume_match_id:id});const still=await back.next('snapshot');assert.equal(still.phase,'paused');assert.deepEqual(still.pause.missing.map(p=>p.slot),[matched[1].slot]);assert(still.pause.remaining_ms<5500);assert.equal(still.tick,tick);
 back.ws.terminate();const again=await ss[2].next('disconnected',m=>m.pause?.missing.length===2&&m.pause.remaining_ms<5500);
 assert(again.pause.missing.find(p=>p.slot===matched[0].slot).remaining_ms<5500,'repeated disconnect must not replenish grace');
 const a=await connect(us[0],'duo',{resume_match_id:id}),b=await connect(us[1],'duo',{resume_match_id:id});
 for(const peer of [a,b,ss[2],ss[3]])await peer.next('snapshot',m=>m.phase!=='paused'&&m.tick>tick);
 a.ws.send(JSON.stringify({type:'leave'}));await b.next('result');
});
