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
    assert(speeds[1]<P.constants.puckCruiseSpeed);
    assert(speeds[2]>1800 && speeds[2]<=P.constants.puckMaxSpeed);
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

test('a withdrawing face cushions a catch on either side under the new return curve',()=>{
  for(const slot of ['red','blue']){
    const sign=slot==='blue'?1:-1;
    function receive(retreat){
      const m=P.createMatch({countdown:0});m.serveNeeded=false;
      const b=m[slot],r=P.constants.malletRadius+P.constants.puckRadius;
      const dt=P.constants.fixedDt/P.constants.substeps;
      // Travel in the direction of the arriving puck during its first contact.
      b.targetY=b.y+retreat*dt*sign;
      m.puck={x:b.x,y:b.y-(r+.15)*sign,vx:0,vy:1000*sign};
      P.step(m);
      assert(m.impactSeq>0);
      return -sign*m.puck.vy;
    }
    assert(Math.abs(receive(0)-630)<.01);
    const soft=receive(260);
    assert(soft>170&&soft<240);
  }
});
