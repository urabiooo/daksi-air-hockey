'use strict';
const Physics = require('./physics');
const Modes = require('../public/js/modes');
const Ranks = require('../public/js/ranks');
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Virtual players live only in match metadata: no login, wallet or leaderboard row.
function profile(matchId, slot, rating) {
  rating = Math.max(0, Math.round(rating));
  const rank = Ranks.rank(rating);
  const skill = Math.min(1, (rank.tierIndex + (rank.division - 1) / rank.stages) / 9);
  const level = Math.min(10, rank.tierIndex + 1);
  const names=['Иней','Сапсан','Гранат','Вега','Сириус','Комета','Атлас','Шторм','Янтарь','Маяк','Оникс','Риф'];
  const hash=Array.from(matchId).reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,0);
  const name=names[(hash+['blue','red','blue2','red2'].indexOf(slot)*3)%names.length];
  return {id:`bot_${matchId}_${slot}`,is_bot:true,name,
    rating,...rank,bot_level:level,title:level>6?'Мастер борта':level>3?'В игре':'Первый лёд',titleColor:'#89b9e5',avatar_url:'',
    ai:{skill,reactionTicks:Math.round(46-39*skill),speed:400+1190*skill,error:122*(1-skill)+9}};
}
function controller(bots) {
  const states = new Map();
  return m => {
    for (const [slot, bot] of Object.entries(bots)) {
      const b = m[slot], c = m.board, flip = Modes.team(slot)==='blue';
      const view = p => ({x:flip?c.width-p.x:p.x,y:flip?c.height-p.y:p.y,vx:flip?-p.vx:p.vx,vy:flip?-p.vy:p.vy});
      const p=view(m.puck), own=view(b), teammate=m[slot.endsWith('2')?slot.slice(0,-1):slot+'2'];
      let state=states.get(slot);
      if(!state){state={x:own.x,y:own.y,nextThink:0,seq:0};states.set(slot,state);}
      const ai=bot.ai;
      if(m.tick>=state.nextThink){
        state.nextThink=m.tick+ai.reactionTicks;
        const half=c.height/2, mate=teammate?view(teammate):null;
        // Nearest teammate attacks, the other covers the goal; no shared target pile-up.
        const attacker=!mate||Math.hypot(p.x-own.x,p.y-own.y)<Math.hypot(p.x-mate.x,p.y-mate.y)-20||
          (Math.abs(Math.hypot(p.x-own.x,p.y-own.y)-Math.hypot(p.x-mate.x,p.y-mate.y))<=20&&!slot.endsWith('2'));
        let x=c.width/2,y=300;
        if(attacker&&p.y>c.top+90&&p.y<half-45){
          x=p.x;y=p.y<own.y+65?Math.max(c.top+90,p.y-112):Math.min(half-80,p.y+36);
        }else if(p.vy< -40){
          const horizon=clamp((y-p.y)/p.vy,0,.25+.65*ai.skill);
          const lo=c.left+Physics.constants.puckRadius,span=c.right-Physics.constants.puckRadius-lo,raw=((p.x+p.vx*horizon-lo)%(2*span)+2*span)%(2*span);
          x=lo+(raw>span?2*span-raw:raw);
        }else if(mate){x=c.width*(slot.endsWith('2')?.64:.36);y=300;}
        x+=Math.sin(m.tick*.031+bot.bot_level+(slot.endsWith('2')?2:0))*ai.error;
        const radius=Physics.constants.malletRadius;
        state.x=clamp(x,c.left+radius,c.right-radius);state.y=clamp(y,c.top+radius,half-radius);
      }
      const dx=state.x-own.x,dy=state.y-own.y,d=Math.hypot(dx,dy),k=d?Math.min(1,ai.speed/120/d):0;
      const x=own.x+dx*k,y=own.y+dy*k;
      Physics.input(m,slot,{seq:state.seq=Math.max(state.seq,b.seq)+1,x:flip?c.width-x:x,y:flip?c.height-y:y});
    }
  };
}
module.exports={profile,controller};
