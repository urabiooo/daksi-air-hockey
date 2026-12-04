'use strict';
const P=require('../server/physics'),AI=require('../server/match-bots');
const report={version:require('../package.json').version,scope:'Fixed-step server simulation, not device FPS or human skill study',matches:[],performance:[]};
for(let i=0;i<12;i++){
 const highSide=i%2?'red':'blue',m=P.createMatch({id:'bot-benchmark',seed:100+i,countdown:0,unlimited:true}),bots={};
 for(const side of ['blue','red'])bots[side]=AI.profile('bench',side,side===highSide?40000:0);
 const think=AI.controller(bots);for(let n=0;n<120*300&&m.phase!=='ended';n++)P.step(m,1/120,think);
 report.matches.push({seed:100+i,highSide,winner:m.winner,score:m.score,seconds:m.elapsed,reason:m.reason});
}
report.highLevelWins=report.matches.filter(m=>m.winner===m.highSide).length;
report.lowLevelWins=report.matches.filter(m=>m.winner&&m.winner!==m.highSide&&m.winner!=='draw').length;
for(const mode of ['ranked','duo','ricochet_duo']){
 const m=P.createMatch({mode,countdown:0,unlimited:true,noGoalLimit:true}),bots=Object.fromEntries(P.keys(m).map(key=>[key,AI.profile('bench',key,1000)])),think=AI.controller(bots),values=[];
 for(let n=0;n<15000;n++){const start=performance.now();P.step(m,1/120,think);P.snapshot(m);if(n>=1000)values.push(performance.now()-start);}
 values.sort((a,b)=>a-b);report.performance.push({mode,samples:values.length,p95_ms:values[Math.floor(values.length*.95)],mean_ms:values.reduce((a,b)=>a+b,0)/values.length});
}
console.log(JSON.stringify(report,null,2));
