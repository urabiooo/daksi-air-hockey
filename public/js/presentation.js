/* All visible bodies advance on the same clock through the same collision kernel.
 * Prediction never awards goals, ratings or inventory; authoritative packets do. */
(function(root,factory){const P=typeof module==='object'&&module.exports?require('./physics'):root.LeuraPhysics;const api=factory(P);if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.LeuraPresentation=api;})(typeof window!=='undefined'?window:globalThis,P=>{
 function predict(snapshot,target,age){
  if(!snapshot||snapshot.phase!=='playing')return snapshot;
  const m=P.createMatch({id:snapshot.match_id,mode:snapshot.mode,map:snapshot.map,countdown:0,unlimited:true,noGoalLimit:true});
  m.phase='playing';m.serveNeeded=false;m.presentation=true;m.tick=snapshot.tick||0;
  m.puck={...snapshot.puck};m.score={...snapshot.score};m.elapsed=snapshot.elapsed||0;
  m.impactSeq=snapshot.impact_seq||0;
  for(const key of P.keys(m)){const p=snapshot.paddles?.[key]||snapshot[key];if(!p)continue;m[key]={...m[key],...p,targetX:p.targetX??p.x,targetY:p.targetY??p.y,seq:p.seq||0};}
  const slot=snapshot.slot||snapshot.side||'blue';
  if(target)P.input(m,slot,{...target,seq:m[slot].seq+1});
  P.step(m,Math.max(0,Math.min(.1,Number.isFinite(age)?age:0)));
  const view=P.snapshot(m,slot);
  // Events and score always originate on the server, including during a predicted goal.
  return {...snapshot,puck:view.puck,blue:view.blue,red:view.red,paddles:view.paddles};
 }
 return {predict};
});
