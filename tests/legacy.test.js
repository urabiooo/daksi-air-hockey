'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const ROOT = path.resolve(__dirname, '..');
const economy = require('../public/js/economy.js');
const camera = require('../public/js/camera.js');
const transport = require('../public/js/practice_socket.js');

function storage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, String(value)); },
    values,
  };
}

const victory = id => ({id, won: true, scoreFor: 5, scoreAgainst: 2});

test('legacy artifact and extracted WASM retain original bytes', () => {
  const hash = file => crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, file))).digest('hex');
  assert.equal(hash('legacy/LEURA_PLAY_original.html'), '5ae648f01409b05faf61b5ff83a30db54f47cf8f8dd9444d572ab8724c792d9a');
  assert.equal(hash('public/engine.wasm'), '7704d8e96825f36af8c948bbef86b3bea644c024171b83b714afb6aaa5685e13');
});

test('legacy storage key, twelve catalog IDs, and initial free inventory stay compatible', () => {
  assert.equal(economy.VERSION, 1);
  assert.equal(economy.STORAGE_KEY, 'daksi.leura.practice.v1');
  const e = economy.create(storage());
  const s = e.getState();
  assert.equal(s.balance, 600);
  assert.equal(e.getCatalog().filter(i=>!i.glass&&i.collection!=='Полярная ночь'&&i.type!=='puck').length,36);
  for(const id of ['paddle-ion','paddle-volt','paddle-cryo','paddle-solar','trail-clean','trail-photon','trail-plasma','trail-flare','arena-graphite','arena-dusk','arena-frost','arena-circuit'])assert(e.getCatalog().some(i=>i.id===id));
  assert.deepEqual(s.equipped, {paddle:'paddle-ion', trail:'trail-clean', arena:'arena-graphite', puck:'puck-apex'});
  assert.equal(s.localOnly, true);
});

test('practice purchase, equip, reload, and repeated purchase never charge twice', () => {
  const disk = storage();
  const first = economy.create(disk);
  assert.equal(first.purchase('paddle-volt').ok, true);
  assert.equal(first.getState().balance, 200);
  assert.equal(first.purchase('paddle-volt').code, 'ALREADY_OWNED');
  assert.equal(first.equip('paddle-volt').ok, true);
  const second = economy.create(disk);
  assert.equal(second.getState().balance, 200);
  assert.equal(second.getState().equipped.paddle, 'paddle-volt');
  assert.equal(second.getState().inventory.filter(id => id === 'paddle-volt').length, 1);
});

test('practice rejects unknown items, missing ownership, and insufficient funds', () => {
  const e = economy.create(storage());
  assert.equal(e.purchase('arbitrary').code, 'UNKNOWN_ITEM');
  assert.equal(e.equip('paddle-solar').code, 'NOT_OWNED');
  assert.equal(e.purchase('paddle-solar').code, 'INSUFFICIENT_FUNDS');
  assert.equal(e.getState().balance, 600);
});

test('catalog and state values are defensive copies', () => {
  const e = economy.create(storage());
  const c = e.getCatalog();
  c.find(x => x.id === 'paddle-volt').price = 0;
  const s = e.getState();
  s.balance = 999999;
  s.inventory.push('paddle-solar');
  assert.equal(e.purchase('paddle-volt').spent, 400);
  assert.equal(e.equip('paddle-solar').code, 'NOT_OWNED');
});

test('practice result receipts survive reload and prevent duplicate reward/stat changes', () => {
  const disk = storage();
  const first = economy.create(disk);
  assert.equal(first.recordMatch(victory('match-one')).reward, 80);
  const second = economy.create(disk);
  const duplicate = second.recordMatch(victory('match-one'));
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.reward, 0);
  const s = second.getState();
  assert.equal(s.balance, 680);
  assert.equal(s.stats.matches, 1);
  assert.equal(s.stats.wins, 1);
  assert.equal(s.stats.xp, 80);
  assert.equal(s.history.length, 1);
});

