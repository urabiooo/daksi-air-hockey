/* Club notices share a stage; only the play panel selects a match format. */
(()=>{
 'use strict';
 const stage=document.querySelector('.festival-showcase');
 if(!stage)return;
 const slides=[...stage.querySelectorAll('[data-slide]')],tabs=[...stage.querySelectorAll('.story-tabs button')];
 const toggle=stage.querySelector('.showcase-toggle'),lobby=document.getElementById('arenaLobby');
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 let active=0,allowed=slides.map(()=>true),paused=false,focused=false,over=false,touch=null,timer;
 function advance(step){let n=active;for(let i=0;i<slides.length;i++){n=(n+step+slides.length)%slides.length;if(allowed[n]){show(n);return;}}}
 function schedule(){
   clearTimeout(timer);
   const reduced=reduce.matches||document.documentElement.classList.contains('reduce-motion');
   if(!paused&&!reduced&&!over&&!focused&&!lobby.hidden&&!document.hidden&&stage.getClientRects().length&&allowed.filter(Boolean).length>1)
     timer=setTimeout(()=>advance(1),7500);
   toggle.hidden=reduced||allowed.filter(Boolean).length<2;
 }
 function show(index){
   if(!allowed[index])return;
   active=index;
   slides.forEach((slide,i)=>{slide.hidden=i!==index;tabs[i].hidden=!allowed[i];tabs[i].setAttribute('aria-pressed',String(i===index));});
   schedule();
 }
 tabs.forEach((tab,i)=>tab.addEventListener('click',()=>show(i)));
 toggle.addEventListener('click',()=>{
   paused=!paused;toggle.setAttribute('aria-pressed',String(paused));
   toggle.setAttribute('aria-label',paused?'Продолжить витрину':'Приостановить витрину');toggle.textContent=paused?'▷':'Ⅱ';schedule();
 });
 stage.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'){over=true;schedule();}});
 stage.addEventListener('pointerleave',()=>{over=false;schedule();});
 stage.addEventListener('focusin',()=>{focused=true;schedule();});
 stage.addEventListener('focusout',e=>{focused=!!e.relatedTarget&&stage.contains(e.relatedTarget);schedule();});
 stage.addEventListener('touchstart',e=>{touch=[e.touches[0].clientX,e.touches[0].clientY];},{passive:true});
 stage.addEventListener('touchend',e=>{if(!touch)return;const t=e.changedTouches[0],dx=t.clientX-touch[0],dy=t.clientY-touch[1];touch=null;if(Math.abs(dx)>48&&Math.abs(dx)>Math.abs(dy)*1.5)advance(dx<0?1:-1);},{passive:true});
 stage.addEventListener('touchcancel',()=>{touch=null;},{passive:true});
 stage.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();advance(e.key==='ArrowRight'?1:-1);tabs[active].focus({preventScroll:true});}});
 document.addEventListener('visibilitychange',schedule);
 reduce.addEventListener?.('change',schedule);
 for(const [el,keys] of [[lobby,['hidden']],[document.getElementById('game'),['class']],[document.documentElement,['class']]])
   new MutationObserver(schedule).observe(el,{attributes:true,attributeFilter:keys});
 document.getElementById('shopFaces').onclick=()=>{document.querySelector('[data-supply=items]').click();const field=document.getElementById('catalogType');field.value='puck';field.dispatchEvent(new Event('input',{bubbles:true}));field.scrollIntoView({block:'nearest'});};
 function configure(config){
   allowed=[true,config.shop!==false,config.cases!==false&&!config.hiddenBoxes?.includes('faces')];
   show(allowed[active]?active:0);
 }
 window.LeuraShowcase={configure};
 if(window.LeuraSeason?.getConfig?.())configure(window.LeuraSeason.getConfig());
 document.getElementById('changeFormat').onclick=()=>{
   const picker=document.getElementById('clubModePicker');picker.open=true;picker.scrollIntoView({block:'center',behavior:'instant'});
   picker.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
 };
 stage.addEventListener('click',async e=>{
   const action=e.target.closest('[data-story]')?.dataset.story;if(!action)return;
   if(action==='court'){document.getElementById('botMatchBtn').click();return;}
   if(action==='shop'&&!window.LeuraOnline?.getProfile()&&!window.Telegram?.WebApp?.initData){
     window.DaksiArena.navigate('shop');document.querySelector('[data-shop-filter="puck"]')?.click();return;
   }
   if(action==='cases'&&location.protocol==='file:'){window.open('https://t.me/test_daksi_bot','_blank','noopener,noreferrer');return;}
   await window.LeuraOnline?.openSection(action);
   if(action==='shop'){const field=document.getElementById('catalogType');field.value='puck';field.dispatchEvent(new Event('input',{bubbles:true}));}
   else document.querySelector('[data-pick-case="faces"]')?.click();
 });
 if(location.protocol==='file:')stage.querySelector('[data-story=cases]').firstChild.nodeValue='Кейсы в Telegram ';
 show(0);
})();
