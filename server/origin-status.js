'use strict';
const {publicHttpsURL,probeApplication,probeWebSocket} = require('../scripts/diagnose');

// Only the operator-configured public origin is ever probed. Reading /api/health
// during the probe returns the last result and cannot start a second self-request.
function originStatus(configuredURL, {probe, now=Date.now}={}) {
  let last=null, running=null;
  const run=probe || (async()=>{
    const url=await publicHttpsURL(configuredURL);
    return probeApplication(url,{fetchImpl:fetch,webSocketProbe:probeWebSocket});
  });
  async function update() {
    const at=now();
    try {
      const report=await run();
      const {health,websocket}=report.probes;
      const api=health?.state==='ready', assets=report.applicationReady===true;
      const socketOK=websocket?.state==='unauthorized_expected';
      const bad=Object.values(report.probes).find(p=>p.state==='error');
      const detail=bad?.items?.find(i=>i.state==='error') || bad;
      last={at,ready:api&&assets&&socketOK,api_reachable:api,application_ready:assets,
        websocket_auth_boundary:websocket?.state||'not_tested',
        status:!api?'error':!assets?'assets_error':!socketOK?'websocket_error':'last_probe_passed',
        hint:detail ? [detail.path,detail.reason||'Ошибка проверки'].filter(Boolean).join(' ').slice(0,230) :
          'Страница и файлы игры загружены через публичный адрес. WebSocket проверен до входа в матч. Запуск на телефоне проверяется отдельно.'};
    } catch(error) {
      last={at,ready:false,api_reachable:false,application_ready:false,status:'error',
        hint:String(error.message||error).slice(0,230)};
    }
  }
  return {
    refresh(){
      if(running)return running;
      if(last&&now()-last.at<(last.ready?240000:30000))return Promise.resolve();
      running=update().finally(()=>{running=null;});return running;
    },
    apply(health){
      if(!last)return health;
      const {at,...result}=last, stale=now()-at>=300000;
      Object.assign(health.public_https,result,{checked_at:new Date(at).toISOString(),device_verified:false,authenticated_websocket_verified:false});
      if(stale)Object.assign(health.public_https,{ready:false,api_reachable:false,application_ready:false,status:'stale_probe',hint:'Предыдущая проверка устарела. Открой состояние сервисов для новой проверки.'});
      return health;
    }
  };
}
module.exports={originStatus};