test('practice rejects incomplete, inconsistent, negative, and malformed result claims', () => {
  const e = economy.create(storage());
  for (const bad of [
    {id:'one',won:true,scoreFor:4,scoreAgainst:0},
    {id:'two',won:true,scoreFor:5,scoreAgainst:5},
    {id:'three',won:false,scoreFor:5,scoreAgainst:0},
    {id:'four',won:true,scoreFor:5,scoreAgainst:-1},
    {id:'five',won:true,scoreFor:Infinity,scoreAgainst:0},
    {id:'',won:true,scoreFor:5,scoreAgainst:0},
  ]) assert.equal(e.recordMatch(bad).code, 'INVALID_MATCH');
  assert.equal(e.getState().stats.matches, 0);
});

test('daily reward cap remains twenty and advances on UTC day boundary', () => {
  let now = Date.UTC(2026,10,30,23,59,0);
  const e = economy.create(storage(), {now:() => now});
  for (let i=0;i<20;i++) assert.equal(e.recordMatch(victory('m'+i)).reward,80);
  assert.equal(e.recordMatch(victory('capped')).reward,0);
  now += 120000;
  assert.equal(e.recordMatch(victory('new-day')).reward,80);
  assert.equal(e.getState().stats.matches,22);
  assert.equal(e.getState().history.length,20);
});

test('storage failure keeps usable in-memory economy and reports nonpersistent status', () => {
  const unavailable = {getItem(){throw new Error('blocked')},setItem(){throw new Error('quota')}};
  const e = economy.create(unavailable);
  assert.equal(e.getState().persistence,false);
  assert.equal(e.purchase('paddle-volt').ok,true);
  assert.equal(e.getState().balance,200);
  assert.equal(e.recordMatch(victory('memory')).reward,80);
  assert.equal(e.getState().balance,280);
});

test('corrupt/foreign save never imports unknown equipment or noninteger balance', () => {
  const invalid = economy.create(storage()).getState();
  invalid.balance = -1;
  invalid.inventory.push('foreign-paid-item');
  const e = economy.create(storage({[economy.STORAGE_KEY]:JSON.stringify(invalid)}));
  assert.equal(e.getState().balance,600);
  assert.equal(e.getState().inventory.includes('foreign-paid-item'),false);
  assert.doesNotThrow(() => economy.create(storage({[economy.STORAGE_KEY]:'{bad json'})));
});

test('recovery retains exact rejected storage bytes even after in-memory purchases/results', () => {
  for (const rejected of ['{bad json',JSON.stringify({version:2,balance:1000}), 'x'.repeat(2500001)]) {
    const disk=storage({[economy.STORAGE_KEY]:rejected});
    const e=economy.create(disk);
    assert.equal(e.getState().recovery,true);
    assert.equal(e.getState().persistence,false);
    assert.equal(e.purchase('paddle-volt').ok,true);
    assert.equal(e.recordMatch(victory('recovery-match')).ok,true);
    assert.equal(e.getState().balance,280);
    assert.equal(disk.getItem(economy.STORAGE_KEY),rejected);
  }
});

test('practice export/import validates data, backs up previous save and persists after reload', () => {
  const source=economy.create(storage());
  source.purchase('paddle-volt');source.equip('paddle-volt');source.recordMatch(victory('source'));
  const exported=source.exportProgress();
  assert.equal(exported.kind,'leura-practice');
  const disk=storage(),target=economy.create(disk);
  const previous=disk.getItem(economy.STORAGE_KEY);
  assert.equal(target.importProgress(exported).ok,true);
  assert.equal(disk.getItem(economy.STORAGE_KEY+'.backup'),previous);
  const restored=economy.create(disk).getState();
  assert.equal(restored.balance,280);
  assert.equal(restored.equipped.paddle,'paddle-volt');
  assert.deepEqual(restored.receipts,['source']);
  assert.equal(restored.recovery,false);
  assert.equal(restored.persistence,true);
  exported.data.balance=999999;
  assert.equal(target.getState().balance,280);
});

