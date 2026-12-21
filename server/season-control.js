'use strict';
const Club=require('./club-economy');

const KEY='season.config.1';
const backgrounds=['winter','aurora','gala','club'];
const routes=['cases','shop','collection','rating','friend','training','settings'];
const fresh=()=>({revision:0,title:'Полярная ночь',background:'winter',freeCosmetics:false,shop:true,cases:true,friends:true,hiddenItems:[],hiddenBoxes:[],prices:{},weights:{},buttons:[],customBoxes:[]});
function reject(message,status=400){throw Object.assign(new Error(message),{status,code:'season_config'});}
function parse(row){return row?{...fresh(),...JSON.parse(row.value)}:fresh();}
function read(db){return db.prepare('SELECT value FROM meta WHERE key=?').get(KEY);}
function clean(d,items,boxes){
 const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);
 if(!obj(d)||!Number.isSafeInteger(d.revision)||d.revision<0)reject('Обнови версию настроек.');
 const text=(v,n)=>{if(typeof v!=='string'||!v.trim()||Array.from(v.trim()).length>n||/[\u0000-\u001f]/.test(v))reject('Проверь длину и содержание названия.');return v.trim();};
 const ids=items.filter(i=>!i.leagueOnly).map(i=>i.id),baseIds=boxes.map(b=>b.id),bids=[...baseIds];
 const list=(v,allowed)=>{if(!Array.isArray(v)||v.length>allowed.length||v.some(x=>!allowed.includes(x)))reject('Неизвестная позиция каталога.');return [...new Set(v)];};
 const n={...fresh(),revision:d.revision,title:text(d.title,36)};
 if(!backgrounds.includes(d.background))reject('Выбери фон из сезонной коллекции.');n.background=d.background;
 for(const k of ['shop','cases','friends']){if(typeof d[k]!=='boolean')reject('Проверь переключатели разделов.');n[k]=d[k];}
 if(d.freeCosmetics!==undefined&&typeof d.freeCosmetics!=='boolean')reject('Проверь режим бесплатной косметики.');
 n.freeCosmetics=d.freeCosmetics??false;
 const customs=d.customBoxes??[];if(!Array.isArray(customs)||customs.length>8)reject('Допускается до восьми авторских кейсов.');
 n.customBoxes=customs.map(b=>{if(!obj(b)||typeof b.id!=='string'||!/^custom-[a-z0-9]{8,16}$/.test(b.id)||bids.includes(b.id)||!baseIds.includes(b.model))reject('Проверь код и оформление авторского кейса.');
  bids.push(b.id);return {id:b.id,name:text(b.name,30),model:b.model};});
 n.hiddenItems=list(d.hiddenItems,ids);n.hiddenBoxes=list(d.hiddenBoxes,bids);
 if(!obj(d.prices)||!obj(d.weights))reject('Некорректный каталог.');
 for(const [id,v] of Object.entries(d.prices)){if(!ids.includes(id)||!Number.isSafeInteger(v)||v<0||v>100000)reject('Цена должна быть от 0 до 100 000 лэйров.');n.prices[id]=v;}
 for(const [id,entries] of Object.entries(d.weights)){
  if(!bids.includes(id)||!Array.isArray(entries)||!entries.length||entries.length>32)reject('Проверь состав кейса.');
  const seen=new Set();
  n.weights[id]=entries.map(entry=>{if(!obj(entry))reject('Проверь предмет в составе кейса.');const {item_id,weight}=entry;if(!ids.includes(item_id)||seen.has(item_id)||!Number.isSafeInteger(weight)||weight<1||weight>10000)reject('Нужны разные предметы с весом от 1 до 10 000.');seen.add(item_id);return {item_id,weight};});
 }
 if(!Array.isArray(d.buttons)||d.buttons.length>6)reject('В лобби помещается до шести кнопок.');
 n.buttons=d.buttons.map(b=>{if(!b||!routes.includes(b.route))reject('Выбери действие кнопки.');return {label:text(b.label,26),route:b.route};});
 return n;
}
// Retire environment cosmetics from new offers without deleting historic ownership or receipts.
const retiredItem = item => /^(puck|trail)-league-/.test(String(item?.id||item||'')) || item?.type==='surround' || /^surround-/.test(String(item?.id||item||''));
function itemOffer(item,c){
 const regular=c.prices[item.id]??Club.value(item);
 const for_sale=!retiredItem(item)&&!item.seasonExclusive&&c.shop&&!c.hiddenItems.includes(item.id);
 return {...item,regular_price:regular,price:!for_sale||c.freeCosmetics?0:regular,for_sale};
}
function boxOffer(box,c){
 if(!c.cases||c.hiddenBoxes.includes(box.id))return null;
 const earnedOnly=!c.freeCosmetics&&['elite','aurora'].includes(box.modelSource||box.id);
 box={...box,earnedOnly,daily:!c.freeCosmetics&&!earnedOnly};
 const weights=c.weights[box.id];
 const base=weights?{...box,rewards:weights.map(r=>({item_id:r.item_id,probability:r.weight}))}:box;
 // A legacy owner-edited case may contain only retired skins. Revert its
 // reward pool to still-active base rewards rather than strand earned cases.
 const filtered=base.rewards.filter(r=>!retiredItem(r.item_id));
 const original=box.rewards.filter(r=>!retiredItem(r.item_id));
 const available=filtered.length?filtered:original;
 if(!available.length)return null;
 const total=available.reduce((sum,r)=>sum+r.probability,0);
 if(total<=0)return null;
 if(!weights&&available.length===base.rewards.length)return box;
 let accumulated=0;
 return {...base,rewards:available.map((r,i)=>{
  const probability=i===available.length-1?1-accumulated:r.probability/total;
  accumulated+=probability;
  return {item_id:r.item_id,probability};
 })};
}
function baseBoxes(boxes,c){return [...boxes,...c.customBoxes.map(b=>({...boxes.find(x=>x.id===b.model),...b,free:true,price:0,stars:0}))];}
function findBox(id,boxes,c){const b=baseBoxes(boxes,c).find(x=>x.id===id);return b&&boxOffer(b,c);}
async function save(store,actor,d,items,boxes){
 const n=clean(d,items,boxes);const row=await read(store.db);
 if(parse(row).revision!==n.revision)reject('Настройки изменились в другой вкладке. Загрузи их снова.',409);
 n.revision++;const value=JSON.stringify(n);
 const statement=row?store.db.prepare('UPDATE meta SET value=? WHERE key=? AND value=?'):store.db.prepare('INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO NOTHING');
 const args=row?[value,KEY,row.value]:[KEY,value];
 function check(result){if(!result.changes)reject('Настройки изменились. Обнови страницу.',409);}
 const details={revision:n.revision};
 if(store.db.kind==='postgres')await store.tx(async()=>{check(await statement.run(...args));await store.audit(actor,'season_settings',KEY,details);});
 else store.tx(()=>{check(statement.run(...args));store.audit(actor,'season_settings',KEY,details);});
 return n;
}
module.exports={fresh,parse,read,clean,itemOffer,boxOffer,save,backgrounds,routes,baseBoxes,findBox};