'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {mkdtempSync,rmSync}=require('node:fs');
const os=require('node:os');const path=require('node:path');
const {createHmac,randomUUID}=require('node:crypto');
const {WebSocket}=require('ws');
const {createApp}=require('../server/index');
const BOT='123456:Unit_test_token';
function signed(id,name='Telegram player'){const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id,first_name:name})});const secret=createHmac('sha256','WebAppData').update(BOT).digest();p.set('hash',createHmac('sha256',secret).update([...p].sort().map(([k,v])=>`${k}=${v}`).join('\n')).digest('hex'));return p.toString();}
async function launch(t,options={}){const app=createApp({port:0,dbPath:':memory:',env:{},logger:false,...options});await app.listen();t.after(()=>app.close());const base='http://127.0.0.1:'+app.address().port;async function api(route,token,body,headers={}){const r=await fetch(base+route,{method:body===undefined?'GET':'POST',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:r.status,data:await r.json()};}async function dev(name){const r=await api('/api/dev/session',null,{name});assert.equal(r.status,200);return r.data;}async function connect(token,resume){const r=await api('/api/ws-ticket',token,resume?{resume_match_id:resume}:{});assert.equal(r.status,200);return socket(base.replace('http','ws')+'/ws?ticket='+r.data.ticket);}return {app,base,api,dev,connect};}
function socket(url){const ws=new WebSocket(url);const messages=[],listeners=[];ws.on('message',raw=>{const m=JSON.parse(raw);messages.push(m);for(const wait of [...listeners])if(wait.f(m)){listeners.splice(listeners.indexOf(wait),1);clearTimeout(wait.timer);wait.resolve(m);}});ws.on('error',()=>{});const next=(type,filter=()=>true,timeout=2000)=>{const f=m=>m.type===type&&filter(m);const old=messages.find(f);if(old)return Promise.resolve(old);return new Promise((resolve,reject)=>{const wait={f,resolve,timer:setTimeout(()=>{const i=listeners.indexOf(wait);if(i>=0)listeners.splice(i,1);reject(new Error('Timeout waiting '+type+' '+JSON.stringify(messages)));},timeout)};listeners.push(wait);});};return {ws,messages,next};}
const pause=ms=>new Promise(r=>setTimeout(r,ms));

test('local auth is isolated, health is honest, origins and forwarded dev auth rejected',async t=>{const {api}=await launch(t);const h=await api('/api/health');assert.equal(h.data.service,'LEURA');assert.equal(h.data.bot.ready,false);assert.equal(h.data.public_https.ready,false);assert.equal(h.data.payments.enabled,false);assert.equal((await api('/api/me')).status,401);assert.equal((await api('/api/dev/session',null,{name:'Proxy'},{'X-Forwarded-For':'203.0.113.1'})).status,403);assert.equal((await api('/api/dev/session',null,{name:'Foreign'},{Origin:'https://evil.example'})).status,403);assert.equal((await api('/api/dev/session',null,null)).status,400);});

test('purchase/equip are persistent and exactly once; client balance ignored',async t=>{const dir=mkdtempSync(path.join(os.tmpdir(),'leura-store-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const {app,api,dev}=await launch(t,{dbPath:path.join(dir,'db.sqlite')});const season=require('../server/season-control');
 await season.save(app.store,'fixture',{...season.fresh(),freeCosmetics:false},require('../server/store').CATALOG,require('../server/store').BOXES);
 const a=await dev('Buyer');assert.equal(a.user.balance,600);const k=randomUUID();let r=await api('/api/shop/purchase',a.token,{item_id:'paddle-volt',balance:1000000},{'Idempotency-Key':k});assert.equal(r.status,200);assert.equal(r.data.user.balance,200);r=await api('/api/shop/purchase',a.token,{item_id:'paddle-volt',balance:1000000},{'Idempotency-Key':k});assert.equal(r.data.duplicate_request,true);assert.equal(r.data.user.balance,200);assert.equal((await api('/api/shop/purchase',a.token,{item_id:'arena-frost'},{'Idempotency-Key':k})).status,409);assert.equal((await api('/api/shop/purchase',a.token,{item_id:'paddle-solar'},{'Idempotency-Key':randomUUID()})).status,409);r=await api('/api/shop/equip',a.token,{item_id:'paddle-volt'},{'Idempotency-Key':randomUUID()});assert.equal(r.data.user.equipped.paddle,'paddle-volt');assert.equal(app.store.user(a.user.id).balance,200);assert.equal((await api('/api/shop/purchase',a.token,{item_id:'trail-photon'})).status,400);});

test('boxes use server odds and repeated request returns identical reward without second debit',async t=>{const {api,dev}=await launch(t);const a=await dev('Box');const catalog=(await api('/api/shop')).data;assert.equal(catalog.boxes[0].rewards.reduce((s,r)=>s+r.probability,0),1);const k=randomUUID();const one=await api('/api/boxes/open',a.token,{box_id:'club',item_id:'paddle-solar'},{'Idempotency-Key':k});const two=await api('/api/boxes/open',a.token,{box_id:'club',item_id:'paddle-solar'},{'Idempotency-Key':k});assert.equal(one.status,200);assert.equal(one.data.id,two.data.id);assert.equal(one.data.item.id,two.data.item.id);assert.equal(one.data.user.balance,two.data.user.balance);assert.equal((await api('/api/boxes/history',a.token)).data.history.length,1);});

test('gifting is atomic, resets equipped item and cannot duplicate inventory',async t=>{const {api,dev}=await launch(t);const a=await dev('Sender'),b=await dev('Receiver');await api('/api/shop/purchase',a.token,{item_id:'paddle-volt'},{'Idempotency-Key':randomUUID()});await api('/api/shop/equip',a.token,{item_id:'paddle-volt'},{'Idempotency-Key':randomUUID()});const k=randomUUID();const one=await api('/api/gifts',a.token,{item_id:'paddle-volt',recipient_id:b.user.id},{'Idempotency-Key':k});assert.equal(one.status,200);assert.equal(one.data.user.equipped.paddle,'paddle-ion');assert(!one.data.user.owned.includes('paddle-volt'));const two=await api('/api/gifts',a.token,{item_id:'paddle-volt',recipient_id:b.user.id},{'Idempotency-Key':k});assert.equal(two.data.duplicate_request,true);assert.equal((await api('/api/me',b.token)).data.owned.filter(x=>x==='paddle-volt').length,1);});

test('two real WebSocket clients match, malformed payloads survive, one forfeit settles exactly once',async t=>{const {app,api,dev,connect}=await launch(t,{physicsOptions:{countdown:0}});const a=await dev('Alpha'),b=await dev('Bravo');const sa=await connect(a.token);await sa.next('searching');await pause(120);assert.equal(sa.messages.some(m=>m.type==='matched'),false);const sb=await connect(b.token);const ma=await sa.next('matched'),mb=await sb.next('matched');assert.equal(ma.match_id,mb.match_id);assert.notEqual(ma.side,mb.side);sa.ws.send('null');sa.ws.send('[]');sa.ws.send('4');sa.ws.send('{bad');sa.ws.send(JSON.stringify({type:'input',protocol:1,match_id:ma.match_id,seq:1,x:999999,y:-999999}));await pause(30);assert.equal((await api('/api/health')).status,200);sa.ws.send(JSON.stringify({type:'leave'}));const ra=await sa.next('result'),rb=await sb.next('result');assert.equal(ra.reason,'forfeit');assert.equal(ra.delta,0);assert.equal(rb.delta,2);assert.equal((await api('/api/history',a.token)).data.matches.length,1);assert.equal((await api('/api/me',b.token)).data.stats.wins,1);const result=app.store.finishMatch(ma.match_id,{winner:mb.side,reason:'forfeit',score:{blue:0,red:0}});assert.equal(result.duplicate,true);assert.equal((await api('/api/me',b.token)).data.balance,600);assert.equal(app.rooms.size,0);});

test('reconnect retains match and sequence; disconnect grace gives one technical result, recovered later',async t=>{const {app,api,dev,connect}=await launch(t,{reconnectGraceMs:180,physicsOptions:{countdown:0}});const a=await dev('Reconnect'),b=await dev('Opponent');const sa=await connect(a.token),sb=await connect(b.token);const ma=await sa.next('matched');await sb.next('matched');sa.ws.send(JSON.stringify({type:'input',protocol:1,match_id:ma.match_id,seq:9,x:500,y:1200}));await pause(20);sa.ws.terminate();await sb.next('disconnected');const pausedTick=app.rooms.get(ma.match_id).physics.tick;await pause(35);assert.equal(app.rooms.get(ma.match_id).physics.tick,pausedTick);const resumed=await connect(a.token,ma.match_id);const resumedMatch=await resumed.next('matched');assert.equal(resumedMatch.match_id,ma.match_id);const snap=await resumed.next('snapshot');assert.equal(snap.input_ack,9);resumed.ws.terminate();const result=await sb.next('result',r=>r.reason==='disconnect');assert.equal(result.reward,0);assert.equal((await api('/api/history',b.token)).data.matches.length,1);const recovered=await connect(a.token,ma.match_id);const final=await recovered.next('result');assert.equal(final.recovered,true);assert.equal(final.reason,'disconnect');assert.equal(recovered.messages.some(m=>m.type==='searching'),false);});

test('both disconnected voids without rating or currency changes',async t=>{const {api,dev,connect}=await launch(t,{reconnectGraceMs:70});const a=await dev('Away1'),b=await dev('Away2');const sa=await connect(a.token),sb=await connect(b.token);const ma=await sa.next('matched');await sb.next('matched');sa.ws.terminate();sb.ws.terminate();await pause(110);const ua=(await api('/api/me',a.token)).data,ub=(await api('/api/me',b.token)).data;assert.equal(ua.rating,0);assert.equal(ub.rating,0);assert.equal(ua.balance,600);assert.equal(ua.stats.matches,0);const resumed=await connect(a.token,ma.match_id);assert.equal((await resumed.next('result')).void,true);});

test('full server timed match produces results and real leaderboard rows',async t=>{const {api,dev,connect}=await launch(t,{physicsOptions:{duration:.12,countdown:0}});const a=await dev('Timed A'),b=await dev('Timed B');const sa=await connect(a.token),sb=await connect(b.token);const ra=await sa.next('result'),rb=await sb.next('result');assert.equal(ra.reason,'timeout');assert.equal(ra.side,'draw');assert.equal(rb.side,'draw');const leaderboard=(await api('/api/leaderboard',a.token)).data.players;assert.equal(leaderboard.length,2);assert(leaderboard.every(p=>p.matches===1));assert.equal((await api('/api/me',a.token)).data.balance,645);});

test('Telegram HMAC, admin authorization and bans work with signed synthetic fixtures',async t=>{const {api,dev}=await launch(t,{env:{BOT_TOKEN:BOT,ADMIN_TELEGRAM_IDS:'700'}});assert.equal((await api('/api/auth',null,{initData:signed(700)+'x'})).status,401);const admin=(await api('/api/auth',null,{initData:signed(700,'Admin')})).data;assert.equal(admin.user.is_admin,true);const a=await dev('Moderated');assert.equal((await api('/api/admin/users',a.token)).status,403);assert.equal((await api('/api/admin/users',admin.token)).data.users.length,2);assert.equal((await api('/api/admin/ban',admin.token,{user_id:a.user.id,banned:true,reason:'Test ban'},{'Idempotency-Key':randomUUID()})).status,200);assert.equal((await api('/api/me',a.token)).status,403);await api('/api/admin/ban',admin.token,{user_id:a.user.id,banned:false,reason:'Test restore'},{'Idempotency-Key':randomUUID()});assert.equal((await api('/api/me',a.token)).status,200);});

test('real payments disabled by default; synthetic successful_payment credits exactly once only when configured',async t=>{const off=await launch(t);const d=await off.dev('No payment');assert.equal((await off.api('/api/shop/invoice',d.token,{pack_id:'test'},{'Idempotency-Key':randomUUID()})).data.code,'payments_disabled');assert.equal((await off.api('/api/telegram/webhook',null,{})).status,403);const secret='unit-test-webhook-secret-123456';const on=await launch(t,{env:{BOT_TOKEN:BOT,ENABLE_REAL_PAYMENTS:'true',PAYMENTS_OWNER_APPROVED:'true',TELEGRAM_WEBHOOK_SECRET:secret}});const user=(await on.api('/api/auth',null,{initData:signed(800)})).data;on.app.store.db.prepare("INSERT INTO invoices(id,user_id,payload,telegram_id,stars,chips,status,created_at) VALUES(?,?,?,?,?,?,'pending',?)").run('fixture',user.user.id,'fixture_payload','800',10,300,Date.now());const update={update_id:1,message:{from:{id:800},successful_payment:{currency:'XTR',total_amount:10,invoice_payload:'fixture_payload',telegram_payment_charge_id:'charge_fixture'}}};assert.equal((await on.api('/api/telegram/webhook',null,update)).status,403);const bad=structuredClone(update);bad.message.successful_payment.total_amount=9;assert.equal((await on.api('/api/telegram/webhook',null,bad,{'X-Telegram-Bot-Api-Secret-Token':secret})).status,400);assert.equal((await on.api('/api/telegram/webhook',null,update,{'X-Telegram-Bot-Api-Secret-Token':secret})).status,200);assert.equal((await on.api('/api/telegram/webhook',null,update,{'X-Telegram-Bot-Api-Secret-Token':secret})).status,200);assert.equal((await on.api('/api/me',user.token)).data.balance,900);});

test('WebSocket tickets are one use and account takeover closes previous socket',async t=>{const {base,api,dev,connect}=await launch(t);const a=await dev('Two tabs');const ticket=(await api('/api/ws-ticket',a.token,{})).data.ticket;const first=socket(base.replace('http','ws')+'/ws?ticket='+ticket);await first.next('searching');const rejected=socket(base.replace('http','ws')+'/ws?ticket='+ticket);await new Promise(resolve=>rejected.ws.once('error',resolve));const second=await connect(a.token);await second.next('searching');const replaced=await first.next('error');assert.equal(replaced.code,'session_replaced');second.ws.close();});

test('void matches never consume daily reward allowance',async t=>{const {app,dev}=await launch(t);const a=await dev('Void A'),b=await dev('Void B');for(let i=0;i<20;i++){const id=randomUUID();app.store.beginMatch(id,a.user.id,b.user.id);app.store.finishMatch(id,{winner:'draw',reason:'double_disconnect',score:{blue:0,red:0},void:true});}const id=randomUUID();app.store.beginMatch(id,a.user.id,b.user.id);const final=app.store.finishMatch(id,{winner:'blue',reason:'goals',score:{blue:5,red:3}});assert.equal(final.players.blue.reward,80);assert.equal(app.store.user(a.user.id).stats.matches,1);assert.equal(app.store.user(a.user.id).balance,680);});

test('repeated reconnects share a cumulative offline budget',async t=>{const {dev,connect}=await launch(t,{reconnectGraceMs:180,physicsOptions:{countdown:0}});const a=await dev('Budget A'),b=await dev('Budget B');const sa=await connect(a.token),sb=await connect(b.token);const ma=await sa.next('matched');await sb.next('matched');sa.ws.terminate();await pause(85);const resumed=await connect(a.token,ma.match_id);await resumed.next('matched');resumed.ws.terminate();const result=await sb.next('result',m=>m.reason==='disconnect',240);assert.equal(result.reason,'disconnect');});

test('health exposes only matching, timestamped diagnostic state and hides bot identity',async t=>{const fs=require('node:fs'),{createHash}=require('node:crypto');const dir=mkdtempSync(path.join(os.tmpdir(),'leura-diagnostics-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));const env={DATA_DIR:dir,BOT_TOKEN:BOT,PUBLIC_URL:'https://leura.example'};const {api}=await launch(t,{env});const fingerprint=createHash('sha256').update(BOT+'\0'+env.PUBLIC_URL).digest('hex');const file=path.join(dir,'diagnostics.json');const report={configFingerprint:fingerprint,checkedAt:new Date().toISOString(),bot:{state:'ready',username:'PRIVATE_BOT_NAME'},miniApp:{state:'reachable',applicationReady:true},device:{state:'not_tested'}};fs.writeFileSync(file,JSON.stringify(report));let h=(await api('/api/health')).data;assert.equal(h.bot.ready,true);assert.equal(h.public_https.ready,true);assert.equal(h.last_diagnostic.device_tested,false);assert(!JSON.stringify(h).includes('PRIVATE_BOT_NAME'));assert(!JSON.stringify(h).includes(BOT));report.checkedAt=new Date(Date.now()-600000).toISOString();fs.writeFileSync(file,JSON.stringify(report));h=(await api('/api/health')).data;assert.equal(h.bot.ready,false);assert.equal(h.bot.status,'stale_probe');report.configFingerprint='different';fs.writeFileSync(file,JSON.stringify(report));h=(await api('/api/health')).data;assert.equal(h.bot.status,'unchecked');assert.equal(h.last_diagnostic,undefined);});

test('Compact stream restores complete snapshots on mixed clients and reconnect', async t => {
  const {base, api, dev, connect} = await launch(t);
  const {snapshotDecoder} = require('../public/js/client_helpers');
  const alice = await dev('Алиса'), bob = await dev('Боб');
  async function compact(resume) {
    const body = resume ? {resume_match_id: resume} : {};
    const ticket = (await api('/api/ws-ticket', alice.token, body)).data.ticket;
    return socket(base.replace('http', 'ws') + '/ws?ticket=' + ticket + '&stream=2');
  }
  const first = await compact(), legacy = await connect(bob.token);
  const match = await first.next('matched');
  async function verify(client) {
    const decode = snapshotDecoder();
    const full = await client.next('snapshot');
    assert.equal(decode(full).match_id, match.match_id);
    const frame = await client.next('frame');
    assert.equal(frame.players, undefined);
    assert.equal(frame.board, undefined);
    const restored = decode(frame);
    assert.deepEqual(restored.players, full.players);
    assert.deepEqual(restored.board, full.board);
    assert.equal(restored.tick, frame.tick);
    assert.deepEqual(restored.puck, frame.puck);
    assert.equal(restored.slot, full.slot);
    const fullBytes = Buffer.byteLength(JSON.stringify(restored));
    const frameBytes = Buffer.byteLength(JSON.stringify(frame));
    assert(frameBytes < fullBytes * .8);
    t.diagnostic('1v1 snapshot ' + fullBytes + ' bytes, compact frame ' + frameBytes + ' bytes');
  }
  await verify(first);
  const traditional = await legacy.next('snapshot', m => m.tick > 0);
  assert.equal(Object.keys(traditional.players).length, 2);
  first.ws.terminate();
  await legacy.next('disconnected');
  const back = await compact(match.match_id);
  await verify(back);
  back.ws.send(JSON.stringify({type:'leave'}));
  assert.equal((await legacy.next('result')).reason, 'forfeit');
});

test('Free series refuses inventory and deduplicates each opening',async t=>{
 const {app,api,dev}=await launch(t);await require('./helpers/free-event.cjs')(app.store);const a=await dev('Series');
 const open=(k,extra={})=>api('/api/boxes/open',a.token,{box_id:'club',promo_only:true,...extra},{'Idempotency-Key':k});
 const k=randomUUID();
 const one=await open(k),again=await open(k);
 assert.equal(one.status,200);
 assert.equal(one.data.currency,'promo');assert.equal(one.data.user.balance,a.user.balance);
 assert.equal(one.data.id,again.data.id);
 const conflict=await open(randomUUID(),{use_inventory:true});
 assert.equal(conflict.status,409);
 assert.equal((await api('/api/boxes/history',a.token)).data.history.length,1);
});

test('in-match reactions are attributed by the server, throttled and isolated from other rooms',async t=>{
 const {dev,connect}=await launch(t,{botWaitMs:20000,physicsOptions:{countdown:1}});
 const open=async name=>connect((await dev(name)).token);
 const a=await open('Alice'),b=await open('Bob'),ma=await a.next('matched');
 await b.next('matched');
 const c=await open('Cleo'),d=await open('Dina'),mc=await c.next('matched');
 await d.next('matched');
 const send=(icon,id=ma.match_id)=>a.ws.send(JSON.stringify({type:'reaction',icon,match_id:id,slot:'red2',name:'spoof',text:'free text'}));
 send('heart',mc.match_id);send('arbitrary');send(['gg']);send('fire');send('gg');
 const first=await b.next('reaction');
 assert.deepEqual(first,{type:'reaction',slot:ma.slot,match_id:ma.match_id,icon:'fire'});
 await b.next('snapshot',s=>s.tick>=10);
 assert.equal(b.messages.filter(e=>e.type==='reaction').length,1);
 for(const peer of [a,c,d])assert(!peer.messages.some(e=>e.type==='reaction'));
});

test('Match cards carry earned cosmetics and the socket rejects forged or unequipped badges',async t=>{
 const {app,dev,connect}=await launch(t,{botWaitMs:20000,physicsOptions:{countdown:1}});
 const one=await dev('Wing'),two=await dev('Ice');
 const flair={armor:'volt',goal:'volt',emote:'volt'};
 app.store.dress(one.user.id,{...one.user.equipped,flair},randomUUID());
 const a=await connect(one.token),b=await connect(two.token);
 const ma=await a.next('matched'),mb=await b.next('matched');
 assert.deepEqual(mb.players[ma.slot].flair,flair);
 for(const icon of ['badge-void','badge-fox','badge-volt'])
  a.ws.send(JSON.stringify({type:'reaction',match_id:ma.match_id,icon}));
 assert.equal((await b.next('reaction')).icon,'badge-volt');
 for(const icon of ['badge-volt','heart'])b.ws.send(JSON.stringify({type:'reaction',match_id:mb.match_id,icon}));
 assert.equal((await a.next('reaction')).icon,'heart');
});
