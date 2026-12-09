/* LEURA 0.28 — five premium court systems. Gameplay surfaces are deliberately static. */
(function(root,factory){
  const catalog=typeof module==='object'&&module.exports?require('./glass_catalog'):root.LeuraGlass;
  const api=factory(catalog,root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.LeuraGlassMotion=api;
})(typeof window!=='undefined'?window:globalThis,function(Glass,root){
  'use strict';
  const THEMES=Object.freeze({
    'cyber-core':Object.freeze({id:'cyber-core',name:'Cyber Core',palette:Object.freeze({
      floor:'#07111d',frame:'#31485d',rail:'#142538',surfaceTop:'#1c3448',surfaceBottom:'#102235',
      accent:'#59dce8',foil:'#f28b79',line:'#a9c5d4'
    })}),
    'ice-pulse':Object.freeze({id:'ice-pulse',name:'Ice Pulse',palette:Object.freeze({
      floor:'#0a1b26',frame:'#91b8c6',rail:'#355a68',surfaceTop:'#d9edf1',surfaceBottom:'#a9cbd4',
      accent:'#4d9fb2',foil:'#e88d7f',line:'#446d7c'
    })}),
    'red-strike':Object.freeze({id:'red-strike',name:'Red Strike',palette:Object.freeze({
      floor:'#100d16',frame:'#63313b',rail:'#30212b',surfaceTop:'#29212b',surfaceBottom:'#171923',
      accent:'#f15b6d',foil:'#67b8d0',line:'#d5bfc7'
    })}),
    'neon-grid':Object.freeze({id:'neon-grid',name:'Neon Grid',palette:Object.freeze({
      floor:'#0c0d1b',frame:'#4c4c79',rail:'#24233e',surfaceTop:'#1b1b38',surfaceBottom:'#11152a',
      accent:'#5de5d1',foil:'#c38cff',line:'#b8c3e5'
    })}),
    'champion':Object.freeze({id:'champion',name:'Champion',palette:Object.freeze({
      floor:'#12110e',frame:'#806c3c',rail:'#342d1d',surfaceTop:'#2a281f',surfaceBottom:'#191b19',
      accent:'#d9b76c',foil:'#b7d0d0',line:'#e4ddc9'
    })})
  });
  const COLLECTION_THEME=Object.freeze({
    'Звёздный атлас':'cyber-core','Чиби-клуб':'cyber-core',
    'Ноктюрн':'red-strike','После полуночи':'red-strike',
    'Скейт-парк':'neon-grid','Пульс':'neon-grid','Системный сбой':'neon-grid',
    'Полярный бит':'ice-pulse',
    'Духи арены':'champion','Спутники':'champion','Хедлайнеры':'champion'
  });
  const LEGACY_THEME=Object.freeze({
    'arena-graphite':'cyber-core','arena-cobalt':'cyber-core',
    'arena-frost':'ice-pulse','arena-tide':'ice-pulse','arena-aurora':'ice-pulse','arena-solstice':'ice-pulse',
    'arena-dusk':'red-strike','arena-eclipse':'red-strike',
    'arena-circuit':'neon-grid','arena-nova':'neon-grid',
    'arena-jade':'champion','arena-copper':'champion','arena-royal':'champion'
  });
  const posters=new Map();
  function resolveId(id){
    const item=Glass?.find?.(id);
    const collection=String(item?.collection||'');
    if(COLLECTION_THEME[collection])return COLLECTION_THEME[collection];
    if(LEGACY_THEME[id])return LEGACY_THEME[id];
    const key=String(id||'').toLowerCase();
    if(/frost|ice|aurora|tide|polar|solstice/.test(key))return 'ice-pulse';
    if(/dusk|eclipse|nocturne|red|strike/.test(key))return 'red-strike';
    if(/circuit|neon|pulse|grid|skate|nova|system/.test(key))return 'neon-grid';
    if(/royal|copper|gala|champion|headliner|spirit|satellite|jade/.test(key))return 'champion';
    const n=Number(item?.glass||0);
    if(n>=33&&n<=36)return 'ice-pulse';
    if(n>=9&&n<=12)return 'red-strike';
    if((n>=13&&n<=20)||(n>=29&&n<=32))return 'neon-grid';
    if((n>=21&&n<=28)||(n>=37&&n<=42))return 'champion';
    return 'cyber-core';
  }
  function resolve(id='arena-graphite'){
    return THEMES[resolveId(id)]||THEMES['cyber-core'];
  }
  function select(id='arena-graphite'){return resolve(id);}
  // Kept as a compatibility hook for older callers. No moving artwork is painted on the rink.
  function animate(){return false;}
  function rounded(c,x,y,w,h,r){
    c.beginPath();
    if(c.roundRect)c.roundRect(x,y,w,h,r);
    else{c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);}
    c.closePath();
  }
  function poster(id){
    if(root.LeuraLivingArenas&&!root.LeuraLivingArenas.staticPreview)return root.LeuraLivingArenas.poster(id);
    const theme=resolve(id);
    if(posters.has(theme.id))return posters.get(theme.id);
    if(!root.document?.createElement)return '';
    const canvas=root.document.createElement('canvas');canvas.width=192;canvas.height=144;
    const c=canvas.getContext('2d');if(!c)return '';
    const p=theme.palette;
    const bg=c.createLinearGradient(0,0,192,144);bg.addColorStop(0,p.floor);bg.addColorStop(1,p.rail);
    c.fillStyle=bg;c.fillRect(0,0,192,144);
    c.save();c.shadowColor='#0009';c.shadowBlur=13;
    rounded(c,62,5,68,134,11);c.fillStyle=p.frame;c.fill();c.restore();
    rounded(c,66,9,60,126,8);c.fillStyle=p.rail;c.fill();
    c.save();rounded(c,70,13,52,118,5);c.clip();
    const surface=c.createLinearGradient(70,13,122,131);surface.addColorStop(0,p.surfaceTop);surface.addColorStop(1,p.surfaceBottom);
    c.fillStyle=surface;c.fillRect(70,13,52,118);
    c.strokeStyle=p.line+'99';c.lineWidth=1.2;c.beginPath();c.moveTo(70,72);c.lineTo(122,72);c.stroke();
    c.beginPath();c.arc(96,72,12,0,Math.PI*2);c.stroke();
    c.fillStyle=p.accent+'22';c.fillRect(70,13,52,13);c.fillRect(70,118,52,13);
    c.fillStyle='#09111c';c.fillRect(84,13,24,5);c.fillRect(84,126,24,5);
    c.restore();
    c.strokeStyle=p.accent;c.lineWidth=2;rounded(c,66,9,60,126,8);c.stroke();
    for(const [x,y] of [[68,17],[124,17],[68,127],[124,127]]){
      c.beginPath();c.arc(x,y,2,0,Math.PI*2);c.fillStyle=p.foil;c.fill();
    }
    const url=canvas.toDataURL('image/png');posters.set(theme.id,url);return url;
  }
  return {themes:THEMES,themeIds:Object.freeze(Object.keys(THEMES)),resolve,resolveId,select,animate,poster};
});
