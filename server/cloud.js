'use strict';
const {createApp}=require('./index');
const {createPostgresStore}=require('./postgres-store');
async function startCloud(input=process.env){
 if(!input.DATABASE_URL)throw Error('Добавь DATABASE_URL (PostgreSQL, session mode) в секреты сервера.');
 if(!input.BOT_TOKEN)throw Error('Добавь BOT_TOKEN в секреты сервера.');
 if(!input.TELEGRAM_WEBHOOK_SECRET||input.TELEGRAM_WEBHOOK_SECRET.length<24)throw Error('Добавь TELEGRAM_WEBHOOK_SECRET длиной не менее 24 символов.');
 const publicUrl=input.PUBLIC_URL||input.RENDER_EXTERNAL_URL;
 const url=new URL(publicUrl);if(url.protocol!=='https:')throw Error('PUBLIC_URL должен быть HTTPS.');
 // Free hosting preview: real charges cannot be enabled by a stray env flag.
 const env={...input,PUBLIC_URL:publicUrl,NODE_ENV:'production',ALLOW_DEV_AUTH:'false',HOST:'0.0.0.0',ENABLE_REAL_PAYMENTS:'false',PAYMENTS_OWNER_APPROVED:'false'};
 let app;const store=await createPostgresStore({connectionString:env.DATABASE_URL,initialize:false,onLeaseLost:()=>{console.error('LEURA: соединение с базой потеряно; сервер останавливается.');app?.close().finally(()=>process.exit(1));}});
 try{app=createApp({env,store});await app.listen();}catch(e){await store.close();throw e;}
 return app;
}
if(require.main===module){let app;startCloud().then(a=>{app=a;console.log('LEURA: сервер готов, PostgreSQL подключён, платежи OFF.');}).catch(e=>{console.error('LEURA cloud:',String(e.message).replaceAll(process.env.DATABASE_URL||'__NONE__','[database]').replaceAll(process.env.BOT_TOKEN||'__NONE__','[token]'));process.exitCode=1;});for(const signal of ['SIGTERM','SIGINT'])process.on(signal,async()=>{await app?.close();process.exit();});}
module.exports={startCloud};
