'use strict';
// Explicit live smoke test. Requires disposable dev=1 accounts/sessions provisioned separately.
// Never accepts a real player's session. No Telegram messages or payments are sent.
const fs=require('node:fs'),assert=require('node:assert/strict'),{WebSocket}=require('ws');
const proxy=process.env.WSS_PROXY||process.env.wss_proxy;const wsAgent=new (require('node:https').Agent)({proxyEnv:proxy?{...process.env,HTTPS_PROXY:proxy,https_proxy:proxy}:process.env});
const base=process.env.LEURA_QA_ORIGIN||'https://leura-daksi.onrender.com';
const accounts=JSON.parse(fs.readFileSync(process.env.LEURA_QA_SESSIONS,'utf8'));const output=process.env.LEURA_QA_REPORT;
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,ms=20000){const end=Date.now()+ms;while(Date.now()<end){const v=fn();if(v)return v;await wait(50);}throw Error('Timed out waiting for live state');}
async function api(u,path,body,key){const r=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+u.token,'Content-Type':'application/json',...(key?{'Idempotency-Key':key}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(30000)});const d=await r.json();if(!r.ok)throw Error(path+': '+r.status+' '+d.error);return d;}
const report={version:'0.14.0',at:new Date().toISOString(),origin:base,accounts:'isolated dev fixtures',checks:[]};
let wsList=[],players=[],id;
async function connect(u,body={},state={messages:[],seq:0}){
 const {ticket}=await api(u,'/api/ws-ticket',body);const ws=new WebSocket(base.replace('https','wss')+'/ws?ticket='+ticket,{agent:wsAgent,handshakeTimeout:20000});wsList.push(ws);state.ws=ws;
 ws.on('error',e=>{state.error=e.message;});ws.on('message',raw=>{const m=JSON.parse(raw);state.messages.push(m);if(m.type==='snapshot'){state.last=m;state.seq=Math.max(state.seq,m.input_ack||0);}if(m.type==='matched')state.id=m.match_id;if(m.type==='result')state.result=m;});await until(()=>{if(state.error)throw Error('WSS: '+state.error);return ws.readyState===1;});return state;
}
(async()=>{
 try{
  for(const u of accounts){const me=await api(u,'/api/me');assert.equal(me.dev,true);assert(me.id.startsWith('qa-014-'));}
  for(const [i,box] of ['club','neon','arena'].entries()){
   const u=accounts[i%2],key='qa014_box_'+box;
   const first=await api(u,'/api/boxes/open',{box_id:box},key),before=await api(u,'/api/me');
   const again=await api(u,'/api/boxes/open',{box_id:box},key),after=await api(u,'/api/me');
   assert.equal(first.id,again.id);assert.equal(before.balance,after.balance);
   await api(u,'/api/shop/equip',{item_id:first.item.id},'qa014_equip_'+box+'_'+Date.now());
   const saved=await api(u,'/api/me');assert.equal(saved.equipped[first.item.type],first.item.id);
   report.checks.push({case:box,reward:first.item.id,duplicateRequestSameReceipt:true,equipped:true,balance:saved.balance});
  }
  await api(accounts[0],'/api/profile/privacy',{hide_photo:true});assert.equal((await api(accounts[0],'/api/me')).hide_photo,true);report.checks.push({privacySaved:true});
  players=await Promise.all(accounts.map(u=>connect(u)));
  await until(()=>players.every(p=>p.id));id=players[0].id;assert.equal(id,players[1].id);
  const started=Date.now();let reconnected=false;
  while(!players.every(p=>p.result)&&Date.now()-started<240000){
   for(const p of players){const m=p.last;if(!m||m.phase!=='playing'||p.ws.readyState!==1)continue;const own=m.side==='blue'?m.blue:m.red;
    const x=m.side==='red'?140:Math.max(130,Math.min(870,m.puck.x));
    const y=m.side==='red'?330:(m.puck.y>820?Math.max(874,Math.min(1448,m.puck.y-70)):1120);
    p.ws.send(JSON.stringify({type:'input',protocol:1,match_id:id,seq:++p.seq,x,y}));
   }
   if(!reconnected&&Date.now()-started>3000){players[0].ws.terminate();await wait(900);await connect(accounts[0],{resume_match_id:id},players[0]);reconnected=true;}
   await wait(30);
  }
  assert(players.every(p=>p.result),'Full live match did not finish');
  const result=players[0].result;assert.equal(result.reason,'goals');assert.equal(Math.max(result.score.blue,result.score.red),5);
  report.checks.push({fullMatch:id,score:result.score,reason:result.reason,wallSeconds:Math.round((Date.now()-started)/1000),reconnected});
  for(let i=0;i<players.length;i++){const h=await api(accounts[i],'/api/history');assert.equal(h.matches.filter(m=>m.id===id).length,1);}
  const code=result.rematch_code;assert.equal(code,players[1].result.rematch_code);
  await api(accounts[0],'/api/rooms/join',{code});const ra=await connect(accounts[0],{room_code:code});await wait(1200);assert.equal(ra.id,undefined);
  await api(accounts[1],'/api/rooms/join',{code});const rb=await connect(accounts[1],{room_code:code});await until(()=>ra.id&&rb.id);
  ra.ws.send(JSON.stringify({type:'leave'}));await until(()=>ra.result&&rb.result);assert.equal(ra.result.delta,0);assert.equal(rb.result.delta,0);assert.equal(rb.result.reward,0);
  report.checks.push({mutualRematch:true,friendlyNoRating:true,matchId:ra.id});
  fs.writeFileSync(output,JSON.stringify({...report,passed:true},null,2));console.log(JSON.stringify({passed:true,checks:report.checks}));
 }catch(error){fs.writeFileSync(output,JSON.stringify({...report,passed:false,error:error.message},null,2));console.error(error.message);process.exitCode=1;}
 finally{for(const ws of wsList)ws.terminate();}
})();
