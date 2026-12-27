'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const P=require('../public/js/physics'),H=require('../public/js/highlights');
const {inputPacer}=require('../public/js/client_helpers');
function create(){
 const m=P.createMatch({seed:42,countdown:0});m.serveNeeded=false;
 H.attach(m,m.board,P.keys(m));return m;
}
function close(a,b){assert(Math.abs(a-b)<1e-6,a+' differs from '+b)}
test('At all four rails the unused substep time survives the bounce on both axes',()=>{
 for(const vertical of [false,true])for(const dir of [1,-1]){
  const m=create(),p=m.puck,axis=vertical?'y':'x',cross=vertical?'x':'y';
  const edge=m.board[vertical?(dir>0?'bottom':'top'):(dir>0?'right':'left')]-dir*P.constants.puckRadius;
  p[axis]=edge-dir*.4;p[cross]=vertical?211:912;
  p['v'+axis]=dir*740;p['v'+cross]=230;
  const t=.4/740,before=p[cross],dt=P.constants.fixedDt,retain=P.constants.wallRestitution;
  P.step(m);
  close(p[axis],edge-dir*(dt-t)*740*retain);close(p[cross],before+230*(t+(dt-t)*retain));
  close(p['v'+axis],-dir*740*retain);close(p['v'+cross],230*retain);
  assert.equal(m.impactSeq,1);
 }
});
test('Fast glancing collisions use the normal at first touch, including a graze between samples',()=>{
 for(const x of [70,125.99]){
  const m=create(),r=P.constants.puckRadius+P.constants.malletRadius;
  const y=-Math.sqrt(r*r-x*x),v=2740,t=.00035;
  Object.assign(m.puck,{x:m.blue.x+x,y:m.blue.y+y-t*v,vx:0,vy:v});
  P.step(m);
  const a=-(1+P.constants.malletRestitution)*v*y/r;
  close(m.puck.vx/m.puck.vy,(a*x/r)/(v+a*y/r));assert.equal(m.impactSeq,1);
  assert.equal(m.contactSlot,'blue');
 }
 const miss=create();
 Object.assign(miss.puck,{x:miss.blue.x+126.01,y:miss.blue.y-2,vx:0,vy:2700});
 P.step(miss);assert.equal(miss.impactSeq,0);
});
test('A queued target updates once without a new animation frame, cancels and cannot leak into a later serve',()=>{
 let timer=null,now=0,sent=[],target=0,id=0;
 const pace=inputPacer(()=>send(target), (fn,delay)=>{assert(!timer);timer={fn,delay};return ++id;},key=>{assert.equal(id,key);timer=null});
 function send(n,flush=false){target=n;if(pace.ready(now,flush))sent.push(n)}
 send(1);now=2;send(2);now=5;send(3);
 assert(timer.delay<=10);now=12;const fn=timer.fn;timer=null;fn();assert.deepEqual(sent,[1,3]);
 now=13;send(4);pace.clear();assert.equal(timer,null);
 now=15;send(5);send(6,true);assert.equal(timer,null);
 pace.reset();send(7);assert.deepEqual(sent,[1,3,6,7]);
});
test('Highlight frames keep rail, score and save cues and preserve a better earlier goal',()=>{
 const m=create(),o=m.observer;
 for(let i=1;i<=360;i++){m.tick=i;o.sample()}
 Object.assign(m.puck,{x:500,y:1330,vx:0,vy:-2540});o.contact(m.blue,0,20);
 m.tick=403;m.puck.x=99;o.rail();m.tick=421;m.puck.x=500;o.goal('blue');
 m.goalSequence++;m.tick=455;o.sample();m.tick=501;m.puck.vy=-1100;o.contact(m.blue,0,0);
 m.tick=542;o.goal('blue');m.goalSequence++;
 const rec=o.replay();assert.equal(rec.featured,0);assert.equal(rec.turns.goal,1);
 assert.equal(rec.marks.bank.tick,403);assert.equal(rec.marks.power.tick,360);
 assert.equal(rec.marks.goal.tick,542);assert(rec.clips.bank.some(row=>row[0]===403&&row[1]===99));
 assert(!rec.clips.star,'bank already contains this goal');
 m.tick=561;m.puck.vy=-1680;o.contact(m.blue,0,0);
 m.tick=611;m.puck.y=190;m.puck.vy=1600;o.contact(m.red,0,-1680);
 assert.deepEqual(o.replay().marks.save,{tick:611,speed:1680,banks:0});
 for(const frames of Object.values(rec.clips))for(let i=1;i<frames.length;i++)assert(frames[i][0]>frames[i-1][0]);
});
