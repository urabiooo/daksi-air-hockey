'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { dragTarget } = require('../public/js/client_helpers');
const move = (target, visible, dx, dy) => dragTarget(target, visible, dx, dy, 1000, 1940, 83);

test('a relative stroke at a corner can immediately reverse on either axis', () => {
  const start = { x: 500, y: 1400 };
  const corner = move(start, start, 800, -900);
  assert.deepEqual(corner, { x: 861, y: 1053 });
  assert.deepEqual(move(corner, corner, -8, 4), { x: 853, y: 1057 });
});

test('reversing while the mallet is catching up abandons the stale target on that axis', () => {
  const visible = { x: 550, y: 1500 }, target = { x: 730, y: 1530 };
  assert.deepEqual(move(target, visible, -4, 10), { x: 546, y: 1540 });
  assert.deepEqual(move(target, visible, 0, 0), target);
});
