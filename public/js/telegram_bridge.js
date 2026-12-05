/* Telegram presentation only. Identity and economy remain server-authoritative. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.DaksiArenaTelegram=api;
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const safe=fn=>{try{return fn();}catch{return undefined;}};
  const sides=['top','right','bottom','left'];
  function versionAtLeast(tg,min){
    if(typeof tg?.isVersionAtLeast==='function')return safe(()=>tg.isVersionAtLeast(min))===true;
    if(!/^\d+(?:\.\d+)*$/.test(tg?.version||''))return true; // Older test shells: capability checks still apply.
    const actual=tg.version.split('.').map(Number),wanted=min.split('.').map(Number);
    for(let i=0;i<Math.max(actual.length,wanted.length);i++){const delta=(actual[i]||0)-(wanted[i]||0);if(delta)return delta>0;}
    return true;
  }
  function hint(tg){
    const user=tg?.initDataUnsafe?.user;if(!user||typeof user!=='object')return null;
    const name=[user.first_name,user.last_name].filter(x=>typeof x==='string').join(' ').trim()||'Игрок';
    return {name:name.slice(0,80),trusted:false};
  }
  function init(win){
    win=win||{};const doc=win.document,style=doc?.documentElement?.style;
    let tg=null,back=null,destroyed=false,playing=false,nativeActive=true,lastVisible=null,fullscreenPending=null;
    const subscriptions=[],visibilityListeners=new Set();
    const state={enabled:false,version:null,platform:null,fullscreen:false,active:!doc?.hidden,playing:false,viewportHeight:null,stableHeight:null,safeInsets:{top:0,right:0,bottom:0,left:0}};
    const number=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0?Math.min(value,10000):null;
    const positive=value=>{const n=number(value);return n>0?n:null;};
    const write=(key,value)=>{if(value!==null)safe(()=>style?.setProperty(key,value+'px'));};
    const supports=(method,version)=>typeof tg?.[method]==='function'&&versionAtLeast(tg,version);
    function syncViewport(event){
      if(destroyed)return;
      const fallback=positive(win.visualViewport?.height)||positive(win.innerHeight);
      state.viewportHeight=positive(tg?.viewportHeight)||fallback;
      state.stableHeight=positive(tg?.viewportStableHeight)||state.viewportHeight;
      write('--arena-viewport-height',state.viewportHeight);write('--arena-stable-height',state.stableHeight);
      if(typeof event?.isStateStable==='boolean')safe(()=>style?.setProperty('--arena-viewport-transitioning',event.isStateStable?'0':'1'));
      if(tg)for(const side of sides){
        const device=number(tg.safeAreaInset?.[side]),content=number(tg.contentSafeAreaInset?.[side]);
        // Telegram's fullscreen controls sit below the system status band.
        // Native iOS source: controls y=statusBarHeight+margin, contentTopInset=controlsHeight+2*margin.
        // Keep both layers, rather than max(), so system and Telegram controls cannot overlap content.
        if(device!==null||content!==null){
          const inset=(device||0)+(content||0);state.safeInsets[side]=inset;
          write('--arena-system-safe-'+side,device||0);write('--arena-content-safe-'+side,content||0);write('--arena-safe-'+side,inset);
        }
      }
      state.fullscreen=!!(tg?.isFullscreen||doc?.fullscreenElement);
      safe(()=>doc.documentElement.dataset.telegramFullscreen=String(state.fullscreen));
    }
    function applyColors(){
      if(!tg||destroyed)return;
      if(supports('setHeaderColor','6.1'))safe(()=>tg.setHeaderColor(versionAtLeast(tg,'6.9')?(playing?'#192221':doc?.documentElement?.dataset?.theme==='black'?'#0b0e10':'#efece5'):'bg_color'));
      if(supports('setBackgroundColor','6.1'))safe(()=>tg.setBackgroundColor(playing?'#192221':doc?.documentElement?.dataset?.theme==='black'?'#0b0e10':'#efece5'));
      if(supports('setBottomBarColor','7.10'))safe(()=>tg.setBottomBarColor('#161b1a'));
    }
    function invokeBack(){if(!destroyed&&back)safe(back);}
    function setBack(callback){
      if(destroyed)return;back=typeof callback==='function'?callback:null;
      if(versionAtLeast(tg,'6.1'))safe(()=>back?tg?.BackButton?.show?.():tg?.BackButton?.hide?.());
    }
    function setPlaying(active){
      if(destroyed)return;const changed=playing!==!!active;playing=!!active;state.playing=playing;if(changed)applyColors();
      const swipe=playing?'disableVerticalSwipes':'enableVerticalSwipes';if(supports(swipe,'7.7'))safe(()=>tg[swipe]());
      const closing=playing?'enableClosingConfirmation':'disableClosingConfirmation';if(supports(closing,'6.2'))safe(()=>tg[closing]());
    }
    function emitVisibility(){
      if(destroyed)return;state.active=!doc?.hidden&&(!tg||nativeActive);
      if(state.active===lastVisible)return;lastVisible=state.active;
      for(const callback of visibilityListeners)safe(()=>callback(state.active));
    }
    function onVisibility(callback){
      if(typeof callback!=='function'||destroyed)return()=>{};
      visibilityListeners.add(callback);safe(()=>callback(!doc?.hidden&&(!tg||nativeActive)));
      return()=>visibilityListeners.delete(callback);
    }
    function finishFullscreen(error){
      const pending=fullscreenPending;if(!pending)return;
      fullscreenPending=null;(win.clearTimeout||clearTimeout)(pending.timer);syncViewport();
      if(error)pending.reject(error);else pending.resolve({fullscreen:state.fullscreen,native:!!tg});
    }
    function fullscreenChanged(){syncViewport();finishFullscreen();}
    function fullscreenFailed(event){
      if(event?.error==='ALREADY_FULLSCREEN'&&tg?.isFullscreen){fullscreenChanged();return;}
      finishFullscreen(new Error(event?.error==='UNSUPPORTED'?'Полный экран не поддерживается этим клиентом Telegram.':'Telegram не смог открыть полный экран. Игра доступна в обычном окне.'));
    }
    function toggleFullscreen(){
      if(destroyed)return Promise.reject(new Error('Интерфейс Telegram уже закрыт.'));
      if(fullscreenPending)return fullscreenPending.promise;
      if(!tg){
        if(doc?.fullscreenElement&&typeof doc.exitFullscreen==='function')return Promise.resolve(doc.exitFullscreen()).then(()=>{syncViewport();return{fullscreen:false,native:false};});
        if(typeof doc?.documentElement?.requestFullscreen==='function')return Promise.resolve(doc.documentElement.requestFullscreen()).then(()=>{syncViewport();return{fullscreen:true,native:false};});
        return Promise.reject(new Error('Полный экран недоступен в этом браузере.'));
      }
      const method=tg.isFullscreen?'exitFullscreen':'requestFullscreen';
      if(!supports(method,'8.0'))return Promise.reject(new Error('Полный экран требует Telegram с поддержкой Mini Apps 8.0 или новее.'));
      let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
      fullscreenPending={promise,resolve,reject,timer:(win.setTimeout||setTimeout)(()=>finishFullscreen(new Error('Telegram не подтвердил полный экран. Можно повторить действие.')),4000)};
      try{tg[method]();}catch{finishFullscreen(new Error('Telegram не разрешил переключить полный экран.'));}
      return promise;
    }
    function haptic(type){
      if(destroyed||!state.active||!versionAtLeast(tg,'6.1'))return;
      const feedback=tg?.HapticFeedback;
      if(['success','error','warning'].includes(type))safe(()=>feedback?.notificationOccurred?.(type));
      else if(type==='selection')safe(()=>feedback?.selectionChanged?.());
      else safe(()=>feedback?.impactOccurred?.(['light','medium','heavy','rigid','soft'].includes(type)?type:'light'));
    }
    function subscribe(event,handler){if(typeof tg?.onEvent!=='function')return;safe(()=>tg.onEvent(event,handler));subscriptions.push([event,handler]);}
    function attach(){
      if(destroyed||tg||!win.Telegram?.WebApp)return;
      tg=win.Telegram.WebApp;state.enabled=true;state.version=tg.version||null;state.platform=tg.platform||null;nativeActive=tg.isActive!==false;
      safe(()=>tg.ready?.());safe(()=>tg.expand?.());applyColors();
      for(const event of ['viewportChanged','safeAreaChanged','contentSafeAreaChanged'])subscribe(event,syncViewport);
      subscribe('themeChanged',applyColors);subscribe('fullscreenChanged',fullscreenChanged);subscribe('fullscreenFailed',fullscreenFailed);
      subscribe('activated',()=>{nativeActive=true;syncViewport();emitVisibility();});subscribe('deactivated',()=>{nativeActive=false;emitVisibility();});
      safe(()=>tg.BackButton?.onClick?.(invokeBack));setBack(back);setPlaying(playing);syncViewport();emitVisibility();
    }
    safe(()=>win.addEventListener?.('resize',syncViewport));safe(()=>win.visualViewport?.addEventListener?.('resize',syncViewport));
    safe(()=>win.addEventListener?.('leura:settings',applyColors));safe(()=>win.addEventListener?.('leura:telegram-ready',attach));safe(()=>doc?.addEventListener?.('visibilitychange',emitVisibility));safe(()=>doc?.addEventListener?.('fullscreenchange',fullscreenChanged));
    const api={
      get enabled(){return !!tg;},get userHint(){return hint(tg);},setBack,setPlaying,haptic,toggleFullscreen,onVisibility,
      state(){return {...state,safeInsets:{...state.safeInsets}};},
      destroy(){
        if(destroyed)return;setBack(null);setPlaying(false);finishFullscreen(new Error('Переключение полного экрана отменено.'));destroyed=true;
        safe(()=>tg?.BackButton?.offClick?.(invokeBack));for(const [event,handler]of subscriptions)safe(()=>tg?.offEvent?.(event,handler));subscriptions.length=0;
        safe(()=>win.removeEventListener?.('resize',syncViewport));safe(()=>win.visualViewport?.removeEventListener?.('resize',syncViewport));safe(()=>win.removeEventListener?.('leura:settings',applyColors));safe(()=>win.removeEventListener?.('leura:telegram-ready',attach));safe(()=>doc?.removeEventListener?.('visibilitychange',emitVisibility));safe(()=>doc?.removeEventListener?.('fullscreenchange',fullscreenChanged));visibilityListeners.clear();
      }
    };
    attach();syncViewport();emitVisibility();return api;
  }
  return {init,versionAtLeast};
});
