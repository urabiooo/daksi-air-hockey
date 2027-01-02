'use strict';
const P=require('./season-pass');
const DAY=86400000;
const count=Math.ceil((P.END-P.START)/DAY);
function state(stats){
 const s=stats.seasonGifts56;
 return s?.id===P.ID?{id:P.ID,pass:s.pass===true,free:Array.isArray(s.free)?s.free:[],premium:Array.isArray(s.premium)?s.premium:[]}:{id:P.ID,pass:false,free:[],premium:[]};
}
function status(stats,at=Date.now()){
 const s=state(stats),day=Math.max(0,Math.min(count,Math.floor((at-P.START)/DAY)+1)),active=at>=P.START&&at<P.END;
 const claimable=at>=P.START&&at<P.CLAIM_END;
 const reward=(i,premium)=>i%7===0?{kind:'fragments',amount:premium?18:8}:{kind:'layrs',amount:premium?40+(i%3)*5:15+(i%3)*5};
 return {id:P.ID,title:'Полярная ночь',day,count,active,claimable,pass:s.pass,price:1,startAt:P.START,endAt:P.END,claimUntil:P.CLAIM_END,serverTime:at,days:Array.from({length:count},(_,n)=>{
  const i=n+1;return {day:i,free:{...reward(i,false),claimed:s.free.includes(i),unlocked:claimable&&i<=day},premium:{...reward(i,true),claimed:s.premium.includes(i),unlocked:claimable&&i<=day&&s.pass}};
 })};
}
function claim(stats,day,track,at=Date.now()){
 if(!Number.isInteger(day)||day<1||day>count||!['free','premium'].includes(track))return null;
 const s=state(stats),v=status(stats,at),r=v.days[day-1][track];
 if(!r.unlocked||r.claimed)return null;
 s[track].push(day);stats.seasonGifts56=s;
 if(r.kind==='fragments')stats.fragments=Math.min(1000000000,Math.max(0,Number(stats.fragments)||0)+r.amount);
 return {kind:r.kind,amount:r.amount,day,track};
}
function claimAll(stats,at=Date.now()){
 const rewards=[];
 for(const day of status(stats,at).days){
  for(const track of ['free','premium']){
   if(day[track].unlocked&&!day[track].claimed){
    const reward=claim(stats,day.day,track,at);
    if(reward)rewards.push(reward);
   }
  }
 }
 return {rewards,layrs:rewards.filter(r=>r.kind==='layrs').reduce((sum,r)=>sum+r.amount,0),fragments:rewards.filter(r=>r.kind==='fragments').reduce((sum,r)=>sum+r.amount,0)};
}
function activate(stats,id){
 if(id!==P.ID)throw Error('Unknown season');
 const s=state(stats);s.pass=true;stats.seasonGifts56=s;
}
module.exports={status,state,claim,claimAll,activate,ID:P.ID};
