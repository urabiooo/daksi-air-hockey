'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const P=require('../server/physics');
const {createPracticeEngine}=require('../public/js/practice_socket');
test('a puck at rest by a paddle stays under control for five seconds on both halves',()=>{
  for(const slot of ['blue','red'])for(const seed of [1,19,207]){
    const m=P.createMatch({countdown:0,seed});m.serveNeeded=false;
    const b=m[slot],y=b.y+(slot==='blue'?-1:1)*(P.constants.malletRadius+P.constants.puckRadius+4);
    m.puck={x:b.x,y,vx:0,vy:0};
    for(let i=0;i<600;i++)P.step(m);
    assert.deepEqual(m.puck,{x:b.x,y,vx:0,vy:0});
    assert.equal(m.seed,seed);
  }
});
test('straight rails preserve the incident angle and retain 84% of speed',()=>{
  for(const direction of [-1,1]){
    const m=P.createMatch({countdown:0});m.serveNeeded=false;
    m.puck={x:(direction>0?m.board.right-P.constants.puckRadius-.1:m.board.left+P.constants.puckRadius+.1),y:1200,vx:600*direction,vy:400};
    P.step(m);
    assert.equal(m.puck.vx,-504*direction);assert.equal(m.puck.vy,336);
  }
});
for(const inputHz of [30,60,120])test('controlled receive, backswing and finish with '+inputHz+' Hz input',()=>{
  const e=createPracticeEngine(P);let s=e.startFrame(1,'drill-receive').snapshot;
  const {x,y}=s.blue;
  let caught=false, speed;
  for(let i=1;i<=490;i++){
    const t=i/120;
    if(i%(120/inputHz)===0){
      if(t>=.4 && t<.61)e.input(i,x,y+(t-.4)*240);
      else if(t>=.61 && t<.86)e.input(i,x,y+150);
      else if(t>=.86 && t<1.1)e.input(i,x,1100);
    }
    s=e.advanceFrame(1/120).snapshot;
    if(s.drill.controlled && !caught){speed=Math.hypot(s.puck.vx,s.puck.vy);caught=true;}
    if(s.drill.attempts)break;
  }
  assert(caught);assert(speed<220);assert.equal(s.drill.hits,1);assert.equal(s.drill.attempts,1);
  assert.equal(s.drill.controlled,false);
});
