'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {originStatus}=require('../server/origin-status');
const {createApp}=require('../server');

test('cloud probes the fixed public origin on demand, deduplicates and expires without self-polling',async()=>{
 let at=1000,count=0,broken=false;
 const status=originStatus('https://example.com',{now:()=>at,probe:async()=>{
   count++;await Promise.resolve();
   return {applicationReady:!broken,probes:{health:{state:'ready'},
     javascript:broken?{state:'error',items:[{state:'error',path:'/app.js',reason:'HTTP 503'}]}:{state:'ready'},
     websocket:{state:'unauthorized_expected'}}};
 }});
 const app=createApp({port:0,dbPath:':memory:',env:{PUBLIC_URL:'https://example.com'},originStatus:status,logger:false});
 try{
  await app.listen();const base='http://127.0.0.1:'+app.address().port;
  const get=async path=>(await fetch(base+path)).json();
  assert.equal((await get('/api/health')).public_https.ready,false);assert.equal(count,0);
  const [a,b]=await Promise.all([get('/api/connection-status'),get('/api/connection-status')]);
  assert.equal(count,1);for(const h of [a,b]){assert(h.public_https.ready);assert.equal(h.public_https.device_verified,false);assert.equal(h.public_https.authenticated_websocket_verified,false);assert.equal(h.bot.ready,false);}
  at+=310000;assert.equal((await get('/api/health')).public_https.status,'stale_probe');assert.equal(count,1);
  broken=true;const failed=(await get('/api/connection-status')).public_https;assert.equal(count,2);
  assert.equal(failed.status,'assets_error');assert.match(failed.hint,/app.js HTTP 503/);assert.equal(failed.ready,false);
 }finally{await app.close();}
});
