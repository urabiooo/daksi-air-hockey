'use strict';
// Real HTTP/WebSocket checks. Default: four disposable users in an in-memory
// server. A separately approved public run requires an explicit fixture file.
const fs=require('node:fs'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto'),{WebSocket}=require('ws');
const {createApp}=require('../server');
let app,origin,accounts,agent;const sockets=[],pause=ms=>new Promise(r=>setTimeout(r,ms));
const report={version:require('../package.json').version,at:new Date().toISOString(),checks:[]};
async function until(fn,ms=20000){const end=Date.now()+ms;while(Date.now()<end){const value=fn();if(value)return value;await pause(20);}throw Error('Condition timed out');}
async function api(user,path,body,key){const r=await fetch(origin+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(user?{Authorization:'Bearer '+user.token}:{}),...(key?{'Idempotency-Key':key}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(35000)});const d=await r.json();assert(r.ok,path+': '+r.status+' '+d.error);return d;}
async function connect(user,mode='ranked',extra={},s={seq:0,messages:[]}){
 const {ticket}=await api(user,'/api/ws-ticket',{mode,...extra});const ws=new WebSocket(origin.replace(/^http/,'ws')+'/ws?ticket='+ticket,{...(agent?{agent}:{}),handshakeTimeout:25000});s.ws=ws;s.error=null;s.opened=false;sockets.push(ws);ws.on('open',()=>s.opened=true);
 ws.on('error',e=>s.error=e.message);ws.on('message',raw=>{const m=JSON.parse(raw);s.messages.push(m);if(m.type==='matched'){s.id=m.match_id;s.slot=m.slot||m.side;s.matched=m;}if(m.type==='snapshot'){s.last=m;s.seq=Math.max(s.seq,m.input_ack||0);}if(m.type==='result')s.result=m;});await until(()=>{if(s.error)throw Error(s.error);return s.opened;});return s;
}
function input(s,x,y){if(s.ws.readyState===1&&s.last?.phase==='playing')s.ws.send(JSON.stringify({type:'input',protocol:1,match_id:s.id,seq:++s.seq,x,y}));}
function active(s){const m=s.last;if(!m)return;const p=m.paddles[s.slot];input(s,p.x+(s.seq%2?12:-12),p.y);}
function play(s){const m=s.last;if(!m||m.phase!=='playing')return;const c=m.board,flip=m.side==='blue',v=p=>({x:flip?c.width-p.x:p.x,y:flip?c.height-p.y:p.y}),p=v(m.puck),own=v(m.paddles[s.slot]);
 let x=c.width/2,y=280;const mate=m.paddles[s.slot.endsWith('2')?s.slot.slice(0,-1):s.slot+'2'];
 const attack=!mate||Math.hypot(p.x-own.x,p.y-own.y)<=Math.hypot(p.x-v(mate).x,p.y-v(mate).y)+20;
 if(attack&&p.y>100&&p.y<c.height/2-45){x=p.x;y=p.y<own.y+65?Math.max(110,p.y-112):Math.min(c.height/2-80,p.y+36);}else{x=p.x;y=280;}
 x+=Math.sin(Date.now()/300)*15;input(s,flip?c.width-x:x,flip?c.height-y:y);
}
async function recovered(user,mode,previous){const s=await connect(user,mode,{resume_match_id:previous.id});await until(()=>s.result);assert.equal(s.result.recovered,true);assert.equal(s.result.record.delta,previous.result.record.delta);s.ws.terminate();}
async function fullMatch(mode){const start=Date.now(),s=await connect(accounts[0],mode);await until(()=>s.last);const waited=Date.now()-start;assert(waited>=9900);assert.equal(s.matched.bot_count,mode==='duo'?3:1);assert(Object.values(s.matched.players).filter(p=>p.is_bot).every(p=>p.bot_level>=1));
 const matchStart=Date.now();let back=false,lastProgress=0;
 while(!s.result&&Date.now()-matchStart<220000){play(s);if(!back&&Date.now()-matchStart>4000){const oldSlot=s.slot;s.ws.terminate();await pause(600);await connect(accounts[0],mode,{resume_match_id:s.id},s);assert.equal((await until(()=>s.messages.find(m=>m.type==='reconnected'))).type,'reconnected');assert.equal(s.slot,oldSlot);back=true;}
  if(Date.now()-lastProgress>15000){console.log(mode+' '+JSON.stringify(s.last?.score));lastProgress=Date.now();}await pause(25);}
 assert(s.result,mode+' full match timeout');assert.equal(s.result.reason,'goals');assert.equal(Math.max(s.result.score.blue,s.result.score.red),5);assert.equal((await api(accounts[0],'/api/history')).matches.filter(m=>m.id===s.id).length,1);await recovered(accounts[0],mode,s);s.ws.terminate();
 report.checks.push({mode,connectToSnapshotMs:waited,bots:s.matched.bot_count,fullMatch:true,score:s.result.score,delta:s.result.delta,wallSeconds:Math.round((Date.now()-matchStart)/1000),reconnected:back,resultRecoveredOnce:true});
}
(async()=>{try{
 if(process.env.LEURA_QA_SESSIONS){accounts=JSON.parse(fs.readFileSync(process.env.LEURA_QA_SESSIONS,'utf8'));origin=process.env.LEURA_QA_ORIGIN;assert(origin?.startsWith('https://'));assert(accounts.length===4&&accounts.every(a=>/^qa-016-[0-3]$/.test(a.id)));const proxy=process.env.WSS_PROXY||process.env.wss_proxy;agent=new(require('node:https').Agent)({proxyEnv:proxy?{...process.env,HTTPS_PROXY:proxy,https_proxy:proxy}:process.env});report.scope='Approved isolated dev fixtures over public HTTPS/WSS';}
 else{app=createApp({port:0,dbPath:':memory:',env:{},logger:false});await app.listen();origin='http://127.0.0.1:'+app.address().port;accounts=Array.from({length:4},(_,i)=>{const id='qa-016-'+i;app.store.createUser({id,name:'Проверка '+i,dev:true});app.store.db.prepare('UPDATE users SET rating=120 WHERE id=?').run(id);return {id,token:app.store.session(id)};});report.scope='Local isolated in-memory server; real HTTP and WebSocket, default production timers';}
 report.origin=origin;for(const u of accounts)assert.equal((await api(u,'/api/me')).dev,true);
 const shop=await api(null,'/api/shop');assert.equal(shop.subscriptions.length,0);assert(!shop.modes.some(m=>m.id==='open_ice'));assert.equal(shop.boxes.length,6);assert(shop.boxes.every(b=>b.free&&b.price===0));assert.equal(shop.payments_enabled,false);
 if(!process.env.LEURA_QA_MATCHES_ONLY){for(const box of shop.boxes){const user=accounts[0],before=await api(user,'/api/me'),key=randomUUID(),opens=await Promise.all(Array.from({length:3},()=>api(user,'/api/boxes/open',{box_id:box.id},key)));assert.equal(new Set(opens.map(o=>o.id)).size,1);assert.equal(opens[0].spent,0);assert.equal(opens[0].currency,'promo');const after=await api(user,'/api/me');assert.equal(after.balance,before.balance);assert.deepEqual(after.stats.cases,before.stats.cases);await api(user,'/api/shop/equip',{item_id:opens[0].item.id},randomUUID());assert.equal((await api(user,'/api/me')).equipped[opens[0].item.type],opens[0].item.id);}
 report.checks.push({freeCases:6,threeConcurrentOpensOneReceipt:true,balanceUnchanged:true,earnedCasesPreserved:true,equipAndReload:true});console.log('Six free cases: passed');}
 {const [a,b]=await Promise.all([connect(accounts[0]),connect(accounts[1])]);await until(()=>a.last&&b.last);assert.equal(a.matched.bot_count,0);const start=Date.now();while(!a.result&&Date.now()-start<17000){active(a);await pause(40);}assert.equal(a.result.reason,'afk');assert.equal(a.result.winner,a.matched.side);assert(a.result.delta>0&&a.result.delta<=2);assert(b.result.delta<0);assert(a.messages.some(m=>m.activity?.players.some(p=>p.remaining_ms<4000)));await recovered(accounts[0],'ranked',a);report.checks.push({idleHumanLoses:true,afkElapsed:a.result.record.elapsed,scenarioWallMs:Date.now()-start,winnerDelta:a.result.delta,loserDelta:b.result.delta,warningReceived:true});a.ws.terminate();b.ws.terminate();}
 {const [a,b]=await Promise.all([connect(accounts[0]),connect(accounts[1])]);await until(()=>a.result&&b.result,17000);assert.equal(a.result.reason,'double_afk');assert.equal(a.result.void,true);assert.equal(a.result.delta,0);report.checks.push({bothIdleVoid:true,noRatingChange:true});a.ws.terminate();b.ws.terminate();}
 for(const mode of ['ranked','duo'])await fullMatch(mode);
 {const ps=await Promise.all(accounts.map(u=>connect(u,'ricochet_duo')));await until(()=>ps.every(p=>p.last));assert(ps.every(p=>p.matched.bot_count===0));assert.equal(ps[0].last.size,4);assert.equal(ps[0].last.board.obstacles.length,2);ps[0].ws.send(JSON.stringify({type:'leave'}));await until(()=>ps.every(p=>p.result));assert(ps.every(p=>p.result.delta===0));report.checks.push({orbitFourHumanClients:true,obstacles:2,noRating:true});ps.forEach(p=>p.ws.terminate());}
 report.ok=true;
 }catch(e){report.ok=false;report.error=e.stack;process.exitCode=1;}finally{for(const ws of sockets)ws.terminate();await app?.close();if(process.env.LEURA_QA_REPORT)fs.writeFileSync(process.env.LEURA_QA_REPORT,JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}})();
