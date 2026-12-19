/* One set of navigation targets for mouse, touch and keyboard. No profile data is copied. */
(()=>{
 'use strict';
 const one=s=>document.querySelector(s);
 const scroller=one('.arena-content'), wardrobe=one('#arenaCollection');
 // The initial collection is the actual inventory. Keep the existing preview,
 // account loadouts and crafting panels alive when switching sections.
 const setup=()=>{
   const preview=one('#cozyPreview'),cards=one('.gear-groups'),filters=one('.gear-filter');
   if (!preview||!cards||!filters||!one('#leuraCrafting'))return false;
   preview.after(one('.scope41'),filters,one('#gearVoid41'),cards);
   const sets=one('#cozySlots').previousElementSibling;
   const anchor=document.createElement('div');
   anchor.id='tourPresets';sets.before(anchor);
   const account=one('#accountLoadouts');
   if(account)sets.before(account);
   const craft=one('#leuraCrafting');
   wardrobe.append(craft);
   return true;
 };
 if (!setup()) {
   const observer=new MutationObserver(()=>{if(setup())observer.disconnect()});
   observer.observe(wardrobe,{childList:true});
 }
 function jump(target){
   if(!target)return;
   target.tabIndex=-1;
   target.focus({preventScroll:true});
   const offset=target.getBoundingClientRect().top-scroller.getBoundingClientRect().top;
   scroller.scrollTo({top:scroller.scrollTop+offset-12,behavior:'instant'});
 }
 scroller.addEventListener('click',event=>{
   const button=event.target.closest('[data-tour-jump]');
   if(button)jump(one('#'+button.dataset.tourJump));
 });
 // Make long lists navigable without sending the player back to the arena.
 const up=document.createElement('button');
 up.type='button';up.id='tourTop';up.hidden=true;up.setAttribute('aria-label','В начало раздела');
 up.innerHTML='<svg aria-hidden="true"><use href="#i-arrow"/></svg>';
 one('.arena-main').append(up);
 function updateTop(){
   up.hidden=scroller.scrollTop<Math.max(500,scroller.clientHeight*1.1)||!one('#arenaLobby').hidden;
 }
 scroller.addEventListener('scroll',updateTop,{passive:true});
 up.addEventListener('click',()=>{
   scroller.scrollTo({top:0,behavior:'instant'});
   one('.arena-view:not([hidden]) h1')?.focus({preventScroll:true});
 });
 // Keep the active settings panel in view when changing groups.
 const settings=one('#settingsModal .settings-card');
 const groups=[...settings.querySelectorAll('details.settings-group')];
 for(const group of groups)group.addEventListener('toggle',()=>{
   if(!group.open||!settings.clientHeight)return;
   for(const other of groups)if(other!==group)other.open=false;
   const header=settings.querySelector('.section-heading');
   if(group.offsetTop>settings.clientHeight/2 || settings.scrollTop>0)
     settings.scrollTop+=group.getBoundingClientRect().top-header.getBoundingClientRect().bottom-14;
 });
 // Keep the five individual drills out of the matchmaking controls.
 const toggle=one('#drillToggle'), drills=one('#drillList');
 toggle.addEventListener('click',()=>{
   drills.hidden=!drills.hidden;
   toggle.setAttribute('aria-expanded',String(!drills.hidden));
   if(!drills.hidden)drills.scrollIntoView({block:'nearest'});
 });
})();
