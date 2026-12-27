(async()=>{
 'use strict';
 // The WebApp SDK can still be downloading when the last JS bundle executes.
 await window.LeuraArenaReady;
 const R=window.LeuraRegalia, online=window.LeuraOnline, entry=document.querySelector('#openAtelier');
 const modal=document.createElement('dialog');
 modal.id='atelier';modal.setAttribute('aria-labelledby','atelierTitle');
 modal.innerHTML='<header><b id="atelierTitle">Редактор биты</b><button data-act="reset">Сбросить</button><button data-act="close" aria-label="Закрыть">✕</button></header>'+
 '<section><nav>'+R.sets.map(s=>'<button data-choose="'+s.id+'">'+s.short+'</button>').join('')+'</nav>'+
 '<div class="a-stage"><canvas width="720" height="356"></canvas><div><small id="aCount"></small><strong></strong><button data-act="try">Примерить сет</button></div></div>'+
 '<div class="a-line">Обод <span id="aColors"></span></div>'+
 '<div id="aParts"></div><div class="a-line"><button data-act="strip">Снять накладку</button><button data-act="owned">Выбрать свои</button></div>'+
 '<p id="aHint" role="status"></p></section>'+
 '<footer><button data-act="case">К кейсу</button><button data-act="undo" class="footerUndo">Отменить</button><button data-act="apply">Применить</button></footer>';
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
 const colors41=['#f5f6fa','#131521','#63667c','#d8fa44','#38e6ad','#42ceff','#395afe','#ae71f6','#ff6dac','#f53948','#ff8d37','#e8bd70'];
 const mats={gloss:'Лак',matte:'Матовый',carbon:'Карбон',chrome:'Хром'};
 const marks={none:'Без знака',speed:'Скорость',star:'Звезда',bolt:'Разряд',orbit:'Орбита',cross:'Крест',wing:'Крылья',wave:'Волна'};
 const savedKey='leura.practice.paint.v1';
 let localPaint=null,localEdge=0;
 try{const edge=Number(localStorage.getItem(savedKey+'.edge'));if(R.edges[edge])localEdge=edge}catch{}
 try{localPaint=R.validate(JSON.parse(localStorage.getItem(savedKey)))}catch{}
 const current=()=>profile()?.equipped||{...local(),design:localPaint,edge:localEdge,flair:window.LeuraArmor?.equipped()};
 const lookup=id=>online.getCatalog()?.items?.find(i=>i.id===id)||window.DaksiArena.getPracticeCatalog().find(i=>i.id===id);
 function painted(e){
  const color=lookup(e.paddle)?.color||'#58c9ff';
  return {body:color,accent:R.edges[e.edge]||'#e4faff',mark:'speed',material:'gloss',turn:0,size:90};
 }
 let channel='body',source='',undo=[],opener,page='design';
 const design=()=>gear.design||painted(gear);
 function change(values,record=true){
  if(record)remember();
  gear.design={...design(),...values};gear.edge=0;
  refreshDesign();draw(0);
 }
 function remember(){undo.push({...gear});if(undo.length>32)undo.shift()}
 function switchPage(name){
  if(page==='sets'&&name!=='sets'){
   for(const k of ['crest','arena','trail','paddle']){
    const i=R.byId.get(gear[k]);if(i&&!owns(i))gear[k]=base[k];
   }
  }
  page=name;modal.dataset.page=page;
  for(const b of modal.querySelectorAll('[data-page-to]'))b.setAttribute('aria-pressed',String(b.dataset.pageTo===name));
  $('section').scrollTop=0;refresh();
 }
 function refreshDesign(){
  const d=design();
  for(const b of modal.querySelectorAll('[data-channel]')){
   b.style.setProperty('--sw',d[b.dataset.channel]);
   b.setAttribute('aria-pressed',String(b.dataset.channel===channel));
  }
  $('#paintHex').value=d[channel].toUpperCase();$('#paintPicker').value=d[channel];
  for(const b of modal.querySelectorAll('[data-material]'))b.setAttribute('aria-pressed',String(b.dataset.material===d.material));
  for(const b of modal.querySelectorAll('[data-mark]'))b.setAttribute('aria-pressed',String(!gear.crest&&b.dataset.mark===d.mark));
  $('#paintAngle').value=d.turn;$('#paintScale').value=d.size;
  $('#angleRead').textContent=d.turn+'°';$('#scaleRead').textContent=d.size+'%';
  button('undo').disabled=!undo.length;
  button('native').disabled=!gear.design&&!gear.crest&&!gear.edge;
  $('#designState').textContent=gear.crest?R.byId.get(gear.crest)?.name||'Накладка':gear.design?marks[d.mark]:'Оригинал';
  $('#designSub').textContent=gear.design?mats[d.material]:lookup(gear.paddle)?.name||'Бита';
  $('#pipetteTitle').textContent='Коснись шайбы, чтобы выбрать цвет '+(channel==='body'?'корпуса':'обода');
 }
 function sampleFace(){
  const p=profile(),id=source||gear.puck;
  LeuraPuckArt.face($('#pipette'),id,p?p.stats?.puckArt?.[id]||[]:LeuraPuckArt.local(id),p?p.stats?.finishes?.[id]:LeuraPuckArt.localFinish(id));
 }
 function personalItems(){
  const list=profile()?online.getCatalog()?.items||[]:window.DaksiArena.getPracticeCatalog();
  const ids=profile()?.owned||window.DaksiArena.getPracticeState().inventory;
  const mine=list.filter(i=>ids.includes(i.id));
  $('#myDetails').replaceChildren();
  for(const [type,label] of [['paddle','Корпус'],['crest','Накладка'],['trail','След'],['arena','Поле']]){
   const line=document.createElement('label');line.textContent=label;
   const node=document.createElement('select');node.dataset.part=type;
   if(type==='crest')node.add(new Option('Без накладки',''));
   for(const i of mine.filter(i=>i.type===type))node.add(new Option(i.name,i.id));
   node.value=gear[type]||'';line.append(node);$('#myDetails').append(line);
  }
  const slots=$('#myDetails');
  const held=mine.filter(i=>i.type==='crest');
  if(!held.length)slots.insertAdjacentHTML('beforeend','<small>Накладки выпадают из кейсов. Бесплатные знаки доступны во вкладке «Дизайн».</small>');
  else for(const i of held){
   const b=document.createElement('button');b.dataset.ownedPiece=i.id;
   b.innerHTML=R.art(i);b.append(document.createTextNode(i.name));b.setAttribute('aria-pressed',String(i.id===gear.crest));slots.append(b);
  }
 }
 function paintBadge(){
  const eq=current();
  for(const canvas of document.querySelectorAll('[data-live-mallet]')){
   const c=canvas.getContext('2d');c.clearRect(0,0,240,240);
   window.DaksiArenaRenderer.previewMallet(c,{...eq,color:lookup(eq.paddle)?.color},120,120,99);
  }
  for(const canvas of document.querySelectorAll('[data-live-puck]')){
   const id=eq.puck;const p=profile();
   LeuraPuckArt.face(canvas,id,p?p.stats?.puckArt?.[id]||[]:LeuraPuckArt.local(id),p?p.stats?.finishes?.[id]:LeuraPuckArt.localFinish(id));
  }
 }
 $('header').insertAdjacentHTML('afterend','<div class="paint-tabs"><button data-page-to="design">Дизайн</button><button data-page-to="owned">Мои вещи</button><button data-page-to="sets">Из кейсов</button></div>');
 $('.a-stage').insertAdjacentHTML('beforeend','<aside><small>МОЯ БИТА</small><b id="designState"></b><span id="designSub"></span></aside>');
 $('.a-stage').after(Object.assign(document.createElement('div'),{id:'myDetails'}));
 const ed=document.createElement('div');ed.id='freePaint';$('.a-stage').after(ed);
 ed.innerHTML=`
 <div class="paint-row"><button data-channel="body">Корпус</button><button data-channel="accent">Обод и знак</button><button data-act="swap" aria-label="Поменять цвета местами"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 8h17l-5-5m6 13H4l5 5"/></svg></button></div>
 <div class="swatches">${colors41.map(c=>'<button aria-label="'+c+'" style="--sw:'+c+'" data-paint="'+c+'"></button>').join('')}</div>
 <div class="mix-row"><label class="picker">Свой цвет<input type="color" id="paintPicker" aria-label="Свой оттенок"></label><input id="paintHex" maxlength="7" spellcheck="false" aria-label="Цвет HEX"><button data-act="pipette">Пипетка</button></div>
 <div id="dropSample" hidden><canvas width="360" height="360" id="pipette"></canvas><div><label id="pipetteTitle" for="paintSource"></label><select id="paintSource"></select></div></div>
 <h3>Материал</h3><div class="paint-mats">${Object.entries(mats).map(([v,s])=>'<button data-material="'+v+'">'+s+'</button>').join('')}</div>
 <h3>Знак</h3><div class="paint-signs">${Object.entries(marks).map(([v,s])=>'<button data-mark="'+v+'" aria-label="'+s+'"><canvas height="104" width="104"></canvas></button>').join('')}</div>
 <div class="paint-slider"><label>Поворот <output id="angleRead"></output><input type="range" min="0" max="359" id="paintAngle"></label><label>Размер <output id="scaleRead"></output><input type="range" min="50" max="112" id="paintScale"></label></div>
 <button data-act="native">Вернуть заводской вид</button>`;
 for(const b of ed.querySelectorAll('[data-mark]'))R.draw(b.firstChild.getContext('2d'),{design:{body:'#242c44',accent:'#fafafa',material:'matte',turn:0,size:109,mark:b.dataset.mark}},52,52,84);
 for(const i of window.LeuraPucks.all)$('#paintSource').add(new Option(i.name,i.id));
 $('#paintSource').onchange=e=>{source=e.target.value;sampleFace()};
 $('#pipette').onclick=e=>{
  const c=e.currentTarget,rect=c.getBoundingClientRect();
  const x=(e.clientX-rect.x)*360/rect.width,y=(e.clientY-rect.y)*360/rect.height;
  if(Math.hypot(x-180,y-180)>178)return;
  const pixel=c.getContext('2d').getImageData(x,y,1,1).data;
  change({[channel]:'#'+[...pixel.slice(0,3)].map(n=>n.toString(16).padStart(2,'0')).join('')});
 };
 $('#paintHex').onchange=e=>{
  const hex=e.target.value.trim().replace(/^#/,'');
  if(/^[a-f0-9]{6}$/i.test(hex))change({[channel]:'#'+hex.toLowerCase()});else refreshDesign();
 };
 $('#paintHex').onkeydown=e=>{if(e.key==='Enter')e.target.blur()};
 for(const [id,key] of [['paintScale','size'],['paintAngle','turn'],['paintPicker',null]]){
  const input=$('#'+id);let dragging=false;
  input.oninput=()=>{change({[key||channel]:key?+input.value:input.value},!dragging);dragging=true};
  input.onchange=input.onblur=()=>{dragging=false};
 }
 $('#myDetails').onchange=e=>{
  const k=e.target.dataset.part;if(!k)return;
  remember();gear[k]=e.target.value||undefined;refresh();
 };
 function open(target){
  if(modal.open)return;
  opener=target;modal.showModal();reset();switchPage('design');window.DaksiArena.setBack(close);
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)frame=requestAnimationFrame(tick);
 }
 window.LeuraPersonal={practice:look=>(localPaint||localEdge)&&!profile()?{...look,design:localPaint,edge:localEdge}:look,open,badge:paintBadge,tryAmethyst(target){
   open(target);suite=R.sets.find(s=>s.id==='lilac');
   gear.paddle='paddle-lilac';delete gear.crest;delete gear.design;gear.edge=0;
   switchPage('sets');
  }};
 document.addEventListener('click',ev=>{const target=ev.target.closest('[data-paint-open]');if(target)open(target)});
 window.addEventListener('leura:catalog',paintBadge);document.addEventListener('leura:practice-update',paintBadge);

 function badge(){paintBadge()}
 function draw(now){
  const t=modal.open&&!matchMedia('(prefers-reduced-motion: reduce)').matches?now:0;
  ctx.drawImage(panel,0,0);ctx.save();
  ctx.shadowColor='#080319';ctx.shadowBlur=24;ctx.shadowOffsetY=16;
  const item=lookup(gear.paddle);
  window.DaksiArenaRenderer.previewMallet(ctx,{...gear,color:item?.color},513,178,142,t);ctx.restore();
 }
 function tick(t){
  if(!modal.open)return;
  if(t-last>40){draw(t);last=t}
  frame=requestAnimationFrame(tick);
 }
 function refresh(){
  modal.style.setProperty('--jewel',page==='sets'?suite.glow:'#d6fc4a');
  refreshDesign();if(page==='owned')personalItems();
  const items=R.items.filter(i=>i.suite===suite.id),source=box()||R.boxes.find(b=>b.suite===suite.id);
  $('#aCount').textContent=profile()?'СОБРАНО  '+items.filter(owns).length+' / 6':'ПРИМЕРКА';
  $('.a-stage strong').textContent=suite.name;
  for(const b of modal.querySelectorAll('[data-choose]'))b.setAttribute('aria-pressed',String(b.dataset.choose===suite.id));
  for(const b of modal.querySelectorAll('[data-edge]'))b.setAttribute('aria-pressed',String(+b.dataset.edge===(gear.edge||0)));
  const selected=items.filter(i=>gear[i.type]===i.id);
  $('#aParts').innerHTML=items.map((i,n)=>{
   const w=source.rewards.find(r=>r.item_id===i.id)?.probability;
   return '<button data-piece="'+i.id+'" aria-pressed="'+selected.includes(i)+'" style="--gem:'+colors[n]+'"><small>'+labels[n]+' <em>'+(owns(i)?'✓':w?+(w*100).toFixed(2)+'%':'—')+'</em></small>'+window.LeuraStudio.itemArt(i)+'<b>'+i.name+'</b><span>'+i.rarity+'</span></button>';
  }).join('');
  const pending=['paddle','trail','arena','crest'].map(k=>R.byId.get(gear[k])).filter(i=>i&&!owns(i));
  button('apply').disabled=busy||pending.length>0;
  button('apply').textContent=pending.length?'Примерка':'Применить';
  button('case').disabled=busy||!box()||!profile();
  button('case').textContent='Кейс серии ↗';
  button('owned').disabled=!items.some(owns);
  button('strip').disabled=!gear.crest;
  $('#aHint').textContent=!profile()?'Дизайн сохранится на этом устройстве для тренировок.':pending.length?
    'Примерка. Осталось получить '+pending.map(i=>'«'+i.name+'»').join(', ')+'.':
    (window.LeuraCustomBackground.hasPhoto()?'Твоё фото пока заменяет поле серии. ':'')+'Соперники увидят твой дизайн в матче.';
  const selectedField=R.byId.get(gear.arena);
  g.fillStyle='#141927';g.fillRect(0,0,720,356);
  if(selectedField)R.field(g,0,-200,720,756,gear.arena);
  else {const bg=g.createRadialGradient(515,150,20,560,150,380);bg.addColorStop(0,suite.mid);bg.addColorStop(1,suite.ink);g.fillStyle=bg;g.fillRect(0,0,720,356)}
  const grad=g.createLinearGradient(0,0,480,0);grad.addColorStop(0,'#080913f5');grad.addColorStop(1,'#08091300');g.fillStyle=grad;g.fillRect(0,0,720,356);
  for(let n=0;n<9;n++)R.trail(g,gear.trail,285+n*31,332-1.6*n*n,6+n,0);
  draw(0);
 }
 function reset(){
  const eq=current();undo=[];source=eq.puck;$('#paintSource').value=source;$('#dropSample').hidden=true;channel='body';
  base={puck:eq.puck,paddle:eq.paddle,trail:eq.trail,arena:eq.arena,crest:eq.crest,flair:eq.flair,edge:eq.edge||0,design:eq.design};gear={...base};refresh();
 }
 function close(){if(!busy&&modal.open)modal.close()}
 modal.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
 modal.addEventListener('close',()=>{cancelAnimationFrame(frame);window.DaksiArena.restoreBack();opener?.focus({preventScroll:true})});
 entry.onclick=()=>open(entry);
 modal.onclick=async e=>{
  const b=e.target.closest('button');if(!b||busy)return;
  const {act,choose,piece,edge}=b.dataset;
  const {pageTo,paint,material,mark,ownedPiece}=b.dataset;
  if(pageTo)return switchPage(pageTo);
  if(b.dataset.channel){channel=b.dataset.channel;refreshDesign();return}
  if(paint)return change({[channel]:paint});
  if(material)return change({material});
  if(mark){remember();delete gear.crest;change({mark},false);refresh();return}
  if(ownedPiece){remember();gear.crest=gear.crest===ownedPiece?undefined:ownedPiece;refresh();return}
  if(act==='pipette'){$('#dropSample').hidden=!$('#dropSample').hidden;sampleFace();return}
  if(act==='swap')return change({body:design().accent,accent:design().body});
  if(act==='native'){remember();delete gear.design;delete gear.crest;gear.edge=0;refresh();return}
  if(act==='undo'){if(undo.length)gear=undo.pop();refresh();return}
  if(choose){suite=R.sets.find(s=>s.id===choose);refresh();return}
  if(edge!==undefined||piece||['try','owned','strip'].includes(act))remember();
  if(edge!==undefined){gear.edge=+edge;if(gear.design)gear.design={...gear.design,accent:R.edges[gear.edge]||painted(gear).accent}}
  if(piece){const i=R.byId.get(piece);gear[i.type]=gear[i.type]===piece?base[i.type]:piece}
  if(act==='close')return close();
  if(act==='reset')return reset();
  if(act==='try'){Object.assign(gear,R.kit(suite.id));delete gear.design}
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
   if(!profile()){
    try{
     const equipped=window.DaksiArena.equipPracticeSet({paddle:gear.paddle,trail:gear.trail,arena:gear.arena});
     if(!equipped.ok){$('#aHint').textContent=equipped.error;return}
     localStorage.setItem(savedKey+'.edge',String(gear.edge||0));localEdge=gear.edge||0;
     if(gear.design)localStorage.setItem(savedKey,JSON.stringify(gear.design));else localStorage.removeItem(savedKey);
     localPaint=gear.design||null;badge();close();online.notify('Сохранено для тренировок');
    }catch{$('#aHint').textContent='Нет доступа к памяти устройства.'}
    return;
   }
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