test('invalid import and backup failure do not mutate profile or stored bytes', () => {
  const disk=storage(),e=economy.create(disk);
  const previous=disk.getItem(economy.STORAGE_KEY),state=e.getState();
  for(const invalid of [null,{}, {kind:'leura-practice',data:{version:99}}, {balance:999999,paid:true}]) {
    assert.equal(e.importProgress(invalid).code,'INVALID_SAVE');
    assert.deepEqual(e.getState(),state);
    assert.equal(disk.getItem(economy.STORAGE_KEY),previous);
  }
  const originalSet=disk.setItem;
  disk.setItem=(key,value)=>{if(key.endsWith('.backup'))throw new Error('quota');return originalSet(key,value)};
  const replacement=economy.create(storage());replacement.purchase('paddle-volt');
  assert.equal(e.importProgress(replacement.exportProgress()).code,'BACKUP_FAILED');
  assert.deepEqual(e.getState(),state);
  assert.equal(disk.getItem(economy.STORAGE_KEY),previous);
});

test('explicit compatible import recovers corrupt storage while preserving original in backup', () => {
  const disk=storage({[economy.STORAGE_KEY]:'original broken bytes'}),e=economy.create(disk);
  const healthy=economy.create(storage());healthy.recordMatch(victory('healthy'));
  assert.equal(e.importProgress(healthy.exportProgress()).ok,true);
  assert.equal(disk.getItem(economy.STORAGE_KEY+'.backup'),'original broken bytes');
  assert.equal(e.getState().recovery,false);
  assert.equal(e.getState().balance,680);
  assert.equal(economy.create(disk).getState().balance,680);
});

test('valid legacy save retains profile, progress, inventory and equipment', () => {
  const old = economy.create(storage());
  old.purchase('paddle-volt');old.equip('paddle-volt');old.recordMatch(victory('legacy-match'));
  const serialized = JSON.stringify(old.getState());
  const restored = economy.create(storage({[economy.STORAGE_KEY]:serialized})).getState();
  assert.equal(restored.balance,280);
  assert.equal(restored.stats.matches,1);
  assert.equal(restored.stats.xp,80);
  assert.equal(restored.equipped.paddle,'paddle-volt');
  assert.deepEqual(restored.receipts,['legacy-match']);
});

test('camera inverses and score orientation are correct for both human sides', () => {
  for (const side of ['blue','red']) {
    for (const p of [{x:0,y:0},{x:130,y:1448},{x:500,y:800},{x:1000,y:1600}]) {
      assert.deepEqual(camera.viewToWorld(camera.worldToView(p,side),side),p);
    }
  }
  assert.deepEqual(camera.scoreForView({blue:1,red:4},'red'),{local:4,remote:1});
  assert.deepEqual(camera.velocityToView({vx:20,vy:-30},'red'),{vx:-20,vy:30});
});

test('client transforms world snapshots and clamps targets in local half', () => {
  // Browser path of this UMD module is authoritative. VM avoids legacy Node-only alias paths.
  const context={DaksiCameraTransform:camera};context.window=context;
  vm.runInNewContext(fs.readFileSync(path.join(ROOT,'public/js/client_helpers.js'),'utf8'),context);
  const c=context.DaksiClientCore;
  const m=c.toViewSnapshot({side:'red',phase:'playing',puck:{x:250,y:200,vx:100,vy:-50},blue:{x:400,y:1300},red:{x:600,y:300},score:{blue:1,red:3}});
  assert.equal(m.puck.x,750);assert.equal(m.puck.y,1400);assert.equal(m.puck.vx,-100);
  assert.equal(m.local.x,400);assert.equal(m.local.y,1300);assert.equal(m.localScore,3);
  const clamped=c.clampLocalTarget({x:-1000,y:-1000});
  assert.equal(clamped.x,130);assert.equal(clamped.y,874);
  assert.equal(c.extrapolatePuck({x:0,y:0,vx:100,vy:10},99).x,8);
});

