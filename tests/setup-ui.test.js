'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {parseEnv}=require('node:util');
const {randomUUID}=require('node:crypto');
const {createSetupApp,readConfig,saveConfig,publicConfig,updateText}=require('../scripts/setup-ui');
const TOKEN='123456789:synthetic_setup_test_never_a_real_bot';
const NEXT_TOKEN='987654321:synthetic_replacement_never_a_real_bot';
const SOURCE='# Keep this owner configuration exactly\r\nHOST=127.0.0.1\r\nPORT=9898\r\nBOT_TOKEN='+TOKEN+'\r\nPUBLIC_URL=https://old.example\r\nDATA_FILE=data/existing.sqlite\r\nENABLE_REAL_PAYMENTS=false\r\nPAYMENTS_OWNER_APPROVED=false\r\nOWNER_NOTE="keep # quoted value"\r\n\r\n';
function directory(t,source=SOURCE){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'leura-setup-'));
 fs.mkdirSync(path.join(root,'data'));fs.writeFileSync(path.join(root,'data/existing.sqlite'),Buffer.from([83,81,76,105,116,101,0,255,19]));
 fs.writeFileSync(path.join(root,'.env.example'),'HOST=127.0.0.1\nBOT_TOKEN=\nPUBLIC_URL=\nENABLE_REAL_PAYMENTS=false\nPAYMENTS_OWNER_APPROVED=false\n');
 if(source!==null)fs.writeFileSync(path.join(root,'.env'),source);
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;
}
function backups(root){const d=path.join(root,'data/config-backups');return fs.existsSync(d)?fs.readdirSync(d).map(x=>path.join(d,x)):[];}
function raw(url,route,headers={},payload){
 const u=new URL(url);return new Promise((resolve,reject)=>{
  const req=http.request({host:u.hostname,port:u.port,path:u.pathname+route,method:payload===undefined?'GET':'POST',agent:false,headers},res=>{
   let body='';res.on('data',part=>body+=part);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body,json:()=>JSON.parse(body)}));
  });req.on('error',reject);req.end(payload);
 });
}
async function fixture(t,options={}){
 const root=directory(t,options.source),calls=[];
 const app=createSetupApp({rootDir:root,diagnoseFn:options.diagnoseFn||(async env=>{calls.push({...env});return {bot:{state:env.BOT_TOKEN?'ready':'not_configured'},miniApp:{state:'not_configured'},device:{state:'not_tested'}};})});
 const url=await app.listen(),origin=new URL(url).origin,nonce=new URL(url).pathname.split('/')[1];t.after(()=>app.close());
 const headers={Origin:origin,'X-Leura-Setup':nonce,'Content-Type':'application/json','Idempotency-Key':randomUUID()};
 const get=()=>raw(url,'api/config');
 const post=(body,extra={},route='api/config')=>raw(url,route,{...headers,...extra},JSON.stringify(body));
 return{root,app,url,origin,nonce,headers,get,post,calls};
}

test('setup replaces only allowed keys, preserving foreign multiline values, CRLF and empty lines',()=>{
 for(const quote of ['"',"'",'`']){
  const foreign='  # EXAMPLE="unclosed comment must be ignored\r\nlowercase='+quote+'first\r\nBOT_TOKEN=inside foreign value\r\nPUBLIC_URL=also inside\r\nlast'+quote+'\r\n\r\n';
  const source=foreign+'export BOT_TOKEN=123:old # replace\r\nPUBLIC_URL=https://old.example\r\nBOT_TOKEN=123:duplicate\r\nKEEP=x\r\n\r\n';
  const result=updateText(source,{BOT_TOKEN:TOKEN,PUBLIC_URL:'https://new.example'});
  assert(result.startsWith(foreign));assert(result.endsWith('KEEP=x\r\n\r\n'));
  assert.equal(parseEnv(result).lowercase,parseEnv(source).lowercase);assert.equal(parseEnv(result).BOT_TOKEN,TOKEN);
  assert.equal(parseEnv(result).PUBLIC_URL,'https://new.example');assert.equal((result.match(new RegExp('BOT_TOKEN='+TOKEN,'g'))||[]).length,1);
  assert.equal(updateText(source,{}),source);
 }
});

test('malformed multiline configuration cannot be partially rewritten',t=>{
 const source='OWNER_NOTE="not closed\nBOT_TOKEN=123:inside\n',root=directory(t,source);
 assert.throws(()=>saveConfig(root,{revision:readConfig(root).revision,botToken:TOKEN}),e=>e.status===400&&/кавычк/.test(e.message));
 assert.equal(fs.readFileSync(path.join(root,'.env'),'utf8'),source);assert.equal(backups(root).length,0);
});

