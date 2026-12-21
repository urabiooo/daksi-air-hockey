'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{PGlite}=require('@electric-sql/pglite');
const {poolFor}=require('./helpers/pglite'),{createPostgresStore}=require('../server/postgres-store'),{createStore,BOXES,CATALOG}=require('../server/store');
const Season=require('../server/season-control'),{FriendRooms}=require('../server/friend-rooms'),P=require('../public/js/physics'),Bots=require('../server/match-bots'),{createApp}=require('../server');
for(const engine of ['sqlite','postgres'])test(engine+' season changes affect offers and real draws, with replay and concurrent saves',async()=>{
 const store=engine==='sqlite'?createStore(':memory:'):await createPostgresStore({pool:poolFor(new PGlite()),exclusive:false});
 try{await store.createUser({id:'owner',telegramId:'101',name:'Капитан'});
  const config=Season.fresh();config.freeCosmetics=false;config.customBoxes=[{id:'custom-00190119',name:'Подарок капитана',model:'winter'}];config.weights['custom-00190119']=[{item_id:'trail-snow',weight:1}];config.weights.winter=[{item_id:'arena-solstice',weight:1}];config.prices['paddle-ribbon']=12;
  const first=await Season.save(store,'owner',config,CATALOG,BOXES);
  const custom=await store.openBox('owner','custom-00190119','custom-box-019');assert.equal(custom.item.id,'trail-snow');assert.equal(custom.spent,0);
  const current=await store.user('owner');current.stats.cases={winter:2};
  await store.db.prepare('UPDATE users SET stats=? WHERE id=?').run(JSON.stringify(current.stats),'owner');
  const receipt=await store.openBox('owner','winter','open-0019',true);assert.equal(receipt.item.id,'arena-solstice');assert.equal(receipt.spent,0);
  const equip=await store.equip('owner',receipt.item.id,'equip-019');assert.equal(equip.user.equipped.arena,'arena-solstice');
  const other=await store.openBox('owner','winter','open-0020',true);assert(other.duplicate);assert.equal(other.refund,Math.min(120,Math.floor(require('../server/club-economy').value(receipt.item)*.15)));assert.notEqual(receipt.id,other.id);
  const purchase=await store.purchase('owner','paddle-ribbon','buy-019a');assert.equal(purchase.spent,12);assert.equal(purchase.user.balance,588+other.refund);
  const updated={...first,cases:false,shop:false,buttons:[{label:'Витрина',route:'collection'}]};
  const saves=await Promise.allSettled([Season.save(store,'owner',updated,CATALOG,BOXES),Season.save(store,'owner',updated,CATALOG,BOXES)]);assert.equal(saves.filter(r=>r.status==='fulfilled').length,1);
  assert.equal((await store.openBox('owner','winter','open-0019',true)).id,receipt.id);
  await assert.rejects(async()=>store.openBox('owner','winter','open-0021'),/не найден/);
  await assert.rejects(async()=>store.purchase('owner','paddle-cobalt','buy-019b'),/закрыта/);
  assert.equal((await store.user('owner')).equipped.arena,'arena-solstice');assert.equal(Season.parse(await Season.read(store.db)).revision,2);
  assert.throws(()=>Season.clean({...first,buttons:[{label:'Нет',route:'javascript:'}]},CATALOG,BOXES));
  assert.throws(()=>Season.clean({...first,weights:{winter:[{item_id:'trail-snow',weight:0}]}},CATALOG,BOXES));
 }finally{await store.close();}
});
test('five digit party seats, ready checks and no silent start with strangers',()=>{
 const l=new FriendRooms(),u=x=>({id:'id'+x,name:'Игрок '+x,dev:false}),c=l.create([u(1).id],false,'friend_duo',u(1));assert.match(c,/^\d{5}$/);
 for(const i of [2,3,4]){l.join(c,u(i));l.join(c,u(i));}
 assert.equal(l.view(c,u(2)).members.length,4);assert.throws(()=>l.join(c,u(5)),/заняты/);assert.throws(()=>l.act(c,u(2),'start'),/капитан/);
 assert.throws(()=>l.act(c,u(1),'start'),/готовности/);for(const i of [2,3,4])l.act(c,u(i),'ready',true);
 l.act(c,u(4),'leave');assert.equal(l.view(c,u(1)).members.length,3);l.join(c,u(5));assert.throws(()=>l.act(c,u(1),'start'));
 l.act(c,u(5),'ready',true);assert(l.act(c,u(1),'start').started);assert(l.view(c,u(3)).started);assert(!JSON.stringify(l.view(c,u(3))).includes('id3'));
 assert.throws(()=>l.view(c,u(4)),/закрыта/);const q=l.create([u(1).id],false,'friend',u(1));l.act(q,u(1),'leave');assert.throws(()=>l.join(q,u(2)));l.get(c).expires=Date.now()-1;assert(!l.allowed(c,u(2).id));
});
test('owner controls are bound to permanent Telegram identity and survive a handle change',async()=>{
 const app=createApp({port:0,dbPath:':memory:',env:{ALLOW_DEV_AUTH:'true'},logger:false});
 try{const s=app.store;s.db.prepare('INSERT INTO meta VALUES(?,?)').run('season.owner.telegram','7019');
 const owner=s.createUser({id:'stable',telegramId:'7019',username:'renamed',name:'Капитан'}),other=s.createUser({id:'different',telegramId:'7020',username:'daksi_official',name:'Игрок'}),dev=s.createUser({id:'local',name:'daksi_official',dev:true});
 await app.listen();const base='http://127.0.0.1:'+app.address().port;
 for(const [u,expected] of [[dev,403],[other,403],[owner,200]]){
  const h={Authorization:'Bearer '+s.session(u.id),'Content-Type':'application/json'};
  const res=await fetch(base+'/api/admin/season',{headers:h});assert.equal(res.status,expected);
  const post=await fetch(base+'/api/admin/season',{method:'POST',headers:h,body:JSON.stringify({...Season.fresh(),background:'aurora'})});assert.equal(post.status,expected);
 }
 assert.equal((await(await fetch(base+'/api/shop')).json()).club.background,'aurora');
 }finally{await app.close();}
});
test('controlled strikes, predictable tap and beginner-to-expert progression',()=>{
 const c=P.constants;assert.equal(c.puckMaxSpeed,2800);assert.equal(c.malletMaxSpeed,2800);
 const trace=hz=>{const m=P.createMatch({countdown:0,seed:231,unlimited:true});m.serveNeeded=false;m.puck={x:500,y:1050,vx:0,vy:0};let speed=0;P.input(m,'blue',{seq:1,x:500,y:870});
 for(let i=0;i<hz*2;i++){P.step(m,1/hz,state=>{speed=Math.max(speed,Math.hypot(state.puck.vx,state.puck.vy));});}return [m.score.blue,m.score.red,m.puck.x,m.puck.y,speed];};
 const b=trace(30);for(const hz of [60,120,144]){const v=trace(hz);for(const [j,x] of v.entries())assert(Math.abs(x-b[j])<1e-5);}
 assert(b[4]>500&&b[4]<=c.puckMaxSpeed);assert((c.bottom-c.top)/c.puckCruiseSpeed>1);
 const low=Bots.profile('x','red',0),high=Bots.profile('x','red',1000000);assert.deepEqual(low.ai,require('../public/js/tactics').club);assert(low.ai.speed<high.ai.speed);assert(low.ai.reactionTicks>high.ai.reactionTicks);assert(low.ai.error>high.ai.error);assert.equal(low.is_bot,true);
});
