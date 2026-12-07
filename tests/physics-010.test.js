'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const P = require('../server/physics');
const shared = require('../public/js/physics');
const T = require('../public/js/practice_socket');

function cornerFixture(right, bottom, vx = 0, vy = 0) {
  const m = P.createMatch({ id: 'corner', countdown: 0, duration: 180 });
  m.serveNeeded = false;
  const mallet = m[bottom ? 'blue' : 'red'];
  mallet.x = mallet.targetX = right ? m.board.right-P.constants.malletRadius : m.board.left+P.constants.malletRadius;
  mallet.y = mallet.targetY = bottom ? m.board.bottom-P.constants.malletRadius : m.board.top+P.constants.malletRadius;
  m.puck = { x: right ? m.board.right-P.constants.puckRadius : m.board.left+P.constants.puckRadius, y: bottom ? m.board.bottom-P.constants.puckRadius : m.board.top+P.constants.puckRadius, vx, vy };
  return m;
}
function noOverlap(m) {
  for (const side of ['blue', 'red']) {
    assert.ok(Math.hypot(m.puck.x - m[side].x, m.puck.y - m[side].y) >= P.constants.malletRadius + P.constants.puckRadius - 1e-5,
      `${side} must not trap overlapping puck: ${JSON.stringify(m.puck)}`);
  }
  for (const k of ['x', 'y', 'vx', 'vy']) assert.ok(Number.isFinite(m.puck[k]));
  assert.ok(Math.hypot(m.puck.vx, m.puck.vy) <= P.constants.puckMaxSpeed + 1e-6);
}

test('0.10 server and browser expose the same physics source', () => {
  assert.equal(P, shared);
  const context = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js/modes.js'), 'utf8'), context);
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../public/js/physics.js'), 'utf8'), context);
  assert.ok(context.LeuraPhysics);
  const browser = context.LeuraPhysics.createMatch({ id: 'same', seed: 100 });
  const server = P.createMatch({ id: 'same', seed: 100 });
  for (let i = 0; i < 600; i++) { context.LeuraPhysics.step(browser); P.step(server); }
  assert.equal(JSON.stringify(context.LeuraPhysics.snapshot(browser)), JSON.stringify(P.snapshot(server)));
});

test('0.10 regression: all four rail/paddle corner pins escape on the first tick', () => {
  for (const right of [false, true]) for (const bottom of [false, true]) {
    for (const velocity of [[0, 0], [1000, 1000], [-1000, -1000], [2600, 0], [0, -2600]]) {
      const m = cornerFixture(right, bottom, ...velocity);
      const original = { ...m.puck };
      P.step(m); noOverlap(m);
      assert.ok(m.constraintRecoveries > 0);
      assert.ok(Math.hypot(m.puck.x - original.x, m.puck.y - original.y) > 80);
      for (let i = 0; i < 600; i++) { P.step(m); if (m.phase === 'playing') noOverlap(m); }
      assert.ok(Math.hypot(m.puck.x - original.x, m.puck.y - original.y) > 80);
    }
  }
});

test('0.10 fast paddle pushing toward a corner cannot create a persistent overlap', () => {
  for (const right of [false, true]) for (const bottom of [false, true]) {
    const m = P.createMatch({ id: 'moving-pin', countdown: 0 });
    m.serveNeeded = false;
    m.puck = { x: right ? m.board.right-54 : m.board.left+54, y: bottom ? m.board.bottom-62 : m.board.top+62, vx: 0, vy: 0 };
    const side = bottom ? 'blue' : 'red';
    P.input(m, side, { seq: 1, x: right ? m.board.right-P.constants.malletRadius : m.board.left+P.constants.malletRadius, y: bottom ? m.board.bottom-P.constants.malletRadius : m.board.top+P.constants.malletRadius });
    for (let i = 0; i < 240; i++) { P.step(m); if (m.phase === 'playing') noOverlap(m); }
    assert.ok(m.constraintRecoveries > 0);
  }
});

test('0.10 puck between two midline paddles separates without random waiting', () => {
  const m = P.createMatch({ countdown: 0 }); m.serveNeeded = false;
  m.blue.y = m.blue.targetY = 874; m.red.y = m.red.targetY = 726;
  m.puck = { x: 500, y: 800, vx: 0, vy: 0 };
  P.step(m); noOverlap(m);
  assert.ok(Math.abs(m.puck.x - 500) > 70);
  assert.ok(Math.abs(m.puck.vx) >= 150);
  assert.ok(Math.hypot(m.puck.vx, m.puck.vy) >= 179);
});

