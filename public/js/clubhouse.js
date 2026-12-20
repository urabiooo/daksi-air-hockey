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
    const active=cases?'cases':online&&$('#arenaOnline').dataset.supply==='market'?'market':online?'shop':!$('#arenaCollection').hidden?'collection':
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
    const categories=[['puck','Шайба'],['paddle','Бита'],['trail','След'],['arena','Поле']];
    const training=!account&&!window.Telegram?.WebApp?.initData;
    const equipped=training?window.DaksiArena?.getPracticeEquipment():account?.equipped;
    const items=training?window.DaksiArenaEconomy?.getCatalog():catalog?.items;
    $('#passportGearTitle').textContent=training?'Тренировочная экипировка':'Экипировка';
    if(!equipped||!items){
      const p=document.createElement('p');p.className='empty-state';
      p.textContent='Загружаем экипировку аккаунта…';shelf.append(p);return;
    }
    for(const [type,name] of categories){
      const item=items.find(i=>i.id===equipped[type]);
      if(!item)continue;
      const button=document.createElement('button');button.type='button';button.dataset.view='collection';
      button.innerHTML=window.LeuraStudio.itemArt(item,'worn');
      if(type==='puck'){delete button.dataset.view;button.dataset.editPuck='auto'}
      if(type==='paddle'){delete button.dataset.view;button.dataset.paintOpen=''}
      if(type==='arena'){delete button.dataset.view;button.dataset.customBackgroundOpen=''}
      const label=document.createElement('small'),title=document.createElement('strong');label.textContent=name;title.textContent=item.name;
      button.append(label,title);shelf.append(button);
    }
  }
  document.addEventListener('click',ev=>{
    const filter=ev.target.closest('[data-gear-filter]');
    if(filter){
      $('#arenaCollection').dataset.filter=filter.dataset.gearFilter;
      for(const button of all('[data-gear-filter]'))button.setAttribute('aria-pressed',String(button===filter));
    }
    const tab=ev.target.closest('[data-club-tab]');
    if(tab)show(tab.dataset.clubTab,tab.dataset.tabKey);
    if(ev.target.closest('#findMyStage')){
      const tier=$('#rankRoad details.current');if(tier){tier.open=true;tier.querySelector('summary').focus({preventScroll:true});const step=tier.querySelector('.at-stage');
        if(step&&step.getBoundingClientRect().top-tier.getBoundingClientRect().top>window.innerHeight*.45)step.scrollIntoView({block:'center'});
        else tier.scrollIntoView({block:'start'});}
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
  window.addEventListener('leura:custom-background',gear);
  window.LeuraClubhouse={show,markNav};markNav();
})();
