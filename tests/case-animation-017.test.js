'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { create } = require('../public/js/reward_animation');

function webView({ partial }) {
  const frames = new Map();
  const timers = new Map();
  const visibilityListeners = new Set();
  const animations = [];
  let id = 0, now = 0, finished = 0;
  const host = {
    performance: { now: () => now },
    addEventListener() {}, removeEventListener() {},
    requestAnimationFrame(callback) { frames.set(++id, callback); return id; },
    cancelAnimationFrame(key) { frames.delete(key); },
    setTimeout(callback, delay) { timers.set(++id, { callback, due: now + delay }); return id; },
    clearTimeout(key) { timers.delete(key); }
  };
  const doc = {
    hidden: false,
    addEventListener(name, callback) { visibilityListeners.add(callback); },
    removeEventListener(name, callback) { visibilityListeners.delete(callback); }
  };
  function animate() {
    const animation = { pause() {}, play() {}, cancel() { this.cancelled = true; } };
    animations.push(animation);
    return animation;
  }
  const track = { style: {}, animate };
  const progress = { style: {}, animate: partial ? () => { throw Error('Unsupported animated property'); } : animate };
  const reel = { clientWidth: 320 };
  const tile = { offsetWidth: 100, offsetLeft: 2000 };
  const stage = { style: {}, classList: { add() {} } };
  const controller = create({ reel, tile, track, stage, progress, duration: 2000, onFinish() { ++finished; } }, host, doc);
  function advance(ms) {
    now += ms;
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach(cb => cb(now));
    for (const [key, timer] of timers) {
      if (timer.due <= now) {
        timers.delete(key);
        timer.callback();
      }
    }
  }
  function hide(value) {
    doc.hidden = value;
    visibilityListeners.forEach(cb => cb());
  }
  return { advance, hide, animations, track, controller, timers, get finished() { return finished; } };
}

test('A WebView rejecting the meter animation cancels the partial track and actually rolls using frames', () => {
  const view = webView({ partial: true });
  view.advance(0); view.advance(16);
  assert.equal(view.animations.length, 1);
  assert.equal(view.animations[0].cancelled, true);
  view.advance(16); view.advance(1000);
  assert.match(view.track.style.transform, /translateX\(-[\d.]+px\)/);
  assert.notEqual(view.track.style.transform, 'translateX(-1890px)');
  assert.equal(view.finished, 0);
  view.advance(1400);
  assert.equal(view.finished, 1);
  assert.equal(view.track.style.transform, 'translateX(-1890px)');
  view.controller.dispose();
});

test('A lost native finish notification still reveals once after foreground time, including resume', () => {
  const view = webView({ partial: false });
  view.advance(0); view.advance(16); view.advance(500);
  view.hide(true); view.advance(120000);
  assert.equal(view.finished, 0);
  view.hide(false); view.advance(1500);
  assert.equal(view.finished, 0);
  view.advance(530);
  assert.equal(view.finished, 1);
  assert.equal(view.track.style.transform, 'translateX(-1890px)');
  view.animations[0].onfinish();
  assert.equal(view.finished, 1);
  assert.equal(view.timers.size, 0);
  view.controller.dispose();
});
