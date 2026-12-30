'use strict';
const Season=require('./season-control');
const Club=require('./club-economy');

// Shared by the catalogue and both transaction implementations.
// The daily rotation is public. A purchase always grants the displayed item.
function offer(box,live,catalog,now=Date.now()){
 if(!box?.daily||live.freeCosmetics||!live.shop)return null;
 const pool=box.rewards.filter(r=>r.probability>0).map(r=>catalog.find(i=>i.id===r.item_id))
  .filter(i=>i&&!i.leagueOnly&&i.type!=='surround'&&!live.hiddenItems.includes(i.id)&&
    (!i.seasonExclusive||/^set-(lilac|onyx|boreal)$/.test(box.id)&&/^(trail|arena|paddle|crest)-(lilac|onyx|boreal)$/.test(i.id))&&
    ['Редкая','Эпическая','Легендарная'].includes(i.rarity)&&Club.value(i)>0);
 if(!pool.length)return null;
 const seed=Array.from(box.id).reduce((sum,c)=>sum+c.charCodeAt(0),0);
 const item=pool[(seed+Math.floor(now/86400000))%pool.length];
 const regular=Season.itemOffer(item,live).regular_price;
 if(!regular)return null;
 return {day:new Date(now).toISOString().slice(0,10),item_id:item.id,price:Math.max(1,Math.round(regular*.8))};
}
function reserve(user,box,live,catalog,expected,fail){
 const o=offer(box,live,catalog);
 if(!o||o.item_id!==expected.item_id||o.day!==expected.day||o.price!==expected.price)
  fail(409,'Предложение изменилось. Проверь вещь и цену заново.','price_changed');
 const prev=user.stats.showcase;
 const ids=prev?.day===o.day?prev.ids:[];
 if(ids.includes(box.id)||user.owned.includes(o.item_id))
  fail(409,'Вещь уже есть в коллекции или предложение использовано.','offer_used');
 if(user.balance<o.price)fail(409,'Недостаточно лэйров.','insufficient_funds');
 user.stats.showcase={day:o.day,ids:[...ids,box.id]};
 return {...box,price:o.price,rewards:[{item_id:o.item_id,probability:1}]};
}
module.exports={offer,reserve};
