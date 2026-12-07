/* The cabinet is a stationary stage behind the transparent gameplay canvas.
 * The image opening and goal mouths are mounted on the physics coordinates. */
(function (root) {
  'use strict';

  const mounts = {
    // Measurements in the original artwork, left lip, left/right goal posts, right lip.
    solstice: {size:[1024,1536], columns:[164,415,606,855], ends:[190,1307], ice:'#10303b', trim:'#a3d5ce', paint:'#6c8f96', day:'#d9e8ef'},
    pines: {size:[509,1024], columns:[67,185,323,442], ends:[166,786], ice:'#293e2d', trim:'#dca767', paint:'#97a879', day:'#e9e7ce'},
    aurora: {size:[511,1024], columns:[61,190,319,449], ends:[165,785], ice:'#143f51', trim:'#94e0ec', paint:'#74b2d0', day:'#deedf0'},
    gala: {size:[508,1024], columns:[62,181,328,444], ends:[166,782], ice:'#412b34', trim:'#ebc888', paint:'#b18a8a', day:'#ede1d6'}
  };
  const owned = {'surround-pines':'pines','surround-auroralake':'aurora','surround-gala':'gala'};
  const game = document.getElementById('game');
  const stage = document.getElementById('courtBackdrop');
  const template = document.getElementById('courtArt');
  if (!game || !stage || !template) return;
  const hud = game.querySelector('.game-hud'), toolbar = game.querySelector('.game-toolbar');
  const images = new Map();
  let active = 'club', view = null, lastPaint = '';

  function finishFor(equipped, season) {
    return owned[equipped] || (season === 'club' ? 'club' : 'solstice');
  }
  function source(name) {
    return template.content.querySelector('[data-cabinet="'+name+'"]')?.getAttribute('src') || '';
  }
  function imageFor(name) {
    if (images.has(name)) return images.get(name);
    const img = new Image();
    img.decoding = 'async';
    const entry = {img, ready:false};
    images.set(name, entry);
    img.onload = () => {
      entry.ready = true;
      if (active === name || (active === 'solstice' && name === 'solstice-tall')) paint();
    };
    img.onerror = () => {
      // Keep the functional cabinet under poor connectivity. A later match can retry the image.
      if (active === name || (active === 'solstice' && name === 'solstice-tall')) stage.dataset.artState = 'fallback';
      entry.failed = true;
    };
    img.src = source(name);
    return entry;
  }
  function select(name) {
    active = name === 'neon' || mounts[name] ? name : 'club';
    game.dataset.court = active;
    stage.hidden = !mounts[active];
    lastPaint = '';
    if (!stage.hidden) {
      stage.dataset.artState = 'loading';
      if(images.get(active)?.failed)images.delete(active);
      if(images.get(active+'-tall')?.failed)images.delete(active+'-tall');
      imageFor(active);
      paint();
    }
  }
  function layout(field, rotation, rect) {
    if (!rect.width || !rect.height || !game.classList.contains('active')) return;
    const bounds = game.getBoundingClientRect();
    if (bounds.width <= 849 && bounds.height > bounds.width) {
      const css = getComputedStyle(game);
      const topGap = Math.max(0,hud.offsetTop - (parseFloat(css.paddingTop) || 0));
      const bottomGap = Math.max(0,game.clientHeight - toolbar.offsetTop - toolbar.offsetHeight - (parseFloat(css.paddingBottom) || 0));
      game.style.setProperty('--cabinet-headroom',Math.min(30,Math.floor(topGap*.75))+'px');
      game.style.setProperty('--cabinet-footroom',Math.min(22,Math.floor(bottomGap*.72))+'px');
    }
    view = {field, rotation, rect, bounds};
    paint();
  }
  function paint() {
    if (!view || stage.hidden || !mounts[active]) return;
    const {field:f, rotation, rect:r, bounds:g} = view;
    if (!g.width || !g.height) return;
    const mx = r.left-g.left, my = r.top-g.top;
    const ratio = Math.min(root.devicePixelRatio || 1, 1.5, 1800 / Math.max(g.width,g.height));
    const width = Math.round(g.width*ratio), height = Math.round(g.height*ratio);
    const portraitVillage=active==='solstice' && g.height>g.width;
    const entry=portraitVillage?imageFor('solstice-tall'):images.get(active), ready=!!entry?.ready;
    const key = [active,ready,width,height,g.width,g.height,mx,my,r.width,r.height,f.id,f.goalLeft,f.goalRight,rotation].join('|');
    if (key === lastPaint) return;
    lastPaint = key;
    if (stage.width !== width) stage.width = width;
    if (stage.height !== height) stage.height = height;
    const c = stage.getContext('2d');
    if (!c) return;
    c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,width,height);
    c.setTransform(width/g.width,0,0,height/g.height,0,0);
    if(active==='solstice'){
      c.fillStyle='#111c24';c.fillRect(0,0,g.width,g.height);
      if(ready){
        const im=entry.img, scale=Math.max(g.width/im.naturalWidth,g.height/im.naturalHeight);
        const w=im.naturalWidth*scale,h=im.naturalHeight*scale;
        c.drawImage(im,(g.width-w)/2,(g.height-h)/2,w,h);
      }
    }
    c.translate(mx,my);
    c.transform(...root.DaksiCameraTransform.matrix(r.width,r.height,f.width,f.height,rotation));
    if(active==='solstice'){
      const x=f.left,y=f.top,w=f.right-x,h=f.bottom-y,edge=28;
      const frame=c.createLinearGradient(x,y,f.right,f.bottom);
      frame.addColorStop(0,'#7da6b5');frame.addColorStop(.14,'#203448');frame.addColorStop(.48,'#49677b');frame.addColorStop(.72,'#112238');frame.addColorStop(1,'#7e9ba9');
      c.beginPath();c.roundRect(x-edge,y-edge,w+edge*2,h+edge*2,26);
      c.shadowColor='#061324';c.shadowBlur=17;c.fillStyle=frame;c.fill();c.shadowBlur=0;
      c.lineWidth=3;c.strokeStyle='#accada';c.stroke();
      for(const [yy,dir] of [[y,-1],[f.bottom,1]]){
        c.fillStyle='#0c1b2a';c.fillRect(f.goalLeft,Math.min(yy,yy+dir*edge),f.goalRight-f.goalLeft,edge);
        for(const xx of [x,f.right]){
          const inward=xx===x?1:-1;
          c.beginPath();c.moveTo(xx-inward*17,yy);c.lineTo(xx-inward*17,yy+dir*11);c.lineTo(xx-inward*9,yy+dir*18);c.lineTo(xx+inward*52,yy+dir*18);
          c.strokeStyle='#cbb890';c.lineWidth=4;c.stroke();
        }
      }
      for(const xx of [x-15,f.right+15]){
        c.strokeStyle='#8dd8e9';c.lineWidth=3;
        for(const pos of [.16,.50,.84]){c.beginPath();c.moveTo(xx,y+h*pos-28);c.lineTo(xx,y+h*pos+28);c.stroke();}
      }
      stage.dataset.artState=ready?'ready':entry?.failed?'fallback':'loading';return;
    }
    const swapped = rotation % 180 !== 0;
    const sx = f.width/(swapped ? r.height : r.width);
    const spareX = Math.max(0,Math.min(mx,g.width-mx-r.width));
    const spareY = Math.max(0,Math.min(my,g.height-my-r.height));
    const side = f.left + Math.min(162,(swapped ? spareY : spareX)*sx);
    const end = f.top + Math.min(94,(swapped ? spareX : spareY)*sx);
    const dstX = [f.left-side,f.left,f.goalLeft,f.goalRight,f.right,f.right+side];
    const dstY = [f.top-end,f.top,f.bottom,f.bottom+end];
    const skin = mounts[active];
    // A same-size frame is already visible on cold starts and if the image is unavailable.
    c.fillStyle = '#252821';c.fillRect(f.left-20,f.top-20,f.right-f.left+40,f.bottom-f.top+40);
    c.strokeStyle = skin.trim;c.lineWidth = 5;c.strokeRect(f.left-10,f.top-9,f.right-f.left+20,f.bottom-f.top+18);
    if (!ready) return;
    const img = entry.img;
    const srcX = [0,...skin.columns,skin.size[0]].map(x=>x*img.naturalWidth/skin.size[0]);
    const srcY = [0,...skin.ends,skin.size[1]].map(y=>y*img.naturalHeight/skin.size[1]);
    // Do not stretch a painted goal across the wider team arena. Both goals
    // and the shoulders get independent image strips; the ice is drawn in Canvas.
    for (let row=0;row<3;row++) for (let col=0;col<5;col++) {
      if (row === 1 && col > 0 && col < 4) continue;
      c.drawImage(img,srcX[col],srcY[row],srcX[col+1]-srcX[col],srcY[row+1]-srcY[row],
        dstX[col],dstY[row],dstX[col+1]-dstX[col]+.4,dstY[row+1]-dstY[row]+.4);
    }
    stage.dataset.artState = 'ready';
  }
  root.LeuraCourts = {finishFor,select,layout,source,finish:name=>mounts[name]||null};
})(window);
