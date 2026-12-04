'use strict';
const {menuButton}=require('./bot-launch');

// One startup check, not a keep-alive and not a broadcast to players.
function createBotStatus({token,publicUrl,frontendUrl,call,now=Date.now}) {
  let api=null,webhook=null,menu=null,lastDelivery=null,inFlight=null;
  const clean=e=>String(e?.message||e||'Ошибка Telegram').replaceAll(token||'__NONE__','[redacted]').slice(0,220);
  async function check(){
    if(!token||!publicUrl)return;
    try{await call('getMe',{}, {timeout:3000});api={ok:true,at:now()};}
    catch(e){api={ok:false,at:now(),error:clean(e)};return;}
    try{
      const info=await call('getWebhookInfo',{}, {timeout:3000});
      webhook={ok:info.url===new URL('/api/telegram/webhook',publicUrl).href,at:now(),pending:info.pending_update_count||0};
      if(!webhook.ok){webhook.error='В Telegram указан другой адрес получения команд.';return;}
      const expected=menuButton(frontendUrl||publicUrl),actual=await call('getChatMenuButton',{}, {timeout:3000});
      if(actual.web_app?.url!==expected.web_app.url||actual.text!==expected.text){
        await call('setChatMenuButton',{menu_button:expected},{timeout:3000});
        const confirmed=await call('getChatMenuButton',{}, {timeout:3000});
        if(confirmed.web_app?.url!==expected.web_app.url||confirmed.text!==expected.text)throw Error('Telegram не подтвердил обновление кнопки игры.');
      }
      menu={ok:true,at:now()};
    }catch(e){menu={ok:false,at:now(),error:clean(e)};if(!webhook)webhook={ok:false,at:now(),status:'error',error:clean(e)};}
  }
  return {
    refresh(){if(!inFlight)inFlight=check().finally(()=>inFlight=null);return inFlight;},
    received(){lastDelivery=now();},
    apply(result){
      const fresh=x=>x&&now()-x.at<300000;
      const stamp=x=>new Date(x.at).toISOString();
      if(api)Object.assign(result.bot,{ready:!!(api.ok&&fresh(api)),status:!fresh(api)?'stale_probe':api.ok?'last_probe_passed':'error',checked_at:stamp(api),hint:api.error||'Bot API ответил на getMe. Доставка команд и открытие игры проверяются отдельно.'});
      if(webhook)Object.assign(result.bot_runtime,{ready:!!(webhook.ok&&fresh(webhook)),status:!fresh(webhook)?'stale_probe':webhook.ok?'webhook_configured':webhook.status||'webhook_mismatch',checked_at:stamp(webhook),pending_updates:webhook.pending,
        hint:webhook.error||'Telegram подтвердил адрес webhook. Получение /start на конкретном устройстве этим не подтверждено.'});
      if(lastDelivery)Object.assign(result.bot_runtime,{last_delivery_at:new Date(lastDelivery).toISOString(),delivery_observed:true});
      if(menu)result.bot_menu={ready:!!(menu.ok&&fresh(menu)),status:!fresh(menu)?'stale_probe':menu.ok?'confirmed':'error',checked_at:stamp(menu),hint:menu.error||'Кнопка игры указывает на текущую версию LEURA.'};
      return result;
    }
  };
}
module.exports={createBotStatus};
