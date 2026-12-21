'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {CATALOG,BOXES,createStore}=require('../server/store');
const {createPostgresStore}=require('../server/postgres-store');
const {PGlite}=require('@electric-sql/pglite');
const {poolFor}=require('./helpers/pglite');
test('42 distinct glass arenas are both purchasable and obtainable from three free cases',()=>{
  const skins=CATALOG.filter(i=>i.glass),cases=BOXES.filter(b=>b.id.startsWith('glass-'));
  assert.equal(skins.length,42);assert.equal(skins.filter(i=>i.motion).length,42);
  assert.equal(cases.length,3);
  for(const b of cases){assert.ok(b.free);assert.equal(b.price,0);assert.ok(Math.abs(1-b.rewards.reduce((s,r)=>s+r.probability,0))<1e-12);}
  assert.deepEqual(cases.flatMap(b=>b.rewards.map(r=>r.item_id)).sort(),skins.map(i=>i.id).sort());
});
for(const engine of ['SQLite','Postgres'])test(engine+' glass loadout preserves legacy progress and retries a free box exactly once',async()=>{
  const db=engine==='SQLite'?createStore(':memory:'):await createPostgresStore({pool:poolFor(new PGlite()),exclusive:false});
  await require('./helpers/free-event.cjs')(db);
  try{
    const id='glass-test',skin='arena-glass-37';await db.createUser({id,name:'Север'});
    await db.db.prepare('UPDATE users SET rating=?,balance=? WHERE id=?').run(1374,327,id);
    const before=await db.user(id);
    await db.purchase(id,skin,randomUUID());await db.equip(id,skin,randomUUID());
    const key=randomUUID();const a=await db.openBox(id,'glass-heroes',key),b=await db.openBox(id,'glass-heroes',key);
    assert.equal(a.id,b.id);assert.equal(a.item.id,b.item.id);
    const after=await db.user(id);assert.equal(after.balance,before.balance);assert.equal(after.rating,before.rating);
    assert.deepEqual(after.equipped,{...before.equipped,arena:skin});assert(before.owned.every(i=>after.owned.includes(i)));
  }finally{await db.close();}
});
