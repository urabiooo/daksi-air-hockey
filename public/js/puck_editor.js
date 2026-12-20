/* Stickers use the same normalized face coordinates on the table and in the editor. */
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const dialog = byId('puckEditor'), canvas = byId('puckDesign');
  const catalogue = window.LeuraPucks;
  const renderer=window.DaksiArenaRenderer;
  const labels = ['Молния','Звезда','Корона','Кот','Огонь','Сердце','Снежинка','Призрак','Планета','Вишни','Кристалл','Когти'];
  const shapes = [
    ['#ffcc2e','M2 -44 L-31 6 -6 6 -17 44 32 -10 8 -10 22 -44Z'],
    ['#33e0ff','M0 -43 L12 -14 42 -11 20 9 26 37 0 23 -26 37 -20 9 -42 -11 -12 -14Z'],
    ['#ffbe30','M-41 -21 L-20 -6 0 -33 20 -6 41 -21 29 24 -29 24Z M-28 33 H28'],
    ['#fff0ed','M-34 -8 L-32 -36 -11 -23 Q0 -26 11 -23 L32 -36 34 -8 Q47 34 0 34 Q-47 34 -34 -8Z'],
    ['#ff6626','M-4 -43 Q25 -24 17 -8 L30 -19 Q47 23 9 38 Q-40 42 -34 -5 L-22 5 Q-11 -7 -4 -43Z'],
    ['#ff477e','M0 37 C-76 -12 -24 -54 0 -24 C24 -54 76 -12 0 37Z'],
    ['#7df6ff','M0 -41 V41 M-35 -20 L35 20 M-35 20 L35 -20 M-11 -32 L0 -21 11 -32 M-11 32 L0 21 11 32'],
    ['#e7d8ff','M-32 31 V-6 A32 32 0 0 1 32 -6 V31 L17 21 0 34 -17 21Z'],
    ['#b073ff','M-29 0 A29 29 0 1 1 29 0 A29 29 0 1 1 -29 0Z'],
    ['#ff3268','M-38 13 A17 17 0 1 1 -4 13 A17 17 0 1 1 -38 13 M4 17 A17 17 0 1 1 38 17 A17 17 0 1 1 4 17'],
    ['#54edcf','M-42 -9 L-24 -29 24 -29 42 -9 0 37Z'],
    ['#fa5967','M-34 25 L-22 -26 -12 -33 -23 14Z M-13 37 L0 -31 12 -40 0 24Z M10 30 L25 -19 36 -28 23 16Z']
  ].map(([color,d])=>({color,path:new Path2D(d)}));
  const localKey = 'leura.training.puckArt.v1';
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(localKey)) || {}; } catch {}
  if(typeof saved!=='object'||Array.isArray(saved))saved={};
  for(const [id,items] of Object.entries(saved)){
    if(id.startsWith('coat_')&&catalogue.validFinish(items))continue;
    if(!Array.isArray(items)||items.length>3||items.some(d=>!catalogue.stickers.includes(d?.shape)
      ||![d.x,d.y,d.size,d.angle].every(Number.isFinite)||d.size<12||d.size>46||Math.abs(d.angle)>180||Math.hypot(d.x,d.y)+d.size/2>48.01))delete saved[id];
  }
  const local = id => Array.isArray(saved[id]) ? saved[id] : [];
  function emblem(c,shape) {
    const art = shapes[catalogue.stickers.indexOf(shape)];
    if (!art) return;
    c.lineCap='round'; c.lineJoin='round';
    c.lineWidth=11; c.strokeStyle='#fcfeff'; c.stroke(art.path);
    c.lineWidth=6; c.strokeStyle='#10132b'; c.stroke(art.path);
    c.fillStyle=art.color; c.fill(art.path);
    c.lineWidth=4;
    if (shape==='cat'||shape==='ghost') {
      c.fillStyle='#231832';
      for(const x of [-13,13]){c.beginPath();c.ellipse(x,-3,4,6,0,0,Math.PI*2);c.fill();}
      c.stroke(new Path2D('M-6 7 Q0 16 6 7'));
      c.fillStyle='#ff93b9';c.fillRect(-28,5,8,4);c.fillRect(20,5,8,4);
    } else if (shape==='planet') {
      c.rotate(-.43);c.strokeStyle='#ffed87';c.lineWidth=6;c.beginPath();c.ellipse(0,0,42,10,0,-.45,Math.PI+.45);c.stroke();
    } else if (shape==='cherry') {
      c.strokeStyle='#6afa85';c.lineWidth=6;c.stroke(new Path2D('M-19 2 Q-15 -25 6 -34 L19 2 M6 -34 Q22 -41 31 -30Z'));
    } else if (shape==='diamond') {
      c.stroke(new Path2D('M-39 -9 H39 M-13 -9 L0 33 13 -9 0 -27Z'));
    } else if (shape==='flame') {
      c.fillStyle='#ffe961';c.fill(new Path2D('M-9 30 Q-21 17 -4 -4 Q22 22 5 31Z'));
    } else if (shape==='crown') {
      c.fillStyle='#dc306c';c.fill(new Path2D('M0 -9 L8 3 0 14 -8 3Z'));
    }
  }
  function paint(c,items,x,y,diameter) {
    c.save();c.translate(x,y);c.scale(diameter/100,diameter/100);
    c.beginPath();c.arc(0,0,49,0,Math.PI*2);c.clip();
    for(const entry of items.slice(0,3)){
      if(!entry||!catalogue.stickers.includes(entry.shape))continue;
      c.save();c.translate(entry.x,entry.y);c.rotate(entry.angle*Math.PI/180);
      c.scale(entry.size/100,entry.size/100);emblem(c,entry.shape);c.restore();
    }
    c.restore();
  }
  const surfaces=catalogue.trim;
  const localFinish=id=>saved['coat_'+id]||[0,0,0,0];
  const rims=['#b9d1ef','#24e6ff','#b07bff','#ffba39','#ff548c'];
  function coat(c,f,x,y,w){
    if(!f?.some(Boolean))return;
    c.save();c.translate(x,y);c.scale(w/100,w/100);
    c.beginPath();c.arc(0,0,49,0,Math.PI*2);c.clip();
    if(f[0]===1){
      c.strokeStyle='#0007';c.lineWidth=1.6;
      for(let n=-110;n<110;n+=4){c.beginPath();c.moveTo(n,-50);c.lineTo(n+90,50);c.stroke();}
    }else if(f[0]){
      const shine=c.createLinearGradient(-40,-20,40,20);
      const colors=f[0]===2?['#bedaff66','#0005','#fff9','#19527c55','#ffffff70']:['#84fff693','#9965ff66','#ff90d988','#ffff9788','#92f7ff66'];
      colors.forEach((v,i)=>shine.addColorStop(i/4,v));c.fillStyle=shine;c.fillRect(-50,-50,100,100);
    }
    if(f[1]){
      c.strokeStyle=rims[f[1]];c.lineWidth=4;c.beginPath();c.arc(0,0,46,0,Math.PI*2);c.stroke();
      c.strokeStyle='#fff';c.lineWidth=1;c.beginPath();c.arc(0,0,46,3.8,5.25);c.stroke();
    }
    c.restore();
  }
  // The face is 72 game units across. Decals use the 67-unit printable area.
  const printable=67/72;
  function face(target,puck,items,finish) {
    const gear={puck:catalogue.find(puck)?.id||catalogue.starter,stickers:items,finish};
    if(!renderer.preview(target,'puck',gear,true)){
      renderer.onFaceReady(()=>{
        if(target===canvas){if(dialog.open)redraw()}
        else renderer.preview(target,'puck',gear,true);
      });
    }
  }
  let finish=[0,0,0,0],future=[],tab=0,kitKey,previewFrame,puck, account, draft=[], selected=-1, history=[], drag, pending=false, opener;
  const status=msg=>{byId('editorStatus').textContent=msg;};
  const copy=items=>items.map(item=>({...item}));
  function remember(){
    future=[];history.push(state());if(history.length>25)history.shift();
  }
  function limit(item){
    const distance=Math.hypot(item.x,item.y), radius=48-item.size/2;
    if(distance>radius){item.x*=radius/distance;item.y*=radius/distance;}
  }
  function redraw(){
    face(canvas,puck,draft,finish);
    const item=draft[selected];
    if(item){
      const c=canvas.getContext('2d'),unit=canvas.width*printable/100;
      c.save();c.strokeStyle='#fff';c.lineWidth=3;c.setLineDash([9,6]);
      c.beginPath();c.arc(canvas.width/2+item.x*unit,canvas.height/2+item.y*unit,item.size*.51*unit,0,Math.PI*2);c.stroke();c.restore();
    }
  }
  function refresh(){
    redraw();
    byId('artCount').textContent='Наклейки · '+draft.length+'/3';
    byId('deleteArt').disabled=selected<0;
    byId('undoArt').disabled=!history.length;byId('redoArt').disabled=!future.length;
    for(const id of ['artSize','artAngle']){
      const input=byId(id);input.disabled=selected<0;
      input.value=draft[selected]?.[id==='artSize'?'size':'angle']??(id==='artSize'?32:0);
    }
    const cells=draft.map((item,i)=>{
      const b=document.createElement('button');b.textContent=(i+1)+' · '+labels[catalogue.stickers.indexOf(item.shape)];
      b.setAttribute('aria-pressed',String(i===selected));b.onclick=()=>{selected=i;refresh();};return b;
    });
    byId('artLayers').replaceChildren(...cells);
    for(const b of byId('stickerTray').children)b.disabled=draft.length>=3;
    if(tab>0){choices();return;}
    status(draft.length?'Перетащи наклейку по шайбе или выбери её номер.':'Выбери наклейку. Её можно двигать двумя пальцами.');
  }
  // Drafts, undo and redo belong to a single face. Switching the selected
  // model must never transfer or erase the other puck's saved artwork.
  const drafts=new Map();
  function original(id){
    const u=account?window.LeuraOnline.getProfile():null;
    const decals=account?u?.stats?.puckArt?.[id]||[]:local(id);
    const coat=account?u?.stats?.finishes?.[id]||[0,0,0,0]:localFinish(id);
    return {puck:id,draft:copy(decals),finish:[...coat],history:[],future:[]};
  }
  function choosePuck(id){
    if(!owned().includes(id)||!catalogue.find(id))return;
    if(puck)drafts.set(puck,{...state(),history,future});
    stopPreview();pointers.clear();drag=null;
    const next=drafts.get(id)||original(id);
    history=next.history;future=next.future;
    restore(next);
  }
  function worn(){
    return account?window.LeuraOnline.getProfile()?.equipped?.puck:window.DaksiArena.getPracticeEquipment().puck;
  }
  function open(button){
    if(dialog.open)return;
    const user=window.LeuraOnline?.getProfile();
    account=button.dataset.editPuck==='practice'?null:user?.id||null;
    if(button.dataset.editPuck==='account'&&!account)return;
    const id=button.dataset.puckId||worn()||catalogue.starter;
    if(!catalogue.find(id)||!owned().includes(id))return window.LeuraOnline?.notify('Шайбы уже нет в коллекции.');
    drafts.clear();puck=null;tab=0;
    opener=button;kitKey='leura.design.37.'+(account||'local');
    choosePuck(id);selectTab(0);kits();byId('artKits').open=false;dialog.querySelector('.fineArt').open=false;
    dialog.showModal();dialog.scrollTop=0;window.DaksiArena.setBack(close);
  }
  function close(){
    if(pending||!dialog.open)return;
    stopPreview();pointers.clear();drag=null;dialog.close();opener?.focus({preventScroll:true});window.DaksiArena.restoreBack();
  }
  catalogue.stickers.forEach((shape,i)=>{
    const b=document.createElement('button'),icon=document.createElement('canvas');
    icon.width=icon.height=96;b.setAttribute('aria-label',labels[i]);b.append(icon);
    const c=icon.getContext('2d');c.translate(48,48);emblem(c,shape);
    b.onclick=()=>{
      if(draft.length>=3)return;
      remember();const [x,y]=[[0,-15],[-19,12],[19,12]][draft.length];
      selected=draft.push({shape,x,y,size:34,angle:0})-1;refresh();
    };
    byId('stickerTray').append(b);
  });
  document.addEventListener('click',e=>{const b=e.target.closest('[data-edit-puck]');if(b)open(b);});
  byId('closeEditor').onclick=close;
  dialog.oncancel=e=>{e.preventDefault();close();};
  byId('deleteArt').onclick=()=>{if(selected<0)return;remember();draft.splice(selected,1);selected=draft.length-1;refresh();};
  function state(){return {puck,finish:[...finish],draft:copy(draft)};}
  function restore(v){puck=v.puck;draft=copy(v.draft);finish=[...v.finish];selected=draft.length-1;scope();refresh();}
  function scope(){
    byId('editorScope').textContent=(account?'Аккаунт':'Тренировка')+' · '+catalogue.find(puck).name;
    const equipped=worn()===puck;
    byId('saveOnly45').hidden=equipped;
    byId('saveArt').textContent=equipped?'Сохранить':'Сохранить и надеть';
  }
  byId('undoArt').onclick=()=>{if(!history.length)return;future.push(state());restore(history.pop());};
  byId('redoArt').onclick=()=>{if(!future.length)return;history.push(state());restore(future.pop());};
  function button(text,fn){const b=document.createElement('button');b.textContent=text;b.onclick=fn;return b;}
  function owned(){const u=window.LeuraOnline.getProfile();return account?u?.owned||u?.inventory||[]:window.DaksiArena.getPracticeState().inventory;}
  function selectTab(i){
    tab=i;stopPreview();
    byId('stickersPanel').hidden=!!i;byId('styleChoices').hidden=!i;
    Array.from(byId('styleTabs').children).forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));refresh();
  }
  Array.from(byId('styleTabs').children).forEach((b,i)=>b.onclick=()=>selectTab(i));
  function choices(){
    const el=byId('styleChoices');el.replaceChildren();const n=tab-2;
    if(tab===1){
      const ids=owned();
      catalogue.items.filter(item=>ids.includes(item.id)).forEach(item=>{
        const b=button(item.name,()=>{
          if(puck===item.id)return;
          choosePuck(item.id);selectTab(0);
        });
        const c=document.createElement('canvas');c.width=c.height=124;
        const look=puck===item.id?{draft,finish}:drafts.get(item.id)||original(item.id);
        b.dataset.face45=item.id;
        b.prepend(c);b.setAttribute('aria-pressed',String(puck===item.id));el.append(b);face(c,item.id,look.draft,look.finish);
        if(worn()===item.id)b.append(' ✓');
      });
      status('У каждой шайбы свой дизайн. Сохраняется только выбранная.');
    }else{
      Object.values(surfaces)[n].forEach((label,i)=>{
        const b=button(label,()=>{remember();finish[n]=i;refresh();if(n>=2)startPreview();});
        b.setAttribute('aria-pressed',String(i===finish[n]));
        if(n===1||n===2)b.style.borderBottom='3px solid '+(n===1?rims[i]:window.LeuraShow.tails[i]||'#98abcf');
        el.append(b);
      });
      status(n>=2?'Нажми на эффект для просмотра.':'Оформление не меняет скорость и размер шайбы.');
    }
  }
  function kits(){
    const list=byId('artSaves');list.replaceChildren();
    for(let i=0;i<3;i++){
      const key=kitKey+'.'+i;let item;
      try{item=JSON.parse(localStorage.getItem(key));}catch{}
      const row=document.createElement('div');row.className='party-tools';
      const load=button(item?.name||'Слот '+(i+1),()=>{
        if(!owned().includes(item?.puck)||!catalogue.validFinish(item.finish)||!Array.isArray(item.draft)||item.draft.length>3)return status('Облик недоступен.');
        if(puck!==item.puck)choosePuck(item.puck);remember();restore(item);status('Загружен дизайн «'+item.name+'».');
      });
      load.disabled=!item;row.append(load,button(item?'Заменить':'Запомнить',()=>{
        const name=prompt('Название дизайна на этом устройстве',item?.name||catalogue.find(puck).name)?.trim().slice(0,20);
        if(!name)return;
        try{localStorage.setItem(key,JSON.stringify({...state(),name}));kits();}catch{status('Память браузера недоступна.');}
      }));list.append(row);
    }
  }
  byId('resetArt').onclick=()=>{remember();finish=[0,0,0,0];draft=[];selected=-1;refresh();};
  byId('randomArt').onclick=()=>{remember();finish=Object.values(surfaces).map(a=>Math.floor(Math.random()*a.length));
    draft=[{shape:catalogue.stickers[Math.floor(Math.random()*12)],x:0,y:0,angle:0,size:43}];selected=0;refresh();};
  function stopPreview(){cancelAnimationFrame(previewFrame);byId('testSpin').hidden=true;canvas.hidden=false;byId('previewArt').textContent='Проверить';}
  function startPreview(){
    stopPreview();const test=byId('testSpin'),c=test.getContext('2d'),start=performance.now();
    const art=document.createElement('canvas');art.width=art.height=220;face(art,puck,draft,finish);
    test.hidden=false;canvas.hidden=true;byId('previewArt').textContent='Вернуться';
    function frame(t){
      const phase=((t-start)%2250)/2250,p=Math.min(1,phase*1.72),x=300-180*Math.sin(p*3.14),y=310-p*298;
      c.clearRect(0,0,600,360);c.strokeStyle='#7becff';c.lineWidth=5;c.strokeRect(203,2,194,12);
      if(p<1){
        c.beginPath();c.moveTo(x,y);c.lineTo(x+Math.cos(p*3.14)*92,y+55);c.strokeStyle=window.LeuraShow.tails[finish[2]]||'#ccf8ff';c.lineWidth=14;c.stroke();
        c.save();c.translate(x,y);c.rotate(p*6);c.drawImage(art,-52,-52,104,104);c.restore();
      }else window.LeuraShow.paintGoal(c,300,15,440,1,finish[3],(phase-.58)/.42);
      previewFrame=requestAnimationFrame(frame);
    }
    previewFrame=requestAnimationFrame(frame);
  }
  byId('previewArt').onclick=()=>byId('testSpin').hidden?startPreview():stopPreview();
  const pointers=new Map();
  function point(e){
    const r=canvas.getBoundingClientRect();return [((e.clientX-r.left)*100/r.width-50)/printable,((e.clientY-r.top)*100/r.height-50)/printable];
  }
  canvas.onpointerdown=e=>{
    if(drag&&pointers.size===1&&selected>=0){
      const a=pointers.get(drag.pointer),b=point(e);if(!a)return;
      pointers.set(e.pointerId,b);canvas.setPointerCapture(e.pointerId);
      drag.pinch={size:draft[selected].size,angle:draft[selected].angle,len:Math.max(1,Math.hypot(b[1]-a[1],b[0]-a[0])),rot:Math.atan2(b[1]-a[1],b[0]-a[0])};return;
    }
    if(!e.isPrimary||drag)return;
    const [x,y]=point(e);
    const i=draft.findLastIndex(d=>Math.hypot(d.x-x,d.y-y)<Math.max(11,d.size*.55));
    if(i<0)return;
    pointers.set(e.pointerId,[x,y]);selected=i;drag={pointer:e.pointerId,x:x-draft[i].x,y:y-draft[i].y};canvas.setPointerCapture(e.pointerId);refresh();
  };
  canvas.onpointermove=e=>{
    if(!drag||!pointers.has(e.pointerId))return;
    pointers.set(e.pointerId,point(e));
    if(!drag.moved){remember();drag.moved=true;}
    const [x,y]=point(e),item=draft[selected];if(!item)return;
    if(drag.pinch){
      const [a,b]=pointers.values(),d=drag.pinch;
      item.size=Math.round(Math.max(12,Math.min(46,d.size*Math.hypot(b[1]-a[1],b[0]-a[0])/d.len)));
      item.angle=Math.round((d.angle+(Math.atan2(b[1]-a[1],b[0]-a[0])-d.rot)*180/Math.PI+900)%360-180);
    }else{item.x=x-drag.x;item.y=y-drag.y;}
    limit(item);redraw();
  };
  canvas.onlostpointercapture=()=>{pointers.clear();drag=null;refresh();};
  canvas.onkeydown=e=>{
    const dir={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
    if(!dir||selected<0)return;e.preventDefault();remember();const d=draft[selected];d.x+=dir[0];d.y+=dir[1];limit(d);refresh();
  };
  for(const [id,key] of [['artSize','size'],['artAngle','angle']]){
    const input=byId(id);
    input.oninput=()=>{if(selected<0)return;if(!input.dataset.moving){remember();input.dataset.moving='1';}
      const item=draft[selected];item[key]=Number(input.value);limit(item);redraw();};
    input.onchange=()=>{delete input.dataset.moving;refresh();};
  }
  byId('saveOnly45').onclick=()=>save(false);
  byId('saveArt').onclick=()=>save(true);
  async function save(equip){
    if(pending)return;
    pending=true;dialog.inert=true;status('Сохраняем…');
    try{
      if(account){
        if(!owned().includes(puck)||account!==window.LeuraOnline.getProfile()?.id)throw Error('Аккаунт изменился. Открой редактор снова.');
        await window.LeuraOnline.request('/api/collection/puck-art',{method:'POST',headers:{'Idempotency-Key':crypto.randomUUID()},body:{puck,stickers:draft,finish}});
        if(equip&&worn()!==puck){
          await window.LeuraOnline.request('/api/shop/equip',{method:'POST',headers:{'Idempotency-Key':crypto.randomUUID()},body:{item_id:puck}});
        }
        if(equip)window.dispatchEvent(new Event('leura:equipped-account'));
        await window.LeuraOnline.refresh();
        window.LeuraOnline.renderShop();
      }else{
        const data={...saved,[puck]:copy(draft),['coat_'+puck]:[...finish]};
        localStorage.setItem(localKey,JSON.stringify(data));saved=data;
        if(equip){
          const equipped=window.DaksiArena.equipPracticeSet({puck});if(!equipped.ok)throw Error(equipped.error);
        }else window.DaksiArena.renderGear();
      }
      pending=false;close();window.refreshKit?.();window.LeuraSocial?.refresh();
      window.LeuraPersonal?.badge();
      window.LeuraOnline.notify(catalogue.find(puck).name+(equip?' · на льду':' · дизайн сохранён'));
    }catch(error){status(error.message||'Ошибка сохранения. Повтори попытку.');}
    finally{pending=false;dialog.inert=false;}
  };
  function inspect(p){
    const modal=byId('faceInspect'),info=catalogue.find(p.puck)||catalogue.find(catalogue.starter);
    byId('faceOwner').textContent=p.name;
    byId('faceSpec').textContent=[info.name,info.rarity,(p.goals||0)+' гол.',surfaces.goal[p.finish?.[3]||0]].join(' · ');
    modal.showModal();face(byId('faceLook'),p.puck,p.stickers||[],p.finish);
    window.DaksiArena.setBack(()=>modal.close());
    modal.onclose=()=>window.DaksiArena.restoreBack();
  }
  byId('closeFace').onclick=()=>byId('faceInspect').close();
  window.LeuraPuckArt={paint,face,local,localFinish,coat,inspect,close,isOpen:()=>dialog.open};
})();
