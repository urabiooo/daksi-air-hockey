'use strict';
const {randomBytes,randomInt}=require('node:crypto');
const {fail}=require('./store');
const Modes=require('../public/js/modes');
function card(u){
 const puck=u.equipped?.puck||'puck-apex';
 return {name:u.name,puck,finish:u.stats?.finishes?.[puck],goals:u.stats?.puckGoals?.[puck]||0,stickers:u.stats?.puckArt?.[puck]||[],avatar_url:u.hide_photo?'':u.avatar_url||'',
   title:u.title||'',rating:u.rating||0,rank:u.rankLabel||''};
}
class FriendRooms {
 constructor(){this.rooms=new Map();}
 cleanup(){const now=Date.now();for(const [code,r] of this.rooms)if(r.expires<=now)this.rooms.delete(code);}
 create(ids,dev,mode='friend',owner=null){
  this.cleanup();if(this.rooms.size>=2000)fail(503,'Все комнаты заняты. Попробуй позже.');
  let code;do{code=owner?String(randomInt(10000,100000)):randomBytes(8).toString('hex');}while(this.rooms.has(code));
  this.rooms.set(code,{ids:new Set(ids),dev,mode,capacity:Modes.get(mode).size,expires:Date.now()+600000,owner:owner?.id||null,
    cards:new Map(owner?[[owner.id,card(owner)]]:[]),reactions:new Map(),ready:new Set(owner?[owner.id]:[]),started:false});return code;
 }
 get(code){this.cleanup();return this.rooms.get(String(code).trim().toLowerCase());}
 allowed(code,id){return this.get(code)?.ids.has(id)===true;}
 join(code,user){
  const r=this.get(code);if(!r||r.dev!==user.dev)fail(404,'Комната закрыта или код неверен.');
  if(!r.ids.has(user.id)&&(r.started||r.ids.size>=r.capacity))fail(409,'Все места уже заняты.');
  r.ids.add(user.id);r.cards.set(user.id,card(user));return String(code).trim().toLowerCase();
 }
 member(code,u){const r=this.get(code);if(!r||r.dev!==u.dev||!r.ids.has(u.id))fail(404,'Комната закрыта.');return r;}
 refreshCard(u){
  for(const r of this.rooms.values())if(r.ids.has(u.id))r.cards.set(u.id,card(u));
 }
 reopen(code,ids){
  const r=this.get(code);
  if(!r?.owner||r.ids.size!==ids.length||!ids.every(id=>r.ids.has(id)))return null;
  r.started=false;r.ready=new Set([r.owner]);r.reactions.clear();r.expires=Date.now()+600000;
  return code;
 }
 configure(code,u,{mode,partner}){
  const r=this.member(code,u);
  if(r.owner!==u.id||r.started)fail(403,'Настройки доступны капитану до старта.');
  if(!['friend','friend_duo'].includes(mode)||Modes.get(mode).size<r.ids.size)fail(400,'В комнате больше двух игроков.');
  const seats=[...r.ids];
  if(partner!==undefined){
   if(mode!=='friend_duo'||!Number.isInteger(partner)||partner<1||partner>=seats.length||seats.length<3)
    fail(400,'Выбери напарника из состава.');
   [seats[2],seats[partner]]=[seats[partner],seats[2]];
  }
  r.ids=new Set(seats);r.mode=mode;r.capacity=Modes.get(mode).size;r.ready=new Set([r.owner]);
  return this.view(code,u);
 }
 react(code,u,reaction){
  const r=this.member(code,u);
  if(!r.owner||r.started||!['fire','clap','gg','wave'].includes(reaction))fail(400,'Недоступная реакция.');
  const now=Date.now();
  if(now-(r.reactions.get(u.id)?.at||0)<1200)fail(429,'Подожди секунду.');
  r.reactions.set(u.id,{reaction,at:now});return this.view(code,u);
 }
 view(code,u){
  const r=this.member(code,u);
  r.cards.set(u.id,card(u));
  return {code,mode:r.mode,capacity:r.capacity,started:r.started,expires:r.expires,host:r.owner===u.id,managed:!!r.owner,
   members:[...r.ids].map(id=>({...r.cards.get(id),reaction:Date.now()-r.reactions.get(id)?.at<2600?r.reactions.get(id).reaction:null,self:id===u.id,host:id===r.owner,ready:r.ready.has(id)}))};
 }
 act(code,u,action,ready){
  const r=this.member(code,u);
  if(action==='leave'){if(!r.started){if(r.owner===u.id)this.rooms.delete(code);else{const last=[...r.ids].at(-1)===u.id;r.ids.delete(u.id);r.cards.delete(u.id);r.reactions.delete(u.id);if(last)r.ready.delete(u.id);else r.ready=new Set([r.owner]);}}return {left:true};}
  if(!r.owner)fail(400,'Эта комната использует быстрый старт.');
  if(action==='ready'&&!r.started){if(typeof ready!=='boolean')fail(400,'Выбери готовность.');if(u.id!==r.owner){if(ready)r.ready.add(u.id);else r.ready.delete(u.id);}}
  if(action==='start'){if(u.id!==r.owner)fail(403,'Матч начинает капитан.');if(r.ids.size!==r.capacity||r.ready.size!==r.capacity)fail(409,'Ждём готовности всех игроков.');r.started=true;r.expires=Date.now()+600000;}
  return this.view(code,u);
 }
}
module.exports={FriendRooms};