test('atomic setup save preserves user data/flags, writes exact backup, and leaves no temp file',t=>{
 const root=directory(t),before=fs.readFileSync(path.join(root,'data/existing.sqlite'));
 const result=saveConfig(root,{revision:readConfig(root).revision,botToken:NEXT_TOKEN,publicUrl:'https://game.example/'});
 const current=readConfig(root);assert.equal(current.env.BOT_TOKEN,NEXT_TOKEN);assert.equal(current.env.PUBLIC_URL,'https://game.example/');
 for(const key of ['HOST','PORT','DATA_FILE','ENABLE_REAL_PAYMENTS','PAYMENTS_OWNER_APPROVED','OWNER_NOTE'])assert.equal(current.env[key],parseEnv(SOURCE)[key]);
 assert.deepEqual(fs.readFileSync(path.join(root,'data/existing.sqlite')),before);
 assert.equal(backups(root).length,1);assert.equal(fs.readFileSync(backups(root)[0],'utf8'),SOURCE);
 assert.equal(fs.readdirSync(root).filter(x=>x.endsWith('.tmp')).length,0);
 if(process.platform!=='win32'){assert.equal(fs.statSync(path.join(root,'.env')).mode&0o777,0o600);assert.equal(fs.statSync(backups(root)[0]).mode&0o777,0o600);}
 assert.equal(result.botConfigured,true);assert(!JSON.stringify(result).includes(NEXT_TOKEN));
});

test('blank fields retain saved values and missing .env is initialized safely from example',t=>{
 const root=directory(t),revision=readConfig(root).revision;
 saveConfig(root,{revision,botToken:'  ',publicUrl:''});assert.equal(fs.readFileSync(path.join(root,'.env'),'utf8'),SOURCE);assert.equal(backups(root).length,0);
 const empty=directory(t,null);saveConfig(empty,{revision:readConfig(empty).revision,botToken:TOKEN});
 const env=readConfig(empty).env;assert.equal(env.BOT_TOKEN,TOKEN);assert.equal(env.HOST,'127.0.0.1');assert.equal(env.ENABLE_REAL_PAYMENTS,'false');assert.equal(env.PAYMENTS_OWNER_APPROVED,'false');
});

test('public config never returns the saved bot token, private values or malformed URL credentials',t=>{
 const root=directory(t,SOURCE+'TELEGRAM_WEBHOOK_SECRET=never_show_other_secret\r\nPUBLIC_URL=https://owner:password@example.com/?secret=value\r\n');
 const result=publicConfig(readConfig(root)),json=JSON.stringify(result);
 for(const value of [TOKEN,'never_show_other_secret','password','secret=value'])assert(!json.includes(value));
 assert.equal(result.botConfigured,true);assert.equal(result.botFormatValid,true);assert.equal(result.hasUnrecognizedUrl,true);assert.equal(result.publicUrl,'');
});

test('setup rejects dangerous input/schema and stale revision without changing env or data',t=>{
 const root=directory(t),revision=readConfig(root).revision;
 const invalid=[null,[],42,{revision,HOST:'0.0.0.0'},{revision,ENABLE_REAL_PAYMENTS:'true'},{revision,botToken:42},{revision,publicUrl:[]},{revision,botToken:TOKEN+'\nENABLE_REAL_PAYMENTS=true'},
  ...['http://game.example','https://localhost','https://127.0.0.1','https://[::1]','https://10.0.0.1','https://game.example/?token=x','https://owner:secret@game.example','https://game.example/#x','https://t.me/leura','https://telegram.me/leura','https://telegram.org/leura','https://game.example\nHOST=0.0.0.0'].map(publicUrl=>({revision,publicUrl}))];
 for(const input of invalid)assert.throws(()=>saveConfig(root,input),e=>e.status===400,JSON.stringify(input));
 assert.throws(()=>saveConfig(root,{revision:'stale',botToken:NEXT_TOKEN}),e=>e.status===409);
 assert.equal(fs.readFileSync(path.join(root,'.env'),'utf8'),SOURCE);assert.equal(backups(root).length,0);
});

test('loopback setup rejects DNS-rebinding Host, forwarded requests and wrong/absent nonce path',async t=>{
 const f=await fixture(t);assert.equal(f.app.address().address,'127.0.0.1');
 for(const Host of ['attacker.example','localhost.attacker.example','127.0.0.1.attacker.example','127.0.0.1:1','localhost:'+f.app.address().port]){
  const response=await raw(f.url,'api/config',{Host});assert.equal(response.status,403);assert(!response.body.includes(TOKEN));
 }
 for(const header of ['X-Forwarded-For','X-Forwarded-Host'])assert.equal((await raw(f.url,'api/config',{[header]:'127.0.0.1'})).status,403);
 for(const route of ['/api/config','/invalid/api/config','/'+f.nonce+'x/api/config'])assert.equal((await raw(f.origin+'/',route.slice(1))).status,404);
 assert.equal((await f.get()).status,200);
});

