/* LEURA Polar Path — all progression and grants are server authoritative. */
(()=>{
'use strict';
const $=q=>document.querySelector(q);
const chars={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>chars[c]);
const number=n=>new Intl.NumberFormat('ru-RU').format(Number(n)||0);
const boxNames={club:'Импульс',neon:'Неон',elite:'Элита'};
const online=()=>window.LeuraOnline;
let pass=null,filter='all',loading=false,busy=false,message='',previousFocus=null;
function rewardName(r){
 if(r.kind==='layrs')return number(r.amount)+' лэйров';
 if(r.kind==='fragments')return number(r.amount)+' фрагментов';
 if(r.kind==='case')return 'Кейс «'+(boxNames[r.box_id]||r.box_id)+'»';
 if(r.kind==='item')return online()?.getCatalog?.()?.items?.find(i=>i.id===r.item_id)?.name||'Эксклюзив сезона';
 return 'Награда';
}
function notice(text){
 const n=$('#toast');if(n){n.textContent=text;n.classList.add('show');setTimeout(()=>n.classList.remove('show'),3500);}
}
function ensure(){
 const lobby=$('#arenaLobby');
 if(lobby&&!$('#leuraPassShortcut')){
  const node=document.createElement('section');node.id='leuraPassShortcut';node.className='leura-pass-shortcut';
  node.innerHTML='<div class="pass-short-art" aria-hidden="true">❄</div><div class="pass-short-copy">'+
   '<span class="pass-kicker">LEURA / СЕЗОН 01 · БЕСПЛАТНО</span><h2>ЛЕДОВЫЙ ПУТЬ</h2>'+
   '<p>40 уровней · 3 направления · награды за матчи</p><div class="pass-short-meter"><span id="leuraPassMiniMeter"></span></div>'+
   '<small id="leuraPassMiniText">Подключаем прогресс…</small></div>'+
   '<button type="button" data-pass-open>Открыть путь <span aria-hidden="true">›</span></button>';
  const position=lobby.querySelector('.club-secondary');
  if(position)position.after(node);else lobby.append(node);
 }
 if(!$('#leuraPassModal')){
  const node=document.createElement('div');node.id='leuraPassModal';node.className='pass-overlay';node.hidden=true;
  node.setAttribute('role','dialog');node.setAttribute('aria-modal','true');node.setAttribute('aria-labelledby','leuraPassTitle');
  node.innerHTML='<div class="pass-window"><header class="pass-header"><div>'+
   '<span class="pass-kicker">LEURA · СЕЗОН 01 · БЕСПЛАТНО</span>'+
   '<h2 id="leuraPassTitle">❄ ЛЕДОВЫЙ ПУТЬ</h2>'+
   '<p>Зарабатывай XP в сетевых матчах. Все три направления доступны каждому.</p></div>'+
   '<button type="button" class="pass-close" data-pass-close aria-label="Закрыть">×</button></header>'+
   '<section class="pass-progress" id="leuraPassStats"></section>'+
   '<div class="pass-tabs" id="leuraPassTabs" role="group" aria-label="Направления наград"></div>'+
   '<div class="pass-scroll"><section class="pass-section"><div class="pass-section-title"><h3>Награды</h3><small>40 уровней сезона</small></div>'+
   '<div class="pass-levels" id="leuraPassRewards"></div></section>'+
   '<section class="pass-section"><div class="pass-section-title"><h3>Ежедневные испытания</h3><small>Дополнительный сезонный опыт</small></div>'+
   '<div class="pass-tasks" id="leuraPassTasks"></div></section></div>'+
   '<footer class="pass-footer">Награды проверяются сервером. Рейтинг, управление и скорость шайбы не меняются. Подписка — позже.</footer></div>';
  document.body.append(node);
 }
}
function mini(){
 const bar=$('#leuraPassMiniMeter'),label=$('#leuraPassMiniText');
 if(!bar||!label)return;
 bar.style.width=pass?Math.min(100,pass.xp/(pass.maxLevel*pass.xpPerLevel)*100)+'%':'0%';
 label.textContent=pass?'Уровень '+pass.level+' / '+pass.maxLevel+' · '+number(pass.xp)+' XP'+(pass.rewards.some(r=>r.unlocked&&!r.claimed)?' · можно забрать награды':''):
 message||'Войди через Telegram, чтобы сохранять прогресс';
}
function rewardCard(r){
 const ready=r.unlocked&&!r.claimed&&pass.claimable&&!busy;
 const track=pass.tracks.find(t=>t.id===r.track);
 const art=r.kind==='item'&&online()?.getCatalog?.()?.items?.find(i=>i.id===r.item_id);
 const preview=art?window.LeuraStudio?.itemArt?.(art):null;
 const icons={item:'❄',layrs:'◈',fragments:'✦',case:'🎁'};
 const state=r.claimed?'Получено ✓':ready?'Забрать':r.unlocked?'Доступно':'Закрыто';
 return '<article class="pass-reward '+(r.claimed?'claimed ':'')+(ready?'ready ':'')+(r.kind==='item'?'special':'')+'">'+
 '<div class="pass-reward-top"><span>УРОВЕНЬ '+r.level+'</span><span>'+esc(track?.icon||'✦')+'</span></div>'+
 '<div class="pass-reward-art">'+(preview||'<b>'+icons[r.kind]+'</b>')+'</div>'+
 '<strong>'+esc(rewardName(r))+'</strong><small>'+esc(r.kind==='item'?'СЕЗОННЫЙ ЭКСКЛЮЗИВ':track?.title||'Награда')+'</small>'+
 '<button type="button" data-pass-claim="'+r.level+'" '+(!ready?'disabled':'')+'>'+state+'</button></article>';
}
function taskCard(t){
 const ready=t.ready&&!t.claimed&&pass.active&&!busy;
 return '<div class="pass-task '+(ready?'ready':'')+'"><span aria-hidden="true" class="pass-task-icon">'+esc(t.icon)+'</span>'+
 '<div class="pass-task-text"><strong>'+esc(t.name)+'</strong><small>'+esc(t.description)+'</small>'+
 '<div class="pass-task-meter"><span style="width:'+Math.round(100*t.progress/t.goal)+'%"></span></div>'+
 '<small>'+t.progress+' / '+t.goal+' · +'+t.xp+' XP</small></div>'+
 '<button type="button" data-pass-task="'+esc(t.id)+'" '+(!ready?'disabled':'')+'>'+(t.claimed?'Получено ✓':ready?'Забрать':'В процессе')+'</button></div>';
}
function render(){
 ensure();mini();
 const stats=$('#leuraPassStats'),tabs=$('#leuraPassTabs'),rewards=$('#leuraPassRewards'),tasks=$('#leuraPassTasks');
 if(!stats||!tabs||!rewards||!tasks)return;
 if(!pass){
  stats.innerHTML='<div class="pass-empty">'+esc(message||'Подключи Telegram-аккаунт, чтобы открыть сезонные награды.')+
   '<button type="button" data-pass-refresh>Обновить</button></div>';
  tabs.replaceChildren();rewards.replaceChildren();tasks.replaceChildren();return;
 }
 const within=pass.level===pass.maxLevel?pass.xpPerLevel:pass.xp%pass.xpPerLevel;
 const days=Math.max(0,Math.ceil((pass.endAt-pass.serverTime)/86400000));
 const available=pass.rewards.filter(r=>r.unlocked&&!r.claimed).length;
 stats.innerHTML='<div class="pass-stat-grid"><div><span>ТВОЙ УРОВЕНЬ</span><b>'+pass.level+' <small>/ '+pass.maxLevel+'</small></b></div>'+
 '<div><span>СЕЗОННЫЙ XP</span><b>'+number(pass.xp)+'</b></div>'+
 '<div><span>'+(pass.active?'ДНЕЙ ДО КОНЦА':'СЕЗОН ЗАВЕРШЁН')+'</span><b>'+(pass.active?days:'—')+'</b></div></div>'+
 '<div class="pass-xp-head"><strong>'+(pass.level===pass.maxLevel?'Максимальный уровень':'До нового уровня')+'</strong>'+
 '<span>'+within+' / '+pass.xpPerLevel+' XP</span></div>'+
 '<div class="pass-xp-meter"><span style="width:'+(within/pass.xpPerLevel*100)+'%"></span></div>'+
 '<small>'+(available?'Готово наград: '+available:'Играй и открывай уровни')+' · Получено '+pass.claimedCount+' / '+pass.maxLevel+'</small>';
 const types=[{id:'all',title:'Все',icon:'❄'},...pass.tracks];
 tabs.innerHTML=types.map(t=>'<button type="button" data-pass-filter="'+esc(t.id)+'" aria-pressed="'+(filter===t.id)+'" class="'+(filter===t.id?'active':'')+'">'+esc(t.icon)+' '+esc(t.title)+'</button>').join('');
 rewards.innerHTML=pass.rewards.filter(r=>filter==='all'||r.track===filter).map(rewardCard).join('');
 tasks.innerHTML=pass.tasks.map(taskCard).join('');
}
async function refresh(){
 ensure();if(loading||busy)return;const client=online();if(!client)return;
 loading=true;
 try{
  await client.ready;
  if(!client.getProfile?.()){pass=null;message='Сезонный путь доступен в сетевом аккаунте Telegram.';return;}
  pass=await client.request('/api/season-pass');message='';
 }catch(e){pass=null;message='Не удалось загрузить сезон: '+(e.message||'ошибка');}
 finally{loading=false;render();}
}
function open(){ensure();const m=$('#leuraPassModal');previousFocus=document.activeElement;m.hidden=false;m.querySelector('[data-pass-close]')?.focus({preventScroll:true});void refresh();}
function close(){const m=$('#leuraPassModal');if(!m||m.hidden)return;m.hidden=true;previousFocus?.focus?.({preventScroll:true});}
async function claim(kind,value,button){
 if(!pass||busy)return;
 const user=online()?.getProfile?.();if(!user)return;
 busy=true;button.disabled=true;
 const key='season:'+pass.id+':'+kind+':'+value+':'+user.id;
 try{
  const response=await online().request(kind==='level'?'/api/season-pass/claim':'/api/season-pass/task',{
   method:'POST',headers:{'Idempotency-Key':key},
   body:kind==='level'?{level:Number(value)}:{task_id:value}
  });
  pass=response.pass;
  notice(kind==='level'?'Получено: '+rewardName(response.reward):'+'+response.reward.xp+' сезонного XP');
  await online().refresh().catch(()=>{});
 }catch(e){notice(e.message||'Не удалось забрать награду');}
 finally{busy=false;render();}
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.hasAttribute('data-pass-open')){open();return;}
 if(b.hasAttribute('data-pass-close')){close();return;}
 if(b.hasAttribute('data-pass-refresh')){void refresh();return;}
 if(b.hasAttribute('data-pass-filter')){filter=b.dataset.passFilter;render();return;}
 if(b.hasAttribute('data-pass-claim')){void claim('level',b.dataset.passClaim,b);return;}
 if(b.hasAttribute('data-pass-task')){void claim('task',b.dataset.passTask,b);return;}
});
document.addEventListener('click',e=>{if(e.target===$('#leuraPassModal'))close();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#leuraPassModal')?.hidden){close();e.preventDefault();}});
window.addEventListener('leura:account',()=>{mini();void refresh();});
window.addEventListener('leura:catalog',render);
document.addEventListener('leura:match-result',()=>setTimeout(()=>void refresh(),800));
window.LeuraSeasonPass={open,close,refresh,render};
ensure();render();void refresh();
})();