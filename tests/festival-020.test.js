'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const {poolFor}=require('./helpers/pglite');
const {createStore,CATALOG,BOXES}=require('../server/store');
const {createPostgresStore}=require('../server/postgres-store');
const Pucks=require('../public/js/pucks');
const Physics=require('../public/js/physics');
const Presentation=require('../public/js/presentation');

test('Sixteen different puck faces, exact case odds and a stable alternating match puck',()=>{
  assert.equal(new Set(Pucks.items.map(i=>i.face)).size,16);
  assert.equal(Pucks.find(Pucks.starter).price,0);
  const offered=new Set();
  for(const id of ['faces','pitlane']){
    const box=BOXES.find(b=>b.id===id);
    assert.equal(box.free,true);assert.equal(box.price,0);assert.equal(box.rewards.length,8);
    assert.equal(box.rewards.reduce((n,r)=>n+Math.round(100*r.probability),0),100);
    for(const r of box.rewards){assert.ok(Pucks.find(r.item_id));offered.add(r.item_id);}
  }
  assert.equal(offered.size,15);assert(!offered.has(Pucks.starter));
  assert.deepEqual(Pucks.matchFaces({blue:{puck:'puck-pop'},red:{puck:'puck-fox'},blue2:{puck:'puck-pop'},red2:{is_bot:true,puck:'puck-globe'}}),['puck-pop','puck-fox']);
  assert.deepEqual(Pucks.matchFaces({blue:{puck:'invalid'}}),[Pucks.starter]);
  assert.equal(CATALOG.filter(i=>i.type==='puck'&&!i.leagueOnly).length,16);
});
for(const engine of ['sqlite','postgres'])test(engine+' old account preserves balance, RP, cosmetics and once-only puck receipts',async()=>{
  const store=engine==='sqlite'?createStore(':memory:'):await createPostgresStore({pool:poolFor(new PGlite()),exclusive:false});
  await require('./helpers/free-event.cjs')(store);
  try{
    const id='original';
    await store.createUser({id,name:'Север',telegramId:'123'});
    const old={paddle:'paddle-ion',trail:'trail-clean',arena:'arena-graphite',surround:'surround-gala'};
    await store.db.prepare('UPDATE users SET owned=?,equipped=?,rating=?,balance=? WHERE id=?').run(JSON.stringify(Object.values(old)),JSON.stringify(old),1278,650,id);
    const profile=await store.user(id);
    assert.equal(profile.rating,1278);assert.equal(profile.balance,650);
    assert.deepEqual(profile.equipped,{...old,puck:Pucks.starter});
    assert(profile.inventory.includes('surround-gala'));assert(profile.inventory.includes(Pucks.starter));
    for(let i=0;i<2;i++)await store.purchase(id,'puck-fox','festival-buy');
    await store.equip(id,'puck-fox','festival-equip');
    const a=await store.openBox(id,'faces','festival-open-a');
    const replay=await store.openBox(id,'faces','festival-open-a');
    const b=await store.openBox(id,'faces','festival-open-b');
    assert.equal(a.id,replay.id);assert.notEqual(a.id,b.id);
    const result=await store.user(id);
    assert.equal(result.equipped.puck,'puck-fox');assert.equal(result.equipped.surround,'surround-gala');
    assert.equal(result.rating,1278);assert.equal(result.balance,650);
  }finally{await store.close();}
});
test('Packet gap uses the same collision kernel and authoritative score while local input is revised',()=>{
  const m=Physics.createMatch({id:'lag',countdown:0});m.serveNeeded=false;
  m.puck={x:350,y:750,vx:700,vy:320};const snap=Physics.snapshot(m,'blue');
  const presenter=Presentation.createPredictor();
  for(const ticks of [4,12,23,31,38]){
    while(m.tick<ticks)Physics.step(m,1/120);
    const visible=presenter.sample(snap,ticks/120,[]);
    assert(Math.abs(visible.puck.x-m.puck.x)<1e-6);assert(Math.abs(visible.puck.y-m.puck.y)<1e-6);
    assert.deepEqual(visible.score,snap.score);
  }
  const command=[{x:370,y:1110,tick:6}];
  assert.deepEqual(presenter.sample(snap,32/120,command),Presentation.predict(snap,null,32/120,command));
  assert.deepEqual(presenter.sample(snap,5,command),presenter.sample(snap,Presentation.maxPredictionSeconds,command));
});
