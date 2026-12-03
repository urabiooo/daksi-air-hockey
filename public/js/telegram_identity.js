
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports) module.exports=api;
  if(root) root.DaksiTelegramShell=api;
})(typeof window!=='undefined'?window:globalThis,function(){
  function getWebApp(root){return root?.Telegram?.WebApp||null}
  function identity(tg){
    const u=tg?.initDataUnsafe?.user||{};
    return {
      initData:tg?.initData||'',
      name:[u.first_name,u.last_name].filter(v=>typeof v==='string').join(' ').trim()||'Игрок',
      photoUrl:u.photo_url||''
    };
  }
  function safeCall(fn){try{return fn?.()}catch{return undefined}}
  function bootstrap(tg,colors={}){
    if(!tg)return identity(null);
    safeCall(()=>tg.ready());
    safeCall(()=>tg.expand());
    safeCall(()=>tg.disableVerticalSwipes?.());
    safeCall(()=>tg.requestFullscreen?.());
    if(colors.header) safeCall(()=>tg.setHeaderColor?.(colors.header));
    if(colors.background) safeCall(()=>tg.setBackgroundColor?.(colors.background));
    return identity(tg);
  }
  function applyIdentity(doc,info){
    if(!doc||!info)return;
    const initial=(info.name||'D').trim().charAt(0).toUpperCase()||'D';
    for(const el of doc.querySelectorAll?.('.player-avatar')||[]){
      if(info.photoUrl){
        el.textContent='';
        el.style.backgroundImage=`url(${JSON.stringify(info.photoUrl).slice(1,-1)})`;
        el.style.backgroundSize='cover';
        el.style.backgroundPosition='center';
      }else{
        el.style.backgroundImage='';
        el.textContent=initial;
      }
    }
  }
  return {getWebApp,identity,bootstrap,applyIdentity};
});

