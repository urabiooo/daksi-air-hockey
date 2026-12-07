'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const P=require('../public/js/physics');
const {createPracticeEngine}=require('../public/js/practice_socket');

test('excess shot speed decays continuously and a pass keeps its speed on open ice',()=>{
  for(const speed of [700,1320,1960]){
    const m=P.createMatch({countdown:0});
    m.serveNeeded=false;m.puck={x:270,y:870,vx:0,vy:-speed};
    for(let tick=0;tick<30;tick++)P.step(m);
    const excess=Math.max(0,speed-P.constants.puckCruiseSpeed);
    const expected=speed-excess*(1-Math.exp(-P.constants.shotDecayRate*.25));
    assert(Math.abs(-m.puck.vy-expected)<1e-7);
    assert.equal(m.puck.vx,0);
  }
});

test('a grazing stroke has less power and a different heading than a centred swing',()=>{
  function shoot(offset){
    const m=P.createMatch({countdown:0});m.serveNeeded=false;
    m.puck={x:m.blue.x+offset,y:m.blue.y-350,vx:0,vy:0};
    P.input(m,'blue',{seq:1,x:m.blue.x,y:m.blue.y-330});
    for(let tick=0;tick<40&&!m.impactSeq;tick++)P.step(m);
    assert(m.impactSeq);return m.puck;
  }
  const centred=shoot(0),edge=shoot(105);
  assert(-centred.vy>1800);assert.equal(centred.vx,0);
  assert(edge.vx>200&&edge.vy<0);
  assert(Math.hypot(edge.vx,edge.vy)<-centred.vy*.7);
});

test('power drill waits for a real hit, records a best, and serves another puck',()=>{
  const e=createPracticeEngine(P),dt=P.constants.fixedDt;
  e.startFrame(7,'drill-power');
  for(let i=0;i<450;i++)e.advanceFrame(dt);
  assert.equal(e.getSnapshot().drill.attempts,0);
  let seq=0;
  for(const [i,speed] of [2600,330].entries()){
    const start=e.getSnapshot().blue;
    for(let n=1;n<=160&&e.getSnapshot().drill.attempts===i;n++){
      e.input(++seq,start.x,start.y-Math.min(300,n*speed*dt));e.advanceFrame(dt);
    }
    const d=e.getSnapshot().drill;
    assert.equal(d.attempts,i+1);assert(d.bestPower>=90&&d.bestPower<=100);
    if(i)assert(d.lastPower<35);
    for(let n=0;n<125;n++)e.advanceFrame(dt);
    assert.equal(e.getSnapshot().drill.attempts,i+1);
    assert.equal(e.getSnapshot().puck.vy,0);
  }
  assert.equal(e.startFrame(8,'drill-power').snapshot.drill.bestPower,0);
});
