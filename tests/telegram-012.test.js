'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createHmac}=require('node:crypto'),{createApp}=require('../server');
const {botMenu,createUpdateProcessor}=require('../scripts/telegram-bot');
const P=require('../server/physics'),old=require('../legacy/physics-0.11.js');
const BOT='123456:synthetic_identity_012_test_only';
function signed(user){const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify(user)});p.set('hash',createHmac('sha256',createHmac('sha256','WebAppData').update(BOT).digest()).update([...p].sort().map(([k,v])=>k+'='+v).join('\n')).digest('hex'));return p.toString();}

test('Telegram handle is server verified; rename preserves account, purchases and progress',async t=>{
 const app=createApp({port:0,dbPath:':memory:',env:{BOT_TOKEN:BOT},logger:false});await app.listen();t.after(()=>app.close());
 const base='http://127.0.0.1:'+app.address().port;
 async function auth(user,extra={}){const r=await fetch(base+'/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:signed(user),...extra})});assert.equal(r.status,200);return r.json();}
 const first=await auth({id:12001,first_name:'Дакси',last_name:'Игрок',username:'Daksi_LEURA'},{name:'Чужое имя',username:'forged',balance:99999,rating:9999});
 assert.equal(first.user.name,'@Daksi_LEURA');assert.equal(first.user.telegram_name,'Дакси Игрок');assert.equal(first.user.balance,600);assert.equal(first.user.rating,0);
 app.store.purchase(first.user.id,'paddle-volt','purchase-name-test');app.store.equip(first.user.id,'paddle-volt','equip-name-test');
 app.store.db.prepare('UPDATE users SET rating=228 WHERE id=?').run(first.user.id);
 const before=app.store.user(first.user.id);
 const renamed=await auth({id:12001,first_name:'Дакси',username:'NewHandle'});
 assert.equal(renamed.user.id,first.user.id);assert.equal(renamed.user.name,'@NewHandle');
 for(const field of ['balance','rating','owned','equipped','stats','title_id'])assert.deepEqual(renamed.user[field],before[field]);
 assert.equal(app.store.authenticate(first.token).name,'@NewHandle');
 const fallback=await auth({id:12001,first_name:'Новое',last_name:'Имя'});assert.equal(fallback.user.name,'Новое Имя');assert.equal(fallback.user.telegram_username,'');
 assert.equal(app.store.db.prepare('SELECT COUNT(*) AS n FROM users').get().n,1);
 const tampered=signed({id:12001,first_name:'Real'}).replace('Real','Fake');
 const bad=await fetch(base+'/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({initData:tampered})});assert.equal(bad.status,401);assert.equal(app.store.user(first.user.id).name,'Новое Имя');
});

test('Bot routes include profile, ranks, store and roulette without changing origin or sending on their own',async()=>{
 const expected={start:'lobby',play:'lobby',profile:'profile',rank:'rating',shop:'shop',roulette:'cases',help:'lobby'};
 const checkpoint={version:2,botId:'12',offset:0,handled:[]},calls=[];
 const handle=createUpdateProcessor({botId:12,username:'LeuraBot',url:new URL('https://leura.example/game/'),checkpoint,persist(){},call:async(method,body)=>calls.push({method,body})});
 let seq=1;
 for(const[command,section]of Object.entries(expected)){
  const menu=botMenu('https://leura.example/game/',command),buttons=menu.reply_markup.inline_keyboard.flat();assert.equal(buttons.length,5);
  assert.equal(new URL(buttons[0].web_app.url).searchParams.get('leura'),section);
  for(const b of buttons){const u=new URL(b.web_app.url);assert.equal(u.origin,'https://leura.example');assert.equal(u.pathname,'/game/');assert(['lobby','profile','rating','shop','cases'].includes(u.searchParams.get('leura')));}
  assert.equal((await handle({update_id:seq++,message:{chat:{id:5,type:'private'},text:'/'+command+'@LeuraBot'}})).replied,true);
 }
 assert.equal(calls.length,7);assert(calls.every(c=>c.method==='sendMessage'));
 for(const message of [{chat:{id:5,type:'group'},text:'/play'},{chat:{id:5,type:'private'},text:'/shop@otherbot'},{chat:{id:5,type:'private'},text:'/rouletteevil'}])await handle({update_id:seq++,message});
 assert.equal(calls.length,7);
});

test('Puck tune reduces maximum 26.9% and serves 14.5%; geometry, tick and paddle speed are unchanged',()=>{
 assert.equal(P.constants.puckMaxSpeed,1900);assert.equal(old.constants.puckMaxSpeed,2600);
 for(const key of ['width','height','left','right','top','bottom','goalLeft','goalRight','puckRadius','malletRadius','postRadius','tickRate','substeps','malletMaxSpeed','wallRestitution','malletRestitution'])assert.equal(P.constants[key],old.constants[key],key);
 for(let seed=1;seed<=100;seed++){
  const a=old.createMatch({seed,countdown:0}),b=P.createMatch({seed,countdown:0});old.step(a);P.step(b);
  assert(Math.hypot(b.puck.vx,b.puck.vy)<Math.hypot(a.puck.vx,a.puck.vy)*.87);
  assert.equal(Math.abs(b.puck.vy),650);
 }
});

test('Payment webhook also serves bot navigation; concurrent repeated commands reply once and grant nothing',async t=>{
 const calls=[],secret='synthetic_webhook_012_secret_24_chars';
 const app=createApp({port:0,dbPath:':memory:',logger:false,env:{BOT_TOKEN:BOT,PUBLIC_URL:'https://leura.example/',ENABLE_REAL_PAYMENTS:'true',PAYMENTS_OWNER_APPROVED:'true',TELEGRAM_WEBHOOK_SECRET:secret},telegramCall:async(token,method,payload)=>{assert.equal(token,BOT);calls.push({method,payload});await new Promise(r=>setTimeout(r,15));return true;}});
 await app.listen();t.after(()=>app.close());
 const update={update_id:100,message:{chat:{id:123,type:'private'},text:'/roulette'}};
 const send=(value=update,header=secret)=>fetch('http://127.0.0.1:'+app.address().port+'/api/telegram/webhook',{method:'POST',headers:{'Content-Type':'application/json','X-Telegram-Bot-Api-Secret-Token':header},body:JSON.stringify(value)});
 assert.equal((await send(update,'wrong')).status,403);assert.equal(calls.length,0);
 const replies=await Promise.all([send(),send()]);assert(replies.every(r=>r.status===200));assert.equal(calls.length,1);
 assert.equal(calls[0].method,'sendMessage');assert.equal(new URL(calls[0].payload.reply_markup.inline_keyboard[0][0].web_app.url).searchParams.get('leura'),'cases');
 assert.equal((await send()).status,200);assert.equal(calls.length,1);
 assert.equal((await send({...update,update_id:99,message:{...update.message,text:'/profile'}})).status,200);assert.equal(calls.length,2,'Out-of-order independent update is not discarded');
 assert.equal(app.store.db.prepare('SELECT COUNT(*) AS n FROM users').get().n,0);assert.equal(app.store.db.prepare('SELECT COUNT(*) AS n FROM invoices').get().n,0);
});

test('New cap holds for moving-paddle impacts in every direction and frame rate',()=>{
 for(const hz of [30,60,120,144])for(const side of ['blue','red'])for(const x of [140,320,500,680,860]){
  const m=P.createMatch({countdown:0,duration:20,goalLimit:99});m.serveNeeded=false;
  m.puck={x,y:side==='blue'?1050:550,vx:0,vy:side==='blue'?400:-400};
  P.input(m,side,{seq:1,x,y:side==='blue'?875:725});
  let collisions=0;
  for(let i=0;i<hz*4;i++){P.step(m,1/hz);collisions=m.impactSeq;assert(Math.hypot(m.puck.vx,m.puck.vy)<=1900+1e-7);assert(Number.isFinite(m.puck.x)&&Number.isFinite(m.puck.y));}
  assert(collisions>0);
 }
});
