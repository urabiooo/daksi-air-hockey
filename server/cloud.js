'use strict';
const http=require('node:http');
const {setTimeout:delay}=require('node:timers/promises');
const {createApp}=require('./index');
const {createPostgresStore}=require('./postgres-store');
async function startCloud(input=process.env,deps={}){
 if(!input.DATABASE_URL)throw Error('Добавь DATABASE_URL (PostgreSQL, session mode) в секреты сервера.');
 if(!input.BOT_TOKEN)throw Error('Добавь BOT_TOKEN в секреты сервера.');
 if(!input.TELEGRAM_WEBHOOK_SECRET||input.TELEGRAM_WEBHOOK_SECRET.length<24)throw Error('Добавь TELEGRAM_WEBHOOK_SECRET длиной не менее 24 символов.');
 const publicUrl=input.PUBLIC_URL||input.RENDER_EXTERNAL_URL;
 const url=new URL(publicUrl);if(url.protocol!=='https:')throw Error('PUBLIC_URL должен быть HTTPS.');
 // This entry point serves both the game and API. Do not let a stale preview
 // MINI_APP_URL send bot users back to an obsolete or blocked frontend.
 const env={...input,PUBLIC_URL:publicUrl,MINI_APP_URL:publicUrl,NODE_ENV:'production',ALLOW_DEV_AUTH:'false',HOST:'0.0.0.0',ENABLE_REAL_PAYMENTS:'false',PAYMENTS_OWNER_APPROVED:'false'};
 let app,store,server;
 // On a free single-instance host with TCP checks, bind while the old process
 // drains. HTTP readiness stays 503; no simulation or database recovery starts
 // until we hold the exclusive session lock. Never run two matchmakers.
 const pending=(req,res)=>{res.setHeader('Cache-Control','no-store');res.setHeader('Retry-After','3');res.statusCode=503;
  if(req.url?.startsWith('/api/')){res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify({service:'LEURA',server:{ready:false},code:'server_starting',error:'Обновляем LEURA. Прогресс сохранён. Подключение повторится автоматически.'}));}
  else{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="refresh" content="3"><title>LEURA · обновление</title><body style="margin:10vh 8vw;background:#101820;color:#d5ff67;font:20px system-ui"><h1>LEURA</h1><p>Загружаем арену…</p><p style="color:#dbe4ea">Твой прогресс сохранён. Страница откроется автоматически.</p></body></html>');}};
 try{
  if(env.CLOUD_HANDOVER==='true'){
   server=http.createServer(pending);
   await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(Number(env.PORT||3000),'0.0.0.0',resolve);});
   deps.onListening?.(server.address());
  }
  const deadline=Date.now()+(deps.waitMs??180000);
  for(;;){
   deps.signal?.throwIfAborted();
   try{store=await (deps.createStore||createPostgresStore)({connectionString:env.DATABASE_URL,initialize:false,onLeaseLost:()=>{console.error('LEURA: соединение с базой потеряно; сервер останавливается.');app?.close().finally(()=>process.exit(1));}});break;}
   catch(e){if(!server||e.code!=='LEURA_LEASE_BUSY'||Date.now()>=deadline)throw e;await delay(deps.retryMs??1500,undefined,{signal:deps.signal});}
  }
  server?.removeListener('request',pending);
  const originStatus=require('./origin-status').originStatus(publicUrl,{probe:deps.publicProbe});
  app=createApp({env,store,originStatus,...(server?{server}:{}),...(deps.telegramCall?{telegramCall:deps.telegramCall}:{})});
  if(!server)await app.listen();
  return app;
 }catch(e){if(server?.listening)await new Promise(r=>server.close(r));await store?.close();throw e;}
}
if(require.main===module){let app;const controller=new AbortController();startCloud(process.env,{signal:controller.signal}).then(a=>{app=a;console.log('LEURA: сервер готов, PostgreSQL подключён, платежи OFF.');void app.verifyBot();void app.verifyOrigin();}).catch(e=>{console.error('LEURA cloud:',String(e.message).replaceAll(process.env.DATABASE_URL||'__NONE__','[database]').replaceAll(process.env.BOT_TOKEN||'__NONE__','[token]'));process.exitCode=1;});for(const signal of ['SIGTERM','SIGINT'])process.on(signal,async()=>{controller.abort();await app?.close();process.exit();});}
module.exports={startCloud};
