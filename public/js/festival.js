/* Club notices share a stage; only the play panel selects a match format. */
(()=>{
 'use strict';
 const stage=document.querySelector('.festival-showcase');
 if(!stage)return;
 const slides=[...stage.querySelectorAll('[data-slide]')],tabs=[...stage.querySelectorAll('.story-tabs button')];
 const toggle=stage.querySelector('.showcase-toggle'),lobby=document.getElementById('arenaLobby');
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 let active=0,allowed=slides.map(()=>true),manualPause=null,focused=false,touch=null,timer;
 function advance(step){let n=active;for(let i=0;i<slides.length;i++){n=(n+step+slides.length)%slides.length;if(allowed[n]){show(n);return;}}}
 function schedule(){
   clearTimeout(timer);
   const reduced=reduce.matches||document.documentElement.classList.contains('reduce-motion');
   const paused=manualPause??reduced;
   toggle.setAttribute('aria-pressed',String(paused));
   toggle.textContent=paused?'▷':'Ⅱ';
   toggle.setAttribute('aria-label',paused?'Продолжить витрину':'Приостановить витрину');
   if(!paused&&!focused&&!lobby.hidden&&!document.hidden&&stage.getClientRects().length&&allowed.filter(Boolean).length>1)
     timer=setTimeout(()=>advance(1),5500);
   toggle.hidden=allowed.filter(Boolean).length<2;
 }
 function show(index){
   if(!allowed[index])return;
   active=index;
   slides.forEach((slide,i)=>{slide.hidden=i!==index;tabs[i].hidden=!allowed[i];tabs[i].setAttribute('aria-pressed',String(i===index));});
   schedule();
 }
 tabs.forEach((tab,i)=>tab.addEventListener('click',()=>show(i)));
 toggle.addEventListener('click',()=>{
   manualPause=toggle.getAttribute('aria-pressed')!=='true';
   schedule();
 });
 function trackFocus(){
   focused=Boolean(stage.querySelector(':focus-visible:not(.showcase-toggle)'));
   schedule();
 }
 stage.addEventListener('focusin',trackFocus);
 stage.addEventListener('focusout',()=>queueMicrotask(trackFocus));
 stage.addEventListener('touchstart',e=>{touch=[e.touches[0].clientX,e.touches[0].clientY];},{passive:true});
 stage.addEventListener('touchend',e=>{if(!touch)return;const t=e.changedTouches[0],dx=t.clientX-touch[0],dy=t.clientY-touch[1];touch=null;if(Math.abs(dx)>48&&Math.abs(dx)>Math.abs(dy)*1.5)advance(dx<0?1:-1);},{passive:true});
 stage.addEventListener('touchcancel',()=>{touch=null;},{passive:true});
 stage.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();advance(e.key==='ArrowRight'?1:-1);tabs[active].focus({preventScroll:true});}});
 document.addEventListener('visibilitychange',schedule);
 reduce.addEventListener?.('change',schedule);
 let visibleState='';
 function visibilityState(){
   const value=[lobby.hidden,stage.getClientRects().length>0,document.documentElement.classList.contains('reduce-motion')].join('/');
   if(value!==visibleState){visibleState=value;schedule();}
 }
 for(const [el,keys] of [[lobby,['hidden']],[document.getElementById('game'),['class']],[document.documentElement,['class']]])
   new MutationObserver(visibilityState).observe(el,{attributes:true,attributeFilter:keys});
 document.getElementById('shopFaces').onclick=()=>{document.querySelector('[data-supply=items]').click();const field=document.getElementById('catalogType');field.value='puck';field.dispatchEvent(new Event('input',{bubbles:true}));field.scrollIntoView({block:'nearest'});};
 function configure(config){
   const next=[true,config.shop!==false,config.cases!==false&&!config.hiddenBoxes?.includes('faces'),true,true,config.shop!==false];
   if(next.every((v,i)=>v===allowed[i]))return;
   allowed=next;
   show(allowed[active]?active:0);
 }
 window.LeuraShowcase={configure};
 if(window.LeuraSeason?.getConfig?.())configure(window.LeuraSeason.getConfig());
 const picker=document.getElementById('clubModePicker'),formatButton=document.getElementById('changeFormat');
 picker.addEventListener('toggle',()=>formatButton.setAttribute('aria-expanded',String(picker.open)));
 formatButton.onclick=()=>{
   picker.open=!picker.open;
   if(picker.open)picker.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
 };
 picker.addEventListener('keydown',e=>{
   if(e.key==='Escape'){e.preventDefault();picker.open=false;formatButton.focus();}
 });
 stage.addEventListener('click',async e=>{
   const action=e.target.closest('[data-story]')?.dataset.story;if(!action)return;
   if(action==='duo'){document.querySelector('[data-arena-mode=duo]').click();return;}
   if(action==='glass'){
     if(!window.LeuraOnline?.getProfile()&&!window.Telegram?.WebApp?.initData){
       window.DaksiArena.navigate('shop');document.querySelector('[data-shop-filter=glass]').click();
     }else{
       await window.LeuraOnline.openSection('shop');
       const filter=document.getElementById('catalogType');filter.value='glass';filter.dispatchEvent(new Event('input'));
     }
     return;
   }
   if(action==='wardrobe'){document.querySelector('.wardrobe-switch [data-view=collection]').click();return;}
   if(action==='court'){document.getElementById('botMatchBtn').click();return;}
   if(action==='shop'&&!window.LeuraOnline?.getProfile()&&!window.Telegram?.WebApp?.initData){
     window.DaksiArena.navigate('shop');document.querySelector('[data-shop-filter="puck"]')?.click();return;
   }
   if(action==='cases'&&location.protocol==='file:'){window.LeuraOnline.openSection('cases');return;}
   await window.LeuraOnline?.openSection(action);
   if(action==='shop'){const field=document.getElementById('catalogType');field.value='puck';field.dispatchEvent(new Event('input',{bubbles:true}));}
   else document.querySelector('[data-pick-case="faces"]')?.click();
 });
 if(location.protocol==='file:')stage.querySelector('[data-story=cases]').firstChild.nodeValue='Посмотреть открытие ';
 show(0);
})();
