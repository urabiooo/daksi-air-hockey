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
      const selected=(b.dataset.view||b.dataset.openSection)===(['cases','market'].includes(active)?'shop':active);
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
      if(window.LeuraRoad){window.LeuraRoad.home();return}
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

// The server grants a permanent prize for every new personal best stage.
(()=>{
 'use strict';
 const api=window.LeuraOnline,R=window.LeuraRanks,studio=window.LeuraStudio;
 const $=s=>document.querySelector(s),user=()=>api.getProfile(),catalog=()=>api.getCatalog();
 const nice=x=>Number(x||0).toLocaleString('ru-RU');
 const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const thing=id=>catalog()?.items?.find(i=>i.id===id)||LeuraPucks.trophies.find(i=>i.id===id);
 const box=id=>catalog()?.boxes?.find(b=>b.id===id);
 const album=R.ROAD.filter(g=>g.kind==='item');
 const credit=()=>user()?.stats?.leagueStage||1;
 const symbol=kind=>kind==='layrs'?'<span class="coin46">L</span>':kind==='fragments'?'<span class="gem46"></span>':'<span class="flag46">✓</span>';
 function sprite(g){
   if(g.kind==='item')return studio.itemArt(thing(g.item_id));
   if(g.kind==='case')return api.vaultArt(box(g.box_id)||{id:g.box_id});
   return symbol(g.kind);
 }
 function name(g){
   if(g.kind==='item')return thing(g.item_id)?.name||'Трофей лиги';
   if(g.kind==='case')return box(g.box_id)?.name||'Кейс';
   if(g.kind==='starter')return 'Стартовый комплект';
   return '+'+g.amount+(g.kind==='layrs'?' лэйров':' фрагм.');
 }
 function category(g){
   const item=thing(g.item_id);
   return item.type==='puck'?item.rarity+' шайба':'След шайбы';
 }
 function tile(g,highlight=false){
   const have=!!user()&&g.stage<=credit()&&!user().stats.leaguePending?.includes(g.stage),title=name(g);
   return '<button type="button" class="prize46 '+(highlight?'trophy46':'')+(have?' paid46':'')+'" data-prize46="'+g.stage+'" aria-label="'+esc(g.label+' · '+title+' · '+g.threshold+' RP'+(have?' · получено':''))+'">'+
      '<span class="stageNo46">'+(have?'✓ ':'')+(highlight?g.label:g.division)+'</span><span class="art46">'+sprite(g)+'</span>'+
      '<b>'+esc(title)+'</b><small>'+nice(g.threshold)+' RP</small></button>';
 }
 function step(g,here){
   return '<div class="stage-step '+(g.stage<=credit()&&user()?'reached ':'')+(here?'at-stage':'')+'"'+(here?' aria-current="step"':'')+'>'+tile(g)+'</div>';
 }
 function progress(g,rating){
   const pct=Math.min(100,Math.max(0,100*rating/g.threshold));
   return '<i class="meter46" style="--pct:'+pct+'%"></i>';
 }
 const info=$('#info46'),content=$('#infoContent46');
 const close=()=>{info.close();DaksiArena.restoreBack()};
 info.querySelector('header button').onclick=close;
 info.oncancel=e=>{e.preventDefault();close()};
 function show(title,html){
   $('#infoTitle46').textContent=title;content.innerHTML=html;
   info.showModal();info.scrollTop=0;DaksiArena.setBack(close);
 }
 function inspect(g){
   if(!g)return;
   if(g.kind==='item'&&catalog())return api.inspect(g.item_id);
   const earned=g.stage<=credit()&&user()&&!user().stats.leaguePending?.includes(g.stage);
   const description=g.kind==='fragments'?'Собирай предметы на свой выбор в мастерской коллекции.':
     g.kind==='layrs'?'Лэйры можно потратить в магазине или на рынке игроков.':
     g.kind==='case'?'Заработанный кейс хранится в запасе. Его можно открыть отдельно от кейса дня.':
     g.kind==='item'?'Личный трофей за лучший рейтинг. Войди через Telegram, чтобы получить его.':
     'При первом входе выдаются стартовая экипировка и 600 лэйров.';
   const action=g.kind==='case'&&box(g.box_id);
   show(g.label+' · '+nice(g.threshold)+' RP','<div class="bigPrize46"><span class="art46">'+sprite(g)+'</span><h2>'+esc(name(g))+'</h2><strong>'+
     (earned?'Получено ✓':user()?'Осталось '+nice(Math.max(0,g.threshold-user().rating))+' RP':'За рейтинговые матчи')+'</strong><p>'+description+'</p></div>'+
     (action?'<button id="openReward46">Посмотреть кейс</button>':''));
   if(action)$('#openReward46').onclick=async()=>{
     close();await api.openSection('cases');$('#caseSelector [data-pick-case="'+g.box_id+'"]')?.click();
   };
 }
 document.addEventListener('click',e=>{
   const target=e.target.closest('[data-prize46]');
   if(target)inspect(R.ROAD[+target.dataset.prize46-1]);
 });
 let goal=null,account='',key='',seen=0;
 function readGoal(){
   const u=user();if(account===u?.id)return;
   account=u?.id;key='leura.goal.'+(account||'local');
   goal=null;seen=0;
   try{goal=localStorage.getItem(key);seen=Number(localStorage.getItem(key+'.trophies'))||0}catch{}
 }
 function saveGoal(value){
   goal=value;
   try{if(goal)localStorage.setItem(key,value);else localStorage.removeItem(key)}catch{}
 }
 function welcome(u,target){
   const el=$('#myPick46'),fresh=album.filter(p=>p.stage>seen&&p.stage<=credit());
   const last=fresh.at(-1),item=last?thing(last.item_id):target;
   el.hidden=!u||!item||!catalog();
   if(el.hidden){el.onclick=null;return}
   const label=last?(fresh.length===1?'НОВЫЙ ТРОФЕЙ':'ТРОФЕИ ЛИГ · +'+fresh.length):'МОЯ ЦЕЛЬ';
   const hint=last?'Примерить':item.price<=u.balance?'Можно купить':'Ещё '+nice(item.price-u.balance)+' ◈';
   el.style.setProperty('--tone',item.color);
   el.innerHTML='<span class="art46">'+studio.itemArt(item)+'</span><span><small>'+label+'</small><b>'+
      esc(item.name)+'</b></span><strong>'+hint+' ›</strong>';
   el.onclick=()=>{
     api.inspect(item.id);
     if(last){
       seen=last.stage;
       try{localStorage.setItem(key+'.trophies',String(seen))}catch{}
       saving();
     }
   };
 }
 function saving(){
   readGoal();const el=$('#saving46'),u=user(),item=goal&&thing(goal);
   if(u?.owned?.includes(goal))saveGoal(null);
   el.hidden=!goal||!item?.for_sale||!u||!item.price;
   welcome(u,el.hidden?null:item);
   if(el.hidden)return;
   el.innerHTML='<span class="art46">'+studio.itemArt(item)+'</span><span><small>МОЯ ЦЕЛЬ</small><b>'+esc(item.name)+'</b>'+
     progress({threshold:item.price},u.balance)+'</span><strong>'+(item.price<=u.balance?'Можно купить':'Ещё '+nice(item.price-u.balance)+' ◈')+' ›</strong>';
   el.onclick=()=>api.inspect(item.id);
 }
 function offer(item,path){
   const b=$('#saveGoal46'),u=user();readGoal();
   b.hidden=!item?.for_sale||!item?.price||!u||u.owned.includes(item.id)||!!(path&&path!=='/api/shop/purchase');
   if(b.hidden)return;
   const update=()=>{b.textContent=goal===item.id?'Убрать из целей':'Копить на этот предмет';b.setAttribute('aria-pressed',String(goal===item.id))};
   update();b.onclick=()=>{saveGoal(goal===item.id?null:item.id);update();saving()};
 }
 let rendered='',timer;
 function refresh(){
   const u=user(),c=catalog(),g=album.find(x=>x.stage>credit())||album.at(-1),item=thing(g.item_id);
   const all=credit()===R.TOTAL_STAGES,rating=u?.rating||0;
   const gap=nice(Math.max(0,g.threshold-rating));
   const shown=u&&c;
   const daily=api.dailyInfo(),played=Math.min(u?.stats?.dropPity||0,4);
   const dailyEnabled=c?.boxes?.some(b=>b.daily),choice=dailyEnabled&&!daily.used;
   const count=c?.boxes?.reduce((a,b)=>a+(u?.stats?.cases?.[b.id]||0),0)||0;
   const label=all?'Коллекция полна':gap+' RP до приза';
   $('#myClub46').hidden=!shown;
   if(shown){
     $('#homePrize46').style.setProperty('--tone',item.color);
     $('#homePrize46').innerHTML='<span class="art46">'+sprite(g)+'</span><span><small>ДОРОГА ЛИГ</small><b>'+esc(item.name)+'</b><em>'+label+'</em></span>';
     const dailyCard=$('#homeDaily46');
     const featured=c.boxes.find(b=>u.stats?.cases?.[b.id])||box('winter')||c.boxes[0];
     dailyCard.innerHTML=featured?'<span class="art46">'+api.vaultArt(featured)+'</span><span><small>'+ (choice?'ПОДАРОК':count?'В ЗАПАСЕ':'ЗА ИГРУ')+'</small><b>'+(choice?'Кейс дня':count?'Кейсы · '+count:'Кейсы')+'</b><em>'+
      (choice?'Выбрать ›':count?'Открыть ›':'Матчи · '+played+' / 5')+'</em></span>':'';
     dailyCard.hidden=!featured;
     $('#myClub46').classList.toggle('one46',dailyCard.hidden);
   }
   const next=$('#nextPrize46');
   next.dataset.prize46=g.stage;next.style.setProperty('--tone',item.color);
   next.innerHTML='<span><small>'+(all?'КОЛЛЕКЦИЯ СОБРАНА':'СЛЕДУЮЩИЙ ТРОФЕЙ')+'</small><b>'+esc(item.name)+'</b><em>'+category(g)+' · '+g.label+'</em>'+
     progress(g,rating)+'<strong>'+(all?'Получено ✓':u?'Ещё '+gap+' RP  ›':nice(g.threshold)+' RP  ›')+'</strong></span><span class="art46">'+sprite(g)+'</span>';
   const signature=[u?.id||'',credit(),c?.items.length].join('/');
   if(rendered!==signature){
     rendered=signature;
     $('#album46 summary span').textContent=album.filter(p=>p.stage<=credit()).length+' / '+album.length;
     $('#cabinet46').innerHTML=album.map(x=>tile(x,true)).join('');
   }
   saving();clearTimeout(timer);
   if(shown&&dailyEnabled)timer=setTimeout(()=>{if(!document.hidden){refresh();if(!$('#supplyCases').hidden)api.renderShop()}},Math.max(500,daily.msToReset+250));
 }
 function result(grant){
   const el=$('#prizeResult46');el.hidden=!grant;
   $('#newSeries54')?.remove();
   if(!grant)return;
   const reward=R.ROAD[grant.end-1];
   const milestones=R.ROAD.slice(grant.start-1,grant.end).map(stage=>stage.threshold);
   const opened=window.LeuraFlair.sets.filter(s=>s.rp>0&&milestones.includes(s.rp));
   if(opened.length){
     const notice=document.createElement('div');notice.id='newSeries54';
     const set=opened.at(-1);
     notice.style.setProperty('--tone',set.glow);
     notice.innerHTML=window.LeuraArmor.icon(set.id)+'<div><b>Открыта серия «'+set.series+'»</b><small>Вещи → Арсенал · Броня, гол и эмоция</small></div>';
     el.after(notice);
   }
   el.innerHTML='<span class="art46">'+sprite(reward)+'</span><span><small>НАГРАДА ЛИГИ · '+esc(reward.label)+'</small><b>'+esc(name(reward))+'</b></span><strong>'+(grant.collect?'Забрать в «Пути»':'✓')+'</strong>';
 }
 const afford=$('#afford46');
 const filter=on=>{afford.setAttribute('aria-pressed',String(on));api.renderShop()};
 afford.onclick=()=>filter(afford.getAttribute('aria-pressed')!=='true');
 document.addEventListener('click',e=>{if(e.target.closest('[data-clear43=shop]'))filter(false)},true);
 $('#guide46').onclick=()=>{
   const eco=catalog()?.economy;if(!eco)return;
   const craft=catalog().crafting?.costs||{};
   const rows=eco.rarities.map((r,i)=>{
     const p=Object.values(eco.prices).map(a=>a[i]);
     return '<li><b>'+r+'</b><span>'+nice(Math.min(...p))+'–'+nice(Math.max(...p))+' ◈</span><em>'+craft[r]+' ◆</em></li>';
   }).join('');
   show('Как копить','<div class="income46"><span><small>Лэйры</small><b>'+nice(user()?.balance)+' ◈</b></span><span><small>Фрагменты</small><b>'+nice(user()?.stats?.fragments)+' ◆</b></span></div>'+
    '<h3>Рейтинговые матчи</h3><p>Победа +'+eco.win+' · ничья +'+eco.draw+' · поражение +'+eco.loss+' лэйров. За первые '+eco.daily_rewarded_matches+' матчей в день. Дружеские игры, повторы сверх лимита и ранние выходы наград не дают.</p>'+
    '<h3>Цены и сборка</h3><ul>'+rows+'</ul><p>В магазине можно закрепить одну цель. Фрагменты за задания и повторные предметы обмениваются в мастерской коллекции.</p>'+
    '<h3>Призы лиг</h3><p>Трофеи лиг выдаются за личный рекорд. Их нельзя купить, продать или подарить. Косметика не меняет силу удара.</p>');
 };
 window.LeuraClub={offer,step,result,refresh};
 for(const event of ['leura:account','leura:catalog'])window.addEventListener(event,refresh);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&user()){refresh();if(!$('#arenaOnline').hidden&&!$('#supplyCases').hidden)api.renderShop()}});
 refresh();
})();

