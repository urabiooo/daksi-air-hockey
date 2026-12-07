/* A single selected illustration is decoded. The rink renderer caches the static paint. */
(function(root) {
  'use strict';
  const template = document.getElementById('glassArt');
  let active;
  function load(key,entry) {
    const source=template.content.querySelector('[data-glass="'+key+'"]');
    if(!source)return null;
    const image=new Image();
    image.onload=()=>{entry.key+='+';};
    image.decoding='async';
    image.src=source.getAttribute('src');
    return image;
  }
  function select(id) {
    if(active?.id===id)return active;
    const item=root.LeuraGlass.find(id);
    if(!item){active=null;return null;}
    active={id,key:id,kind:item.motion};
    active.art=load(item.glass,active);
    if(['lumi','chibi'].includes(item.motion))active.pet=load(item.motion,active);
    return active;
  }
  function onGlass(c,s,draw) {
    const f=s.field,width=f.right-f.left-8,height=f.bottom-f.top-8;
    c.save();
    c.beginPath();c.rect(f.left+4,f.top+4,width,height);c.clip();
    const scale=Math.max(width/420,height/910);
    c.translate(f.left+4+(width-scale*420)/2,f.top+4+(height-scale*910)/2);
    c.scale(scale,scale);draw();c.restore();
  }
  function surface(c,s) {
    if(!active?.art?.naturalWidth)return;
    onGlass(c,s,()=>{
      c.drawImage(active.art,0,0,420,910);
      c.fillStyle=s.highContrast?'rgba(6,11,26,.74)':'rgba(6,11,26,.43)';
      c.fillRect(0,0,420,910);
    });
    const f=s.field, mx=(f.left+f.right)/2,my=(f.top+f.bottom)/2;
    c.save();c.strokeStyle='rgba(214,232,252,.38)';c.lineWidth=2;
    c.beginPath();c.moveTo(f.left+4,my);c.lineTo(f.right-4,my);c.stroke();
    c.beginPath();c.arc(mx,my,(f.right-f.left)*.145,0,2*Math.PI);c.stroke();c.restore();
  }
  function dragon(c,t,jump) {
    // The optical shutter covers the eye on the painted head.
    const blink=Math.max(0,1-Math.abs(t%4.6-3.8)/.14);
    if(blink>0){
      c.save();c.translate(314,206);c.rotate(-.88);
      c.fillStyle='#405670';c.beginPath();c.ellipse(0,0,13,6*blink,0,0,2*Math.PI);c.fill();c.restore();
    }
    if(jump<=0)return;
    // Articulated titanium feathers unfurl from the dragon's far shoulder.
    c.save();c.translate(424,430);c.scale(jump,jump);
    const metals=['#6985a5','#c4d7e5','#899fb3','#d3d8e0','#a7bbcf'];
    for(let i=0;i<metals.length;i++){
      c.save();c.rotate((i-1)*.16);
      c.fillStyle=metals[i];c.strokeStyle='#31475d';c.lineWidth=2;
      c.beginPath();c.moveTo(4,22);c.quadraticCurveTo(-30,6,-52,-36);
      c.lineTo(-116+i*7,-150+i*9);c.lineTo(-48,-61);c.lineTo(-22,-30);c.closePath();c.fill();c.stroke();c.restore();
    }
    c.restore();
  }
  function animate(c,s) {
    if(!active?.kind || !active.art?.naturalWidth)return;
    const a=active;
    if(a.match!==s.matchID || a.last===undefined){
      a.match=s.matchID;a.goals=s.goals;a.time=0;a.goalTime=-10;a.last=s.now;
    }
    if(!s.paused)a.time+=Math.max(0,Math.min(.05,(s.now-a.last)/1000));
    a.last=s.now;
    if(s.goals>a.goals)a.goalTime=a.time;
    a.goals=s.goals;
    const t=s.reduced?0:a.time,age=a.time-a.goalTime;
    const jump=!s.reduced&&age<.85?Math.sin(Math.PI*age/.85):0;
    if(a.kind==='cobalt'&&(s.reduced||(!jump&&Math.abs(t%4.6-3.8)>.14)))return;
    onGlass(c,s,()=>{
      c.globalAlpha=s.highContrast?.40:.79;
      if(a.kind==='cobalt'){dragon(c,t,jump);return;}
      if(!a.pet?.naturalWidth)return;
      const beat=Math.sin(t*Math.PI/1.2),chibi=a.kind==='chibi',w=156,h=w*a.pet.naturalHeight/a.pet.naturalWidth;
      c.translate(105+(chibi?beat*3:0),175+(chibi?Math.cos(t*Math.PI/0.6)*3:beat*8)-jump*29);
      c.rotate(beat*(chibi?.075:.038)+jump*.12);
      c.scale(1-beat*.018,1+beat*.018);c.drawImage(a.pet,-w/2,-h/2,w,h);
    });
  }
  root.LeuraGlassMotion={select,surface,animate};
})(window);
