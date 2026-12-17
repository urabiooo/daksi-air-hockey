'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createApp}=require('../server/index');

async function launch(t){
 const app=createApp({host:'127.0.0.1',port:0,dbPath:':memory:',env:{},logger:false});
 await app.listen();t.after(()=>app.close());
 const base='http://127.0.0.1:'+app.address().port;
 async function api(route,token,body,key){
  const headers={...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),...(key?{'Idempotency-Key':key}:{})};
  const response=await fetch(base+route,{method:body===undefined?'GET':'POST',headers,...(body===undefined?{}:{body:JSON.stringify(body)})});
  return {status:response.status,data:await response.json()};
 }
 async function dev(name){const result=await api('/api/dev/session',null,{name});assert.equal(result.status,200);return result.data;}
 return {app,api,dev};
}
const runs=n=>Array.from({length:3},(_,i)=>i<n?[[0,590,1600]]:[]);
const shot={map:'classic',x:500,y:900,vx:120,vy:980};

test('shot challenges are shareable, isolated by environment, and keep each player best result',async t=>{
 const {app,api,dev}=await launch(t);
 const creator=await dev('Challenge creator'),player=await dev('Challenge player');
 app.store.beginMatch('real',creator.user.id,player.user.id);
 app.store.finishMatch('real',{winner:'blue',score:{blue:5,red:2},reason:'goals',elapsed:90,shots:{blue:shot}});
 assert.equal((await api('/api/challenges',player.token,{match_id:'real'},'challenge_not_yours')).status,404);
 assert.equal((await api('/api/challenges',creator.token,{shot},'challenge_forgery')).status,400);
 const created=await api('/api/challenges',creator.token,{match_id:"real"},'challenge_create_once');
 assert.equal(created.status,201);
 assert.match(created.data.id,/^[a-f0-9]{32}$/);
 assert.match(created.data.link,/start=challenge_[a-f0-9]{32}$/);
 assert.equal(created.data.challenge.creator_name,'Challenge creator');
 assert.deepEqual(created.data.challenge.shot,shot);
 const duplicate=await api('/api/challenges',creator.token,{match_id:"real"},'challenge_create_once');
 assert.equal(duplicate.status,201);assert.equal(duplicate.data.duplicate_request,true);assert.equal(duplicate.data.id,created.data.id);
 let view=await api('/api/challenges/'+created.data.id,player.token);
 assert.equal(view.status,200);assert.equal(view.data.results.length,0);
 assert.equal((await api('/api/challenges/'+created.data.id+'/result',player.token,{saves:3},'fake_saves')).status,400);
 assert.equal((await api('/api/challenges/'+created.data.id+'/result',player.token,{runs:[[[0,0,0],[0,2,2]],[],[]]},'duplicate_tick')).status,400);
 const first=await api('/api/challenges/'+created.data.id+'/result',player.token,{runs:runs(1)},'challenge_result_one');
 assert.equal(first.status,200);assert.equal(first.data.personal_best,1);
 const better=await api('/api/challenges/'+created.data.id+'/result',player.token,{runs:runs(3)},'challenge_result_three');
 assert.equal(better.status,200);assert.equal(better.data.personal_best,3);
 const lower=await api('/api/challenges/'+created.data.id+'/result',player.token,{runs:runs(2)},'challenge_result_two');
 assert.equal(lower.status,200);assert.equal(lower.data.personal_best,3);
 view=await api('/api/challenges/'+created.data.id,creator.token);
 assert.equal(view.data.results.length,1);assert.equal(view.data.results[0].saves,3);assert.equal(view.data.results[0].name,'Challenge player');
 assert.equal((await api('/api/challenges/'+created.data.id+'/result',player.token,{saves:4},'challenge_invalid_score')).status,400);
 assert.equal((await api('/api/challenges',creator.token,{shot:{...shot,vy:-980}},'challenge_invalid_shot')).status,400);
 const real=app.store.createUser({id:'challenge_real_fixture',name:'Real player',dev:false});
 const realToken=app.store.session(real.id);
 assert.equal((await api('/api/challenges/'+created.data.id,realToken)).status,404);
 const storageKey='shot_challenge:'+created.data.id;
 const record=JSON.parse(app.store.db.prepare('SELECT value FROM meta WHERE key=?').get(storageKey).value);
 record.expires_at=Date.now()-1;
 app.store.db.prepare('UPDATE meta SET value=? WHERE key=?').run(JSON.stringify(record),storageKey);
 assert.equal((await api('/api/challenges/'+created.data.id,creator.token)).status,410);
});

test('shot challenge storage rejects invalid geometry and speed',async()=>{
 const {createStore}=require('../server/store'),store=createStore(':memory:');
 try{
  store.createUser({id:'challenge-owner',name:'Owner',dev:true});
  assert.throws(()=>store.createChallenge('challenge-owner',{...shot,map:'unknown'},'challenge_bad_map'),e=>e.status===400);
  assert.throws(()=>store.createChallenge('challenge-owner',{...shot,vx:0,vy:999999},'challenge_bad_speed'),e=>e.status===400);
 }finally{store.close();}
});
