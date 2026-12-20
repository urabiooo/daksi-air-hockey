/* LEURA 0.30: visible daily quests + real cosmetic crafting.
 * Server owns every claimed reward, shard and equipped item. */
(()=>{
'use strict';
const $=q=>document.querySelector(q);
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
const nice=n=>new Intl.NumberFormat('ru-RU').format(Math.max(0,Number(n)||0));
const safe=s=>/^#[0-9a-f]{6}$/i.test(s||'')?s:'#58c9ff';
const online=()=>window.LeuraOnline;
let state=null,missionError='',loading=false,busy=false,craftingBusy=false,showAll=false,requestEpoch=0;
const icons={play_two:'🎮',goals_five:'🎯',win_two:'🏆'};
const rewardText=r=>r?.kind==='layrs'?'+'+nice(r.amount)+' лэйров':r?.kind==='fragments'?'+'+nice(r.amount)+' фрагментов':r?.kind==='case'?'Кейс «Импульс»':'Награда';
const getUser=()=>online()?.getProfile?.();
function toast(message){const node=$('#toast');if(node){node.textContent=message;node.classList.add('show');setTimeout(()=>node.classList.remove('show'),3500);}}
function ensure(){
 const lobby=$('#arenaLobby');
 if(lobby&&!$('#leuraToday')){
  const section=document.createElement('section');section.id='leuraToday';section.className='leura-today';
  section.innerHTML='<header class="leura-today-heading"><div><span class="leura-today-kicker">LEURA / ЕЖЕДНЕВНЫЕ ЦЕЛИ</span><h2>Сегодня на льду</h2><p>Играй, выполняй задания и забирай настоящие награды.</p></div><button type="button" class="leura-mini-refresh" data-leura-reload aria-label="Обновить задания">↻</button></header>'+
   '<div class="leura-missions-list" id="leuraMissions"><div class="leura-empty">Подключаем задания…</div></div>';
  const details=document.createElement('details');
  const summary=document.createElement('summary');
  summary.textContent='Ежедневные задания';
  const heading=section.querySelector('header');
  heading.querySelector('div').remove();
  details.append(summary,...section.children);section.append(details);
  const before=lobby.querySelector('.club-secondary');
  if(before)before.after(section);else lobby.append(section);
 }
 const wardrobe=$('#cozyWardrobe');
 if(wardrobe&&!$('#leuraOnlineOutfits')){
  const section=document.createElement('section');
  section.id='leuraOnlineOutfits';
  section.className='leura-online-outfits';
  section.innerHTML='<div class="leura-today-heading"><div><span class="leura-today-kicker">ДЛЯ СЕТЕВЫХ МАТЧЕЙ</span><h3>Любимые комплекты аккаунта</h3><p>Три сохранённых образа. Доступны при следующем входе через Telegram.</p></div></div>'+
   '<div class="leura-outfit-slots" id="leuraOutfitSlots"></div>';
  wardrobe.append(section);
 }
 const collection=$('#arenaCollection');
 if(collection&&!$('#leuraCrafting')){
  const section=document.createElement('section');section.id='leuraCrafting';section.className='leura-crafting';
  section.innerHTML='<header class="leura-today-heading"><div><span class="leura-today-kicker">МОЯ КОЛЛЕКЦИЯ</span><h2>Мастерская косметики</h2><p>Фрагменты получаются за задания и повторы из заработанных кейсов.</p></div><div class="leura-fragment-balance"><b id="leuraFragments">0</b><small>✦ фрагментов</small></div></header>'+
  '<div id="leuraCraftGrid" class="leura-craft-grid"></div><button type="button" id="leuraCraftAll" class="leura-more-items" data-leura-more hidden>Показать ещё</button>';
  const before=collection.querySelector('.gear-groups');
  if(before)before.before(section);else collection.append(section);
 }
}
function missionMarkup(task){
 const progress=Math.min(task.goal,Math.max(0,task.progress)),percent=Math.round(100*progress/task.goal);
 const action=task.claimed?'Получено ✓':task.completed?'Забрать':'В процессе';
 const disabled=!task.completed||task.claimed||busy;
 return '<article class="leura-mission '+(task.claimed?'done':task.completed?'ready':'')+'">'+
 '<span class="leura-mission-symbol" aria-hidden="true">'+(icons[task.id]||'✦')+'</span>'+
 '<div class="leura-mission-content"><strong>'+escape(task.name)+'</strong><p>'+escape(task.description)+'</p>'+
 '<div class="leura-mission-track"><span style="width:'+percent+'%"></span></div>'+
 '<small>'+progress+' / '+task.goal+' · '+escape(rewardText(task.reward))+'</small></div>'+
 '<button type="button" data-leura-claim="'+escape(task.id)+'" '+(disabled?'disabled':'')+'>'+action+'</button></article>';
}
function renderMissions(){
 ensure();const host=$('#leuraMissions');if(!host)return;
 const user=getUser();
 if(!user){host.innerHTML='<div class="leura-empty">Задания доступны в сетевом аккаунте Telegram. Тренировка работает отдельно.</div>';return;}
 if(!state){host.innerHTML='<div class="leura-empty">'+(missionError?escape(missionError):'Загружаем достижения сегодняшнего дня…')+'</div>';return;}
 host.innerHTML=state.tasks.map(missionMarkup).join('');
 const done=state.tasks.filter(t=>t.claimed).length,heading=$('#leuraToday summary');
 const ready=state.tasks.filter(t=>t.completed&&!t.claimed).length;
 if(heading)heading.textContent=ready?'Забрать награды · '+ready:'Задания · '+done+'/'+state.tasks.length;
 const news=$('#taskNews45');
 if(news)news.textContent=ready?'Наград доступно · '+ready:'Получено · '+done+' / '+state.tasks.length;
 const shortcut=$('#arenaLobby .club-supply .shortcut-copy small');
 const left=5-Math.min(4,Math.max(0,Number(getUser()?.stats?.dropPity)||0));
 if(shortcut)shortcut.textContent='До кейса: '+left+' матч.';
}
async function load(){
 ensure();
 if(loading||busy)return;
 const client=online();
 if(!client)return;
 loading=true;
 const epoch=++requestEpoch;
 try{
  await client.ready;
  if(!getUser()){state=null;return;}
  const result=await client.request('/api/missions');
  if(epoch===requestEpoch){state=result;missionError='';}
 }catch(e){if(epoch===requestEpoch){state=null;missionError='Задания недоступны: '+e.message;}}
 finally{loading=false;if(epoch===requestEpoch)renderMissions();}
}
async function claim(id,button){
 if(busy||!state||!state.tasks.some(t=>t.id===id&&t.completed&&!t.claimed))return;
 const u=getUser();if(!u)return;
 busy=true;button.disabled=true;
 const key='mission:'+state.day+':'+id+':'+u.id;
 try{
  const result=await online().request('/api/missions/claim',{method:'POST',headers:{'Idempotency-Key':key},body:{mission_id:id}});
  state=result.missions;
  toast('Награда получена: '+rewardText(result.reward));
  await online().refresh().catch(()=>{});
  window.DaksiArena?.onReward?.();
 }catch(e){toast(e.message);}
 finally{busy=false;renderMissions();renderCraft();}
}
function renderOutfits(){
 ensure();
 const host=$('#leuraOutfitSlots');if(!host)return;
 const user=getUser(),catalog=online()?.getCatalog?.();
 if(!user){host.innerHTML='<div class="leura-empty">Войди через Telegram, чтобы сохранять сетевые комплекты.</div>';return;}
 const items=catalog?.items||[],slots=Array.isArray(user.stats?.loadouts)?user.stats.loadouts:[];
 host.innerHTML=Array.from({length:3},(_,i)=>{
  const gear=slots[i]?.gear,labels=gear?['puck','paddle','trail','arena'].map(type=>items.find(x=>x.id===gear[type])?.name).filter(Boolean):[];
  return '<article class="leura-outfit-slot"><span class="leura-today-kicker">ОБРАЗ '+(i+1)+'</span>'+
   '<strong>'+(gear?'Сохранённый комплект':'Пустой слот')+'</strong>'+
   '<p>'+(gear?escape(labels.join(' · ')||'Экипировка аккаунта'):'Сохрани текущий стиль сетевых матчей.')+'</p>'+
   '<div class="leura-outfit-actions"><button data-leura-save-outfit="'+i+'" type="button">Сохранить</button>'+
   (gear?'<button data-leura-apply-outfit="'+i+'" type="button">Надеть</button>':'')+'</div></article>';
 }).join('');
}
async function outfitOperation(kind,index,button){
 if(busy||craftingBusy||![0,1,2].includes(index))return;
 const user=getUser();if(!user)return;
 craftingBusy=true;button.disabled=true;
 const url=kind==='save'?'/api/collection/outfits/save':'/api/collection/outfits/apply';
 const pending='leura.outfit.'+user.id+'.'+kind+'.'+index;
 let key;try{key=sessionStorage.getItem(pending);}catch{}
 if(!key){key=crypto.randomUUID?.()||('outfit:'+Date.now()+':'+Math.random().toString(36).slice(2));try{sessionStorage.setItem(pending,key);}catch{}}
 try{
  await online().request(url,{method:'POST',headers:{'Idempotency-Key':key},body:{slot:index}});
  try{sessionStorage.removeItem(pending);}catch{}
  await online().refresh();
  if(kind==='apply')window.dispatchEvent(new Event('leura:equipped-account'));
  toast(kind==='save'?'Комплект '+(index+1)+' сохранён в аккаунте.':'Комплект '+(index+1)+' надет для сетевых матчей.');
 }catch(e){if(e.status>=400&&e.status<500){try{sessionStorage.removeItem(pending);}catch{}}toast(e.message);}
 finally{craftingBusy=false;renderOutfits();}
}
function candidateItems(){
 const catalog=online()?.getCatalog?.(),u=getUser();
 if(!catalog||!u)return [];
 const prices=catalog.crafting?.costs||{},owned=new Set(u.owned||u.inventory||[]);
 const featured=['puck-fox','puck-pop','puck-dragon','puck-panther','paddle-nova','trail-photon','arena-frost'];
 return (catalog.items||[]).filter(item=>!owned.has(item.id)&&item.for_sale!==false&&
  ['puck','paddle','trail','arena'].includes(item.type)&&Number(prices[item.rarity])>0)
 .sort((a,b)=>{
  const fa=featured.indexOf(a.id),fb=featured.indexOf(b.id);
  if(fa>=0||fb>=0)return (fa<0?999:fa)-(fb<0?999:fb);
  return Number(prices[a.rarity])-Number(prices[b.rarity])||a.name.localeCompare(b.name,'ru');
 });
}
function renderCraft(){
 ensure();
 const host=$('#leuraCraftGrid');if(!host)return;
 const user=getUser(),catalog=online()?.getCatalog?.();
 const fragments=Math.max(0,Number(user?.stats?.fragments)||0);
 const total=$('#leuraFragments');if(total)total.textContent=nice(fragments);
 const all=candidateItems();
 if(!user||!catalog){host.innerHTML='<div class="leura-empty">Войди через Telegram, чтобы собирать косметику.</div>';return;}
 if(!all.length){host.innerHTML='<div class="leura-empty">Все доступные предметы уже собраны. Отличная коллекция!</div>';return;}
 const visible=showAll?all:all.slice(0,8);
 host.innerHTML=visible.map(item=>{
  const cost=catalog.crafting?.costs?.[item.rarity],allowed=fragments>=cost&&!craftingBusy;
  const art=window.LeuraStudio?.itemArt?.(item)||'<span class="leura-craft-fallback">✦</span>';
  return '<article class="leura-craft-card" style="--item-glow:'+safe(item.color)+'">'+
   '<div class="leura-craft-art">'+art+'</div><strong>'+escape(item.name)+'</strong>'+
   '<small>'+escape(item.rarity)+' · '+escape(item.type==='puck'?'Шайба':item.type==='paddle'?'Бита':item.type==='trail'?'След':'Поле')+'</small>'+
   '<button type="button" data-leura-craft="'+escape(item.id)+'" '+(!allowed?'disabled':'')+'>'+
   '✦ '+nice(cost)+(allowed?' · Собрать':' · Не хватает')+'</button></article>';
 }).join('');
 const more=$('#leuraCraftAll');if(more){more.hidden=all.length<=8;more.textContent=showAll?'Свернуть':'Все предметы · '+nice(all.length);}
}
async function craft(id,button){
 if(craftingBusy)return;
 const item=candidateItems().find(item=>item.id===id);if(!item)return;
 craftingBusy=true;button.disabled=true;
 const user=getUser();
 const pending='leura.craft.pending.'+user.id+'.'+id;
 let key;try{key=sessionStorage.getItem(pending);}catch{}
 if(!key){key=crypto.randomUUID?.()||('craft:'+Date.now()+':'+Math.random().toString(36).slice(2));try{sessionStorage.setItem(pending,key);}catch{}}
 try{
  const result=await online().request('/api/collection/craft',{method:'POST',headers:{'Idempotency-Key':key},body:{item_id:id}});
  try{sessionStorage.removeItem(pending);}catch{}
  toast('Создан предмет: '+result.item.name+' · −'+nice(result.cost)+' фрагментов');
  await online().refresh();
  window.DaksiArena?.onReward?.();
  renderCraft();
 }catch(e){if(e.status>=400&&e.status<500){try{sessionStorage.removeItem(pending);}catch{}}toast(e.message);}
 finally{craftingBusy=false;renderCraft();}
}
document.addEventListener('click',e=>{
 const button=e.target.closest('button');
 if(!button)return;
 if(button.dataset.leuraClaim){void claim(button.dataset.leuraClaim,button);return;}
 if(button.dataset.leuraCraft){void craft(button.dataset.leuraCraft,button);return;}
 if(button.hasAttribute('data-leura-save-outfit')){void outfitOperation('save',Number(button.dataset.leuraSaveOutfit),button);return;}
 if(button.hasAttribute('data-leura-apply-outfit')){void outfitOperation('apply',Number(button.dataset.leuraApplyOutfit),button);return;}
 if(button.hasAttribute('data-leura-reload')){void load();return;}
 if(button.hasAttribute('data-leura-more')){showAll=!showAll;renderCraft();return;}
 if(button.dataset.view==='collection')queueMicrotask(renderCraft);
});
window.addEventListener('leura:account',()=>{renderCraft();renderOutfits();void load();});
window.addEventListener('leura:catalog',()=>{renderCraft();renderOutfits();void load();});
document.addEventListener('leura:match-result',()=>{setTimeout(()=>void load(),650);});
window.LeuraQuests={load,renderMissions,renderCraft,renderOutfits};
ensure();renderMissions();renderCraft();renderOutfits();
void load();
})();