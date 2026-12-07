
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.DaksiBrowserTransport = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  /**
   * Source-visible practice engine using the exact same kernel as network PvP.
   * The adapter preserves the legacy start/advance/input/stop wire contract,
   * so economy keys, match receipts, renderer and socket lifecycle stay intact.
   */
  function createPracticeEngine(physics, options = {}) {
    if (!physics?.createMatch || !physics?.step) throw new Error('Физика LEURA не загружена.');
    let match = null, generation = 0, result = null, botSequence = 0, difficulty = 'normal', botSeed = 1;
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
    function resetShot(){if(!drill)return;if(drill.kind==='power'){setPowerShot();return;}const i=drill.attempts;match.phase='playing';match.serveNeeded=false;match.slowTicks=0;match.horizontalTicks=0;shotAt=match.elapsed;banked=false;previousVX=0;drill.target={x:[250,500,750][i%3],y:360};match.red.x=C.left+C.malletRadius;match.red.y=170;match.red.targetX=match.red.x;match.red.targetY=170;match.red.vx=match.red.vy=0;match.puck=drill.kind==='defense'?{x:[350,500,650][i%3],y:350,vx:[160,-170,0][i%3],vy:780}:{x:500,y:match.board.height-470,vx:0,vy:0};}
    function drillFrame(){const p=match.puck;if(previousVX*p.vx<0&&(p.x<160||p.x>840))banked=true;previousVX=p.vx;const hit=drill.kind==='defense'?p.vy< -100&&p.y<match.board.height/2+50:Math.hypot(p.x-drill.target.x,p.y-drill.target.y)<64+(physics.constants.puckRadius||44)&&(drill.kind!=='banks'||banked);if(hit||match.phase==='countdown'||match.elapsed-shotAt>10){drill.attempts++;if(hit)drill.hits++;resetShot();}}
    let botTarget = { x: 500, y: 330 };
    const C = physics.constants;
    const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
    function view() {
      if (!match) return null;
      const s = physics.snapshot(match, 'blue');
      if (!Number.isFinite(s.remaining)) s.remaining = null;
      s.kind = 'practice';if(drill)s.drill={...drill}; s.opponent = 'DAKSI AI';
      return s;
    }
    function frame() {
      return { snapshot: view(), ...(result ? { result: { ...result, delta: 0 } } : {}) };
    }
    function predictRailX(x) {
      const lo = C.left + C.puckRadius, span = C.right - C.puckRadius - lo;
      const folded = ((x - lo) % (span * 2) + span * 2) % (span * 2);
      return lo + (folded > span ? span * 2 - folded : folded);
    }
    function think(m) {
      const reactionTicks = difficulty === 'easy' ? 47 : difficulty === 'hard' ? 7 : 22;
      const p = m.puck, b = m.red;
      if(drill){if(drill.kind==='power')powerDrillTick();return;}
      if (m.tick % reactionTicks === 0) {
        let targetX = 500, targetY = 330;
        const attacking = p.y > 190 && p.y < m.board.height/2-65;
        if (attacking) {
          // Move behind the puck and strike downfield; no teleport or altered mass.
          targetX = p.x;
          targetY = p.y < b.y + 65 ? Math.max(165, p.y - 112) : Math.min(m.board.height/2-C.malletRadius, p.y + 36);
        } else if (p.vy < -40) {
          const horizon = clamp((330 - p.y) / p.vy, 0, difficulty === 'easy' ? .10 : difficulty === 'hard' ? .8 : .4);
          targetX = predictRailX(p.x + p.vx * horizon);
        }
        const error = difficulty === 'easy' ? 137 : difficulty === 'hard' ? 12 : 56;
        targetX += Math.sin(m.tick * 0.047 + botSeed * 0.71) * error;
        botTarget = { x: targetX, y: targetY };
      }
      // Planning reacts at a human-scale interval; motion is continuous at the
      // fixed simulation rate rather than jumping on each planning update.
      const maxTravel = (difficulty === 'easy' ? 390 : difficulty === 'hard' ? 1370 : 825) / C.tickRate;
      const dx = botTarget.x - b.x, dy = botTarget.y - b.y, distance = Math.hypot(dx, dy);
      const k = distance > maxTravel ? maxTravel / distance : 1;
      physics.input(m, 'red', { seq: ++botSequence, x: b.x + dx * k, y: b.y + dy * k });
    }
    function startFrame(seed, level = 'normal') {
      generation++;drill=['drill-accuracy','drill-banks','drill-defense','drill-power'].includes(level)?{kind:level.slice(6),label:({'drill-accuracy':'Точность: попади в мишень','drill-banks':'Отскоки: через борт в мишень','drill-defense':'Защита: отбей шайбу вверх','drill-power':'Ударь по шайбе с размаха'})[level],hits:0,attempts:0}:null; result = null; botSequence = 0; botSeed = Number(seed) >>> 0;
      botTarget = { x: 500, y: 330 };
      difficulty = ['easy', 'normal', 'hard'].includes(level) ? level : 'normal';
      const id = options.idFactory?.(seed, generation) ||
        ('practice-' + (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + generation));
      match = physics.createMatch({ id, seed, goalLimit: 5, countdown: 2, unlimited: true,noGoalLimit:!!drill });
      if(drill?.kind==='power'){drill.lastPower=0;drill.bestPower=0;}
      if(drill)resetShot();
      return frame();
    }
    function advanceFrame(dt) {
      if (!match) throw new Error('Тренировка не запущена.');
      if (!result) {
        for (const event of physics.step(match, dt, think)) if (event.type === 'result') result = event;
        if(drill&&drill.kind!=='power')drillFrame();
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

