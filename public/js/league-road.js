/* A single interactive league map, derived from the authoritative RP ladder. */
(()=>{
 'use strict';
 const $=s=>document.querySelector(s),R=window.LeuraRanks,api=window.LeuraOnline;
 const road=$('#rankRoad'),panel=$('.rank-journey'),scroller=$('.arena-content');
 const profile=()=>api.getProfile(),rank=()=>R.rank(profile()?.rating||0);
 const roman=n=>['','X','XX','XXX','XL','L'][Math.floor(n/10)]+['','I','II','III','IV','V','VI','VII','VIII','IX'][n%10];
 const num=n=>n.toLocaleString('ru-RU');
 const pending=()=>profile()?.stats?.leaguePending||[];
 let selected=rank().tierIndex,claiming=false,account=profile()?.id;
 function arrange(){
  if(account!==profile()?.id){account=profile()?.id;selected=rank().tierIndex}
  const prevTop=scroller.scrollTop;
  for(const stop of road.children){
   const tier=R.TIERS.find(t=>t.id===stop.dataset.tier);
   const grid=stop.querySelector('.stage-grid');
   if(!grid||grid.querySelector('.skyScene'))continue;
   const cells=[...grid.children];
   const index=tier.index>1?tier.index-1:0;
   stop.style.setProperty('--worldX',(index%3)*50+'%');
   stop.style.setProperty('--worldY',Math.floor(index/3)*50+'%');
   const count=Math.ceil(cells.length/4);
   for(let k=0;k<count;k++){
    const group=document.createElement('div');
    group.className='skyScene';
    const lo=Math.floor(k*cells.length/count),hi=Math.floor((k+1)*cells.length/count);
    group.dataset.size=hi-lo;
    for(let i=lo;i<hi;i++){
     const cell=cells[i],g=R.ROAD[tier.firstOrdinal+i-1],button=cell.querySelector('button');
     if(!button)continue;
     const collect=pending().includes(g.stage),paid=button.classList.contains('paid46');
     cell.dataset.place=i-lo;cell.dataset.kind=g.kind;
     cell.classList.toggle('collectible',collect);
     const art=button.querySelector('.art46'),title=button.querySelector('b').textContent;
     const label=tier.name+' '+roman(g.division);
     button.title=title;
     button.setAttribute('aria-label',label+' · '+title+' · '+g.threshold+' RP · '+(collect?'Забрать':paid?'Получено':'Закрыто'));
     if(g.kind==='starter')art.innerHTML=LeuraStudio.itemArt({id:'paddle-ion',type:'paddle',color:'#72bce8'});
     button.replaceChildren(art);
     const plaque=document.createElement('span');plaque.className='skyPlaque';
     plaque.innerHTML='<b>'+(tier.index===9?'Гипер<br>Чемпион '+roman(g.division):label)+'</b><small>'+num(g.threshold)+' RP</small><i aria-hidden="true" class="'+(paid?'skyCheck':collect?'skyReady':'skyLock')+'">'+(paid?'✓':'')+'</i>';
     button.append(plaque);
     if(g.amount){
      const qty=document.createElement('span');qty.className='skyQty';qty.textContent='×'+g.amount;button.append(qty);
     }
     if(collect){
      const claim=document.createElement('span');claim.className='skyCollect';claim.textContent='Забрать';button.append(claim);
     }
     group.append(cell);
    }
    grid.prepend(group);
   }
  }
  select(selected,false);
  scroller.scrollTop=prevTop;
 }
 function select(index,scroll=true,stage){
  if(!R.TIERS[index])return;
  selected=index;
  const t=R.TIERS[index],r=rank(),rating=profile()?.rating||0;
  for(const el of road.children){
   const visible=el.dataset.tier===t.id;
   el.hidden=!visible;el.open=visible;
  }
  $('#skyRoad').style.setProperty('--skyTone',t.color);
  for(const [id,shift] of [['#skyPrev',-1],['#skyNext',1]]){
   const b=$(id),dest=R.TIERS[index+shift];
   b.disabled=!dest;b.innerHTML=dest?(shift<0?'‹ <span>'+dest.name+'</span>':'<span>'+dest.name+'</span> ›'):'';
   b.setAttribute('aria-label',dest?.name||'Конец пути');
  }
  $('#skyLeague').innerHTML=LeuraCompetitive.emblem({rankId:t.id})+'<span>'+t.name+'</span>';
  $('#skyPoints').textContent=num(rating)+' RP';
  const canProgress=index===r.tierIndex&&!r.maxRank;
  const earned=(profile()?.stats?.leagueStage||1)>=t.firstOrdinal+t.stages-1;
  const missing=t.base-rating;
  $('#skyGap').textContent=canProgress?(r.division<t.stages?'До '+roman(r.division+1)+' ступени ':'До новой лиги ')+num(r.nextRating-rating)+' RP':
    earned?'Лига пройдена':missing>0?'До лиги '+num(missing)+' RP':'Высшая ступень';
  $('.skyProgress i span').style.width=100*(index===r.tierIndex?r.progress:earned?1:Math.max(0,Math.min(1,rating/t.base)))+'%';
  const list=pending();$('#skyPending').hidden=!list.length;
  $('#skyPending').textContent='Забрать · '+list.length;
  if(scroll){
   const dest=stage|| (index===r.tierIndex?r.stageOrdinal:t.firstOrdinal);
   const scene=road.querySelector('[data-prize46="'+dest+'"]')?.closest('.skyScene');
   scroller.scrollTop=0;
   if(scene)scroller.scrollTop=Math.max(0,scene.getBoundingClientRect().top-scroller.getBoundingClientRect().top-$('#skyHead').offsetHeight);
  }
 }
 function home(){select(rank().tierIndex)}
 function jump(id){select(R.TIERS.findIndex(t=>t.id===id))}
 $('#skyMe').onclick=home;
 $('#skyPending').onclick=()=>{const stage=pending()[0];if(stage)select(R.TIERS.findIndex(t=>t.id===R.ROAD[stage-1].tier),true,stage)};
 $('#skyLeague').onclick=()=>$('#route45').scrollIntoView({block:'center'});
 $('#skyBack').onclick=()=>{LeuraClubhouse.show('rating','leaders');scroller.scrollTop=0};
 $('#skyPrev').onclick=()=>select(selected-1);
 $('#skyNext').onclick=()=>select(selected+1);
 road.addEventListener('click',async e=>{
  const b=e.target.closest('.collectible [data-prize46]');
  if(!b)return;
  e.stopPropagation();if(claiming)return;
  const stage=Number(b.dataset.prize46);
  claiming=true;b.disabled=true;
  try{
   const result=await api.request('/api/league/claim',{method:'POST',body:{stage},headers:{'Idempotency-Key':'leagueroad.'+stage}});
   const g=result.prize;
   api.notify('Получено: '+g.amount+(g.kind==='layrs'?' лэйров':' фрагм.'));
   DaksiArena.onReward();
  }catch(error){api.notify(error.message)}
  finally{
   try{await api.refresh()}catch{api.notify('Обнови профиль, чтобы проверить награду.')}
   claiming=false;b.disabled=false;
  }
 });
 new MutationObserver(arrange).observe(road,{childList:true});
 new MutationObserver(()=>{if(!panel.hidden&&!$('#arenaRating').hidden)home()}).observe(panel,{attributes:true,attributeFilter:['hidden']});
 document.addEventListener('click',e=>{
  if(e.target.closest('[data-view="rating"]:not([data-road45])')&&!panel.hidden)LeuraClubhouse.show('rating','leaders');
 });
 window.LeuraRoad={jump,home};
 arrange();
})();
