'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const physics=require('../public/js/physics');
const {createPracticeEngine}=require('../public/js/practice_socket');
test('Sniper: 10 moving targets, no reward, no automatic goals, immutable snapshots',()=>{
 const game=createPracticeEngine(physics);
 const initial=game.startFrame(13,'drill-sniper').snapshot;
 assert.equal(initial.drill.target.x,500);
 assert.notEqual(game.advanceFrame(.1).snapshot.drill.target.x,initial.drill.target.x);
 for(let i=1;i<499;i++)assert.equal(game.advanceFrame(.1).result,undefined);
 const end=game.advanceFrame(.1);
 assert.deepEqual(end.result,{type:'target-result',rounds:'0000000000',hits:0,best:0,delta:0});
 assert.equal(end.snapshot.phase,'ended');
 assert.deepEqual(game.advanceFrame(.1).result,end.result);
 assert.equal(game.startFrame(14,'normal').snapshot.drill,undefined);
});
test('Sniper: controlled straight shots count, reset and restart at 30, 60 and 120 fps',()=>{
 for(const fps of [30,60,120]){
  const game=createPracticeEngine(physics);
  let frame=game.startFrame(14,'drill-sniper'),next=0;
  for(let i=0;i<fps*51&&!frame.result;i++){
   if(frame.snapshot.drill.attempts===next)assert(game.input(++next,500,1030));
   frame=game.advanceFrame(1/fps);
  }
  assert.equal(next,10);
  assert.equal(frame.result.rounds,'1100010001');
  assert.equal(frame.result.hits,4);assert.equal(frame.result.best,2);
  assert.equal(game.startFrame(1,'drill-sniper').snapshot.drill.attempts,0);
 }
});
