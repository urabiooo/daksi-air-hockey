/* A read-only observer. Only the live kernel creates one, never the predictor.
   Store a rolling 3.2 s, plus up to four clips. No names, tokens or video. */
(function(root,build){
 const api=build();if(typeof module==='object'&&module.exports)module.exports=api;
 else root.LeuraHighlights=api;
})(globalThis,()=>{
 'use strict';
 function attach(m,field,slots){
  const shots={};
  const row=()=>({shots:0,onTarget:0,saves:0,peak:0});
  const teams={blue:row(),red:row()},goals={},finishes=[],clips={},turns={},recent=[],pending={};
  let shot=null,lastTouch=null,banks=0,topSave=0,topShot=0,bestBank=0,lastTick=-100;
  const team=slot=>slot.startsWith('blue')?'blue':'red';
  const aimed=(p,side)=>{
    if(Math.abs(p.vy)<1)return false;
    const time=((side==='blue'?field.top:field.bottom)-p.y)/p.vy;
    if(time<0)return false;
    const x=p.x+p.vx*time;
    return x>field.goalLeft+18&&x<field.goalRight-18;
  };
  function sample(force=false){
   if(shot&&!shot.candidate&&!force){
     const p=m.puck,flip=shot.side==='blue',y=flip?field.height-p.y:p.y;
     if(y>=field.height*.41&&y<=field.height*.61){
      const vx=flip?-p.vx:p.vx,vy=flip?-p.vy:p.vy;
      if(vy>=160&&Math.hypot(vx,vy)>=300)shot.candidate={map:m.map,x:Math.round(flip?field.width-p.x:p.x),y:Math.round(y),vx:Math.round(vx),vy:Math.round(vy)};
     }
   }
   if(!force&&m.tick-lastTick<6)return;
   const f=[m.tick,Math.round(m.puck.x),Math.round(m.puck.y)];
   for(const k of slots)f.push(Math.round(m[k].x),Math.round(m[k].y));
   if(lastTick===m.tick)recent.pop();
   lastTick=m.tick;recent.push(f);
   if(recent.length>65)recent.shift();
   for(const key in pending){
    if(m.tick>pending[key])delete pending[key];
    else if(clips[key].at(-1)?.[0]!==m.tick)clips[key].push(f);
   }
  }
  function capture(key,follow){
   turns[key]=m.goalSequence;clips[key]=recent.slice(follow?-40:-65);
   if(follow)pending[key]=m.tick+115;
  }
  function contact(mallet,beforeX,beforeY){
   const slot=slots.find(k=>m[k]===mallet);if(!slot)return;
   const side=team(slot),t=teams[side],p=m.puck;
   if(shot&&shot.side!==side&&aimed({x:p.x,y:p.y,vx:beforeX,vy:beforeY},shot.side)
      &&(side==='blue'?p.y>field.height*.65:p.y<field.height*.35)){
    t.saves++;teams[shot.side].onTarget++;m.lastSave=m.impactSeq;
    const incoming=Math.hypot(beforeX,beforeY);
    if(incoming>topSave){topSave=incoming;sample(true);capture('save',true);}
   }
   const repeat=lastTouch===slot&&shot&&m.tick-shot.start<10&&banks===0;
   lastTouch=slot;banks=0;
   const speed=Math.hypot(p.vx,p.vy);
   if((side==='blue'?-p.vy:p.vy)<100){shot=null;return;}
   if(!repeat)t.shots++;
   shot={side,start:m.tick,speed};
   t.peak=Math.max(t.peak,Math.round(speed));
   if(speed>topShot){topShot=speed;sample(true);capture('power',true);}
  }
  function goal(side){
   sample(true);capture('goal',false);
   const ownShot=shot?.side===side;
   // The line crossing is recorded before resetting the puck for the serve.
   m.lastGoal={side,banks:ownShot?banks:0,speed:ownShot?Math.round(shot.speed):0,
     corner:ownShot&&Math.abs(m.puck.x-field.width/2)>=field.goalWidth*.23};
   if(finishes.length<9)finishes.push(m.lastGoal);
   if(ownShot){
    if(shot.candidate&&lastTouch)shots[lastTouch]=shot.candidate;
    teams[side].onTarget++;
    if(banks>bestBank){bestBank=banks;capture('bank',false);}
   }
   m.scorer=lastTouch&&team(lastTouch)===side?lastTouch:null;
   if(m.scorer)goals[m.scorer]=(goals[m.scorer]||0)+1;
   shot=null;lastTouch=null;banks=0;recent.length=0;
   for(const k in pending)delete pending[k];
  }
  m.observer={shots,sample,contact,goal,rail(){if(shot)banks++;},
   report(){return {teams,goals,finishes,length:field.height};},
   replay(){return {slots,clips,turns,map:m.map};}};
  return m.observer;
 }
 return {attach};
});
