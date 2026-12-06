'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../public/js/physics');
const V = require('../public/js/presentation');
const T = require('../public/js/practice_socket');

test('A delayed burst on a straight shot does not rewind the puck between display frames', () => {
  const m = P.createMatch({id:'straight', countdown:0, seed:7});
  m.serveNeeded = false;
  m.puck = {x:150,y:900,vx:660,vy:-100};
  const packets = [];
  for (let tick = 0; tick <= 108; tick++) {
    if (tick % 4 === 0) {
      // Ordered transport, varying one-way delay. Several snapshots arrive in bursts.
      const jitter = [0,26,44,9,28,0][packets.length % 6];
      const arrival = Math.max(packets.at(-1)?.arrival || 0, 20 + tick*1000/120 + jitter);
      packets.push({arrival, snapshot:P.snapshot(m)});
    }
    P.step(m, 1/120);
  }
  for (const hz of [60,90,144]) {
    const clock = V.createClock();
    let next = 0, latest, previousX = 0, previousLegacy = 0, legacyRewinds = 0;
    for (let frame = 0; frame < hz*.88; frame++) {
      const now = 20 + frame*1000/hz;
      while (next < packets.length && packets[next].arrival <= now) {
        latest = packets[next++];
        clock.accept(latest.snapshot.tick, latest.arrival);
      }
      const age = clock.age(now);
      assert(age <= .1+1e-9);
      const x = V.predict(latest.snapshot,null,age).puck.x;
      assert(x >= previousX-1e-7, 'puck rewound despite continuous forward velocity');
      previousX = x;
      const oldX = V.predict(latest.snapshot,null,(now-latest.arrival)/1000).puck.x;
      if (oldX < previousLegacy - 1e-6) legacyRewinds++;
      previousLegacy = oldX;
    }
    assert(legacyRewinds > 0, 'trace must exercise the original packet rebase bug');
    // The last authoritative snapshot bounds prediction through long outages.
    assert(Math.abs(clock.age(1e7)-V.maxPredictionSeconds)<1e-8);
    clock.reset();
    assert.equal(clock.age(1e7),0);
  }
});

test('Late inputs are replayed on their actual ticks, including a 2v2 partner slot',()=>{
  const m = P.createMatch({id:'contact',mode:'duo',countdown:0});
  m.serveNeeded = false;
  const slot = 'red2', own = m[slot];
  const command = {x:own.x-90, y:own.y+200, tick:9};
  const snapshot = P.snapshot(m,slot);
  const projection = V.predict(snapshot,null,.1,[command]);
  const eager = V.predict(snapshot,command,.1);
  for (let i = 0; i < 12; i++) {
    if (i === 9) P.input(m,slot,{seq:1,...command});
    P.step(m,1/120);
  }
  assert.deepEqual(projection.paddles[slot],P.snapshot(m,slot).paddles[slot]);
  assert(Math.abs(eager.paddles[slot].y-projection.paddles[slot].y)>20);
  assert.deepEqual(projection.puck,m.puck);
});

test('Local practice delivers direct frame objects with the same validated inputs, frames and score as the JSON path',()=>{
  const legacyEngine = T.createPracticeEngine(P,{idFactory:()=> 'identical'});
  const directEngine = T.createPracticeEngine(P,{idFactory:()=> 'identical'});
  // Use exactly the old exposed JSON-only engine contract as a control.
  const legacy = {start:legacyEngine.start, advance:legacyEngine.advance,input:legacyEngine.input,stop:legacyEngine.stop};
  const tasks = [], options = {externalClock:true,seed:()=>14,defer:cb=>tasks.push(cb)};
  const direct = T.createSocketFactory(directEngine, options)();
  const wire = T.createSocketFactory(legacy, options)();
  let wirePacket, directPacket, count = 0;
  direct.onpacket = m=>{directPacket=m;count++;};
  wire.onmessage = e=>wirePacket=JSON.parse(e.data);
  tasks.forEach(cb=>cb());
  for(let i=0;i<250;i++){
    if(i%12===0){
      const msg=JSON.stringify({type:'input',protocol:1,match_id:'identical',seq:i+1,x:300+i,y:1200});
      direct.send(msg);wire.send(msg);
    }
    direct.advanceFrame(i*1000/60);wire.advanceFrame(i*1000/60);
    assert.deepEqual(directPacket,wirePacket);
  }
  assert(count>=251);
  direct.close();wire.close();
});
