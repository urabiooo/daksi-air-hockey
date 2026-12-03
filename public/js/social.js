(()=>{'use strict';
const $=s=>document.querySelector(s);let link='',busy=false,restoreFocus;
function open(){restoreFocus=document.activeElement;$('#friendDialog').hidden=false;$('#friendCode').focus();window.DaksiArena?.setBack(close);}
function close(){$('#friendDialog').hidden=true;restoreFocus?.focus();window.DaksiArena?.restoreBack();}
async function act(fn){if(busy)return;busy=true;for(const id of ['createFriend','joinFriend'])$('#'+id).disabled=true;try{await window.LeuraOnline.ready;if(!window.LeuraOnline.getProfile())throw Error('Открой LEURA через Telegram для игры с другом.');await fn();}catch(e){$('#friendStatus').textContent=e.message;}finally{busy=false;for(const id of ['createFriend','joinFriend'])$('#'+id).disabled=false;}}
$('#friendOpen').onclick=open;$('#closeFriend').onclick=close;
$('#createFriend').onclick=()=>act(async()=>{const r=await window.LeuraOnline.request('/api/rooms',{method:'POST',body:{mode:$('#friendMode').value}});$('#friendCode').value=r.code;link=r.link;$('#friendStatus').textContent='Отправь приглашение другу, затем нажми «Войти». Комната действует 10 минут.';$('#shareFriend').hidden=false;});
$('#joinFriend').onclick=()=>act(async()=>{await window.LeuraSocial.join($('#friendCode').value.trim().toLowerCase());close();});
$('#shareFriend').onclick=()=>{if(link)window.open('https://t.me/share/url?url='+encodeURIComponent(link)+'&text='+encodeURIComponent('Сыграем в LEURA? Матч до 5 голов.'),'_blank','noopener');};
window.LeuraSocial={async join(code){const r=await window.LeuraOnline.request('/api/rooms/join',{method:'POST',body:{code}});await window.LeuraGame.start(r.mode||'friend',null,r.code);}};
$('#friendDialog').addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();close();}if(e.key==='Tab'){const a=[...$('#friendDialog').querySelectorAll('button:not([hidden]):not(:disabled),input')];if(e.shiftKey&&document.activeElement===a[0]){e.preventDefault();a.at(-1).focus();}else if(!e.shiftKey&&document.activeElement===a.at(-1)){e.preventDefault();a[0].focus();}}});
const room=new URL(location.href).searchParams.get('room');if(/^[a-f0-9]{16}$/.test(room||'')){open();$('#friendCode').value=room;$('#friendStatus').textContent='Приглашение принято. Нажми «Войти».';}
})();
