'use strict';
const P=require('../server/physics'),T=require('../public/js/tactics');
for(const [name,rival] of Object.entries({normal:{reactionTicks:22,speed:825,error:56,skill:.6},hard:{reactionTicks:7,speed:1370,error:12,skill:1}})){
  let wins=0,draws=0,goals=0,against=0;
  for(let i=0;i<32;i++){
    const side=i%2?'red':'blue',other=i%2?'blue':'red';
    const m=P.createMatch({seed:831+i,id:'balance-'+i,duration:180,countdown:0,clockDuringReset:true});
    const club=T.controller(P,side,T.club,71+i),opponent=T.controller(P,other,rival,185+i);
    while(m.phase!=='ended')P.step(m,1/120,g=>{club(g);opponent(g);});
    wins+=Number(m.winner===side);draws+=Number(m.winner==='draw');goals+=m.score[side];against+=m.score[other];
  }
  console.log({rival:name,wins,draws,losses:32-wins-draws,goals,against});
}
