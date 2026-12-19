
(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./tactics') : root.LeuraTactics,typeof module==='object'&&module.exports?require('./highlights'):root.LeuraHighlights);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.DaksiBrowserTransport = api;
})(typeof window !== 'undefined' ? window : globalThis, function (tactics,highlights) {
  'use strict';

  /**
   * Source-visible practice engine using the exact same kernel as network PvP.
   * The adapter preserves the legacy start/advance/input/stop wire contract,
   * so economy keys, match receipts, renderer and socket lifecycle stay intact.
   */
  function createPracticeEngine(physics, options = {}) {
    if (!physics?.createMatch || !physics?.step) throw new Error('Физика LEURA не загружена.');
    let match = null, generation = 0, result = null, moveBot, pro=false;
    let drill=null,shotAt=0,banked=false,previousVX=0;
    let shotImpact=0,shotTick=null;
    function setPowerShot(){
      const {width,height}=match.board,x=width/2,y=height-330;
      Object.assign(match.blue,{x,y,targetX:x,targetY:y,vx:0,vy:0,strokeX:0,strokeY:0});
      match.puck={x,y:y-350,vx:0,vy:0};match.phase='playing';match.serveNeeded=false;
      match.slowTicks=match.horizontalTicks=0;
      shotImpact=match.impactSeq;shotTick=null;
    }
    function powerDrillTick(){
      if(shotTick===null){
        if(match.impactSeq===shotImpact){match.slowTicks=0;match.horizontalTicks=0;return;}
        const speed=Math.hypot(match.puck.vx,match.puck.vy);
        if(speed<1)return;
        drill.lastPower=Math.round(100*speed/C.puckMaxSpeed);
        drill.bestPower=Math.max(drill.bestPower,drill.lastPower);
        drill.attempts++;shotTick=match.tick;
      }else if(match.tick-shotTick>=C.tickRate*.75||match.puck.y<=match.board.height/2||match.phase==='countdown'){
        setPowerShot();
      }
    }
    // A ten-shot solo round. Use simulation ticks, so pausing or a different
    // display refresh rate cannot consume shots. No match or economy receipt.
    let roundTick=0, touched=false;
    function nextTarget(){
      roundTick=match.tick;touched=false;
      const x=match.board.width/2;
      for(const [key,px,py] of [['blue',x,match.board.height-260],['red',C.left+C.malletRadius,180]]){
        Object.assign(match[key],{x:px,y:py,targetX:px,targetY:py,vx:0,vy:0,strokeX:0,strokeY:0});
      }
      match.phase='playing';match.serveNeeded=false;match.slowTicks=match.horizontalTicks=0;
      match.score.blue=match.score.red=0;
      match.puck={x,y:match.board.height-495,vx:0,vy:0};
      shotImpact=match.impactSeq;
      drill.target={x:500+240*Math.sin(drill.attempts*2.35),y:420};
      drill.seconds=5;
    }
    function checkTarget(){
      if(drill.done)return;
      const elapsed=(match.tick-roundTick)/C.tickRate;
      drill.seconds=Math.max(0,Math.ceil(5-elapsed));
      drill.target.x=500+240*Math.sin(drill.attempts*2.35+elapsed*(.8+drill.attempts*.13));
      const p=match.puck;
      if(!touched&&match.impactSeq>shotImpact&&p.y>match.board.height/2)touched=true;
      const hit=touched&&match.phase==='playing'&&Math.hypot(p.x-drill.target.x,p.y-drill.target.y)<=64+C.puckRadius;
      if(!hit&&elapsed<5&&match.phase==='playing')return;
      drill.rounds+=hit?'1':'0';
      drill.attempts++;drill.hits+=Number(hit);
      drill.streak=hit?drill.streak+1:0;drill.best=Math.max(drill.best,drill.streak);
      if(drill.attempts===10){
        drill.done=true;match.phase='ended';
        result={type:'target-result',hits:drill.hits,rounds:drill.rounds,best:drill.best};
      }else nextTarget();
    }
    let serveScore=0,receiveTick=0;
    function setReceiveShot(){
      const x=match.board.width/2+[0,90,-90][drill.attempts%3],y=match.board.height-420;
      Object.assign(match.blue,{x,y,targetX:x,targetY:y,vx:0,vy:0,strokeX:0,strokeY:0});
      const corner=match.board.left+C.malletRadius;
      Object.assign(match.red,{x:corner,y:220,targetX:corner,targetY:220,vx:0,vy:0,strokeX:0,strokeY:0});
      match.phase='playing';match.serveNeeded=false;match.slowTicks=match.horizontalTicks=0;
      match.puck={x,y:match.board.height/2,vx:0,vy:900};
      drill.controlled=false;drill.label='Приём · отведи биту назад по ходу шайбы';
      receiveTick=match.tick;shotImpact=match.impactSeq;serveScore=match.score.blue;
    }
    function receiveDrillTick(){
      const p=match.puck;
      if(match.phase==='countdown'||match.tick-receiveTick>=C.tickRate*10){
        if(drill.controlled && match.score.blue>serveScore)drill.hits++;
        drill.attempts++;setReceiveShot();return;
      }
      if(!drill.controlled && match.impactSeq>shotImpact && p.y>match.board.height/2 &&
         Math.hypot(p.vx,p.vy)<220 && Math.hypot(p.x-match.blue.x,p.y-match.blue.y)<C.malletRadius+C.puckRadius+16){
        drill.controlled=true;drill.label='Шайба принята · выбери угол и бросай';
      }
    }
    function resetShot(){if(!drill)return;if(drill.kind==='receive'){setReceiveShot();return;}if(drill.kind==='power'){setPowerShot();return;}const i=drill.attempts;match.phase='playing';match.serveNeeded=false;match.slowTicks=0;match.horizontalTicks=0;shotAt=match.elapsed;banked=false;previousVX=0;drill.target={x:[250,500,750][i%3],y:360};match.red.x=C.left+C.malletRadius;match.red.y=170;match.red.targetX=match.red.x;match.red.targetY=170;match.red.vx=match.red.vy=0;match.puck=drill.kind==='defense'?{x:[350,500,650][i%3],y:350,vx:[160,-170,0][i%3],vy:780}:{x:500,y:match.board.height-470,vx:0,vy:0};}
    function drillFrame(){const p=match.puck;if(previousVX*p.vx<0&&(p.x<160||p.x>840))banked=true;previousVX=p.vx;const hit=drill.kind==='defense'?p.vy< -100&&p.y<match.board.height/2+50:Math.hypot(p.x-drill.target.x,p.y-drill.target.y)<64+(physics.constants.puckRadius||44)&&(drill.kind!=='banks'||banked);if(hit||match.phase==='countdown'||match.elapsed-shotAt>10){drill.attempts++;if(hit)drill.hits++;resetShot();}}
    const C = physics.constants;
    function view() {
      if (!match) return null;
      const s = physics.snapshot(match, 'blue');
      if (!Number.isFinite(s.remaining)) s.remaining = null;
      s.kind = 'practice';if(drill)s.drill={...drill,...(drill.target?{target:{...drill.target}}:{})}; s.opponent = pro?'DAKSI PRO':'DAKSI AI';
      return s;
    }
    function frame() {
      return { snapshot: view(), ...(result ? { result: { ...result, delta: 0 } } : {}) };
    }
    function think(m) {
      if (!drill) moveBot(m);
      else if (drill.kind === 'power') powerDrillTick();
      else if (drill.kind === 'receive') receiveDrillTick();
    }
    function startFrame(seed, level = 'normal') {
      generation++;drill=['drill-accuracy','drill-banks','drill-defense','drill-power','drill-receive'].includes(level)?{kind:level.slice(6),label:({'drill-accuracy':'Точность: попади в мишень','drill-banks':'Отскоки: через борт в мишень','drill-defense':'Защита: отбей шайбу вверх','drill-power':'Ударь по шайбе с размаха'})[level],hits:0,attempts:0}:null; result = null;
      const ai = level === 'easy' ? {reactionTicks:47, speed:390, error:137, skill:.1}
        : level === 'club' ? tactics.club
        : level === 'hard' ? {reactionTicks:7, speed:1370, error:12, skill:1}
        : {reactionTicks:22, speed:825, error:56, skill:.6};
      pro = level==='pro';
      moveBot = pro ? tactics.professional(physics,Number(seed)>>>0) : tactics.controller(physics, 'red', ai, Number(seed) >>> 0);
      const id = options.idFactory?.(seed, generation) ||
        ('practice-' + (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + generation));
      match = physics.createMatch({ id, seed, goalLimit: 5, countdown: 2, unlimited: true,noGoalLimit:!!drill });
      if(!drill&&level!=='drill-sniper'&&physics.board)highlights?.attach(match,physics.board(match),physics.keys(match));
      if(drill?.kind==='power'){drill.lastPower=0;drill.bestPower=0;}
      if(level==='drill-sniper'){
        drill={kind:'sniper',attempts:0,hits:0,streak:0,best:0,rounds:'',label:'Снайпер'};
        match.goalLimit=Infinity;
        nextTarget();
      }else if(drill)resetShot();
      return frame();
    }
    function advanceFrame(dt) {
      if (!match) throw new Error('Тренировка не запущена.');
      if (!result) {
        if(drill?.kind==='sniper'){
          // Test contact at 120 Hz, even when several ticks share one frame.
          let remaining=Number.isFinite(dt)?Math.min(.1,dt):0;
          while(remaining>1e-10&&!result){
            const slice=Math.min(remaining,C.fixedDt),tick=match.tick;
            physics.step(match,slice);
            if(match.tick!==tick)checkTarget();
            remaining-=slice;
          }
          return frame();
        }
        for (const event of physics.step(match, dt, think)) if (event.type === 'result') result = {...event,metrics:match.observer?.report(),replay:match.observer?.replay()};
        if(drill&&drill.kind!=='power'&&drill.kind!=='receive')drillFrame();
      }
      return frame();
    }
    return {
      startFrame, advanceFrame,
      start: (seed, level) => JSON.stringify(startFrame(seed, level)),
      advance: dt => JSON.stringify(advanceFrame(dt)),
      input(seq, x, y) {
        // Targets accepted during countdown persist when play begins, including
        // a finger held stationary after pointerdown.
        return match ? physics.input(match, 'blue', { seq, x, y }) : false;
      },
      stop() { match = null; result = null; },
      getSnapshot() { return view(); }
    };
  }

  // Explicit practice transport. Native WebSocket and the online protocol stay intact.
  function createSocketFactory(engine, options = {}) {
    const requestFrame = options.requestFrame || (callback => requestAnimationFrame(callback));
    const cancelFrame = options.cancelFrame || (handle => cancelAnimationFrame(handle));
    const defer = options.defer || (callback => queueMicrotask(callback));
    const seed = options.seed || (() => Math.floor(Math.random() * 0x7fffffff));
    let active = null;

    class PracticeSocket {
      constructor() {
        if (active) active.close();
        active = this;
        this.readyState = 0;
        this.onmessage = this.onclose = this.onerror = null;
        this.frameHandle = null;
        this.previousTime = null;
        this.paused = false;
        this.started = false;
        this.ended = false;
        this.matchID = '';
        defer(() => {
          if (this.readyState !== 0 || active !== this) return;
          try {
            const level = options.level?.() || 'normal';
            const frame = engine.startFrame ? engine.startFrame(seed(), level) : JSON.parse(engine.start(seed(), level));
            if (!frame?.snapshot?.match_id) throw new Error('Не удалось начать матч.');
            this.started = true;
            this.matchID = frame.snapshot.match_id;
            this.readyState = 1;
            this.deliver({ type: 'matched', name: 'practice', side: 'blue', match_id: this.matchID });
            this.deliverFrame(frame);
            this.schedule();
          } catch (error) { this.fail(error); }
        });
      }

      deliver(message) {
        if (active !== this || this.readyState !== 1) return;
        if (this.onpacket) this.onpacket(message);
        else this.onmessage?.({ data: JSON.stringify(message) });
      }

      deliverFrame(frame) {
        if (!frame?.snapshot) throw new Error('Движок не вернул состояние матча.');
        this.deliver(frame.snapshot);
        if (frame.result && !this.ended) {
          this.ended = true;
          this.deliver({ ...frame.result, delta: 0 });
        }
      }

      schedule() {
        if (options.externalClock || active !== this || this.readyState !== 1 || this.ended) return;
        this.frameHandle = requestFrame(now => {
          this.frameHandle = null;
          this.advanceFrame(now);
          this.schedule();
        });
      }

      // The canvas can own the clock: input -> fixed physics -> snapshot -> draw
      // in one callback. The default self-scheduled adapter remains compatible.
      advanceFrame(now) {
        if (active !== this || this.readyState !== 1 || this.ended || !Number.isFinite(now)) return;
        if (this.paused) { this.previousTime = null; return; }
        const elapsed = this.previousTime === null ? 0 : Math.max(0, Math.min(0.1, (now - this.previousTime) / 1000));
        this.previousTime = now;
        try {
          const frame = engine.advanceFrame ? engine.advanceFrame(elapsed) : JSON.parse(engine.advance(elapsed));
          this.deliverFrame(frame);
        }
        catch (error) { this.fail(error); }
      }

      setPaused(paused) {
        this.paused = Boolean(paused);
        this.previousTime = null;
      }

      send(data) {
        if (active !== this || this.readyState !== 1 || this.paused || this.ended) return;
        let message;
        try { message = JSON.parse(data); } catch { return; }
        if (message?.type !== 'input' || message.protocol !== 1 || message.match_id !== this.matchID) return;
        if (!Number.isSafeInteger(message.seq) || message.seq <= 0 || !Number.isFinite(message.x) || !Number.isFinite(message.y)) return;
        try { engine.input(message.seq, message.x, message.y); }
        catch (error) { this.fail(error); }
      }

      fail(error) {
        const handler = this.onerror;
        this.close();
        handler?.(error);
      }

      close() {
        if (this.readyState === 3) return;
        this.readyState = 3;
        if (this.frameHandle !== null) cancelFrame(this.frameHandle);
        this.frameHandle = null;
        if (active === this) {
          active = null;
          // Exported Go callbacks can throw after runtime exit. Cleanup must
          // never mask the original failure or suppress the recovery overlay.
          if (this.started) { try { engine.stop(); } catch {} }
        }
        this.onclose?.();
      }
    }

    return () => new PracticeSocket();
  }

  return { createSocketFactory, createPracticeEngine };
});

