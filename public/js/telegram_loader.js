/* Optional official SDK: ordinary browsers never wait for Telegram or contact it. */
(function(root){
  'use strict';
  if(!root||root.LeuraTelegramLoader)return;
  const launchExpected=/(?:^|[?#&])tgWebApp(?:Data|Version|Platform)=/.test((root.location?.hash||'')+(root.location?.search||''));
  let pending=null,script=null,attempt=0;
  const status={state:root.Telegram?.WebApp?'ready':launchExpected?'idle':'browser',expected:launchExpected,attempts:0};
  function emit(name){try{root.dispatchEvent(new root.CustomEvent(name,{detail:{...status}}));}catch{}}
  function load(){
    if(root.Telegram?.WebApp){status.state='ready';root.LeuraTelegramReady=Promise.resolve(true);emit('leura:telegram-ready');return root.LeuraTelegramReady;}
    if(!launchExpected){status.state='browser';return Promise.resolve(false);}
    if(pending)return pending;
    const ownAttempt=++attempt;status.attempts=attempt;status.state='loading';emit('leura:telegram-status');
    if(script){script.onload=script.onerror=null;try{script.remove();}catch{}}
    const next=root.document.createElement('script');script=next;next.src='https://telegram.org/js/telegram-web-app.js';next.async=true;next.id='leuraTelegramSDK';
    let resolve,timer,resolved=false;const promise=new Promise(done=>{resolve=done;});pending=promise;
    const settle=state=>{
      if(ownAttempt!==attempt)return;
      const ready=!!root.Telegram?.WebApp;status.state=ready?'ready':state;
      if(!resolved){resolved=true;(root.clearTimeout||clearTimeout)(timer);pending=null;resolve(ready);}
      if(ready){root.LeuraTelegramReady=Promise.resolve(true);emit('leura:telegram-ready');}
      emit('leura:telegram-status');
    };
    timer=(root.setTimeout||setTimeout)(()=>settle('timeout'),6000);
    next.onload=()=>settle('unavailable');next.onerror=()=>settle('error');
    try{root.document.head.append(next);}catch{settle('error');}
    root.LeuraTelegramReady=promise;return promise;
  }
  root.LeuraTelegramLoader={status:()=>({...status}),retry:load};
  root.LeuraTelegramReady=load();
})(typeof window!=='undefined'?window:null);
