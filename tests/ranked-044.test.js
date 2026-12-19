'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const P=require('../public/js/physics');
const Bots=require('../server/match-bots');
const V=require('../public/js/presentation');
const C=require('../public/js/client_helpers');
const Highlights=require('../public/js/highlights');
const wire=x=>JSON.parse(JSON.stringify(x));
const step=P.constants.fixedDt;

test('Restoring an in-flight bot swing from the wire agrees with the server across impacts and skipped frames',()=>{
 for(const mode of ['ranked','duo','ricochet_duo']){
  const m=P.createMatch({mode,seed:87,countdown:0,unlimited:true,noGoalLimit:true});
  const bots=Object.fromEntries(P.keys(m).slice(1).map(slot=>[slot,Bots.profile('round',slot,920)]));
  const think=Bots.controller(bots),encode=C.snapshotEncoder(3),decode=C.snapshotDecoder();
  const predictor=V.createPredictor();
  let collisions=0,steps=0;
  for(let i=0;i<115;i++){
   P.step(m,step,think);
   const full={...P.snapshot(m),bot_profiles:think.profiles,bot_state:think.checkpoint(),
    idle_ticks:[m.slowTicks,m.horizontalTicks],activity:{players:[],limit_ms:10000}};
   const frame=wire(encode(full));
   if(i%9===5)continue;
   const packet=decode(frame);
   if(m.phase==='countdown'){while(m.phase==='countdown')P.step(m,step,think);continue;}
   assert.equal(m.phase,'playing');
   const before=wire(packet),hits=m.impactSeq;
   const count=11+i%17;
   const command={tick:m.tick+4,x:250+(i*137)%540,y:m.board.height-220,seq:i+1};
   predictor.sample(packet,2*step,[command]);
   const projection=predictor.sample(packet,count*step,[command]);
   assert.deepEqual(packet,before);
   assert.deepEqual(projection.score,before.score);
   for(let j=0;j<count;j++){
    if(j===4)P.input(m,'blue',command);
    P.step(m,step,think);
   }
   if(m.phase==='countdown'){while(m.phase==='countdown')P.step(m,step,think);continue;}
   assert.equal(m.phase,'playing');
   if(m.impactSeq>hits)collisions++;
   assert.deepEqual(projection.puck,m.puck);
   for(const key of P.keys(m)){
    assert.equal(projection.paddles[key].x,m[key].x);
    assert.equal(projection.paddles[key].y,m[key].y);
   }
   steps++;
  }
  assert(collisions>0&&steps>40,mode);
 }
});

test('Time estimate tolerates slow pongs, remains bounded and resets on reconnect',()=>{
 const clock=V.createClock();
 clock.observeRtt(120);clock.observeRtt(1000);clock.observeRtt(Infinity);
 clock.accept(600,0);
 assert(Math.abs(clock.age(0,true)-(.12+step))<1e-8);
 assert.equal(clock.lead(),120);
 clock.reset();
 clock.accept(630,250);
 assert(clock.age(0,true)>=0);assert(clock.age(100000,true)<=.5);
 clock.reset(true);clock.accept(631,260);clock.age(260,true);
 assert.equal(clock.lead(),0);
});

test('A reversing swipe stays under control at 100–167 ms RTT with uneven updates',()=>{
 for(const lag of [6,10]){
  const m=P.createMatch({countdown:0});m.serveNeeded=false;
  const clock=V.createClock(),predictor=V.createPredictor(),view=V.createMatchPresentation();
  clock.observeRtt(lag*2*step*1000);
  const inbound=[],outbound=[];
  let snapshot,unacked=[],prev;
  for(let i=0;i<400;i++){
   const now=i*step*1000;
   while(outbound[0]?.due<=i)P.input(m,'blue',outbound.shift());
   if(i%4===0)inbound.push({due:i+lag+[0,2,1,7,0,2][i/4%6],packet:P.snapshot(m)});
   while(inbound[0]?.due<=i){
    snapshot=inbound.shift().packet;
    clock.accept(snapshot.tick,now);view.accept(snapshot,now);
    unacked=unacked.filter(x=>x.seq>snapshot.input_ack);
   }
   if(snapshot&&i%2===0){
    const age=clock.age(now,false);
    const command={x:500+215*Math.sin((i-lag)/16),y:1610,seq:i+1,tick:snapshot.tick+Math.max(0,Math.floor(age*120)-1)};
    unacked.push(command);outbound.push({...command,due:i+lag+(i%3)});
    const shown=view.sample(predictor.sample(snapshot,age,unacked),now,command);
    if(prev){
     assert(Math.abs(shown.blue.x-command.x)<3);
     assert(Math.abs(shown.blue.x-prev.x)<=2*step*P.constants.malletMaxSpeed+.001);
    }
    prev=shown.blue;
   }
   P.step(m,step);
  }
 }
});

test('Boost only affects hard swings. A confirmed finish retains the shot speed and bank count',()=>{
 const old=v=>1.35*v/(1+v/1500)+1.95*Math.max(0,v-1150)**2/(Math.max(0,v-1150)+360);
 for(const v of [0,350,800,1150])assert.equal(P.launchSpeed(v),old(v));
 assert(P.launchSpeed(1900)>old(1900)*1.05&&P.launchSpeed(1900)<old(1900)*1.1);
 const m=P.createMatch({countdown:0});
 const observer=Highlights.attach(m,m.board,P.keys(m));m.serveNeeded=false;
 Object.assign(m.puck,{x:610,y:1000,vx:0,vy:-2010});
 observer.contact(m.blue,0,0);observer.rail();
 m.puck.y=m.board.top-P.constants.puckRadius+1;
 P.step(m,step);
 const finish={side:'blue',banks:1,speed:2010,corner:true};
 assert.deepEqual(P.snapshot(m).last_goal,finish);assert.deepEqual(observer.report().finishes,[finish]);
 const decode=C.snapshotDecoder(),encode=C.snapshotEncoder(3);
 decode(wire(encode(P.snapshot(m))));
 for(let i=0;i<121;i++)P.step(m,step);
 assert.equal(decode(wire(encode({...P.snapshot(m),activity:{players:[],limit_ms:10000}}))).last_goal,undefined);
});
