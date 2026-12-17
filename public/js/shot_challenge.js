/* Three independent defences. Same fixed-step code in browser and server.
   Only quantized targets cross the wire. No rating, awards or elapsed-time claim. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./physics'));
 else root.LeuraShots=factory(root.LeuraPhysics);
})(globalThis,P=>{
 'use strict';
 function begin(shot,empty=false){
  const m=P.createMatch({map:shot.map,countdown:0,goalLimit:1});
  m.serveNeeded=false;
  Object.assign(m.puck,shot);
  m.red.x=m.red.targetX=-3000;
  if(empty)m.blue.x=m.blue.targetX=-3000;
  else {
   // Leave the line of fire open. The keeper must actually intervene.
   const cross=shot.x+shot.vx*(m.blue.y-shot.y)/shot.vy;
   m.blue.x=m.blue.targetX=m.board.width*(cross>=m.board.width/2?.28:.72);
  }
  m.observer={sample(){},goal(){},rail(){},contact(p){if(p===m.blue&&p.seq)m.touched=true}};
  return m;
 }
 function deadline(shot){
  const m=begin(shot,true);
  while(m.tick<264&&!m.score.red&&!m.score.blue)P.step(m);
  return m.score.red&&m.tick>=42?m.tick+36:0;
 }
 function tick(m,target){
  if(target)P.input(m,'blue',{x:target[1],y:target[2],seq:m.tick+1});
  P.step(m);
 }
 function defended(m){return !!(m.blue.seq&&m.touched&&!m.score.red)}
 function verify(shot,runs){
  const limit=deadline(shot);
  if(!limit||!Array.isArray(runs)||runs.length!==3)return null;
  let saves=0;
  for(const trace of runs){
   if(!Array.isArray(trace)||trace.length>limit)return null;
   const m=begin(shot);
   let last=-1;
   for(const a of trace){
    if(!Array.isArray(a)||a.length!==3||!a.every(Number.isSafeInteger))return null;
    const [n,x,y]=a;
    if(n<=last||n>=limit||x<0||x>m.board.width||y<0||y>m.board.height)return null;
    last=n;
   }
   let i=0;
   while(m.tick<limit&&!m.score.red&&!m.score.blue)tick(m,trace[i]?.[0]===m.tick?trace[i++]:null);
   if(i!==trace.length)return null;
   if(defended(m))saves++;
  }
  return saves;
 }
 return {begin,deadline,tick,defended,verify};
});