test('0.10 repaired corner trajectory is identical at 30/60/120/144Hz', () => {
  let reference;
  for (const hz of [30, 60, 120, 144]) {
    const m = cornerFixture(true, true, -900, -1200);
    for (let i = 0; i < hz * 3; i++) P.step(m, 1 / hz);
    const s = P.snapshot(m);
    if (reference) assert.deepEqual(s, reference); else reference = s;
  }
});

test('0.10 held target during countdown survives the transition into practice play', () => {
  const engine = T.createPracticeEngine(P);
  engine.start(17);
  assert.equal(engine.input(1, 200, 1390), true);
  for (let i = 0; i < 245; i++) engine.advance(1 / 120);
  const s = engine.getSnapshot();
  assert.equal(s.phase, 'playing'); assert.equal(s.input_ack, 1);
  assert.equal(s.blue.x, 200); assert.equal(s.blue.y, 1390);
  assert.equal(s.countdown, 0); assert.equal(s.countdown_remaining, 0);
  s.puck.x = -10000; s.score.blue = 99;
  assert.notEqual(engine.getSnapshot().puck.x, -10000);
  assert.notEqual(engine.getSnapshot().score.blue, 99);
});

test('0.10 practice bot and physics are deterministic across frame rates and restarts', () => {
  const engine = T.createPracticeEngine(P, { idFactory: () => 'deterministic' });
  let reference;
  for (const hz of [30, 60, 120, 144]) {
    engine.start(31415); engine.input(1, 800, 1400);
    let frame;
    for (let i = 0; i < hz * 10; i++) frame = JSON.parse(engine.advance(1 / hz));
    if (reference) assert.deepEqual(frame, reference); else reference = frame;
    engine.stop();
  }
});

test('0.10 twenty complete practice matches reach five goals with no corrupt states', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const engine = T.createPracticeEngine(P); engine.start(seed);
    let frame, completed = false;
    for (let i = 1; i <= 120 * 180; i++) {
      if (i % 6 === 0) engine.input(i, 130, 1448);
      frame = JSON.parse(engine.advance(1 / 120));
      for (const key of ['x', 'y', 'vx', 'vy']) assert.ok(Number.isFinite(frame.snapshot.puck[key]));
      if (frame.result) { completed = true; break; }
    }
    assert.ok(completed, `seed ${seed} should complete`);
    assert.equal(Math.max(frame.snapshot.score.blue, frame.snapshot.score.red), 5);
    assert.equal(frame.snapshot.phase, 'ended');
    const last = frame.snapshot;
    for (let i = 0; i < 10; i++) assert.deepEqual(JSON.parse(engine.advance(1)).snapshot, last);
    assert.equal(engine.input(99999, 500, 1300), false);
    engine.stop(); assert.equal(engine.getSnapshot(), null);
  }
});

test('0.10 real practice adapter pauses, resumes without catchup, and emits one result', () => {
  const engine = T.createPracticeEngine(P), callbacks = new Map(), deferred = [];
  let sequence = 0;
  const connect = T.createSocketFactory(engine, {
    seed: () => 1, defer: fn => deferred.push(fn),
    requestFrame: fn => { callbacks.set(++sequence, fn); return sequence; },
    cancelFrame: id => callbacks.delete(id)
  });
  const socket = connect(), messages = [];
  socket.onmessage = e => messages.push(JSON.parse(e.data));
  while (deferred.length) deferred.shift()();
  function frame(now) { const [id, fn] = callbacks.entries().next().value; callbacks.delete(id); fn(now); }
  frame(0); frame(1000 / 60);
  const before = engine.getSnapshot(); socket.setPaused(true); frame(100000);
  assert.deepEqual(engine.getSnapshot(), before);
  socket.setPaused(false); frame(200000); assert.deepEqual(engine.getSnapshot(), before);
  socket.send(JSON.stringify({ type: 'input', protocol: 1, match_id: before.match_id, seq: 1, x: 130, y: 1448 }));
  let now = 200000;
  for (let i = 0; i < 60 * 180 && callbacks.size; i++) { now += 1000 / 60; frame(now); }
  assert.equal(messages.filter(m => m.type === 'result').length, 1);
  assert.equal(callbacks.size, 0);
  socket.close(); socket.close();
  assert.equal(engine.getSnapshot(), null);
});
