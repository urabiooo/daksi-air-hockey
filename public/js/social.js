(()=>{
 'use strict';
 const $=id=>document.getElementById(id),dialog=$('friendDialog'),sessionKey='leura.friend.room';
 let room=null,timer=null,focus=null,working=false,generation=0,starting=false,polling=false;
 const call=(path,body)=>window.LeuraOnline.request('/api/rooms'+path,body?{method:'POST',body}:undefined);
 const remember=code=>{try{code?sessionStorage.setItem(sessionKey,code):sessionStorage.removeItem(sessionKey);}catch{}};
 const stored=()=>{try{return sessionStorage.getItem(sessionKey);}catch{return null;}};
 const panel=$('friendRoom'),feature=panel.closest('.club-feature');
 let rosterKey='',formKey='',hintUntil=0;
 const expanded=()=>!panel.hidden&&!$('arenaLobby').hidden;
 const el=(tag,cls,label='')=>{const node=document.createElement(tag);node.className=cls;node.textContent=label;return node;};
 function hint(msg){hintUntil=Date.now()+2400;$('friendStatus').textContent=msg;}
 function expand(){
   dialog.hidden=true;panel.hidden=false;feature.classList.add('in-party');
   window.DaksiArena.navigate('lobby');window.DaksiArena.restoreBack();
   panel.scrollIntoView({block:'nearest'});
 }
 function minimize(){
  panel.hidden=true;feature.classList.remove('in-party');window.DaksiArena.restoreBack();
  $('friendOpen').focus({preventScroll:true});schedule();
 }
 function open(){
  if(room){expand();void poll();return;}
  if(dialog.hidden)focus=document.activeElement;
  $('entryStatus').textContent='';dialog.hidden=false;window.DaksiArena?.setBack(close);$('friendCode').focus();
 }
 function close(){dialog.hidden=true;focus?.focus();window.DaksiArena.restoreBack();schedule();}
 function clear(){
  generation++;clearTimeout(timer);room=null;rosterKey=formKey='';hintUntil=0;remember(null);
  $('partyRules').hidden=true;$('partySettings').setAttribute('aria-expanded','false');
  $('friendOpen').querySelector('small').textContent='Комната по коду';minimize();
 }
 function render(r){
  room=r;remember(r.code);
  $('partyMode').textContent=(r.capacity===2?'Дуэль · 1 × 1':'Команды · 2 × 2')+'  /  без рейтинга';
  $('friendShortCode').textContent=r.code;$('friendCount').textContent=r.members.length+' / '+r.capacity;
  $('friendOpen').querySelector('small').textContent='Комната '+r.code;
  const show=window.LeuraPreferences?.get()?.showAvatars!==false;
  const key=JSON.stringify([r.capacity,show,r.members]);
  if(rosterKey!==key){
    rosterKey=key;
    const list=$('friendRoster');list.replaceChildren();list.classList.toggle('duo',r.capacity===4);
    for(let i=0;i<r.capacity;i++){
     const p=r.members[i],li=el('li',p?.ready?'ready':''),stage=el('div','podium');
     list.append(li);li.append(stage);
     if(!p){
       const invite=el('button','vacant','+');invite.setAttribute('aria-label','Пригласить друга');
       invite.onclick=()=>$('shareFriend').click();stage.append(invite);li.append(el('b','waiting','Свободно'));continue;
     }
     const disk=el('canvas','show-puck');disk.width=disk.height=300;stage.append(disk);
     window.LeuraPuckArt.face(disk,p.puck,p.stickers||[],p.finish);
     disk.tabIndex=0;disk.setAttribute('role','button');disk.setAttribute('aria-label','Осмотреть · '+p.name);
     disk.onclick=()=>window.LeuraPuckArt.inspect(p);
     disk.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();disk.click();}};
     if(p.reaction)stage.append(el('span','party-pop',{wave:'👋',fire:'🔥',clap:'👏',gg:'GG'}[p.reaction]));
     const label=el('div','party-name'),av=el('span','party-photo');
     av.innerHTML=show?window.LeuraAvatars?.html(p)||'':'';
     if(!av.firstChild)av.textContent=Array.from(p.name)[0]||'?';
     const nick=el('b','',p.name);nick.title=p.name;label.append(av,nick);
     li.append(label,el('div','party-title',p.title||p.rank||'Нов'),el('span','party-rp',(p.rank&&p.title?p.rank+' · ':'')+p.rating+' RP'),
      el('small','party-state',(p.self?'Ты · ':'')+(p.host?'Капитан':p.ready?'Готов':'В комнате')));
    }
  }
  $('partyForm').hidden=!r.host;
  const teamKey=JSON.stringify([r.mode,r.members.map(m=>m.name)]);
  if(formKey!==teamKey){
    formKey=teamKey;$('partyFormat').value=r.mode;$('partyFormat').options[0].disabled=r.members.length>2;
    $('partnerLabel').hidden=r.members.length<3;
    $('partyPartner').replaceChildren(...r.members.slice(1).map((m,i)=>new Option(m.name,String(i+1),false,i===1)));
  }
  const me=r.members.find(p=>p.self),full=r.members.length===r.capacity&&r.members.every(p=>p.ready);
  $('roomAction').textContent=r.host?'Начать':me?.ready?'Отменить готовность':'Я готов';
  $('roomAction').disabled=working||(r.host&&!full)||r.started;
  if(Date.now()>hintUntil)$('friendStatus').textContent=r.started?'Выходим на лёд…':r.host?(full?'Все готовы. Можно начинать.':r.members.length<r.capacity?'Пригласи друзей по коду или ссылке.':'Ждём готовности игроков.'):'Матч запустит капитан, когда все будут готовы.';
 }
 async function enter(r,show=true){
   if(r.started||!r.managed){
    if(starting)return;
    starting=true;window.LeuraPuckArt.close();close();clear();
    try{await window.LeuraGame.start(r.mode,null,r.code);}finally{starting=false;}
    return;
   }
   render(r);if(show)expand();schedule();
 }
 function following(){return room&&!starting;}
 function schedule(){clearTimeout(timer);if(following()&&!document.hidden)timer=setTimeout(poll,900);}
 function error(e){
  if([401,403,404].includes(e.status)&&room){const visible=expanded();clear();if(visible)open();}
  if(room)hint(e.message);else $('entryStatus').textContent=e.message;
 }
 async function poll(){
  if(!following()||polling||working||document.hidden||$('game').classList.contains('active'))return schedule();
  const g=generation;polling=true;
  try{const next=await call('/status?code='+encodeURIComponent(room.code));if(g===generation&&!$('game').classList.contains('active'))await enter(next,false);}
  catch(e){if(g===generation)error(e);}finally{polling=false;schedule();}
 }
 async function act(fn){
  if(working||starting)return;
  working=true;clearTimeout(timer);generation++;
  for(const id of ['createFriend','joinFriend','roomAction','leaveFriend'])$(id).disabled=true;
  try{
   await window.LeuraOnline.ready;
   if(!window.LeuraOnline.getProfile())throw Error('Открой игру из Telegram для матча с друзьями.');
   await fn();
  }catch(e){error(e);}
  finally{
   working=false;for(const id of ['createFriend','joinFriend','leaveFriend'])$(id).disabled=false;
   if(room)render(room);schedule();
  }
 }
 async function join(code){await enter(await call('/join',{code:String(code).trim().toLowerCase()}));}
 $('minParty').onclick=minimize;
 $('partySettings').onclick=()=>{$('partyRules').hidden=!$('partyRules').hidden;$('partySettings').setAttribute('aria-expanded',String(!$('partyRules').hidden));};
 $('partyForm').onsubmit=e=>{
   e.preventDefault();void act(async()=>{
    const mode=$('partyFormat').value;
    const partner=mode==='friend_duo'&&room.members.length>=3?Number($('partyPartner').value):undefined;
    await enter(await call('/configure',{code:room.code,mode,partner}),false);
    $('partySettings').click();hint('Состав обновлён. Подтвердите готовность.');
   });
 };
 for(const b of panel.querySelectorAll('[data-react]'))b.onclick=()=>act(async()=>enter(await call('/react',{code:room.code,reaction:b.dataset.react}),false));
 $('friendOpen').onclick=()=>{open();if(!room&&stored())void act(async()=>{try{await enter(await call('/status?code='+encodeURIComponent(stored())));}catch(e){if(e.status===404)clear();throw e;}});};
 $('closeFriend').onclick=close;$('friendJoinForm').onsubmit=e=>{e.preventDefault();void act(()=>join($('friendCode').value));};
 $('createFriend').onclick=()=>act(async()=>{const r=await call('',{mode:$('friendMode').value,lobby:true});await enter(await call('/status?code='+r.code));});
 $('roomAction').onclick=()=>act(async()=>{const s=room;await enter(await call(s.host?'/start':'/ready',{code:s.code,ready:!s.members.find(p=>p.self)?.ready}));});
 $('leaveFriend').onclick=()=>act(async()=>{await call('/leave',{code:room.code});clear();$('friendCode').value='';$('friendStatus').textContent='Ты вышел из комнаты.';});
 $('copyFriend').onclick=async()=>{if(!room)return;try{await navigator.clipboard.writeText(room.code);hint('Код скопирован.');}catch{hint('Код для друга — '+room.code);}};
 $('shareFriend').onclick=()=>{if(!room)return;const url='https://t.me/share/url?url='+encodeURIComponent('https://t.me/test_daksi_bot?start=room_'+room.code)+'&text='+encodeURIComponent('Сыграем в LEURA? Код '+room.code);if(window.Telegram?.WebApp?.openTelegramLink)window.Telegram.WebApp.openTelegramLink(url);else window.open(url,'_blank','noopener');};
 dialog.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();close();}if(e.key==='Tab'){const a=[...dialog.querySelectorAll('button:enabled,input,select')].filter(el=>el.getClientRects().length);if(e.shiftKey&&document.activeElement===a[0]){e.preventDefault();a.at(-1).focus();}else if(!e.shiftKey&&document.activeElement===a.at(-1)){e.preventDefault();a[0].focus();}}});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void poll();});
 window.LeuraSocial={join,open,expanded,minimize,refresh:poll};
 const target=new URL(location.href).searchParams.get('room');if(!stored()&&/^(?:[0-9]{5}|[a-f0-9]{16})$/.test(target||'')){open();$('friendCode').value=target;$('entryStatus').textContent='Нажми «Войти», чтобы занять место.';}else if(stored()&&window.LeuraOnline)window.LeuraOnline.ready.then(()=>{if(window.LeuraOnline.getProfile())$('friendOpen').click();});
})();