const root=process.cwd(),P=require(root+'/server/physics'),B=require(root+'/server/match-bots');
const results=[];
for(let i=0;i<24;i++){
 const high=i%2?'red':'blue',low=high==='red'?'blue':'red',seed=410+i,m=P.createMatch({id:'skill-'+seed,seed,countdown:0,duration:180,clockDuringReset:true});
 const think=B.controller({[high]:B.profile(m.id,high,40000),[low]:B.profile(m.id,low,0)});
 let first=180;
 while(m.phase!=='ended'){
   P.step(m,1/120,think);if(first===180&&m.score[high])first=m.elapsed;
 }
 results.push({seed,first,winner:m.winner,high,reason:m.reason,seconds:m.elapsed,goals:m.score[high],against:m.score[low]});
}
const median=a=>{a.sort((x,y)=>x-y);return (a[11]+a[12])/2;};
console.log(JSON.stringify({wins:results.filter(r=>r.winner===r.high).length,fives:results.filter(r=>r.goals===5).length,medianFirst:median(results.map(r=>r.first)),medianMatch:median(results.map(r=>r.seconds)),results},null,2));
