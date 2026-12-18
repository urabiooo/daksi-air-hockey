'use strict';
// Build the whole outfit before writing. Old presets have no crest or edge.
module.exports=function dress(user,gear,items,fail){
 if(!gear||typeof gear!=='object'||Array.isArray(gear))fail(400,'Выбери комплект.');
 const next={...user.equipped};
 delete next.crest;delete next.edge;
 for(const type of ['puck','paddle','arena','trail','crest']){
  const id=gear[type];
  if(type==='crest'&&id==null)continue;
  if(!user.owned.includes(id)||!items.some(i=>i.type===type&&i.id===id))
   fail(409,'В комплекте есть предмет, которого уже нет в коллекции.');
  next[type]=id;
 }
 if(gear.edge!=null){
  if(!Number.isInteger(gear.edge)||gear.edge<0||gear.edge>6)fail(400,'Неизвестный обод.');
  if(gear.edge)next.edge=gear.edge;
 }
 return next;
};
