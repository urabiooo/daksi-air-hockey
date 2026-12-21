(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.LeuraRanks=api;})(typeof window!=='undefined'?window:globalThis,function(){
'use strict';
// One definition for server settlement, player cards and the progression road.
const VERSION=3;
let base=0,ordinal=0;
const TIERS=Object.freeze([
 ['nov','Нов',3,24,'#a8b7cc'],['venti','Вэнти',4,32,'#59d9bc'],
 ['lirou','Лироу',5,48,'#5ebdff'],['venus','Венус',6,48,'#ac8dff'],
 ['astron','Астрон',7,56,'#f08ada'],['neroy','Нерой',8,56,'#ff9870'],
 ['nano','Нано',10,64,'#f3d16b'],['hyper_nano','Гипер Нано',15,64,'#adf16b'],
 ['champion','Чемпион',30,72,'#78e6ff'],['hyper_champion','Гипер Чемпион',50,72,'#ffe9a8']
].map(([id,name,stages,step,color],index)=>{const tier=Object.freeze({id,name,stages,step,color,index,base,end:base+stages*step,firstOrdinal:ordinal+1});base=tier.end;ordinal+=stages;return tier;}));
const TOTAL_STAGES=ordinal;
// The stage number identifies a permanent reward, even if RP thresholds move.
const ROAD=Object.freeze(TIERS.flatMap(t=>Array.from({length:t.stages},(_,i)=>{
 const stage=t.firstOrdinal+i,division=i+1,threshold=t.base+i*t.step;
 const entry=t.index?1:2,mid=t.index?Math.ceil((t.stages+1)/2):3;
 let reward;
 if(stage===1)reward={kind:'starter'};
 else if(stage===TOTAL_STAGES)reward={kind:'item',item_id:'puck-league-11'};
 else if(division===entry||division===mid)reward={kind:'item',item_id:(division===entry?'puck':'trail')+'-league-'+(t.index+1)};
 else if(division===t.stages||division%5===0){
   const premium=t.index>=2&&(division===t.stages||division%10===0);
   reward={kind:'case',box_id:premium?((t.index+Math.floor(division/10))%2?'aurora':'elite'):['club','neon','faces','pitlane','set-lilac','set-onyx','set-boreal'][stage%7]};
 }else if(division%2===0)reward={kind:'fragments',amount:8+2*t.index};
 else reward={kind:'layrs',amount:50+10*t.index};
 return Object.freeze({stage,division,threshold,tier:t.id,label:t.name+' '+division,...reward});
})));
function ratingValue(value){return Number.isSafeInteger(value)&&value>=0?value:0;}
function rank(rating){
 rating=ratingValue(rating);
 const tier=TIERS.find(t=>rating<t.end)||TIERS.at(-1);
 const stage=Math.min(tier.stages,Math.floor((rating-tier.base)/tier.step)+1);
 const floor=tier.base+(stage-1)*tier.step;
 const max=tier===TIERS.at(-1)&&stage===tier.stages;
 return {rankId:tier.id,league:tier.name,division:stage,stages:tier.stages,tierIndex:tier.index,color:tier.color,
   rankLabel:tier.name+' '+stage,stageOrdinal:tier.firstOrdinal+stage-1,totalStages:TOTAL_STAGES,
   stageFloor:floor,nextRating:max?null:floor+tier.step,progress:max?1:Math.min(1,(rating-floor)/tier.step),maxRank:max};
}
function change({rating=0,opponentRating=0,won=false,draw=false,voided=false,reason='',elapsed=180}={}){
 rating=ratingValue(rating);opponentRating=ratingValue(opponentRating);
 if(voided||draw)return {delta:0,rule:voided?'void':'draw',penalty:false};
 if(won){
  const normal=Math.max(2,8-Math.floor(Math.max(0,rating-opponentRating)/80));
  const short=['forfeit','disconnect','afk'].includes(reason)&&Number.isFinite(elapsed)&&elapsed<60;
  return {delta:short?Math.min(2,normal):normal,rule:short?'short_match_win':'win',penalty:false};
 }
 const early=['forfeit','afk'].includes(reason)&&rating>=TIERS[6].base&&Number.isFinite(elapsed)&&elapsed>=0;
 const penalty=early?(elapsed<=10?9:elapsed<=60?6:0):0;
 const cap=Math.min(5,rank(rating).tierIndex+2);
 const loss=penalty||Math.max(1,cap-Math.floor(Math.max(0,opponentRating-rating)/100));
 return {delta:-Math.min(rating,loss),rule:penalty?(penalty===9?'early_exit_10':'early_exit_60'):'loss',penalty:!!penalty};
}
function range(waitMs=0){return Math.min(160,40+Math.floor(Math.max(0,waitMs)/10000)*20);}
const TITLES=Object.freeze([
 {id:'rookie',name:'На старте',description:'Добро пожаловать на арену',stat:'matches',need:0,color:'#a8b7cc'},
 {id:'first_strike',name:'Первый удар',description:'Победи в сетевом матче',stat:'wins',need:1,color:'#59d9bc'},
 {id:'cold_mind',name:'Холодный расчёт',description:'10 сетевых побед',stat:'wins',need:10,color:'#5ebdff'},
 {id:'sniper',name:'В самое сердце',description:'100 голов в сетевых матчах',stat:'goalsFor',need:100,color:'#ac8dff'},
 {id:'unshaken',name:'Несокрушимый',description:'100 сетевых побед',stat:'wins',need:100,color:'#ff9870'},
 ...TIERS.slice(4).map(t=>({id:'rank_'+t.id,name:({astron:'Рождённый в звёздах',neroy:'За гранью реакции',nano:'Наноимпульс',hyper_nano:'Скорость света',champion:'Имя на арене',hyper_champion:'Выше легенд'})[t.id],description:'Достигни ранга '+t.name,stat:'peakRating',need:t.base,color:t.color}))
]);
function titles(stats={}){return TITLES.map(t=>({...t,unlocked:(stats[t.stat]||0)>=t.need,current:Math.min(t.need,stats[t.stat]||0)}));}
const RULE_LABELS={teammate_afk:'Союзник бездействовал · твой рейтинг сохранён',win:'Победа',loss:'Поражение',draw:'Ничья · рейтинг сохранён',void:'Матч отменён',short_match_win:'Раннее завершение · награда ограничена',early_exit_10:'Ранний выход до 10 секунд',early_exit_60:'Ранний выход до минуты',repeated_pair:'Лимит 3 рейтинговых матчей с этим соперником за сутки'};
return Object.freeze({VERSION,TIERS,TOTAL_STAGES,ROAD,rank,change,range,TITLES,titles,RULE_LABELS});
});
