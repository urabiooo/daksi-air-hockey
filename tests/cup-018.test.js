'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {PGlite} = require('@electric-sql/pglite');
const {poolFor} = require('./helpers/pglite');
const {createStore} = require('../server/store');
const {createPostgresStore} = require('../server/postgres-store');
const Cup = require('../server/cup');

for (const backend of ['SQLite','PostgreSQL']) {
  test(backend + ' counts a completed human match once and awards a lasting podium after UTC rollover', async () => {
    const store = backend === 'SQLite' ? createStore(':memory:') :
      await createPostgresStore({pool:poolFor(new PGlite()),exclusive:false});
    try {
      for (const id of ['a','b','c','d']) await store.createUser({id,name:id.toUpperCase()});
      const result = {winner:'blue',reason:'goals',elapsed:75,score:{blue:5,red:3}};
      async function play(id, mode, outcome, left='a', right='b') {
        await store.beginMatch(id,left,right,{mode});
        return await store.finishMatch(id,outcome);
      }
      const first = await play('goal','ranked',result);
      assert.equal(first.players.blue.cupPoints,3);
      assert.equal((await store.finishMatch('goal',result)).duplicate,true);
      const draw = {...result,winner:'draw',reason:'timeout',elapsed:180,score:{blue:2,red:2}};
      await play('draw','ranked',draw,'b','c');
      await play('quit','ranked',{...result,reason:'afk',elapsed:10},'a','d');
      await play('casual','casual',result,'a','d');
      await play('friends','friend',result,'a','d');
      const u = await store.user('a');
      const current = await store.cup(u);
      assert.equal(current.own.points,3);
      assert.equal(current.podium.length,3);
      assert.equal(current.awards.length,0);
      assert.deepEqual((await store.cup({...u,dev:true})).podium,[]);
      const following = await store.cup(u,current.endsAt);
      assert.equal(following.own,null);
      assert.deepEqual(following.awards,[{month:current.id,place:1,title:'Золото',points:3}]);
      assert.deepEqual((await store.cup(u,current.endsAt+65*86400000)).awards,following.awards);
      assert.equal((await store.user('a')).rating,u.rating);
    } finally { await store.close(); }
  });
}
test('cup filters bots, repeated opponents, voids and uses a UTC month boundary',() => {
  const m={mode:'duo',reason:'timeout',at:Date.UTC(2026,11,31,23,59,59),draw:true};
  const make=record=>({record:{...m,...record},stats:{}});
  const u={id:'a',name:'A',stats:{},dev:false};
  assert.equal(Cup.season(m.at).endsAt,Date.UTC(2027,0,1));
  for(const [change,bot] of [[{},true],[{ratingRule:'repeated_pair'},false],[{void:true},false],[{mode:'casual_duo'},false]])assert.equal(Cup.entry(u,make(change),bot),null);
  assert.equal(JSON.parse(Cup.entry(u,make({}),false)[1]).points,1);
});
