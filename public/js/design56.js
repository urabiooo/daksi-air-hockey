/* LEURA 0.56: UI uses current account, inventory and match actions. */
(async()=>{
 'use strict';
 await window.LeuraArenaReady;
 const $=s=>document.querySelector(s),api=window.LeuraOnline,arena=window.DaksiArena;
 const gifts=document.createElement('dialog');gifts.id='giftsDialog56';gifts.setAttribute('aria-labelledby','giftTitle56');
 gifts.innerHTML='<header><h2 id="giftTitle56">Сезонные подарки</h2><button type="button" data-close56 aria-label="Закрыть">×</button></header><p id="giftStatus56" role="status"></p><div id="giftContent56"></div>';
 document.body.append(gifts);
 const content=$('#giftContent56'),note=$('#giftStatus56');
 let data=null,busy=false,epoch=0;
 const date=t=>new Date(t).toLocaleDateString('ru-RU',{day:'numeric',month:'long',timeZone:'UTC'});
 function payAllowed(){return !!api.getCatalog()?.payments_enabled&&!!api.getProfile()&&!api.getProfile().dev&&typeof window.Telegram?.WebApp?.openInvoice==='function'}
 function card(r,track,i){
  const coin=r.kind==='layrs',title=r.amount+(coin?' лэйров':' фрагм.');
  const label=r.claimed?'Получено ✓':r.unlocked?'':track==='premium'&&!data.pass?'🔒 Пропуск':'🔒 Закрыто';
  return '<article class="giftCard56 '+track+(r.claimed?' claimed':!r.unlocked?' locked':'')+'"><i class="giftIcon56 '+(coin?'':'fragments')+'" aria-hidden="true">'+(coin?'L':'◆')+'</i><strong>'+title+'</strong>'+(r.unlocked&&!r.claimed?'<button data-claim56="'+track+'" data-day56="'+i+'">Забрать</button>':'<small>'+label+'</small>')+'</article>';
 }
 function render(){
  if(!data)return;
  const scroll=gifts.scrollTop;
  const d=data,canBuy=d.active&&!d.pass&&payAllowed();
  const available=d.days.flatMap(day=>['free','premium'].filter(t=>day[t].unlocked&&!day[t].claimed).map(t=>({day:day.day,...day[t]})));
  const received=d.days.filter(day=>day.free.claimed).length;
  const progress='<div class="giftProgress57"><div><b>Бесплатная дорога</b><span>'+received+' / '+d.count+'</span></div><progress max="'+d.count+'" value="'+received+'"></progress><button data-gift-all57 '+(!available.length||busy?'disabled':'')+'>'+(available.length?'Забрать доступное · '+available.length:'Все доступные подарки получены')+'</button>'+(available.length?'<small>'+available.filter(r=>r.kind==='layrs').reduce((n,r)=>n+r.amount,0)+' лэйров · '+available.filter(r=>r.kind==='fragments').reduce((n,r)=>n+r.amount,0)+' фрагм.</small>':'')+'</div>';
  content.innerHTML='<section class="giftHero56"><small>СЕЗОН 01 · ДО '+date(d.endAt).toUpperCase()+'</small><h3>Полярная ночь</h3><p>День '+d.day+' из '+d.count+' · подарки открываются каждый день</p><button id="buyPass56" '+(canBuy?'':'disabled')+'>'+(d.pass?'Пропуск активен ✓':d.active?'Приобрести за 1 ⭐':'Сезон завершён')+'</button>'+(!d.pass&&d.active&&!canBuy?'<p>Оплата пока недоступна. Бесплатные подарки остаются доступны.</p>':'')+'</section>'+progress+'<div class="giftNav56"><button data-gift-route56="league">Дорога лиг ›</button><button data-gift-route56="xp">Путь побед и задания ›</button></div><div class="giftHeads56"><span>Бесплатно</span><span></span><span>С пропуском</span></div><button class="giftFocus56" data-gift-today56>К сегодняшнему дню ↓</button><div class="giftList56">'+d.days.map(day=>'<div class="giftRow56 '+(day.day===d.day?'today':'')+'" data-row56="'+day.day+'">'+card(day.free,'free',day.day)+'<div class="giftDay56"><b>'+day.day+'</b>день</div>'+card(day.premium,'premium',day.day)+'</div>').join('')+'</div>';
  gifts.scrollTop=scroll;
 }
 async function read(){
  const n=++epoch;content.innerHTML='<p style="padding:18px">Загружаем подарки…</p>';
  try{const r=await api.request('/api/season-gifts');if(epoch!==n||!gifts.open)return;data=r;render();}
  catch(e){if(epoch!==n||!gifts.open)return;content.innerHTML='<p style="padding:18px">Не удалось загрузить сезон.</p><div class="giftNav56"><button data-retry56>Повторить</button><button data-gift-route56="xp">Путь побед</button></div>';note.textContent=e.message;}
 }
 function openGifts(){if(gifts.open)return;data=null;note.textContent='';gifts.showModal();gifts.scrollTop=0;arena.setBack(()=>gifts.close());void read()}
 async function buy(){
  if(busy||!data||data.pass||!payAllowed())return;
  busy=true;$('#buyPass56').disabled=true;note.textContent='Создаём счёт Telegram…';
  try{
   const order=await api.request('/api/shop/invoice',{method:'POST',body:{season_pass:data.id},headers:{'Idempotency-Key':crypto.randomUUID()}});
   if(!/^https:\/\/t\.me\//.test(order.url||'')&&!order.paid)throw Error('Счёт не создан');
   if(order.paid){await read();return}
   await new Promise(resolve=>window.Telegram.WebApp.openInvoice(order.url,async status=>{
    try{
     if(status==='paid'){
      note.textContent='Ожидаем подтверждения платежа…';
      for(const ms of [0,1500,3500]){
       if(ms)await new Promise(r=>setTimeout(r,ms));
       const v=await api.request('/api/season-gifts');data=v;if(v.pass){note.textContent='Пропуск активирован ✓';break}
      }
      if(!data.pass)note.textContent='Платёж обрабатывается. Обнови сезон чуть позже.';
     }else note.textContent=status==='cancelled'?'Покупка отменена.':'Платёж не подтверждён.';
    }catch(e){note.textContent=e.message}finally{resolve()}
   }));
  }catch(e){note.textContent=e.message}
  finally{busy=false;if(gifts.open&&data)render()}
 }
 gifts.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.hasAttribute('data-close56')){gifts.close();return}
  if(b.hasAttribute('data-retry56')){void read();return}
  if(b.dataset.giftRoute56){gifts.close();if(b.dataset.giftRoute56==='xp')$('#hall55').onclick?.();else document.querySelector('.arena-nav [data-view=rating]')?.click();return}
  if(b.hasAttribute('data-gift-today56')){gifts.querySelector('.today')?.scrollIntoView({block:'center'});return}
  if(b.id==='buyPass56'){void buy();return}
  if(b.hasAttribute('data-gift-all57')){
   if(busy||!data)return;
   busy=true;for(const btn of content.querySelectorAll('[data-claim56], [data-gift-all57], #buyPass56'))btn.disabled=true;
   try{
    const r=await api.request('/api/season-gifts/claim-all',{method:'POST',body:{},headers:{'Idempotency-Key':crypto.randomUUID()}});
    if(gifts.open){data=r.gifts;note.textContent=r.rewards.length?'Получено: '+r.layrs+' лэйров · '+r.fragments+' фрагм.':'Все доступные подарки уже получены.';}
    arena.onReward();await api.refresh().catch(()=>{});
   }catch(e){if(gifts.open){note.textContent=e.message;await read()}}
   finally{busy=false;if(gifts.open&&data)render()}
   return;
  }
  if(!b.dataset.claim56||busy||!data)return;
  busy=true;b.disabled=true;
  try{
   const day=Number(b.dataset.day56),track=b.dataset.claim56,u=api.getProfile();
   const r=await api.request('/api/season-gifts/claim',{method:'POST',body:{day,track},headers:{'Idempotency-Key':['gift56',data.id,u.id,day,track].join(':')}});
   data=r.gifts;render();note.textContent='Подарок получен ✓';arena.onReward();await api.refresh().catch(()=>{});
  }catch(e){note.textContent=e.message;await read()}
  finally{busy=false;if(gifts.open&&data)render();if(b.isConnected)b.disabled=false}
 });
 gifts.addEventListener('close',()=>{if(gifts.open)return;epoch++;if(!document.querySelector('dialog[open]'))arena.restoreBack()});
 document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.id==='hall55'||b.hasAttribute('data-season56')){e.preventDefault();e.stopImmediatePropagation();openGifts()}
 },true);
})();