function practiceHarness() {
  let nextID=1,steps=0,stops=0,result=false;
  const frames=new Map(), deferred=[], elapsed=[], inputs=[];
  const frame=()=>({snapshot:{type:'snapshot',match_id:'harness',phase:'playing',tick:steps},...(result?{result:{type:'result',side:'blue'}}:{})});
  const engine={start(){return JSON.stringify(frame())},advance(dt){elapsed.push(dt);steps++;return JSON.stringify(frame())},input(...args){inputs.push(args)},stop(){stops++}};
  const connect=transport.createSocketFactory(engine,{
    requestFrame(fn){const id=nextID++;frames.set(id,fn);return id},
    cancelFrame(id){frames.delete(id)},defer(fn){deferred.push(fn)},seed:()=>1,
  });
  return {connect,elapsed,inputs,frames,setResult(){result=true},get stops(){return stops},flush(){while(deferred.length)deferred.shift()()},frame(now){const [id,fn]=frames.entries().next().value;frames.delete(id);fn(now)}};
}

test('practice pause/resume resets frame clock and never integrates hidden-tab wall time', () => {
  const h=practiceHarness();const s=h.connect();h.flush();
  h.frame(1000);h.frame(1016);assert.equal(h.elapsed.at(-1),.016);
  s.setPaused(true);h.frame(100000);const count=h.elapsed.length;
  s.setPaused(false);h.frame(200000);
  assert.equal(h.elapsed.length,count+1);assert.equal(h.elapsed.at(-1),0);
  h.frame(300000);assert.equal(h.elapsed.at(-1),.1);
  s.close();assert.equal(h.frames.size,0);
});

test('practice transport validates inputs, emits result once, and retires old sessions', () => {
  const h=practiceHarness(), messages=[];
  const first=h.connect();first.onmessage=e=>messages.push(JSON.parse(e.data));h.flush();
  first.send(JSON.stringify({type:'input',protocol:1,match_id:'harness',seq:1,x:500,y:1000}));
  first.send(JSON.stringify({type:'input',protocol:1,match_id:'different',seq:2,x:500,y:1000}));
  first.send('broken');assert.equal(h.inputs.length,1);
  h.setResult();h.frame(0);assert.equal(messages.filter(m=>m.type==='result').length,1);
  assert.equal(h.frames.size,0);
  const second=h.connect();h.flush();
  assert.equal(first.readyState,3);assert.equal(h.stops,1);
  second.close();second.close();assert.equal(h.stops,2);
});

test('embedded Go/WASM is deterministic at 30/60/120/144Hz and completes a real training match', async () => {
  require('../public/js/wasm_exec.js');
  const go=new globalThis.Go();
  const {instance}=await WebAssembly.instantiate(fs.readFileSync(path.join(ROOT,'public/engine.wasm')),go.importObject);
  void go.run(instance);
  const engine=globalThis.DaksiWasm;
  assert.deepEqual(Object.keys(engine).sort(),['advance','input','start','stop']);
  let reference;
  for(const hz of [30,60,120,144]) {
    engine.start(12345,'normal');let frame;
    for(let i=0;i<hz*10;i++)frame=JSON.parse(engine.advance(1/hz));
    delete frame.snapshot.match_id;
    if(reference)assert.deepEqual(frame,reference);else reference=frame;
    engine.stop();
  }
  engine.start(98765,'normal');let result;
  for(let i=0;i<120*60;i++) {
    if(i%4===0)engine.input(i+1,130,1448);
    const frame=JSON.parse(engine.advance(1/120));
    assert.ok(Number.isFinite(frame.snapshot.puck.x)&&Number.isFinite(frame.snapshot.puck.y));
    if(frame.result){result=frame;break}
  }
  assert.ok(result,'Fixed seeded training must finish within 60 simulated seconds');
  assert.equal(result.snapshot.phase,'ended');
  assert.equal(Math.max(result.snapshot.score.red,result.snapshot.score.blue),5);
  assert.equal(result.result.side,'red');
  engine.stop();
});
