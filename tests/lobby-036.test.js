'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {FriendRooms}=require('../server/friend-rooms');
const Art=require('../server/puck-art');
const {createStore}=require('../server/store');
const {createPostgresStore}=require('../server/postgres-store');
const {PGlite}=require('@electric-sql/pglite');
const {poolFor}=require('./helpers/pglite');
const decal={shape:'bolt',x:10,y:2,angle:15,size:32};
test('Decals are whitelisted, finite, contained and limited to three',()=>{
 const validate=xs=>Art.validate('puck-apex',xs);
 for(const change of [{x:40},{y:Infinity},{angle:181},{shape:'unknown'},{size:NaN},{size:47},{angle:'1'}])
  assert.throws(()=>validate([{...decal,...change}]));
 assert.throws(()=>validate(Array(4).fill(decal)));
 assert.deepEqual(validate([{...decal,extra:'ignored'}]),[decal]);
});
for(const dialect of ['sqlite','postgres'])test(dialect+' saves owned puck designs idempotently without changing rewards',async()=>{
 const store=dialect==='sqlite'?createStore(':memory:'):await createPostgresStore({pool:poolFor(new PGlite()),exclusive:false});
 try{
  const id='art-user-036',p='puck-apex';await store.createUser({id,dev:true});
  const before=await store.user(id);
  const save=async(p,x,key)=>store.savePuckArt(id,p,x,key);
  const result=await save(p,[decal],'save-art-user-036');
  assert.deepEqual(await save(p,[decal],'save-art-user-036'),{...result,duplicate_request:true});
  await assert.rejects(save(p,[],'save-art-user-036'));
  await assert.rejects(save('puck-dragon',[decal],'save-art-user-037'));
  const after=await store.user(id);
  assert.deepEqual(after.stats.puckArt[p],[decal]);
  for(const key of ['balance','rating','owned','equipped'])assert.deepEqual(after[key],before[key]);
  await save(p,[],'remove-art-user-036');
  assert.equal((await store.user(id)).stats.puckArt[p],undefined);
 }finally{await store.close();}
});
test('Captain swaps seats, readiness resets and the same room reopens after a match',()=>{
 const rooms=new FriendRooms(),users=[1,2,3,4].map(id=>({id,name:'Player'+id,dev:true,telegram_username:'secret',avatar_url:'private',hide_photo:true}));
 const [a,b]=users,code=rooms.create([a.id],true,'friend_duo',a);
 users.slice(1).forEach(u=>{rooms.join(code,u);rooms.act(code,u,'ready',true);});
 assert.throws(()=>rooms.configure(code,b,{mode:'friend_duo',partner:2}));
 assert.throws(()=>rooms.configure(code,a,{mode:'friend'}));
 const result=rooms.configure(code,a,{mode:'friend_duo',partner:3});
 assert.equal(result.members[2].name,'Player4');
 assert.equal(result.members.filter(m=>m.ready).length,1);
 assert.ok(!JSON.stringify(result).includes('secret')&&!JSON.stringify(result).includes('private'));
 assert.throws(()=>rooms.act(code,a,'start'));
 assert.equal(rooms.react(code,b,'fire').members[1].reaction,'fire');
 assert.throws(()=>rooms.react(code,b,'fire'));
 users.slice(1).forEach(u=>rooms.act(code,u,'ready',true));
 assert.equal(rooms.act(code,a,'start').started,true);
 assert.throws(()=>rooms.configure(code,a,{mode:'friend_duo',partner:1}));
 assert.equal(rooms.reopen(code,users.map(u=>u.id)),code);
 assert.equal(rooms.view(code,a).started,false);
 assert.equal(rooms.view(code,b).members[1].ready,false);
});
