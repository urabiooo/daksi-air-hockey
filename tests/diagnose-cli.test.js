'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const {renderSummary,diagnosticExitCode}=require('../scripts/diagnose');
const readyApp=()=>({state:'reachable',applicationReady:true,probes:{health:{state:'ready'},index:{state:'ready'},javascript:{state:'ready'},stylesheets:{state:'ready'},wasm:{state:'not_required'},websocket:{state:'unauthorized_expected',authenticated:false,upgradeVerified:false}}});
test('empty configuration explains missing values and next setup action without claiming invalid credentials',()=>{
 const status={bot:{state:'not_configured'},miniApp:{state:'not_configured'}};
 const text=renderSummary(status,{});
 assert.match(text,/BOT_TOKEN ещё не заполнен/);assert.match(text,/PUBLIC_URL ещё не заполнен/);assert.match(text,/Это не означает, что токен неверный/);
 assert.match(text,/SETUP_TELEGRAM\.bat/);assert.match(text,/START_LEURA\.bat/);assert.doesNotMatch(text,/ОШИБКА ПРОВЕРКИ/);assert.doesNotMatch(text,/[{}]/);assert.equal(diagnosticExitCode(status),2);
});
test('one configured component remains independent and requests only missing setup',()=>{
 const botOnly={bot:{state:'ready',username:'DO_NOT_PRINT'},miniApp:{state:'not_configured'}};
 let text=renderSummary(botOnly,{});assert.match(text,/Bot API\): ДОСТУПЕН/);assert.match(text,/HTTPS\/API: НЕ НАСТРОЕН/);assert.doesNotMatch(text,/DO_NOT_PRINT/);assert.equal(diagnosticExitCode(botOnly),2);
 const appOnly={bot:{state:'not_configured'},miniApp:readyApp()};text=renderSummary(appOnly,{});assert.match(text,/Bot API\): НЕ НАСТРОЕН/);assert.match(text,/HTTPS\/API: ДОСТУПЕН/);assert.match(text,/JS\/CSS\): ДОСТУПНЫ/);assert.equal(diagnosticExitCode(appOnly),2);
});
test('success distinguishes HTTP asset probes from actual device and authenticated match verification',()=>{
 const status={bot:{state:'ready'},miniApp:readyApp()};const text=renderSummary(status,{});
 assert.equal(diagnosticExitCode(status),0);assert.match(text,/WebSocket \(WSS\): МАРШРУТ ОТВЕЧАЕТ/);assert.match(text,/Реальный сетевой матч ещё нужно проверить/);assert.match(text,/START_BOT\.bat/);assert.match(text,/Telegram Desktop/);assert.match(text,/Ответ на команду \/start этим не проверяется/);
});
test('a missing JS file is shown separately from working API and produces failure exit status',()=>{
 const app=readyApp();app.applicationReady=false;app.probes.javascript={state:'error',items:[{state:'error',path:'/js/game.js',reason:'HTTP 404: /js/game.js'}]};
 const status={bot:{state:'ready'},miniApp:app};const text=renderSummary(status,{});
 assert.match(text,/HTTPS\/API: ДОСТУПЕН/);assert.match(text,/JS\/CSS\): ОШИБКА ПРОВЕРКИ/);assert.match(text,/HTTP 404: \/js\/game\.js/);assert.equal(diagnosticExitCode(status),1);
});
test('errors redact configured and token-shaped credentials, with error taking priority over missing setup',()=>{
 const token='123456:synthetic_secret_for_cli_test';const other='987654:another_synthetic_secret123';
 const status={bot:{state:'error',reason:`Cannot call https://api.telegram.org/bot${token}/getMe\n${other}`},miniApp:{state:'not_configured'}};
 const text=renderSummary(status,{BOT_TOKEN:token});assert.doesNotMatch(text,new RegExp(token));assert.doesNotMatch(text,new RegExp(other));assert.match(text,/токен скрыт/);assert.match(text,/Bot API\): ОШИБКА ПРОВЕРКИ/);assert.equal(diagnosticExitCode(status),1);
 const ws={bot:{state:'ready'},miniApp:readyApp()};ws.miniApp.probes.websocket={state:'error',reason:'TLS failed'};assert.match(renderSummary(ws,{}),/WebSocket \(WSS\): ОШИБКА ПРОВЕРКИ/);assert.equal(diagnosticExitCode(ws),1);
});
test('actual empty CLI prints Russian summary and exit2 while preserving structured diagnostics file',t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'leura-diagnose-cli-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const run=spawnSync(process.execPath,[path.join(__dirname,'../scripts/diagnose.js')],{env:{...process.env,BOT_TOKEN:'',PUBLIC_URL:'',DATA_DIR:directory},encoding:'utf8',timeout:10000});
 assert.equal(run.status,2);assert.equal(run.stderr,'');assert.match(run.stdout,/SETUP_TELEGRAM\.bat/);assert.doesNotMatch(run.stdout,/"configFingerprint"/);assert.equal(run.stdout.trim().startsWith('{'),false);
 const saved=JSON.parse(fs.readFileSync(path.join(directory,'diagnostics.json'),'utf8'));assert.equal(saved.bot.state,'not_configured');assert.equal(saved.miniApp.state,'not_configured');assert.equal(saved.device.state,'not_tested');assert.match(saved.configFingerprint,/^[a-f0-9]{64}$/);
});
test('actual --json is explicit, parseable, and keeps the same missing-configuration exit code',t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'leura-diagnose-json-'));t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const run=spawnSync(process.execPath,[path.join(__dirname,'../scripts/diagnose.js'),'--json'],{env:{...process.env,BOT_TOKEN:'',PUBLIC_URL:'',DATA_DIR:directory},encoding:'utf8',timeout:10000});
 assert.equal(run.status,2);assert.equal(run.stderr,'');const result=JSON.parse(run.stdout);assert.equal(result.bot.state,'not_configured');assert.equal(result.miniApp.state,'not_configured');assert.equal(result.bot.username,undefined);assert.doesNotMatch(run.stdout,/SETUP_TELEGRAM/);
});

test('summary never repeats credentials or query secrets from a malformed configured public URL',()=>{
 const secretURL='https://user:private-password@example.com/leura?api_key=private-query#private-fragment';
 const status={bot:{state:'ready'},miniApp:{state:'error',reason:'Cannot open '+secretURL}};
 const text=renderSummary(status,{PUBLIC_URL:secretURL});assert.doesNotMatch(text,/private-password|private-query|private-fragment|user:/);assert.match(text,/https:\/\/example\.com\/leura/);assert.equal(diagnosticExitCode(status),1);
});
