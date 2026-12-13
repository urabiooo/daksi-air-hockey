'use strict';
// Pure server-side daily progress and duplicate-fragment rules.
// Cosmetic rewards only. Never infer completion from client-provided counts.
const DAY=86400000;
const TASKS=Object.freeze([
  Object.freeze({id:'play_two',name:'Выйди на лёд',description:'Заверши 2 наградных матча',metric:'matches',goal:2,reward:{kind:'layrs',amount:60}}),
  Object.freeze({id:'goals_five',name:'Точный бросок',description:'Забей 5 голов в наградных матчах',metric:'goals',goal:5,reward:{kind:'fragments',amount:20}}),
  Object.freeze({id:'win_two',name:'Характер победителя',description:'Выиграй 2 наградных матча',metric:'wins',goal:2,reward:{kind:'case',box_id:'club',amount:1}})
]);
const shardValues=Object.freeze({'Базовая':2,'Редкая':6,'Эпическая':14,'Легендарная':30,'Мифическая':50});
const craftingCosts=Object.freeze({'Редкая':35,'Эпическая':80,'Легендарная':170,'Мифическая':280});
function validDay(at) {return new Date(at).toISOString().slice(0,10);}
function startOfDay(at){return Date.parse(validDay(at)+'T00:00:00.000Z');}
function eligible(m){
 return !!m && !m.void && !['friendly','repeated_pair'].includes(m.ratingRule) &&
   ['goals','timeout'].includes(m.reason) && Number.isFinite(m.elapsed) && m.elapsed>=45;
}
function status(stats,history,at=Date.now()){
 const day=validDay(at),lower=startOfDay(at);
 const played=(Array.isArray(history)?history:[]).filter(m=>eligible(m)&&Number.isFinite(m.at)&&m.at>=lower&&m.at<lower+DAY);
 const counters={matches:played.length,wins:played.filter(m=>m.won).length,goals:played.reduce((s,m)=>s+Math.max(0,Math.min(5,Number(m.scoreFor)||0)),0)};
 const claimed=stats?.missionClaims?.day===day && Array.isArray(stats.missionClaims.claimed)?stats.missionClaims.claimed:[];
 const tasks=TASKS.map(t=>({...t,progress:Math.min(t.goal,counters[t.metric]),completed:counters[t.metric]>=t.goal,claimed:claimed.includes(t.id)}));
 return {day,resetAt:lower+DAY,counters,tasks,fragments:Math.max(0,Number(stats?.fragments)||0)};
}
function rewardDuplicate(item,currency){
 // Unlimited complimentary preview cases must never mint spendable fragments.
 return currency==='promo'?0:(shardValues[item?.rarity]||2);
}
function craftCost(item){return craftingCosts[item?.rarity]||null;}
function claimStats(stats,id,stat){
 const task=stat.tasks.find(t=>t.id===id);
 if(!task||!task.completed||task.claimed)return null;
 const claims=stats.missionClaims?.day===stat.day && Array.isArray(stats.missionClaims.claimed)?stats.missionClaims.claimed:[];
 stats.missionClaims={day:stat.day,claimed:[...claims,id]};
 if(task.reward.kind==='case'){
   stats.cases={...stats.cases,[task.reward.box_id]:Math.max(0,Number(stats.cases?.[task.reward.box_id])||0)+task.reward.amount};
 }else if(task.reward.kind==='fragments'){
   stats.fragments=Math.max(0,Number(stats.fragments)||0)+task.reward.amount;
 }
 return task.reward;
}
module.exports={TASKS,eligible,status,rewardDuplicate,craftCost,claimStats,craftingCosts};
