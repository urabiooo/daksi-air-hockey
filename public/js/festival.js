/* Club notices share a stage; only the play panel selects a match format. */
(()=>{
 'use strict';
 const stage=document.querySelector('.festival-showcase');
 if(!stage)return;
 const slides=[...stage.querySelectorAll('[data-slide]')],tabs=[...stage.querySelectorAll('.story-tabs button')];
 const lobby=document.getElementById('arenaLobby');
 const ROTATION_MS=6200;
 const rotate=document.getElementById('rotate45'),news=document.getElementById('news45');
 let stopped=false;
 function paused(){
   return stopped||document.documentElement.classList.contains('reduce-motion')||matchMedia('(prefers-reduced-motion: reduce)').matches;
 }
 let active=0,allowed=slides.map(()=>true),focused=false,pointerPaused=false,touch=null,timer;
 function advance(step){let n=active;for(let i=0;i<slides.length;i++){n=(n+step+slides.length)%slides.length;if(allowed[n]){show(n);return;}}}
 function schedule(){
   clearTimeout(timer);
   // Automatic cycle is the normal behavior. Only suspend while hidden or while
   // a keyboard user is interacting with a slide; reduced motion uses instant changes.
   rotate.textContent=paused()?'▶︎':'Ⅱ';
   rotate.setAttribute('aria-label',paused()?'Листать новости вручную':'Остановить смену новостей');
   if(stopped)rotate.setAttribute('aria-label','Продолжить смену новостей');
   rotate.hidden=document.documentElement.classList.contains('reduce-motion')||matchMedia('(prefers-reduced-motion: reduce)').matches;
   if(!paused()&&!news.open&&!focused&&!pointerPaused&&!document.querySelector('dialog[open],.arena-dialog:not([hidden]),#game.active')&&!lobby.hidden&&!document.hidden&&stage.getClientRects().length&&allowed.filter(Boolean).length>1)
     timer=setTimeout(()=>advance(1),ROTATION_MS);
   stage.querySelector('.showcase-controls').hidden=allowed.filter(Boolean).length<2;
 }
 function show(index){
   if(!allowed[index])return;
   active=index;
   slides.forEach((slide,i)=>{slide.hidden=i!==index;tabs[i].hidden=!allowed[i];tabs[i].setAttribute('aria-pressed',String(i===index));});
   schedule();
 }
 tabs.forEach((tab,i)=>tab.addEventListener('click',()=>show(i)));
 rotate.onclick=()=>{stopped=!stopped;schedule()};
 const trigger=document.getElementById('allNews45');
 const close=()=>{news.close();window.DaksiArena?.restoreBack();trigger.focus({preventScroll:true});schedule()};
 document.getElementById('closeNews45').onclick=close;
 news.oncancel=e=>{e.preventDefault();close()};
 trigger.onclick=()=>{
   const list=document.getElementById('newsList45');list.replaceChildren();
   slides.forEach((s,i)=>{
     if(!allowed[i])return;
     const link=s.querySelector('.story-link');
     const b=document.createElement('button'),label=document.createElement('b'),small=document.createElement('small');
     b.type='button';b.dataset.news=s.dataset.slide;
     label.textContent=s.getAttribute('aria-label');small.textContent=link.textContent.trim();
     b.append(label,small);b.onclick=()=>{if(!allowed[i])return close();close();show(i);link.click()};
     list.append(b);
   });
   news.showModal();news.scrollTop=0;window.DaksiArena.setBack(close);schedule();
 };
 document.getElementById('missions45').onclick=()=>{
   const group=document.querySelector('#leuraToday details');if(!group)return;
   group.open=true;group.scrollIntoView({block:'start'});group.querySelector('summary').focus({preventScroll:true});
   window.LeuraQuests?.load();
 };
 const dialogs=new MutationObserver(schedule);
 document.querySelectorAll('dialog,.arena-dialog').forEach(el=>dialogs.observe(el,{attributes:true,attributeFilter:['hidden','open']}));
 matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change',schedule);
 function trackFocus(){
   focused=Boolean(stage.querySelector(':focus-visible'));
   schedule();
 }
 stage.addEventListener('focusin',trackFocus);
 stage.addEventListener('focusout',()=>queueMicrotask(trackFocus));
 stage.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'){pointerPaused=true;schedule();}});
 stage.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'){pointerPaused=false;schedule();}});
 stage.addEventListener('touchstart',e=>{touch=[e.touches[0].clientX,e.touches[0].clientY];},{passive:true});
 stage.addEventListener('touchend',e=>{if(!touch)return;const t=e.changedTouches[0],dx=t.clientX-touch[0],dy=t.clientY-touch[1];touch=null;if(Math.abs(dx)>48&&Math.abs(dx)>Math.abs(dy)*1.5)advance(dx<0?1:-1);},{passive:true});
 stage.addEventListener('touchcancel',()=>{touch=null;},{passive:true});
 stage.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();advance(e.key==='ArrowRight'?1:-1);tabs[active].focus({preventScroll:true});}});
 document.addEventListener('visibilitychange',schedule);
 let visibleState='';
 function visibilityState(){
   const value=[lobby.hidden,stage.getClientRects().length>0,document.documentElement.classList.contains('reduce-motion')].join('/');
   if(value!==visibleState){visibleState=value;schedule();}
 }
 for(const [el,keys] of [[lobby,['hidden']],[document.getElementById('game'),['class']],[document.documentElement,['class']]])
   new MutationObserver(visibilityState).observe(el,{attributes:true,attributeFilter:keys});
 document.getElementById('shopFaces').onclick=()=>{document.querySelector('[data-supply=items]').click();const field=document.getElementById('catalogType');field.value='puck';field.dispatchEvent(new Event('input',{bubbles:true}));field.scrollIntoView({block:'nearest'});};
 function configure(config){
   const next=slides.map(s=>s.dataset.slide==='faces'?config.shop!==false:
     s.dataset.slide==='cases'?config.cases!==false&&!config.hiddenBoxes?.includes('faces'):
     s.dataset.slide==='missions'?!!window.LeuraOnline?.getProfile():true);
   if(next.every((v,i)=>v===allowed[i]))return;
   allowed=next;
   show(allowed[active]?active:0);
 }
 window.LeuraShowcase={configure};
 const update=()=>configure(window.LeuraSeason?.getConfig?.()||{});
 window.addEventListener('leura:account',update);update();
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

   if(action==='court'){document.getElementById('botMatchBtn').click();return;}
   if(action==='shop'&&!window.LeuraOnline?.getProfile()&&!window.Telegram?.WebApp?.initData){
     window.DaksiArena.navigate('shop');document.querySelector('[data-shop-filter="puck"]')?.click();return;
   }
   if(action==='cases'&&location.protocol==='file:'){window.LeuraOnline.openSection('cases');return;}
   await window.LeuraOnline?.openSection(action);
   if(action==='shop'){document.querySelector('[data-scope43=all]')?.click();document.getElementById('catalogSearch').value='';document.getElementById('catalogRarity').value='all';const field=document.getElementById('catalogType');field.value='puck';field.dispatchEvent(new Event('input',{bubbles:true}));}
   else document.querySelector('[data-pick-case="faces"]')?.click();
 });
 if(location.protocol==='file:')stage.querySelector('[data-story=cases]').firstChild.nodeValue='Посмотреть открытие ';
 show(0);
})();
