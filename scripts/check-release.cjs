'use strict';
// Offline configuration and localhost readiness only. Never calls Bot API,
// public URLs, creates invoices or starts bot polling.
const {createApp}=require('../server'),{validateConfig}=require('./setup-telegram');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{const app=createApp({port:0,dbPath:':memory:',logger:false});try{
 await app.listen();const base='http://127.0.0.1:'+app.address().port;
 const response=await fetch(base+'/api/health');assert.equal(response.status,200);const health=await response.json();
 assert.equal(health.version,require('../package.json').version);assert.equal(health.payments.enabled,false,'Release payments must stay disabled');
 const html=await(await fetch(base)).text(),refs=[...html.matchAll(/<(?:script[^>]+src|link[^>]+href)="([^\"]+)"/g)].map(m=>m[1]).filter(x=>!x.includes(':'));
 const assets=[];for(const ref of refs){const r=await fetch(new URL(ref,base));assert.equal(r.status,200,ref);assets.push({path:ref,status:r.status});}
 const secret=process.env.BOT_TOKEN;
 if(secret){for(const dir of ['public'])for(const file of fs.readdirSync(path.join(__dirname,'..',dir),{recursive:true})){
  const full=path.join(__dirname,'..',dir,file);if(fs.statSync(full).isFile())assert(!fs.readFileSync(full).includes(Buffer.from(secret)),'Secret found in public asset');
 }assert(!fs.readFileSync(path.join(__dirname,'../LEURA_PLAY.html')).includes(Buffer.from(secret)),'Secret found in standalone HTML');}
 const report={checkedAt:new Date().toISOString(),scope:'Local API/assets and offline configuration only; no Bot API or public network probes',health,configuration:validateConfig(),assets,publicSecretScan:'passed'};
 fs.writeFileSync(path.join(__dirname,'../docs/READINESS_DEFAULT.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify({version:health.version,localApi:response.status,assets:assets.length,botConfigured:health.bot.configured,botVerified:health.bot.ready,publicHttpsConfigured:health.public_https.configured,publicHttpsVerified:health.public_https.ready,paymentsEnabled:health.payments.enabled,publicSecretScan:'passed'}));
 }finally{await app.close();}})().catch(error=>{console.error(error.message);process.exitCode=1;});
