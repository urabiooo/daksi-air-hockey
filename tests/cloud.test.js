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
test('webhook repair is opt-in, time limited, checks bot and host and preserves pending updates',async()=>{
 const {restoreWebhook}=require('../server/cloud');
 const now=Date.now(),origin='https://example.onrender.com';
 const env={BOT_TOKEN:'123:fixture',TELEGRAM_WEBHOOK_SECRET:'k'.repeat(32),RENDER_EXTERNAL_URL:origin,
  LEURA_RESTORE_WEBHOOK_FOR:'example_bot@example.onrender.com|'+(now+300000)};
 let current='',writes=0,reads=0;
 const call=async(token,method,body)=>{
  assert.equal(token,env.BOT_TOKEN);
  if(method==='getMe'){reads++;return {username:'Example_Bot',is_bot:true}}
  if(method==='getWebhookInfo')return {url:current};
  assert.equal(method,'setWebhook');writes++;
  assert.equal(body.drop_pending_updates,false);
  assert.equal(body.secret_token,env.TELEGRAM_WEBHOOK_SECRET);
  assert.equal(body.url,origin+'/api/telegram/webhook');
  assert.deepEqual(body.allowed_updates,['message','pre_checkout_query']);
  current=body.url;return true;
 };
 assert.equal(await restoreWebhook({},call,now),'disabled');
 assert.equal(await restoreWebhook(env,call,now+400000),'expired');
 assert.equal(await restoreWebhook({...env,PUBLIC_URL:'https://elsewhere.example'},call,now),'host_mismatch');
 assert.equal(reads,0);
 assert.equal(await restoreWebhook({...env,LEURA_RESTORE_WEBHOOK_FOR:env.LEURA_RESTORE_WEBHOOK_FOR.replace('example_bot','other_bot')},call,now),'bot_mismatch');
 assert.equal(writes,0);
 assert.equal(await restoreWebhook(env,call,now),'confirmed');
 assert.equal(await restoreWebhook(env,call,now),'already_connected');
 assert.equal(writes,1);
});
