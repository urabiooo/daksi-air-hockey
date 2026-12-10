'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../public/js/custom_background');
test('custom photo is disabled until valid local JPEG data is provided',()=>{assert.equal(S.normalize({src:'https://example.com/image.png'}).src,'');assert.equal(S.normalize({src:'data:image/svg+xml;base64,YQ=='}).src,'');assert.equal(S.normalize({src:'data:image/jpeg;base64,YQ=='}).src,'data:image/jpeg;base64,YQ==');assert.equal(S.key({field:{}}),'');});
test('photo options are clamped',()=>{const p=S.normalize({zoom:999,x:-30,y:999,brightness:90,dim:80,enabled:false});assert.deepEqual([p.zoom,p.x,p.y,p.brightness,p.dim,p.enabled],[200,0,100,50,75,false]);});
test('cover math fills the field and allows crop alignment',()=>{assert.deepEqual(S.cover(1000,1000,500,1000,{zoom:100,x:100,y:50}),{sx:500,sy:0,sw:500,sh:1000});assert.deepEqual(S.cover(1000,1000,500,1000,{zoom:200,x:50,y:50}),{sx:375,sy:250,sw:250,sh:500});assert.equal(S.cover(0,100,10,10,{zoom:100,x:50,y:50}),null);});
test('high contrast and arcade bypass the background',()=>{assert.equal(S.paint({}, {field:{},highContrast:true}),false);assert.equal(S.paint({}, {field:{},court:'neon'}),false);});
