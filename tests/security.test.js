'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createHmac,randomUUID}=require('node:crypto');
const {WebSocket}=require('ws');
const {createApp}=require('../server/index.js');
const {createStore}=require('../server/store.js');
const BOT='123456789:synthetic_fixture_token_no_external_calls';

function signed(id){
 const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id,first_name:'Fixture '+id})});
 const sorted=[...p].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>`${k}=${v}`).join('\n');
 const secret=createHmac('sha256','WebAppData').update(BOT).digest();
 p.set('hash',createHmac('sha256',secret).update(sorted).digest('hex'));return p.toString();
}
async function fixture(t,env={}){
 const app=createApp({host:'127.0.0.1',port:0,dbPath:':memory:',env,logger:false});
 const address=await app.listen(),base=`http://127.0.0.1:${address.port}`;
 t.after(()=>app.close());
 async function api(route,token,body,headers={}){
  const response=await fetch(base+route,{method:body===undefined?'GET':'POST',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{}),...headers},...(body!==undefined?{body:JSON.stringify(body)}:{})});
  return {status:response.status,data:await response.json()};
 }
 const dev=async name=>(await api('/api/dev/session',null,{name})).data;
 async function connect(token){
  const ticket=(await api('/api/ws-ticket',token,{})).data.ticket;
  const ws=new WebSocket(base.replace('http:','ws:')+'/ws?ticket='+ticket),messages=[];
  ws.on('message',raw=>messages.push(JSON.parse(raw)));ws.on('error',()=>{});
  async function next(type){const until=Date.now()+2000;while(Date.now()<until){const m=messages.find(m=>m.type===type);if(m)return m;await new Promise(r=>setTimeout(r,5));}throw Error('Timed out: '+type);}
  return {ws,messages,next};
 }
 return {app,base,api,dev,connect};
}
function rawGet(base,route,headers={},payload){
 const u=new URL(base);return new Promise((resolve,reject)=>{const req=http.request({hostname:u.hostname,port:u.port,path:route,method:payload===undefined?'GET':'POST',agent:false,headers:{...(payload!==undefined?{'Content-Type':'application/json'}:{}),...headers}},res=>{let body='';res.on('data',x=>body+=x);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body}));});req.on('error',reject);req.end(payload);});
}

test('static server denies encoded traversal and never serves private database/config/source',async t=>{
 const {base}=await fixture(t);
 for(const route of ['/../server/index.js','/%2e%2e%2fserver%2findex.js','/%2e%2e%2fdata%2fleura.sqlite','/%2e%2e%2f.env','/server/index.js','/.env','/data/leura.sqlite','/%00']){
  const r=await rawGet(base,route);assert.ok([400,403,404].includes(r.status),`${route} status=${r.status}`);
  assert.equal(r.body.includes('BOT_TOKEN='),false);assert.equal(r.body.includes('SQLite format'),false);
 }
 const publicPage=await rawGet(base,'/');assert.equal(publicPage.status,200);
 assert.match(publicPage.headers['content-security-policy'],/'wasm-unsafe-eval'/);
 assert.doesNotMatch(publicPage.headers['content-security-policy'],/'unsafe-eval'/);
});

test('loopback dev login rejects attacker/public Host even when TCP peer is localhost',async t=>{
 const {base}=await fixture(t);
 for(const host of ['public.example','localhost.attacker.example','127.0.0.1.attacker.example']){
  const r=await rawGet(base,'/api/dev/session',{Host:host},JSON.stringify({name:'Wrong host'}));assert.equal(r.status,403);
 }
});

test('neither real-payment flag alone enables invoices or payment updates, while bot webhook stays independent',async t=>{
 for(const flags of [{ENABLE_REAL_PAYMENTS:'true'},{PAYMENTS_OWNER_APPROVED:'true'}]){
  const {api}=await fixture(t,{BOT_TOKEN:BOT,TELEGRAM_WEBHOOK_SECRET:'synthetic-secret-at-least-24-characters',PAYMENT_PACKS_JSON:JSON.stringify([{id:'fixture',stars:10,chips:100}]),...flags});
  const account=(await api('/api/auth',null,{initData:signed(901)})).data;
  assert.equal((await api('/api/health')).data.payments.enabled,false);
  assert.equal((await api('/api/shop')).data.payments_enabled,false);
  const invoice=await api('/api/shop/invoice',account.token,{pack_id:'fixture'},{'Idempotency-Key':randomUUID()});
  assert.equal(invoice.status,403);assert.equal(invoice.data.code,'payments_disabled');
  assert.equal((await api('/api/telegram/webhook',null,{pre_checkout_query:{id:'fixture'}}, {'X-Telegram-Bot-Api-Secret-Token':'synthetic-secret-at-least-24-characters'})).status,403);
 }
});

test('sessions persist hashed across store reopen, expire, and never settle interrupted matches twice',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'leura-security-')),file=path.join(dir,'state.sqlite');
 let store=createStore(file);
 try{
  store.createUser({id:'fixture_a',name:'A',dev:true});store.createUser({id:'fixture_b',name:'B',dev:true});
  const token=store.session('fixture_a');
  assert.notEqual(store.db.prepare('SELECT token_hash FROM sessions').get().token_hash,token);
  store.beginMatch('interrupted-fixture','fixture_a','fixture_b');store.close();store=createStore(file);
  assert.equal(store.authenticate(token).id,'fixture_a');
  assert.equal(store.authenticate(token.slice(0,-1)+'!'),null);
  const m=store.db.prepare('SELECT * FROM matches WHERE id=?').get('interrupted-fixture');assert.equal(m.status,'interrupted');
  const attempted=store.finishMatch('interrupted-fixture',{winner:'blue',reason:'goals',score:{blue:5,red:0}});
  assert.equal(attempted.duplicate,true);assert.equal(attempted.void,true);
  assert.equal(store.user('fixture_a').balance,600);assert.equal(store.user('fixture_a').rating,0);
  store.db.prepare('UPDATE sessions SET expires_at=?').run(Date.now()-1);assert.equal(store.authenticate(token),null);
 }finally{store.close();fs.rmSync(dir,{recursive:true,force:true});}
});

test('replaying an old ban receipt after unban cannot forfeit a new live match',async t=>{
 const {app,api,dev,connect}=await fixture(t,{BOT_TOKEN:BOT,ADMIN_TELEGRAM_IDS:'700'});
 const admin=(await api('/api/auth',null,{initData:signed(700)})).data;
 const a=await dev('Previously banned'),b=await dev('Current opponent');
 const ban={user_id:a.user.id,banned:true,reason:'Synthetic regression ban'},key=randomUUID();
 assert.equal((await api('/api/admin/ban',admin.token,ban,{'Idempotency-Key':key})).status,200);
 assert.equal((await api('/api/admin/ban',admin.token,{...ban,banned:false,reason:'Synthetic restore'},{'Idempotency-Key':randomUUID()})).status,200);
 const sa=await connect(a.token),sb=await connect(b.token),match=await sa.next('matched');await sb.next('matched');
 const replay=await api('/api/admin/ban',admin.token,ban,{'Idempotency-Key':key});
 assert.equal(replay.status,200);assert.equal(replay.data.duplicate_request,true);
 assert.equal(app.store.user(a.user.id).banned,false);
 assert.equal(app.rooms.has(match.match_id),true,'Stale ban replay must not settle the active room');
 assert.equal(app.store.history(a.user.id).length,0);
 assert.equal(sa.ws.readyState,WebSocket.OPEN);
});
