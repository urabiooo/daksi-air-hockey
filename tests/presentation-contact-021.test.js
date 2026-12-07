'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const P=require('../public/js/physics');
const {createMatchPresentation}=require('../public/js/presentation');

function fixture(){
  const match=P.createMatch({id:'contact',mode:'duo',countdown:0});
  const snapshot=P.snapshot(match,'blue2');
  snapshot.phase='playing';snapshot.puck={x:400,y:330,vx:0,vy:0};
  return snapshot;
}
test('Remote contact correction is bounded at 30, 60 and 120 Hz and never holds the local 2v2 mallet',()=>{
  for(const fps of [30,60,120]){
    const view=createMatchPresentation(),a=fixture();
    view.accept(a,0);view.sample(a,0);
    const b={...a,tick:a.tick+18,puck:{...a.puck,x:755},paddles:{...a.paddles,blue2:{...a.paddles.blue2,x:675}}};
    let previous=a;const frame=1000/fps;
    for(let at=frame;at<=100;at+=frame){previous=view.sample(a,at);}
    const now=100+frame;
    view.accept(b,now);let out=view.sample(b,now);
    assert.equal(out.paddles.blue2.x,675);
    assert(Math.hypot(out.puck.x-previous.puck.x,out.puck.y-previous.puck.y)<=P.constants.puckMaxSpeed*(now-(Math.floor(100/frame)*frame))/1000*1.85+1e-4);
    for(let i=1;i<50;i++)out=view.sample(b,now+i*frame);
    assert.equal(out.puck.x,b.puck.x);
    assert.deepEqual(b.puck,{...a.puck,x:755});
  }
});
test('Countdown, a new match and an explicit reconnection reset visual positions immediately',()=>{
  const view=createMatchPresentation(),a=fixture();view.accept(a,0);view.sample(a,0);
  const after={...a,phase:'countdown',puck:{...a.puck,x:500,y:800}};
  view.accept(after,12);assert.equal(view.sample(after,12),after);
  const next={...a,puck:{...a.puck,x:750}};view.accept(next,22);assert.equal(view.sample(next,22).puck.x,750);
  const other={...a,match_id:'other'};view.accept(other,40);assert.equal(view.sample(other,40).puck.x,400);
  view.reset();view.accept(next,56);assert.equal(view.sample(next,56).puck.x,750);
});
test('A normal wall bounce follows its prescribed coordinates without display smoothing',()=>{
  const view=createMatchPresentation(),a=fixture();let t=0;
  for(const x of [790,805,820,807,793]){
    const s={...a,tick:t,puck:{...a.puck,x}};view.accept(s,t);assert.equal(view.sample(s,t).puck.x,x);t+=17;
  }
});
test('A stretched remote update cannot pull the opposing mallet through the visible puck',()=>{
  const view=createMatchPresentation(),a=fixture();
  a.puck={...a.puck,x:470,y:240};a.paddles.red={...a.paddles.red,x:260,y:240};
  view.accept(a,0);view.sample(a,0);
  const late={...a,tick:20,paddles:{...a.paddles,red:{...a.paddles.red,x:705}}};
  let now=15;
  for(;now<150;now+=15)view.sample(a,now);
  view.accept(late,now);
  for(let i=0;i<8;i++,now+=15){
    const shown=view.sample(late,now),red=shown.paddles.red;
    assert(red.x<=shown.puck.x-P.constants.puckRadius-P.constants.malletRadius+.001);
    assert(red.y>=late.board.top+P.constants.malletRadius);
  }
});

test('Distant remote mallets interpolate real packets, while a close approach uses the live pose',()=>{
  for(const near of [false,true]){
    const view=createMatchPresentation(),a=fixture();
    a.paddles.red={...a.paddles.red,x:300,y:180};
    a.puck={...a.puck,x:300,y:near?320:700};
    const b={...a,tick:a.tick+4,paddles:{...a.paddles,red:{...a.paddles.red,x:312}}};
    const span=4000/P.constants.tickRate;
    view.accept(a,0);view.sample(a,0);view.accept(b,span);
    assert.equal(view.sample(b,span).paddles.red.x,near?312:300);
    assert.equal(view.sample(b,span*1.5).paddles.red.x,near?312:306);
    assert.equal(view.sample(b,span*2).paddles.red.x,312);
  }
});
