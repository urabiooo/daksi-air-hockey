'use strict';
const fs=require('node:fs'),path=require('node:path');
const {telegramCall}=require('../server/telegram');const {COMMANDS}=require('./connect-bot');
const {menuButton}=require('../server/bot-launch');
async function connectCloud(env=process.env,{call=(method,body)=>telegramCall(env.BOT_TOKEN,method,body),request=fetch}={}){
 const backend=new URL(env.PUBLIC_URL),frontend=new URL(env.MINI_APP_URL||env.PUBLIC_URL);
 if([backend,frontend].some(u=>u.protocol!=='https:'||u.username||u.password))throw Error('Нужны HTTPS-адреса без паролей.');
 if(!env.TELEGRAM_WEBHOOK_SECRET||env.TELEGRAM_WEBHOOK_SECRET.length<24)throw Error('Нет webhook secret.');
 const r=await request(new URL('/api/ready',backend),{signal:AbortSignal.timeout(90000)});if(!r.ok||(await r.json()).storage!=='postgres')throw Error('Постоянная база ещё не готова. Меню не изменено.');
 const h=await request(new URL('/api/health',backend),{signal:AbortSignal.timeout(15000)});const health=await h.json();if(!h.ok||health.service!=='LEURA'||health.dev_auth!==false||health.payments.enabled!==false)throw Error('Конфигурация сервера не прошла проверку.');
 const me=await call('getMe');const previous={menu:await call('getChatMenuButton'),commands:await call('getMyCommands'),webhook:await call('getWebhookInfo')};
 const dir=path.resolve(env.DATA_DIR||'data');fs.mkdirSync(dir,{recursive:true});const file=path.join(dir,'cloud-bot-before-'+me.id+'.json');if(!fs.existsSync(file))fs.writeFileSync(file,JSON.stringify(previous,null,2),{mode:0o600});
 const webhook=new URL('/api/telegram/webhook',backend).href;
 await call('setWebhook',{url:webhook,secret_token:env.TELEGRAM_WEBHOOK_SECRET,allowed_updates:['message','pre_checkout_query'],drop_pending_updates:false});
 const existing=new Set(COMMANDS.map(c=>c.command));await call('setMyCommands',{commands:[...COMMANDS,...previous.commands.filter(c=>!existing.has(c.command))].slice(0,100)});
 const menu=menuButton(frontend);await call('setChatMenuButton',{menu_button:menu});
 const actual=await call('getChatMenuButton'),info=await call('getWebhookInfo');if(actual.web_app?.url!==menu.web_app.url||info.url!==webhook)throw Error('Telegram ещё не подтвердил настройки. Нужна повторная проверка.');
 return {bot:me.username,menuConfirmed:true,webhookConfigured:true,deviceVerified:false};
}
if(require.main===module)connectCloud().then(result=>console.log(JSON.stringify(result,null,2))).catch(e=>{console.error(String(e.message).replaceAll(process.env.BOT_TOKEN||'__NONE__','[token]'));process.exitCode=1;});
module.exports={connectCloud};
