'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const P=require('../public/js/physics');
const H=require('../public/js/highlights');
const C=require('../public/js/client_helpers');
const {malletRadius,puckRadius,postRadius}=P.constants;
function live(mode='ranked'){
 const m=P.createMatch({mode,countdown:0,seed:42});m.serveNeeded=false;
 H.attach(m,m.board,P.keys(m));return m;
}
function touch(m,key){
 const sign=key.startsWith('red')?1:-1;
 Object.assign(m.puck,{x:m[key].x,y:m[key].y+sign*(malletRadius+puckRadius+1),vx:0,vy:-sign*1400});
 P.step(m);
}
test('Every 2v2 slot gets its own contact and a wall clears the actor after a stream reconnect',()=>{
 const m=live('duo');
 for(const key of P.keys(m)){
  touch(m,key);
  const encode=C.snapshotEncoder(3),decode=C.snapshotDecoder();
  const send=()=>decode(JSON.parse(JSON.stringify(encode({...P.snapshot(m,key),activity:{players:[],limit_ms:10000}}))));
  const hit=send();
  assert.equal(hit.impact_slot,key);assert.equal(hit.slot,key);
  assert.equal(hit.contact,'paddle');
  Object.assign(m.puck,{x:m.board.left+puckRadius+1,y:m.board.height/2,vx:-1200,vy:0});
  P.step(m);const rail=send();
  assert.equal(rail.contact,'wall');assert.equal(rail.impact_slot,null);
  assert.equal(rail.impact_seq,hit.impact_seq+1);
 }
});
test('A save is the defensive contact on a shot aimed into the goal',()=>{
 const m=live();
 touch(m,'red');assert.equal(P.snapshot(m).contact,'paddle');
 touch(m,'blue');const save=P.snapshot(m,'red');
 assert.equal(save.contact,'save');assert.equal(save.impact_slot,'blue');
 assert.equal(m.observer.report().teams.blue.saves,1);
});
test('The post and the ricochet obstacle give distinct feedback',()=>{
 const m=live('ricochet'),b=m.board;
 Object.assign(m.puck,{x:b.goalLeft+10,y:b.top+puckRadius+postRadius+1,vx:0,vy:-1200});
 P.step(m);assert.equal(P.snapshot(m).contact,'post');
 const o=b.obstacles[0];
 Object.assign(m.puck,{x:o.x+o.r+puckRadius+1,y:o.y,vx:-900,vy:0});
 P.step(m);assert.equal(P.snapshot(m).contact,'bumper');
});