test('setup mutations require exact Origin and nonce; forms/cross-origin writes never change config',async t=>{
 const f=await fixture(t),input={revision:readConfig(f.root).revision,botToken:NEXT_TOKEN};
 for(const Origin of ['', 'null','https://attacker.example',f.origin+'.attacker.example','http://127.0.0.1:1'])assert.equal((await f.post(input,{Origin})).status,403);
 for(const nonce of ['', 'wrong_nonce',f.nonce.slice(1)])assert.equal((await f.post(input,{'X-Leura-Setup':nonce})).status,403);
 assert.equal((await f.post(input,{'Content-Type':'text/plain'})).status,415);
 assert.equal(fs.readFileSync(path.join(f.root,'.env'),'utf8'),SOURCE);assert.equal(backups(f.root).length,0);
});

test('setup HTTP validates JSON, body bounds and idempotency key while remaining available',async t=>{
 const f=await fixture(t),input={revision:readConfig(f.root).revision,botToken:NEXT_TOKEN};
 assert.equal((await raw(f.url,'api/config',f.headers,'{bad')).status,400);
 assert.equal((await raw(f.url,'api/config',f.headers,'x'.repeat(8193))).status,413);
 for(const invalid of [null,[],true,'text'])assert.equal((await f.post(invalid)).status,400);
 for(const key of ['', 'short', 'x'.repeat(81), 'key.with.dot'])assert.equal((await f.post(input,{'Idempotency-Key':key})).status,400);
 assert.equal((await f.get()).status,200);assert.equal(fs.readFileSync(path.join(f.root,'.env'),'utf8'),SOURCE);
});

test('setup duplicate submit is idempotent and conflicting/stale writes cannot overwrite a new edit',async t=>{
 const f=await fixture(t),input={revision:readConfig(f.root).revision,botToken:NEXT_TOKEN},key=randomUUID();
 const first=await f.post(input,{'Idempotency-Key':key});assert.equal(first.status,200);
 assert.deepEqual((await f.post(input,{'Idempotency-Key':key})).json(),first.json());assert.equal(backups(f.root).length,1);
 assert.equal((await f.post({...input,publicUrl:'https://other.example'},{'Idempotency-Key':key})).status,409);
 assert.equal((await f.post({...input,publicUrl:'https://other.example'},{'Idempotency-Key':randomUUID()})).status,409);
 assert.equal(readConfig(f.root).env.PUBLIC_URL,'https://old.example');assert.equal(readConfig(f.root).env.BOT_TOKEN,NEXT_TOKEN);
 assert.equal(backups(f.root).length,1);
});

test('setup serves no config backups, database or source even with valid local nonce',async t=>{
 const f=await fixture(t);
 for(const route of ['.env','data/existing.sqlite','../.env','%2e%2e%2f.env','data/config-backups','scripts/setup-ui.js','api/config/../.env']){
  const response=await raw(f.url,route);assert.equal(response.status,404,route);assert(!response.body.includes(TOKEN));
 }
 const config=await f.get();assert.equal(config.headers['cache-control'],'no-store');assert.equal(config.headers['x-frame-options'],'DENY');assert.equal(config.headers['referrer-policy'],'no-referrer');
 assert.match(config.headers['content-security-policy'],/frame-ancestors 'none'/);assert(!config.body.includes(TOKEN));
});

test('explicit diagnostic uses saved settings, redacts token and prevents concurrent checks',async t=>{
 let finish,started;const ready=new Promise(resolve=>started=resolve),args=[];
 const f=await fixture(t,{diagnoseFn:env=>{args.push({...env});started();return new Promise(resolve=>finish=()=>resolve({bot:{state:'error',reason:'Synthetic failure for '+env.BOT_TOKEN},miniApp:{state:'not_configured'},device:{state:'not_tested'}}));}});
 assert.equal(args.length,0);const pending=f.post({}, {},'api/diagnose');await ready;
 assert.equal((await f.post({}, {},'api/diagnose')).status,409);finish();const result=await pending;
 assert.equal(result.status,200);assert.equal(args.length,1);assert.equal(args[0].BOT_TOKEN,TOKEN);assert(!result.body.includes(TOKEN));assert.match(result.json().bot.reason,/скрыто/);
 assert.equal(result.json().device.state,'not_tested');assert.equal(fs.readFileSync(path.join(f.root,'.env'),'utf8'),SOURCE);
});
