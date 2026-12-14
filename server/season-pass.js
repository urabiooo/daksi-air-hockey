'use strict';
// LEURA seasonal journey. This module is pure: only verified match receipts
// can generate XP, and only the account store can grant prizes.
const ID='polar-path-2026-01';
const TITLE='Ледовый путь';
const START=Date.parse('2026-12-14T00:00:00.000Z');
const END=Date.parse('2027-01-11T00:00:00.000Z');
const CLAIM_END=END+7*86400000;
const XP_PER_LEVEL=100;
const MAX_LEVEL=40;
const TRACKS=Object.freeze([
 Object.freeze({id:'champion',title:'Путь чемпиона',description:'Борись, побеждай и получай лэйры',icon:'🏆'}),
 Object.freeze({id:'collector',title:'Путь коллекционера',description:'Фрагменты и заработанные кейсы',icon:'💎'}),
 Object.freeze({id:'legend',title:'Путь легенды',description:'Особые оформления сезона',icon:'✨'})
]);
const EXCLUSIVES=Object.freeze({
 10:'paddle-season-glacier',
 20:'trail-season-comet',
 30:'paddle-season-crown',
 40:'trail-season-aurora'
});
const TASKS=Object.freeze([
 Object.freeze({id:'three_matches',name:'На лёд!',description:'Заверши 3 наградных матча',metric:'matches',goal:3,xp:60,icon:'🎮'}),
 Object.freeze({id:'two_wins',name:'Победный настрой',description:'Одержи 2 победы',metric:'wins',goal:2,xp:80,icon:'🏆'}),
 Object.freeze({id:'eight_goals',name:'Точный бросок',description:'Забей 8 голов',metric:'goals',goal:8,xp:80,icon:'🎯'})
]);
const safeNum=n=>Number.isFinite(Number(n))?Math.max(0,Math.floor(Number(n))):0;
const dayOf=at=>new Date(at).toISOString().slice(0,10);
function rewards(){
 return Array.from({length:MAX_LEVEL},(_,index)=>{
  const level=index+1;
  if(EXCLUSIVES[level])return {level,track:'legend',kind:'item',item_id:EXCLUSIVES[level],label:'Эксклюзив сезона'};
  if(level%5===0)return {level,track:'collector',kind:'case',box_id:level>=35?'elite':level>=20?'neon':'club',amount:1};
  const track=level%3===0?'collector':'champion';
  return track==='collector'
   ?{level,track,kind:'fragments',amount:10+Math.floor(level/5)*5}
   :{level,track,kind:'layrs',amount:35+Math.floor(level/5)*10};
 });
}
const REWARDS=Object.freeze(rewards().map(x=>Object.freeze(x)));
function state(stats={}){
 const raw=stats.seasonPass;
 if(!raw||raw.id!==ID)return {id:ID,claimed:[],bonusXP:0,taskClaims:[]};
 return {id:ID,claimed:Array.isArray(raw.claimed)?raw.claimed:[],bonusXP:safeNum(raw.bonusXP),taskClaims:Array.isArray(raw.taskClaims)?raw.taskClaims:[]};
}
function matchEligible(m,at){
 if(!m||typeof m!=='object'||!Number.isFinite(m.at)||m.at<START||m.at>=END||m.at>at)return false;
 if(m.void||m.ratingRule==='friendly'||m.ratingRule==='repeated_pair'||m.reason==='server_restart')return false;
 if(!(m.reward>0)||!['goals','timeout'].includes(m.reason)||!(Number(m.elapsed)>=45))return false;
 return true;
}
function counters(matches){return {
 matches:matches.length,
 wins:matches.filter(m=>m.won).length,
 goals:matches.reduce((sum,m)=>sum+Math.min(5,safeNum(m.scoreFor)),0)
};}
function matchXP(m){return 50+(m.won?25:0)+Math.min(5,safeNum(m.scoreFor))*5;}
function status(stats,history,at=Date.now()){
 const progress=state(stats),records=Array.isArray(history)?history:[];
 const eligible=records.filter(m=>matchEligible(m,at));
 // Receipt match rewards are capped by the settlement layer at 20/day.
 const baseXP=eligible.reduce((sum,m)=>sum+matchXP(m),0);
 const totalXP=baseXP+progress.bonusXP;
 const level=Math.min(MAX_LEVEL,Math.floor(totalXP/XP_PER_LEVEL));
 const day=dayOf(at),today=counters(eligible.filter(m=>dayOf(m.at)===day));
 const todayTasks=TASKS.map(t=>({...t,progress:Math.min(t.goal,today[t.metric]),ready:today[t.metric]>=t.goal,claimed:progress.taskClaims.includes(day+':'+t.id)}));
 const claimed=new Set(progress.claimed);
 return {id:ID,title:TITLE,startAt:START,endAt:END,claimUntil:CLAIM_END,serverTime:at,
  active:at>=START&&at<END,claimable:at>=START&&at<CLAIM_END,
  xpPerLevel:XP_PER_LEVEL,maxLevel:MAX_LEVEL,xp:totalXP,baseXP,bonusXP:progress.bonusXP,level,
  nextLevelXP:level===MAX_LEVEL?totalXP:(level+1)*XP_PER_LEVEL,
  tracks:TRACKS,tasks:todayTasks,
  rewards:REWARDS.map(r=>({...r,unlocked:level>=r.level,claimed:claimed.has(r.level)})),
  claimedCount:REWARDS.filter(r=>claimed.has(r.level)).length
 };
}
function claimLevel(stats,level,view,owned,catalog){
 if(!view.claimable||!Number.isInteger(level)||level<1||level>MAX_LEVEL||view.level<level) return null;
 const earned=REWARDS[level-1],pass=state(stats);
 if(pass.claimed.includes(level))return null;
 let award={...earned};
 if(earned.kind==='item'){
  const item=catalog.find(i=>i.id===earned.item_id&&i.seasonExclusive===ID&&['puck','paddle','trail','arena'].includes(i.type));
  if(!item)throw new Error('Недоступная сезонная косметика');
  if(owned.includes(item.id)){
   const amount=25;passBonusFragments(stats,amount);
   award={...earned,duplicate:true,fragments:amount};
  }else owned.push(item.id);
 }else if(earned.kind==='fragments'){
  passBonusFragments(stats,earned.amount);
 }else if(earned.kind==='case'){
  stats.cases={...(stats.cases||{}),[earned.box_id]:safeNum(stats.cases?.[earned.box_id])+earned.amount};
 }
 pass.claimed=[...pass.claimed,level];
 stats.seasonPass=pass;
 return award;
}
function passBonusFragments(stats,amount){stats.fragments=Math.min(1000000000,safeNum(stats.fragments)+amount);}
function claimTask(stats,taskId,view){
 if(!view.active)return null;
 const task=view.tasks.find(t=>t.id===taskId);
 if(!task||!task.ready||task.claimed)return null;
 const pass=state(stats),key=dayOf(view.serverTime)+':'+task.id;
 if(pass.taskClaims.includes(key))return null;
 pass.taskClaims.push(key);
 pass.bonusXP=Math.min(1000000000,pass.bonusXP+task.xp);
 stats.seasonPass=pass;
 return {id:task.id,xp:task.xp};
}
module.exports={ID,TITLE,START,END,CLAIM_END,XP_PER_LEVEL,MAX_LEVEL,TRACKS,TASKS,REWARDS,EXCLUSIVES,
 state,matchEligible,matchXP,status,claimLevel,claimTask};
