(()=>{
 'use strict';
 const $=id=>document.getElementById(id),dialog=$('friendDialog'),sessionKey='leura.friend.room';
 let room=null,timer=null,focus=null,working=false,generation=0,starting=false,polling=false;
 const call=(path,body)=>window.LeuraOnline.request('/api/rooms'+path,body?{method:'POST',body}:undefined);
 const remember=code=>{try{code?sessionStorage.setItem(sessionKey,code):sessionStorage.removeItem(sessionKey);}catch{}};
 const stored=()=>{try{return sessionStorage.getItem(sessionKey);}catch{return null;}};
 function open(){if(dialog.hidden)focus=document.activeElement;dialog.hidden=false;window.DaksiArena?.setBack(close);(room?$('copyFriend'):$('friendCode')).focus();if(room)void poll();}
 function close(){dialog.hidden=true;focus?.focus();window.DaksiArena?.restoreBack();clearTimeout(timer);schedule();}
 function clear(){generation++;clearTimeout(timer);room=null;remember(null);$('friendRoom').hidden=true;$('friendEntry').hidden=false;$('friendOpen').querySelector('small').textContent='Комната по коду';}
 function render(r){
  room=r;remember(r.code);$('friendRoom').hidden=false;$('friendEntry').hidden=true;$('friendShortCode').textContent=r.code;$('friendCount').textContent=r.members.length+' / '+r.capacity;
  $('friendOpen').querySelector('small').textContent='Комната '+r.code;$('friendRoster').replaceChildren();
  for(let i=0;i<r.capacity;i++){const p=r.members[i],li=document.createElement('li'),icon=document.createElement('i'),name=document.createElement('b'),state=document.createElement('small');icon.textContent=p?Array.from(p.name)[0]:'+';name.textContent=p?p.name+(p.self?' · ты':''):'Свободное место';state.textContent=p?(p.host?'Капитан':p.ready?'Готов':'В комнате'):'';if(p?.ready)li.classList.add('ready');li.append(icon,name,state);$('friendRoster').append(li);}
  const me=r.members.find(p=>p.self),full=r.members.length===r.capacity&&r.members.every(p=>p.ready);
  $('roomAction').textContent=r.host?'Начать матч':me?.ready?'Отменить готовность':'Я готов';$('roomAction').disabled=working||(r.host&&!full)||r.started;
  $('friendStatus').textContent=r.started?'Выходим на лёд…':r.host?(full?'Все готовы. Можно начинать.':'Отправь код друзьям и дождись их готовности.'):'Когда все будут готовы, капитан начнёт матч.';
 }
 async function enter(r){if(!r.managed){close();clear();await window.LeuraGame.start(r.mode,null,r.code);return;}render(r);if(r.started&&!starting){starting=true;close();clear();try{await window.LeuraGame.start(r.mode,null,r.code);}finally{starting=false;}return;}schedule();}
 function following(){return room&&(!dialog.hidden||(!room.host&&room.members.some(p=>p.self&&p.ready)));}
 function schedule(){clearTimeout(timer);if(following()&&!document.hidden)timer=setTimeout(poll,850);}
 async function poll(){if(!following()||polling||working||document.hidden)return schedule();const g=generation;polling=true;try{const next=await call('/status?code='+encodeURIComponent(room.code));if(g===generation)await enter(next);}catch(e){if(g===generation){if(e.status===404)clear();$('friendStatus').textContent=e.message;}}finally{polling=false;schedule();}}
 async function act(fn){if(working)return;working=true;clearTimeout(timer);generation++;for(const id of ['createFriend','joinFriend','roomAction','leaveFriend'])$(id).disabled=true;try{await window.LeuraOnline.ready;if(!window.LeuraOnline.getProfile())throw Error('Открой игру из Telegram для матча с друзьями.');await fn();}catch(e){$('friendStatus').textContent=e.message;}finally{working=false;for(const id of ['createFriend','joinFriend','leaveFriend'])$(id).disabled=false;if(room){const msg=$('friendStatus').textContent;render(room);$('friendStatus').textContent=msg;}schedule();}}
 async function join(code){const r=await call('/join',{code:String(code).trim().toLowerCase()});open();await enter(r);}
 $('friendOpen').onclick=()=>{open();if(!room&&stored())void act(async()=>{try{await enter(await call('/status?code='+encodeURIComponent(stored())));}catch(e){if(e.status===404)clear();throw e;}});};
 $('closeFriend').onclick=close;$('friendJoinForm').onsubmit=e=>{e.preventDefault();void act(()=>join($('friendCode').value));};
 $('createFriend').onclick=()=>act(async()=>{const r=await call('',{mode:$('friendMode').value,lobby:true});await enter(await call('/status?code='+r.code));});
 $('roomAction').onclick=()=>act(async()=>{const s=room;await enter(await call(s.host?'/start':'/ready',{code:s.code,ready:!s.members.find(p=>p.self)?.ready}));});
 $('leaveFriend').onclick=()=>act(async()=>{await call('/leave',{code:room.code});clear();$('friendCode').value='';$('friendStatus').textContent='Ты вышел из комнаты.';});
 $('copyFriend').onclick=async()=>{if(!room)return;try{await navigator.clipboard.writeText(room.code);$('friendStatus').textContent='Код скопирован.';}catch{$('friendStatus').textContent='Код для друга — '+room.code;}};
 $('shareFriend').onclick=()=>{if(!room)return;const url='https://t.me/share/url?url='+encodeURIComponent('https://t.me/test_daksi_bot?start=room_'+room.code)+'&text='+encodeURIComponent('Сыграем в LEURA? Код '+room.code);if(window.Telegram?.WebApp?.openTelegramLink)window.Telegram.WebApp.openTelegramLink(url);else window.open(url,'_blank','noopener');};
 dialog.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();close();}if(e.key==='Tab'){const a=[...dialog.querySelectorAll('button:enabled,input,select')].filter(el=>el.getClientRects().length);if(e.shiftKey&&document.activeElement===a[0]){e.preventDefault();a.at(-1).focus();}else if(!e.shiftKey&&document.activeElement===a.at(-1)){e.preventDefault();a[0].focus();}}});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void poll();});
 window.LeuraSocial={join,open};
 const target=new URL(location.href).searchParams.get('room');if(/^(?:[0-9]{5}|[a-f0-9]{16})$/.test(target||'')){open();$('friendCode').value=target;$('friendStatus').textContent='Нажми «Войти», чтобы занять место.';}else if(stored()&&window.LeuraOnline)window.LeuraOnline.ready.then(()=>{if(window.LeuraOnline.getProfile())$('friendOpen').click();});
})();