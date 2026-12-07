'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const P=require('../public/js/physics');
const {snapshotEncoder,snapshotDecoder}=require('../public/js/client_helpers');
const wire=value=>JSON.parse(JSON.stringify(value));

test('absolute motion frames preserve all values across skipped frames, pauses and new matches',t=>{
  for(const mode of ['ranked','duo']){
    const encode=snapshotEncoder(3),old=snapshotEncoder(2),decode=snapshotDecoder();
    const m=P.createMatch({mode,countdown:0,seed:42});let previousBytes=0,bytes=0;
    for(let i=0;i<90;i++){
      P.step(m,1/30);
      const full=P.snapshot(m,'blue');
      const slots=P.keys(m);
      full.players={};full.paused=i===30;full.connection=full.paused?'reconnecting':'connected';
      if(full.paused){full.phase='paused';full.pause={remaining_ms:18000};}
      full.activity={limit_ms:10000,players:slots.map((slot,j)=>({slot,side:slot.replace('2',''),remaining_ms:10000-10*i-j}))};
      full.puck_skin=i===70?'puck-fox':'puck-apex';
      const encoded=encode(full),legacy=old(full);
      if(i>0){bytes+=Buffer.byteLength(JSON.stringify(encoded));previousBytes+=Buffer.byteLength(JSON.stringify(legacy));}
      if(i%8===7)continue; // emulate an intermediate frame dropped under backpressure
      assert.deepEqual(decode(wire(encoded)),wire(full));
    }
    const next={...P.snapshot(m,'red'),match_id:'next',phase:'paused',pause:{remaining_ms:1000}};
    assert.deepEqual(decode(wire(encode(next))),wire(next));
    const resumed={...next,phase:'playing',activity:{limit_ms:10000,players:[]}};delete resumed.pause;
    assert.deepEqual(decode(wire(encode(resumed))),wire(resumed));
    assert(bytes<previousBytes*.8);
    t.diagnostic(mode+' average payload '+Math.round(previousBytes/89)+' → '+Math.round(bytes/89)+' bytes');
  }
});
