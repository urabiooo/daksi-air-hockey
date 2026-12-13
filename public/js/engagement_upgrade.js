/* LEURA match rewards & collection journey.
   Strictly presentation: server records control ratings, drops, currencies and ownership.
   No side effects on the authoritative account or local training economy. */
(()=>{
'use strict';
const $=q=>document.querySelector(q);
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const n=x=>Math.max(0,Number.isFinite(Number(x))?Math.floor(Number(x)):0);
const format=x=>new Intl.NumberFormat('ru-RU').format(n(x));
const boxNames={club:'Импульс',neon:'Неон',elite:'Элита'};
let lastMatch=null;
function stat(){return window.LeuraOnline?.getProfile?.()||null;}
function steps(value,total){
 const v=Math.min(total,n(value));
 return '<div class="leura-drop-steps" role="progressbar" aria-valuemin="0" aria-valuemax="'+total+'" aria-valuenow="'+v+'" aria-label="Прогресс до гарантированного кейса">'+
   Array.from({length:total},(_,i)=>'<i'+(i<v?' class="filled"':'')+'></i>').join('')+'</div>';
}
function level(label,value,levels){
 const current=n(value),completed=levels.filter(x=>x<=current).length,target=levels.find(x=>x>current)||levels.at(-1),start=levels.filter(x=>x<=current).at(-1)||0;
 const progress=completed===levels.length?100:Math.min(100,Math.max(0,Math.round((current-start)*100/(target-start))));
 return '<div class="leura-path-goal '+(completed===levels.length?'complete':'')+'">'+
  '<div class="leura-path-top"><strong>'+escape(label)+'</strong><span>'+completed+'/'+levels.length+' этапов</span></div>'+
  '<div class="leura-path-line"><span style="width:'+progress+'%"></span></div>'+
  '<small>'+format(current)+' / '+format(target)+(completed===levels.length?' · Пройдено ✓':'')+'</small></div>';
}
function ensure(){
 const card=$('#resultModal .result-card');
 if(card&&!$('#leuraResultJourney')){
  const section=document.createElement('section');section.id='leuraResultJourney';section.className='leura-result-journey';
  section.setAttribute('aria-live','polite');section.hidden=true;
  const before=$('#resultCases')||$('#playAgainBtn');
  card.insertBefore(section,before);
 }
 const vault=$('#supplyCases [data-club-panel="vault/browse"]');
 if(vault&&!$('#leuraVaultJourney')){
  const element=document.createElement('section');element.id='leuraVaultJourney';element.className='leura-vault-journey';
  const after=$('#caseGrid');
  if(after)after.after(element);else vault.append(element);
 }
 const panel=$('[data-club-panel="profile/titles"]');
 if(panel&&!$('#leuraPlayerPath')){
  const section=document.createElement('section');section.id='leuraPlayerPath';section.className='leura-player-path';
  const target=$('#achievementGrid');
  if(target)panel.insertBefore(section,target);else panel.append(section);
 }
}
function result(d){
 ensure();lastMatch=d;
 const modal=$('#resultModal'),node=$('#leuraResultJourney');
 if(!node||!modal)return;
 modal.classList.toggle('leura-result-victory',!!d.win&&!d.void);
 modal.classList.toggle('leura-result-draw',!!d.draw&&!d.void);
 const r=d.record;
 if(d.void||d.friendly){node.hidden=true;return;}
 const prefix=d.practice?'<strong class="leura-result-heading">Тренировочный матч завершён</strong>':'<strong class="leura-result-heading">Твои награды</strong>';
 if(d.practice){
   const amount=n(d.localReward);
   node.innerHTML=prefix+'<p>+ '+format(amount)+' тренировочных лэйров · без изменения рейтинга.</p>';
   node.hidden=false;return;
 }
 if(!r){node.hidden=true;return;}
 const drop=r.drop&&typeof r.drop.box_id==='string'?r.drop.box_id:null;
 const won=drop?'<div class="leura-drop-earned"><span aria-hidden="true">✦</span><strong>НОВЫЙ КЕЙС: '+escape(boxNames[drop]||drop.toUpperCase())+'</strong></div><p>Кейс начислен сервером. Открой его в разделе «Кейсы».</p>':'';
 const pity=n(r.dropProgress);
 const progress=drop?'':(n(r.reward)>0?'<div class="leura-pity-copy"><span>До гарантированного кейса</span><b>'+Math.max(1,5-pity)+' подходящих матчей</b></div>'+steps(pity,5):'<p>В этом матче кейс не начислен. Условия наград — в разделе «Кейсы».</p>');
 node.innerHTML=prefix+(drop?won:progress);
 node.hidden=false;
}
function renderVault(){
 ensure();
 const node=$('#leuraVaultJourney'),me=stat();
 if(!node)return;
 if(!me){node.innerHTML='<span class="leura-caption">Войди через Telegram, чтобы отслеживать награды за матч.</span>';return;}
 const pity=Math.min(4,n(me.stats?.dropPity)),cases=Object.values(me.stats?.cases||{}).reduce((a,b)=>a+n(b),0);
 node.innerHTML='<div class="leura-vault-head"><strong>Путь к следующему кейсу</strong><span>Сохранено кейсов: '+format(cases)+'</span></div>'+
   steps(pity,5)+'<p>До гарантии: <b>'+Math.max(1,5-pity)+' подходящих матчей</b>. На каждом из них шанс выпадения 20%. При выпадении счётчик сбрасывается.</p>';
}
function renderCollection(){
 const grid=$('#caseGrid'),me=stat(),catalog=window.LeuraOnline?.getCatalog?.();
 if(!grid||!catalog)return;
 const boxCard=grid.querySelector('.case-card');
 if(!boxCard)return;
 const box=catalog.boxes?.find(x=>x.id===boxCard.dataset.case);
 if(!box||!Array.isArray(box.rewards))return;
 let host=boxCard.querySelector('.leura-vault-collection');
 if(!host){host=document.createElement('div');host.className='leura-vault-collection';const heading=boxCard.querySelector('.case-heading');if(heading)heading.after(host);else boxCard.append(host);}
 const ids=[...new Set(box.rewards.map(x=>x.item_id))],owned=new Set(me?.owned||me?.inventory||[]);
 const got=ids.filter(id=>owned.has(id)).length;
 const percent=ids.length?Math.round(got*100/ids.length):0;
 host.innerHTML='<span><b>Собрано из кейса</b><strong>'+got+' / '+ids.length+'</strong></span>'+
 '<div class="leura-collection-track"><i style="width:'+percent+'%"></i></div>'+
 '<small>'+(got===ids.length?'Все предметы собраны ✓':'Открой кейс, чтобы пополнить коллекцию')+'</small>';
}
const featuredSets=[
 {title:'Зверята',symbol:'🐾',ids:['puck-fox','puck-corgi','puck-axolotl','puck-frog']},
 {title:'Легенды',symbol:'🐉',ids:['puck-panther','puck-dragon','puck-mask','puck-globe']},
 {title:'Космос и стиль',symbol:'🌙',ids:['puck-moon','puck-koi','puck-vinyl','puck-pop']},
 {title:'Энергия',symbol:'⚡',ids:['puck-turbine','puck-ninja','puck-apex','puck-lucky']}
];
function setsGallery(items,owned){
 const ids=new Set(items.map(item=>item.id));
 const cards=featuredSets.map(set=>{
  const pool=set.ids.filter(id=>ids.has(id));
  if(!pool.length)return '';
  const count=pool.filter(id=>owned.has(id)).length,pct=Math.round(100*count/pool.length);
  const title='<strong>'+set.symbol+' '+escape(set.title)+'</strong>';
  const pieces=pool.map(id=>'<i class="'+(owned.has(id)?'collected':'')+'" title="'+escape(items.find(item=>item.id===id)?.name||id)+'" aria-label="'+escape(items.find(item=>item.id===id)?.name||id)+(owned.has(id)?' — в коллекции':' — не получено')+'"></i>').join('');
  return '<article class="leura-featured-set"><div class="leura-featured-set-head">'+title+'<span>'+count+'/'+pool.length+'</span></div>'+
   '<div class="leura-featured-pieces">'+pieces+'</div><div class="leura-collection-track"><i style="width:'+pct+'%"></i></div>'+
   '<small>'+(count===pool.length?'Серия собрана ✓':'Не хватает '+(pool.length-count)+' предметов')+'</small></article>';
 }).filter(Boolean).join('');
 return cards?'<section class="leura-featured-sets"><div class="leura-featured-title"><h4>Тематические серии</h4><small>Собирай оформления шайб</small></div><div class="leura-featured-grid">'+cards+'</div></section>':'';
}
function renderPath(){
 ensure();const host=$('#leuraPlayerPath'),me=stat();
 if(!host)return;
 if(!me){host.innerHTML='<div class="leura-caption">Твой путь коллекционера появится после подключения аккаунта.</div>';return;}
 const s=me.stats||{},catalog=window.LeuraOnline?.getCatalog?.();
 const owned=new Set(me.owned||me.inventory||[]);
 const available=(catalog?.items||[]).filter(x=>x.for_sale!==false&&x.type!=='surround');
 const total=available.length,ownedCount=available.filter(x=>owned.has(x.id)).length;
 host.innerHTML='<header><span>МОЙ ПРОГРЕСС</span><h3>Путь коллекционера</h3><p>Достижения по подтверждённым сетевым матчам и предметам в аккаунте.</p></header>'+
 '<div class="leura-path-grid">'+level('Сыгранные матчи',s.matches,[1,10,50,100])+
 level('Победы',s.wins,[1,5,20,50])+level('Забитые голы',s.goalsFor,[5,25,100,250])+
 '<div class="leura-path-goal"><div class="leura-path-top"><strong>Коллекция предметов</strong><span>'+format(ownedCount)+' / '+format(total)+'</span></div><div class="leura-path-line"><span style="width:'+(total?Math.round(100*ownedCount/total):0)+'%"></span></div><small>Уже в твоей коллекции</small></div></div>'+
 setsGallery(catalog?.items||[],owned)+
 '<p class="leura-path-note">Это достижения и цели, не отдельные выплаты. Кейсы и лэйры начисляются по правилам сервера.</p>';
}
function refresh(){ensure();renderVault();renderCollection();renderPath();}
document.addEventListener('leura:match-result',event=>result(event.detail||{}));
window.addEventListener('leura:account',refresh);
window.addEventListener('leura:catalog',refresh);
const grid=$('#caseGrid');
if(grid)new MutationObserver(renderCollection).observe(grid,{childList:true});
document.addEventListener('click',event=>{
 if(event.target.closest('[data-open-section="cases"],[data-pick-case],[data-supply="cases"]'))queueMicrotask(refresh);
 if(event.target.closest('[data-club-tab][data-tab-key="titles"],[data-view="profile"]'))queueMicrotask(refresh);
});
window.LeuraEngagement={refresh,renderResult:result};
refresh();
})();