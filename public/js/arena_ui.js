
/* LEURA interface. Cosmetic credits are local practice data, never paid Stars. */
window.LeuraArenaReady=(async()=>{
'use strict';
await window.LeuraTelegramReady;
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
let storage;try{storage=localStorage}catch{}const economy=window.DaksiArenaEconomy.create(storage,{freeCosmetics:true}),bridge=window.DaksiArenaTelegram.init(window);
let shopRequest=0,localStyle={},paidStyle=null,filter='all',view='lobby',audio=null,toastTimer,restoreFocus=null;
let practiceSource='account';try{if(storage?.getItem('leura.practice-equipment-source')==='local')practiceSource='local';}catch{}
function setPracticeSource(value){practiceSource=value;try{storage?.setItem('leura.practice-equipment-source',value)}catch{}}
window.addEventListener('leura:equipped-account',()=>setPracticeSource('account'));
let settings={sound:true,crowd:true,reactions:true,haptic:true,motion:!matchMedia('(prefers-reduced-motion: reduce)').matches,touchLift:42};
try{const old=JSON.parse(storage?.getItem('leura.settings')||'null');for(const k of ['sound','haptic','motion','crowd','reactions'])if(typeof old?.[k]==='boolean')settings[k]=old[k];if([0,24,42,60].includes(old?.touchLift))settings.touchLift=old.touchLift}catch{}
window.LeuraTelegramBridge=bridge;
bridge.onVisibility?.(active=>window.LeuraGame?.setVisibility(!active));
function restoreBack(){if(window.LeuraPuckArt?.isOpen())return bridge.setBack(window.LeuraPuckArt.close);if(view==="lobby"&&window.LeuraSocial?.expanded())return bridge.setBack(window.LeuraSocial.minimize);if($('#game').classList.contains('active'))bridge.setBack(()=>{if(window.LeuraGame?.phase==='ended')window.LeuraGame.requestLeave();else if(window.LeuraGame?.mode!=='practice')window.LeuraGame.requestLeave();else{window.DaksiBrowser?.setPaused(true);toast('Матч на паузе. «В меню» завершит тренировку.')}});else bridge.setBack(window.LeuraOnline?.caseBackAction?.()||(view==='lobby'?null:()=>navigate('lobby')));}
function accountShell(){return Boolean(window.Telegram?.WebApp?.initData);}
function resolveView(next,element){return next==='shop'&&accountShell()&&element?.matches('.nav-link,.wallet-button,.collection-teaser')?'online':next;}
function renderWallet(){document.body.classList.toggle('telegram-shell',accountShell());const wallet=$('.wallet-button');if(!wallet)return;wallet.dataset.walletKind=accountShell()?'account':'practice';wallet.dataset.label=accountShell()?'АКК.':'ТРЕН.';wallet.setAttribute('aria-label',accountShell()?'Баланс аккаунта и магазин':'Тренировочный баланс и магазин');if(accountShell())$('#balanceValue').textContent=window.LeuraOnline?.getProfile()?number(window.LeuraOnline.getProfile().balance):'—';}
window.addEventListener('leura:account',renderWallet);
const catalog=economy.getCatalog().filter(item=>item.type!=='surround'),types={puck:'ШАЙБА',paddle:'БИТА',trail:'СЛЕД',arena:'АРЕНА'};
const number=n=>new Intl.NumberFormat('ru-RU').format(n);
function toast(text){const e=$('#toast');e.textContent=text;e.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>e.classList.remove('show'),2600)}
function volume(){
 return settings.sound&&audio&&!document.hidden ? (window.LeuraPreferences?.get()?.volume??.7) : 0;
}
function tone(f=520,length=.07){
 const level=volume();
 if(!level)return;
 try{
  const osc=audio.createOscillator(),gain=audio.createGain(),now=audio.currentTime;
  osc.frequency.value=f;
  gain.gain.setValueAtTime(.06*level,now);
  gain.gain.exponentialRampToValueAtTime(.0001,now+length);
  osc.connect(gain);gain.connect(audio.destination);osc.start();osc.stop(now+length);
 }catch{}
}
// Each surface has a low body resonance, a brighter overtone and a short
// band of contact noise. Build once per context, never synthesize per frame.
const strikes={
 wall:[315,1130,.016,.011,.22],
 bumper:[540,1490,.033,.021,.19],
 post:[1160,3060,.053,.085,.23],
 paddle:[235,930,.023,.013,.32],
 slam:[138,720,.039,.018,.48],
 save:[190,1540,.032,.046,.33]
};
const samples=new Map();
function makeSample(kind){
 const [body,edge,lowDecay,highDecay,click]=strikes[kind],rate=audio.sampleRate;
 const buffer=audio.createBuffer(1,Math.ceil(rate*5*Math.max(lowDecay,highDecay)),rate);
 const a=buffer.getChannelData(0);
 let seed=81237,previous=0;
 for(let i=0;i<a.length;i++){
  const t=i/rate,phase=t*2*Math.PI;
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  const noise=seed/2147483648-1;
  const attack=(noise-previous)*click*Math.exp(-t/.0035);
  previous=noise;
  const bodyWave=.46*Math.sin(body*phase+.86*(1-Math.exp(-t/.003)))*Math.exp(-t/lowDecay);
  const ring=.26*Math.sin(edge*phase)*Math.exp(-t/highDecay);
  a[i]=Math.min(1,t*2600,(a.length-i)/120)*(.58*attack+bodyWave+ring);
 }
 return buffer;
}
function playStrike(kind,power,level){
 const src=audio.createBufferSource(),gain=audio.createGain();
 if(!samples.has(kind))samples.set(kind,makeSample(kind));
 src.buffer=samples.get(kind);
 src.playbackRate.value=.93+.14*power;
 gain.gain.value=(.18+.54*power)*level;
 src.connect(gain);gain.connect(audio.destination);src.start();
}
let lastImpactSound=-Infinity,lastImpactHaptic=-Infinity;
function impactSound(intensity,contact,own){
 if(document.hidden||!Number.isFinite(intensity)||intensity<.075)return;
 const now=performance.now(),power=Math.min(1,intensity),save=contact==='save';
 const hard=contact==='paddle'&&power>=.55;
 if(settings.haptic&&own&&(save||hard)&&now-lastImpactHaptic>=420){
  lastImpactHaptic=now;bridge.haptic(save?'medium':'light');
 }
 const level=volume();
 if(!level||now-lastImpactSound<(save||hard?24:60))return;
 lastImpactSound=now;
 const kind=hard?'slam':Object.hasOwn(strikes,contact)?contact:'wall';
 try{playStrike(kind,power,level);}catch{tone(220+power*120,.04);}
}
// A short stadium response, made from filtered noise and scattered handclaps.
// No downloads or loops. Reuse the same mono sample for near misses and goals.
let stands=null,cheer=null;
function bakeCrowd(){
 const rate=24000,b=audio.createBuffer(1,rate*2,rate),out=b.getChannelData(0);
 let seed=76210,slow=0,mid=0;
 const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 for(let i=0;i<out.length;i++){
  const t=i/rate,x=rand()*2-1;
  slow+=.044*(x-slow);mid+=.26*(x-mid);
  const wave=.68+.12*Math.sin(10*t)+.06*Math.sin(31*t);
  out[i]=(mid-slow)*wave*Math.min(1,t*5)*Math.max(0,1-t*.5);
 }
 for(let n=0;n<124;n++){
  const at=Math.floor(rate*(.12+rand()*1.7)),gain=(.14+rand()*.32)*(1-at/out.length);
  let sample=0;
  for(let j=0;j<600;j++){
   sample=.55*sample+(rand()-.5);
   out[at+j]+=sample*gain*(1-j/600)**4;
  }
 }
 return b;
}
function hush(){
 if(cheer){try{cheer.stop()}catch{}cheer=null;}
}
function crowd(event){
 const level=volume();
 if(!level||!settings.crowd)return;
 try{
  if(event==='save'&&cheer)return;
  hush();
  const src=audio.createBufferSource(),gain=audio.createGain(),now=audio.currentTime;
  const length=event==='save'?.61:event==='win'?1.96:1.28;
  src.buffer=stands||(stands=bakeCrowd());
  src.playbackRate.value=event==='save'?1.22:event==='win'?1:.94;
  const strength=level*(event==='save'?.16:event==='win'?.34:.27);
  gain.gain.setValueAtTime(strength,now);
  gain.gain.setValueAtTime(strength,now+length*.43);
  gain.gain.linearRampToValueAtTime(0,now+length);
  src.connect(gain);gain.connect(audio.destination);
  cheer=src;src.onended=()=>{if(cheer===src)cheer=null};
  src.start();src.stop(now+length);
 }catch{hush();}
}
bridge.onVisibility?.(active=>{if(!active)hush()});
document.addEventListener('leura:settings',()=>{if(!volume()||!settings.crowd)hush()});
function goalSound(local){
 const level=volume();
 if(!level)return;
 try{
  playStrike(local?'slam':'wall',.72,level);
  const notes=local?[392,587.33,783.99]:[293.66,220];
  notes.forEach((f,i)=>{
   const osc=audio.createOscillator(),gain=audio.createGain(),start=audio.currentTime+.042+i*.056;
   osc.type='triangle';osc.frequency.value=f;
   gain.gain.setValueAtTime(0,start);
   gain.gain.linearRampToValueAtTime(.13*level,start+.009);
   gain.gain.exponentialRampToValueAtTime(.0001,start+.31);
   osc.connect(gain);gain.connect(audio.destination);osc.start(start);osc.stop(start+.32);
  });
 }catch{tone(local?880:220,.17);}
}
function unlockAudio(){
 if(!settings.sound)return;
 try{
  if(!audio||audio.state==='closed'){
   audio=new (window.AudioContext||window.webkitAudioContext)();
   samples.clear();stands=null;
   const warm=()=>{try{for(const kind of Object.keys(strikes))if(!samples.has(kind))samples.set(kind,makeSample(kind));if(settings.crowd&&volume()&&!stands)stands=bakeCrowd();}catch{}};
   if(window.requestIdleCallback)window.requestIdleCallback(warm,{timeout:800});else setTimeout(warm,40);
  }
  if(audio.state!=='running')audio.resume().catch(()=>{});
 }catch{}
}
function feedback(){tone();if(settings.haptic)bridge.haptic('light')}
const itemArt = window.LeuraStudio.itemArt;
for(const el of [$('#practiceFind'),$('#practiceGrade')])el.oninput=()=>render();
function card(item,state){const owned=state.inventory.includes(item.id),equipped=state.equipped[item.type]===item.id;return `<article data-gear-type="${item.type}" data-rarity="${item.rarity}" class="shop-card ${equipped?'is-equipped':''}" style="--item-color:${item.color}">${itemArt(item,owned&&item.type==='puck'?'practice':'base')}<div class="item-meta"><span class="item-type">${types[item.type]}</span><span class="item-rarity">${item.rarity}</span></div><h3 class="item-name">${item.name}</h3><p class="item-description">${item.description}</p><div class="item-bottom"><span class="item-price">${owned?'В коллекции':item.price===0?'Бесплатно':'◈ '+number(item.price)}</span><button class="item-buy" data-item="${item.id}" ${equipped?'disabled':''}>${equipped?'Надето ✓':owned?'Надеть':item.price===0?'Забрать бесплатно':'Купить ↗'}</button>${owned&&item.type==='puck'?'<button type="button" class="customize45" data-edit-puck="practice" data-puck-id="'+item.id+'">Украсить</button>':''}</div></article>`}
function render(){const s=economy.getState();$$('[data-balance]').forEach(e=>e.textContent=number(s.balance));if($('#balanceValue'))$('#balanceValue').textContent=number(s.balance);
 if(view==='shop'){
 const query=$('#practiceFind').value.trim().toLowerCase(),grade=$('#practiceGrade').value;
 const items=catalog.filter(i=>(filter==='all'||i.type===filter||(filter==='glass'&&i.glass))&&(!grade||grade===i.rarity)&&(!query||(i.name+' '+i.description).toLowerCase().includes(query)));window.LeuraPersonal?.sort?.(items);$('#shopGrid').innerHTML=items.map(i=>card(i,s)).join('')||'<div class="empty-state">В этой категории пока нет предметов.</div>';window.LeuraHub.paginate($('#shopGrid'),[filter,grade,query,window.LeuraPersonal?.colorKey?.()]);window.LeuraStudio.renderShowcase($('#practiceShowcase'),items,{owned:s.inventory,equipped:s.equipped});}
 if(view==='collection')$('#collectionGrid').innerHTML=catalog.filter(i=>s.inventory.includes(i.id)).map(i=>card(i,s)).join('');
 renderWallet();const stats=s.stats;
 if(view==='profile')$('#profileStats').innerHTML=[['Уровень',stats.level],['Матчи',stats.matches],['Победы',stats.wins],['Побед, %',stats.matches?Math.round(stats.wins/stats.matches*100):'—'],['Забито',stats.goalsFor],['Опыт',number(stats.xp)+' XP']].map(([label,value])=>`<div class="stat-cell"><small>${label}</small><strong>${value}</strong></div>`).join('');
 if(view==='profile'){const h=$('#matchHistory');h.replaceChildren();if(!s.history.length){h.innerHTML='<div class="empty-history"><span>01 / ТВОЙ ПЕРВЫЙ МАТЧ</span><h3>Здесь начинается история.</h3><p>Сыграй против ИИ — сохраним счёт и начислим тренировочные лэйры.</p><button class="text-link" data-view="lobby">На арену ↗</button></div>'}else for(const m of s.history){const row=document.createElement('div');row.className='history-row';const stamp=new Date(m.at);row.innerHTML=`<span class="history-outcome ${m.won?'win':''}">${m.won?'ПОБЕДА':'ПОРАЖЕНИЕ'}</span><b>${m.scoreFor} : ${m.scoreAgainst}</b><span>DAKSI AI</span><strong>+${m.reward} ◈</strong><small>${Number.isNaN(stamp.valueOf())?'':stamp.toLocaleDateString('ru-RU')}</small>`;h.append(row)}}
 $$('[data-level]').forEach(e=>e.textContent=String(stats.level));$$('[data-wins]').forEach(e=>e.textContent=String(stats.wins));$$('[data-matches]').forEach(e=>e.textContent=String(stats.matches));
 const equipped=s.equipped;localStyle=Object.fromEntries(Object.entries(equipped).map(([type,id])=>[type,catalog.find(i=>i.id===id)?.color||'#cbff5f']));window.refreshKit?.();localStyle.puckId=equipped.puck;localStyle.finish=window.LeuraPuckArt?.localFinish(equipped.puck);localStyle.stickers=window.LeuraPuckArt?.local(equipped.puck);localStyle.arenaId=equipped.arena;localStyle.paddleId=equipped.paddle;localStyle.trailId=equipped.trail;localStyle.surroundId='surround-club';
  // Retired scene designs remain in old saves; continue applying active paddle appearance.
  const style=getStyle();document.documentElement.style.setProperty('--equipped-paddle',style.paddle);
 if(!s.persistence&&!window.__leuraStorageNotice){window.__leuraStorageNotice=true;toast(s.recovery?'Старое сохранение несовместимо или повреждено. Оно сохранено без изменений.':'Сохранение недоступно: прогресс останется только до закрытия страницы.');}
 document.dispatchEvent(new Event('leura:practice-update'));
}
function navigate(next){if(!['lobby','shop','collection','profile','rating','online','admin'].includes(next))return;view=next;if(next==='shop')paidShop();for(const name of ['lobby','shop','collection','profile','rating','online','admin']){const node=$('#arena'+name[0].toUpperCase()+name.slice(1));if(node)node.hidden=name!==view}$$('[data-view]').forEach(e=>{const current=e.dataset.view===(view==='online'&&e.closest('.arena-nav')?'shop':view);e.classList.toggle('selected',current);e.classList.toggle('active',current);e.setAttribute('aria-current',current?'page':'false')});window.LeuraClubhouse?.markNav();restoreBack();render();$('.arena-content')?.scrollTo({top:0,behavior:'instant'});window.scrollTo({top:0,behavior:'instant'});const target=$('#arena'+next[0].toUpperCase()+next.slice(1)+' h1');if(target){target.tabIndex=-1;target.focus({preventScroll:true})}}
const dialog=document.createElement('div');dialog.className='arena-dialog';dialog.hidden=true;dialog.innerHTML='<div class="purchase-dialog" role="dialog" aria-modal="true" aria-labelledby="purchaseTitle"><span class="eyebrow">LEURA / COLLECTION</span><div id="purchaseArt"></div><h2 id="purchaseTitle"></h2><p id="purchaseCopy"></p><button id="purchaseConfirm" class="lime-button">Подтвердить</button><button id="purchaseCancel" class="dialog-cancel">Отмена</button></div>';document.body.append(dialog);
let pendingItem=null;
function closeDialog(){dialog.hidden=true;pendingItem=null;restoreFocus?.focus();restoreFocus=null;restoreBack()}
$('#purchaseCancel').onclick=closeDialog;dialog.addEventListener('click',e=>{if(e.target===dialog)closeDialog()});
$('#purchaseConfirm').onclick=()=>{if(!pendingItem)return;const r=economy.purchase(pendingItem.id);closeDialog();if(r.ok){render();feedback();toast('Предмет в коллекции. Нажми «Надеть», чтобы выбрать его.')}else toast(r.error)};
function selectItem(id){const item=catalog.find(i=>i.id===id);if(!item)return;const s=economy.getState();if(s.inventory.includes(id)){const r=economy.equip(id);if(r.ok){paidStyle=null;setPracticeSource('local');render();feedback();toast(item.name+' — надето для тренировок')}else toast(r.error);return}restoreFocus=document.activeElement;pendingItem=item;$('#purchaseTitle').textContent=item.name;$('#purchaseArt').innerHTML=itemArt(item);$('#purchaseCopy').textContent=`${number(item.price)} тренировочных лэйров. Баланс: ${number(s.balance)}. Покупка добавляет оформление в твою коллекцию на этом устройстве. Характеристики биты не меняются.`;$('#purchaseConfirm').disabled=s.balance<item.price;$('#purchaseConfirm').textContent=s.balance<item.price?'Недостаточно лэйров':item.price===0?'Забрать бесплатно':'Купить за '+number(item.price)+' ◈';dialog.hidden=false;$('#purchaseCancel').focus();bridge.setBack(closeDialog)}
function applySettings(){if(!settings.sound||!settings.crowd)hush();document.documentElement.classList.toggle('reduce-motion',!settings.motion);for(const [id,key] of [['soundToggle','sound'],['motionToggle','motion'],['hapticToggle','haptic'],['crowdToggle','crowd'],['reactionToggle','reactions']]){const el=$('#'+id);if(el){el.checked=settings[key];el.setAttribute('aria-checked',String(settings[key]))}}if($('#touchLift'))$('#touchLift').value=String(settings.touchLift);try{storage?.setItem('leura.settings',JSON.stringify(settings))}catch{}}
function closeSettings(){const el=$('#settingsModal');if(el)el.hidden=true;restoreFocus?.focus();restoreFocus=null;restoreBack()}
document.addEventListener('click',e=>{const el=e.target.closest('button,[data-view]');if(!el)return;if(el.tagName==='A')e.preventDefault();unlockAudio();if(el.dataset.view){feedback();navigate(resolveView(el.dataset.view,el))}if(el.dataset.shopFilter){filter=el.dataset.shopFilter;$$('[data-shop-filter]').forEach(b=>{b.classList.toggle('selected',b===el);b.classList.toggle('active',b===el);b.setAttribute('aria-pressed',String(b===el))});render()}if(el.dataset.item)selectItem(el.dataset.item);if(el.dataset.action==='settings'){if(window.DaksiBrowser?.active)window.DaksiBrowser.setPaused(true);restoreFocus=el;$('#settingsModal').hidden=false;$('#settingsModal .settings-card').scrollTop=0;$('#settingsTitle')?.focus({preventScroll:true});bridge.setBack(closeSettings)}if(el.dataset.action==='close-settings')closeSettings();if(el.dataset.action==='shop-info')toast('600 лэйров на старте. +80 за победу, +30 за поражение. Первые 20 матчей в день.');});
for(const [id,key] of [['soundToggle','sound'],['motionToggle','motion'],['hapticToggle','haptic'],['crowdToggle','crowd'],['reactionToggle','reactions']])$('#'+id)?.addEventListener('change',e=>{settings[key]=e.target.checked;applySettings();unlockAudio()});
$('#touchLift')?.addEventListener('change',e=>{const value=Number(e.target.value);if([0,24,42,60].includes(value)){settings.touchLift=value;applySettings();}});
document.addEventListener('keydown',e=>{const modal=!dialog.hidden?dialog:$('#settingsModal')&&!$('#settingsModal').hidden?$('#settingsModal'):null;if(!modal)return;if(e.key==='Escape'){if(modal===dialog)closeDialog();else closeSettings();e.stopImmediatePropagation()}if(e.key==='Tab'){const list=[...modal.querySelectorAll('summary, button:not(:disabled), input:not(:disabled):not([hidden]), select:not(:disabled), [tabindex="0"]')].filter(node=>node.getClientRects().length);if(!list.length)return;const first=list[0],last=list.at(-1);if(e.shiftKey&&document.activeElement===first){last.focus();e.preventDefault()}else if(!e.shiftKey&&document.activeElement===last){first.focus();e.preventDefault()}}},true);
function getStyle(){return paidStyle?{...localStyle,...paidStyle}:localStyle}
function getPracticeStyle(){const online=window.LeuraOnline;return practiceSource==='account'&&accountShell()&&online?.getProfile()?online.getStyle():getStyle();}
function equipPracticeSet(gear){
 if(!gear||typeof gear!=='object'||Array.isArray(gear))return {ok:false,error:'Неправильный комплект.'};
 const owned=economy.getState().inventory,changes=Object.entries(gear);
 if(!changes.length||changes.some(([type,id])=>!['puck','paddle','trail','arena'].includes(type)||!owned.includes(id)||catalog.find(item=>item.id===id)?.type!==type))
   return {ok:false,error:'Предмет отсутствует в тренировочной коллекции.'};
 for(const [,id] of changes){const result=economy.equip(id);if(!result.ok)return result;}
 paidStyle=null;setPracticeSource('local');render();feedback();
 return {ok:true};
}
window.DaksiArena={renderGear:render,getPracticeStyle,getPracticeState:()=>economy.getState(),getPracticeCatalog:()=>economy.getCatalog(),equipPracticeSet,getPracticeEquipment:()=>economy.getState().equipped,navigate,resolveView,setBack:callback=>bridge.setBack(callback),restoreBack:()=>restoreBack(),getStyle,touchLift:()=>settings.touchLift,reducedMotion:()=>!settings.motion,unlockAudio,crowd,hush,onImpact:impactSound,onReward(){tone(740,.12);if(settings.haptic)bridge.haptic('success')},onGoal(local,match=true){goalSound(local);if(match)crowd("goal");if(settings.haptic)bridge.haptic(local?'success':'warning')},onScreen(which){bridge.setPlaying?.(which==='game');if(which==='game')bridge.setBack(()=>{if(window.LeuraGame?.phase==='ended'||window.LeuraGame?.mode!=='practice'){window.LeuraGame.requestLeave();}else{window.DaksiBrowser?.setPaused(true);toast('Матч на паузе. «В меню» завершит тренировку.')}});else{navigate('lobby');render()}},recordResult(result){return economy.recordMatch({id:result.id,won:result.win,scoreFor:result.blue,scoreAgainst:result.red})},onResult(result){const r=result.reward;if(r?.ok){$('#drDelta').textContent='+'+(r.reward||0)+' ◈ · ТРЕНИРОВКА';render()}tone(result.win?980:250,.22)}};
const settingsCard=$('#settingsModal .settings-card');
if(settingsCard){
 const controls=document.createElement('div');controls.className='progress-controls';
 controls.innerHTML='<p>Тренировочный профиль · только это устройство</p><div><button class="outline-button" id="exportProgress">Экспорт JSON</button><button class="outline-button" id="importProgress">Импорт JSON</button></div><input id="progressFile" type="file" accept="application/json,.json" hidden><small>Сетевой рейтинг и оплаченные покупки не импортируются.</small>';
 settingsCard.insertBefore(controls,settingsCard.lastElementChild);
 $('#exportProgress').onclick=()=>{const a=document.createElement('a');const url=URL.createObjectURL(new Blob([JSON.stringify(economy.exportProgress(),null,2)],{type:'application/json'}));a.href=url;a.download='LEURA_practice_backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 $('#importProgress').onclick=()=>$('#progressFile').click();
 $('#progressFile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;if(f.size>2500000){toast('Файл слишком большой.');return;}try{const parsed=JSON.parse(await f.text());if(!confirm('Заменить тренировочный профиль данными из файла? Текущий профиль останется в резервной копии.'))return;const r=economy.importProgress(parsed);toast(r.ok?'Тренировочный профиль восстановлен.':r.error);render();}catch{toast('Не удалось прочитать JSON-файл.');}};
}
applySettings();render();if($('#hudLocalDr'))$('#hudLocalDr').textContent='ТВОЯ БИТА';
const launchSection=new URLSearchParams(location.search).get('leura');
if(launchSection)void window.LeuraOnline?.openSection(launchSection);
async function paidShop(){const host=$('#starsShop');if(!host)return;host.innerHTML='<div class="stars-status"><b>LEURA ONLINE</b><h3>Серверная коллекция</h3><p>Сетевой баланс, подарки и ящики — в клубном магазине. Тренировочные лэйры остаются на этом устройстве.</p><button class="text-link" data-view="online">Открыть клубный магазин ↗</button></div>';}
paidShop();
})();
