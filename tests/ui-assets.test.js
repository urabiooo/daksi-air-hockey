'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {gunzipSync}=require('node:zlib');
const {uiAssets}=require('../server/ui-assets');
const {createApp}=require('../server');

const files=uiAssets();
const html=files.get('/index.html').raw.toString();
const entry=s=>[...s.matchAll(/(?:src|href)="([\w./-]+\.(?:css|js))"/g)].map(m=>m[1]);
const read=file=>fs.readFileSync(path.join(__dirname,'..','public',file),'utf8');

test('LEURA UI groups only adjacent local styles and scripts, preserving order and auth boundaries',()=>{
 const original=entry(read('index.html')),compiled=entry(html);
 assert(compiled.length<=16&&original.length>compiled.length);
 for(const js of ['js/telegram_loader.js','js/game.js','js/arena_ui.js','js/online_ui.js'])assert(compiled.includes(js));
 for(const ext of ['css','js']){
  const normalize=s=>s.replace(/[\s;]+/g,'');
  const filter=a=>a.filter(f=>f.endsWith('.'+ext));
  const content=filter(compiled).map(f=>files.get('/'+f)?.raw.toString()||read(f)).join('');
  assert(normalize(content)===normalize(filter(original).map(read).join('')));
 }
 for(const [file,bundle] of files){
  if(file.endsWith('.js'))new vm.Script(bundle.raw.toString(),{filename:file});
  assert.deepEqual(gunzipSync(bundle.gz),bundle.raw);
 }
});

test('compressed UI keeps CSP and MIME, versioned cache and HEAD semantics',async()=>{
 const app=createApp({host:'127.0.0.1',port:0,env:{},dbPath:':memory:',logger:false});
 try {
  await app.listen();
  const base='http://127.0.0.1:'+app.address().port;
  const root=await fetch(base);
  assert.equal(await root.text(),html);
  assert.equal(root.headers.get('cache-control'),'no-cache');
  assert.match(root.headers.get('content-security-policy'),/script-src 'self'/);
  for(const [key,value] of files){
   const url=base+key;
   const resp=await fetch(url,{headers:{'accept-encoding':'gzip'}});
   assert.equal(resp.status,200);assert.equal(resp.headers.get('content-encoding'),'gzip');
   assert.match(resp.headers.get('vary'),/Accept-Encoding/);
   if(key!=='/index.html')assert.match(resp.headers.get('cache-control'),/immutable/);
   assert.match(resp.headers.get('content-type'),key.endsWith('.js')?/javascript/:key.endsWith('.css')?/css/:/html/);
   assert.equal(await resp.text(),value.raw.toString());
   const head=await fetch(url,{method:'HEAD',headers:{'accept-encoding':'identity'}});
   assert.equal(head.headers.get('content-encoding'),null);
   assert.equal(Number(head.headers.get('content-length')),value.raw.length);
   assert.equal(await head.text(),'');
  }
 }finally{await app.close()}
});
