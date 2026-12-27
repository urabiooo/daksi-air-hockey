/* Server-synchronised player outfits. Practice presets remain local and separate. */
(()=> {
 'use strict';
 const $=selector=>document.querySelector(selector);
 const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const kinds=['puck','paddle','trail','arena'];
 const labels={puck:'Шайба',paddle:'Бита',crest:'Накладка',trail:'След',arena:'Поле'};
 let busy=null,renderQueued=false;
 function account(){return window.LeuraOnline?.getProfile?.();}
 function catalog(){return window.LeuraOnline?.getCatalog?.()?.items||[];}
 function ensure(){
  const wardrobe=$('#cozyWardrobe');
  if(!wardrobe||$('#accountLoadouts'))return;
  const section=document.createElement('section');
  section.id='accountLoadouts';section.className='account-loadouts';
  section.setAttribute('aria-labelledby','accountLoadoutTitle');
  section.innerHTML='<div class="account-loadout-heading"><div><span class="account-loadout-eyebrow">LEURA ONLINE / CLOUD SAVE</span><h3 id="accountLoadoutTitle">Сетевые комплекты</h3><p>Три образа, которые сохраняются в аккаунте и доступны на любом устройстве.</p></div><span class="account-loadout-sync" id="accountLoadoutSync">СИНХРОНИЗАЦИЯ</span></div><div class="account-loadout-grid" id="accountLoadoutSlots"></div>';
  wardrobe.append(section);
 }
 function itemFor(id){return catalog().find(item=>item.id===id);}
 function sameGear(a,b){return !!a&&!!b&&['armor','emote','goal'].every(k=>a.flair?.[k]===b.flair?.[k])&&JSON.stringify(a.design)===JSON.stringify(b.design)&&[...kinds,'crest','edge'].every(k=>a[k]===b[k]);}
 function gearMarkup(gear){
  if(!gear)return '<div class="account-loadout-empty-art">LEURA<br><small>NO PRESET</small></div>';
  return '<div class="account-loadout-art">'+(gear.crest?[...kinds,'crest']:kinds).map(kind=>{
   const item=itemFor(gear[kind]);
   return '<div class="account-loadout-piece" title="'+esc(labels[kind]+': '+(item?.name||'Недоступно'))+'">'+
    (item?(window.LeuraStudio?.itemArt?.(item)||'<span class="account-loadout-missing">?</span>'):'<span class="account-loadout-missing">?</span>')+
    '<small>'+esc(labels[kind])+'</small></div>';
  }).join('')+'</div>';
 }
 function render(){
  ensure();
  const host=$('#accountLoadoutSlots'),me=account(),items=catalog();
  if(!host)return;
  if(!me){
   host.innerHTML='<div class="account-loadout-empty"><b>Твоя сетевая коллекция ждёт тебя</b><span>Открой LEURA через Telegram, чтобы сохранять и менять образы на всех устройствах.</span></div>';
   $('#accountLoadoutSync').textContent='НУЖЕН АККАУНТ';return;
  }
  if(!items.length){
   host.innerHTML='<div class="account-loadout-empty">Загружаем каталог экипировки…</div>';
   $('#accountLoadoutSync').textContent='ЗАГРУЗКА';return;
  }
  const slots=Array.isArray(me.stats?.loadouts)?me.stats.loadouts:[];
  const current=me.equipped||{};
  host.innerHTML=Array.from({length:3},(_,i)=>{
   const slot=slots[i],gear=slot?.gear,valid=gear&&(!gear.crest||me.owned.includes(gear.crest))&&kinds.every(k=>itemFor(gear[k])?.type===k&&(me.owned||[]).includes(gear[k]));
   const equipped=sameGear(gear,current);
   const names=gear?kinds.map(k=>itemFor(gear[k])?.name||'Недоступный предмет'):[];
   for(const key of window.LeuraFlair.slots){
    const part=window.LeuraFlair.byId.get(gear?.flair?.[key]);if(part)names.push(part[key]);
   }
   const date=slot?.at?new Date(slot.at).toLocaleDateString('ru-RU',{day:'2-digit',month:'short',year:'numeric'}):'Пустой слот';
   return '<article class="account-loadout-card '+(equipped?'is-current':'')+'">'+
    '<div class="account-loadout-card-top"><span>ОБРАЗ 0'+(i+1)+'</span><span>'+(equipped?'АКТИВЕН':slot?'СОХРАНЁН':'СВОБОДЕН')+'</span></div>'+
    gearMarkup(gear)+
    '<div class="account-loadout-card-copy"><strong>'+(slot?'Комплект №'+(i+1):'Свободный слот')+'</strong><p>'+(slot?esc(names.join(' · ')): 'Сохрани текущую экипировку в один тап.')+'</p><small>'+esc(date)+'</small></div>'+
    '<div class="account-loadout-actions"><button type="button" class="account-loadout-save" data-account-loadout-save="'+i+'" '+(busy!==null?'disabled':'')+'>'+(slot?'ОБНОВИТЬ ОБРАЗ':'СОХРАНИТЬ ОБРАЗ')+'</button>'+
    '<button type="button" class="account-loadout-apply" data-account-loadout-apply="'+i+'" '+(!valid||equipped||busy!==null?'disabled':'')+'>'+(equipped?'УЖЕ НАДЕТО':'НАДЕТЬ')+'</button></div></article>';
  }).join('');
  $('#accountLoadoutSync').textContent=busy===null?'СИНХРОНИЗИРОВАНО':'СОХРАНЯЕМ…';
 }
 async function operate(slot,action){
  const me=account();
  if(!me||busy!==null||!Number.isInteger(slot)||slot<0||slot>2)return;
  const api=window.LeuraOnline;
  if(!api?.request||!api?.refresh)return;
  busy=slot;render();
  try{
   await api.ready;
   await api.request('/api/collection/outfits/'+(action==='save'?'save':'apply'),{
    method:'POST',body:{slot},
    headers:{'Idempotency-Key':crypto.randomUUID?.()||('outfit-'+slot+'-'+Date.now())}
   });
   await api.refresh();
   api.notify(action==='save'?'Образ сохранён в аккаунте.':'Комплект экипировки применён.');
  }catch(error){api.notify(error.message||'Не удалось выполнить операцию.');}
  finally{busy=null;render();}
 }
 document.addEventListener('click',event=>{
  const button=event.target.closest('[data-account-loadout-save],[data-account-loadout-apply]');
  if(!button)return;
  const slot=Number(button.dataset.accountLoadoutSave??button.dataset.accountLoadoutApply);
  const action=button.hasAttribute('data-account-loadout-save')?'save':'apply';
  void operate(slot,action);
 });
 window.addEventListener('leura:account',render);
 window.addEventListener('leura:catalog',render);
 document.addEventListener('leura:practice-update',()=>{if(!renderQueued){renderQueued=true;queueMicrotask(()=>{renderQueued=false;render();});}});
 window.LeuraAccountLoadouts={refresh:render};
 render();
 window.LeuraOnline?.ready?.then(render).catch(()=>render());
})();
