/* Stickers use the same normalized face coordinates on the table and in the editor. */
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const dialog = byId('puckEditor'), canvas = byId('puckDesign');
  const catalogue = window.LeuraPucks;
  const atlas = new Image();
  atlas.src = byId('courtArt').content.querySelector('[data-puck-sheet]').src;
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
  function face(target,puck,items) {
    const c=target.getContext('2d'),w=target.width,mid=w/2;
    const item=catalogue.find(puck)||catalogue.find(catalogue.starter);
    c.clearRect(0,0,w,w);c.save();c.beginPath();c.arc(mid,mid,mid,0,Math.PI*2);c.clip();
    c.fillStyle='#103658';c.fillRect(0,0,w,w);
    if(atlas.naturalWidth){
      const size=atlas.naturalWidth/4;
      c.drawImage(atlas,(item.face%4)*size,Math.floor(item.face/4)*size,size,size,-w*.026,-w*.026,w*1.052,w*1.052);
    } else if(!atlas.complete) {
      atlas.addEventListener('load',()=>{if(target.isConnected)face(target,puck,items);},{once:true});
    }
    paint(c,items,mid,mid,w);c.restore();
  }
  let puck, account, draft=[], selected=-1, history=[], drag, pending=false, opener;
  const status=msg=>{byId('editorStatus').textContent=msg;};
  const copy=items=>items.map(item=>({...item}));
  function remember(){
    history.push(copy(draft));if(history.length>25)history.shift();
  }
  function limit(item){
    const distance=Math.hypot(item.x,item.y), radius=48-item.size/2;
    if(distance>radius){item.x*=radius/distance;item.y*=radius/distance;}
  }
  function redraw(){
    face(canvas,puck,draft);
    const item=draft[selected];
    if(item){
      const c=canvas.getContext('2d'),unit=canvas.width/100;
      c.save();c.strokeStyle='#fff';c.lineWidth=3;c.setLineDash([9,6]);
      c.beginPath();c.arc((50+item.x)*unit,(50+item.y)*unit,item.size*.51*unit,0,Math.PI*2);c.stroke();c.restore();
    }
  }
  function refresh(){
    redraw();
    byId('artCount').textContent='Наклейки · '+draft.length+'/3';
    byId('deleteArt').disabled=selected<0;
    byId('undoArt').disabled=!history.length;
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
    status(draft.length?'Перетащи наклейку по шайбе или выбери её номер.':'Выбери наклейку ниже.');
  }
  function open(button){
    if(dialog.open)return;
    const user=window.LeuraOnline?.getProfile();
    account=user?.id||null;
    if(button.dataset.editPuck==='account'&&!account)return;
    puck=(account?user.equipped?.puck:window.DaksiArena.getPracticeEquipment().puck)||catalogue.starter;
    draft=copy(account?user.stats?.puckArt?.[puck]||[]:local(puck));
    selected=draft.length-1;history=[];opener=button;
    byId('editorScope').textContent=(account?'Аккаунт':'Тренировка')+' · '+catalogue.find(puck).name;
    dialog.showModal();refresh();window.DaksiArena.setBack(close);
  }
  function close(){
    if(pending||!dialog.open)return;
    drag=null;dialog.close();opener?.focus({preventScroll:true});window.DaksiArena.restoreBack();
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
  byId('undoArt').onclick=()=>{if(!history.length)return;draft=history.pop();selected=draft.length-1;refresh();};
  function point(e){
    const r=canvas.getBoundingClientRect();return [(e.clientX-r.left)*100/r.width-50,(e.clientY-r.top)*100/r.height-50];
  }
  canvas.onpointerdown=e=>{
    if(!e.isPrimary||drag)return;
    const [x,y]=point(e);
    const i=draft.findLastIndex(d=>Math.hypot(d.x-x,d.y-y)<Math.max(11,d.size*.55));
    if(i<0)return;
    selected=i;drag={pointer:e.pointerId,x:x-draft[i].x,y:y-draft[i].y};canvas.setPointerCapture(e.pointerId);refresh();
  };
  canvas.onpointermove=e=>{
    if(drag?.pointer!==e.pointerId)return;
    if(!drag.moved){remember();drag.moved=true;}
    const [x,y]=point(e),item=draft[selected];if(!item)return;
    item.x=x-drag.x;item.y=y-drag.y;limit(item);redraw();
  };
  canvas.onlostpointercapture=()=>{drag=null;refresh();};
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
  byId('saveArt').onclick=async()=>{
    if(pending)return;
    pending=true;dialog.inert=true;status('Сохраняем…');
    try{
      if(account){
        if(account!==window.LeuraOnline.getProfile()?.id)throw Error('Аккаунт изменился. Открой редактор снова.');
        await window.LeuraOnline.request('/api/collection/puck-art',{method:'POST',headers:{'Idempotency-Key':crypto.randomUUID()},body:{puck,stickers:draft}});
        await window.LeuraOnline.refresh();
      }else{
        const data={...saved,[puck]:copy(draft)};
        localStorage.setItem(localKey,JSON.stringify(data));saved=data;
        window.DaksiArena.getStyle().stickers=local(puck);
      }
      pending=false;close();window.LeuraSocial?.refresh();
    }catch(error){status(error.message||'Ошибка сохранения. Повтори попытку.');}
    finally{pending=false;dialog.inert=false;}
  };
  window.LeuraPuckArt={paint,face,local,close,isOpen:()=>dialog.open};
})();
