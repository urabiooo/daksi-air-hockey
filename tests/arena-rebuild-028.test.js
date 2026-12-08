'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const Glass=require('../public/js/glass_catalog');
const Motion=require('../public/js/glass_motion');

test('all 42 glass cosmetics resolve into exactly five premium court families',()=>{
 const resolved=Glass.items.map(item=>Motion.select(item.id).id);
 assert.equal(Glass.items.length,42);
 assert.deepEqual([...new Set(resolved)].sort(),['champion','cyber-core','ice-pulse','neon-grid','red-strike']);
});

test('the five original court choices keep stable, understandable themes',()=>{
 assert.equal(Motion.select('arena-graphite').id,'cyber-core');
 assert.equal(Motion.select('arena-frost').id,'ice-pulse');
 assert.equal(Motion.select('arena-dusk').id,'red-strike');
 assert.equal(Motion.select('arena-circuit').id,'neon-grid');
 assert.equal(Motion.select('arena-royal').id,'champion');
});

test('the legacy animation hook is inert and cannot draw moving art',()=>{
 const context={calls:0,fillRect(){this.calls++;},drawImage(){this.calls++;}};
 assert.equal(Motion.animate(context,{now:0,goals:0}),false);
 assert.equal(Motion.animate(context,{now:5000,goals:1}),false);
 assert.equal(context.calls,0);
});

test('every theme exposes a palette suitable for a readable court',()=>{
 for(const id of Motion.themeIds){
  const theme=Motion.themes[id];
  assert(theme.name);
  for(const key of ['floor','frame','rail','surfaceTop','surfaceBottom','accent','foil','line'])assert.match(theme.palette[key],/^#[0-9a-f]{6}$/i);
 }
});
