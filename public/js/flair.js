/* A league record is permanent. No new wallet, receipts or inventory migration. */
(function(root,build){
 const api=build();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.LeuraFlair=api;
})(globalThis,()=>{
 'use strict';
 const slots=['armor','goal','emote'];
 const sets=[
  {id:'volt',rp:0,rank:'Базовая',series:'Импульс',armor:'Стриж',goal:'Разряд',emote:'На заряде',glow:'#48faff',mid:'#1571df',ink:'#071b45',metal:'#acddff'},
  {id:'fox',rp:24,rank:'Редкая',series:'Закат',armor:'Кицунэ',goal:'Лисий огонь',emote:'Хитрая лиса',glow:'#ff8449',mid:'#d51d46',ink:'#440c23',metal:'#ffdb99'},
  {id:'sun',rp:72,rank:'Легендарная',series:'Зенит',armor:'Серафим',goal:'Солнечный венец',emote:'Корона',glow:'#ffdb53',mid:'#c1751b',ink:'#391c1b',metal:'#fff3c3'},
  {id:'void',rp:200,rank:'Мифическая',series:'Бездна',armor:'Архонт',goal:'Воронка',emote:'Бесёнок',glow:'#ed84ff',mid:'#8136ee',ink:'#180836',metal:'#d9c3ff'}
 ];
 const byId=new Map(sets.map(v=>[v.id,v]));
 const peak=user=>Math.max(0,user?.rating||0,user?.stats?.peakRating||0);
 function allowed(user,id){return byId.has(id)&&peak(user)>=byId.get(id).rp;}
 function validate(user,value){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!slots.includes(k)))return null;
  const out={};
  for(const key of slots)if(Object.hasOwn(value,key)){
   if(!allowed(user,value[key]))return null;
   out[key]=value[key];
  }
  return out;
 }
 function reaction(icon,id){return byId.has(id)&&icon==='badge-'+id;}
 return {sets,slots,byId,allowed,peak,validate,reaction};
});
