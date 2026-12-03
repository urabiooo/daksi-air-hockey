'use strict';
const {randomBytes}=require('node:crypto');
const {fail}=require('./store');
class FriendRooms{
 constructor(){this.rooms=new Map();}
 cleanup(){for(const [k,r] of this.rooms)if(r.expires<Date.now())this.rooms.delete(k);}
 create(ids,dev){this.cleanup();if(this.rooms.size>=2000)fail(503,'Комнаты заняты. Повтори позже.');const code=randomBytes(8).toString('hex');this.rooms.set(code,{ids:new Set(ids),dev,expires:Date.now()+600000});return code;}
 join(code,user){this.cleanup();const r=typeof code==='string'&&this.rooms.get(code.toLowerCase());if(!r||r.dev!==user.dev)fail(404,'Комната истекла или не найдена.');if(!r.ids.has(user.id)&&r.ids.size>=2)fail(409,'В комнате уже два игрока.');r.ids.add(user.id);return code.toLowerCase();}
 allowed(code,id){this.cleanup();return this.rooms.get(code)?.ids.has(id)===true;}
}
module.exports={FriendRooms};
