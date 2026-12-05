'use strict';
const {randomBytes,randomInt}=require('node:crypto');
const {fail}=require('./store');
const Modes=require('../public/js/modes');
class FriendRooms {
 constructor(){this.rooms=new Map();}
 cleanup(){const now=Date.now();for(const [code,r] of this.rooms)if(r.expires<=now)this.rooms.delete(code);}
 create(ids,dev,mode='friend',owner=null){
  this.cleanup();if(this.rooms.size>=2000)fail(503,'Все комнаты заняты. Попробуй позже.');
  let code;do{code=owner?String(randomInt(10000,100000)):randomBytes(8).toString('hex');}while(this.rooms.has(code));
  this.rooms.set(code,{ids:new Set(ids),dev,mode,capacity:Modes.get(mode).size,expires:Date.now()+600000,owner:owner?.id||null,
    names:new Map(owner?[[owner.id,owner.name]]:[]),ready:new Set(owner?[owner.id]:[]),started:false});return code;
 }
 get(code){this.cleanup();return this.rooms.get(String(code).trim().toLowerCase());}
 allowed(code,id){return this.get(code)?.ids.has(id)===true;}
 join(code,user){
  const r=this.get(code);if(!r||r.dev!==user.dev)fail(404,'Комната закрыта или код неверен.');
  if(!r.ids.has(user.id)&&(r.started||r.ids.size>=r.capacity))fail(409,'Все места уже заняты.');
  r.ids.add(user.id);r.names.set(user.id,user.name);return String(code).trim().toLowerCase();
 }
 member(code,u){const r=this.get(code);if(!r||r.dev!==u.dev||!r.ids.has(u.id))fail(404,'Комната закрыта.');return r;}
 view(code,u){
  const r=this.member(code,u);
  return {code,mode:r.mode,capacity:r.capacity,started:r.started,expires:r.expires,host:r.owner===u.id,managed:!!r.owner,
   members:[...r.ids].map(id=>({name:r.names.get(id)||'Игрок',self:id===u.id,host:id===r.owner,ready:r.ready.has(id)}))};
 }
 act(code,u,action,ready){
  const r=this.member(code,u);
  if(action==='leave'){if(!r.started){if(r.owner===u.id)this.rooms.delete(code);else{r.ids.delete(u.id);r.names.delete(u.id);r.ready.delete(u.id);}}return {left:true};}
  if(!r.owner)fail(400,'Эта комната использует быстрый старт.');
  if(action==='ready'&&!r.started){if(typeof ready!=='boolean')fail(400,'Выбери готовность.');if(u.id!==r.owner){if(ready)r.ready.add(u.id);else r.ready.delete(u.id);}}
  if(action==='start'){if(u.id!==r.owner)fail(403,'Матч начинает капитан.');if(r.ids.size!==r.capacity||r.ready.size!==r.capacity)fail(409,'Ждём готовности всех игроков.');r.started=true;r.expires=Date.now()+600000;}
  return this.view(code,u);
 }
}
module.exports={FriendRooms};