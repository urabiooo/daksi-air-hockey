'use strict';
const {menuButton}=require('./bot-launch');

// If another service receives commands, only upgrade our own older launch
// button. Leave custom labels, other web apps and newer releases untouched.
function olderLaunch(actual,expected){
  if(actual?.type!=='web_app'||!actual.web_app?.url)return false;
  const target=new URL(expected.web_app.url);
  const old=new URL(actual.web_app.url);
  const from=old.searchParams.get('v'),to=target.searchParams.get('v');
  if(!/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(from)||old.searchParams.getAll('v').length!==1)return false;
  if(actual.text!=='LEURA '+from.split('.').slice(0,2).join('.')+' · ИГРАТЬ')return false;
  old.searchParams.set('v',to);
  if(old.href!==target.href)return false;
  // Authorized return to the classic arena. Only this exact LEURA release pair.
  if(from==="0.57.0"&&to==="0.54.1")return true;
  const next=to.split('.').map(Number);
  for(const [i,n] of from.split('.').map(Number).entries()){
    if(n!==next[i])return n<next[i];
  }
  return false;
}

// One startup check, not a keep-alive and not a broadcast to players.
function createBotStatus({token,publicUrl,frontendUrl,call,now=Date.now,delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))}) {
  let api=null,webhook=null,menu=null,lastDelivery=null,inFlight=null;
  const clean=e=>String(e?.message||e||'Ошибка Telegram').replaceAll(token||'__NONE__','[redacted]').slice(0,220);
  async function check(){
    if(!token||!publicUrl)return;
    let identity;
    try{identity=await call('getMe',{}, {timeout:3000});api={ok:true,at:now()};}
    catch(e){api={ok:false,at:now(),error:clean(e)};return;}
    try{
      const info=await call('getWebhookInfo',{}, {timeout:3000});
      webhook={ok:info.url===new URL('/api/telegram/webhook',publicUrl).href,at:now(),pending:info.pending_update_count||0};
      if(!webhook.ok){
        webhook.error='В Telegram указан другой адрес получения команд.';
        menu=null;
        if(!identity?.is_bot||identity.username?.toLowerCase()!=='test_daksi_bot'||
           new URL(publicUrl).origin!=='https://leura-daksi.onrender.com')return;
      }
      const expected=menuButton(frontendUrl||publicUrl),actual=await call('getChatMenuButton',{}, {timeout:3000});
      const matches=value=>value.web_app?.url===expected.web_app.url&&value.text===expected.text;
      if(!matches(actual)){
        if(!webhook.ok&&!olderLaunch(actual,expected)){
          menu={ok:false,at:now(),error:'Кнопка отличается от прежней кнопки LEURA. Она оставлена без изменений.'};
          return;
        }
        await call('setChatMenuButton',{menu_button:expected},{timeout:3000});
        let confirmed;
        for(const wait of [0,300,1200]){
          if(wait)await delay(wait);
          confirmed=await call('getChatMenuButton',{}, {timeout:3000});
          if(matches(confirmed))break;
        }
        if(!matches(confirmed)){
          let observed;try{const url=new URL(confirmed.web_app?.url);observed={origin:url.origin,version:/^\d+\.\d+\.\d+$/.test(url.searchParams.get('v'))?url.searchParams.get('v'):null};}catch{observed={type:['commands','default'].includes(confirmed.type)?confirmed.type:'unknown'};}
          menu={ok:false,at:now(),observed,error:'Telegram принял обновление, но повторное чтение общей кнопки возвращает другое значение.'};return;
        }
      }
      menu={ok:true,at:now()};
    }catch(e){menu={ok:false,at:now(),error:clean(e)};if(!webhook)webhook={ok:false,at:now(),status:'error',error:clean(e)};}
  }
  return {
    refresh(){if(!inFlight)inFlight=check().finally(()=>inFlight=null);return inFlight;},
    refreshIfDue(){
      const stamp=menu?.at??webhook?.at??api?.at;
      if(stamp!==undefined && now()-stamp<(menu?.ok ? 240000 : 30000))return Promise.resolve();
      return this.refresh();
    },
    received(){lastDelivery=now();},
    apply(result){
      const fresh=x=>x&&now()-x.at<300000;
      const stamp=x=>new Date(x.at).toISOString();
      if(api)Object.assign(result.bot,{ready:!!(api.ok&&fresh(api)),status:!fresh(api)?'stale_probe':api.ok?'last_probe_passed':'error',checked_at:stamp(api),hint:api.error||'Bot API ответил на getMe. Доставка команд и открытие игры проверяются отдельно.'});
      if(webhook)Object.assign(result.bot_runtime,{ready:!!(webhook.ok&&fresh(webhook)),status:!fresh(webhook)?'stale_probe':webhook.ok?'webhook_configured':webhook.status||'webhook_mismatch',checked_at:stamp(webhook),pending_updates:webhook.pending,
        hint:webhook.error||'Telegram подтвердил адрес webhook. Получение /start на конкретном устройстве этим не подтверждено.'});
      if(lastDelivery)Object.assign(result.bot_runtime,{last_delivery_at:new Date(lastDelivery).toISOString(),delivery_observed:true});
      if(menu)result.bot_menu={ready:!!(menu.ok&&fresh(menu)),status:!fresh(menu)?'stale_probe':menu.ok?'confirmed':menu.observed?'unconfirmed':'error',checked_at:stamp(menu),...(menu.observed?{observed:menu.observed}:{}),hint:menu.error||'Кнопка игры указывает на текущую версию LEURA.'};
      return result;
    }
  };
}
module.exports={createBotStatus};
