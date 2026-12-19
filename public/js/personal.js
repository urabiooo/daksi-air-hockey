(async()=>{
 'use strict';
 // The WebApp SDK can still be downloading when the last JS bundle executes.
 await window.LeuraArenaReady;
 const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
 const api=window.LeuraPersonal,online=window.LeuraOnline;
 const collection=$('#arenaCollection'),practice=$('#arenaShop'),shop=$('#arenaOnline');
 const palette=$('.palette41'),offline=palette.cloneNode(true);
 for(const b of offline.querySelectorAll('button'))b.removeAttribute('id');
 practice.querySelector('.shop-toolbar').before(offline);
 let match=false,rim=false,scope=null;
 function color(){
  const local=window.DaksiArena.getPracticeStyle();
  const e=online.getProfile()?.equipped;
  const d=e?.design||api.practice(local)?.design;
  const native=online.getCatalog()?.items?.find(i=>i.id===e?.paddle)?.color||local?.paddle||'#58c9ff';
  return rim?d?.accent||LeuraRegalia.edges[e?.edge]||native:d?.body||native;
 }
 // OKLab distances use catalogue swatches. Keep ties in the original order.
 function lab(hex){
  const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  const l=Math.cbrt(.41222*r+.53633*g+.05145*b),m=Math.cbrt(.21190*r+.68070*g+.10740*b),s=Math.cbrt(.08830*r+.28172*g+.62998*b);
  return [.21045*l+.79362*m-.00407*s,1.978*l-2.42859*m+.45059*s,.0259*l+.78277*m-.80867*s];
 }
 api.colorKey=()=>match?color():'';
 api.sort=list=>{
  if(!match)return;
  const target=lab(color()),dist=new Map(list.map(i=>[i,lab(i.color||'#888888').reduce((n,x,k)=>n+Math.pow(x-target[k],2),0)]));
  list.sort((a,b)=>dist.get(a)-dist.get(b));
 };
 function paletteState(){
  for(const p of [palette,offline]){
   p.style.setProperty('--sw',color());p.children[0].setAttribute('aria-pressed',String(match));
   p.children[1].textContent=rim?'Обод':'Корпус';
   p.children[1].setAttribute('aria-label',rim?'Искать по цвету корпуса':'Искать по цвету обода');
  }
 }
 for(const p of [palette,offline])p.onclick=e=>{
  const i=[...p.children].indexOf(e.target.closest('button'));
  if(i<0||i>1)return;
  if(i===1){rim=!rim;match=true}else match=!match;
  paletteState();if(!shop.hidden)online.renderShop();else window.DaksiArena.renderGear();
 };
 function adjust(){
  const account=!!online.getProfile();
  const telegram=window.LeuraTelegramLoader?.status().expected||window.Telegram?.WebApp?.initData;
  const room=account||telegram?(scope||'account'):'practice';
  collection.dataset.room=room;
  const group=room==='practice'?'#collectionGrid':'#onlineCollectionGrid';
  const count=all(group+' .shop-card').length,filter=collection.dataset.filter||'all';
  const active=all(group+' .shop-card').filter(c=>filter==='all'||c.dataset.gearType===filter);
  $('#owned41').textContent=count+' '+(count%10===1&&count%100!==11?'предмет':count%10>=2&&count%10<=4&&!(count%100>=12&&count%100<=14)?'предмета':'предметов');
  const pending=room==='account'&&collection.dataset.inventory!=='ready';
  $('#lockerCount').textContent=pending&&!count?'':filter==='all'?String(count):active.length+' / '+count;
  const empty=$('#gearVoid41');
  empty.hidden=pending||!!active.length;
  if(!empty.hidden){
   $('#showAllGear').hidden=!count;
   empty.querySelector('span').textContent=count?'В этой категории пока пусто.':'Здесь появятся твои вещи.';
   $('#browseGear').textContent=filter==='crest'?'К кейсам':'В магазин';
  }
  for(const b of all('[data-scope41]')){
   b.setAttribute('aria-pressed',String(b.dataset.scope41===room));
   b.disabled=!account&&b.dataset.scope41==='account';
  }
  paletteState();
 }
 for(const b of all('[data-scope41]'))b.onclick=()=>{
  scope=b.dataset.scope41;delete $('#cozyPreview').dataset.active;adjust();
 };
 const obs=new MutationObserver(adjust);
 obs.observe(collection,{attributes:true,attributeFilter:['hidden','data-filter','data-inventory']});
 for(const node of all('#collectionGrid,#onlineCollectionGrid'))obs.observe(node,{childList:true});
 window.addEventListener('leura:account',adjust);window.addEventListener('leura:catalog',adjust);
 document.addEventListener('leura:practice-update',paletteState);
 $('#showAllGear').onclick=()=>$('[data-gear-filter=all]').click();
 $('#browseGear').onclick=()=>{
  if(collection.dataset.filter==='crest')return online.openSection('cases');
  if(collection.dataset.room==='practice')window.DaksiArena.navigate('shop');
  else online.openSection('shop');
 };
 for(const b of all('[data-gear-filter]'))b.addEventListener('click',()=>{
  delete $('#cozyPreview').dataset.active;
 });
 adjust();api.badge();
})();
