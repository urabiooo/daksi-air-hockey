(async()=>{
 'use strict';
 await window.LeuraArenaReady;
 const A=window.LeuraArmor,F=window.LeuraFlair,online=window.LeuraOnline,arena=window.DaksiArena;
 const entry=document.getElementById('armory54'),profile=()=>online.getProfile();
 const names={armor:'Броня',goal:'Гол',emote:'Эмоция'};
 const modal=document.createElement('dialog');modal.id='forge54';modal.setAttribute('aria-labelledby','title54');
 modal.innerHTML='<header><div><small>LEURA / КОЛЛЕКЦИЯ</small><h2 id="title54">Арсенал</h2></div><button id="exit54" aria-label="Закрыть">×</button></header>'+
 '<nav>'+F.slots.map(k=>'<button data-tab54="'+k+'">'+names[k]+'</button>').join('')+'</nav>'+
 '<article><canvas width="680" height="324"></canvas><div id="sticker54"></div><div class="caption54"><small></small><b></b><span></span></div></article>'+
 '<div class="bar54"><b></b><span></span></div><div id="pick54"></div>'+
 '<p id="hint54" role="status"></p><footer><button id="clear54">Снять</button><button id="wear54">Применить</button></footer>';
 document.body.append(modal);
 const $=sel=>modal.querySelector(sel),stage=$('article canvas');
 const dirty=()=>F.slots.some(k=>draft[k]!==A.equipped()[k]);
 let active='armor',draft={},chosen,account,busy=false,raf,last=0;
 const gear=()=>window.LeuraStudio.look(null,'worn');
 const still=()=>arena.reducedMotion()||window.LeuraPreferences.get().quality==='performance'||matchMedia('(prefers-reduced-motion: reduce)').matches;
 function paint(canvas,set,slot,t,look){
  const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height,large=canvas===stage;
  c.clearRect(0,0,w,h);
  const x=large?w*.705:w/2,y=h*.5;
  if(slot==='armor'){
   const r=h*(large?.396:.404);
   window.DaksiArenaRenderer.previewMallet(c,{...look,flair:{armor:set.id}},x,y,r,t);
  }else if(slot==='goal'){
   const span=h*.74;
   c.save();c.strokeStyle=set.glow;c.lineWidth=4;
   c.beginPath();c.moveTo(x-span*.75,h*.24);c.lineTo(x-span*.5,h*.24);c.lineTo(x-span*.46,h*.13);
   c.lineTo(x+span*.46,h*.13);c.lineTo(x+span*.5,h*.24);c.lineTo(x+span*.75,h*.24);c.stroke();
   A.goal(c,x,h*.24,span,1,set.id,t?Math.min(.96,(t%1400)/1400):.49);
   c.restore();
  }
 }
 function entryArt(){
  const id=A.equipped().armor||'volt',set=F.byId.get(id)||F.sets[0];
  paint(entry.querySelector('canvas'),set,'armor',0,gear());
  entry.querySelector('strong').textContent=F.sets.filter(s=>F.allowed(profile(),s.id)).length*3+' / 12';
 }
 function draw(t){if(active!=='emote')paint(stage,chosen,active,t,gear())}
 function animate(t){
  if(!modal.open)return;
  if(!document.hidden&&t-last>40){draw(t);last=t}
  if(active!=='emote'&&!still())raf=requestAnimationFrame(animate);
 }
 function refresh(){
  cancelAnimationFrame(raf);
  const u=profile(),peak=F.peak(u),ok=F.allowed(u,chosen.id);
  const id=draft[active],worn=F.byId.get(id);
  modal.style.setProperty('--tone',chosen.glow);modal.style.setProperty('--wash',chosen.mid);
  for(const b of modal.querySelectorAll('[data-tab54]')){
   b.setAttribute('aria-pressed',String(b.dataset.tab54===active));b.disabled=busy;
   b.classList.toggle('slotted',!!draft[b.dataset.tab54]);
  }
  $('.caption54 small').textContent=chosen.rank;
  $('.caption54 b').textContent=chosen[active];
  $('.caption54 span').textContent=chosen.series+'  /  '+(ok?'Открыто':chosen.rp+' RP');
  $('.bar54 b').textContent=worn?'Выбор · '+worn[active]:'Без предмета';
  $('.bar54 span').textContent='Рекорд '+peak+' RP';
  stage.getContext('2d').clearRect(0,0,stage.width,stage.height);
  $('#sticker54').innerHTML=active==='emote'?A.icon(chosen.id):'';
  const look=gear();
  $('#pick54').replaceChildren(...F.sets.map(set=>{
   const item=document.createElement('button');item.type='button';item.dataset.set54=set.id;
   item.style.setProperty('--gem',set.glow);
   item.disabled=busy;item.classList.toggle('marked',set.id===chosen.id);
   item.setAttribute('aria-pressed',String(id===set.id));
   const owned=F.allowed(u,set.id);
   item.innerHTML=(active==='emote'?A.icon(set.id):'<canvas width="164" height="164"></canvas>')+
    '<b>'+(active==='goal'?({sun:'Венец',void:'Воронка',fox:'Лисий огонь',volt:'Разряд'})[set.id]:set[active])+'</b><small>'+(id===set.id?'✓ Выбрано':owned?'Открыто':set.rp+' RP')+'</small>';
   if(active!=='emote')paint(item.firstChild,set,active,0,look);
   return item;
  }));
  const hint=active==='armor'?(look.design||look.crest?'Твой рисунок или накладка остаётся в центре.':'Броня меняет внешний вид биты. Зона удара прежняя.'):
   active==='goal'?'Эффект сработает, когда ты забьёшь гол.':'Седьмая реакция появится в меню смайлика во время игры.';
  $('#hint54').textContent=!ok?'Примерка. Подними рекорд ещё на '+(chosen.rp-peak)+' RP и откроешь всю серию навсегда.':!u?'Без аккаунта доступен «Импульс». Выбор сохранится на устройстве.':hint;
  $('#clear54').disabled=busy||(!worn&&ok);
  $('#clear54').textContent=!ok?'Назад':'Снять';
  $('#wear54').disabled=busy||!ok;
  $('#wear54').textContent=busy?'Сохраняем…':!ok?'Примерка':!dirty()&&!worn?'Надеть «'+chosen[active]+'»':'Применить';
  $('#exit54').disabled=busy;
  draw(0);
  if(!still()&&active!=='emote')raf=requestAnimationFrame(animate);
 }
 function tab(k){
  active=k;chosen=F.byId.get(draft[k])||F.sets[0];refresh();
 }
 function close(){if(!busy&&modal.open)modal.close()}
 entry.onclick=()=>{
  if(modal.open)return;
  draft={...A.equipped()};account=profile()?.id;modal.showModal();
  arena.setBack(close);tab('armor');modal.scrollTop=0;
 };
 $('nav').onclick=e=>{const key=e.target.closest('button')?.dataset.tab54;if(key&&!busy)tab(key)};
 $('#pick54').onclick=e=>{
  const set=F.byId.get(e.target.closest('button')?.dataset.set54);
  if(!set||busy)return;
  chosen=set;
  if(F.allowed(profile(),set.id))draft[active]=set.id;
  refresh();
 };
 $('#clear54').onclick=()=>{
  if(F.allowed(profile(),chosen.id))delete draft[active];
  tab(active);
 };
 $('#exit54').onclick=close;
 modal.oncancel=e=>{if(busy)e.preventDefault()};
 modal.onclose=()=>{cancelAnimationFrame(raf);arena.restoreBack();entry.focus({preventScroll:true})};
 $('#wear54').onclick=async()=>{
  if(busy)return;
  const u=profile();
  if(account!==u?.id){$('#hint54').textContent='Аккаунт изменился. Открой арсенал заново.';return}
  if(!dirty()&&!draft[active])draft[active]=chosen.id;
  busy=true;refresh();
  try{
   if(u)await online.dress({...u.equipped,flair:draft});
   else A.local(draft);
   busy=false;entryArt();window.LeuraPersonal?.badge();close();online.notify('Арсенал обновлён');
  }catch(e){busy=false;refresh();$('#hint54').textContent=e.message}
 };
 window.addEventListener('leura:account',entryArt);
 window.addEventListener('leura:equipped-account',entryArt);
 document.addEventListener('leura:practice-update',entryArt);
 entryArt();
})();
