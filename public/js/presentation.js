/* All visible bodies advance on the same clock through the same collision kernel.
 * Prediction never awards goals, ratings or inventory; authoritative packets do. */
(function(root,factory){const P=typeof module==='object'&&module.exports?require('./physics'):root.LeuraPhysics;const api=factory(P,()=>typeof module==='object'&&module.exports?require('./tactics'):root.LeuraTactics);if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.LeuraPresentation=api;})(typeof window!=='undefined'?window:globalThis,(P,tactics)=>{
 // Display can bridge short stalls. The server still owns scores, restarts and the result.
 const rate = P.constants.tickRate;
 const maxLeadTicks = Math.round(.325 * rate);
 function hydrate(snapshot) {
   const m = P.createMatch({id:snapshot.match_id, mode:snapshot.mode, map:snapshot.map, countdown:0, unlimited:true, noGoalLimit:true});
   m.goalSequence=snapshot.score.blue+snapshot.score.red;
   [m.slowTicks,m.horizontalTicks]=snapshot.idle_ticks||[0,0];
   m.serveNeeded=false; m.presentation=true; m.tick=snapshot.tick || 0;
   m.puck={...snapshot.puck}; m.score={...snapshot.score}; m.elapsed=snapshot.elapsed || 0;
   for (const key of P.keys(m)) {
     const p=snapshot.paddles?.[key] || snapshot[key];
     if (p) m[key]={...m[key],...p,targetX:p.targetX ?? p.x,targetY:p.targetY ?? p.y,seq:p.seq || 0};
   }
   return m;
 }
 function createPredictor() {
   let base=null, model=null, applied=[], bots=null;
   function sample(snapshot, age, inputs=[]) {
     if (!snapshot || snapshot.phase!=='playing') {base=null;model=null;applied=[];return snapshot;}
     const target=(snapshot.tick||0)+Math.min(maxLeadTicks+(snapshot.bot_profiles?21:0),Math.max(0,Math.floor((Number.isFinite(age)?age:0)*rate+1e-7)));
     // Late local input can precede a previously drawn tick. Rebuild only when that history changed.
     let invalid=base!==snapshot || !model || target<model.tick;
     if (!invalid) {
       for (let i=0;i<applied.length;i++) {
         const a=applied[i], b=inputs[i];
         if (!b || a.tick!==b.tick || a.x!==b.x || a.y!==b.y) {invalid=true;break;}
       }
       if (inputs[applied.length]?.tick<model.tick) invalid=true;
     }
     if (invalid) {
       base=snapshot;model=hydrate(snapshot);applied=[];
       bots=snapshot.bot_profiles&&snapshot.bot_state
         ?tactics().teamController(P,snapshot.bot_profiles,snapshot.bot_state):null;
     }
     const slot=snapshot.slot || snapshot.side || 'blue';
     function replay(state) {
       while (applied.length<inputs.length && inputs[applied.length].tick<=state.tick) {
         const next=inputs[applied.length];P.input(state,slot,{x:next.x,y:next.y,seq:state[slot].seq+1});applied.push(next);
       }
     }
     function predictTick(state){
       replay(state);
       if(state.phase==='playing')bots(state);
     }
     // The physics kernel limits one host-time step to 100 ms. Advance bounded batches on the fixed clock.
     while (model.tick<target) {
       const count=Math.min(12,target-model.tick);
       P.step(model,count/rate,bots ? predictTick : inputs.length>applied.length ? replay : undefined);
     }
     // Detach only the bodies. Score, time, cosmetics and effects always
     // come from the authoritative packet, never the projected model.
     const paddles={};
     for(const key of P.keys(model))paddles[key]={...model[key]};
     const pose=({x,y,vx,vy})=>({x,y,vx,vy});
     return {...snapshot,puck:{...model.puck},blue:pose(model.blue),red:pose(model.red),paddles};
   }
   return {sample};
 }
 // Recover a missed collision along the server's recorded path. A player can
 // keep controlling their own mallet while the remote hit catches up.
 function createMatchPresentation() {
  let packets=[],lastArrival=null,gapFloor=null,replay=null,previous=null,stamp=null;
  function reset(){packets=[];lastArrival=null;gapFloor=null;replay=null;previous=null;stamp=null;}
  function accept(s,now){
   if(s.phase!=='playing'){reset();return;}
   const last=packets.at(-1);
   if(last && (last.match_id!==s.match_id || s.tick<last.tick)){reset();}
   if(lastArrival!==null && now-lastArrival>78)gapFloor=packets.at(-1)?.tick ?? null;
   lastArrival=now;
   if(packets.at(-1)?.tick===s.tick)packets[packets.length-1]=s;else packets.push(s);
   while(packets.length>36)packets.shift();
  }
  function mixBody(a,b,t){return {...b,x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t};}
  function capMotion(old,body,maxDistance){
   if(!old)return body;
   const distance=Math.hypot(body.x-old.x,body.y-old.y);
   return distance<=maxDistance||distance===0?body:mixBody(old,body,maxDistance/distance);
  }
  // Sweep the two drawn discs in relative coordinates. On a missed hit the
  // opponent's mallet can otherwise cross the puck while both catch up.
  function contactSafe(oldBody,body,oldOther,other){
   if(!oldBody||!oldOther||!other)return body;
   const r=P.constants.malletRadius+P.constants.puckRadius;
   const x=oldBody.x-oldOther.x,y=oldBody.y-oldOther.y;
   const endX=body.x-other.x,endY=body.y-other.y,dx=endX-x,dy=endY-y;
   const travel=dx*dx+dy*dy,approach=x*dx+y*dy;
   const fraction=travel?Math.max(0,Math.min(1,-approach/travel)):0;
   if((x+dx*fraction)**2+(y+dy*fraction)**2>=r*r-.001)return body;
   const start=x*x+y*y-r*r;
   const entry=start>=0&&travel?Math.max(0,(-approach-Math.sqrt(Math.max(0,approach*approach-travel*start)))/travel):0;
   let nx=x+entry*dx,ny=y+entry*dy;
   const length=Math.hypot(nx,ny);
   if(length){nx/=length;ny/=length;}else{nx=1;ny=0;}
   const intrusion=r-endX*nx-endY*ny;
   return intrusion>.001?{...body,x:body.x+nx*intrusion,y:body.y+ny*intrusion}:body;
  }
  function keepMalletInside(body,puck,field,team){
   const m=P.constants.malletRadius,r=m+P.constants.puckRadius;
   const left=field.left+m,right=field.right-m;
   const top=(team==='red'?field.top:field.height/2)+m,bottom=(team==='red'?field.height/2:field.bottom)-m;
   const x=Math.min(right,Math.max(left,body.x)),y=Math.min(bottom,Math.max(top,body.y));
   if(x===body.x&&y===body.y)return body;
   if(Math.hypot(x-puck.x,y-puck.y)>=r)return {...body,x,y};
   // The rail clips the separation plane. The nearest legal point is at its
   // intersection with the contact circle or at a valid corner of the box.
   const candidates=[[left,top],[right,top],[left,bottom],[right,bottom]];
   for(const xx of [left,right]){
    const d=r*r-(xx-puck.x)**2;if(d>=0)candidates.push([xx,puck.y+Math.sqrt(d)],[xx,puck.y-Math.sqrt(d)]);
   }
   for(const yy of [top,bottom]){
    const d=r*r-(yy-puck.y)**2;if(d>=0)candidates.push([puck.x+Math.sqrt(d),yy],[puck.x-Math.sqrt(d),yy]);
   }
   let best=null,distance=Infinity;
   for(const [xx,yy] of candidates){
    if(xx<left||xx>right||yy<top||yy>bottom||Math.hypot(xx-puck.x,yy-puck.y)<r-.001)continue;
    const d=Math.hypot(xx-body.x,yy-body.y);if(d<distance){distance=d;best={...body,x:xx,y:yy};}
   }
   return best||{...body,x,y};
  }
  function insideRink(puck,f){
   const r=P.constants.puckRadius;
   if(puck.x<f.left+r||puck.x>f.right-r)return false;
   if((puck.x<=f.goalLeft||puck.x>=f.goalRight)&&(puck.y<f.top+r||puck.y>f.bottom-r))return false;
   for(const x of [f.goalLeft,f.goalRight])for(const y of [f.top,f.bottom])if(Math.hypot(puck.x-x,puck.y-y)<r+f.post-.01)return false;
   return (f.obstacles||[]).every(o=>Math.hypot(puck.x-o.x,puck.y-o.y)>=r+o.r-.01);
  }
  function sample(live,now,intent){
   if(live.phase!=='playing'||!packets.length)return live;
   const dt=stamp===null?0:(now-stamp)/1000;
   if(!previous||dt<=0||dt>.24){previous=live;stamp=now;replay=null;gapFloor=null;return live;}
   const latest=packets.at(-1),slot=latest.slot||latest.side||'blue';
   const own=live.paddles?.[slot]||live[slot]||live[latest.side];
   if(gapFloor!==null && !replay){
    const missed=Math.hypot(previous.puck.x-live.puck.x,previous.puck.y-live.puck.y);
    if(missed>Math.max(P.constants.puckCruiseSpeed,Math.hypot(previous.puck.vx,previous.puck.vy))*dt+25 && own&&Math.abs(live.puck.y-own.y)>260){
     let best=null,bestDistance=Infinity;
     for(const packet of packets){if(packet.tick<gapFloor)continue;
      const d=Math.hypot(packet.puck.x-previous.puck.x,packet.puck.y-previous.puck.y);
      if(d<bestDistance){best=packet;bestDistance=d;}
     }
     if(best&&best.tick<latest.tick){
       const lag=(latest.tick-best.tick)/rate;
       // Discard recorded waiting time before a missed strike. Replaying a
       // stationary pre-contact segment increases the distance to the live puck.
       const strike=packets.find(packet=>packet.tick>=best.tick && packet.impact_seq>best.impact_seq);
       const start=strike&&Math.hypot(strike.puck.x-previous.puck.x,strike.puck.y-previous.puck.y)<P.constants.malletRadius+P.constants.puckRadius
         ? strike.tick : best.tick;
       replay={tick:start,at:now,speed:Math.min(3.2,Math.max(2,1+lag/.085))};
     }
    }
    gapFloor=null;
   }
   let target=live;
   if(replay){
    const tick=replay.tick+(now-replay.at)*rate*.001*replay.speed;
    const end=packets.findIndex(s=>s.tick>=tick);
    if(end<0||tick>=latest.tick-1||(own&&Math.abs(live.puck.y-own.y)<200)){replay=null;}
    else{
     const a=packets[Math.max(0,end-1)],b=packets[end],t=a===b?0:Math.max(0,Math.min(1,(tick-a.tick)/(b.tick-a.tick)));
     const pads={...live.paddles};
     for(const key of Object.keys(pads))if(key!==slot&&a.paddles?.[key]&&b.paddles?.[key])pads[key]=mixBody(a.paddles[key],b.paddles[key],t);
     target={...live,puck:mixBody(a.puck,b.puck,t),paddles:pads};
    }
   }
   // During ordinary play these allowances exceed the physical top speeds.
   // Only a discontinuity can activate the limiter. All positions converge.
   const pads={...target.paddles};
   for(const key of Object.keys(pads)){
    if(key===slot)continue;
    // Between packets a remote player's new input is unknown. Use two
    // authoritative samples away from the puck; retain joint hit prediction nearby.
    const a=packets.at(-2),b=latest;
    if(!replay&&!latest.bot_profiles?.[key]&&a&&a.paddles?.[key]&&b.paddles?.[key]&&b.tick>a.tick&&b.tick-a.tick<=8){
     const u=Math.min(1,Math.max(0,(now-lastArrival)*rate/1000/(b.tick-a.tick)));
     const recorded=mixBody(a.paddles[key],b.paddles[key],u);
     const distance=Math.min(Math.hypot(target.puck.x-pads[key].x,target.puck.y-pads[key].y),
                             Math.hypot(target.puck.x-recorded.x,target.puck.y-recorded.y));
     const weight=Math.max(0,Math.min(1,(distance-180)/160))*Math.max(0,1-Math.max(0,now-lastArrival-45)/40);
     pads[key]=mixBody(pads[key],recorded,weight);
    }
    pads[key]=capMotion(previous.paddles?.[key],pads[key],P.constants.malletMaxSpeed*dt*1.85);
   }
   // A delayed acknowledgement must not pull the local handle back down
   // the path of a swipe. In singles it moves independently until contact.
   // Preserve the shared simulation around the puck and for 2v2 collisions.
   const before=previous.paddles?.[slot];
   if(before&&intent&&live.size===2&&pads[slot]){
    const distance=Math.min(Math.hypot(before.x-previous.puck.x,before.y-previous.puck.y),
       Math.hypot(own.x-target.puck.x,own.y-target.puck.y));
    const weight=Math.max(0,Math.min(1,(distance-155)/100));
    const step=P.constants.malletMaxSpeed*dt;
    const goal=capMotion(before,{...own,x:intent.x,y:intent.y},step);
    pads[slot]=mixBody(own,goal,weight);
   }
   const travel=dt*Math.max(P.constants.puckCruiseSpeed,Math.hypot(target.puck.vx,target.puck.vy),Math.hypot(previous.puck.vx,previous.puck.vy));
   // Recover promptly after a lost contact while bounding the extra displacement per frame.
   const allowance=Math.min(25,travel*(replay?1.4:1.1));
   const limited=capMotion(previous.puck,target.puck,travel+allowance);
   let puck=contactSafe(previous.puck,limited,previous.paddles?.[slot],pads[slot]);
   if(puck!==limited&&live.board&&!insideRink(puck,live.board))puck=live.puck;
   for(const key of Object.keys(pads)){
    if(key===slot)continue;
    const safe=contactSafe(previous.paddles?.[key],pads[key],previous.puck,puck);
    if(safe!==pads[key])pads[key]=live.board?keepMalletInside(safe,puck,live.board,pads[key].team||key.replace('2','')):safe;
   }
   previous={...target,puck,paddles:pads,blue:pads.blue||target.blue,red:pads.red||target.red};stamp=now;
   return previous;
  }
  return {accept,sample,reset};
 }
 function predict(snapshot,target,age,unacknowledged=[]) {
   const inputs=target ? [{...target,tick:snapshot.tick||0},...unacknowledged] : unacknowledged;
   return createPredictor().sample(snapshot,age,inputs);
 }
 // Relate the authoritative fixed tick to a continuous local clock. Network
 // delivery time can vary by several frames even on an ordered socket.
 // At display time the last packet is already one network leg old.
 // A new input needs the other leg to reach the simulation. Date it on
 // that same future tick to avoid replaying a swing from scratch on each ack.
 function createClock() {
  const tickMs = 1000 / P.constants.tickRate;

  let offset = 0, samples = [], lastArrival = null, lastTick = null, shownTick = 0;
  let rtts=[],offsetLead=0,desired=0,leadAt=null;
  function observeRtt(ms){
   if(!Number.isFinite(ms)||ms<0||ms>2000)return;
   rtts.push(ms);if(rtts.length>6)rtts.shift();
   // A congested pong must never send the puck racing ahead.
   desired=Math.min(175,Math.min(...rtts));
  }
  function reset(connection=false) {
   if(connection){rtts=[];desired=0;}
   offsetLead=0;leadAt=null;
   samples = [];
   lastArrival = lastTick = null;
   shownTick = 0;
  }
  function accept(tick, arrival) {
   if (!Number.isFinite(tick) || !Number.isFinite(arrival)) return;
   if (lastTick !== null && tick < lastTick) return;
   const observed = arrival - tick * tickMs;
   if (lastArrival === null) {
    offset = observed;
    shownTick = tick;
   } else {
    // Use the least-delayed packet of the recent window as a reference.
    // Slewing by at most 8% of elapsed time avoids restarting a shot on each packet.
    samples = samples.filter(sample => arrival - sample.at < 2000);
    const best = samples.reduce((v, sample) => Math.min(v, sample.offset), observed);
    const allowed = Math.max(0, arrival - lastArrival) * .08;
    offset += Math.max(-allowed, Math.min(allowed, best - offset));
   }
   samples.push({at:arrival, offset:observed});
   lastArrival = arrival;
   lastTick = tick;
  }
  function age(now,onlyBots=false) {
   if (lastTick === null || !Number.isFinite(now)) return 0;
   // A single tick of input headroom keeps the local mallet responsive.
   const goal=Math.min(desired,onlyBots?175:82);
   const shift=leadAt===null?goal:Math.max(0,now-leadAt)*.08;
   offsetLead+=Math.max(-shift,Math.min(shift,goal-offsetLead));
   leadAt=Math.max(now,leadAt??now);
   const clockTick = (now + offsetLead - offset) / tickMs + 1;
   shownTick = Math.min(lastTick + maxLeadTicks + (onlyBots?Math.floor(offsetLead/tickMs):0), Math.max(lastTick, shownTick, clockTick));
   return (shownTick - lastTick) / P.constants.tickRate;
  }
  return {accept,age,reset,observeRtt,lead:()=>offsetLead};
 }
 return {predict,createClock,createPredictor,createMatchPresentation,maxPredictionSeconds:maxLeadTicks/rate};
});
