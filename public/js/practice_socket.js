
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
    let botTarget = { x: 500, y: 330 };
    const C = physics.constants;
    const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
    function view() {
      if (!match) return null;
      const s = physics.snapshot(match, 'blue');
      s.kind = 'practice'; s.opponent = 'DAKSI AI';
      return s;
    }
    function frame() {
      return JSON.stringify({ snapshot: view(), ...(result ? { result: { ...result, delta: 0 } } : {}) });
    }
    function predictRailX(x) {
      const lo = C.left + C.puckRadius, span = C.right - C.puckRadius - lo;
      const folded = ((x - lo) % (span * 2) + span * 2) % (span * 2);
      return lo + (folded > span ? span * 2 - folded : folded);
    }
    function think(m) {
      const reactionTicks = difficulty === 'easy' ? 14 : difficulty === 'hard' ? 5 : 8;
      const p = m.puck, b = m.red;
      if (m.tick % reactionTicks === 0) {
        let targetX = 500, targetY = 330;
        const attacking = p.y > 190 && p.y < 735;
        if (attacking) {
          // Move behind the puck and strike downfield; no teleport or altered mass.
          targetX = p.x;
          targetY = p.y < b.y + 65 ? Math.max(165, p.y - 112) : Math.min(710, p.y + 36);
        } else if (p.vy < -40) {
          const horizon = clamp((330 - p.y) / p.vy, 0, 0.75);
          targetX = predictRailX(p.x + p.vx * horizon);
        }
        const error = difficulty === 'easy' ? 44 : difficulty === 'hard' ? 7 : 22;
        targetX += Math.sin(m.tick * 0.047 + botSeed * 0.71) * error;
        botTarget = { x: targetX, y: targetY };
      }
      // Planning reacts at a human-scale interval; motion is continuous at the
      // fixed simulation rate rather than jumping on each planning update.
      const maxTravel = (difficulty === 'easy' ? 820 : difficulty === 'hard' ? 1500 : 1150) / C.tickRate;
      const dx = botTarget.x - b.x, dy = botTarget.y - b.y, distance = Math.hypot(dx, dy);
      const k = distance > maxTravel ? maxTravel / distance : 1;
      physics.input(m, 'red', { seq: ++botSequence, x: b.x + dx * k, y: b.y + dy * k });
    }
    return {
      start(seed, level = 'normal') {
        generation++; result = null; botSequence = 0; botSeed = Number(seed) >>> 0;
        botTarget = { x: 500, y: 330 };
        difficulty = ['easy', 'normal', 'hard'].includes(level) ? level : 'normal';
        const id = options.idFactory?.(seed, generation) ||
          ('practice-' + (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + generation));
        match = physics.createMatch({ id, seed, goalLimit: 5, countdown: 2, unlimited: true });
        return frame();
      },
      advance(dt) {
        if (!match) throw new Error('Тренировка не запущена.');
        if (!result) {
          for (const event of physics.step(match, dt, think)) if (event.type === 'result') result = event;
        }
        return frame();
      },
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
            const frame = JSON.parse(engine.start(seed(), 'normal'));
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
        if (active === this && this.readyState === 1) this.onmessage?.({ data: JSON.stringify(message) });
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
        if (active !== this || this.readyState !== 1 || this.ended) return;
        this.frameHandle = requestFrame(now => {
          this.frameHandle = null;
          if (active !== this || this.readyState !== 1) return;
          const elapsed = this.previousTime === null ? 0 : Math.max(0, Math.min(0.1, (now - this.previousTime) / 1000));
          this.previousTime = now;
          if (!this.paused) {
            try { this.deliverFrame(JSON.parse(engine.advance(elapsed))); }
            catch (error) { this.fail(error); return; }
          }
          this.schedule();
        });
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

