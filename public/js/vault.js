(()=>{
 'use strict';
 const $=s=>document.querySelector(s),online=window.LeuraOnline;
 const item=id=>online.getCatalog()?.items?.find(i=>i.id===id);
 const make=(tag,cls,label)=>{const e=document.createElement(tag);e.className=cls;if(label)e.textContent=label;return e};
 // Atlas rectangles in the 1536 × 1024 source. Only product art is displayed.
 const images={
  'paddle-lilac':[529,284,148,145],'paddle-cryo':[268,452,202,172],
  'paddle-boreal':[268,452,202,172],'puck-panther':[29,461,212,162],
  'paddle-eclipse':[527,747,156,147],'paddle-onyx':[527,747,156,147],
  'trail-plasma':[34,702,206,149],'trail-lilac':[34,702,206,149],
  'puck-dragon':[275,694,211,157]
 };
 function art(i){
  if(!images[i.id])return window.LeuraStudio.itemArt(i);
  const [x,y,w,h]=images[i.id];
  return '<span class="relic42" aria-hidden="true" style="--w:'+w+';--h:'+h+';background-size:'+(153600/w)+'% '+(102400/h)+'%;background-position:'+(100*x/(1536-w))+'% '+(100*y/(1024-h))+'%"></span>';
 }
 function panel(name){
  $('#supplyMarket').dataset.panel=name;
  document.querySelectorAll('[data-trade]').forEach(b=>b.setAttribute('aria-pressed',String(name===b.dataset.trade)));
  $('.arena-content').scrollTo({top:0,behavior:'instant'});
 }
 function sale(){
  const target=$('#sale42'),i=item($('#marketItem').value);
  target.replaceChildren();
  if(!i){const b=make('button','cta42','Открыть кейсы');b.type='button';b.dataset.openSection='cases';target.append(b);return}
  const image=make('div','art42');image.innerHTML=art(i);
  const title=make('div','');
  title.append(make('strong','',i.name),make('small','',i.rarity+(i.for_sale&&i.price===0?' · бесплатно в магазине':!i.for_sale?' · из кейса':'')));
  target.append(image,title);
 }
 let chosen=null;
 function select(id){
  const i=item(id),box=$('#actions42'),u=online.getProfile();
  if(!i||!(u?.owned||u?.inventory)?.includes(id)){box.hidden=true;return}
  chosen=id;box.hidden=false;
  for(const b of document.querySelectorAll('[data-pick42]'))b.setAttribute('aria-pressed',String(b.dataset.pick42===id));
  const title=make('div','');
  const label=i.marketable?i.rarity:'Нельзя продать';
  const view=make('button','view42',i.name);
  view.dataset.inspectItem=id;view.setAttribute('aria-label','Рассмотреть '+i.name);
  title.append(view,make('small','',label));
  const equipped=u.equipped?.[i.type]===id;
  const equip=make('button','equip42',equipped?'Надето':'Надеть');equip.disabled=equipped;equip.dataset.serverItem=id;
  const sell=make('button','cta42','Продать');sell.disabled=!i.marketable;
  sell.onclick=async()=>{
   sell.disabled=true;
   try{
    await online.openSection('market');
    if($('#arenaOnline').hidden||$('#arenaOnline').dataset.supply!=='market')return;
    panel('sell');$('#marketItem').value=id;sale();
    if($('#marketItem').value!==id)online.notify('Эта вещь уже выставлена или недоступна.');
   }finally{sell.disabled=false}
  };
  box.replaceChildren(title,equip,sell);
 }
 function firstVisible(){
  const filter=$('#arenaCollection').dataset.filter||'all';
  const options=[...document.querySelectorAll('[data-pick42]')].map(b=>b.dataset.pick42).filter(id=>filter==='all'||item(id)?.type===filter);
  select(options.includes(chosen)?chosen:options.find(id=>item(id)?.marketable)||options[0]);
 }
 function locker(){
  const u=online.getProfile();
  for(const card of document.querySelectorAll('#onlineCollectionGrid .shop-card')){
   const id=card.querySelector('[data-server-item]')?.dataset.serverItem,i=item(id);if(!i)continue;
   const b=make('button','slot42');b.dataset.pick42=id;b.setAttribute('aria-label',i.name+' · '+i.rarity+(i.marketable?'':' · нельзя продать'));
   b.innerHTML=art(i);
   const worn=u?.equipped?.[i.type]===id;
   const tag=make('span',worn?'worn42':'tag42',worn?'✓':i.marketable?'⇄':'');
   if(!worn&&!i.marketable)tag.innerHTML='<svg width="15" height="15" viewBox="0 0 20 20" fill="currentColor"><rect x="3" y="8" width="14" height="11" rx="2"/><path d="M6 9V6a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
   const name=make('span','slotName',i.name.split(' / ')[0]);
   b.append(tag,name);b.onclick=()=>select(id);card.append(b);
   card.classList.add('interactiveSlot');
  }
  const e=u?.equipped;
  const display=$('#openAtelier');display.querySelector('.relic42')?.remove();
  if(e&&!e.design&&!e.crest&&!e.edge&&images[e.paddle]&&item(e.paddle))display.insertAdjacentHTML('afterbegin',art(item(e.paddle)));
  firstVisible();
 }
 const collection=$('#arenaCollection');
 $('#options42').onclick=e=>{
  const open=collection.classList.toggle('more42');
  e.currentTarget.setAttribute('aria-expanded',String(open));
 };
 for(const btn of collection.querySelectorAll('[data-scope41]'))btn.addEventListener('click',()=>{
   $('#options42').textContent=btn.dataset.scope41==='practice'?'Трен. ☰':'Ещё ☰';
 });
 
 new MutationObserver(firstVisible).observe(collection,{attributes:true,attributeFilter:['data-filter']});
 for(const b of document.querySelectorAll('[data-trade]'))b.onclick=()=>panel(b.dataset.trade);
 $('#marketItem').addEventListener('change',sale);
 $('#try42').onclick=e=>window.LeuraPersonal.tryAmethyst(e.currentTarget);
 $('#filter42').onclick=e=>{
  const btn=e.currentTarget,active=btn.getAttribute('aria-expanded')!=='true';
  btn.setAttribute('aria-expanded',String(active));$('#supplyItems').classList.toggle('filtered42',active);
 };
 window.Vault42={art,panel,locker,sale};
 if(!collection.hidden)online.renderShop();
})();
