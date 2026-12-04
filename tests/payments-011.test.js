'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID,createHmac}=require('node:crypto');
const{createApp}=require('../server');
const BOT='123456:synthetic_011_unit_test_only_no_network';
const SECRET='unit_fixture_secret_leura_011_never_real';
function signed(id){const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id,first_name:'Fixture'})});p.set('hash',createHmac('sha256',createHmac('sha256','WebAppData').update(BOT).digest()).update([...p].sort().map(([k,v])=>`${k}=${v}`).join('\n')).digest('hex'));return p.toString();}
async function setup(t){
 const calls=[];const app=createApp({port:0,dbPath:':memory:',logger:false,env:{BOT_TOKEN:BOT,ENABLE_REAL_PAYMENTS:'true',PAYMENTS_OWNER_APPROVED:'true',TELEGRAM_WEBHOOK_SECRET:SECRET},telegramCall:async(token,method,payload)=>{assert.equal(token,BOT);calls.push({method,payload});return method==='createInvoiceLink'?'https://t.me/$synthetic-fixture':true;}});await app.listen();t.after(()=>app.close());
 const base='http://127.0.0.1:'+app.address().port;
 async function api(route,token,body,headers={}){const r=await fetch(base+route,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});return{status:r.status,data:await r.json()};}
 const a=(await api('/api/auth',null,{initData:signed(7011)})).data;
 const webhook=update=>api('/api/telegram/webhook',null,update,{'X-Telegram-Bot-Api-Secret-Token':SECRET});
 return{app,api,a,calls,webhook};
}
function payment(order,charge='fixture-charge'){return{message:{from:{id:7011},successful_payment:{currency:'XTR',total_amount:order.stars,invoice_payload:order.payload,telegram_payment_charge_id:charge}}};}
test('Historical 1 Star case invoice still settles once during free event; new paid cases are blocked',async t=>{
 const{app,api,a,calls,webhook}=await setup(t),key=randomUUID();
 const refused=await api('/api/shop/invoice',a.token,{box_id:'club'},{'Idempotency-Key':key});assert.equal(refused.status,409);assert.equal(refused.data.code,'case_is_free');assert.equal(calls.length,0);
 const oldBox={...require('../server/store').BOXES[0],price:250,stars:1,free:false};
 app.store.createInvoice(a.user,key,{action:'invoice_box',box_id:'club'},{kind:'box',box:oldBox});
 const order=app.store.db.prepare('SELECT * FROM invoices').get();assert.equal(order.stars,1);assert.equal(order.chips,0);
 assert.equal(app.store.user(a.user.id).balance,600);assert.equal(app.store.boxHistory(a.user.id).length,0);
 const bad=payment(order);bad.message.successful_payment.total_amount=2;assert.equal((await webhook(bad)).status,400);
 const forgery=payment(order);forgery.message.from.id=999;assert.equal((await webhook(forgery)).status,400);
 const paid=payment(order);assert.equal((await webhook(paid)).status,200);const reward=app.store.boxHistory(a.user.id)[0];assert.equal(reward.currency,'XTR');assert.equal(reward.spent,1);assert.equal(reward.order_id,order.id);
 const before=app.store.user(a.user.id);assert.equal((await webhook(paid)).status,200);assert.equal(app.store.boxHistory(a.user.id).length,1);assert.deepEqual(app.store.user(a.user.id),before);
 const resumed=(await api('/api/shop/invoice',a.token,{box_id:'club'},{'Idempotency-Key':key})).data;assert.equal(resumed.paid,true);assert.equal(resumed.fulfillment.id,reward.id);assert.equal(app.store.user(a.user.id).balance,600);
});
test('Stars-to-layrs credits expected pack once; a charge cannot fulfill a second order',async t=>{
 const{app,api,a,webhook}=await setup(t);
 const purchase=async id=>(await api('/api/shop/invoice',a.token,{pack_id:id},{'Idempotency-Key':randomUUID()})).data;
 const first=await purchase('layrs_250');const order=app.store.db.prepare('SELECT * FROM invoices WHERE id=?').get(first.order_id);
 assert.equal((await webhook(payment(order))).status,200);assert.equal(app.store.user(a.user.id).balance,850);
 assert.equal((await webhook(payment(order))).status,200);assert.equal(app.store.user(a.user.id).balance,850);
 const second=await purchase('layrs_250');const another=app.store.db.prepare('SELECT * FROM invoices WHERE id=?').get(second.order_id);
 assert.equal((await webhook(payment(another))).status,409);assert.equal(app.store.user(a.user.id).balance,850);
 assert.equal(app.store.db.prepare('SELECT status FROM invoices WHERE id=?').get(second.order_id).status,'pending');
});
test('checkout locks an order to one query; duplicate query can retry and wrong amount is refused',async t=>{
 const{app,api,a,calls,webhook}=await setup(t);
 await api('/api/shop/invoice',a.token,{pack_id:'layrs_250'},{'Idempotency-Key':randomUUID()});const order=app.store.db.prepare('SELECT * FROM invoices').get();
 const q={id:'checkout1',from:{id:7011},currency:'XTR',total_amount:1,invoice_payload:order.payload};
 await webhook({pre_checkout_query:q});assert.equal(calls.at(-1).payload.ok,true);
 await webhook({pre_checkout_query:q});assert.equal(calls.at(-1).payload.ok,true);
 await webhook({pre_checkout_query:{...q,id:'checkout2'}});assert.equal(calls.at(-1).payload.ok,false);
 await webhook({pre_checkout_query:{...q,total_amount:2}});assert.equal(calls.at(-1).payload.ok,false);
});
test('title selection endpoint denies locked titles and accepts earned title with idempotent retry',async t=>{
 const{app,api,a}=await setup(t);const h={'Idempotency-Key':randomUUID()};
 assert.equal((await api('/api/profile/title',a.token,{title_id:'rank_nano'},h)).status,409);
 app.store.createUser({id:'other'});app.store.beginMatch('title-match',a.user.id,'other');app.store.finishMatch('title-match',{winner:'blue',score:{blue:1,red:0},elapsed:180,reason:'timeout'});
 const k={'Idempotency-Key':randomUUID()};const out=await api('/api/profile/title',a.token,{title_id:'first_strike'},k);assert.equal(out.data.user.title,'Первый удар');assert.equal((await api('/api/profile/title',a.token,{title_id:'first_strike'},k)).data.duplicate_request,true);
});
