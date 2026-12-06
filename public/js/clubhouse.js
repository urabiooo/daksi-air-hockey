/* Screen-local navigation and the player’s public equipment card. */
(()=>{
  'use strict';
  const $=selector=>document.querySelector(selector);
  const all=selector=>[...document.querySelectorAll(selector)];
  function show(group,key,focus=false){
    const tabs=all('[data-club-tab="'+group+'"]');
    const current=tabs.find(t=>t.dataset.tabKey===key);
    if(!current)return;
    for(const tab of tabs)tab.setAttribute('aria-pressed',String(tab===current));
    for(const panel of all('[data-club-panel^="'+group+'/"]'))panel.hidden=panel.dataset.clubPanel!==group+'/'+key;
    if(focus)current.focus({preventScroll:true});
    window.DaksiArena?.restoreBack();
  }
  function markNav(){
    const online=!$('#arenaOnline').hidden, cases=online&&$('#arenaOnline').dataset.supply==='cases';
    const active=cases?'cases':online?'shop':!$('#arenaCollection').hidden?'profile':
      ['lobby','shop','rating','profile'].find(k=>!$('#arena'+k[0].toUpperCase()+k.slice(1)).hidden);
    for(const b of all('.arena-nav .nav-link')){
      const selected=(b.dataset.view||b.dataset.openSection)===active;
      b.classList.toggle('active',selected);b.classList.toggle('selected',selected);
      if(selected)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
    }
  }
  function gear(){
    const shelf=$('#passportGear'),account=window.LeuraOnline?.getProfile(),catalog=window.LeuraOnline?.getCatalog();
    if(!shelf||$('#arenaProfile').hidden)return;
    shelf.replaceChildren();
    const categories=[['puck','Шайба'],['paddle','Бита'],['surround','Окружение']];
    if(!account||!catalog){const p=document.createElement('p');p.className='empty-state';p.textContent=account?'Загружаем экипировку…':'Коллекция аккаунта откроется после входа через Telegram.';shelf.append(p);return;}
    for(const [type,name] of categories){
      const item=catalog.items.find(i=>i.id===account.equipped?.[type]);
      if(!item)continue;
      const button=document.createElement('button');button.type='button';button.dataset.view='collection';
      button.innerHTML=window.LeuraStudio.itemArt(item);
      const label=document.createElement('small'),title=document.createElement('strong');label.textContent=name;title.textContent=item.name;
      button.append(label,title);shelf.append(button);
    }
  }
  document.addEventListener('click',ev=>{
    const tab=ev.target.closest('[data-club-tab]');
    if(tab)show(tab.dataset.clubTab,tab.dataset.tabKey);
    if(ev.target.closest('#findMyStage')){
      const tier=$('#rankRoad details.current');if(tier){tier.open=true;tier.querySelector('summary').focus({preventScroll:true});tier.scrollIntoView({block:'start'});}
    }
    const mode=ev.target.closest('[data-arena-mode]');
    if(mode){const picker=$('#clubModePicker');picker.open=false;$('#changeFormat').focus({preventScroll:true});$('#changeFormat').scrollIntoView({block:'nearest'});}
  });
  document.addEventListener('keydown',ev=>{
    const b=ev.target.closest('[data-club-tab]');if(!b)return;
    const list=all('[data-club-tab="'+b.dataset.clubTab+'"]'),idx=list.indexOf(b);
    const dest=ev.key==='ArrowRight'?(idx+1)%list.length:ev.key==='ArrowLeft'?(idx+list.length-1)%list.length:ev.key==='Home'?0:ev.key==='End'?list.length-1:-1;
    if(dest>=0){ev.preventDefault();show(b.dataset.clubTab,list[dest].dataset.tabKey,true);}
  });
  new MutationObserver(()=>{markNav();gear();}).observe($('#arenaProfile'),{attributes:true,attributeFilter:['hidden']});
  window.addEventListener('leura:account',gear);
  window.addEventListener('leura:catalog',gear);
  window.LeuraClubhouse={show,markNav};markNav();
})();
