/* Local presentation, practice records and shelf preferences only. */
(()=>{
 'use strict';
 const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)],api=window.LeuraOnline;
 const el=(tag,content)=>{const n=document.createElement(tag);n.textContent=content;return n};
 const key=name=>'leura.43.'+(api.getProfile()?.id||'practice')+'.'+name;
 const read=(name,empty)=>{try{return JSON.parse(localStorage.getItem(key(name)))??empty}catch{return empty}};
 const write=(name,value)=>{try{localStorage.setItem(key(name),JSON.stringify(value));return true}catch{return false}};
 const list=name=>{const data=read(name,[]);return Array.isArray(data)?data:[]};
 const update=(sel,v)=>{const b=$(sel);b.value=v;b.dispatchEvent(new Event('input',{bubbles:true}))};
 let scope='all',stars=new Set(),recent=[],best=0,owner;
 function refresh(){
  const u=api.getProfile();
  if(owner!==key('')){
   owner=key('');stars=new Set(list('stars').filter(s=>typeof s==='string'));
   recent=list('form').filter(m=>m&&Number.isInteger(m.home)&&Number.isInteger(m.away)).slice(0,5);
   best=Math.min(10,Math.max(0,Number(read('best',0))||0));
  }
  $('#rankStrip').hidden=!u;
  if(u){
   const rank=LeuraRanks.rank(u.rating),strip=$('#rankStrip');
   const medal=$('.division-icon .rank-emblem');
   if(medal)$('#rankMedal').replaceChildren(medal.cloneNode(true));
   $('#rankStrip b').textContent=u.name;
   $('#rankStrip small').textContent=rank.rankLabel+' · '+u.rating+' RP';
   $('#rankStrip strong').textContent=rank.maxRank?'Высшая стадия':'Ещё '+(rank.nextRating-u.rating)+' RP';
   strip.style.setProperty('--stage',rank.progress*100+'%');
  }
  $('#sniperBest').textContent=best?best+'/10':'';
  $('#recent43').hidden=!recent.length;
  $('#recent43 div').replaceChildren(...recent.map(m=>{
   const cell=el('span',m.home+' : '+m.away);
   cell.dataset.outcome=m.outcome;cell.title=m.mode;
   cell.append(el('small',m.mode));return cell;
  }));
 }
 window.addEventListener('leura:account',refresh);
 window.addEventListener('leura:catalog',refresh);
 function settings(){
  const prefs=LeuraPreferences.get();
  $('#quickAI').value=prefs.aiLevel;
  $('#level44').style.setProperty('--level',$('#quickAI').selectedIndex+1);
  $('#botMatchBtn small').textContent='ИИ · '+$('#quickAI').selectedOptions[0].textContent;
  $('#pauseRange').value=prefs.sensitivity;
  $('#pauseValue').textContent=prefs.sensitivity.toFixed(2)+'×';
 }
 window.addEventListener('leura:settings',settings);
 $('#quickAI').onchange=e=>update('#aiLevel',e.target.value);
 $('#pauseRange').oninput=e=>update('#sensitivity',e.target.value);
 try{$('#guide43').checked=localStorage.getItem('leura.practiceGuide')==='on'}catch{}
 $('#guide43').onchange=e=>{try{localStorage.setItem('leura.practiceGuide',e.target.checked?'on':'off')}catch{}};
 // Local favourites are separated by account. They never grant ownership.
 function include(i,owned){return scope==='new'?!owned.includes(i.id):scope==='favorite'?stars.has(i.id):true}
 function star(i){
  if(!/^[a-z0-9_-]+$/i.test(i.id))return '';
  return '<button type="button" class="star43" data-star43="'+i.id+'" aria-label="Избранное" aria-pressed="'+stars.has(i.id)+'"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.4l3 6.1 6.7 1-4.9 4.7 1.2 6.7-6-3.1-6 3.1 1.2-6.7-4.9-4.7 6.7-1Z"/></svg></button>';
 }
 function setScope(next){
  scope=next;
  for(const b of all('[data-scope43]'))b.setAttribute('aria-pressed',String(b.dataset.scope43===scope));
  api.renderShop();
 }
 for(const b of all('[data-scope43]'))b.onclick=()=>setScope(b.dataset.scope43);
 $('#onlineShopGrid').addEventListener('click',e=>{
  if(e.target.closest('[data-clear43]')){
   $('#catalogSearch').value='';$('#catalogType').value=$('#catalogRarity').value='all';setScope('all');return;
  }
  const b=e.target.closest('[data-star43]');if(!b)return;
  const id=b.dataset.star43;
  if(stars.has(id))stars.delete(id);else stars.add(id);
  if(!write('stars',[...stars]))api.notify('Избранное сохранено только до закрытия игры.');
  if(scope==='favorite')api.renderShop();else b.setAttribute('aria-pressed',String(stars.has(id)));
 });
 const rounds=(bits,limit=bits.length)=>Array.from({length:limit},(_,i)=>{
  const mark=el('i','');mark.dataset.point=bits[i]||'pending';return mark;
 });
 let timeline=[],hudKey='';
 function begin(){
  timeline=[];hudKey='';
  $('#review43').hidden=true;
  $('#drillReadout').replaceChildren();$('#drillReadout').hidden=true;
 }
 function goal(a,b,local){
  if(a+b!==timeline.length+1)return;
  timeline.push({a,b,local});
 }
 function targetHud(d){
  const next=d.rounds+'/'+d.seconds;if(hudKey===next)return;hudKey=next;
  const host=$('#drillReadout');host.hidden=false;
  const track=el('div','');track.append(...rounds(d.rounds,10));
  const title=el('b','Бросок '+Math.min(10,d.attempts+1)+' / 10');
  const hits=el('strong','Попадания · '+d.hits);
  const time=el('span',d.seconds+' с');
  host.replaceChildren(title,hits,time,track);
 }
 function targetResult(m,retry,home){
  const box=$('#targetSummary');
  const record=m.hits>best;
  if(record){best=m.hits;write('best',best);refresh()}
  $('#targetTitle').textContent=record?'Новый рекорд!':m.hits===10?'Без промаха!':'Твоя серия';
  $('#targetTotal').textContent=m.hits+' / 10';
  $('#targetRounds').replaceChildren(...rounds(m.rounds));
  $('#targetSummary p').textContent='Подряд · '+m.best+'    Рекорд · '+best+'/10';
  const exit=fn=>{box.close();window.DaksiArena.restoreBack();fn()};
  $('#targetRetry').onclick=()=>exit(retry);
  $('#targetHome').onclick=()=>exit(home);
  box.oncancel=e=>{e.preventDefault();exit(home)};
  box.showModal();window.DaksiArena.setBack(()=>exit(home));
 }
 function review(r,m,side,selected,practice){
  if(m.void)return;
  const mode=practice?(window.DaksiBrowser?.practiceLevel==='pro'?'Профи':'ИИ'):selected.friendly?'Друзья':selected.ranked?'Рейтинг':selected.mode.startsWith('ricochet')?'Рикошет':'Без RP';
  const outcome=r.draw?'draw':r.win?'win':'loss';
  const card=$('#review43');
  recent=[{home:r.blue,away:r.red,mode,outcome},...recent].slice(0,5);
  write('form',recent);refresh();
  const stats=m.metrics?.teams?.[side];
  const text=stats?.shots>=3&&stats.onTarget/stats.shots<.4?'Попробуй бить ближе к центру шайбы. Так проще попасть в створ.':
   !r.win&&stats?.shots===0?'Начни с приёма. Отведи биту по ходу шайбы, затем толкни её вперёд.':
   !r.win&&r.red>=4?'После броска возвращай биту к центру ворот.':null;
  card.replaceChildren();$('#resultModal').dataset.outcome=outcome;
  if(timeline.length&&timeline.length===r.blue+r.red){
   const row=el('div','');
   for(const g of timeline){
    const step=el('span',g.a+':'+g.b);step.dataset.point=g.local?'1':'0';
    step.title=g.local?'Наш гол':'Гол соперника';row.append(step);
   }
   card.append(el('small','Ход матча'),row);
  }
  if(text&&m.reason==='goals')card.append(el('p',text));
  card.hidden=!card.children.length;
 }
 window.LeuraPulse={include,star,shopScope:()=>scope,begin,goal,review,targetHud,targetResult};
 settings();refresh();
 if(!$('#arenaOnline').hidden)api.renderShop();
})();

