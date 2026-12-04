'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {launchURL,menuButton,restoreOwnMenu}=require('../server/bot-launch');
const {botMenu,createUpdateProcessor}=require('../scripts/telegram-bot');
const {createApp}=require('../server');
test('Menu transport serializes the nested MenuButton in form data without adding a chat ID',async t=>{
 const request=[],{telegramCall}=require('../server/telegram');
 t.mock.method(globalThis,'fetch',async(url,options)=>{request.push(options);return new Response(JSON.stringify({ok:true,result:true}),{status:200});});
 const menu=menuButton('https://leura.example');
 await telegramCall('123:synthetic','setChatMenuButton',{menu_button:menu});
 assert.equal(request[0].headers['Content-Type'],'application/x-www-form-urlencoded');
 const body=new URLSearchParams(request[0].body);assert.deepEqual(JSON.parse(body.get('menu_button')),menu);assert.equal(body.has('chat_id'),false);
 await telegramCall('123:synthetic','setChatMenuButton',{chat_id:10,menu_button:{type:'default'}});
 const own=new URLSearchParams(request[1].body);assert.equal(own.get('chat_id'),'10');assert.deepEqual(JSON.parse(own.get('menu_button')),{type:'default'});
});
test('Fresh bot links keep the deployed origin, friend room and screen; reject unsafe schemes',()=>{
 const input='https://leura.example/game/?room=0123456789abcdef';
 const menu=botMenu(input,'start');
 for(const b of menu.reply_markup.inline_keyboard.flat()){
  const u=new URL(b.web_app.url);assert.equal(u.origin,'https://leura.example');assert.equal(u.pathname,'/game/');assert.equal(u.searchParams.get('room'),'0123456789abcdef');assert.equal(u.searchParams.get('launch'),'telegram');assert.equal(u.searchParams.get('v'),require('../package.json').version);
 }
 assert.equal(menu.reply_markup.inline_keyboard[0][0].text,require('../server/bot-launch').menuButton('https://leura.example').text);
 assert.equal(menuButton(input).web_app.url,launchURL(input).href);
 for(const url of ['http://leura.example','javascript:alert(1)','https://user:password@example.test'])assert.throws(()=>launchURL(url));
});
test('Menu restoration uses only the owner of the incoming private command',async()=>{
 const calls=[],call=async(...args)=>{calls.push(args);return true;};
 for(const msg of [null,{chat:{id:10,type:'group'},from:{id:10}},{chat:{id:10,type:'private'},from:{id:11}},{chat:{id:10,type:'private'}},{chat:{id:-10,type:'private'},from:{id:-10}}])assert.equal(await restoreOwnMenu(call,msg),false);
 assert.equal(calls.length,0);
 assert.equal(await restoreOwnMenu(call,{chat:{id:10,type:'private'},from:{id:10}}),true);
 assert.deepEqual(calls, [['setChatMenuButton',{chat_id:10,menu_button:{type:'default'}},{timeout:3000}]]);
 assert.equal(await restoreOwnMenu(async()=>{throw Error('timeout');},{chat:{id:10,type:'private'},from:{id:10}}),false);
});
test('Polling restores the requesting chat only after a fresh launch reply, once per update',async()=>{
 const calls=[],checkpoint={version:2,botId:'12',offset:0,handled:[]};
 const handler=createUpdateProcessor({botId:12,username:'leura',url:'https://leura.example',checkpoint,persist(){},call:async(method,body)=>{calls.push({method,body});return true;}});
 assert.equal(calls.length,0);
 const update={update_id:123,message:{text:'/start',chat:{type:'private',id:10},from:{id:10}}};
 await handler(update);await handler(update);
 assert.deepEqual(calls.map(x=>x.method),['sendMessage','setChatMenuButton']);
 assert.equal(calls[1].body.chat_id,10);
});
test('Authenticated webhook repair failure does not duplicate greeting or create players',async t=>{
 const calls=[],secret='synthetic_launch_repair_secret_at_least_24';
 const app=createApp({port:0,dbPath:':memory:',logger:false,env:{BOT_TOKEN:'123:synthetic',TELEGRAM_WEBHOOK_SECRET:secret,PUBLIC_URL:'https://leura.example'},telegramCall:async(_,method,body)=>{calls.push({method,body});if(method==='setChatMenuButton')throw Error('optional repair unavailable');return true;}});
 await app.listen();t.after(()=>app.close());
 const update={update_id:456,message:{text:'/start',chat:{type:'private',id:10},from:{id:10}}};
 const send=(key=secret)=>fetch('http://127.0.0.1:'+app.address().port+'/api/telegram/webhook',{method:'POST',headers:{'Content-Type':'application/json','X-Telegram-Bot-Api-Secret-Token':key},body:JSON.stringify(update)});
 assert.equal((await send('wrong')).status,403);assert.equal(calls.length,0);
 const r=await Promise.all([send(),send()]);assert(r.every(x=>x.status===200));assert.equal((await send()).status,200);
 assert.deepEqual(calls.map(x=>x.method),['sendMessage','setChatMenuButton']);
 assert.equal(app.store.db.prepare('SELECT COUNT(*) AS n FROM users').get().n,0);
});

