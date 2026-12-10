(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(root)root.LeuraRewardAnimation=api;
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  // Presentation only. The supplied target is an already-issued server receipt.
  // Integrate a short acceleration followed by smooth deceleration, without overshoot.
  function fraction(t){t=Math.max(0,Math.min(1,t));const ramp=.12,tail=1-ramp,area=ramp/2+tail/3;return t<ramp?t*t/(2*ramp*area):(ramp/2+tail/3*(1-Math.pow((1-t)/tail,3)))/area;}
  function create({reel,track,tile,progress,stage,duration,onFinish},host=window,doc=document){
    let finished=false,disposed=false,animation=null,meter=null,frame=null,previous=null,elapsed=0;
    const total=duration;
    let watchdog=null, visibleSince=null, remaining=total;
    function stopWatchdog(){
      if(watchdog!==null)host.clearTimeout(watchdog);
      watchdog=null;
      if(visibleSince!==null)remaining-=Math.max(0,host.performance.now()-visibleSince);
      visibleSince=null;
    }
    function startWatchdog(){
      if(!host.setTimeout||!host.performance||doc.hidden||visibleSince!==null)return;
      visibleSince=host.performance.now();
      // Some embedded browsers lose the finish event after a foreground change.
      watchdog=host.setTimeout(finish,Math.max(0,remaining)+170);
    }
    let distance=0,start=0;
    function measure(){start=reel.clientWidth/2-(track.children[2]||track.children[0]||tile).offsetLeft-(track.children[2]||track.children[0]||tile).offsetWidth/2;distance=reel.clientWidth/2-tile.offsetLeft-tile.offsetWidth/2;}
    measure();
    const position=t=>start+(distance-start)*fraction(t);
    const place=(t=1)=>{track.style.transform=`translateX(${position(t)}px)`;};
    const keyframes=()=>Array.from({length:61},(_,i)=>({offset:i/60,transform:`translateX(${position(i/60)}px)`}));
    function resize(){
      if(disposed)return;
      measure();
      if(finished)place();
      else if(animation)animation.effect?.setKeyframes?.(keyframes());
      else place(duration?elapsed/duration:1);
    }
    function finish(){
      if(finished||disposed)return;
      finished=true;
      if(frame!==null)host.cancelAnimationFrame(frame);
      frame=null;stopWatchdog();animation?.cancel?.();meter?.cancel?.();
      doc.removeEventListener('visibilitychange',visibility);
      stage.style.animationPlayState='';track.style.transition='none';place();progress.style.width='100%';progress.style.transform='scaleX(1)';
      onFinish();
    }
    function fallback(now){
      frame=null;if(finished||disposed)return;
      if(!doc.hidden){
        if(previous!==null)elapsed+=Math.max(0,now-previous);
        previous=now;
        place(Math.min(1,elapsed/duration));progress.style.transform='scaleX('+Math.min(1,elapsed/total)+')';
        if(elapsed>=total){finish();return;}
      }else previous=null;
      frame=host.requestAnimationFrame(fallback);
    }
    function visibility(){
      previous=null;
      stage.style.animationPlayState=doc.hidden?'paused':'running';
      for(const a of [animation,meter])if(a)doc.hidden?a.pause():a.play();
      if(doc.hidden)stopWatchdog();
      else startWatchdog();
    }
    const observer=host.ResizeObserver?new host.ResizeObserver(resize):null;
    observer?.observe(reel);observer?.observe(tile);
    host.addEventListener('resize',resize);doc.addEventListener('visibilitychange',visibility);
    if(!duration)finish();
    else frame=host.requestAnimationFrame(()=>{
      if(finished||disposed)return;
      frame=host.requestAnimationFrame(()=>{
        frame=null;if(finished||disposed)return;
        measure();place(0);stage.classList.add('opened');
        if(track.animate&&progress.animate){
          try{
            animation=track.animate(keyframes(),{duration,easing:'linear',fill:'forwards'});
            meter=progress.animate([{transform:'scaleX(0)'},{transform:'scaleX(1)'}],{duration:total,fill:'forwards'});
            if(![animation,meter].every(a=>a?.play&&a.pause&&a.cancel))throw Error('Partial animation support');
            animation.onfinish=finish;
          }catch{
            animation?.cancel?.();meter?.cancel?.();
            animation=null;meter=null;
          }
        }
        if(!animation)frame=host.requestAnimationFrame(fallback);
        visibility();
      });
    });
    return {finish,dispose(){
      if(disposed)return;
      disposed=true;if(frame!==null)host.cancelAnimationFrame(frame);
      stopWatchdog();animation?.cancel?.();meter?.cancel?.();observer?.disconnect();
      host.removeEventListener('resize',resize);doc.removeEventListener('visibilitychange',visibility);
    }};
  }
  return {create,fraction};
});
