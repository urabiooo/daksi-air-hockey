'use strict';
// Real Chromium against an isolated setup server and temporary project folder.
// All token values and diagnostic answers below are synthetic; no Bot API or public URL is contacted.
const {chromium}=require('playwright');
const {createSetupApp,readConfig}=require('../scripts/setup-ui');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict');
const TOKEN='123456789:synthetic_browser_setup_never_real';
const REPLACEMENT='987654321:synthetic_browser_replacement_never_real';
const SOURCE='# Preserve owner settings and data\r\nHOST=127.0.0.1\r\nPORT=8787\r\nBOT_TOKEN=\r\nPUBLIC_URL=\r\nDATA_FILE=data/owner.sqlite\r\nENABLE_REAL_PAYMENTS=false\r\nPAYMENTS_OWNER_APPROVED=false\r\nOWNER_SETTING="unchanged # value"\r\n';
const report={testedAt:new Date().toISOString(),scope:'Real Chromium, local setup HTTP server, temporary project folder, synthetic tokens and injected diagnostic answers. No actual Telegram token, Bot API call, deployment, public HTTPS verification or payment.',checks:[],pageErrors:[],consoleErrors:[],unexpectedExternalRequests:[],success:false};
const output=path.join(__dirname,'../docs/browser-setup.json');
function ok(name,extra={}){report.checks.push({name,passed:true,...extra});console.log('PASS',name);}
function backupFiles(root){const d=path.join(root,'data/config-backups');return fs.existsSync(d)?fs.readdirSync(d).map(f=>path.join(d,f)):[];}
(async()=>{
 let browser,app,root,stage='setup';
 try{
  root=fs.mkdtempSync(path.join(os.tmpdir(),'leura-browser-setup-'));fs.mkdirSync(path.join(root,'data'));
  fs.writeFileSync(path.join(root,'.env'),SOURCE);fs.writeFileSync(path.join(root,'.env.example'),SOURCE);
  const data=Buffer.from([83,81,76,105,116,101,0,255,81]);fs.writeFileSync(path.join(root,'data/owner.sqlite'),data);
  let diagnosticCalls=0;
  app=createSetupApp({rootDir:root,diagnoseFn:async env=>{diagnosticCalls++;assert.equal(env.BOT_TOKEN,REPLACEMENT);return{bot:{state:'ready'},miniApp:{state:'not_configured'},device:{state:'not_tested'}};}});
  const url=await app.listen(),origin=new URL(url).origin;
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  const context=await browser.newContext({viewport:{width:1280,height:900}}),page=await context.newPage();
  page.on('pageerror',error=>report.pageErrors.push({stage,message:error.message}));page.on('console',message=>{if(message.type()==='error')report.consoleErrors.push({stage,message:message.text()});});
  const submissions=[];let loseNextSave=false;
  await context.route('**/*',async route=>{
   const request=route.request(),u=new URL(request.url());
   if(u.origin!==origin){report.unexpectedExternalRequests.push(request.url());return route.abort();}
   if(u.pathname==='/favicon.ico')return route.fulfill({status:204,body:''});
   if(u.pathname.endsWith('/api/config')&&request.method()==='POST'){
    submissions.push({key:request.headers()['idempotency-key'],body:request.postDataJSON()});
    if(loseNextSave){loseNextSave=false;await route.fetch();return route.abort('failed');}
   }
   return route.continue();
  });
  stage='initial_view';await page.goto(url);await page.waitForFunction(()=>!document.querySelector('#saveButton').disabled);
  assert.equal(await page.locator('#botToken').getAttribute('type'),'password');assert.equal(await page.locator('#botToken').inputValue(),'');
  assert.equal(await page.locator('#advanced').getAttribute('open'),null);assert.equal(await page.locator('#publicUrl').isVisible(),false);assert.equal(diagnosticCalls,0);
  const screenshot=path.join(__dirname,'../docs/screenshots/14_token_setup.png');fs.mkdirSync(path.dirname(screenshot),{recursive:true});
  await page.screenshot({path:screenshot,animations:'disabled'});
  report.screenshot={path:'docs/screenshots/14_token_setup.png',viewport:'1280x900',tokenFieldEmpty:true,scope:'Actual local setup interface; empty token input, advanced settings collapsed, no token or external Telegram page shown.'};
  ok('Setup opens with one masked token field and Save; optional HTTPS settings stay collapsed');

  stage='empty_validation';await page.locator('#saveButton').click();await page.waitForFunction(()=>document.querySelector('#feedback').dataset.state==='error');
  assert.match(await page.locator('#feedback').innerText(),/Вставь токен/);assert.equal(submissions.length,0);assert.equal(fs.readFileSync(path.join(root,'.env'),'utf8'),SOURCE);
  ok('Empty first save asks for the token without changing configuration');

  stage='token_only_save';await page.locator('#botToken').fill(TOKEN);await page.locator('#showToken').click();assert.equal(await page.locator('#botToken').getAttribute('type'),'text');await page.locator('#showToken').click();
  // A rapid second activation must be ignored by the same in-flight handler.
  await page.locator('#saveButton').evaluate(button=>{button.click();button.click();});
  await page.waitForFunction(()=>document.querySelector('#feedback').dataset.state==='success');
  assert.equal(submissions.length,1);assert.equal(readConfig(root).env.BOT_TOKEN,TOKEN);assert.equal(readConfig(root).env.PUBLIC_URL,'');assert.equal(diagnosticCalls,0);
  assert.equal(backupFiles(root).length,1);assert.equal(fs.readFileSync(backupFiles(root)[0],'utf8'),SOURCE);assert.deepEqual(fs.readFileSync(path.join(root,'data/owner.sqlite')),data);
  assert.equal(readConfig(root).env.ENABLE_REAL_PAYMENTS,'false');assert.equal(readConfig(root).env.PAYMENTS_OWNER_APPROVED,'false');assert.equal(readConfig(root).env.HOST,'127.0.0.1');
  assert.equal(await page.locator('#botToken').inputValue(),'');assert.equal(await page.locator('#botToken').getAttribute('type'),'password');
  ok('Pasted token saves without an HTTPS address; repeated click writes once and preserves data/flags',{saveRequests:1,backups:1});

  stage='reload_mask';await page.reload();await page.waitForFunction(()=>!document.querySelector('#saveButton').disabled);
  assert.equal(await page.locator('#botToken').inputValue(),'');assert.equal(await page.locator('#botToken').getAttribute('type'),'password');assert.match(await page.locator('#botToken').getAttribute('placeholder'),/уже сохранён/);
  assert(!(await page.content()).includes(TOKEN));assert(!(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]))).includes(TOKEN));
  assert.equal(await page.locator('#advanced').getAttribute('open'),null);ok('Reload acknowledges saved token but never exposes it in DOM or browser storage');

  stage='lost_response';await page.locator('#botToken').fill(REPLACEMENT);loseNextSave=true;await page.locator('#saveButton').click();await page.waitForFunction(()=>document.querySelector('#feedback').dataset.state==='error');
  assert.equal(readConfig(root).env.BOT_TOKEN,REPLACEMENT);assert.equal(backupFiles(root).length,2);const firstRetryKey=submissions.at(-1).key;
  await page.locator('#saveButton').click();await page.waitForFunction(()=>document.querySelector('#feedback').dataset.state==='success');
  assert.equal(submissions.at(-1).key,firstRetryKey);assert.equal(backupFiles(root).length,2);assert.equal(await page.locator('#botToken').inputValue(),'');
  ok('Lost save response can be retried with the same idempotency key and creates no duplicate backup');

  stage='invalid_token';await page.locator('#botToken').fill('not-a-bot-token');await page.locator('#saveButton').click();await page.waitForFunction(()=>document.querySelector('#feedback').dataset.state==='error');
  assert.match(await page.locator('#feedback').innerText(),/Токен должен/);assert.equal(readConfig(root).env.BOT_TOKEN,REPLACEMENT);
  const injection=await page.evaluate(async()=>{
   const base=location.pathname,config=await(await fetch(base+'api/config')).json();
   const response=await fetch(base+'api/config',{method:'POST',headers:{'Content-Type':'application/json','X-Leura-Setup':base.split('/')[1],'Idempotency-Key':crypto.randomUUID()},body:JSON.stringify({revision:config.revision,botToken:'123456:synthetic\nENABLE_REAL_PAYMENTS=true'})});return response.status;
  });
  assert.equal(injection,400);assert.equal(readConfig(root).env.ENABLE_REAL_PAYMENTS,'false');assert.equal(backupFiles(root).length,2);await page.locator('#botToken').fill('');
  ok('Invalid token shows a readable error; newline injection is rejected before any write');

  stage='explicit_diagnostic';await page.locator('#advanced summary').click();assert.equal(await page.locator('#publicUrl').isVisible(),true);await page.locator('#checkButton').click();await page.locator('#diagnosticResults .diagnostic-row').nth(2).waitFor();
  assert.equal(diagnosticCalls,1);const diagnosis=await page.locator('#diagnosticResults').innerText();assert.match(diagnosis,/Токен принят/);assert.match(diagnosis,/Адрес игры пока не указан/);assert.match(diagnosis,/телефон/);
  assert.equal(readConfig(root).env.PUBLIC_URL,'');ok('Explicit injected diagnostic separates bot readiness from missing Mini App address and device check');

  stage='stale_revision';fs.appendFileSync(path.join(root,'.env'),'EXTERNAL_OWNER_EDIT=preserved\r\n');await page.locator('#botToken').fill(TOKEN);await page.locator('#saveButton').click();await page.waitForFunction(()=>document.querySelector('#feedback').dataset.state==='error');
  assert.match(await page.locator('#feedback').innerText(),/изменился|Обнови страницу/);assert.equal(readConfig(root).env.EXTERNAL_OWNER_EDIT,'preserved');assert.equal(readConfig(root).env.BOT_TOKEN,REPLACEMENT);
  await page.reload();await page.waitForFunction(()=>!document.querySelector('#saveButton').disabled);assert.equal(await page.locator('#botToken').inputValue(),'');
  ok('Concurrent external edit is preserved and a reload restores the setup form');

  stage='small_viewport';await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  for(const selector of ['#botToken','#saveButton','#showToken']){const bounds=await page.locator(selector).boundingBox();assert(bounds.width>=44&&bounds.height>=44,selector);assert(bounds.x>=0&&bounds.x+bounds.width<=390,selector);}
  assert.equal(await page.locator('#publicUrl').isVisible(),false);ok('Small viewport keeps primary controls inside the page with at least 44px tap dimensions');

  assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.unexpectedExternalRequests,[]);
  const unexpected=report.consoleErrors.filter(error=>!(error.stage==='lost_response'&&/net::ERR_FAILED/.test(error.message))&&!(['invalid_token','stale_revision'].includes(error.stage)&&/Failed to load resource:.*(?:400|409)/.test(error.message)));
  assert.deepEqual(unexpected,[]);ok('No uncaught errors or external requests; console failures match intentionally rejected requests');
  report.success=true;
 }catch(error){report.failure={stage,message:error.stack};console.error(error);process.exitCode=1;}
 finally{
  fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');await browser?.close();await app?.close();if(root)fs.rmSync(root,{recursive:true,force:true});
 }
})();
