'use strict';
// Build the whole outfit before writing. Old presets have no crest or edge.
module.exports=function dress(user,gear,items,fail){
 if(!gear||typeof gear!=='object'||Array.isArray(gear))fail(400,'Выбери комплект.');
 const next={...user.equipped};
 // Old clients can still update their paddle without stripping earned cosmetics.
 if(Object.hasOwn(gear,'flair')){
  const flair=require('../public/js/flair').validate(user,gear.flair);
  if(!flair)fail(409,'Эта награда пока закрыта. Проверь свой рекорд RP.');
  if(Object.keys(flair).length)next.flair=flair;
  else delete next.flair;
 }
 delete next.crest;delete next.edge;delete next.design;
 if(gear.design!=null){
  const design=require('../public/js/regalia').validate(gear.design);
  if(!design)fail(400,'Проверь цвета, знак и материал биты.');
  next.design=design;
 }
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
