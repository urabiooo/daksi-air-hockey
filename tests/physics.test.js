'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createMatch, input, step, snapshot, constants: C } = require('../server/physics');

function playing(options = {}) {
  const m = createMatch({ id: 'test', countdown: 0, ...options });
  m.serveNeeded = false;
  return m;
}
function advance(m, seconds, hz = 120) {
  const events = [];
  for (let i = 0; i < Math.round(seconds * hz); i++) events.push(...step(m, 1 / hz));
  return events;
}
function finiteState(m) {
  for (const key of ['puck', 'blue', 'red']) {
    for (const k of ['x', 'y', 'vx', 'vy']) assert.ok(Number.isFinite(m[key][k]), `${key}.${k} finite`);
  }
  assert.ok(Math.hypot(m.puck.vx, m.puck.vy) <= C.puckMaxSpeed + 1e-6);
  assert.ok(m.blue.x >= C.left+C.malletRadius && m.blue.x <= C.right-C.malletRadius);
  assert.ok(m.red.x >= C.left+C.malletRadius && m.red.x <= C.right-C.malletRadius);
  assert.ok(m.blue.y >= C.height/2+C.malletRadius && m.blue.y <= C.bottom-C.malletRadius);
  assert.ok(m.red.y >= C.top+C.malletRadius && m.red.y <= C.height/2-C.malletRadius);
}

test('input accepts only ordered finite target data, clamps halves and speed', () => {
  const m = playing();
  assert.equal(input(m, 'blue', { seq: 1, x: -50000, y: -50000 }), true);
  assert.equal(input(m, 'blue', { seq: 1, x: 600, y: 1200 }), false);
  assert.equal(input(m, 'blue', { seq: 0, x: 600, y: 1200 }), false);
  assert.equal(input(m, 'blue', { seq: 2, x: NaN, y: 1200 }), false);
  assert.equal(input(m, 'red', { seq: 1, x: Infinity, y: 1200 }), false);
  assert.equal(input(m, 'owner', { seq: 1, x: 600, y: 1200 }), false);
  const start = { x: m.blue.x, y: m.blue.y };
  step(m);
  assert.ok(Math.hypot(m.blue.x - start.x, m.blue.y - start.y) <= C.malletMaxSpeed * C.fixedDt + 1e-8);
  advance(m, 1);
  assert.equal(m.blue.x, C.left+C.malletRadius); assert.equal(m.blue.y, C.height/2+C.malletRadius);
  input(m, 'red', { seq: 1, x: 50000, y: 50000 });
  advance(m, 1);
  assert.equal(m.red.x, C.right-C.malletRadius); assert.equal(m.red.y, C.height/2-C.malletRadius);
});

test('simulation is identical when driven at 30, 60, 120 and 144 Hz', () => {
  const runs = [30, 60, 120, 144].map(hz => {
    const m = createMatch({ id: 'fps', seed: 77, duration: 180 });
    input(m, 'blue', { seq: 1, x: 300, y: 1200 });
    input(m, 'red', { seq: 1, x: 730, y: 500 });
    advance(m, 20, hz);
    const result = snapshot(m);
    return result;
  });
  for (const state of runs.slice(1)) assert.deepEqual(state, runs[0]);
});

test('a suspended server never catches up more than 100ms in one call', () => {
  const m = playing(); m.puck = { x: 500, y: 800, vx: 500, vy: 0 };
  step(m, 12);
  assert.equal(m.tick, 12);
  assert.ok(Math.abs(m.puck.x - 550) < 1e-7);
  assert.equal(step(m, -1).length, 0);
  assert.equal(step(m, NaN).length, 0);
  assert.equal(m.tick, 12);
});

test('maximum-speed puck reflects from a stationary mallet without crossing it', () => {
  const m = playing();
  m.puck = { x: 500, y: m.blue.y-250, vx: 0, vy: 2600 };
  let reflected = false;
  for (let i = 0; i < 20; i++) {
    step(m);
    if (m.puck.vy < 0) { reflected = true; break; }
    assert.ok(m.puck.y < m.blue.y);
  }
  assert.ok(reflected); assert.ok(m.puck.y < m.blue.y);
  assert.ok(m.impactSeq > 0); finiteState(m);
});

test('fast moving mallet hits puck, remains in own half and bounds puck velocity', () => {
  const m = playing();
  m.blue.x = m.blue.targetX = 200; m.blue.y = m.blue.targetY = 1100;
  m.puck = { x: 500, y: 1100, vx: 0, vy: 0 };
  input(m, 'blue', { seq: 1, x: 870, y: 1100 });
  advance(m, 0.18);
  assert.ok(m.impactSeq > 0);
  finiteState(m);
  assert.ok(m.puck.x > 500 || m.puck.vx < 0); // may already have bounced off rail
});

test('outside-mouth end rail reflects and never scores', () => {
  const m = playing();
  m.puck = { x: 220, y: 150, vx: 0, vy: -2600 };
  const events = advance(m, 0.05);
  assert.equal(m.score.blue, 0); assert.equal(m.score.red, 0);
  assert.ok(m.puck.y >= C.top + C.puckRadius);
  assert.ok(m.puck.vy > 0); assert.ok(!events.some(e => e.type === 'goal'));
});

