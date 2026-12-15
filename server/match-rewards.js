'use strict';
const Ranks=require('../public/js/ranks');
const Modes=require('../public/js/modes');

// Pure settlement rules used by both stores. The enclosing DB transaction owns
// the once-only match guard, random draw, wallet update and immutable receipt.
function settlePlayer({id,at,result,mode,slot,user,opponents,previous,roll}){
 const side=Modes.team(slot),won=result.winner===side,draw=result.winner==='draw',voided=!!result.void;
 const friendly=!!result.friendly||mode.friendly,ranked=mode.ranked&&!friendly;
 const opponentRating=Math.round(opponents.reduce((sum,u)=>sum+u.rating,0)/opponents.length);
 const repeated=opponents.filter(o=>!o.is_bot).some(o=>previous.filter(h=>!h.void&&h.ratingRule!=='friendly'&&(h.opponent_ids||[h.opponent_id]).includes(o.id)).length>=3);
 const day=Date.parse(new Date(at).toISOString().slice(0,10)+'T00:00:00Z');
 const daily=previous.filter(h=>h.at>=day&&!h.void&&h.ratingRule!=='friendly').length;
 const reason=result.leaver&&result.leaver!==user.id&&Modes.team(slot)!==result.winner?'teammate_exit':result.reason;
 const change=Ranks.change({rating:user.rating,opponentRating,won,draw,voided,reason,elapsed:result.elapsed});
 if(result.reason==='afk'&&!won&&!(result.afk_ids||[result.leaver]).includes(user.id)){change.delta=0;change.rule='teammate_afk';change.penalty=false;}
 if(!ranked){change.delta=0;change.rule=friendly?'friendly':'casual';change.penalty=false;}
 if(repeated&&!voided&&!friendly){change.delta=0;change.rule='repeated_pair';change.penalty=false;}
 const short=['forfeit','disconnect','afk'].includes(result.reason)&&Number.isFinite(result.elapsed)&&result.elapsed<60;
 const eligible=!friendly&&!voided&&!short&&!repeated&&daily<20;
 const reward=eligible?(ranked?(draw?45:won?80:30):(draw?25:won?40:15)):0;
 const rating=Math.max(0,user.rating+change.delta),stats={...user.stats};
 let drop=null;
 if(!voided&&!friendly){
  const face=result.pucks?.[slot],count=result.metrics?.goals?.[slot];
  if(face&&count)stats.puckGoals={...stats.puckGoals,[face]:(stats.puckGoals?.[face]||0)+count};
  stats.matches++;stats.wins+=+won;stats.losses+=+(!won&&!draw);stats.draws+=+draw;
  stats.goalsFor+=result.score[side];stats.goalsAgainst+=result.score[side==='blue'?'red':'blue'];
  stats.xp+=reward;stats.level=Math.floor(stats.xp/300)+1;stats.peakRating=Math.max(stats.peakRating||0,rating);
  stats.byMode={...(stats.byMode||{})};const old=stats.byMode[mode.id]||{matches:0,wins:0};stats.byMode[mode.id]={matches:old.matches+1,wins:old.wins+(+won)};
  if(eligible&&['goals','timeout'].includes(result.reason)&&result.elapsed>=45){
   const pity=Math.max(0,Math.min(4,stats.dropPity||0));
   // 20% per eligible full match; the fifth guarantees a case. Tier draw is independent.
   if(pity===4||roll.chance<.2){const box=roll.tier<.7?'club':roll.tier<.95?'neon':'elite';
    stats.cases={...(stats.cases||{}),[box]:(stats.cases?.[box]||0)+1};stats.dropPity=0;
    drop={box_id:box,source:'match',guaranteed:pity===4};
   }else stats.dropPity=pity+1;
  }
 }
 const record={id,at,mode:mode.id,map:mode.map,team:side,slot,opponent:opponents.map(u=>u.name).join(' + '),opponent_id:opponents[0].id,opponent_ids:opponents.map(u=>u.id),opponent_bots:opponents.filter(u=>u.is_bot).length,opponentRating,opponentRank:opponents.length===1?opponents[0].rankLabel:'Средний рейтинг команды',scoreFor:result.score[side],scoreAgainst:result.score[side==='blue'?'red':'blue'],won,draw,delta:rating-user.rating,ratingBefore:user.rating,ratingAfter:rating,rankBefore:Ranks.rank(user.rating).rankLabel,rankAfter:Ranks.rank(rating).rankLabel,reward,drop,dropProgress:stats.dropPity||0,reason:result.reason,elapsed:result.elapsed,void:voided,ratingSystem:Ranks.VERSION,ratingRule:change.rule,penalty:change.penalty};
 return {rating,stats,reward,record};
}
module.exports={settlePlayer};
