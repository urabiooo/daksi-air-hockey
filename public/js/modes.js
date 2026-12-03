/* Match rules are shared by the server and the arena picker. No cosmetic changes geometry. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.LeuraModes=api;})(typeof window!=='undefined'?window:globalThis,()=>{
 'use strict';
 const maps={
  classic:{id:'classic',name:'Центральный корт',width:1000,height:1600,goalWidth:330,color:'#182b3b',obstacles:[],description:'Чистая геометрия. Ворота немного шире.'},
  stadium:{id:'stadium',name:'Большая арена',width:1400,height:1800,goalWidth:520,color:'#17342f',obstacles:[],description:'На 40% шире. Два игрока защищают одни ворота.'},
  orbit:{id:'orbit',name:'Орбита',width:1000,height:1600,goalWidth:330,color:'#29223f',obstacles:[{x:280,y:800,r:58},{x:720,y:800,r:58}],description:'Два отбойника меняют траекторию. Ищи угол для рикошета.'},
  ice:{id:'ice',name:'Открытый лёд',width:1000,height:1600,goalWidth:460,color:'#143b49',obstacles:[],description:'Широкие ворота и упругие борта. Защита важнее скорости.',wallRestitution:1}
 };
 const modes={
  ranked:{id:'ranked',name:'Дуэль',tag:'РЕЙТИНГ · 1 × 1',size:2,ranked:true,map:'classic',description:'Один на один. Каждый гол приближает к новой стадии.'},
  duo:{id:'duo',name:'Командный',tag:'РЕЙТИНГ · 2 × 2',size:4,ranked:true,map:'stadium',description:'Четыре живых игрока. Общий счёт, личный рейтинг.'},
  casual:{id:'casual',name:'Свободная игра',tag:'БЕЗ RP · 1 × 1',size:2,ranked:false,map:'classic',description:'Экспериментируй без риска для рейтинга.'},
  casual_duo:{id:'casual_duo',name:'Командная разминка',tag:'БЕЗ RP · 2 × 2',size:4,ranked:false,map:'stadium',description:'Командная игра и награды без изменения RP.'},
  ricochet:{id:'ricochet',name:'Рикошет',tag:'АРКАДА · 1 × 1',size:2,ranked:false,map:'orbit',description:'Обходи отбойники и забивай неожиданным ударом.'},
  open_ice:{id:'open_ice',name:'Открытый лёд',tag:'АРКАДА · 1 × 1',size:2,ranked:false,map:'ice',description:'Больше пространства для гола. До пяти, без ускорения шайбы.'},
  friend:{id:'friend',name:'С другом',tag:'КОМНАТА · БЕЗ RP',size:2,ranked:false,map:'classic',friendly:true},
  friend_duo:{id:'friend_duo',name:'Своя команда',tag:'КОМНАТА · 2 × 2',size:4,ranked:false,map:'stadium',friendly:true}
 };
 const get=id=>modes[id]||modes.ranked;
 function geometry(id='classic'){const m=maps[id]||maps.classic;return {...m,obstacles:m.obstacles.map(o=>({...o})),left:56,right:m.width-56,top:78,bottom:m.height-78,goalLeft:(m.width-m.goalWidth)/2,goalRight:(m.width+m.goalWidth)/2,post:18};}
 const team=slot=>String(slot).startsWith('red')?'red':'blue';
 const slots=size=>size===4?['blue','red','blue2','red2']:['blue','red'];
 return {maps,modes,get,geometry,team,slots,publicModes:Object.values(modes).filter(m=>!m.friendly)};
});