test('goalpost blocks near-edge shot while clean central crossing scores once', () => {
  const post = playing();
  post.red.x = post.red.targetX = 800;
  post.puck = { x: C.goalLeft+26, y: 150, vx: 0, vy: -2600 };
  advance(post, 0.1);
  assert.equal(post.score.blue, 0);
  assert.ok(post.puck.vy > 0);
  const clean = playing();
  clean.red.x = clean.red.targetX = 800;
  clean.puck = { x: 500, y: 130, vx: 0, vy: -2600 };
  let events = advance(clean, 0.1);
  assert.equal(clean.score.blue, 1); assert.equal(clean.phase, 'countdown');
  assert.equal(events.filter(e => e.type === 'goal').length, 1);
  events = advance(clean, 0.5);
  assert.equal(clean.score.blue, 1); assert.equal(events.filter(e => e.type === 'goal').length, 0);
});

test('a whole puck must cross the goal line before a goal is counted', () => {
  const m = playing();
  m.red.x = m.red.targetX = 800;
  m.puck = { x: 500, y: C.top - C.puckRadius + 2, vx: 0, vy: -100 };
  step(m);
  assert.equal(m.score.blue, 0);
  advance(m, 0.05);
  assert.equal(m.score.blue, 1);
});

test('goal limit emits one result and ignores later steps and input', () => {
  const m = playing({ goalLimit: 1 });
  m.puck = { x: 500, y: C.bottom + C.puckRadius - 1, vx: 0, vy: 1000 };
  const events = step(m);
  assert.equal(m.phase, 'ended'); assert.equal(m.winner, 'red');
  assert.equal(m.reason, 'goals'); assert.equal(events.filter(e => e.type === 'result').length, 1);
  assert.deepEqual(step(m, 1), []);
  assert.equal(input(m, 'blue', { seq: 1, x: 500, y: 1200 }), false);
  assert.equal(m.score.red, 1);
});

test('timeout uses simulation time and reports draw or leader', () => {
  const draw = playing({ duration: 1 });
  draw.puck = { x: 500, y: 800, vx: 200, vy: 100 };
  const events = advance(draw, 1);
  assert.equal(draw.phase, 'ended'); assert.equal(draw.winner, 'draw');
  assert.equal(draw.reason, 'timeout'); assert.equal(events.filter(e => e.type === 'result').length, 1);
  const leader = playing({ duration: 1 });
  leader.score.blue = 2; leader.score.red = 1;
  leader.puck = { x: 500, y: 800, vx: 200, vy: 100 };
  advance(leader, 1);
  assert.equal(leader.winner, 'blue');
});

test('overlapping puck and mallet separate without NaN', () => {
  const m = playing();
  m.puck = { x: m.blue.x, y: m.blue.y, vx: 0, vy: 0 };
  step(m);
  finiteState(m);
  assert.ok(Math.hypot(m.puck.x - m.blue.x, m.puck.y - m.blue.y) >= C.malletRadius+C.puckRadius-1e-5);
});

test('anti-stall starts a stationary puck while bank passes stay on their line', () => {
  const stopped = playing(); advance(stopped, 2.1);
  assert.ok(Math.hypot(stopped.puck.vx, stopped.puck.vy) >= 119);
  const horizontal = playing();
  horizontal.puck = { x: 500, y: 800, vx: 900, vy: 0 };
  advance(horizontal, 3.1);
  assert.equal(horizontal.puck.vy,0);
  assert(Math.abs(horizontal.puck.vx)<900);
});

test('snapshot is detached, labels human opponent and acknowledges accepted input', () => {
  const m = playing(); input(m, 'red', { seq: 3, x: 550, y: 400 });
  const s = snapshot(m, 'red');
  assert.equal(s.kind, 'human'); assert.equal(s.side, 'red'); assert.equal(s.input_ack, 3);
  s.puck.x = -999; s.blue.x = -999; s.score.red = 200;
  assert.notEqual(m.puck.x, -999); assert.notEqual(m.blue.x, -999); assert.equal(m.score.red, 0);
});

test('seeded stress: fast adversarial targets preserve finite states and bounded speed', () => {
  let seed = 812;
  const rand = () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; };
  for (let game = 0; game < 15; game++) {
    const m = createMatch({ id: String(game), seed: game + 1, countdown: 0, duration: 30 });
    for (let i = 1; i <= 3600 && m.phase !== 'ended'; i++) {
      if (i % 6 === 0) {
        input(m, 'blue', { seq: i, x: rand() * 1400 - 200, y: rand() * 2400 - 400 });
        input(m, 'red', { seq: i, x: rand() * 1400 - 200, y: rand() * 2400 - 400 });
      }
      step(m); finiteState(m);
      assert.ok(m.score.blue <= m.goalLimit && m.score.red <= m.goalLimit);
      assert.ok(m.puck.x >= 92 - 1e-7 && m.puck.x <= 908 + 1e-7);
    }
  }
});
