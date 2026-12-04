'use strict';
// Explicit live QA: exactly four disposable dev fixtures. No player IDs, Telegram
// messages, payment requests or production-account mutations are involved.
const fs=require('node:fs'),assert=require('node:assert/strict'),{WebSocket}=require('ws'),{randomUUID}=require('node:crypto');
const accounts=JSON.parse(fs.readFileSync(process.env.LEURA_QA_SESSIONS,'utf8'));
const origin=process.env.LEURA_QA_ORIGIN||'https://leura-daksi.onrender.com';
const proxy=process.env.WSS_PROXY||process.env.wss_proxy,agent=new(require('node:https').Agent)({proxyEnv:proxy?{...process.env,HTTPS_PROXY:proxy,https_proxy:proxy}:process.env});
const pause=ms=>new Promise(r=>setTimeout(r,ms)),sockets=[];
async function until(fn,ms=20000){const end=Date.now()+ms;while(Date.now()<end){const x=fn();if(x)return x;await pause(40);}throw Error('Live check timed out');}
async function api(u,path,body,key){const r=await fetch(origin+path,{method:body===undefined?'GET':'POST',headers:{...(u?{Authorization:'Bearer '+u.token}:{}),'Content-Type':'application/json',...(key?{'Idempotency-Key':key}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(35000)});const data=await r.json();if(!r.ok)throw Error(path+': '+r.status+' '+(data.error||''));return data;}
async function connect(u,mode,extra={},state={seq:0,messages:[]}){
 const {ticket}=await api(u,'/api/ws-ticket',{mode,...extra});const ws=new WebSocket(origin.replace('https:','wss:')+'/ws?ticket='+ticket,{agent,handshakeTimeout:25000});state.ws=ws;state.error=null;sockets.push(ws);
 ws.on('error',e=>state.error=e.message);ws.on('message',raw=>{const m=JSON.parse(raw);state.messages.push(m);if(m.type==='matched'){state.id=m.match_id;state.slot=m.slot||m.side;}if(m.type==='snapshot'){state.last=m;state.seq=Math.max(state.seq,m.input_ack||0);}if(m.type==='result')state.result=m;});await until(()=>{if(state.error)throw Error(state.error);return ws.readyState===1;});return state;
}
const report={version:'0.15.1',at:new Date().toISOString(),origin,scope:'real public HTTPS and WSS; four isolated dev accounts; automated input, not a device touch test',checks:[]};
(async()=>{try{
 assert.equal(accounts.length,4);for(const a of accounts){assert(/^qa-0151-[0-3]$/.test(a.id));assert.equal((await api(a,'/api/me')).dev,true);}
 const shop=await api(null,'/api/shop'),health=await api(null,'/api/health');assert.equal(health.version,'0.15.1');assert.equal(shop.items.length,36);assert.equal(shop.boxes.length,6);assert.equal(shop.payments_enabled,false);report.checks.push({catalog:36,cases:6,publicModes:shop.modes.length,payments:false});
 for(const box of shop.boxes){const u=accounts[0],key=randomUUID(),a=await api(u,'/api/boxes/open',{box_id:box.id},key),before=await api(u,'/api/me'),b=await api(u,'/api/boxes/open',{box_id:box.id},key),after=await api(u,'/api/me');assert.equal(a.id,b.id);assert.equal(before.balance,after.balance);await api(u,'/api/shop/equip',{item_id:a.item.id},randomUUID());assert.equal((await api(u,'/api/me')).equipped[a.item.type],a.item.id);report.checks.push({case:box.id,idempotent:true,equipped:true});}
 const key=randomUUID(),free=await api(accounts[1],'/api/boxes/open',{box_id:'club',use_inventory:true},key);assert.equal(free.spent,0);assert.equal(free.currency,'reward');assert.equal((await api(accounts[1],'/api/boxes/open',{box_id:'club',use_inventory:true},key)).id,free.id);report.checks.push({earnedCaseOpened:true,duplicateReceipt:true});
 // Two disappear, one returns: all connected clients must still see the second player and the same frozen tick.
 {const ps=await Promise.all(accounts.map(u=>connect(u,'duo')));await until(()=>ps.every(p=>p.last));const id=ps[0].id;
  ps[0].ws.terminate();ps[1].ws.terminate();await until(()=>ps[2].last?.pause?.missing.length===2);const tick=ps[2].last.tick,remaining=ps[2].last.pause.remaining_ms;
  await pause(1200);await connect(accounts[0],'duo',{resume_match_id:id},ps[0]);await until(()=>ps[0].last?.pause?.missing.length===1);
  assert.equal(ps[0].last.tick,tick);assert.equal(ps[0].last.pause.missing[0].slot,ps[1].slot);assert(ps[0].last.pause.remaining_ms<remaining);
  await connect(accounts[1],'duo',{resume_match_id:id},ps[1]);await until(()=>ps.every(p=>p.last.phase!=='paused'&&p.last.tick>tick));
  ps[0].ws.send(JSON.stringify({type:'leave'}));await until(()=>ps.every(p=>p.result));for(const p of ps)p.ws.terminate();
  report.checks.push({twoDisconnected:true,partialReconnect:true,sameFrozenTick:true,remainingGraceDecreased:true,allFourResumed:true});
 }
 for(const mode of ['duo','ranked']){
  const us=mode==='duo'?accounts:accounts.slice(0,2),players=await Promise.all(us.map(u=>connect(u,mode)));await until(()=>players.every(p=>p.id));const id=players[0].id;assert(players.every(p=>p.id===id));assert.equal(new Set(players.map(p=>p.slot)).size,us.length);
  const started=Date.now();let reconnected=false,lastProgress=0;
  while(!players.every(p=>p.result)&&Date.now()-started<300000){
   for(const p of players){const m=p.last;if(!m||m.phase!=='playing'||p.ws.readyState!==1)continue;const c=m.board||{width:1000,height:1600},own=m.paddles[m.slot];let x,y;
    if(m.side==='red'){x=m.slot==='red2'?c.width-140:140;y=330;}
    else if(m.slot==='blue2'){x=c.width-140;y=c.height-240;}
    else{x=Math.max(130,Math.min(c.width-130,m.puck.x));y=m.puck.y>c.height/2+20?Math.max(c.height/2+74,Math.min(c.height-152,m.puck.y-70)):c.height-480;}
    p.ws.send(JSON.stringify({type:'input',protocol:1,match_id:id,seq:++p.seq,x,y}));
   }
   if(!reconnected&&Date.now()-started>3500){const slot=players[0].slot;players[0].ws.terminate();await pause(700);await connect(us[0],mode,{resume_match_id:id},players[0]);await until(()=>players[0].messages.some(m=>m.type==='reconnected'));assert.equal(players[0].slot,slot);reconnected=true;}
   if(Date.now()-lastProgress>15000){lastProgress=Date.now();console.log(mode+': '+JSON.stringify(players[0].last?.score)+' '+Math.round((Date.now()-started)/1000)+'s');}
   await pause(30);
  }
  assert(players.every(p=>p.result),mode+' did not finish');const result=players[0].result;assert.equal(result.reason,'goals');assert.equal(Math.max(result.score.blue,result.score.red),5);
  for(const [i,p] of players.entries()){assert.equal((await api(us[i],'/api/history')).matches.filter(h=>h.id===id).length,1);assert.equal(p.result.record.slot,p.slot);}
  const recovered=await connect(us[0],mode,{resume_match_id:id});await until(()=>recovered.result);assert.equal(recovered.result.recovered,true);assert.equal(recovered.result.record.delta,result.record.delta);
  report.checks.push({mode,fullMatch:true,score:result.score,wallSeconds:Math.round((Date.now()-started)/1000),reconnected:true,oneRecordPerPlayer:true,recoveredResult:true,drops:players.map(p=>p.result.record.drop)});
 }
 // A real public casual match enters the selected map and settles without RP.
 for(const mode of ['ricochet','open_ice','casual_duo']){const us=mode==='casual_duo'?accounts:accounts.slice(0,2),players=await Promise.all(us.map(u=>connect(u,mode)));await until(()=>players.every(p=>p.last));assert(players.every(p=>p.last.mode===mode));if(mode==='ricochet')assert.equal(players[0].last.board.obstacles.length,2);players[0].ws.send(JSON.stringify({type:'leave'}));await until(()=>players.every(p=>p.result));assert(players.every(p=>p.result.delta===0));report.checks.push({mode,serverMapVerified:true,zeroRP:true,forfeitDelivered:players.length});}
 report.ok=true;
 }catch(e){report.ok=false;report.error=e.message;process.exitCode=1;}finally{for(const ws of sockets)ws.terminate();if(process.env.LEURA_QA_REPORT)fs.writeFileSync(process.env.LEURA_QA_REPORT,JSON.stringify(report,null,2));console.log(JSON.stringify(report));}})();
