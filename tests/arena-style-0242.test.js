'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {defaults, normalize} = require('../public/js/comfort');

test('Full screen LEURA is the default on first launch and after upgrading', () => {
  assert.equal(defaults.rinkStyle, 'leura');
  for (const rinkStyle of [undefined, 'neon', 'collection', 'invalid']) {
    const prefs = normalize({rinkStyle, sensitivity:1.65, boardRotation:180});
    assert.equal(prefs.rinkStyle, 'leura');
    assert.equal(prefs.sensitivity, 1.65);
    assert.equal(prefs.boardRotation, 180);
  }
  assert.equal(normalize({rinkStyle:'classic-leura'}).rinkStyle,'classic-leura');
  const optedIn = normalize({rinkStyle:'arcade-neon'});
  assert.equal(normalize(JSON.parse(JSON.stringify(optedIn))).rinkStyle, 'arcade-neon');
});
