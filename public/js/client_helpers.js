
(function(root,factory){
  const cam=(typeof module==='object'&&module.exports)?require('./camera.js'):(root&&root.DaksiCameraTransform);
  const api=factory(cam);
  if(typeof module==='object'&&module.exports) module.exports=api;
  if(root) root.DaksiClientCore=api;
})(typeof window!=='undefined'?window:globalThis,function(Cam){
  if(!Cam) throw new Error('DaksiCameraTransform is required before DaksiClientCore');
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  function toViewPoint(side,p,w,h){return Cam.worldToView(p,side,w,h)}
  function toWorldPoint(side,p,w,h){return Cam.viewToWorld(p,side,w,h)}
  function toViewSnapshot(s,w=1000,h=1600){
    const flip=s.side==='red';
    const pos=Cam.worldToView(s.puck,s.side,w,h);
    const vel=Cam.velocityToView({vx:s.puck.vx||0,vy:s.puck.vy||0},s.side);
    const puck={x:pos.x,y:pos.y,vx:vel.vx,vy:vel.vy};
    const slot=s.slot||s.side,localWorld=s.paddles?.[slot]||(flip?s.red:s.blue),remoteWorld=flip?s.blue:s.red;
    const paddles=Object.entries(s.paddles||{}).map(([key,p])=>({slot:key,team:p.team,own:key===slot,ally:p.team===s.side,...toViewPoint(s.side,p,w,h)}));
    const score=Cam.scoreForView(s.score,s.side);
    const impact=(s.impact_seq||0)>0?Cam.worldToView({x:s.impact_x||0,y:s.impact_y||0},s.side,w,h):null;
    return {paddles,drill:s.drill,phase:s.phase,kind:s.kind||'',winner:s.winner||'',puck,local:toViewPoint(s.side,localWorld,w,h),remote:toViewPoint(s.side,remoteWorld,w,h),localScore:score.local,remoteScore:score.remote,tick:s.tick||0,matchID:s.match_id||'',side:s.side,impactSeq:s.impact_seq||0,impactIntensity:s.impact_intensity||0,impact};
  }
  function extrapolatePuck(puck,ageSeconds,maxAge=.08){
    const age=clamp(Number.isFinite(ageSeconds)?ageSeconds:0,0,maxAge);
    return {x:puck.x+(puck.vx||0)*age,y:puck.y+(puck.vy||0)*age,vx:puck.vx||0,vy:puck.vy||0};
  }
  function clampLocalTarget(p,w=1000,h=1600,r=74){return{x:clamp(p.x,56+r,w-56-r),y:clamp(p.y,h/2+r,h-78-r)}}
  // In relative mode track the last legal target, so travel beyond a rail
  // never builds up. A reverse stroke starts at the visible disc if its old
  // target is still ahead of it because of the physical mallet speed limit.
  function dragTarget(previous, visible, dx, dy, w, h, radius) {
    function advance(target, current, delta) {
      const base = (target - current) * delta < 0 ? current : target;
      return base + delta;
    }
    return clampLocalTarget({
      x: advance(previous.x, visible.x, dx),
      y: advance(previous.y, visible.y, dy)
    }, w, h, radius);
  }
  function wsBase(protocol,host){return `${protocol==='https:'?'wss':'ws'}://${host}`}
  function trailAngle(vx,vy){return Math.atan2(vy,vx)}
  function authQuery(initData,sid,name){const q=new URLSearchParams();if(initData)q.set('init_data',initData);else{q.set('sid',sid);if(name)q.set('name',name)}return q}
  function retireSocket(socket){if(!socket)return null;socket.onclose=null;try{socket.close()}catch{}return null}
  function modeCTA(mode){return mode==='practice'?'PRACTICE VS AI':mode==='friend'?'FRIEND MATCH':mode==='pro'?'PRO DUEL':'1 VS 1 RANKED'}
  function reconnectView(pause,side,elapsedMs=0){
    const missing=Array.isArray(pause?.missing)?pause.missing:[];
    const remaining=Math.max(0,Number(pause?.remaining_ms)||0)-Math.max(0,elapsedMs);
    const names=missing.map(p=>(p.name||'Игрок')+' · '+(p.side===side?'твоя команда':'соперник')).join('; ');
    return {title:missing.length>1?'ИГРОКИ ВНЕ СЕТИ':'ИГРОК ВНЕ СЕТИ',
      hint:'Матч на паузе. '+(names?'Ждём: '+names+'. ':'')+'Время на возвращение суммарное за матч.',
      timer:remaining>0?Math.ceil(remaining/1000)+' с':'Подтверждаем результат…'};
  }
  // WebSocket delivers messages in order. A fresh connection always begins
  // with a complete snapshot, even when it resumes an existing match.
  const matchFields = ['board', 'players', 'size', 'map', 'mode', 'side', 'slot',
    'kind', 'opponent', 'opponent_rating', 'opponent_rank', 'bot_count', 'bot_profiles'];

  // Stream 3 sends absolute moving bodies. The first snapshot of each match
  // supplies the immutable roster. No frame depends on an earlier moving frame.
  const compactFields = new Set([...matchFields,'type','match_id','tick','blue','red','puck','paddles','activity','idle_ticks','last_goal']);
  function snapshotEncoder(version=2) {
    let matchId = null, slots, baseline;
    return snapshot => {
      if (matchId !== snapshot.match_id) {
        matchId = snapshot.match_id;
        slots = Object.keys(snapshot.paddles || {});
        baseline=snapshot;
        return snapshot;
      }
      if(version===3 && slots.length && snapshot.phase==='playing' && snapshot.activity){
        const extra={};
        for(const key of Object.keys(snapshot))if(!compactFields.has(key) && snapshot[key]!==baseline[key])extra[key]=snapshot[key];
        if(snapshot.last_goal)extra.last_goal=snapshot.last_goal;
        if(snapshot.idle_ticks)extra.idle_ticks=snapshot.idle_ticks;
        const bodies=slots.map(slot=>{
          const {x,y,vx,vy,targetX,targetY,seq}=snapshot.paddles[slot];
          const body=[x,y,vx,vy,targetX,targetY,seq];
          if(snapshot.paddles[slot].strokeX || snapshot.paddles[slot].strokeY)body.push(snapshot.paddles[slot].strokeX,snapshot.paddles[slot].strokeY);
          return body;
        });
        const p=snapshot.puck;
        return {type:'motion',match_id:matchId,tick:snapshot.tick,p:[p.x,p.y,p.vx,p.vy],b:bodies,
          a:snapshot.activity.players.map(player=>[player.slot,player.remaining_ms]),limit:snapshot.activity.limit_ms,extra};
      }
      const update = {type: 'frame'};
      for (const key of Object.keys(snapshot)) {
        if (key !== 'type' && !matchFields.includes(key)) update[key] = snapshot[key];
      }
      return update;
    };
  }

  function snapshotDecoder() {
    let context = null, slots,teams,defaults,hasStroke;
    return packet => {
      if (packet.type === 'snapshot') {
        context = {match_id: packet.match_id};
        for (const key of matchFields) if (key in packet) context[key] = packet[key];
        defaults={};
        for(const [key,value] of Object.entries(packet)) {
          if(!compactFields.has(key) && key!=='pause')defaults[key]=value;
        }
        slots=Object.keys(packet.paddles || {});
        hasStroke=slots.length>0 && 'strokeX' in packet.paddles[slots[0]];
        teams=Object.fromEntries(slots.map(slot=>[slot,packet.paddles[slot].team]));
      }
      if (packet.type !== 'frame' && packet.type !== 'motion') return packet;
      if (context?.match_id !== packet.match_id) throw Error('Отсутствует начальное состояние матча.');
      if(packet.type==='motion'){
        const [x,y,vx,vy]=packet.p;
        const paddles={};
        slots.forEach((slot,i)=>{
          const [x,y,vx,vy,targetX,targetY,seq]=packet.b[i];
          paddles[slot]={x,y,vx,vy,targetX,targetY,seq,team:teams[slot]};
          if(hasStroke){paddles[slot].strokeX=packet.b[i][7]??0;paddles[slot].strokeY=packet.b[i][8]??0;}
        });
        const pose=({x,y,vx,vy})=>({x,y,vx,vy});
        return {...defaults,...context,...packet.extra,type:'snapshot',tick:packet.tick,puck:{x,y,vx,vy},paddles,
          blue:pose(paddles.blue),red:pose(paddles.red),activity:{limit_ms:packet.limit,
          players:packet.a.map(([slot,remaining_ms])=>({slot,side:teams[slot],remaining_ms}))}};
      }
      return {...context, ...packet, type: 'snapshot'};
    };
  }
  // Coalesce targets into one wake-up independent of display refresh.
  function inputPacer(wake, schedule=setTimeout, cancel=clearTimeout){
    let timer=null,last=-Infinity;
    function clear(){if(timer!==null)cancel(timer);timer=null;}
    function ready(now,flush=false){
      const wait=1000/90-(now-last);
      if(!flush&&wait>.25){
        if(timer===null)timer=schedule(()=>{timer=null;wake();},Math.ceil(wait));
        return false;
      }
      clear();last=now;return true;
    }
    return {ready,clear,reset(){clear();last=-Infinity;}};
  }
  return {inputPacer,snapshotEncoder,snapshotDecoder,clamp,toViewPoint,toWorldPoint,toViewSnapshot,extrapolatePuck,clampLocalTarget,dragTarget,wsBase,trailAngle,authQuery,retireSocket,modeCTA,reconnectView};
});

