(()=>{
 'use strict';
 const R=window.LeuraRegalia, online=window.LeuraOnline, entry=document.querySelector('#openAtelier');
 const modal=document.createElement('dialog');
 modal.id='atelier';modal.setAttribute('aria-labelledby','atelierTitle');
 modal.innerHTML='<header><b id="atelierTitle">Моя бита</b><button data-act="reset">Сбросить</button><button data-act="close" aria-label="Закрыть">✕</button></header>'+
 '<section><nav>'+R.sets.map(s=>'<button data-choose="'+s.id+'">'+s.short+'</button>').join('')+'</nav>'+
 '<div class="a-stage"><canvas width="720" height="356"></canvas><div><small id="aCount"></small><strong></strong><button data-act="try">Примерить сет</button></div></div>'+
 '<div class="a-line">Обод <span id="aColors"></span></div>'+
 '<div id="aParts"></div><div class="a-line"><button data-act="strip">Снять накладку</button><button data-act="owned">Выбрать свои</button></div>'+
 '<p id="aHint" role="status"></p></section>'+
 '<footer><button data-act="case">К кейсу</button><button data-act="apply">Применить</button></footer>';
 document.body.append(modal);
 const $=s=>modal.querySelector(s),cv=$('canvas'),ctx=cv.getContext('2d');
 const profile=()=>online?.getProfile(),local=()=>window.DaksiArena.getPracticeEquipment();
 const labels=['След','Корпус','Поле','Накладка','Накладка','Накладка'];
 const edgeNames=['Родной','Жемчуг','Роза','Сирень','Золото','Мята','Графит'];
 const button=a=>$('[data-act="'+a+'"]');
 const colors=['#7fb4ff','#bb7fff','#bb7fff','#7fb4ff','#ffc467','#ff89de'];
 $('#aColors').innerHTML=R.edges.map((e,i)=>'<button data-edge="'+i+'" style="--swatch:'+(e||'conic-gradient(#faa,#aef,#fc8,#faa)')+'" aria-label="'+edgeNames[i]+'"></button>').join('');
 const panel=document.createElement('canvas');panel.width=cv.width;panel.height=cv.height;
 const g=panel.getContext('2d');
 let suite=R.sets[0],gear,base,busy=false,frame=0,last=0;
 const box=()=>online?.getCatalog()?.boxes?.find(b=>b.id==='set-'+suite.id);
 const owns=i=>profile()?.owned.includes(i.id);
 function badge(){
  const c=entry.querySelector('canvas').getContext('2d'),e=profile()?.equipped;
  c.clearRect(0,0,170,170);R.draw(c,e&&(R.byId.has(e.paddle)||e.crest||e.edge)?e:R.kit('lilac'),85,85,70);
 }
 function draw(now){
  const t=modal.open&&!matchMedia('(prefers-reduced-motion: reduce)').matches?now:0;
  ctx.drawImage(panel,0,0);ctx.save();
  ctx.shadowColor='#080319';ctx.shadowBlur=24;ctx.shadowOffsetY=16;
  const item=online.getCatalog()?.items?.find(i=>i.id===gear.paddle);
  R.draw(ctx,{...gear,color:item?.color,edge:gear.edge||0,preview:true},513,178,142,t);ctx.restore();
 }
 function tick(t){
  if(!modal.open)return;
  if(t-last>40){draw(t);last=t}
  frame=requestAnimationFrame(tick);
 }
 function refresh(){
  modal.style.setProperty('--jewel',suite.glow);
  const items=R.items.filter(i=>i.suite===suite.id),source=box()||R.boxes.find(b=>b.suite===suite.id);
  $('#aCount').textContent=profile()?'СОБРАНО  '+items.filter(owns).length+' / 6':'ПРИМЕРКА';
  $('.a-stage strong').textContent=suite.name;
  for(const b of modal.querySelectorAll('[data-choose]'))b.setAttribute('aria-pressed',String(b.dataset.choose===suite.id));
  for(const b of modal.querySelectorAll('[data-edge]'))b.setAttribute('aria-pressed',String(+b.dataset.edge===(gear.edge||0)));
  const selected=items.filter(i=>gear[i.type]===i.id);
  $('#aParts').innerHTML=items.map((i,n)=>{
   const w=source.rewards.find(r=>r.item_id===i.id)?.probability;
   return '<button data-piece="'+i.id+'" aria-pressed="'+selected.includes(i)+'" style="--gem:'+colors[n]+'"><small>'+labels[n]+' <em>'+(owns(i)?'✓':w?+(w*100).toFixed(2)+'%':'—')+'</em></small>'+R.art(i)+'<b>'+i.name+'</b><span>'+i.rarity+'</span></button>';
  }).join('');
  const pending=['paddle','trail','arena','crest'].map(k=>R.byId.get(gear[k])).filter(i=>i&&!owns(i));
  button('apply').disabled=busy||!profile()||pending.length>0;
  button('apply').textContent=pending.length?'Примерка':'Применить';
  button('case').disabled=busy||!box()||!profile();
  button('case').textContent='Кейс серии ↗';
  button('owned').disabled=!items.some(owns);
  button('strip').disabled=!gear.crest;
  $('#aHint').textContent=!profile()?'Для получения предметов и сохранения войди через Telegram.':pending.length?
    'Примерка. Осталось получить '+pending.map(i=>'«'+i.name+'»').join(', ')+'.':
    (window.LeuraCustomBackground.hasPhoto()?'Твоё фото пока заменяет поле серии. ':'')+'Обод и накладку увидят соперники.';
  const selectedField=R.byId.get(gear.arena);
  g.fillStyle='#141927';g.fillRect(0,0,720,356);
  if(selectedField)R.field(g,0,-200,720,756,gear.arena);
  else {const bg=g.createRadialGradient(515,150,20,560,150,380);bg.addColorStop(0,suite.mid);bg.addColorStop(1,suite.ink);g.fillStyle=bg;g.fillRect(0,0,720,356)}
  const grad=g.createLinearGradient(0,0,480,0);grad.addColorStop(0,'#080913f5');grad.addColorStop(1,'#08091300');g.fillStyle=grad;g.fillRect(0,0,720,356);
  for(let n=0;n<9;n++)R.trail(g,gear.trail,285+n*31,332-1.6*n*n,6+n,0);
  draw(0);
 }
 function reset(){
  const eq=profile()?.equipped||local();
  base={puck:eq.puck,paddle:eq.paddle,trail:eq.trail,arena:eq.arena,crest:eq.crest,edge:eq.edge||0};gear={...base};refresh();
 }
 function close(){if(!busy&&modal.open)modal.close()}
 modal.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
 modal.addEventListener('close',()=>{cancelAnimationFrame(frame);window.DaksiArena.restoreBack();entry.focus({preventScroll:true})});
 entry.onclick=()=>{
  modal.showModal();reset();$('section').scrollTop=0;window.DaksiArena.setBack(close);
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)frame=requestAnimationFrame(tick);
 };
 modal.onclick=async e=>{
  const b=e.target.closest('button');if(!b||busy)return;
  const {act,choose,piece,edge}=b.dataset;
  if(choose){suite=R.sets.find(s=>s.id===choose);refresh();return}
  if(edge!==undefined)gear.edge=+edge;
  if(piece){const i=R.byId.get(piece);gear[i.type]=gear[i.type]===piece?base[i.type]:piece}
  if(act==='close')return close();
  if(act==='reset')return reset();
  if(act==='try')Object.assign(gear,R.kit(suite.id));
  if(act==='owned'){
   for(const k of ['crest','arena','trail','paddle'])if(gear[k]&&!profile()?.owned.includes(gear[k]))gear[k]=base[k];
   for(const i of R.items)if(i.suite===suite.id&&owns(i))gear[i.type]=i.id;
  }
  if(act==='strip')delete gear.crest;
  if(act==='case'){
   const id=box()?.id;if(!id)return;
   close();await online.openSection('cases');document.querySelector('[data-pick-case="'+id+'"]')?.click();return;
  }
  if(act==='apply'){
   busy=true;b.disabled=true;b.textContent='Сохраняем…';
   try{await online.dress(gear);busy=false;badge();close();online.notify('Комплект надет')}
   catch(err){busy=false;b.disabled=false;$('#aHint').textContent=err.message}
   finally{b.textContent='Применить'}
   return;
  }
  refresh();
 };
 window.addEventListener('leura:account',badge);badge();
})();
