(()=>{
 'use strict';
 const $=s=>document.querySelector(s),online=window.LeuraOnline;
 const item=id=>online.getCatalog()?.items?.find(i=>i.id===id);
 const make=(tag,cls,label)=>{const e=document.createElement(tag);e.className=cls;if(label)e.textContent=label;return e};
 const art=window.LeuraStudio.itemArt;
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
  const ref=i.for_sale?i.price:i.regular_price;
  const price=$('#marketPrice');
  const suggested=ref?Math.max(1,Math.round(ref*.8)):0;
  if(price.dataset.autoId!==i.id||!price.value){
    price.value=suggested||'';
    price.dataset.autoId=i.id;
  }
  title.append(make('strong','',i.name),make('small','',i.rarity+(i.for_sale?' · магазин '+ref+' ◈':' · из кейса')),
    make('small','basis46',suggested?'Ориентир · '+suggested+' ◈':'Цену выбираешь ты'));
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
  if(i.type==='puck'){
    const edit=make('button','customize45','Украсить шайбу');
    edit.dataset.editPuck='account';edit.dataset.puckId=id;
    box.append(edit);
  }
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
   b.innerHTML=art(i,i.type==='puck'||(i.type==='paddle'&&u?.equipped?.paddle===id)?'account':'base');
   const worn=u?.equipped?.[i.type]===id;
   const tag=make('span',worn?'worn42':'tag42',worn?'✓':i.marketable?'⇄':'');
   if(!worn&&!i.marketable)tag.innerHTML='<svg width="15" height="15" viewBox="0 0 20 20" fill="currentColor"><rect x="3" y="8" width="14" height="11" rx="2"/><path d="M6 9V6a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
   const name=make('span','slotName',i.name.split(' / ')[0]);
   b.append(tag,name);b.onclick=()=>select(id);card.append(b);
   card.classList.add('interactiveSlot');
  }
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
