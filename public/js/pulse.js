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
