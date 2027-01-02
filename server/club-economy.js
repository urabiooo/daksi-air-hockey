'use strict';
// Grants and their watermarks are committed in the inventory transaction.
const {ROAD,rank}=require('../public/js/ranks');
const prices=Object.freeze({
 trail:[200,500,1050,2000],puck:[300,650,1350,2400],
 paddle:[400,800,1550,2700],arena:[350,750,1450,2550],crest:[400,800,1550,2700]
});
const rarities=['Редкая','Эпическая','Легендарная','Мифическая'];
function value(item){
 if(item.leagueOnly||item.rarity==='Базовая')return 0;
 return prices[item.type]?.[rarities.indexOf(item.rarity)]??item.price;
}
function calendar(stats,at=Date.now()){
 const day=new Date(at).toISOString().slice(0,10),used=stats.dailyBox?.day===day;
 return {day,available:!used,used:used?stats.dailyBox.id:null,resetAt:Date.parse(day+'T00:00:00Z')+86400000};
}
// Daily choice and earned inventory are independent and never auto-spent.
function openSource(stats,box,useInventory,promoOnly,fail,at=Date.now()){
 if(promoOnly&&(useInventory||!box.free))fail(409,'Выбери другое открытие.','promo_ended');
 if(useInventory){
  if(!(stats.cases?.[box.id]>0))fail(409,'Этот кейс уже открыт. Обнови коллекцию.','case_not_owned');
  stats.cases={...stats.cases,[box.id]:stats.cases[box.id]-1};
  return 'reward';
 }
 if(box.earnedOnly)fail(409,'Этот кейс можно заработать в игре.','case_not_owned');
 if(box.daily){
  const c=calendar(stats,at);
  if(!c.available)fail(409,'Кейс дня уже открыт. Заработанные кейсы доступны отдельно.','daily_case_used');
  stats.dailyBox={day:c.day,id:box.id};
  return 'daily';
 }
 if(!box.free)fail(409,'Открытие недоступно.','case_not_owned');
 return 'promo';
}
function refund(item,currency){
 if(currency==='promo'||currency==='daily')return 0;
 if(currency==='reward')return Math.min(120,Math.floor(value(item)*.15));
 return Math.floor(item.price*.25); // legacy invoices
}
function checkPrice(item,expected,fail){
 if(expected!==undefined&&expected!==item.price)fail(409,'Цена изменилась. Обнови магазин и проверь сумму.','price_changed');
}
function reached(user){return rank(Math.max(user.rating,user.stats.peakRating||0)).stageOrdinal}
function pending(user){return Math.max(0,reached(user)-(user.stats.leagueStage||1))}
function advance(user,collect=false){
 const n=pending(user);if(!n)return null;
 const stats=user.stats,end=reached(user),start=end-n+1;
 let coins=0,fragments=0;const items=[],cases={};
 for(const prize of ROAD.slice(start-1,end)){
  if(collect&&['layrs','fragments'].includes(prize.kind)){
   (stats.leaguePending??=[]).push(prize.stage);
   continue;
  }
  if(prize.kind==='item'&&!user.owned.includes(prize.item_id)){
   user.owned.push(prize.item_id);items.push(prize.item_id);
  }
  if(prize.kind==='layrs')coins+=prize.amount;
  if(prize.kind==='fragments')fragments+=prize.amount;
  if(prize.kind==='case')cases[prize.box_id]=(cases[prize.box_id]||0)+1;
 }
 for(const [id,count] of Object.entries(cases)){
  stats.cases={...stats.cases,[id]:(stats.cases?.[id]||0)+count};
 }
 if(fragments)stats.fragments=(stats.fragments||0)+fragments;
 stats.leagueStage=end;
 return {start,end,coins,fragments,items,cases,...(collect&&stats.leaguePending?.includes(end)?{collect:true}:{})};
}
function collectStage(stats,stage){
 if(!Number.isInteger(stage)||stage<1||stage>ROAD.length||stage>stats.leagueStage||!stats.leaguePending?.includes(stage))return null;
 const prize=ROAD[stage-1];
 if(!['layrs','fragments'].includes(prize.kind))return null;
 stats.leaguePending=stats.leaguePending.filter(n=>n!==stage);
 if(prize.kind==='fragments')stats.fragments=(stats.fragments||0)+prize.amount;
 return prize;
}
module.exports={collectStage,prices,rarities,value,calendar,openSource,refund,checkPrice,pending,advance};