test('Cloud startup repairs only the global menu, verifies it, and keeps device readiness separate',async()=>{
 const {createBotStatus}=require('../server/bot-status'),calls=[];let now=1000,menu={type:'web_app',text:'old',web_app:{url:'https://old.example'}};
 const status=createBotStatus({token:'123:synthetic',publicUrl:'https://leura.example',now:()=>now,call:async(method,body)=>{
  calls.push({method,body});if(method==='getMe')return {id:123};if(method==='getWebhookInfo')return {url:'https://leura.example/api/telegram/webhook',pending_update_count:0};if(method==='getChatMenuButton')return menu;if(method==='setChatMenuButton'){menu=body.menu_button;return true;}throw Error(method);
 }});
 await Promise.all([status.refresh(),status.refresh()]);assert.deepEqual(calls.map(c=>c.method),['getMe','getWebhookInfo','getChatMenuButton','setChatMenuButton','getChatMenuButton']);assert(calls.every(c=>!('chat_id' in c.body)));
 const health=()=>status.apply({bot:{},bot_runtime:{},public_https:{ready:false,device_verified:false}});
 assert.equal(health().bot.ready,true);assert.equal(health().bot_menu.ready,true);assert.equal(health().bot_runtime.status,'webhook_configured');assert.equal(health().bot_runtime.delivery_observed,undefined);assert.equal(health().public_https.ready,false);
 status.received();assert.equal(health().bot_runtime.delivery_observed,true);now+=300001;assert.equal(health().bot.ready,false);assert.equal(health().bot_runtime.ready,false);
});
test('Bot check does not overwrite another webhook, tolerates API failure and redacts credentials',async()=>{
 const {createBotStatus}=require('../server/bot-status');
 for(const failure of [false,true]){const calls=[],token='123:synthetic',status=createBotStatus({token,publicUrl:'https://leura.example',call:async method=>{calls.push(method);if(failure)throw Error('failure '+token);return method==='getMe'?{}:{url:'https://another.example/hook'};}});await status.refresh();
  const h=status.apply({bot:{},bot_runtime:{}});assert(!calls.includes('setChatMenuButton'));assert(!JSON.stringify(h).includes(token));if(!failure)assert.equal(h.bot_runtime.status,'webhook_mismatch');else assert.equal(h.bot.ready,false);
 }
});

test('Menu verification allows bounded propagation delay and reports the observed version on mismatch',async()=>{
 const {createBotStatus}=require('../server/bot-status');
 for(const settles of [true,false]){let read=0,set=0;const delays=[],old={type:'web_app',text:'LEURA',web_app:{url:'https://leura.example/?v=0.15.0'}};
  const status=createBotStatus({token:'123:synthetic',publicUrl:'https://leura.example',delay:async ms=>delays.push(ms),call:async(method)=>{
   if(method==='getMe')return {};if(method==='getWebhookInfo')return {url:'https://leura.example/api/telegram/webhook'};if(method==='setChatMenuButton'){set++;return true;}if(method==='getChatMenuButton')return ++read===4&&settles?menuButton('https://leura.example'):old;
  }});await status.refresh();const h=status.apply({bot:{},bot_runtime:{}});assert.equal(set,1);assert.deepEqual(delays,[300,1200]);assert.equal(h.bot_menu.ready,settles);if(!settles)assert.deepEqual(h.bot_menu.observed,{origin:'https://leura.example',version:'0.15.0'});
 }
});

test('Full-stack cloud start ignores stale preview frontend in bot launch links',async t=>{
 const {startCloud}=require('../server/cloud'),{createStore}=require('../server/store');let storedMenu={type:'default'};
 const app=await startCloud({PORT:'0',DATABASE_URL:'synthetic',BOT_TOKEN:'123:synthetic',TELEGRAM_WEBHOOK_SECRET:'x'.repeat(30),PUBLIC_URL:'https://leura.example',MINI_APP_URL:'https://obsolete-preview.example'}, {createStore:async()=>createStore(':memory:'),telegramCall:async(_,method,body)=>{if(method==='getMe')return {};if(method==='getWebhookInfo')return {url:'https://leura.example/api/telegram/webhook'};if(method==='getChatMenuButton')return storedMenu;if(method==='setChatMenuButton'){storedMenu=body.menu_button;return true;}throw Error(method);}});
 t.after(()=>app.close());await app.verifyBot();assert.equal(new URL(storedMenu.web_app.url).origin,'https://leura.example');assert.equal(app.health().bot_menu.ready,true);
});
