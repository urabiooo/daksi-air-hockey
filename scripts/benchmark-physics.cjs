'use strict';
// CPU time of the shared kernel, not a browser frame-rate or hardware-touch test.
const P=require('../server/physics'),M=require('../public/js/modes'),{performance}=require('node:perf_hooks');
const output={version:require('../package.json').version,node:process.version,scope:'Node CPU: four input targets + one 120Hz physics step + snapshot; no GPU or network',runs:[]};
for(const mode of ['ranked','duo','ricochet']){
 const m=P.createMatch({mode,countdown:0,unlimited:true,noGoalLimit:true,seed:51}),samples=[];
 for(let tick=0;tick<15000;tick++){
  const start=performance.now();
  for(const [i,key] of P.keys(m).entries())P.input(m,key,{seq:tick+1,x:140+(tick*37+i*200)%(m.board.width-280),y:M.team(key)==='blue'?m.board.height-320:320});
  P.step(m);P.snapshot(m,'blue');if(tick>=1000)samples.push(performance.now()-start);
 }
 samples.sort((a,b)=>a-b);output.runs.push({mode,ticks:samples.length,meanMs:samples.reduce((a,b)=>a+b,0)/samples.length,p95Ms:samples[Math.floor(samples.length*.95)],p99Ms:samples[Math.floor(samples.length*.99)],maxMs:samples.at(-1)});
}
console.log(JSON.stringify(output,null,2));
