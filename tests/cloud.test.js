'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const {createApp}=require('../server');
test('bot commands work with payments disabled; webhook secret and CORS remain enforced',async t=>{
 const sent=[],secret='cloud-test-secret-at-least-24-characters';
 const app=createApp({port:0,dbPath:':memory:',env:{NODE_ENV:'production',BOT_TOKEN:'123456:fixture_token',TELEGRAM_WEBHOOK_SECRET:secret,PUBLIC_URL:'https://leura.example',FRONTEND_ORIGINS:'https://frontend.example'},telegramCall:async(token,method,body)=>{sent.push({method,body});return true;}});await app.listen();t.after(()=>app.close());const base='http://127.0.0.1:'+app.address().port;
 const post=(body,key=secret)=>fetch(base+'/api/telegram/webhook',{method:'POST',headers:{'Content-Type':'application/json','X-Telegram-Bot-Api-Secret-Token':key},body:JSON.stringify(body)});
 const update={update_id:200,message:{text:'/start',chat:{id:1,type:'private'},from:{id:1}}};
 assert.equal((await post(update,'bad')).status,403);const replies=await Promise.all([post(update),post(update)]);assert(replies.every(r=>r.status===200));assert.equal(sent.length,2);assert.equal(sent[0].method,'sendMessage');assert.deepEqual(sent[1],{method:'setChatMenuButton',body:{chat_id:1,menu_button:{type:'default'}}});assert.equal((await post({pre_checkout_query:{id:'blocked'}})).status,403);
 assert.equal((await fetch(base+'/api/dev/session',{method:'POST'})).status,403);
 const cors=await fetch(base+'/api/auth',{method:'OPTIONS',headers:{Origin:'https://frontend.example','Access-Control-Request-Method':'POST'}});assert.equal(cors.status,204);assert.equal(cors.headers.get('access-control-allow-origin'),'https://frontend.example');assert.equal((await fetch(base+'/api/health',{headers:{Origin:'https://evil.example'}})).status,403);
 const challenge='a'.repeat(32);
 const result=await post({update_id:201,message:{...update.message,text:'/start challenge_'+challenge}});
 assert.equal(result.status,200);
 const deepLink=sent.filter(s=>s.method==='sendMessage').at(-1).body.reply_markup.inline_keyboard[0][0].web_app.url;
 assert.equal(new URL(deepLink).searchParams.get('challenge'),challenge);
 assert.equal((await fetch(base+'/api/ready')).status,200);
});
