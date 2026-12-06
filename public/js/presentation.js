/* All visible bodies advance on the same clock through the same collision kernel.
 * Prediction never awards goals, ratings or inventory; authoritative packets do. */
(function(root,factory){const P=typeof module==='object'&&module.exports?require('./physics'):root.LeuraPhysics;const api=factory(P);if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.LeuraPresentation=api;})(typeof window!=='undefined'?window:globalThis,P=>{
 // Display can bridge short stalls. The server still owns scores, restarts and the result.
 const rate = P.constants.tickRate;
 const maxLeadTicks = Math.round(.325 * rate);
 function hydrate(snapshot) {
   const m = P.createMatch({id:snapshot.match_id, mode:snapshot.mode, map:snapshot.map, countdown:0, unlimited:true, noGoalLimit:true});
   m.serveNeeded=false; m.presentation=true; m.tick=snapshot.tick || 0;
   m.puck={...snapshot.puck}; m.score={...snapshot.score}; m.elapsed=snapshot.elapsed || 0;
   for (const key of P.keys(m)) {
     const p=snapshot.paddles?.[key] || snapshot[key];
     if (p) m[key]={...m[key],...p,targetX:p.targetX ?? p.x,targetY:p.targetY ?? p.y,seq:p.seq || 0};
   }
   return m;
 }
 function createPredictor() {
   let base=null, model=null, applied=[];
   function sample(snapshot, age, inputs=[]) {
     if (!snapshot || snapshot.phase!=='playing') {base=null;model=null;applied=[];return snapshot;}
     const target=(snapshot.tick||0)+Math.min(maxLeadTicks,Math.max(0,Math.floor((Number.isFinite(age)?age:0)*rate+1e-7)));
     // Late local input can precede a previously drawn tick. Rebuild only when that history changed.
     let invalid=base!==snapshot || !model || target<model.tick;
     if (!invalid) {
       for (let i=0;i<applied.length;i++) {
         const a=applied[i], b=inputs[i];
         if (!b || a.tick!==b.tick || a.x!==b.x || a.y!==b.y) {invalid=true;break;}
       }
       if (inputs[applied.length]?.tick<model.tick) invalid=true;
     }
     if (invalid) {base=snapshot; model=hydrate(snapshot); applied=[];}
     const slot=snapshot.slot || snapshot.side || 'blue';
     function replay(state) {
       while (applied.length<inputs.length && inputs[applied.length].tick<=state.tick) {
         const next=inputs[applied.length];P.input(state,slot,{x:next.x,y:next.y,seq:state[slot].seq+1});applied.push(next);
       }
     }
     // The physics kernel limits one host-time step to 100 ms. Advance bounded batches on the fixed clock.
     while (model.tick<target) {
       const count=Math.min(12,target-model.tick);
       P.step(model,count/rate,inputs.length>applied.length ? replay : undefined);
     }
     const view=P.snapshot(model,slot);
     return {...snapshot,puck:view.puck,blue:view.blue,red:view.red,paddles:view.paddles};
   }
   return {sample};
 }
 function predict(snapshot,target,age,unacknowledged=[]) {
   const inputs=target ? [{...target,tick:snapshot.tick||0},...unacknowledged] : unacknowledged;
   return createPredictor().sample(snapshot,age,inputs);
 }
 // Relate the authoritative fixed tick to a continuous local clock. Network
 // delivery time can vary by several frames even on an ordered socket.
 function createClock() {
  const tickMs = 1000 / P.constants.tickRate;

  let offset = 0, samples = [], lastArrival = null, lastTick = null, shownTick = 0;
  function reset() {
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
  function age(now) {
   if (lastTick === null || !Number.isFinite(now)) return 0;
   // A single tick of input headroom keeps the local mallet responsive.
   const clockTick = (now - offset) / tickMs + 1;
   shownTick = Math.min(lastTick + maxLeadTicks, Math.max(lastTick, shownTick, clockTick));
   return (shownTick - lastTick) / P.constants.tickRate;
  }
  return {accept,age,reset};
 }
 return {predict,createClock,createPredictor,maxPredictionSeconds:maxLeadTicks/rate};
});
