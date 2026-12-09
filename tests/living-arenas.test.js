'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const S=require('../public/js/living_arenas'),G=require('../public/js/glass_catalog');
test('ten living arenas have local WebP illustrations',()=>{assert.equal(S.scenes.length,10);for(const scene of S.scenes){assert.equal(S.select(scene.id),scene);const data=fs.readFileSync(path.join(__dirname,'../public',S.poster(scene.id)));assert.equal(data.toString('ascii',0,4),'RIFF');assert.equal(data.toString('ascii',8,12),'WEBP');}});
test('all 42 old inventory IDs and ten designs are reachable',()=>{assert.equal(G.items.length,42);assert.equal(new Set(G.items.map(x=>S.select(x.id).id)).size,10);});
test('high contrast and arcade bypass decoration',()=>{assert.equal(S.paint({}, {court:'neon'},0),false);assert.equal(S.paint({}, {highContrast:true},0),false);});
