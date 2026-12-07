'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const P=require('../public/js/physics');

function strike(speed,{fps=60,inputHz=60,mode='ranked',slot='blue'}={}){
  const m=P.createMatch({mode,countdown:0,seed:4,unlimited:true});
  const mallet=m[slot],sign=slot.startsWith('blue')?-1:1;
  const x=mallet.x,start=mallet.y;
  m.serveNeeded=false;
  m.puck={x,y:start+sign*350,vx:0,vy:0};
  let peak=0;
  for(let i=0;i<Math.ceil(fps*1.6);i++){
    P.step(m,1/fps,state=>{
      const t=state.tick/120;
      if(state.tick%(120/inputHz)===0)P.input(state,slot,{x,y:start+sign*Math.min(300,speed*t),seq:state.tick+1});
      if(state.impactSeq)peak=Math.max(peak,sign*state.puck.vy);
    });
    if(m.puck.y*sign>(start+sign*500)*sign)break;
  }
  return peak;
}
test('light pass, medium shot and full swing have distinct power across input and display rates',t=>{
  for(const inputHz of [30,60,120]){
    const speeds=[300,1000,2500].map(v=>strike(v,{inputHz}));
    assert(speeds[0]>160 && speeds[0]<550);
    assert(speeds[1]>speeds[0]+180);
    assert(speeds[2]>speeds[1]+160 && speeds[2]<=P.constants.puckMaxSpeed);
    for(const fps of [30,120,144]) assert.deepEqual([300,1000,2500].map(v=>strike(v,{fps,inputHz})),speeds);
    t.diagnostic(inputHz+' Hz inputs: '+speeds.map(Math.round).join(' / '));
  }
  for(const mode of ['ranked','duo'])for(const slot of P.keys(P.createMatch({mode}))){
    assert(strike(2500,{mode,slot})>strike(300,{mode,slot})+400);
  }
});
test('a stopped paddle rebounds an incoming puck without applying the earlier swing',()=>{
  const m=P.createMatch({countdown:0});m.serveNeeded=false;
  m.blue.strokeY=-2000;
  m.puck={x:m.blue.x,y:m.blue.y-P.constants.malletRadius-P.constants.puckRadius-.05,vx:0,vy:500};
  P.step(m);
  assert(Math.abs(m.puck.vy+500*P.constants.malletRestitution)<1e-6);
});
