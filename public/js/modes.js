/* Match rules are shared by the server and the arena picker. No cosmetic changes geometry. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.LeuraModes=api;})(typeof window!=='undefined'?window:globalThis,()=>{
 'use strict';
 const maps={
  classic:{id:'classic',name:'Центральный корт',width:1000,height:1940,goalWidth:380,color:'#182b3b',obstacles:[],description:'Чистая геометрия. Ворота немного шире.'},
  stadium:{id:'stadium',name:'Большая арена',width:1400,height:1800,goalWidth:520,color:'#17342f',obstacles:[],description:'На 40% шире. Два игрока защищают одни ворота.'},
  orbit:{id:'orbit',name:'Орбита',width:1000,height:1600,goalWidth:330,color:'#29223f',obstacles:[{x:280,y:800,r:58},{x:720,y:800,r:58}],description:'Два отбойника меняют траекторию. Ищи угол для рикошета.'},
  ice:{id:'ice',name:'Открытый лёд',width:1000,height:1600,goalWidth:460,color:'#143b49',obstacles:[],description:'Широкие ворота и упругие борта. Защита важнее скорости.',wallRestitution:1}
 };
 maps.orbit_duo={...maps.stadium,id:'orbit_duo',name:'Орбита команд',color:'#29223f',obstacles:[{x:400,y:900,r:65},{x:1000,y:900,r:65}],description:'Командная арена с двумя отбойниками.'};
 const modes={
  ranked:{id:'ranked',name:'Дуэль',tag:'РЕЙТИНГ · 1 × 1',size:2,ranked:true,map:'classic',description:'Два игрока. Первый до пяти голов забирает победу.'},
  duo:{id:'duo',name:'Командный',tag:'РЕЙТИНГ · 2 × 2',size:4,ranked:true,map:'stadium',description:'Две команды. Один держит ворота, второй открывается под передачу.'},
  casual:{id:'casual',name:'Свободная игра',tag:'БЕЗ RP · 1 × 1',size:2,ranked:false,map:'classic',description:'Экспериментируй без риска для рейтинга.'},
  casual_duo:{id:'casual_duo',name:'Командная разминка',tag:'БЕЗ RP · 2 × 2',size:4,ranked:false,map:'stadium',description:'Командная игра и награды без изменения RP.'},
  ricochet:{id:'ricochet',name:'Рикошет',tag:'АРКАДА · 1 × 1',size:2,ranked:false,map:'orbit',description:'Обходи отбойники и забивай неожиданным ударом.'},
  ricochet_duo:{id:'ricochet_duo',name:'Орбита команд',tag:'АРКАДА · 2 × 2',size:4,ranked:false,map:'orbit_duo',description:'Два на два с отбойниками. Комбинируй удары и прикрывай напарника.'},
  friend:{id:'friend',name:'С другом',tag:'КОМНАТА · БЕЗ RP',size:2,ranked:false,map:'classic',friendly:true},
  friend_duo:{id:'friend_duo',name:'Своя команда',tag:'КОМНАТА · 2 × 2',size:4,ranked:false,map:'stadium',friendly:true}
 };
 const canonical=id=>id==='open_ice'?'ricochet_duo':id;
 const get=id=>modes[canonical(id)]||modes.ranked;
 function geometry(id='classic'){const m=maps[id]||maps.classic;return {...m,obstacles:m.obstacles.map(o=>({...o})),left:56,right:m.width-56,top:78,bottom:m.height-78,goalLeft:(m.width-m.goalWidth)/2,goalRight:(m.width+m.goalWidth)/2,post:18};}
 const team=slot=>String(slot).startsWith('red')?'red':'blue';
 const slots=size=>size===4?['blue','red','blue2','red2']:['blue','red'];
 const reactions=Object.freeze(['fire','heart','laugh','wow','star','gg']);
 const reactionDelay=3000;
 return {reactions,reactionDelay,maps,modes,get,canonical,geometry,team,slots,publicMaps:Object.fromEntries(Object.entries(maps).filter(([id])=>id!=='ice')),publicModes:Object.values(modes).filter(m=>!m.friendly)};
});
