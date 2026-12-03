'use strict';
(()=>{
const $=id=>document.getElementById(id),base=location.pathname,secret=base.split('/')[1];
let config=null,busy=false,pending=null;
function feedback(text,state=''){const el=$('feedback');el.textContent=text;el.dataset.state=state;}
async function request(route,payload,key){
  const control=new AbortController(),timer=setTimeout(()=>control.abort(),45000);
  try{
    const response=await fetch(base+'api/'+route,{method:payload?'POST':'GET',cache:'no-store',signal:control.signal,headers:payload?{'Content-Type':'application/json','X-Leura-Setup':secret,...(key?{'Idempotency-Key':key}:{})}:undefined,body:payload?JSON.stringify(payload):undefined});
    const result=await response.json();if(!response.ok)throw Error(result.error||'Не удалось выполнить действие.');return result;
  }catch(error){if(error.name==='AbortError')throw Error('Проверка заняла слишком много времени. Попробуй ещё раз.');if(error instanceof TypeError)throw Error('Не удалось получить ответ. Попробуй ещё раз. Если окно настройки закрыто, открой SETUP_TELEGRAM.bat заново.');throw error;}
  finally{clearTimeout(timer);}
}
function render(saved=false){
  $('botToken').value='';$('botToken').type='password';$('showToken').textContent='Показать';$('showToken').setAttribute('aria-pressed','false');$('showToken').setAttribute('aria-label','Показать токен');
  $('botToken').placeholder=config.botConfigured?'Токен уже сохранён · новый вставляй сюда':'123456789:AA…';
  $('tokenHint').textContent=config.botConfigured?'Токен уже есть. Пустое поле оставит его без изменений.':'Токен сохранится в файле настроек этой игры.';
  $('publicUrl').value=config.publicUrl||'';
  $('saveButton').disabled=false;$('checkButton').disabled=false;
  if(saved)feedback(config.botConfigured?'Токен сохранён. Это окно можно закрыть. Если сервер уже запущен, перезапусти его, чтобы применить настройку.':'Настройки сохранены. Вставь токен в поле выше.','success');
  else feedback(config.botConfigured?'Токен уже сохранён. Здесь можно заменить его новым.':'Вставь токен и нажми «Сохранить».');
}
$('showToken').onclick=()=>{const shown=$('botToken').type==='password';$('botToken').type=shown?'text':'password';$('showToken').textContent=shown?'Скрыть':'Показать';$('showToken').setAttribute('aria-pressed',String(shown));$('showToken').setAttribute('aria-label',shown?'Скрыть токен':'Показать токен');};
$('setupForm').onsubmit=async event=>{
  event.preventDefault();if(busy||!config)return;
  const body={revision:config.revision,botToken:$('botToken').value.trim(),publicUrl:$('publicUrl').value.trim()};
  if(!body.botToken&&!config.botConfigured){feedback('Вставь токен бота в поле выше.','error');$('botToken').focus();return;}
  const fingerprint=JSON.stringify(body);if(!pending||pending.fingerprint!==fingerprint)pending={fingerprint,key:crypto.randomUUID()};
  busy=true;$('saveButton').disabled=true;feedback('Сохраняем…');
  try{config=await request('config',body,pending.key);pending=null;render(true);}
  catch(error){feedback(error.message,'error');}
  finally{busy=false;$('saveButton').disabled=false;}
};
function resultRow(title,text,state){const row=document.createElement('div');row.className='diagnostic-row';row.dataset.state=state;const b=document.createElement('b'),span=document.createElement('span');b.textContent=title;span.textContent=text;row.append(b,span);$('diagnosticResults').append(row);}
$('checkButton').onclick=async()=>{
  if(busy||!config)return;
  if($('botToken').value.trim()||$('publicUrl').value.trim()!==(config.publicUrl||'')){feedback('Сначала сохрани введённые настройки.','error');return;}
  busy=true;$('checkButton').disabled=true;$('diagnosticResults').replaceChildren();feedback('Проверяем подключение…');
  try{
    const result=await request('diagnose',{});
    resultRow('Бот',result.bot?.state==='ready'?'Токен принят Telegram.':result.bot?.state==='not_configured'?'Токен ещё не сохранён.':result.bot?.reason||'Telegram не ответил. Повтори позже.',result.bot?.state);
    resultRow('Mini App',result.miniApp?.state==='not_configured'?'Адрес игры пока не указан. Токен можно сохранить отдельно.':result.miniApp?.applicationReady?'HTTPS и файлы игры доступны.':result.miniApp?.reason||'Файлы игры ещё не подтверждены.',result.miniApp?.applicationReady?'ready':result.miniApp?.state);
    resultRow('Проверка на телефоне','После настройки адреса открой игру из бота на своём телефоне.','pending');
    feedback('Проверка завершена. Состояния бота и Mini App показаны отдельно.');
  }catch(error){feedback(error.message,'error');}
  finally{busy=false;$('checkButton').disabled=false;}
};
request('config').then(state=>{config=state;render();}).catch(error=>feedback(error.message,'error'));
})();
