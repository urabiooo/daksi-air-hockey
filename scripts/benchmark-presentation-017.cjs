'use strict';
const P=require('../public/js/physics');
const V=require('../public/js/presentation');
const T=require('../public/js/practice_socket');
function samplePractice(direct) {
  const real=T.createPracticeEngine(P,{idFactory:()=> 'benchmark'});
  const engine=direct?real:{start:real.start,advance:real.advance,input:real.input,stop:real.stop};
  const tasks=[], socket=T.createSocketFactory(engine,{seed:()=>14,externalClock:true,defer:f=>tasks.push(f),level:()=> 'drill-accuracy'})();
  let checksum=0;
  function receive(m){if(m.puck)checksum+=m.puck.x+m.puck.y;}
  if(direct)socket.onpacket=receive;
  else socket.onmessage=e=>receive(JSON.parse(e.data));
  tasks[0]();
  const samples=[];
  for(let i=0;i<6000;i++){
    const start=performance.now();
    socket.advanceFrame(i*1000/60);
    if(i>=1000)samples.push(performance.now()-start);
  }
  socket.close();
  samples.sort((a,b)=>a-b);
  return {samples:samples.length,p95_ms:samples[Math.floor(samples.length*.95)],mean_ms:samples.reduce((a,b)=>a+b)/samples.length,checksum};
}
function networkTrace(hz){
 const match=P.createMatch({countdown:0,seed:7});
 match.serveNeeded=false;
 match.puck={x:150,y:900,vx:660,vy:-100};
 const packets=[];
 for(let tick=0;tick<=108;tick++){
   if(tick%4===0)packets.push({at:Math.max(packets.at(-1)?.at||0,20+tick*1000/120+[0,26,44,9,28,0][packets.length%6]),s:P.snapshot(match)});
   P.step(match,1/120);
 }
 const clock=V.createClock();let latest,n=0;
 const previous=[0,0],rewinds=[0,0],stalls=[0,0],maxBackstep=[0,0];
 for(let i=0;i<hz*.88;i++){
  const now=20+i*1000/hz;
  while(n<packets.length&&packets[n].at<=now){latest=packets[n++];clock.accept(latest.s.tick,latest.at);}
  const ages=[(now-latest.at)/1000,clock.age(now)];
  ages.forEach((age,j)=>{const x=V.predict(latest.s,null,age).puck.x,d=x-previous[j];if(d < -1e-7){rewinds[j]++;maxBackstep[j]=Math.max(maxBackstep[j],-d);}if(Math.abs(d)<1e-7)stalls[j]++;previous[j]=x;});
 }
 return {hz,baseline_rewinds:rewinds[0],current_rewinds:rewinds[1],baseline_max_backstep_world_units:maxBackstep[0],current_max_backstep_world_units:maxBackstep[1],baseline_unchanged_frames:stalls[0],current_unchanged_frames:stalls[1]};
}
const result={scope:'Node CPU practice adapter and synthetic ordered network jitter. Device FPS, rendering and network RTT are outside this benchmark.',practice_legacy_json:samplePractice(false),practice_direct:samplePractice(true),network:[60,90,144].map(networkTrace)};
if(result.practice_legacy_json.checksum!==result.practice_direct.checksum||result.network.some(x=>x.current_rewinds!==0))throw Error('Presentation regression');
console.log(JSON.stringify(result,null,2));
