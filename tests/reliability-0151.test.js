'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const P=require('../server/physics'),T=require('../public/js/practice_socket'),C=require('../public/js/client_helpers');
const Reward=require('../public/js/reward_animation');

test('Canvas-owned practice clock applies input before the same frame snapshot without a second RAF',()=>{
 let scheduled=0;const engine=T.createPracticeEngine(P,{idFactory:()=> 'single-frame'}),deferred=[];
 const create=T.createSocketFactory(engine,{externalClock:true,requestFrame(){scheduled++;},defer:f=>deferred.push(f),seed:()=>44,level:()=> 'drill-accuracy'});
 const s=create(),messages=[];s.onmessage=e=>messages.push(JSON.parse(e.data));deferred.shift()();
 assert.equal(scheduled,0);s.advanceFrame(0);
 const before=engine.getSnapshot();
 s.send(JSON.stringify({type:'input',protocol:1,match_id:'single-frame',seq:1,x:750,y:1300}));
 s.advanceFrame(1000/60);
 const rendered=messages.at(-1);assert.equal(rendered.input_ack,1);assert(rendered.blue.x>before.blue.x);assert.equal(rendered.tick,2);
 s.setPaused(true);const paused=JSON.stringify(engine.getSnapshot());s.advanceFrame(90000);assert.equal(JSON.stringify(engine.getSnapshot()),paused);
 s.setPaused(false);s.advanceFrame(180000);assert.equal(JSON.stringify(engine.getSnapshot()),paused);
 s.advanceFrame(180000+1000/60);assert(engine.getSnapshot().tick>rendered.tick);
 s.close();const count=messages.length;s.advanceFrame(180020);assert.equal(messages.length,count);
});

test('Manual practice clock is deterministic at 30, 60, 120 and 144 Hz and emits one terminal result',()=>{
 function run(hz){const engine=T.createPracticeEngine(P,{idFactory:()=> 'rate'}),q=[],messages=[];
  const s=T.createSocketFactory(engine,{externalClock:true,seed:()=>34,defer:f=>q.push(f)})();s.onmessage=e=>messages.push(JSON.parse(e.data));q.shift()();
  for(let n=0;n<=hz*12;n++)s.advanceFrame(n*1000/hz);
  const snap=engine.getSnapshot();s.close();return snap;
 }
 const baseline=run(30);for(const hz of [60,120,144])assert.deepEqual(run(hz),baseline);
 let steps=0,results=0;const q=[],engine={start:()=>JSON.stringify({snapshot:{match_id:'end'}}),advance:()=>{steps++;return JSON.stringify({snapshot:{match_id:'end'},result:{type:'result',side:'blue'}})},stop(){}};
 const s=T.createSocketFactory(engine,{externalClock:true,defer:f=>q.push(f)})();s.onmessage=e=>{if(JSON.parse(e.data).type==='result')results++;};q.shift()();s.advanceFrame(0);s.advanceFrame(16);assert.equal(steps,1);assert.equal(results,1);s.close();
});

test('Reconnect text identifies allies, uses remaining cumulative grace, and never awards a predicted result',()=>{
 const pause={remaining_ms:6200,missing:[{name:'Аня',side:'blue',slot:'blue2'},{name:'Игрок Б',side:'red',slot:'red'}]};
 const own=C.reconnectView(pause,'blue',1300);assert.match(own.hint,/Аня · твоя команда/);assert.match(own.hint,/Игрок Б · соперник/);assert.equal(own.timer,'5 с');assert.equal(own.title,'ИГРОКИ ВНЕ СЕТИ');
 assert.equal(C.reconnectView(pause,'red',99999).timer,'Подтверждаем результат…');assert.match(C.reconnectView(pause,'red').hint,/Аня · соперник/);
});

function animationHarness({waapi=true,duration=2000}={}){
 const frames=new Map(),listeners=new Map(),visibility=new Map(),observers=[];let sequence=0,completed=0;
 const events=map=>({addEventListener:(name,fn)=>map.set(name,fn),removeEventListener:(name,fn)=>{if(map.get(name)===fn)map.delete(name);}});
 const host={...events(listeners),requestAnimationFrame(fn){frames.set(++sequence,fn);return sequence;},cancelAnimationFrame:id=>frames.delete(id),ResizeObserver:class{constructor(fn){this.fn=fn;observers.push(this);}observe(){}disconnect(){this.stopped=true;}}};
 const doc={...events(visibility),hidden:false},animations=[];
 const animate=(keyframes,options)=>{const a={keyframes,options,paused:false,effect:{setKeyframes:k=>a.keyframes=k},pause(){this.paused=true;},play(){this.paused=false;},cancel(){this.cancelled=true;}};animations.push(a);return a;};
 const reel={clientWidth:400},tile={offsetLeft:3000,offsetWidth:140},track={style:{},...(waapi?{animate}:{})},progress={style:{},...(waapi?{animate}:{})},stage={style:{},classList:{add(){}}};
 const controller=Reward.create({reel,track,tile,progress,stage,duration,onFinish(){completed++;}},host,doc);
 return {controller,reel,tile,track,progress,animations,listeners,visibility,observers,get completed(){return completed;},get pending(){return frames.size;},frame(now){const jobs=[...frames];frames.clear();for(const [,f]of jobs)f(now);},hidden(hidden){doc.hidden=hidden;visibility.get('visibilitychange')?.();},resize(){observers[0].fn();}};
}

test('Case animation pauses in background, resizes while rolling AND after settling, then releases listeners',()=>{
 const h=animationHarness();h.frame(0);h.frame(16);assert.equal(h.animations.length,2);h.hidden(true);assert(h.animations.every(a=>a.paused));h.hidden(false);assert(h.animations.every(a=>!a.paused));
 h.reel.clientWidth=300;h.resize();assert.equal(h.animations[0].keyframes.at(-1).transform,'translateX(-2920px)');
 h.animations[0].onfinish();assert.equal(h.completed,1);assert.equal(h.progress.style.width,'100%');
 h.reel.clientWidth=600;h.resize();assert.equal(h.track.style.transform,'translateX(-2770px)');
 h.controller.finish();assert.equal(h.completed,1);h.controller.dispose();assert.equal(h.listeners.size,0);assert.equal(h.visibility.size,0);assert(h.observers.every(o=>o.stopped));
});
test('Skipping before first paint and reduced-motion opening finish once without scheduling leftover animation',()=>{
 for(const duration of [0,5000]){const h=animationHarness({duration});h.controller.finish();h.controller.finish();h.frame(16);assert.equal(h.completed,1);assert.equal(h.pending,0);assert.equal(h.track.style.transform,'translateX(-2870px)');h.controller.dispose();}
});
test('Case fallback on older WebViews counts only foreground time and keeps the awarded tile centered',()=>{
 const h=animationHarness({waapi:false,duration:2000});h.frame(0);h.frame(16);h.frame(32);h.frame(1032);const position=h.track.style.transform;
 h.hidden(true);h.frame(100000);assert.equal(h.track.style.transform,position);assert.equal(h.completed,0);
 h.hidden(false);h.frame(200000);assert.equal(h.track.style.transform,position);h.frame(201400);assert.equal(h.completed,1);assert.equal(h.track.style.transform,'translateX(-2870px)');h.controller.dispose();assert.equal(h.pending,0);
});
