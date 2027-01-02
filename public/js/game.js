/* LEURA 0.10: shared deterministic practice physics; authoritative human PvP. */
(async()=>{
'use strict';
await window.LeuraTelegramReady;
const Camera=window.DaksiCameraTransform;
const C=window.DaksiClientCore,B=window.DaksiBrowser,$=s=>document.querySelector(s);
const gameScreen=$('#game');
const canvas=$('#gameCanvas'),ctx=canvas.getContext('2d',{alpha:true,desynchronized:true});let W=1000,H=1600;
let field=window.LeuraModes.geometry();
const modes=Object.fromEntries(Object.values(window.LeuraModes.modes).map(m=>[m.id,{...m,mode:m.id,label:m.tag}]));modes.practice={mode:'practice',label:'ТРЕНИРОВКА · ИИ'};
let rawSnapshot=null,renderPaddles=[],selectedArena='ranked';
let unacknowledged = [],onlyBots=false;
const estimatedAge=now=>networkClock.age(now,onlyBots);
const networkClock = window.LeuraPresentation.createClock();
const predictor = window.LeuraPresentation.createPredictor();
const motion = window.LeuraPresentation.createMatchPresentation();
const matchMenu=$('#matchMenuToggle'),rinkMenu=$('#rinkMenu');
function openRinkMenu(){
 if(practice()&&B.active){B.setPaused(true);return;}
 setMatchMenu(!gameScreen.classList.contains('tools-open'));
}
rinkMenu.onclick=openRinkMenu;
rinkMenu.addEventListener('touchend',event=>{
 const touch=event.changedTouches[0];
 if(!touch||event.touches.length)return;
 event.preventDefault();
 if(rinkMenu.contains(document.elementFromPoint(touch.clientX,touch.clientY)))openRinkMenu();
},{passive:false});
$('#rinkExit').onclick=()=>requestLeave();
function setMatchMenu(open){
 if(open)gameScreen.style.setProperty('--match-menu-top',(matchMenu.getBoundingClientRect().bottom-gameScreen.getBoundingClientRect().top+4)+'px');
 gameScreen.classList.toggle('tools-open',open);
 matchMenu.setAttribute('aria-expanded',String(open));rinkMenu.setAttribute('aria-expanded',String(open));
}
matchMenu.addEventListener('click',()=>setMatchMenu(!gameScreen.classList.contains('tools-open')));
$('#matchTools').addEventListener('click',()=>setMatchMenu(false));
document.addEventListener('pointerdown',e=>{
 if(gameScreen.classList.contains('tools-open')&&!e.target.closest('#matchTools,#matchMenuToggle,#rinkMenu'))setMatchMenu(false);
});
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&gameScreen.classList.contains('tools-open')){
   e.stopImmediatePropagation();setMatchMenu(false);matchMenu.focus();
 }
},true);
function rotation(){return window.LeuraPreferences?.get().boardRotation||0;}
function boardLayout(){
 const angle=rotation(),world=Camera.rotatedSize(W,H,angle);
 // Frame the playing surface plus its rails. The canvas still maps the full world
 // so touch input, cabinet artwork and physics all use the same coordinates.
 const railMargin=24;
 const frame=Camera.rotatedSize(field.right-field.left+2*railMargin,field.bottom-field.top+2*railMargin,angle);
 const wrap=$('#boardWrap');
 gameScreen.dataset.boardRotation=angle;
 gameScreen.style.setProperty('--board-ratio',frame.width/frame.height);
 wrap.style.aspectRatio=frame.width+'/'+frame.height;
 canvas.style.width=(100*world.width/frame.width)+'%';
 canvas.style.height=(100*world.height/frame.height)+'%';
 canvas.setAttribute('aria-label','Игровое поле. Твоя половина: '+({0:'снизу',90:'слева',180:'сверху',270:'справа'})[angle]+'. Управляй битой пальцем или мышью.');
 resize();
}
function geometry(map){field=window.LeuraModes.geometry(map);W=field.width;H=field.height;boardLayout();}
let roomCode=null,rematchCode=null,drill=null,pointerAnchor=null,adaptiveLow=false,drawKey='';
let requestedLeave=false,practiceReceipt='',selected=modes.practice,phase='idle',socket=null,epoch=0,matchID='',side='blue',manualClose=false;
let lastView=null,lastTick=-1,lastSnapshotAt=0,inputSeq=0,pendingInput=null,activePointer=null,controlTarget=null;
let renderPuck={x:500,y:800,vx:0,vy:0},renderLocal={x:500,y:1270},renderRemote={x:500,y:330},trail=[];
let reconnectTimer=0,pingTimer=0,searchTimer=0,connectAttempt=0,searchStart=0,practiceElapsed=0,resultSeen=false,hidden=false;
const timers=new Set(),practice=()=>selected.mode==='practice';
const frames=[],inputFrames=[],renderTimes=[],workTimes=[],packetGaps=[];let pendingInputAt=0,metricAt=0,rtt=null;
const pacer=C.inputPacer(()=>sendInput(performance.now()));
let activeFrameMs=0, activeFrameCount=0, slowWindows=0;
function resetFrameWindow(){activeFrameMs=0;activeFrameCount=0;slowWindows=0;}
const p95=items=>{if(!items.length)return null;const sorted=[...items].sort((a,b)=>a-b);return sorted[Math.floor((sorted.length-1)*.95)];};
function metrics(){const mean=frames.reduce((a,b)=>a+b,0)/(frames.length||1);return{samples:frames.length,fps:mean?1000/mean:null,frameP95:p95(frames),renderP95:p95(renderTimes),frameWorkP95:p95(workTimes),inputToRenderP95:p95(inputFrames),leadMs:practice()?0:networkClock.lead(),botPrediction:!practice()&&!!rawSnapshot?.bot_profiles,maxFrame:frames.length?Math.max(...frames):null,rtt,packetGapP95:p95(packetGaps),scope:'Event handler to completed Canvas draw, not hardware touch latency'};}
const set=(id,text)=>{const e=document.getElementById(id);if(e&&e.textContent!==String(text))e.textContent=text;};
function after(ms,fn){const e=epoch;const t=setTimeout(()=>{timers.delete(t);if(epoch===e)fn();},ms);timers.add(t);}
function notify(t){window.LeuraOnline?.notify?.(t);if(!window.LeuraOnline){set('toast',t);$('#toast').classList.add('show');after(2600,()=>$('#toast').classList.remove('show'));}}
function stopInput(){pacer.clear();resetStick();pointerAnchor=null;const id=activePointer;activePointer=null;pendingInput=null;pendingInputAt=0;controlTarget=null;try{if(id!==null&&canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);}catch{}}
function clear(){window.DaksiArena?.hush?.();window.LeuraEmotes?.stop();resetFrameWindow();$('#activityWarning').hidden=true;window.LeuraCompetitive?.hideIntro();epoch++;for(const t of timers)clearTimeout(t);timers.clear();clearTimeout(reconnectTimer);clearInterval(searchTimer);clearInterval(pingTimer);stopInput();}
function disconnect(){manualClose=true;socket=C.retireSocket(socket);clearInterval(pingTimer);}
function show(which){
 $('#home').classList.toggle('active',which==='home');
 $('#game').classList.toggle('active',which==='game');
 window.DaksiArena?.onScreen(which);
 resize();
 scheduleDraw();
}
let lastConnectionText;
function connection(text){if(text===lastConnectionText)return;lastConnectionText=text;set('matchConnection',text);set('connectionLabel',text);const label=$('#matchConnection');if(label)label.dataset.state=/недоступ|прерван|Нет |Ошибка|Переподключ|ВОССТАН/.test(text)?'offline':/Подключение|Ожидание|Ждём|очереди|Подтверждаем/.test(text)?'waiting':'online';}
let lastSignal=0,botAt=null;
function refreshNetwork(now){
 if(practice()||phase!=='playing'||!lastSnapshotAt)return;
 const elapsed=now-lastSnapshotAt;
 if(now-lastSignal<350&&elapsed<340)return;
 lastSignal=now;
 const badge=$('#net44');
 if(badge.hidden)badge.hidden=false;
 const tone=elapsed>340||rtt>180?'slow':rtt===null?'pending':rtt>95?'fair':'fast';
 if(badge.dataset.quality!==tone)badge.dataset.quality=tone;
 set('ms44',elapsed>340?'…':rtt===null?'—':rtt+' мс');
}
function elapsedQueue(){
 const now=performance.now(),seconds=Math.floor((now-searchStart)/1000);
 set('searchTimer',String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0'));
 const hint=$('#queueHint44');
 hint.hidden=botAt===null;
 if(!hint.hidden){
   const left=Math.max(0,Math.ceil((botAt-now)/1000));
   set('queueHint44',left?'Если никто не найдётся, через '+left+' с подключится ИИ':'Подбираем ИИ по рейтингу…');
 }
}
function searching(title,hint){
 $('#stopQueue44').hidden=phase!=='searching'||practice()||!!matchID;
 if(phase!=='searching'||selected.friendly)botAt=null;
 elapsedQueue();
 if($('#matchmakingOverlay').classList.contains('show')&&$('#matchmakingStatus').textContent===title){set('matchmakingHint',hint);return;}$('#matchmakingOverlay').classList.add('show');set('matchmakingStatus',title);set('matchmakingHint',hint);clearInterval(searchTimer);searchStart=performance.now();elapsedQueue();searchTimer=setInterval(elapsedQueue,250);}
function endSearch(){botAt=null;clearInterval(searchTimer);$('#matchmakingOverlay').classList.remove('show');}
$('#stopQueue44').onclick=()=>{if(phase==='searching'&&!matchID)requestLeave()};
function showReconnecting(pause){
 $('#stopQueue44').hidden=true;$('#queueHint44').hidden=true;
 motion.reset();
 window.LeuraCompetitive?.hideIntro();phase='paused';stopInput();$('#countdown').classList.remove('show');
 const arrived=performance.now(),state=pause||{remaining_ms:30000};
 const updatePause=()=>{const view=C.reconnectView(state,side,performance.now()-arrived);set('matchmakingStatus',view.title);set('matchmakingHint',view.hint);set('searchTimer',view.timer);};
 $('#matchmakingOverlay').classList.add('show');clearInterval(searchTimer);updatePause();searchTimer=setInterval(updatePause,250);connection('Ожидание игроков');
}
function saveResume(id){try{if(id)sessionStorage.setItem('leura.activeMatch',JSON.stringify({id,mode:selected.mode,user:window.LeuraOnline?.getProfile()?.id}));else sessionStorage.removeItem('leura.activeMatch');}catch{}}
async function start(mode,resumeID=null,invitation=null,exercise=null){
 mode=window.LeuraModes.canonical(mode);if(!modes[mode])return;
 if(phase!=='idle'&&phase!=='ended')return;
 roomCode=invitation;drill=exercise;
 gameScreen.dataset.exercise=exercise||'';
 $('#resultCases').hidden=true;
 $('#arenaReward').textContent='';
 window.LeuraPulse?.begin();
 rematchCode=null;B.practiceLevel=exercise||window.LeuraPreferences?.get().aiLevel||'normal';
 setMatchMenu(false);selected=modes[mode];geometry(selected.map);rawSnapshot=null;unacknowledged=[];renderPaddles=[];clear();disconnect();B.setPlaying(false);$('#resultModal').classList.remove('show');
 phase='loading';const ownEpoch=epoch;
 onlyBots=false;lastSnapshotAt=0;lastSignal=0;$('#net44').hidden=true;$('#queueHint44').hidden=true;
 gameScreen.classList.remove('teams44','room44');
 gameScreen.dataset.local=String(practice());
 $('#rinkMenu').setAttribute('aria-label',practice()?'Пауза':'Меню матча');
 $('#rinkClock').classList.remove('closing-clock');
 window.DaksiArena?.unlockAudio();
 try{if(practice())await B.ready;else{await window.LeuraOnline?.ready;if(!window.LeuraOnline?.getProfile())throw Error('Сетевой аккаунт недоступен. Открой статус подключения в лобби.');}
 }catch(e){phase='idle';notify(e.message);return;}
 if(ownEpoch!==epoch)return;
 practiceReceipt=crypto.randomUUID?.()||String(Date.now())+Math.random();matchID=resumeID||'';side='blue';lastView=null;lastTick=-1;inputSeq=0;resultSeen=false;connectAttempt=0;practiceElapsed=0;trail=[];frames.length=0;inputFrames.length=0;renderTimes.length=0;workTimes.length=0;packetGaps.length=0;rtt=null;window.DaksiArenaRenderer?.reset?.(ctx);
 renderPuck={x:W/2,y:H/2,vx:0,vy:0};renderLocal={x:W/2,y:H-330};renderRemote={x:W/2,y:330};
 set('scoreBlue','0');set('scoreRed','0');set('rinkHome','0');set('rinkAway','0');set('gameModeLabel',drill?'УПРАЖНЕНИЕ · БЕЗ RP':selected.label);set('matchTimer',selected.ranked?'03:00':'00:00');$('#matchTimer')?.classList.remove('closing-clock');
 set('hudLocalName',window.LeuraOnline?.getProfile()?.name||'ТЫ');set('matchFormat',drill?'УПРАЖНЕНИЕ':'ДО 5 ГОЛОВ');set('hudLocalDr',practice()?'ТРЕНИРОВКА':window.LeuraOnline.getProfile().rankLabel+' · '+(window.LeuraOnline.getProfile().rating??0)+' RP');set('opponentName',drill?'ТРЕНАЖЁР':practice()?(B.practiceLevel==='pro'?'DAKSI PRO':'DAKSI AI'):'Соперник');
 $('#pauseBtn').hidden=!practice();$('#matchSettingsBtn').hidden=false;$('#rematchBtn').hidden=true;$('#countdown').classList.remove('show');$('#goalCallout').classList.remove('show');
 phase='searching';window.LeuraSeason?.equipScene(practice());show('game');searching(practice()?'ПОДГОТОВКА АРЕНЫ':'ПОИСК СОПЕРНИКА',practice()?'До 5 голов · без рейтинга':'Подбираем соперника по рейтингу');
 connection(practice()?'Локальная игра':'Подключение…');manualClose=false;connect();
}
async function connect(){
 clearTimeout(reconnectTimer);const e=epoch;let ws;
 try{
  if(practice())ws=B.createSocket();
  else{const {ticket}=await window.LeuraOnline.request('/api/ws-ticket',{method:'POST',body:{mode:selected.mode,resume_match_id:matchID||undefined,room_code:roomCode||undefined}});if(e!==epoch||manualClose)return;ws=new WebSocket((()=>{const origin=new URL(window.LeuraApiOrigin||location.origin);return C.wsBase(origin.protocol,origin.host);})()+'/ws?ticket='+encodeURIComponent(ticket)+'&stream=3');}
 }catch(err){if(e!==epoch||manualClose)return;if(practice()){B.fail(err);return;}connection('Сервер недоступен');searching('ВОССТАНОВЛЕНИЕ СВЯЗИ',err.message);scheduleReconnect();return;}
 socket=ws;
 ws.onopen=()=>{if(socket!==ws||epoch!==e)return;connectAttempt=0;connection('Подключено');clearInterval(pingTimer);
  if(practice())return;
  networkClock.reset(true);rtt=null;
  const ping=()=>{if(ws.readyState===1)ws.send(JSON.stringify({type:'ping',sent_at:performance.now()}));};
  ping();
  pingTimer=setInterval(()=>{ping();if(matchID&&['playing','countdown'].includes(phase)&&lastSnapshotAt&&performance.now()-lastSnapshotAt>6000){connection('Нет ответа сервера');ws.close();}},2000);};
 const decodeSnapshot = practice() ? null : C.snapshotDecoder();
 const onPacket = packet => {
  if (socket !== ws || epoch !== e) return;
  try {
   const message = typeof packet === 'string' ? JSON.parse(packet) : packet;
   receive(decodeSnapshot ? decodeSnapshot(message) : message);
  }
  catch (err) { console.error('LEURA message:',err.message); connection('Ошибка данных матча'); }
 };
 if (practice()) ws.onpacket = onPacket;
 else ws.onmessage = event => onPacket(event.data);
 ws.onclose=event=>{if(socket!==ws||epoch!==e)return;stopInput();socket=null;clearInterval(pingTimer);if(!manualClose&&phase!=='ended'){
 if([4001,4009].includes(event.code)){phase='ended';endSearch();notify('Аккаунт подключён в другой вкладке.');leave(false);return;}
 if(!practice()){phase='reconnecting';searching('СВЯЗЬ ПРЕРВАНА','Возвращаемся в матч. На переподключение — 30 секунд.');connection('Переподключение…');scheduleReconnect();}
 }};
 ws.onerror=err=>{if(practice())B.fail(err);else connection('Соединение недоступно');};
}
function scheduleReconnect(){if(manualClose||hidden||practice())return;clearTimeout(reconnectTimer);reconnectTimer=setTimeout(connect,Math.min(5000,500*2**Math.min(connectAttempt++,4)));}
function receive(m){
 if(m.type==='reaction'){
  if(m.match_id===matchID&&!B.paused&&!hidden)window.LeuraEmotes?.receive(m.slot,m.icon);
  return;
 }
 if(m.type==='pong'){
  if(!practice()&&Number.isFinite(m.sent_at)){
   rtt=Math.max(0,Math.round(performance.now()-m.sent_at));
   networkClock.observeRtt(rtt);
  }
  return;
 }
 if(m.type==='error'){notify(m.message||m.error||'Сервер отклонил действие');if(!matchID||['session_replaced','match_not_found','match_ended','match_interrupted'].includes(m.code))leave(false);return;}
 if(m.type==='searching'){
  phase='searching';
  if(Number.isFinite(m.bot_after_ms))botAt=performance.now()+m.bot_after_ms;
  searching(selected.friendly?'ЖДЁМ ДРУЗЕЙ':selected.size===4?'СОБИРАЕМ КОМАНДЫ':'ПОИСК СОПЕРНИКА',selected.friendly?'Комната '+roomCode+' · '+(m.found||1)+' / '+(m.needed||selected.size)+' игроков':`Игроков ${m.found||1} / ${m.needed||selected.size} · ±${m.range||100} RP`);connection('В очереди');return;}
 if(m.type==='matched'){
  if(m.mode&&modes[m.mode]&&!practice()){selected=modes[m.mode];geometry(selected.map);}matchID=m.match_id;side=m.side;if(!practice())saveResume(matchID);if(requestedLeave&&socket?.readyState===1)socket.send(JSON.stringify({type:'leave'}));phase='countdown';inputSeq=0;lastTick=-1;pacer.reset();unacknowledged=[];networkClock.reset();motion.reset();resultSeen=false;
  set('hudOpponentKind',drill?'УПРАЖНЕНИЕ':practice()?'ТРЕНИРОВОЧНЫЙ ИИ':'СОПЕРНИК');set('gameModeLabel',drill?'УПРАЖНЕНИЕ · БЕЗ RP':selected.label);set('opponentName',drill?'ТРЕНАЖЁР':m.opponent|| (practice()?(B.practiceLevel==='pro'?'DAKSI PRO':'DAKSI AI'):'Соперник'));
  $('#rinkClock').classList.remove('closing-clock');$('#rinkClock').hidden=!!drill;
  $('#toast')?.classList.remove('show');
  window.LeuraShow?.begin(m,practice(),style()||{},drill);
  if(!drill)window.LeuraEmotes?.begin(m,icon=>{
   if(!['countdown','playing'].includes(phase)||B.paused||hidden||m.match_id!==matchID)return false;
   if(practice())return true;
   if(socket?.readyState!==1||socket.bufferedAmount>=4096)return false;
   socket.send(JSON.stringify({type:'reaction',match_id:matchID,icon}));
   return true;
  },practice());
  fitTeams();
  if(!m.reconnect&&!drill){window.LeuraCompetitive?.intro(m.players,side,practice(),selected.friendly||!selected.ranked,m.slot);window.LeuraShow?.introduce();
   if(!practice()&&!selected.ranked&&!selected.friendly)set('introMode',selected.label+' · БЕЗ RP');}
  $('#countdown').classList.add('show');set('countdown','ГОТОВ?');endSearch();connection(practice()?'Локальная игра':'Матч найден');return;
 }
 if(m.type==='disconnected'){showReconnecting(m.pause||{remaining_ms:(m.grace_seconds??30)*1000});return;}
 if(m.type==='reconnected'){if(m.resumed)notify('Все игроки на связи · продолжаем');return;}
 if(m.type==='snapshot'){
  if(m.match_id!==matchID&&matchID)return;if((m.tick??0)<lastTick)return;
  const arrival=performance.now();
  if(!practice() && phase==='playing' && m.phase==='playing' && lastSnapshotAt && lastTick<m.tick){
    packetGaps.push(arrival-lastSnapshotAt);if(packetGaps.length>180)packetGaps.shift();
  }
  matchID=m.match_id;lastTick=m.tick??0;inputSeq=Math.max(inputSeq,Number.isSafeInteger(m.input_ack)?m.input_ack:0);lastSnapshotAt=arrival;side=m.side||side;
  if(m.board&&(W!==m.board.width||H!==m.board.height||field.id!==m.map))geometry(m.map);
  if (!practice()) {
   onlyBots=!!m.bot_profiles && m.bot_count===m.size-1;
   motion.accept(m,lastSnapshotAt);
   if (m.phase === 'playing') networkClock.accept(lastTick, lastSnapshotAt);
   else networkClock.reset();
  }
  rawSnapshot=m;
  if (unacknowledged.length) unacknowledged = unacknowledged.filter(input => input.seq > m.input_ack);
  const previousPhase=phase,prev=lastView;lastView=C.toViewSnapshot(m,W,H);phase=lastView.phase;
  if(!prev||prev.localScore!==lastView.localScore||prev.remoteScore!==lastView.remoteScore){
   $('#rinkAway').style.setProperty('--points',lastView.remoteScore);
   $('#rinkHome').style.setProperty('--points',lastView.localScore);
  }
  set('rinkHome',lastView.localScore);set('rinkAway',lastView.remoteScore);set('scoreBlue',lastView.localScore);set('scoreRed',lastView.remoteScore);set('opponentName',drill?'ТРЕНАЖЁР':m.opponent||(practice()?(B.practiceLevel==='pro'?'DAKSI PRO':'DAKSI AI'):'Соперник'));
  if(practice()&&Number.isFinite(m.elapsed))practiceElapsed=m.elapsed;
  if(!practice()){
   const limited=selected.ranked&&Number.isFinite(m.remaining);
   set('matchTimer',time(limited?Math.ceil(m.remaining):m.elapsed||0));
   $('#matchTimer').classList.toggle('closing-clock',limited&&m.remaining<=20);
   $('#rinkClock').classList.toggle('closing-clock',limited&&m.remaining<=20);
  }
  set('rinkClock',practice()?time(practiceElapsed):$('#matchTimer').textContent);
  if(m.drill?.kind==='sniper'){
   if(prev?.drill&&prev.drill.attempts!==m.drill.attempts){
    stopInput();window.DaksiArena?.onGoal(m.drill.rounds.endsWith('1'),false);
   }
   window.LeuraPulse.targetHud(m.drill);
  }else if(m.drill){set('drillReadout',m.drill.kind==='power'?(m.drill.attempts?'Бросок '+m.drill.lastPower+'% · Лучший '+m.drill.bestPower+'%':m.drill.label):m.drill.label+' · '+m.drill.hits+' / '+m.drill.attempts);$('#drillReadout').hidden=false;}else if (!document.getElementById('drillReadout').hidden) document.getElementById('drillReadout').hidden=true;
  if(!practice()&&m.opponent_rank)set('hudOpponentKind',m.opponent_rank+' · '+(m.opponent_rating??0)+' RP');
  showActivity(m);
  if(phase==='playing'){if(previousPhase!=='playing'){$('#goalCallout').classList.remove('show');window.LeuraCompetitive?.hideIntro();endSearch();$('#countdown').classList.remove('show');}connection(practice()?'Локальная игра':rtt===null?'В сети':rtt+' мс RTT');}
  else if(phase==='countdown'){endSearch();$('#countdown').classList.toggle('show',gameScreen.dataset.layout!=='arcade'||lastView.localScore+lastView.remoteScore===0);const count=m.countdown_remaining??m.countdown;set('countdown',Number.isFinite(count)?(count>3?'':String(Math.max(1,Math.ceil(count)))):'ГОТОВ?');}
  else if(phase==='paused'&&!practice())showReconnecting(m.pause);
  if(prev?.matchID===lastView.matchID&&lastView.impactSeq>prev.impactSeq&&previousPhase==='playing'&&phase==='playing'&&!B.paused){
   if(m.contact==='save'&&!drill)window.DaksiArena?.crowd?.('save');
   window.DaksiArena?.onImpact?.(lastView.impactIntensity,m.contact,!!m.impact_slot&&m.impact_slot===m.slot);
  }
  if(!drill&&prev&&prev.matchID===lastView.matchID&&(prev.localScore!==lastView.localScore||prev.remoteScore!==lastView.remoteScore)){
   // The next serve starts from a new position. Keep the finger captured,
   // but discard the previous rally's drag origin and unsent movement.
   if(phase==='countdown'){
    pacer.clear();pointerAnchor=null;controlTarget=pendingInput=null;pendingInputAt=0;
    if(stickId!==null)stickTarget={...lastView.local};
   }
   const local=lastView.localScore>prev.localScore;window.LeuraPulse?.goal(lastView.localScore,lastView.remoteScore,local);window.DaksiArena?.onGoal(local);$('#goalCallout').dataset.scorer=local?'local':'remote';set('goalCallout',window.LeuraShow?.score(m,local,style()||{})||(local?'ГОЛ!':'ГОЛ СОПЕРНИКА'));$('#goalCallout').classList.add('show');if(local&&!window.DaksiArena?.reducedMotion())window.LeuraRegalia?.gleam($('#goalCallout'),style()?.crest);after(820,()=>$('#goalCallout').classList.remove('show'));
  }return;
 }
 if(m.type==='target-result'&&practice()&&drill==='drill-sniper'&&!resultSeen){
  phase='ended';resultSeen=true;B.setPlaying(false);stopInput();
  window.LeuraTelegramBridge?.setPlaying(false);
  window.LeuraPulse.targetResult(m,()=>start('practice',null,null,'drill-sniper'),()=>leave(false));
  return;
 }
 if(m.type==='result'){
  if(resultSeen)return;
  window.LeuraEmotes?.stop();
  $('#toast')?.classList.remove('show');
  const cause={afk:'10 секунд без движения',double_afk:'Обе стороны бездействовали',disconnect:'Истекло время на возврат',double_disconnect:'Обе стороны потеряли связь',leave:'Досрочный выход',forfeit:'Досрочный выход',timeout:'Время вышло'}[m.reason];
  window.LeuraChallenge.offer(m);$('#resultReason').hidden=!cause;set('resultReason',cause||'');
  $('#activityWarning').hidden=true;window.LeuraCompetitive?.hideIntro();resultSeen=true;requestedLeave=false;$('#leaveBtn').disabled=false;if(!practice())saveResume(null);phase='ended';endSearch();clearInterval(pingTimer);B.setPlaying(false);window.LeuraTelegramBridge?.setPlaying(false);stopInput();$('#countdown').classList.remove('show');
  const score=m.score?C.toViewSnapshot({side,puck:renderPuck,blue:renderLocal,red:renderRemote,score:m.score}).localScore:lastView?.localScore||0;
  const against=m.score?(side==='blue'?m.score.red:m.score.blue):lastView?.remoteScore||0;
  const winner=m.side||m.winner,draw=winner==='draw'||m.draw===true;
  const result={id:practice()?practiceReceipt:matchID,win:winner===side,draw,blue:score,red:against,delta:m.delta||0};
  rematchCode=m.return_code||m.rematch_code||null;
  $('#playAgainBtn').textContent=practice()?'Ещё тренировка':selected.friendly?'Найти соперника':'Ещё матч · '+(selected.size===4?'2 × 2':'1 × 1');
  $('#rematchBtn').textContent=m.return_code?'ВЕРНУТЬСЯ В ЛОББИ':'РЕВАНШ · БЕЗ RP';$('#rematchBtn').hidden=!rematchCode;
  if(practice()&&!drill)result.reward=window.DaksiArena?.recordResult(result);
  set('resultTitle',m.void?'МАТЧ АННУЛИРОВАН':draw?'НИЧЬЯ':result.win?'ПОБЕДА':'ПОРАЖЕНИЕ');set('finalBlue',score);set('finalRed',against);
  const rule=(window.LeuraRanks?.RULE_LABELS[m.record?.ratingRule]||'');
  set('drDelta',m.friendly?'Дружеский матч · без рейтинга и наград':m.void?'Рейтинг и баланс не изменились':practice()?'Тренировка без рейтинга':`${result.delta>=0?'+':''}${result.delta} RP · ${selected.ranked?(rule||'Рейтинговый матч'):'Без рейтинга'}`);
  window.LeuraClub?.result(practice()||m.void||m.friendly?null:m.record?.league);
  const rankResult=$('#resultRank');rankResult.classList.remove('progress52');rankResult.hidden=practice()||m.friendly||m.void||!m.record;
  if(!rankResult.hidden){const r=m.record;rankResult.replaceChildren();const strong=document.createElement('strong');strong.textContent=r.rankAfter;const line=document.createElement('span');line.textContent=`${r.ratingBefore} → ${r.ratingAfter} RP`;const detail=document.createElement('small');detail.textContent=(r.rankBefore!==r.rankAfter?'Новая стадия · ':'')+`+${r.reward} лэйров`;rankResult.append(strong,line,detail);}
  if(!practice()){const r=m.record;$('#arenaReward').textContent=r&&!m.void&&!m.friendly?`+${r.reward} лэйров`+(r.drop?' · КЕЙС «'+({club:'ИМПУЛЬС',neon:'НЕОН',elite:'ЭЛИТА'}[r.drop.box_id]||r.drop.box_id)+'» В КОЛЛЕКЦИИ':` · До гарантированного кейса: ${5-(r.dropProgress||0)} полных наградных матчей`):'';$('#resultCases').hidden=!r?.drop;}
  if(practice())window.DaksiArena?.onResult(result);else{document.dispatchEvent(new CustomEvent('leura:match-end',{detail:result}));}
  // Presentation-only event: all rewards, drops and ratings came from the verified result packet.
  document.dispatchEvent(new CustomEvent('leura:match-result',{detail:{
   matchId:result.id,win:result.win,draw:result.draw,scoreFor:score,scoreAgainst:against,
   mode:practice()?'practice':selected.mode,practice:practice(),void:!!m.void,friendly:!!m.friendly,
   record:m.record?{reward:m.record.reward,drop:m.record.drop,dropProgress:m.record.dropProgress,
    ratingBefore:m.record.ratingBefore,ratingAfter:m.record.ratingAfter}:null,
   localReward:practice()?result.reward?.reward||0:0
  }}));
  window.LeuraPulse?.review(result,m,side,selected,practice());
  window.LeuraShow?.podium(result,m,practice()||!!drill);
  const perf=$('#session53');
  perf.hidden=!window.LeuraPreferences.get().showMetrics||frames.length<15;
  if(!perf.hidden){
   const data=metrics(),ms=t=>Math.round(t)+' мс';
   const stats=[['Частота',Math.round(data.fps)+' FPS'],['Кадр P95',ms(data.frameP95)]];
   if(data.inputToRenderP95!==null)stats.push(['Ввод P95',ms(data.inputToRenderP95)]);
   if(!practice()&&Number.isFinite(data.rtt))stats.push(['Пинг',ms(data.rtt)]);
   const title=document.createElement('small');title.textContent='Последние '+data.samples+' кадров игры';
   const info=document.createElement('small');info.textContent='P95 — время, в которое уложились 95% замеров. Ввод измеряется от события до отрисовки.';
   perf.replaceChildren(title,...stats.map(([name,value])=>{
    const col=document.createElement('span'),b=document.createElement('b');
    b.textContent=value;col.append(name,b);return col;
   }),info);
  }
  let filmDelay=220;
  try{filmDelay=window.LeuraShow?.finish(m)||220;}catch(e){console.warn('Повтор недоступен',e.message);}
  after(filmDelay,()=>{$('#resultModal').classList.add('show');$('#playAgainBtn').focus({preventScroll:true});$('#resultModal .result-card').scrollTop=0;});connection('Матч завершён');
 }
}
function showActivity(m){
 const box=$('#activityWarning');const players=m.activity?.players||[];const warning=players.filter(p=>p.remaining_ms<=4000).sort((a,b)=>a.slot===m.slot?-1:b.slot===m.slot?1:a.remaining_ms-b.remaining_ms)[0];
 if(practice()||m.phase!=='playing'||!warning){if(!box.hidden)box.hidden=true;return;}
 const self=warning.slot===m.slot;const label=self?'ДВИГАЙ БИТОЙ':warning.side===side?'СОЮЗНИК СТОИТ':'СОПЕРНИК СТОИТ';
 const name=self?'':(m.players?.[warning.slot]?.name||'Игрок')+' · ';if(box.hidden)box.hidden=false;if(box.dataset.self!==String(self))box.dataset.self=String(self);
 const message=label+' · '+name+Math.max(1,Math.ceil(warning.remaining_ms/1000))+' с до технического поражения';if(box.textContent!==message)box.textContent=message;
}
function time(s){const n=Math.max(0,Math.floor(s));return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');}
function leave(forfeit=true){
 requestedLeave=false;$('#leaveBtn').disabled=false;
 if(!practice())saveResume(null);
 if(forfeit&&!practice()&&socket?.readyState===1)socket.send(JSON.stringify({type:'leave'}));
 clear();disconnect();B.setPlaying(false);phase='idle';$('#resultModal').classList.remove('show');$('#countdown').classList.remove('show');$('#goalCallout').classList.remove('show');endSearch();show('home');window.LeuraOnline?.refresh().catch(()=>{});
}
function requestLeave(){
 if(!practice()&&matchID&&phase!=='ended'){
  if(requestedLeave)return;
  if(!confirm(selected.ranked?'Выйти из матча? Команде засчитается техническое поражение. При раннем выходе на высоком ранге твой штраф до −9 RP.':'Выйти из матча? Команде засчитается техническое поражение.'))return;
  requestedLeave=true;$('#leaveBtn').disabled=true;stopInput();connection('Подтверждаем завершение…');
  if(socket?.readyState===1)socket.send(JSON.stringify({type:'leave'}));
  else{notify('Выход будет подтверждён после восстановления связи.');if(!hidden)connect();}
  after(8000,()=>{if(requestedLeave&&socket?.readyState===1)socket.close();});
  return;
 }
 leave();
}
document.addEventListener('leura:practice-paused',stopInput);
const stickPad=$('#stickPad'),stickKnob=stickPad.firstElementChild;
// Pointer gestures belong to the game, not browser page scrolling/zooming.
canvas.style.touchAction='none';stickPad.style.touchAction='none';
let stickId=null,stickAxis={x:0,y:0},stickTarget=null;
function resetStick(){
 const id=stickId;stickId=null;stickTarget=null;stickAxis={x:0,y:0};stickKnob.style.transform='';
 if(id!==null&&stickPad.hasPointerCapture(id))stickPad.releasePointerCapture(id);
}
function moveStick(e){
 if(e.pointerId!==stickId)return;
 const r=stickPad.getBoundingClientRect(),radius=r.width*.38;
 const x=(e.clientX-r.left-r.width/2)/radius,y=(e.clientY-r.top-r.height/2)/radius;
 const k=Math.max(1,Math.hypot(x,y));
 stickAxis={x:x/k,y:y/k};
 stickKnob.style.transform='translate('+stickAxis.x*radius+'px,'+stickAxis.y*radius+'px)';
}
stickPad.onpointerdown=e=>{
 if(stickId!==null||B.paused||phase!=='playing'||e.button!==0)return;
 stickId=e.pointerId;stickTarget={...renderLocal};stickPad.setPointerCapture(stickId);moveStick(e);
};
stickPad.onpointermove=moveStick;
for(const name of ['pointerup','pointercancel','lostpointercapture'])stickPad.addEventListener(name,e=>{if(e.pointerId===stickId)stopInput();});
function advanceStick(dt){
 if(stickId===null||B.paused||phase!=='playing'||Math.hypot(stickAxis.x,stickAxis.y)<.08)return;
 const origin=Camera.unrotate({x:0,y:0},W,H,rotation());
 const delta=Camera.unrotate(stickAxis,W,H,rotation());
 const speed=1900*window.LeuraPreferences.get().sensitivity*Math.min(dt,.035);
 stickTarget=C.dragTarget(stickTarget,renderLocal,(delta.x-origin.x)*speed,(delta.y-origin.y)*speed,W,H,window.LeuraPhysics.constants.malletRadius);
 controlTarget=pendingInput={...stickTarget};if(!pendingInputAt)pendingInputAt=performance.now();
}
let inputRect;
function pointer(e, flush=false){
 if(B.paused||!['playing','countdown'].includes(phase))return;
 if(!pointerAnchor||!inputRect)inputRect=canvas.getBoundingClientRect();
 const r=inputRect,prefs=window.LeuraPreferences.get();
 if(!r.width||!r.height)return;
 const direct=prefs.control==='direct',radius=window.LeuraPhysics.constants.malletRadius;
 const lift=direct&&e.pointerType==='touch'?Math.min(window.DaksiArena?.touchLift?.()??42,r.height*.14):0;
 const samples=e.getCoalescedEvents?.()||[];
 // Some WebViews report a final coordinate only on pointerup. Process the
 // event itself after the coalesced path, sending only its final target.
 for(const sample of [...samples,e]){
  const point=Camera.screenPoint({x:sample.clientX,y:sample.clientY},r,W,H,prefs.boardRotation,lift);
  if(!pointerAnchor){
   const start=direct?point:renderLocal;
   pointerAnchor={point,target:C.clampLocalTarget(start,W,H,radius)};
   controlTarget=pendingInput=pointerAnchor.target;
   continue;
  }
  const dx=(point.x-pointerAnchor.point.x)*prefs.sensitivity,dy=(point.y-pointerAnchor.point.y)*prefs.sensitivity;
  if(!dx&&!dy)continue;
  if(direct){
   // Discard overshoot at the rail for immediate reversal at custom sensitivity.
   const dest=prefs.sensitivity===1?point:{x:pointerAnchor.target.x+dx,y:pointerAnchor.target.y+dy};
   pointerAnchor.target=C.clampLocalTarget(dest,W,H,radius);
  }else{
   pointerAnchor.target=C.dragTarget(pointerAnchor.target,renderLocal,dx,dy,W,H,radius);
  }
  pointerAnchor.point=point;
  controlTarget=pendingInput=pointerAnchor.target;
 }
 if(pendingInput&&!pendingInputAt)pendingInputAt=performance.now();
 sendInput(performance.now(),flush);
 e.preventDefault();
}
function sendInput(now,flush=false){
 if(!pendingInput||!socket||socket.readyState!==1||!matchID)return;
 // Keep only the newest target when a congested connection is draining.
 if(hidden||B.paused||!['playing','countdown'].includes(phase))return;
 if(!practice()&&((!flush&&socket.bufferedAmount>=2048)||!pacer.ready(now,flush)))return;
 const world=C.toWorldPoint(side,pendingInput,W,H);socket.send(JSON.stringify({type:'input',protocol:1,match_id:matchID,seq:++inputSeq,x:world.x,y:world.y}));if (!practice()) {
  const tick = Math.max(lastTick, lastTick + Math.floor(estimatedAge(now)*120) - 1);
  unacknowledged.push({...world,seq:inputSeq,tick});
  if (unacknowledged.length > 32) unacknowledged.shift();
 }
 pendingInput=null;
}
canvas.addEventListener('pointerdown',e=>{if(window.LeuraPreferences.get().control==='stick'||activePointer!==null||e.button!==0||B.paused||!['playing','countdown'].includes(phase))return;activePointer=e.pointerId;try{canvas.setPointerCapture?.(e.pointerId);}catch{/* Some embedded WebViews do not support capture. */}pointer(e);});
canvas.addEventListener('pointermove',e=>{if(e.pointerId===activePointer)pointer(e);});
canvas.addEventListener('pointerup',e=>{if(e.pointerId===activePointer){pointer(e,true);stopInput();}});
// Keep drag control responsive when an embedded WebView loses pointer capture.
window.addEventListener('pointermove',e=>{if(e.pointerId===activePointer&&!canvas.contains(e.target))pointer(e);},{passive:false});
window.addEventListener('pointerup',e=>{if(e.pointerId===activePointer){pointer(e,true);stopInput();}});
window.addEventListener('pointercancel',e=>{if(e.pointerId===activePointer)stopInput();});
for(const type of ['pointercancel','lostpointercapture'])canvas.addEventListener(type,e=>{if(e.pointerId===activePointer)stopInput();});
window.addEventListener('blur',stopInput);
function visibility(isHidden){
 resetFrameWindow();
 if(hidden===isHidden)return;hidden=isHidden;last=performance.now();scheduleDraw();stopInput();if(practice()){if(hidden)B.setPaused(true);return;}
 if(!['idle','ended','loading'].includes(phase)){if(hidden){clearTimeout(reconnectTimer);socket?.close();}else if(!socket||socket.readyState>1){manualClose=false;connect();}}
}
document.addEventListener('visibilitychange',()=>visibility(document.hidden));
window.addEventListener('online',()=>{if(!practice()&&phase==='reconnecting')connect();});
window.addEventListener('offline',()=>{if(!practice()&&phase!=='idle'){connection('Нет сети');socket?.close();}});
window.addEventListener('pagehide',()=>{if(practice())B.setPaused(true);else socket?.close();});
// Telegram lifecycle events are normalized by the shared bridge; DOM visibility works in browsers.
function fitTeams(){
 const board=$('#boardWrap');
 if(!board.clientHeight)return;
 const css=getComputedStyle(gameScreen);
 const spare=gameScreen.clientHeight-parseFloat(css.paddingTop)-parseFloat(css.paddingBottom)-board.offsetHeight;
 gameScreen.classList.toggle('room44',spare>=136);
}
function resize(){inputRect=null;fitTeams();const r=canvas.getBoundingClientRect();if(!r.width)return;const pref=window.LeuraPreferences?.get().quality||'auto';const cap=pref==='performance'||adaptiveLow?1:pref==='quality'?2:1.5;const scale=Math.min(devicePixelRatio||1,cap,900/r.width);const width=Math.round(r.width*scale),height=Math.round(r.height*scale);if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}ctx.setTransform(...Camera.matrix(width,height,W,H,rotation()));window.LeuraCourts?.layout(field,rotation(),r);}
window.addEventListener('scroll',()=>{inputRect=null},{passive:true,capture:true});
window.visualViewport?.addEventListener('resize',()=>{inputRect=null});
const boardObserver=new ResizeObserver(resize);boardObserver.observe(canvas);boardObserver.observe($('#game'));window.addEventListener('leura:settings',()=>{resetFrameWindow();adaptiveLow=false;document.documentElement.classList.remove('adaptive-performance');stopInput();window.LeuraSeason?.equipScene(practice());boardLayout();drawKey='';});
function update(now){
 if(!lastView)return;
 let visible=lastView;
 if(!practice()&&phase==='playing'&&rawSnapshot){
   const age = estimatedAge(now);
   if(now-lastSnapshotAt>340) connection('Ждём обновление матча…');
   let inputs = unacknowledged;
   if (pendingInput) {
    const tick = lastTick + Math.max(0, Math.floor(age*120)-1);
    inputs = inputs.concat({...C.toWorldPoint(side,pendingInput,W,H),tick});
   }
   const intent=inputs.at(-1)||(controlTarget&&C.toWorldPoint(side,controlTarget,W,H));
   visible=C.toViewSnapshot(motion.sample(predictor.sample(rawSnapshot,age,inputs),now,intent),W,H);
 }
 renderPuck={...visible.puck};renderLocal={...visible.local};renderRemote={...visible.remote};renderPaddles=visible.paddles||[];
}

function style(){
 const online=window.LeuraOnline;
 if(!practice())return online?.getStyle?.();
 const look=window.DaksiArena?.getPracticeStyle?.()||window.DaksiArena?.getStyle();
 const custom=window.LeuraPersonal?.practice(look)||look;
 return {...custom,flair:window.LeuraArmor?.equipped()||custom?.flair};
}
let last=performance.now(), frameHandle=null;
function scheduleDraw() {
 const visible = $('#game').classList.contains('active') && !document.hidden && !hidden;
 if (!visible && frameHandle !== null) {
  cancelAnimationFrame(frameHandle);
  frameHandle = null;
 } else if (visible && frameHandle === null) {
  last = performance.now();
  frameHandle = requestAnimationFrame(loop);
 }
}
function loop(now){
 frameHandle = null;
 const elapsed=Math.max(0,(now-last)/1000);last=now;
 if($('#game').classList.contains('active')&&!document.hidden){
  if(phase==='playing'&&!B.paused){activeFrameMs+=elapsed*1000;activeFrameCount++;frames.push(elapsed*1000);if(frames.length>600)frames.shift();if(practice()){set('matchTimer',time(practiceElapsed));}}
  const workStart=performance.now();
  // A frame timestamp can predate a recent touch or network packet.
  advanceStick(elapsed);sendInput(workStart);if(practice())B.advanceFrame(now);update(practice()?now:workStart);
  refreshNetwork(now);
  const renderStart=performance.now();
  const preferences=window.LeuraPreferences.get();
  const court=gameScreen.dataset.court;
  const nextKey=B.paused?[canvas.width,canvas.height,preferences.boardRotation,lastView?.tick,phase,court,preferences.highContrast,preferences.tableLight,document.documentElement.dataset.theme].join(':'):'';
  const cosmetics=style();
  if(!B.paused||nextKey!==drawKey)window.DaksiArenaRenderer.draw(ctx,{W,H,field,court,practiceGuide:practice()&&$('#guide43').checked,goals:(lastView?.localScore||0)+(lastView?.remoteScore||0),arcade:gameScreen.dataset.layout==='arcade',highContrast:preferences.highContrast,rotation:rotation(),tableLight:preferences.tableLight==='theme'?(document.documentElement.dataset.theme==='black'?'night':'day'):preferences.tableLight,paddles:renderPaddles,local:renderLocal,remote:renderRemote,puck:renderPuck,puckId:practice()?cosmetics?.puckId:rawSnapshot?.puck_skin,stickers:practice()?cosmetics?.stickers:rawSnapshot?.players?.[rawSnapshot.puck_owner]?.stickers,finish:practice()?cosmetics?.finish:rawSnapshot?.players?.[rawSnapshot.puck_owner]?.finish,ultra:preferences.quality==='quality',contact:rawSnapshot?.contact,players:rawSnapshot?.players,style:cosmetics,stillScene:window.DaksiArena?.reducedMotion()||preferences.quietCourt,reduced:window.DaksiArena?.reducedMotion()||adaptiveLow||preferences.quality==='performance',drill:lastView?.drill,now,phase,paused:B.paused,matchID:matchID||lastView?.matchID||practiceReceipt,impact:lastView?.impact,impactSeq:lastView?.impactSeq,impactIntensity:lastView?.impactIntensity,target:controlTarget,pointerActive:activePointer!==null});
  drawKey=nextKey;
  if(phase==='playing'&&!B.paused){renderTimes.push(performance.now()-renderStart);if(renderTimes.length>600)renderTimes.shift();workTimes.push(performance.now()-workStart);if(workTimes.length>600)workTimes.shift();}
  if(pendingInputAt){inputFrames.push(Math.max(0,performance.now()-pendingInputAt));if(inputFrames.length>300)inputFrames.shift();pendingInputAt=0;}
  if(now-metricAt>1000){metricAt=now;const m=metrics();slowWindows=activeFrameMs>=700&&activeFrameCount>0&&activeFrameMs/activeFrameCount>28?slowWindows+1:0;
   activeFrameCount=0;activeFrameMs=0;
   if(!adaptiveLow&&preferences.quality==='auto'&&((m.samples>=90&&m.frameWorkP95>8)||slowWindows>=2)){adaptiveLow=true;document.documentElement.classList.add('adaptive-performance');resize();}
   set('perfReadout',m.samples?`${Math.round(m.fps)} FPS · отрисовка ${m.renderP95?.toFixed(1)||'—'} мс · кадр P95 ${m.frameP95.toFixed(1)} мс · ввод→кадр ${m.inputToRenderP95===null?'—':m.inputToRenderP95.toFixed(1)} мс${!practice()&&m.packetGapP95!==null?' · пакеты P95 '+Math.round(m.packetGapP95)+' мс':''}`:'Измеряем частоту кадров…');
  }
 }
 if ($('#game').classList.contains('active') && !document.hidden && !hidden) frameHandle=requestAnimationFrame(loop);
}
// Compact instrumentation is visible, exportable as evidence, and never implies hardware touch latency.
const dr=document.createElement('div');dr.id='drillReadout';dr.hidden=true;$('#boardWrap').append(dr);
const hud=$('.score-stack');if(!$('#matchTimer')){const timer=document.createElement('span');timer.id='matchTimer';timer.className='match-clock';timer.textContent='00:00';hud.append(timer);}
if(!$('#connectionLabel')&&!$('#matchConnection')){const label=document.createElement('span');label.id='connectionLabel';label.className='connection-label';hud.append(label);}
if(!$('#perfReadout')){const el=document.createElement('div');el.id='perfReadout';el.className='performance-line';el.title='Ввод→кадр: от обработчика события до отрисовки, без аппаратной задержки и сетевого подтверждения.';$('#game').append(el);}
$('#rematchBtn').onclick=async()=>{if(!rematchCode)return;const b=$('#rematchBtn');b.disabled=true;try{const code=rematchCode;if(code.length===5)leave(false);await window.LeuraSocial.join(code);}catch(e){notify(e.message);}finally{b.disabled=false;}};
for(const b of document.querySelectorAll('[data-drill]'))b.onclick=()=>start('practice',null,null,'drill-'+b.dataset.drill);
$('#quickMatchBtn').onclick=()=>start(selectedArena);
const modePicker = $('#clubModePicker');
for (const button of document.querySelectorAll('[data-arena-mode]')) {
  button.onclick = () => {
    selectedArena = button.dataset.arenaMode;
    try{localStorage.setItem('leura.lastArena',selectedArena)}catch{}
    const mode = modes[selectedArena];
    for (const card of modePicker.querySelectorAll('[data-arena-mode]')) {
      card.classList.toggle('selected', card === button);
      card.setAttribute('aria-pressed', String(card === button));
    }
    $('#chosenModeName').textContent = mode.tag.replace('БЕЗ RP','Без рейтинга');
    const field = document.querySelector('.tour-field');
    if (field) {
      field.dataset.mode = selectedArena;
      field.querySelector('use').setAttribute('href',mode.ranked?'#i-rank':selectedArena.startsWith('ricochet')?'#i-bolt':'#i-arena');
    }
    $('#clubModeTitle').textContent = mode.name;
    $('#clubPickerValue').textContent = mode.name;
    $('#quickMatchBtn small').textContent = mode.ranked ? 'До +8 RP за победу' : 'Без изменения рейтинга';
    $('#chosenMap').textContent = window.LeuraModes.maps[mode.map].name;
    $('#modeRules').textContent = mode.description;
    $('.poster-rule').textContent = mode.ranked ? 'До 5 голов · 3 минуты' : 'До 5 голов';
    $('.club-feature').classList.toggle('long-mode', mode.name.length > 9);

  };
}
try{
 const last=localStorage.getItem('leura.lastArena');
 const saved=[...modePicker.querySelectorAll('[data-arena-mode]')].find(el=>el.dataset.arenaMode===last);
 if(saved)saved.onclick();
}catch{}
$('#botMatchBtn').onclick=()=>start('practice');$('#leaveBtn').onclick=requestLeave;$('#homeBtn').onclick=()=>leave(false);$('#playAgainBtn').onclick=()=>start(practice()?'practice':selected.friendly?(selected.size===4?'casual_duo':'casual'):selected.mode);
window.LeuraGame={start,requestLeave,setVisibility:visibility,getDiagnostics:()=>({version:'0.54.1',mode:selected.mode,rotation:rotation(),phase,paused:B.paused,side,matchID,metrics:metrics(),snapshot:lastView?JSON.parse(JSON.stringify(lastView)):null}),get mode(){return selected.mode;},get phase(){return phase;}};
document.addEventListener('keydown',event=>{if(!$('#resultModal').classList.contains('show')||$('#shotRoom')?.open||$('#clipDialog')?.open)return;if(event.key==='Escape'){event.preventDefault();leave(false);}if(event.key==='Tab'){const order=[...document.querySelectorAll('#resultModal button:enabled')].filter(el=>el.getClientRects().length),first=order[0],last=order.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}});
$('#resultCases').onclick=()=>{leave(false);document.querySelector('[data-open-section=cases]')?.click();};
scheduleDraw();
try{const saved=JSON.parse(sessionStorage.getItem('leura.activeMatch')||'null');if(saved?.id){await window.LeuraOnline?.ready;const account=window.LeuraOnline?.getProfile();if(account&&saved.user===account.id)start(modes[saved.mode]?saved.mode:'ranked',saved.id);else if(account)saveResume(null);}}catch{}
})();
