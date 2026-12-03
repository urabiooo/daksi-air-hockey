'use strict';
// Reproducible tuning measurement: identical input schedules in both engines,
// with no rendering, network, player skill or cosmetics affecting the result.
const fs=require('node:fs'),path=require('node:path');
const old=require('../legacy/physics-0.11'),current=require('../public/js/physics');
function run(P){
 const samples=[],launches=[];let goals=0,max=0,capSamples=0,ticks=0;
 const began=performance.now();
 for(let seed=1;seed<=32;seed++){
  const m=P.createMatch({seed,id:'speed-'+seed,countdown:0,duration:45,noGoalLimit:true,clockDuringReset:true});
  for(let n=0;m.phase!=='ended'&&n<120*46;n++){
   if(n%6===0){const t=n/120;P.input(m,'blue',{seq:n+1,x:500+Math.sin(t*4+seed)*340,y:1160+Math.cos(t*2.7)*230});P.input(m,'red',{seq:n+1,x:500+Math.sin(t*4.2+seed+1)*340,y:440+Math.cos(t*2.3)*230});}
   const first=m.serveNeeded,events=P.step(m);ticks++;
   const speed=Math.hypot(m.puck.vx,m.puck.vy);if(first&&speed>0)launches.push(speed);
   if(m.phase==='playing'&&speed>0){samples.push(speed);max=Math.max(max,speed);if(speed>=P.constants.puckMaxSpeed*.99)capSamples++;}
   goals+=events.filter(e=>e.type==='goal').length;
  }
 }
 samples.sort((a,b)=>a-b);const avg=a=>a.reduce((s,n)=>s+n,0)/a.length;
 return{cap:P.constants.puckMaxSpeed,paddleCap:P.constants.malletMaxSpeed,serveAverage:+avg(launches).toFixed(2),sampleCount:samples.length,averageSpeed:+avg(samples).toFixed(2),p95Speed:+samples[Math.floor(samples.length*.95)].toFixed(2),maxObservedSpeed:+max.toFixed(5),fractionAtCap:+(capSamples/samples.length).toFixed(4),goals,ticks,cpuMs:+(performance.now()-began).toFixed(2)};
}
const report={version:require('../package.json').version,testedAt:new Date().toISOString(),method:'32 seeds × 45 s; identical deterministic target schedules, 120 Hz / 4 substeps. Virtual simulation, not physical touch latency.',before:run(old),after:run(current)};
report.capReductionPercent=+((1-report.after.cap/report.before.cap)*100).toFixed(2);report.averageReductionPercent=+((1-report.after.averageSpeed/report.before.averageSpeed)*100).toFixed(2);
fs.writeFileSync(path.join(__dirname,'../docs/physics-tuning-012.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
