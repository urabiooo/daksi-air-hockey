/* LEURA PASS — one uncomplicated reward line, with server-verified rewards. */
(()=>{
'use strict';
const $=q=>document.querySelector(q);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=n=>new Intl.NumberFormat('ru-RU').format(Number(n)||0);
const boxNames={club:'Импульс',neon:'Неон',elite:'Элита'};
const online=()=>window.LeuraOnline;
let pass=null,loading=false,busy=false,error='',previousFocus=null,firstOpen=true;
function nameOf(r){
 if(r.kind==='layrs')return number(r.amount)+' лэйров';
 if(r.kind==='fragments')return number(r.amount)+' фрагментов';
 if(r.kind==='case')return 'Кейс «'+(boxNames[r.box_id]||r.box_id)+'»';
 if(r.kind==='item')return online()?.getCatalog?.()?.items?.find(i=>i.id===r.item_id)?.name||'Эксклюзив LEURA';
 return 'Награда';
}
function notify(msg){
 const n=$('#toast');
 if(n){n.textContent=msg;n.classList.add('show');setTimeout(()=>n.classList.remove('show'),3500);}
}
function ensure(){
 const lobby=$('#arenaLobby');
 if(lobby&&!$('#leuraPassShortcut')){
  const node=document.createElement('section');node.id='leuraPassShortcut';node.className='leura-pass-shortcut';
  node.innerHTML='<div class="pass-short-art" aria-hidden="true">⭐</div>'+
   '<div class="pass-short-copy"><span class="pass-kicker">LEURA · СЕЗОННЫЕ НАГРАДЫ</span>'+
   '<h2>LEURA PASS</h2><p>Играй · Открывай уровни · Забирай призы</p>'+
   '<div class="pass-short-meter"><span id="leuraPassMiniMeter"></span></div>'+
   '<small id="leuraPassMiniText">Подключаем прогресс…</small></div>'+
   '<button type="button" data-pass-open>Награды <span aria-hidden="true">›</span></button>';
  const before=lobby.querySelector('.club-secondary');
  if(before)before.after(node);else lobby.append(node);
 }
 if(!$('#leuraPassModal')){
  const node=document.createElement('div');node.id='leuraPassModal';node.className='pass-overlay';node.hidden=true;
  node.setAttribute('role','dialog');node.setAttribute('aria-modal','true');node.setAttribute('aria-labelledby','leuraPassTitle');
  node.innerHTML='<div class="pass-window">'+
   '<header class="pass-header"><div><span class="pass-kicker">LEURA · НАГРАДЫ ЗА ИГРУ</span>'+
   '<h2 id="leuraPassTitle">⭐ LEURA PASS</h2>'+
   '<p>Просто играй в сетевые матчи, повышай уровень и забирай наши награды.</p></div>'+
   '<button type="button" class="pass-close" data-pass-close aria-label="Закрыть">×</button></header>'+
   '<section class="pass-progress" id="leuraPassStats"></section>'+
   '<section class="pass-featured" id="leuraPassFeatured" aria-label="Главная награда сезона"></section>'+
   '<div class="pass-scroll"><section class="pass-section">'+
   '<div class="pass-section-title"><h3>Дорожка наград</h3>'+
   '<div class="pass-track-actions"><button type="button" class="pass-jump" data-pass-jump>Мой уровень ◎</button><button type="button" data-pass-step="-1" aria-label="Предыдущие награды">‹</button>'+
   '<button type="button" data-pass-step="1" aria-label="Следующие награды">›</button></div></div>'+
   '<div class="pass-levels" id="leuraPassRewards" role="region" aria-label="Награды LEURA PASS — прокручивай вбок" tabindex="0"></div>'+
   '<div class="pass-track-scrubber" id="leuraPassScrubber"><span>01</span><input type="range" min="1" max="40" step="1" value="1" aria-label="Перейти к уровню наград" data-pass-scrub><span>40</span></div>'+
   '<p class="pass-swipe-hint">Прокручивай награды вправо и влево. Доступные призы можно сразу забрать.</p>'+
   '</section></div>'+
   '<footer class="pass-footer">Все награды можно получить бесплатно. Рейтинг и физика игры не меняются.</footer>'+
   '</div>';
  document.body.append(node);
 }
 if(!$('#leuraPassPrize')){
  const stage=document.createElement('div');stage.id='leuraPassPrize';stage.className='pass-prize-stage';stage.hidden=true;
  stage.setAttribute('role','status');stage.setAttribute('aria-live','polite');
  stage.innerHTML='<div class="pass-prize-panel"><div class="pass-prize-sparks" aria-hidden="true">'+
    Array.from({length:12},(_,i)=>'<i style="--spark:'+i+'"></i>').join('')+'</div>'+
    '<span class="pass-prize-kicker">LEURA PASS · НАГРАДА ОТКРЫТА</span>'+
    '<div id="leuraPassPrizeArt" class="pass-prize-art"></div>'+
    '<h3 id="leuraPassPrizeTitle"></h3><p id="leuraPassPrizeDetail"></p>'+
    '<button type="button" data-pass-prize-close>Продолжить</button></div>';
  document.querySelector('#leuraPassModal .pass-window')?.append(stage);
 }
}
function previewArt(r){
 if(r.kind==='item'){
  const item=online()?.getCatalog?.()?.items?.find(i=>i.id===r.item_id);
  if(item)return window.LeuraStudio?.itemArt?.(item)||'❄';
 }
 return {layrs:'◈',fragments:'✦',case:'🎁',item:'❄'}[r.kind]||'⭐';
}
function rewardCard(r){
 const ready=r.unlocked&&!r.claimed&&pass.claimable&&!busy;
 const quality=r.kind==='item'?'legendary':r.kind==='case'&&r.box_id==='elite'?'legendary':r.kind==='case'&&r.box_id==='neon'?'epic':r.kind==='case'?'rare':r.kind==='fragments'?'material':'standard';
 const current=r.level===Math.min(pass.maxLevel,pass.level+1)&&pass.level<pass.maxLevel;
 const stage=r.level<=pass.level?'reached':current?'next':'future';
 const art=previewArt(r),htmlArt=art.startsWith('<')?art:'<b>'+esc(art)+'</b>';
 const state=r.claimed?'Получено ✓':ready?'Забрать':r.unlocked?'Доступно':'Закрыто';
 return '<div class="pass-stop '+stage+' tier-'+quality+(r.claimed?' redeemed':'')+(ready?' redeemable':'')+'" data-pass-stop="'+r.level+'">'+
  '<div class="pass-road-node" aria-label="Этап '+r.level+(r.claimed?', награда получена':r.unlocked?', уровень открыт':', уровень закрыт')+'">'+
  '<span class="pass-road-pin">'+(r.claimed?'✓':r.level)+'</span>'+
  (current?'<span class="pass-road-you">ТВОЯ ЦЕЛЬ</span>':'')+'</div>'+
  '<article class="pass-reward '+(r.claimed?'claimed ':'')+(ready?'ready ':'')+
  (r.kind==='item'?'special ':'')+(r.unlocked?'unlocked':'locked')+'" data-pass-level="'+r.level+'">'+
  '<div class="pass-reward-top"><span>УРОВЕНЬ '+r.level+'</span><span>'+(r.claimed?'✓':r.unlocked?'★':'🔒')+'</span></div>'+
  '<button type="button" class="pass-reward-preview pass-reward-art" data-pass-preview="'+r.level+'" aria-label="Посмотреть награду уровня '+r.level+'">'+htmlArt+'<span class="pass-preview-glass" aria-hidden="true">⌕</span></button>'+
  '<strong>'+esc(nameOf(r))+'</strong>'+
  '<small>'+(r.kind==='item'?'ЭКСКЛЮЗИВ':r.kind==='case'?'КЕЙС':r.kind==='fragments'?'ФРАГМЕНТЫ':'ЛЭЙРЫ')+'</small>'+
  '<button type="button" data-pass-claim="'+r.level+'" '+(ready?'':'disabled')+'>'+state+'</button></article></div>';
}
function rewardFeature(){
 if(!pass)return '';
 const milestones=pass.rewards.filter(r=>r.kind==='item');
 const selected=milestones.find(r=>!r.claimed&&r.level>=pass.level)||
  milestones.find(r=>!r.claimed)||milestones[milestones.length-1];
 if(!selected)return '';
 const remaining=Math.max(0,selected.level-pass.level),art=previewArt(selected);
 const content=art.startsWith('<')?art:'<b>'+esc(art)+'</b>';
 const status=selected.claimed?'Эксклюзив уже в коллекции':remaining===0?'Награда открыта · можно забрать':
  'Осталось '+remaining+' '+(remaining===1?'уровень':remaining>=2&&remaining<=4?'уровня':'уровней');
 return '<div class="pass-featured-copy"><span class="pass-featured-eyebrow">✦ ГЛАВНАЯ НАГРАДА ВПЕРЕДИ</span>'+
  '<h3>'+esc(nameOf(selected))+'</h3><p>Эксклюзивный предмет LEURA PASS · уровень '+selected.level+'</p>'+
  '<div class="pass-featured-status">'+esc(status)+'</div>'+
  '<button type="button" data-pass-preview="'+selected.level+'">Посмотреть награду <span aria-hidden="true">›</span></button></div>'+
  '<div class="pass-featured-art">'+content+'<span class="pass-featured-level">LVL '+selected.level+'</span></div>';
}
function jumpTo(level){
 const row=$('#leuraPassRewards');if(!row||!pass)return;
 const target=row.querySelector('[data-pass-stop="'+Math.max(1,Math.min(pass.maxLevel,Number(level)||1))+'"]');
 if(target)row.scrollLeft=Math.max(0,target.offsetLeft-row.offsetLeft-12);
 syncScrubber();
}
function syncScrubber(){
 const row=$('#leuraPassRewards'),input=$('#leuraPassScrubber input');
 if(!row||!input||!pass)return;
 let closest=1,distance=Infinity;
 for(const target of row.querySelectorAll('.pass-stop')){
  const offset=Math.abs(target.offsetLeft-row.offsetLeft-row.scrollLeft);
  if(offset<distance){distance=offset;closest=Number(target.dataset.passStop)||1;}
 }
 input.value=String(closest);
 input.style.setProperty('--view-position',((closest-1)/(pass.maxLevel-1)*100)+'%');
 input.setAttribute('aria-valuetext','Уровень '+closest);
}
function showPreview(level){
 if(!pass||busy)return;
 const reward=pass.rewards.find(r=>r.level===Number(level));
 if(!reward)return;
 ensure();const stage=$('#leuraPassPrize');if(!stage)return;
 const art=previewArt(reward);
 const display=art.startsWith('<')?art:'<b>'+esc(art)+'</b>';
 stage.className='pass-prize-stage is-preview quality-'+(reward.kind==='item'||reward.box_id==='elite'?'legendary':reward.kind==='case'?'epic':'standard');
 $('#leuraPassPrize .pass-prize-kicker').textContent='LEURA PASS · ПРЕДПРОСМОТР НАГРАДЫ';
 $('#leuraPassPrizeArt').innerHTML=display;
 $('#leuraPassPrizeTitle').textContent=nameOf(reward);
 $('#leuraPassPrizeDetail').textContent='УРОВЕНЬ '+reward.level+' · '+(reward.claimed?'УЖЕ ПОЛУЧЕНО':reward.unlocked?'ОТКРЫТО':'ОТКРОЕТСЯ ПО МЕРЕ ПРОХОЖДЕНИЯ');
 stage.querySelector('[data-pass-prize-close]').textContent='Вернуться к дорожке';
 stage.hidden=false;
 stage.querySelector('[data-pass-prize-close]')?.focus({preventScroll:true});
}
function render(){
 ensure();
 const bar=$('#leuraPassMiniMeter'),label=$('#leuraPassMiniText');
 if(bar&&label){
  bar.style.width=pass?Math.min(100,100*pass.xp/(pass.maxLevel*pass.xpPerLevel))+'%':'0%';
  label.textContent=pass?'Уровень '+pass.level+' / '+pass.maxLevel+' · '+number(pass.xp)+' XP'+
   (pass.rewards.some(r=>r.unlocked&&!r.claimed)?' · есть награды':''):error||'Войди через Telegram, чтобы сохранять награды';
 }
 const stats=$('#leuraPassStats'),row=$('#leuraPassRewards');
 if(!stats||!row)return;
 if(!pass){
  const featured=$('#leuraPassFeatured');if(featured)featured.replaceChildren();
  stats.innerHTML='<div class="pass-empty">'+esc(error||'Подключи сетевой аккаунт Telegram, чтобы открыть LEURA PASS.')+
   '<button type="button" data-pass-refresh>Обновить</button></div>';
  row.replaceChildren();return;
 }
 const available=pass.rewards.filter(r=>r.unlocked&&!r.claimed&&pass.claimable).length;
 const inLevel=pass.level>=pass.maxLevel?pass.xpPerLevel:pass.xp%pass.xpPerLevel;
 const days=Math.max(0,Math.ceil((pass.endAt-pass.serverTime)/86400000));
 stats.innerHTML='<div class="pass-stat-grid"><div><span>ТВОЙ УРОВЕНЬ</span>'+
  '<b>'+pass.level+' <small>/ '+pass.maxLevel+'</small></b></div>'+
  '<div><span>ПРОГРЕСС</span><b>'+number(pass.xp)+' XP</b></div>'+
  '<div><span>'+(pass.active?'ДО КОНЦА СЕЗОНА':'СЕЗОН ЗАКРЫТ')+'</span><b>'+(pass.active?days+' дн.':'—')+'</b></div></div>'+
  '<div class="pass-xp-head"><strong>'+(pass.level>=pass.maxLevel?'Все уровни открыты':'До следующего уровня')+'</strong>'+
  '<span>'+inLevel+' / '+pass.xpPerLevel+' XP</span></div>'+
  '<div class="pass-xp-meter"><span style="width:'+(inLevel*100/pass.xpPerLevel)+'%"></span></div>'+
  '<small>'+(available?'Можно забрать: '+available:'Продолжай играть для следующей награды')+
  ' · уже получено '+pass.claimedCount+' из '+pass.maxLevel+'</small>';
 const featured=$('#leuraPassFeatured');
 if(featured)featured.innerHTML=rewardFeature();
 const scrubber=$('#leuraPassScrubber');
 if(scrubber)scrubber.style.setProperty('--earned-position',Math.min(100,Math.max(0,pass.level/pass.maxLevel*100))+'%');
 const oldScroll=row.scrollLeft;
 row.innerHTML=pass.rewards.map(rewardCard).join('');
 row.scrollLeft=oldScroll;
 syncScrubber();
 const target=$('#leuraPassModal .pass-jump');
 if(target)target.textContent=available?'Забрать: '+available+' ◎':'Мой уровень ◎';
 const future=pass.rewards.find(r=>r.level===pass.level+1);
 const meters=pass.xpPerLevel>0?Math.max(0,Math.min(100,100*(pass.xp%pass.xpPerLevel)/pass.xpPerLevel)):0;
 const nextNode=future&&row.querySelector('[data-pass-stop="'+future.level+'"]');
 if(nextNode)nextNode.style.setProperty('--next-xp',Math.round(meters)+'%');
}
function showNext(){
 const row=$('#leuraPassRewards');if(!pass||!row||!row.children.length)return;
 const next=pass.rewards.find(r=>r.unlocked&&!r.claimed&&pass.claimable)||
  pass.rewards.find(r=>!r.unlocked)||pass.rewards[pass.rewards.length-1];
 const target=next&&row.querySelector('[data-pass-level="'+next.level+'"]');
 if(target)jumpTo(next.level);
}
async function refresh(){
 ensure();if(loading||busy)return;
 const client=online();if(!client)return;
 loading=true;
 try{
  await client.ready;
  if(!client.getProfile?.()){pass=null;error='Нужен сетевой аккаунт Telegram.';return;}
  pass=await client.request('/api/season-pass');error='';
 }catch(e){pass=null;error='Не удалось загрузить пропуск: '+(e.message||'ошибка');}
 finally{loading=false;render();if(firstOpen&&!$('#leuraPassModal')?.hidden){showNext();firstOpen=false;}}
}
function open(){
 ensure();const node=$('#leuraPassModal');
 previousFocus=document.activeElement;firstOpen=true;node.hidden=false;
 node.querySelector('[data-pass-close]')?.focus({preventScroll:true});
 render();showNext();void refresh();
}
function close(){
 const node=$('#leuraPassModal');if(!node||node.hidden)return;
 closePrize();
 node.hidden=true;previousFocus?.focus?.({preventScroll:true});
}
function presentPrize(reward){
 ensure();
 const stage=$('#leuraPassPrize');if(!stage||!reward)return;
 const kind=reward.kind||'layrs';
 const art=previewArt(reward);
 const display=art.startsWith('<')?art:'<b>'+esc(art)+'</b>';
 const title=nameOf(reward);
 const milestone=kind==='item'?'СЕЗОННЫЙ ЭКСКЛЮЗИВ':kind==='case'?'КЕЙС В ТВОЁМ ИНВЕНТАРЕ':kind==='fragments'?'РЕСУРСЫ ПОЛУЧЕНЫ':'ЛЭЙРЫ НАЧИСЛЕНЫ';
 stage.className='pass-prize-stage quality-'+(kind==='item'||reward.box_id==='elite'?'legendary':kind==='case'?'epic':'standard');
 $('#leuraPassPrize .pass-prize-kicker').textContent='LEURA PASS · НАГРАДА ПОЛУЧЕНА';
 stage.querySelector('[data-pass-prize-close]').textContent='Продолжить';
 $('#leuraPassPrizeArt').innerHTML=display;
 $('#leuraPassPrizeTitle').textContent=title;
 $('#leuraPassPrizeDetail').textContent=milestone+(reward.duplicate?' · повтор компенсирован фрагментами':'');
 stage.hidden=false;
 stage.querySelector('[data-pass-prize-close]')?.focus({preventScroll:true});
}
function closePrize(){
 const stage=$('#leuraPassPrize');if(!stage||stage.hidden)return;
 stage.hidden=true;
 $('#leuraPassRewards .pass-reward.ready button')?.focus({preventScroll:true});
}
async function claim(level,button){
 if(!pass||busy||!button)return;
 const user=online()?.getProfile?.();if(!user)return;
 busy=true;button.disabled=true;
 const key='season:'+pass.id+':level:'+level+':'+user.id;
 try{
  const result=await online().request('/api/season-pass/claim',{
   method:'POST',headers:{'Idempotency-Key':key},body:{level:Number(level)}
  });
  pass=result.pass;
  await online().refresh().catch(()=>{});
  presentPrize(result.reward);
 }catch(e){notify(e.message||'Награда недоступна');}
 finally{busy=false;render();}
}
document.addEventListener('click',e=>{
 const button=e.target.closest('button');if(!button)return;
 if(button.hasAttribute('data-pass-open')){open();return;}
 if(button.hasAttribute('data-pass-close')){close();return;}
 if(button.hasAttribute('data-pass-refresh')){void refresh();return;}
 if(button.hasAttribute('data-pass-jump')){showNext();return;}
 if(button.hasAttribute('data-pass-preview')){showPreview(button.dataset.passPreview);return;}
 if(button.hasAttribute('data-pass-prize-close')){closePrize();return;}
 if(button.hasAttribute('data-pass-claim')){void claim(button.dataset.passClaim,button);return;}
 if(button.hasAttribute('data-pass-step')){
  const row=$('#leuraPassRewards');if(row)row.scrollBy({left:Number(button.dataset.passStep)*Math.max(280,row.clientWidth*.68),behavior:'smooth'});
 }
});
document.addEventListener('click',e=>{if(e.target===$('#leuraPassModal'))close();});
document.addEventListener('input',e=>{
 if(e.target.matches?.('[data-pass-scrub]'))jumpTo(e.target.value);
});
document.querySelector('#leuraPassRewards')?.addEventListener('scroll',syncScrubber,{passive:true});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#leuraPassModal')?.hidden){if(!$('#leuraPassPrize')?.hidden)closePrize();else close();e.preventDefault();}});
window.addEventListener('leura:account',()=>void refresh());
window.addEventListener('leura:catalog',render);
document.addEventListener('leura:match-result',()=>setTimeout(()=>void refresh(),800));
window.LeuraSeasonPass={open,close,refresh,render};
ensure();render();void refresh();
})();