/* Player-facing previews and shortcuts. No local settings are sent to the server. */
(()=>{
 'use strict';
 const $=s=>document.querySelector(s),online=window.LeuraOnline;
 const renderer=window.DaksiArenaRenderer,studio=window.LeuraStudio;
 const lobby=$('#arenaLobby'),field=$('#fieldThumb45');
 const profile=$('#arenaProfile .passport'),covers=profile.querySelectorAll('[data-cover-option]');
 const key=()=>'leura.cover.'+(online.getProfile()?.id||'local');
 function cover(value){
   profile.dataset.cover45=[...covers].some(b=>b.dataset.coverOption===value)?value:'ice';
   $('#arenaLobby').dataset.cover46=profile.dataset.cover45;
   for(const b of covers)b.setAttribute('aria-pressed',String(b.dataset.coverOption===profile.dataset.cover45));
 }
 function loadCover(){
   let value;try{value=localStorage.getItem(key())}catch{}
   cover(value);
 }
 for(const b of covers)b.onclick=()=>{
   cover(b.dataset.coverOption);
   try{localStorage.setItem(key(),b.dataset.coverOption)}catch{online.notify('Обложка сохранена до закрытия игры.')}
 };
 let frame,thumbKey='';
 function refresh(){
   if(frame||lobby.hidden||!window.DaksiArena||$('#game').classList.contains('active'))return;
   frame=requestAnimationFrame(()=>{
     frame=null;
     const gear=studio.look(null,'worn');
     gear.backdrop=LeuraCustomBackground.paint;
     const prefs=LeuraPreferences.get();
     gear.highContrast=prefs.highContrast;
     gear.hideTrail=window.DaksiArena.reducedMotion()||prefs.quality==='performance';
     const sig=JSON.stringify([gear,LeuraCustomBackground.key({field:true}),prefs.tableLight,document.documentElement.dataset.theme]);
     if(sig===thumbKey)return;
     const disk=LeuraPucks.find(gear.puck);
     if(disk)$('#diskNews45').innerHTML=studio.itemArt(disk,'worn');
     if(renderer.preview(field,'court',gear))thumbKey=sig;
     else renderer.onFaceReady(refresh);
   });
 }
 window.addEventListener('leura:account',()=>{loadCover();refresh()});
 for(const name of ['leura:custom-background','leura:settings','leura:catalog'])window.addEventListener(name,refresh);
 document.addEventListener('leura:practice-update',refresh);
 new MutationObserver(refresh).observe(lobby,{attributes:true,attributeFilter:['hidden']});
 loadCover();window.LeuraArenaReady.then(refresh);
 const road=$('#rankRoad');
 function jump(id){
   if(window.LeuraRoad){window.LeuraRoad.jump(id);return}
   const dest=[...road.children].find(el=>el.dataset.tier===id);
   if(!dest)return;
   dest.open=true;
   dest.querySelector('summary').focus({preventScroll:true});
   const scroller=$('.arena-content');
   scroller.scrollTop+=dest.getBoundingClientRect().top-scroller.getBoundingClientRect().top-12;
 }
 function showRoad(){
   LeuraClubhouse.show('rating','road');
   if(window.LeuraRoad){window.LeuraRoad.home();return}
   const current=road.querySelector('.current');
   if(current)current.open=true;
   $('.rank-journey').scrollIntoView({block:'start'});
 }
 document.addEventListener('click',event=>{
   const b=event.target.closest('button');
   if(!b)return;
   if(b.hasAttribute('data-road45'))queueMicrotask(showRoad);
   if(b.dataset.rank45)jump(b.dataset.rank45);
   if(b.dataset.tabKey==='road'){
     const route=$('#route45'),current=route.querySelector('[aria-current=step]');
     if(current)route.scrollLeft=current.offsetLeft-route.offsetLeft-route.clientWidth/2+current.offsetWidth/2;
   }
 });
 $('#nextTitle45').onclick=()=>{
   LeuraClubhouse.show('profile','titles');
   const titles=online.getProfile()?.titles||[];
   const target=titles.filter(t=>t.need&&!t.unlocked).sort((a,b)=>b.current/b.need-a.current/a.need)[0];
   const card=[...$('#achievementGrid').children].find(c=>c.querySelector('button')?.dataset.equipTitle===target?.id);
   card?.scrollIntoView({block:'center'});
 };
 // Public cards use the already-loaded leaderboard, including its avatar privacy decision.
 const modal=document.createElement('dialog');
 modal.id='player45';modal.setAttribute('aria-labelledby','name45');
 modal.innerHTML='<header><b></b><button aria-label="Закрыть">×</button></header><div class="medal45"></div><h2 id="name45"></h2><p></p><strong></strong><div class="publicStats45"></div><small></small>';
 document.body.append(modal);
 const close=()=>{modal.close();DaksiArena.restoreBack()};
 modal.querySelector('button').onclick=close;
 modal.oncancel=e=>{e.preventDefault();close()};
 function player(person){
   if(!person||modal.open)return;
   const r=LeuraRanks.rank(person.rating),s=person.stats||{};
   modal.style.setProperty('--tone',r.color);
   modal.querySelector('header b').textContent='Место № '+person.rank;
   modal.querySelector('.medal45').innerHTML=LeuraCompetitive.emblem(r);
   $('#name45').textContent=person.name;
   modal.querySelector('p').textContent=person.title;
   modal.querySelector('strong').textContent=r.rankLabel+' · '+person.rating+' RP';
   const stats=modal.querySelector('.publicStats45');
   stats.replaceChildren();
   for(const [name,value] of [['Матчи',s.matches],['Победы',s.wins],['Голы',s.goalsFor]]){
     const cell=document.createElement('div'),count=document.createElement('b');
     count.textContent=value||0;cell.append(count,name);stats.append(cell);
   }
   modal.querySelector('small').textContent='Лучший рейтинг · '+(s.peakRating||person.rating)+' RP';
   modal.showModal();window.DaksiArena.setBack(close);
 }
 window.LeuraShowroom={player};
})();

