/* LEURA connected account UI. All competitive and economic authority belongs to the server. */
(() => {
  'use strict';
  const apiOrigin=(()=>{const value=window.LEURA_API_ORIGIN;if(!value)return location.origin;const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('Некорректный адрес сервера LEURA.');return u.origin;})();
  window.LeuraApiOrigin=apiOrigin;
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const num = value => new Intl.NumberFormat('ru-RU').format(Number(value) || 0);
  const stamp = value => { const d = new Date(value); return Number.isNaN(d.valueOf()) ? '' : d.toLocaleString('ru-RU', {day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}); };
  const uuid = () => crypto.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
  const safeColor = color => /^#[\da-f]{3,8}$/i.test(color || '') ? color : '#c8ff43';
  const types = {puck:'ШАЙБА',paddle:'БИТА',crest:'НАКЛАДКА',trail:'СЛЕД',arena:'АРЕНА'};
  const receiptCost=r=>r.currency==='daily'?'Кейс дня':r.currency==='promo'?'Бесплатное открытие':r.currency==='reward'?'Заработанный кейс · бесплатно':Number.isSafeInteger(r.spent)&&r.spent>=0?num(r.spent)+(r.currency==='XTR'?' ★':' ◈'):'старый чек · стоимость не записана';
  const rarityColor=item=>({'Мифическая':'#ee8ea6','Редкая':'#79d7ff','Эпическая':'#c6a9ff','Легендарная':'#ffb57d'})[item?.rarity]||'#b9cbda';
  const leagueNames = {Bronze:'Бронза',Silver:'Серебро',Gold:'Золото',Platinum:'Платина',Diamond:'Алмаз',Master:'Мастер'};
  let me = null, token = '', health = null, catalog = null, connected = false, lastError = '', toastTimer;
  let ratingRequest = 0, shopRequest = 0, adminRequest = 0, marketRequest = 0, pendingPurchase = null, purchaseBusy = false, rewardBusy = false;
  let marketData = null;
  const activeInvoices=new Set();
  const caseReceipts=new Map();
  let casesRequest=0,rewardFinish=null,rewardAnimation=null,shownReward=null;
  let rewardRequestPending=false, skipUnlockAt=0;
  let previousFocus = null, giftBusy = false, activeSupply = 'items', booting = null;
  let pendingKeys = Object.create(null);
  try { const saved = JSON.parse(sessionStorage.getItem('leura.pending.operations') || '{}');
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) for (const [key,value] of Object.entries(saved))
      if (typeof value === 'string' && /^[A-Za-z0-9_.:-]{8,128}$/.test(value)) pendingKeys[key] = value;
  } catch {}

  function notify(message) {
    const node = $('#toast'); if (!node) return;
    node.textContent = message; node.classList.add('show'); clearTimeout(toastTimer);
    toastTimer = setTimeout(() => node.classList.remove('show'), 4000);
  }
  function storeKeys() { try { sessionStorage.setItem('leura.pending.operations', JSON.stringify(pendingKeys)); } catch {} }
  function operationKey(signature) { if (!pendingKeys[signature]) { pendingKeys[signature] = uuid(); storeKeys(); } return pendingKeys[signature]; }
  function clearOperation(signature) { delete pendingKeys[signature]; storeKeys(); }
  async function request(path, options = {}) {
    if (!/^\/api\//.test(path) || path.includes('://')) throw new Error('Недопустимый адрес API.');
    if (!/^https?:$/.test(location.protocol)) throw new Error('Сетевой режим запускается через START_LEURA, а не двойным щелчком по HTML.');
    const headers = {...options.headers};
    if (token) headers.Authorization = 'Bearer ' + token;
    let body = options.body;
    if (body && typeof body !== 'string') { body = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeout || 10000);
    try {
      const response = await fetch(apiOrigin+path, {...options, headers, body, cache:'no-store', signal:options.signal || controller.signal});
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { const error = new Error(data.error || 'Сервер не смог выполнить запрос.'); error.status = response.status; error.code = data.code; throw error; }
      connected = true;
      return data;
    } catch (error) {
      if (!error.status) {
        connected = false;
        if (error.name === 'AbortError') error = new Error('Сервер не ответил вовремя. Повтори запрос — операция не будет выдана дважды.');
        else if (error instanceof TypeError) error = new Error('Соединение с сервером потеряно. Проверь интернет и повтори.');
      }
      throw error;
    } finally { clearTimeout(timeout); }
  }
  function setAccount(user) {
    if (user) me = {...me,...user};
    renderAccount();
    window.dispatchEvent(new CustomEvent('leura:account', {detail:me}));
  }
  function renderAccount() {
    const loggedIn = !!me && connected;
    if(me){if($('#playerName'))$('#playerName').textContent=me.name||me.display_name||'Игрок';if($('#arenaProfileName'))$('#arenaProfileName').textContent=me.name||me.display_name||'Игрок';if($('#coreLeague'))$('#coreLeague').textContent=(leagueNames[me.league]||me.league||'')+' · '+(me.division||1)+' · '+num(me.rating)+' RP';
      const avatar=$('#profileAvatar');if(avatar){const initial=Array.from((me.name||'L').replace(/^@/,''))[0]?.toLocaleUpperCase()||'Л';if(avatar.firstChild?.nodeType===Node.TEXT_NODE)avatar.firstChild.nodeValue=initial;else avatar.prepend(document.createTextNode(initial));}
      if($('#lobbyPlayerName'))$('#lobbyPlayerName').textContent=me.name;
    }
    const identityNote=$('#telegramIdentityNote');if(identityNote){identityNote.hidden=!me||me.dev;identityNote.textContent='Имя из Telegram. Чтобы изменить ник, обнови имя в профиле Telegram. Рейтинг и коллекция сохраняются.';}
    const rankButton = $('#quickMatchBtn');
    if (rankButton) rankButton.disabled = !loggedIn;
    const pill = $('#connectionPill');
    if (pill) {
      pill.textContent = loggedIn ? me.dev ? 'ЛОКАЛЬНЫЙ ТЕСТ' : 'АККАУНТ ПОДКЛЮЧЁН' : connected ? 'ВОЙТИ ЧЕРЕЗ TELEGRAM' : 'СЕРВЕР НЕДОСТУПЕН';
      pill.classList.toggle('is-offline', !loggedIn); pill.classList.toggle('is-dev', !!me?.dev);
    }
    if ($('#lobbyConnection')) $('#lobbyConnection').textContent = loggedIn ? me.dev ? 'ТЕСТОВЫЙ СЕРВЕР' : 'PVP ОНЛАЙН' : 'ТРЕНИРОВКА ДОСТУПНА';
    const league = leagueNames[me?.league] || me?.league || '—';
    if ($('#lobbyRank')) $('#lobbyRank').textContent = me ? `${league} ${me.division || ''} · ${num(me.rating ?? me.dr)} RP` : 'Твоя лига ждёт тебя';
    if ($('#lobbyRankInfo')) $('#lobbyRankInfo').textContent = me ? (me.title || 'Прогресс сезона') : 'Запусти сервер или открой Mini App из бота';
    if ($('#profileOnlineTitle')) $('#profileOnlineTitle').textContent = me ? `${me.name || me.display_name} · ${league}` : 'Аккаунт не подключён';
    if ($('#profileOnlineCopy')) $('#profileOnlineCopy').textContent = me ? (me.dev ? 'Тестовый аккаунт браузера' : 'Авторизация Telegram подтверждена сервером') : lastError || 'Сетевой прогресс появится после подключения к серверу.';
    if ($('#rankLeague')) $('#rankLeague').textContent = me ? `${league} ${me.division || ''}` : 'Войти в лигу';
    if ($('#rankNumber')) $('#rankNumber').textContent = me ? num(me.rating ?? me.dr) : '—';
    if ($('#rankAccountLabel')) $('#rankAccountLabel').textContent = me ? me.dev ? 'Локальная тестовая лига' : me.title || 'Серверный рейтинг LEURA' : 'Нужен серверный аккаунт';
    const progress = Math.max(0, Math.min(1, Number(me?.progress) || 0));
    if ($('#rankProgressFill')) $('#rankProgressFill').style.width = progress * 100 + '%';
    if ($('#rankProgressLabel')) $('#rankProgressLabel').textContent = me ? me.nextRating > me.rating ? `Ещё ${num(me.nextRating - me.rating)} RP до новой стадии` : 'Верхняя лига · продолжай повышать рейтинг' : 'Начни с 0 RP после авторизации';
    const stats = me?.stats || {};
    if ($('#onlineStats')) $('#onlineStats').innerHTML = [['Матчи', stats.matches ?? me?.matches ?? 0],['Победы', stats.wins ?? me?.wins ?? 0],['Побед, %', stats.matches ? Math.round(stats.wins / stats.matches * 100) + '%' : '—'],['Забито', stats.goalsFor || 0]].map(([label,value]) => `<div class="online-stat"><span>${label}</span><strong>${escape(value)}</strong></div>`).join('');
    if ($('#onlineBalance')) $('#onlineBalance').textContent = me ? num(me.balance ?? me.chips) : '—';
    const notice = $('#onlineAccountNote');
    if (notice) { notice.hidden=!!me && connected;notice.classList.toggle('is-dev', !!me?.dev);notice.classList.toggle('account-error',!me||!connected); notice.textContent = me ? me.dev ? 'Тестовый аккаунт браузера. Эти лэйры и предметы не переносятся в Telegram и не являются покупками за деньги.' : 'Баланс хранится на сервере. Тренировочные лэйры с устройства не импортируются в аккаунт.' : lastError || 'Серверный магазин доступен после авторизации. Тренировочная коллекция работает отдельно.'; }
    if ($('#adminOpenBtn')) $('#adminOpenBtn').hidden = !(me?.is_admin || me?.isAdmin);
    renderGifts(); renderAchievements();
  }
  function renderAchievements(){window.LeuraCompetitive?.render(me);}
  async function bootstrap(retrySDK = false) {
    if (booting) return booting;
    booting = (async () => {
      try {
        await window.LeuraTelegramReady;
        if(retrySDK&&window.LeuraTelegramLoader?.status().expected&&window.LeuraTelegramLoader.status().state!=='ready')await window.LeuraTelegramLoader.retry();
        if ($('#connectionPill')) $('#connectionPill').textContent='ПОДКЛЮЧЕНИЕ…';
        for(let attempt=0;;attempt++){try{health=await request('/api/health',{timeout:90000});break;}catch(error){if(error.code!=='server_starting'||attempt>=60)throw error;if($('#connectionPill'))$('#connectionPill').textContent='ОБНОВЛЯЕМ АРЕНУ…';await new Promise(r=>setTimeout(r,3000));}}
        const initData = window.Telegram?.WebApp?.initData;
        const sdk=window.LeuraTelegramLoader?.status();
        if(sdk?.expected&&sdk.state!=='ready')throw new Error('Интерфейс Telegram не загрузился. Нажми «Проверить снова» или заново открой Mini App из бота.');
        if(sdk?.expected&&!initData)throw new Error('Telegram не передал данные авторизации. Заново открой Mini App кнопкой из бота.');
        if (initData) {
          const data = await request('/api/auth', {method:'POST',body:{initData}});
          token = data.token; me = data.user;
        } else {
          if (!['localhost','127.0.0.1','[::1]'].includes(location.hostname)) throw new Error('Для рейтинговой игры открой приложение кнопкой в Telegram-боте.');
          try { token = sessionStorage.getItem('leura.dev.session') || ''; } catch {}
          if (token) {
            try { me = await request('/api/me'); }
            catch (error) { if (error.status !== 401) throw error; token = ''; }
          }
          if (!token) {
            const suffix = Math.floor(Math.random() * 900 + 100);
            const data = await request('/api/dev/session', {method:'POST',body:{name:'Игрок ' + suffix}});
            token = data.token; me = data.user;
            try { sessionStorage.setItem('leura.dev.session', token); } catch {}
          }
        }
        lastError = ''; connected = true; setAccount(me);
        const data = await request('/api/shop'); catalog=clock(data); renderShop();window.dispatchEvent(new Event('leura:catalog'));
        return me;
      } catch (error) {
        lastError = error.message; if (error.status === 401 || error.status === 403) { token = ''; me = null; connected = false; } renderAccount(); return null;
      } finally { booting = null; renderDiagnostics(); }
    })();
    return booting;
  }
  async function refresh() {
    if (!token) return bootstrap();
    try { const user = await request('/api/me'); lastError = ''; setAccount(user); return me; }
    catch (error) { lastError = error.message; if (error.status === 401 || error.status === 403) { connected = false; token = ''; me = null; } renderAccount(); throw error; }
  }
  let cachedEquipment = null, cachedCatalogue = null, cachedStyle = {};
  function getStyle() {
    if (cachedEquipment !== me?.equipped || cachedCatalogue !== catalog) {
      cachedEquipment = me?.equipped;
      cachedCatalogue = catalog;
      cachedStyle = Object.fromEntries(Object.entries(cachedEquipment || {}).map(([type,id]) =>
        [type,catalog?.items?.find(item => item.id === id)?.color]).filter(pair => pair[1]));
    }
    cachedStyle.arenaId = cachedEquipment?.arena;
    cachedStyle.flair=cachedEquipment?.flair;cachedStyle.design=cachedEquipment?.design;cachedStyle.crest=cachedEquipment?.crest;cachedStyle.edge=cachedEquipment?.edge;
    cachedStyle.paddleId = cachedEquipment?.paddle;
    cachedStyle.trailId = cachedEquipment?.trail;
    cachedStyle.surroundId = 'surround-club'; // Archived background skins remain in records, not rendered.
    cachedStyle.puckId = cachedEquipment?.puck || window.LeuraPucks.starter;
    cachedStyle.finish=me?.stats?.finishes?.[cachedStyle.puckId];cachedStyle.stickers=me?.stats?.puckArt?.[cachedStyle.puckId];
    return cachedStyle;
  }
  function renderCup(cup) {
    const own = cup.own ? 'Твоё место — ' + num(cup.own.place) + ' · ' + num(cup.own.points) + ' очк.' : 'Сыграй рейтинговый матч с людьми, чтобы войти в зачёт.';
    const podium = cup.podium.length ? '<ol>' + cup.podium.map(p =>
      '<li><span>' + p.place + '. ' + escape(p.name) + '</span><b>' + num(p.points) + ' очк.</b></li>').join('') + '</ol>' : '<p>В этом месяце пока нет призёров.</p>';
    const end = new Date(cup.endsAt-1).toLocaleDateString('ru-RU',{day:'numeric',month:'long',timeZone:'UTC'});
    $('.season-rewards').innerHTML = '<h2>Кубок месяца</h2><b>' + escape(cup.month) + '</b><p>' + escape(own) + '</p>' + podium +
      '<p>' + escape(cup.note) + '</p><small>Зачёт до ' + escape(end) + ' включительно, по UTC. При равенстве очков выше игрок с большим числом побед, затем — тот, кто раньше набрал очки.</small>';
    const shelf = $('#seasonTrophies');
    shelf.hidden=false;
    shelf.innerHTML = '<h3>Медали кубка</h3>' + (cup.awards.length ?
      '<ul>' + cup.awards.map(a => '<li><b>'+escape(a.title)+'</b><span>'+escape(a.month)+' · '+num(a.points)+' очк.</span></li>').join('')+'</ul>' :
      '<p>Займи одно из первых трёх мест по итогам месяца. Медаль появится здесь.</p>');
  }
  async function loadProfileCup() {
    const id = me?.id;
    const shelf = $('#seasonTrophies');
    if (!id) {shelf.hidden = true;return;}
    try {const cup = await request('/api/cup');if (me?.id === id) renderCup(cup);}
    catch {if (me?.id === id) {shelf.hidden=false;shelf.textContent='Не удалось загрузить медали. Попробуй снова открыть профиль.';}}
  }
  async function loadRating() {
    const epoch = ++ratingRequest;
    if (!me) {
      $('#leaderboard').innerHTML = '<div class="empty-state"><h3>Подключись к лиге.</h3><p>Запусти локальный сервер для проверки или открой приложение из Telegram-бота.</p><button class="outline-button" data-network="retry">Повторить подключение ↻</button></div>';
      $('#onlineHistory').innerHTML = '<div class="empty-state">Пока нет серверного аккаунта.</div>';
      $('.season-rewards').innerHTML='<h2>Кубок месяца</h2><p>Открой игру из бота, чтобы увидеть свой зачёт и призёров.</p>';return;
    }
    try {
      await refresh();
      const [ranking, history, cup] = await Promise.all([request('/api/leaderboard'),request('/api/history'),request('/api/cup')]);
      if (epoch !== ratingRequest) return;
      const players = ranking.players || [];
      $('#leaderboard').innerHTML = players.length ? '<div class="leader-row header"><span>№</span><span>ИГРОК / ЛИГА</span><span>РЕЙТИНГ</span><span>МАТЧИ</span></div>' + players.map((p,i) => `<div role="button" tabindex="0" data-public45="${i}" class="leader-row ${p.id===me.id?'self':''}"><b>${p.rank || i+1}</b><div class="leader-name">${window.LeuraAvatars?.html(p)||''}${escape(p.name || p.display_name)}${p.id===me.id?' · ты':''}<small>${escape(leagueNames[p.league] || p.league)} ${escape(p.division || '')}</small></div><strong>${num(p.rating ?? p.dr)}</strong><span>${num(p.matches ?? p.stats?.matches)}</span></div>`).join('') : '<div class="empty-state">В лиге ещё нет игроков. Первые матчи появятся здесь.</div>';
      for(const row of $$('#leaderboard [data-public45]')){
        row.onclick=()=>window.LeuraShowroom.player(players[Number(row.dataset.public45)]);
        row.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();row.click()}};
      }
      $('#onlineHistory').innerHTML = (history.matches || []).length ? history.matches.map(m => `<div class="rating-history-row"><b class="${m.void?'outcome-draw':m.won?'outcome-win':m.draw?'outcome-draw':'outcome-loss'}">${m.void?'ОТМЕНЁН':m.won?'ПОБЕДА':m.draw?'НИЧЬЯ':'ПОРАЖЕНИЕ'}</b><span class="history-opponent">${escape(m.opponent)}${m.opponentRank?'<small>'+escape(m.opponentRank)+' · '+num(m.opponentRating)+' RP</small>':''}</span><strong>${num(m.scoreFor)}:${num(m.scoreAgainst)}</strong><span class="rating-change ${m.delta>=0?'outcome-win':'outcome-loss'}">${m.delta>0?'+':''}${num(m.delta)}</span><small>${stamp(m.at)} · ${escape(m.mode==='open_ice'?'Открытый лёд · архив':window.LeuraModes?.get(m.mode||'ranked').tag||'')} · ${m.opponent_bots?'С БОТАМИ · ':''}${['afk','double_afk'].includes(m.reason)?escape(reasonLabel(m.reason))+' · ':''} ${escape(m.ratingRule==='friendly'?'С другом · без RP':m.ratingRule==='casual'?'Без рейтинга':window.LeuraRanks?.RULE_LABELS[m.ratingRule]||reasonLabel(m.reason))} · +${num(m.reward)} ◈${m.league?' · Награда лиги ✓':''}${m.ratingSystem!==window.LeuraRanks?.VERSION?' · старая шкала':''}</small></div>`).join('') : '<div class="empty-history"><span class="eyebrow">ТВОЯ ЛИГА НАЧИНАЕТСЯ ЗДЕСЬ</span><h3>История ещё впереди.</h3><p>Заверши сетевой матч — здесь появятся счёт, соперник и изменение рейтинга.</p><button class="outline-button" data-view="lobby">На арену <svg><use href="#i-arrow"/></svg></button></div>';
      renderCup(cup);
    } catch (error) {
      if (epoch !== ratingRequest) return;
      $('#leaderboard').innerHTML = `<div class="empty-state"><h3>Не удалось загрузить рейтинг.</h3><p>${escape(error.message)}</p><button class="outline-button" data-network="refresh-rating">Повторить ↻</button></div>`;
    }
  }
  function reasonLabel(reason) { return ({score:'5 голов',time:'Время матча',timeout:'Время матча',afk:'10 секунд без движения',double_afk:'Обе стороны бездействовали',goals:'5 голов',disconnect:'Обрыв связи',disconnect_timeout:'Технический результат',forfeit:'Выход из матча',server_restart:'Перезапуск сервера',moderation:'Решение модератора',goal_limit:'5 голов'})[reason] || 'Матч'; }
  const art = window.LeuraStudio.itemArt;
  let selectedBox = 'winter', packSize=1, series=null;
  function filteredItems(){const type=$('#catalogType')?.value||'all',rarity=$('#catalogRarity')?.value||'all',search=($('#catalogSearch')?.value||'').trim().toLocaleLowerCase('ru');return (catalog?.items||[]).filter(i=>i.type!=='surround'&&i.for_sale!==false&&(type==='all'||i.type===type||(type==='glass'&&i.glass))&&(rarity==='all'||i.rarity===rarity)&&(!search||(i.name+' '+i.description).toLocaleLowerCase('ru').includes(search)));}
  const studioVaults=['club','neon','titan','elite','arena','aurora','winter','faces','pitlane'];
  let caseDetail=false, galleryScroll=0;
  function vaultArt(box, opened=false) {
    if(box?.suite)return window.LeuraRegalia.vault(box.suite);
    const i=Math.max(0,studioVaults.indexOf(studioVaults.includes(box?.id)?box.id:box?.model));
    return '<i class="vault-art '+(opened?'vault-open':'vault-sealed')+'" style="--vx:'+(i%3)*50+'%;--vy:'+Math.floor(i/3)*50+'%" aria-hidden="true"></i>';
  }
  function chooseCaseView(detail, focus=false){
    const scroller=$('.arena-content');
    if(detail&&!caseDetail)galleryScroll=scroller.scrollTop;
    caseDetail=detail;
    $('#supplyCases').dataset.detail=String(detail);
    $('#caseBack').hidden=!detail;
    $('#caseSelector').hidden=detail;
    $('#caseGrid').hidden=!detail;
    if(focus){
      const button=detail?$('#caseBack'):$('#caseSelector [aria-pressed="true"]');
      button?.focus({preventScroll:true});
      scroller.scrollTo({top:detail?0:galleryScroll,behavior:'instant'});
    }
    if(!$('#arenaOnline').hidden)window.DaksiArena?.restoreBack();
  }
  function caseBackAction(){
    if(activeSupply!=='cases'||$('#arenaOnline').hidden)return null;
    if(!$('#caseHistory').closest('[data-club-panel]').hidden)return ()=>window.LeuraClubhouse.show('vault','browse',true);
    return caseDetail?()=>chooseCaseView(false,true):null;
  }

  let serverOffset=0;
  function clock(data){
    if(Number.isFinite(data.serverNow))serverOffset=data.serverNow-Date.now();
    return data;
  }
  function dailyInfo(){
    const at=new Date(Date.now()+serverOffset),day=at.toISOString().slice(0,10);
    const used=me?.stats?.dailyBox?.day===day;
    const reset=new Date(Date.parse(day+'T00:00:00Z')+86400000);
    return {day,used,reset,msToReset:reset-at};
  }
  function renderCases() {
    const grid = $('#caseGrid'), selector = $('#caseSelector');
    const {used,reset}=dailyInfo();
    const stock=b=>me?.stats?.cases?.[b.id]||0;
    const boxes = [...(catalog?.boxes || [])].sort((a,b)=>Number(stock(b)>0)-Number(stock(a)>0)||Number(a.earnedOnly)-Number(b.earnedOnly)||Number(!!b.suite)-Number(!!a.suite));
    const calendar=$('#calendar46');
    calendar.hidden=!me||!boxes.some(b=>b.daily);
    const reserve=boxes.reduce((sum,b)=>sum+stock(b),0);
    calendar.innerHTML='<span><strong>'+(used?'Кейс дня открыт':'Выбери один кейс дня')+'</strong><small>'+(used?'Следующий в '+reset.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}):'Бесплатно · 1 из '+boxes.filter(b=>b.daily).length)+'</small></span><b>В запасе · '+reserve+'</b>';
    const box = boxes.find(b => b.id === selectedBox) || boxes[0];
    if (!box) {
      selector.innerHTML='<div class="empty-state">Кейсы пока недоступны.</div>';
      grid.replaceChildren();
      return;
    }
    selectedBox = box.id;
    selector.innerHTML = boxes.map(b=>{
      const own=me?.stats?.cases?.[b.id]||0;
      const pool=[...new Set((b.rewards||[]).map(r=>r.item_id).filter(id=>catalog.items.some(i=>i.id===id)))];
      const found=pool.filter(id=>me?.owned?.includes(id)).length;
      const progress=me&&pool.length?'<span class="caseProgress43" aria-label="Собрано '+found+' из '+pool.length+'"><i style="--pct:'+100*found/pool.length+'%"></i>'+found+' / '+pool.length+'</span>':'';
      const access=own?'В запасе · '+num(own):b.earnedOnly?'За игру':b.daily?(used?'Посмотреть':'Кейс дня'):'Бесплатно';
      return '<button class="case-chip vault-card" data-pick-case="'+escape(b.id)+'" aria-pressed="'+(b.id===selectedBox)+'" style="--vault-color:'+safeColor(b.color)+'">'+
        '<span class="vault-window">'+vaultArt(b)+progress+'</span><span class="vault-caption"><small>'+escape(b.rarity||'Клубный')+'</small><strong>'+escape(b.name)+'</strong>'+(b.offer?'<span class="price55">Витрина · '+num(b.offer.price)+' L</span>':'')+'<span class="vault-access">'+access+' <b aria-hidden="true">↗</b></span></span></button>';
    }).join('');
    const inventory = me?.stats?.cases?.[box.id] || 0;
    const daily=box.daily&&!used,event=box.free&&!box.earnedOnly&&!box.daily;
    const enabled=event||daily||inventory>0;
    const title = daily?'Выбрать на сегодня':event?'Открыть бесплатно':inventory?'Открыть свой · '+inventory:box.earnedOnly?'За игру':'Уже открыто';
    const note=event?'Тестовый режим':inventory?'В запасе · '+inventory+(daily?' · ежедневный выбор отдельно':''):
      box.earnedOnly?'Награда за игру или продвижение по лигам':
      daily?'Бесплатно · один общий выбор на сегодня':'Новый выбор в '+reset.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})+' по местному времени';
    const options = (box.rewards || []).filter(reward=>!String(reward.item_id).startsWith('surround-')).map(reward => ({
      item: catalog.items.find(i => i.id === reward.item_id),
      chance: Math.round(reward.probability * 10000) / 100 + '%'
    })).filter(r => r.item);
    const contents = options.map(({item,chance}) =>
      '<div class="case-preview">'+art(item)+'<b>'+escape(item.name.split(' / ')[0])+'</b><small>'+chance+'</small></div>'
    ).join('');
    const odds = options.map(({item,chance}) =>
      '<div class="odds-row"><span>'+escape(item.name)+'</span><b>'+chance+'</b></div>'
    ).join('');
    const starsDisabled = !catalog.payments_enabled || !me || me.dev ||
      typeof window.Telegram?.WebApp?.openInvoice !== 'function' || activeInvoices.has('box:'+box.id);
    const earnedButton=inventory>0&&(daily||event)?'<button class="case-earned-action" data-open-earned-box="'+escape(box.id)+'">Открыть заработанный · '+num(inventory)+'</button>':'';
    const stars = box.free ? '' : '<button class="stars-box-button" data-buy-box="'+escape(box.id)+'" '+
      (starsDisabled ? 'disabled' : '')+'>★ '+num(box.stars)+' Stars</button>';
    const faceIds=box.id==='faces'?['puck-axolotl','puck-mask','puck-pop']:box.id==='pitlane'?['puck-turbine','puck-panther','puck-vinyl']:[];
    const offeredFaces=faceIds.filter(id=>options.some(o=>o.item.id===id));
    const medals=offeredFaces.map(id=>{const n=window.LeuraPucks.find(id).face;return '<i class="puck-face" style="--fx:'+(n%4)*100/3+'%;--fy:'+Math.floor(n/4)*100/3+'%"></i>';}).join('');
    const offer=box.offer,deal=catalog.items.find(i=>i.id===offer?.item_id);
    const spent=offer&&me?.stats?.showcase?.day===offer.day&&me.stats.showcase.ids.includes(box.id);
    const collected=me?.owned?.includes(deal?.id);
    const badge=spent?'Куплено':collected?'В коллекции':num(offer?.price)+' L';
    const windowDeal=deal?'<button type="button" class="offer55" data-offer55="'+escape(box.id)+'" '+(!me||spent||collected?'disabled':'')+'><span class="art55">'+art(deal)+'</span><span><small>ВИТРИНА ДНЯ</small><b>'+escape(deal.name)+'</b><em>Получишь эту вещь</em></span><strong>'+badge+'</strong></button>':'';
    grid.innerHTML = `<article class="case-card studio-case" data-case="${escape(box.id)}" data-case-model="${window.LeuraStudio.model(box.model||box.id)}">
      <div class="case-poster"><div class="case-photograph" aria-hidden="true">${vaultArt(box)}</div>
        <div class="case-faces" aria-hidden="true">${medals}</div><div class="case-caption"><span>${escape(box.rarity || 'Редкий')} кейс</span><h3>${escape(box.name)}</h3></div>
      </div>
      <div class="case-equipment"><div class="case-heading"><h4>Внутри кейса</h4><small>${options.length} ${options.length===1?'предмет':options.length<5?'предмета':'предметов'}</small></div>
        <div class="case-contents">${contents}</div>
        ${event&&me?'<div class="burst37"><span>Серия</span>'+[1,3,5].map(n=>'<button data-burst="'+n+'" aria-pressed="'+(n===packSize)+'">×'+n+'</button>').join('')+'</div>':''}
        <div class="case-actions"><button data-open-box="${escape(box.id)}" data-use-ticket="${!daily&&!event}" ${me&&enabled ? '' : 'disabled'}>${title}<svg aria-hidden="true"><use href="#i-arrow"/></svg></button>
        <button class="case-demo" data-preview-box="${escape(box.id)}">Предпросмотр</button>${earnedButton}</div>${stars}
        <div class="owned-case-count">${note}</div>${windowDeal}
        <details class="case-odds"><summary>Вероятности выпадения</summary>${odds}</details>
      </div></article>`;
  }

  function showCaseStage(box, pending) {
    const modal=$('#rewardModal');let stage=$('#caseOpeningStage');
    delete modal.dataset.relic;modal.dataset.phase=pending?'waiting':'rolling';
    modal.style.setProperty('--case-color',safeColor(box?.color));
    // A distinct stage for each roll resets filled CSS / Web Animations in embedded WebViews.
    const next=stage.cloneNode(false);stage.replaceWith(next);stage=next;
    stage.innerHTML='<div class="stage-model vault-stage" aria-hidden="true">'+vaultArt(box)+vaultArt(box,true)+'</div>';$('#rewardAgain').hidden=true;
    modal.dataset.caseModel=window.LeuraStudio.model(box?.model||box?.id);
    $('#rewardProduct').hidden=true;
    stage.hidden=!pending;
    stage.classList.remove('opened');
    $('#rewardProgress').style.width='100%';$('#rewardProgress').style.transform='scaleX(0)';
    $('#rewardRarity').textContent=box?.name||'Кейс';
    $('#rewardRarity').style.color='';
    $('#rewardEquip').hidden=true;
    $('#rewardSkip').hidden=pending;
    $('#rewardClose').disabled=true;
    $('#rewardReceipt').textContent='';
    if(pending){
      $('#rewardReel').replaceChildren();
      $('#rewardTitle').textContent='Открываем кейс…';
      $('#rewardCopy').textContent='Ждём подтверждение награды с сервера.';
    }
    if(modal.hidden)openModal('rewardModal');
  }

  const collection=$('#arenaCollection'),statusBox=$('#collectionStatus');
  let inventoryRequest=0, renderedGear=null, renderedCatalog=null;
  function inventoryState(state,message=''){
    collection.dataset.inventory=state;
    statusBox.hidden=!message;
    statusBox.querySelector('span').textContent=message;
    $('#collectionRetry').hidden=state!=='error';
    $('#onlineCollectionGrid').setAttribute('aria-busy',String(state==='loading'));
  }
  function renderCollection(){
    if(collection.hidden)return;
    const owned=me?.owned||me?.inventory;
    if(!Array.isArray(owned)||!catalog?.items?.length){
      renderedGear=null;
      $('#onlineCollectionGrid').replaceChildren();
      $('#actions42').hidden=true;
      return;
    }
    const signature=JSON.stringify([me.id,owned,me.equipped,me.stats?.puckArt,me.stats?.finishes,!!window.Vault42]);
    if(renderedGear!==signature||renderedCatalog!==catalog){
      const ids=new Set(owned);
      const worn=i=>me.equipped?.[i.type]===i.id;
      const cards=catalog.items.filter(i=>i.type!=='surround'&&ids.has(i.id))
        .sort((a,b)=>Number(worn(b))-Number(worn(a)))
        .map(item=>{
          const card=document.createElement('article');
          card.className='shop-card server-card';
          card.dataset.gearType=item.type;
          card.dataset.rarity=item.rarity;
          card.style.setProperty('--item-color',safeColor(item.color));
          card.style.setProperty('--rarity-color',rarityColor(item));
          // Retain a working item button if the enhanced locker bundle is unavailable.
          card.innerHTML=art(item)+'<h3 class="item-name">'+escape(item.name)+'</h3>'+
            '<p class="gear-rarity">'+escape(item.rarity)+'</p>'+
            '<button class="outline-button" data-server-item="'+escape(item.id)+'" '+
            (worn(item)?'disabled>Надето ✓':'>Надеть')+'</button>';
          return card;
        });
      $('#onlineCollectionGrid').replaceChildren(...cards);
      window.Vault42?.locker();
      renderedGear=signature;
      renderedCatalog=catalog;
    }
    inventoryState('ready');
  }
  // Draw from this session first. Never substitute practice items for account gear.
  async function loadCollection(){
    const seq=++inventoryRequest;
    const current=()=>seq===inventoryRequest&&!collection.hidden;
    if(!me&&!window.Telegram?.WebApp?.initData&&!window.LeuraTelegramLoader?.status().expected&&!booting)return;
    try{
      renderCollection();
      if(!me||!catalog?.items?.length)inventoryState('loading','Загружаем вещи…');
      if(booting||!token){
        await (booting||bootstrap(true));
      }else{
        if(!catalog?.items?.length){
          const data=await request('/api/shop');
          if(!current())return;
          if(!data.items?.length)throw Error('catalog');
          catalog=clock(data);
          window.dispatchEvent(new Event('leura:catalog'));
          renderCollection();
        }
        // A slow read must not undo an equip or sale confirmed in the meantime.
        const before=me;
        const user=await request('/api/me');
        if(!current())return;
        if(!Array.isArray(user.owned||user.inventory))throw Error('profile');
        if(before===me)setAccount(user);
      }
      if(!current())return;
      if(!me||!catalog?.items?.length)throw Error('account');
      renderCollection();
    }catch(error){
      if(!current())return;
      if(error.status===401||error.status===403){
        me=null;token='';connected=false;
        renderAccount();
        window.dispatchEvent(new CustomEvent('leura:account',{detail:null}));
        renderCollection();
      }
      const cached=!!$('#onlineCollectionGrid .shop-card');
      inventoryState('error',cached?'Показаны вещи с последнего обновления.':!me?'Не удалось подключить аккаунт Telegram.':'Не удалось загрузить вещи.');
    }
  }
  $('#collectionRetry').onclick=()=>{ $('#collectionRetry').hidden=true;void loadCollection(); };
  new MutationObserver(()=>{
    if(collection.hidden)++inventoryRequest;
    else {
      // Re-enter on the complete inventory, even after an empty category.
      if(collection.dataset.filter&&collection.dataset.filter!=='all'){
        collection.dataset.filter='all';
        for(const b of $$('[data-gear-filter]'))b.setAttribute('aria-pressed',String(b.dataset.gearFilter==='all'));
        delete $('#cozyPreview').dataset.active;
      }
      void loadCollection();
    }
  }).observe(collection,{attributes:true,attributeFilter:['hidden']});

  function renderShop() {
    if (!catalog) return;
    window.LeuraSeason?.apply(catalog.club);
    const owned = me?.owned || me?.inventory || [];
    if(activeSupply==='items'&&!$('#arenaOnline').hidden){
      const featured=['puck-panther','puck-fox','paddle-cryo','trail-plasma','puck-dragon','paddle-eclipse','puck-koi'];
      const priority=i=>featured.includes(i.id)?10-featured.indexOf(i.id):i.collection==='Полярная ночь'?1:0;
      const visibleItems=filteredItems().filter(i=>!i.leagueOnly&&($('#afford46').getAttribute('aria-pressed')!=='true'||(i.for_sale&&!owned.includes(i.id)&&i.price<=(me?.balance||0)))).filter(i=>window.LeuraPulse?.include(i,owned)??true).sort((a,b)=>priority(b)-priority(a));
      window.LeuraPersonal?.sort?.(visibleItems);if($('#catalogCount'))$('#catalogCount').textContent=String(visibleItems.length);
      window.LeuraStudio.renderShowcase($('#accountShowcase'),visibleItems,{online:true,owned,equipped:me?.equipped});
      window.LeuraStudio.syncCategory($('#catalogType')?.value||'all');
      $('#onlineShopGrid').innerHTML = visibleItems.map(item => {
        const has = owned.includes(item.id), equipped = me?.equipped?.[item.type] === item.id;
        return `<article data-gear-type="${escape(item.type)}" data-rarity="${escape(item.rarity)}" class="shop-card server-card ${equipped?'is-equipped':''}" style="--item-color:${safeColor(item.color)};--rarity-color:${rarityColor(item)}"><div class="catalog-image">${art(item,has&&item.type==='puck'?'account':'base')}${window.LeuraPulse?.star(item)||""}<button type="button" class="inspect-target" data-inspect-item="${escape(item.id)}" aria-label="Рассмотреть ${escape(item.name)}"><span aria-hidden="true">⤢</span></button></div><div class="item-meta"><span class="item-type">${types[item.type] || escape(item.type)}</span><span class="item-rarity">${escape(item.rarity)}</span></div><h3 class="item-name">${escape(item.name)}</h3><p class="item-description">${escape(item.description)}</p><div class="item-bottom"><span class="item-price">${has?'В коллекции':item.price===0?'Бесплатно':'◈ '+num(item.price)}</span><button class="item-buy" ${has&&item.type==='puck'?'data-edit-puck="account" data-puck-id="'+escape(item.id)+'"':'data-server-item="'+escape(item.id)+'"'+(!me||equipped?' disabled':'')}>${has&&item.type==='puck'?'Украсить':equipped?'Надето ✓':has?'Надеть':item.price===0?'Забрать':me&&item.price>me.balance?'Подробнее':'Купить'}</button></div></article>`;
      }).join('') || '<div class="empty-state">По этим фильтрам вещей нет. <button class="clear43" data-clear43="shop">Показать все</button></div>';
      window.LeuraHub.paginate($('#onlineShopGrid'),[...['catalogType','catalogRarity','catalogSearch'].map(id=>$('#'+id)?.value),window.LeuraPersonal?.colorKey?.(),window.LeuraPulse?.shopScope(),$('#afford46').getAttribute('aria-pressed')]);
    }
    renderCollection();
    if(activeSupply==='cases'&&!$('#arenaOnline').hidden)renderCases();
    
    const packHost=$('#paymentPacks');
    if(packHost){
      const enabled=!!catalog.payments_enabled && !!me && !me.dev && typeof window.Telegram?.WebApp?.openInvoice==='function';
      packHost.hidden=false;
      packHost.innerHTML=(catalog.packs||[]).map((pack,i)=>`<article class="stars-pack"><span class="pack-coin" aria-hidden="true">L<span>◈</span></span><span class="eyebrow">${['СТАРТ','ЗАПАС','КОЛЛЕКЦИОНЕР'][i]||'ЛЭЙРЫ'}</span><h3>${num(pack.chips)} <small>лэйров</small></h3><p>Для предметов и рулетки</p><button class="solid-button" data-buy-pack="${escape(pack.id)}" ${!enabled||activeInvoices.has(pack.id)?'disabled':''}>★ ${num(pack.stars)} ${pack.stars===1?'Star':'Stars'}</button><small>${enabled?'Подтверждение в Telegram':'Реальные списания выключены'}</small></article>`).join('');
      const note=$('#walletPaymentNote');if(note)note.textContent=enabled?'Лэйры выдаются после подтверждения платежа сервером. Закрытое окно или ответ клиента не подтверждают покупку.':'Пополнение через Stars пока отключено. Заработанные лэйры доступны в магазине.';
    }
    if($('#caseProgress'))$('#caseProgress').textContent=me?'До гарантированного кейса: '+(5-(me.stats?.dropPity||0))+' полных наградных матчей. Сохранённых кейсов: '+Object.values(me.stats?.cases||{}).reduce((a,n)=>a+n,0):'Войди через Telegram, чтобы получать кейсы за игру.';
    renderGifts(); if(activeSupply==='market')renderMarket(); renderAccount();
  }
  async function payPack(id,kind='pack'){
    const activeId=kind==='box'?'box:'+id:id;
    if(activeInvoices.has(activeId)||!catalog?.payments_enabled||me?.dev)return;
    const product=(kind==='box'?catalog.boxes:catalog.packs)?.find(p=>p.id===id),tg=window.Telegram?.WebApp;if(!product||!tg?.openInvoice)return;
    const signature='invoice:'+activeId,key=operationKey(signature);activeInvoices.add(activeId);renderShop();
    const invoice=()=>request('/api/shop/invoice',{method:'POST',headers:{'Idempotency-Key':key},body:kind==='box'?{box_id:id}:{pack_id:id}});
    async function fulfilled(order){
      // Settlement is already verified. A failed wallet refresh must not turn it
      // into an apparent failed payment or discard the reward presentation.
      if(order.user?.id===me?.id)setAccount(order.user);
      try{await refresh();}catch{/* The paid order itself carries the authoritative user and reward. */}
      if(order.fulfillment?.item)await revealReward(order.fulfillment);
      else notify('Платёж подтверждён сервером. Лэйры на балансе.');
      clearOperation(signature);
    }
    try{
      const order=await invoice();
      if(order.paid){await fulfilled(order);activeInvoices.delete(activeId);renderShop();return;}
      if(!/^https:\/\/t\.me\//.test(order.url||''))throw Error('Сервер не вернул допустимый счёт Telegram.');
      tg.openInvoice(order.url,async status=>{
        try{
          if(status==='paid'){
            notify('Telegram принял платёж. Ожидаем подтверждения сервера.');let confirmed=false;
            for(const delay of [0,1500,3500]){if(delay)await new Promise(r=>setTimeout(r,delay));const verified=await invoice();if(verified.paid){await fulfilled(verified);confirmed=true;break;}}
            if(!confirmed)notify('Платёж обрабатывается. Повторное нажатие проверит тот же заказ. Награда также сохранится в истории.');
          }else notify(status==='cancelled'?'Покупка отменена.':'Статус счёта: '+status);
        }catch(error){notify(error.message);}
        finally{activeInvoices.delete(activeId);renderShop();}
      });
    }catch(error){if(error.status===409)clearOperation(signature);activeInvoices.delete(activeId);renderShop();notify(error.message);}
  }
  async function loadShop() {
    const epoch = ++shopRequest;
    try {
      const data = await request('/api/shop');
      if(epoch!==shopRequest)return;
      if(!data.items?.length)throw Error('Каталог временно недоступен.');
      catalog=clock(data);
      if (token) await refresh();
      if (epoch !== shopRequest) return;
      renderShop(); window.dispatchEvent(new Event('leura:catalog')); if (activeSupply === 'cases') loadCases(); if(activeSupply==='market')loadMarket();
    } catch (error) {
      if (epoch !== shopRequest) return;
      if(catalog?.items?.length&&me){
        renderShop();notify('Нет связи. Показаны последние загруженные вещи.');return;
      }
      $('#onlineShopGrid').innerHTML = `<div class="empty-state"><h3>Магазин недоступен</h3><p>${escape(error.message)}</p><button class="outline-button" data-network="refresh-shop">Повторить ↻</button></div>`;
    }
  }
  function renderGifts() {
    const select = $('#giftItem'); if (!select) return;
    const previous = select.value;
    const owned = me?.owned || me?.inventory || [];
    const gifts = (catalog?.items || []).filter(item => item.type!=='surround'&&owned.includes(item.id) && item.marketable);
    select.innerHTML = '<option value="">'+(gifts.length?'Выбери предмет':'Нет предметов для подарка')+'</option>' + gifts.map(item=>`<option value="${escape(item.id)}">${escape(item.name)}${me?.equipped?.[item.type]===item.id?' · сейчас надет':''}</option>`).join('');
    if (gifts.some(item=>item.id===previous)) select.value=previous;
    const submit = $('#giftForm button[type="submit"]'); if (submit) submit.disabled = !me || !gifts.length || giftBusy;
  }

  function marketCard(listing,{own=false}={}){
    const item=catalog?.items?.find(i=>i.id===listing.item_id)||listing.item;
    if(!item)return '';
    const status=({active:'НА ПРОДАЖЕ',sold:'ПРОДАНО',cancelled:'СНЯТО'})[listing.status]||'ЗАКРЫТО';
    const seller=listing.seller?.name||'Игрок LEURA';
    const has=me?.owned?.includes(item.id);
    const action=own
      ?listing.status==='active'?'<button type="button" class="market-cancel" data-market-cancel="'+escape(listing.id)+'">Снять</button>':'<span class="market-status">'+status+'</span>'
      :listing.seller?.id===me?.id?'<span class="market-status">ТВОЙ ЛОТ</span>':has?'<span class="market-status">У тебя есть</span>':'<button type="button" class="market-buy" data-market-buy="'+escape(listing.id)+'" '+(!me||Number(me.balance)<Number(listing.price)?'disabled':'')+'>Купить</button>';
    const info=item.for_sale?(item.price>listing.price?'Выгода · '+num(item.price-listing.price):item.price?'В магазине · '+num(item.price):'Бесплатно в магазине'):'Из кейса';
    return '<article class="market-card" style="--market-rarity:'+rarityColor(item)+'"><div class="market-card-art"><small>'+escape(item.rarity)+'</small>'+(window.Vault42?.art(item)||art(item))+'</div><div class="market-card-info"><h3>'+escape(item.name)+'</h3><p><i>'+escape(Array.from(seller)[0])+'</i>'+escape(own?'Мой лот':seller)+'</p><div class="market-card-bottom"><div class="market-price-stack"><strong><i class="coin42"></i>'+num(listing.price)+'</strong><small>'+info+'</small></div>'+action+'</div></div></article>';
  }
  function renderMarket(){
    if(!catalog||!$('#supplyMarket'))return;
    const owned=me?.owned||me?.inventory||[],mine=marketData?.mine||[];
    const listed=new Set(mine.filter(x=>x.status==='active').map(x=>x.item_id));
    const previous=$('#marketItem').value;
    const available=(catalog.items||[]).filter(i=>i.marketable&&owned.includes(i.id)&&!listed.has(i.id));
    $('#marketItem').innerHTML='<option value="">'+(available.length?'Выбери предмет из коллекции':'Нет доступных предметов')+'</option>'+available.map(i=>'<option value="'+escape(i.id)+'">'+escape(i.name)+' · '+escape(i.rarity)+'</option>').join('');
    if(available.some(i=>i.id===previous))$('#marketItem').value=previous;
    const form=$('#marketListingForm'),submit=form?.querySelector('button[type="submit"]');
    if(submit)submit.disabled=!me||!available.length||listed.size>=10;
    if(available.length&&!previous&&!$('#marketItem').value)$('#marketItem').value=available[0].id;
    window.Vault42?.sale();
    const listings=marketData?.listings||[];
    const raritySelect=$('#marketRarity'),selectedRarity=raritySelect?.value||'all';
    const rarities=[...new Set((catalog.items||[]).map(item=>item.rarity).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru'));
    if(raritySelect){raritySelect.innerHTML='<option value="all">Редкость</option>'+rarities.map(value=>'<option value="'+escape(value)+'">'+escape(value)+'</option>').join('');raritySelect.value=rarities.includes(selectedRarity)?selectedRarity:'all';}
    const query=($('#marketSearch')?.value||'').trim().toLocaleLowerCase('ru-RU'),rarity=raritySelect?.value||'all';
    const filtered=listings.filter(listing=>{
      const item=catalog.items.find(x=>x.id===listing.item_id)||listing.item,haystack=[item?.name,item?.id,listing.seller?.name].join(' ').toLocaleLowerCase('ru-RU');
      if($('#tradeNew').getAttribute('aria-pressed')==='true'&&owned.includes(listing.item_id))return false;
      if($('#tradeBudget').getAttribute('aria-pressed')==='true'&&Number(listing.price)>Number(me?.balance))return false;
      if($('#tradeCase').getAttribute('aria-pressed')==='true'&&item?.for_sale!==false)return false;
      return (!query||haystack.includes(query))&&(rarity==='all'||item?.rarity===rarity);
    });
    const n=+(rarity!=='all')+ +($('#marketType').value!=='all')+ +($('#marketSort').value!=='newest')+$$('#tradeScope [aria-pressed=true]').length;
    $('#filters55').textContent='Фильтры'+(n?' · '+n:'');
    $('#marketCount').textContent=String(filtered.length);
    $('#marketListings').innerHTML=!me?'<div class="empty-state">Подключи аккаунт, чтобы открыть рынок.</div>':marketData?filtered.map(l=>marketCard(l)).join('')||'<div class="empty-state">'+(query||rarity!=='all'||$('#marketType').value!=='all'||$('#tradeScope [aria-pressed=true]')?'По этим фильтрам ничего не найдено. <button data-clear43="market" class="clear43">Сбросить фильтры</button>':'<section class="empty55"><div>'+['puck-fox','paddle-lilac','puck-axolotl'].map(id=>catalog.items.find(i=>i.id===id)).filter(Boolean).map(i=>'<span>'+art(i)+'</span>').join('')+'</div><h3>Пока нет лотов</h3>'+(available.length?'<p>Выбери вещь и назначь свою цену.</p><button data-trade="sell">Выставить вещь</button>':'<p>У тебя пока нет свободных предметов для продажи. Получи их в кейсах.</p><button data-open-section="cases">К кейсам</button>')+'</section>')+'</div>':'<div class="empty-state">Загружаем рынок…</div>';
    $('#marketMine').innerHTML=!me?'<div class="empty-state">Войди через Telegram, чтобы управлять своими лотами.</div>':marketData?mine.map(l=>marketCard(l,{own:true})).join('')||'<div class="empty-state">Здесь появятся твои объявления и история продаж.</div>':'<div class="empty-state">Загружаем объявления…</div>';
    if(!me&&$('#marketFormNote'))$('#marketFormNote').textContent='Для торговли нужен серверный аккаунт LEURA.';
    else $('#marketFormNote').textContent=listed.size>=10?'У тебя 10 активных лотов. Сними один, чтобы выставить новый.':!available.length?'Все доступные вещи уже выставлены или привязаны к аккаунту. В кейсах можно получить предметы для продажи.':'Лот можно снять до покупки. После сделки ты получишь всю сумму без комиссии.';
  }
  $('#filters55').onclick=()=>{
    const pane=$('#refine55');pane.hidden=!pane.hidden;
    $('#filters55').setAttribute('aria-expanded',String(!pane.hidden));
  };
  for(const b of $$('#tradeScope button'))b.onclick=()=>{
    b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'));renderMarket();
  };
  $('#marketListings').addEventListener('click',e=>{
    if(!e.target.closest('[data-clear43=market]'))return;
    $('#filters55').onclick=()=>{
    const pane=$('#refine55');pane.hidden=!pane.hidden;
    $('#filters55').setAttribute('aria-expanded',String(!pane.hidden));
  };
  for(const b of $$('#tradeScope button'))b.setAttribute('aria-pressed','false');
    $('#marketSearch').value='';$('#marketRarity').value='all';$('#marketType').value='all';loadMarket();
  });
  async function loadMarket(){
    const epoch=++marketRequest;
    if(!me){marketData={listings:[],mine:[]};renderMarket();return;}
    try{
      const type=$('#marketType')?.value||'all',sort=$('#marketSort')?.value||'newest';
      const data=await request('/api/market?type='+encodeURIComponent(type)+'&sort='+encodeURIComponent(sort));
      if(epoch!==marketRequest)return;
      marketData=data;renderMarket();
    }catch(error){
      if(epoch!==marketRequest)return;
      $('#marketListings').innerHTML='<div class="empty-state">'+escape(error.message)+' <button type="button" class="text-link" data-network="refresh-market">Повторить ↻</button></div>';
      $('#marketMine').innerHTML='<div class="empty-state">Не удалось загрузить твои объявления.</div>';
    }
  }
  async function loadCases() {
    if (!me) { $('#caseHistory').innerHTML='<div class="empty-state">Войди в аккаунт, чтобы увидеть награды.</div>'; return; }
    const epoch=++casesRequest,accountId=me.id;
    try {
      const data = await request('/api/boxes/history');
      if(epoch!==casesRequest||me.id!==accountId)return;
      caseReceipts.clear();for(const r of data.history||[])if(r.item?.type!=='surround')caseReceipts.set(r.id,r);
      $('#caseHistory').innerHTML = caseReceipts.size ? [...caseReceipts.values()].map(r=>`<div class="case-history-row"><span class="history-item-dot" style="--item-color:${safeColor(r.item?.color)}" aria-hidden="true"></span><div class="case-history-copy"><strong>${escape(r.item?.name || 'Предмет')}</strong><small>${stamp(r.at)} · ${receiptCost(r)}</small><em>${r.duplicate?(r.currency==='promo'?'Уже в коллекции · без начисления лэйров':'Дубликат · +'+num(r.refund)+' ◈'):'Добавлено в коллекцию'}</em></div><button class="outline-button" data-replay-reward="${escape(r.id)}" aria-label="Посмотреть награду ${escape(r.item?.name)}">Смотреть</button></div>`).join('') : '<div class="empty-state">Первый ящик ещё впереди. Здесь сохраняются награды и компенсации за дубликаты.</div>';
      let pending;try{pending=sessionStorage.getItem('leura.reward.pending.'+accountId);}catch{}
      if(pending&&caseReceipts.has(pending)&&activeSupply==='cases'&&$('#rewardModal').hidden&&$('#onlinePurchaseModal').hidden)revealReward(caseReceipts.get(pending),{replay:true,recovered:true});
    } catch (error) { if(epoch===casesRequest)$('#caseHistory').innerHTML = `<div class="empty-state">${escape(error.message)} <button class="text-link" data-network="refresh-cases">Повторить ↻</button></div>`; }
  }
  function openModal(id) {
    previousFocus = document.activeElement;
    const modal = $('#'+id); modal.hidden=false;
    setTimeout(()=>[...modal.querySelectorAll('button:not(:disabled),input,select')].find(el=>!el.hidden&&el.getClientRects().length)?.focus(),0);
    window.DaksiArena?.setBack?.(() => { if(id==='rewardModal'&&(rewardBusy||rewardRequestPending)){if(!rewardRequestPending)rewardFinish?.();return;}if(id==='onlinePurchaseModal'&&purchaseBusy)return;closeModal(id); });
  }
  function closeModal(id) {
    if(id==='rewardModal'){if(rewardRequestPending)return;rewardFinish?.();rewardAnimation?.dispose();rewardAnimation=null;shownReward=null;try{sessionStorage.removeItem('leura.reward.pending.'+me.id);}catch{}}
    const modal=$('#'+id); modal.hidden=true; previousFocus?.focus?.(); previousFocus=null; window.DaksiArena?.restoreBack?.();
  }
  function showPurchase({title,copy,signature,path,body,button='Подтвердить',onSuccess,requireReason=false,product=null,box=null}) {
    if (purchaseBusy) return;
    pendingPurchase=path?{signature,path,body,onSuccess,requireReason}:null;
    const photo=$('#inspectProduct');photo.hidden=!(product||box);
    const ownPuck=product?.type==='puck'&&(me?.owned||me?.inventory||[]).includes(product.id)&&(!path||path==='/api/shop/equip');
    const original=product?art(product,ownPuck?'account':'base'):box?vaultArt(box):'';
    photo.innerHTML=original;
    const previews=$('#inspectViews45'),stage=$('#inspectCourt45'),edit=$('#inspectEdit45');
    previews.hidden=!product;stage.hidden=true;edit.hidden=!ownPuck;
    if(product){
      edit.dataset.puckId=product.id;
      edit.onclick=e=>{if(purchaseBusy){e.stopPropagation();return}pendingPurchase=null;closeModal('onlinePurchaseModal')};
      const controls=previews.querySelectorAll('button'),note=$('#inspectNote45');
      function change(ice){
        controls[0].setAttribute('aria-pressed',String(!ice));
        controls[1].setAttribute('aria-pressed',String(ice));
        photo.hidden=ice;stage.hidden=!ice;
        note.textContent='';
        if(!ice)return;
        const gear=window.LeuraStudio.look(product,'account');
        const renderer=window.DaksiArenaRenderer;
        const prefs=window.LeuraPreferences.get();
        gear.highContrast=prefs.highContrast;
        gear.backdrop=window.LeuraCustomBackground.paint;
        gear.hideTrail=window.DaksiArena.reducedMotion()||prefs.quality==='performance';
        if(!renderer.preview(stage,'court',gear))renderer.onFaceReady(()=>{
          if(!stage.hidden&&controls[1].onclick===showCourt)renderer.preview(stage,'court',gear);
        });
        note.textContent=product.type==='paddle'&&(gear.design||gear.crest||gear.edge)?'С твоей отделкой. Снять её можно в редакторе биты.':
          product.type==='arena'&&prefs.highContrast?'Высокая контрастность скрывает часть оформления.':
          product.type==='arena'&&window.LeuraCustomBackground.hasPhoto()?'Твоё фото закрывает поле. Отключи его в разделе «Фон».':
          product.type==='trail'&&gear.hideTrail?'Следы скрыты настройками эффектов.':
          product.type==='trail'&&gear.finish?.[2]?'Свой след шайбы заменяет этот. Выбери «След → Экипировка» в редакторе.':
          product.type==='puck'?'В сетевом матче шайбы игроков чередуются после голов.':'С твоей экипировкой на поле 1 × 1';
      }
      function showCourt(){change(true)}
      controls[0].onclick=()=>change(false);controls[1].onclick=showCourt;change(false);
    }else $('#inspectNote45').textContent='';
    $('#inspectCaption').textContent=product?(types[product.type]||'Предмет')+' · '+product.rarity:box?(box.rarity||'Клубный')+' кейс':'Аккаунт LEURA';
    window.LeuraClub?.offer(product,path);
    $('#onlinePurchaseConfirm').hidden=!path;
    $('#onlinePurchaseModal [data-network="cancel-purchase"]').textContent=path?'Отмена':'Готово';
    $('#onlineReasonRow').hidden=!requireReason; $('#onlineReason').value=''; $('#onlineReason').readOnly=false;
    $('#onlinePurchaseTitle').textContent=title; $('#onlinePurchaseCopy').textContent=copy;
    $('#onlinePurchaseError').textContent=''; $('#onlinePurchaseConfirm').textContent=button; $('#onlinePurchaseConfirm').disabled=false;
    openModal('onlinePurchaseModal');
  }
  async function mutate(signature,path,body) {
    const key=operationKey(signature);
    try {
      const result=await request(path,{method:'POST',headers:{'Idempotency-Key':key},body});
      clearOperation(signature);
      if(path==='/api/shop/equip')window.dispatchEvent(new Event('leura:equipped-account'));
      // A fresh case receipt carries the committed account. Start its opening
      // immediately, even when the subsequent inventory read is slow.
      if(path==='/api/boxes/open'){
        if(result.user?.id===me?.id&&!result.duplicate_request)setAccount(result.user);
        return result;
      }
      if(result.user?.id === me?.id)setAccount(result.user);
      // Receipt replay may contain an older wallet snapshot; read the current account.
      try { const current = await request('/api/me'); setAccount(current); } catch { /* The mutation is already committed; don't repeat it because a refresh failed. */ }
      renderShop();return result;
    } catch(error) { if(error.status && error.status>=400 && error.status<500)clearOperation(signature);throw error; }
  }
  async function confirmPurchase() {
    if (!pendingPurchase || purchaseBusy) return;
    const operation=pendingPurchase;
    if (operation.requireReason && !operation.body.reason) {
      const reason=$('#onlineReason').value.trim();
      if (reason.length<3 || reason.length>300) { $('#onlinePurchaseError').textContent='Укажи причину: от 3 до 300 символов.'; $('#onlineReason').focus(); return; }
      operation.body.reason=reason; operation.signature+=':'+reason; $('#onlineReason').readOnly=true;
    }
    purchaseBusy=true; $('#onlinePurchaseConfirm').disabled=true; $('#onlinePurchaseError').textContent='';
    const isCase=operation.path==='/api/boxes/open';
    if(isCase){
      rewardRequestPending=true;
      closeModal('onlinePurchaseModal');
      showCaseStage(catalog?.boxes.find(box=>box.id===operation.body.box_id),true);
    }
    try {
      const result=await mutate(operation.signature,operation.path,operation.body);
      rewardRequestPending=false;
      if(!isCase)closeModal('onlinePurchaseModal');
      pendingPurchase=null;
      if(isCase){
        // The receipt ends this purchase. A later opening has its own lock.
        void operation.onSuccess?.(result).catch(()=>{rewardFinish?.();rewardBusy=false;$('#rewardClose').disabled=false;notify('Награда сохранена. Её можно посмотреть в истории.');});
      }else await operation.onSuccess?.(result);
    } catch(error) {
      rewardRequestPending=false;
      if(isCase){
        closeModal('rewardModal');
        if(!pendingPurchase){notify('Награда сохранена. Открой историю кейсов.');return;}
        openModal('onlinePurchaseModal');
      }
      $('#onlinePurchaseError').textContent=error.message;
      if(['daily_case_used','case_not_owned','price_changed','offer_used'].includes(error.code)){
        closeModal('onlinePurchaseModal');pendingPurchase=null;notify(error.message);await loadShop();
      }
      $('#onlinePurchaseConfirm').textContent='Повторить';
    }
    finally { purchaseBusy=false; $('#onlinePurchaseConfirm').disabled=false; }
  }
  function selectServerItem(id, sourceButton, inspect=false) {
    const item=catalog?.items?.find(i=>i.id===id);if(!item||item.type==='surround')return;
    const has=(me?.owned||me?.inventory||[]).includes(id);
    if(!has&&item.leagueOnly){
      const stage=LeuraRanks.ROAD.find(p=>p.item_id===item.id);
      return showPurchase({product:item,title:item.name,copy:'Трофей лиги «'+stage.label+'» · '+num(stage.threshold)+' RP. Получишь автоматически. Нельзя купить или передать.'});
    }
    if(inspect && (!me||has)){
      const equipped=me?.equipped?.[item.type]===id;
      const copy=[item.description,equipped?'Надето для матчей':has?'В твоей коллекции':'Для покупки войди через Telegram.'].filter(Boolean).join(' · ');
      return showPurchase({product:item,title:item.name,copy,...(has&&!equipped?{signature:'equip:'+id,path:'/api/shop/equip',body:{item_id:id},button:'Надеть',onSuccess:()=>notify('Экипировка сохранена')}: {})});
    }
    if(!me)return notify('Подключи серверный аккаунт.');
    if(has){
      const button=sourceButton || $(`[data-server-item="${CSS.escape(id)}"]`);if(button)button.disabled=true;
      mutate('equip:'+id,'/api/shop/equip',{item_id:id}).then(()=>notify(item.name+' — надето для сетевых матчей')).catch(error=>{notify(error.message);renderShop();});
      return;
    }
    const available=Number(me.balance??me.chips??0);
    if(available<item.price){
      return showPurchase({product:item,title:item.name,copy:[item.description,'Цена '+num(item.price)+' ◈. На балансе '+num(available)+' ◈. До покупки осталось '+num(item.price-available)+' ◈.'].filter(Boolean).join(' ')});
    }
    showPurchase({product:item,title:item.name,copy:[item.description||item.rarity,item.price===0?'Бесплатно':num(item.price)+' лэйров · Баланс '+num(available),'Предмет останется в коллекции и не изменит игровые характеристики.'].join(' · '),signature:'purchase:'+id,path:'/api/shop/purchase',body:{item_id:id,expected_price:item.price},button:item.price===0?'Забрать бесплатно':'Купить за '+num(item.price)+' ◈',onSuccess:()=>notify('Теперь «'+item.name+'» в твоей коллекции. Можно надеть!')});
  }
  function openBox(id,forceEarned=false,batch=null) {
    if(!me||rewardBusy||purchaseBusy||rewardRequestPending)return;
    const box=catalog?.boxes?.find(b=>b.id===id);if(!box)return;
    const owned=(forceEarned||!box.free)&&me.stats?.cases?.[id]>0;
    if(forceEarned&&!owned){notify('Этот заработанный кейс уже открыт.');return;}
    if(!owned&&(box.earnedOnly||box.daily&&dailyInfo().used)){renderCases();return notify('Выбери заработанный кейс или посмотри содержимое.')}
    const promo=box.free&&!owned;
    const run=promo&&!box.daily&&batch?.total>1?batch:null;
    showPurchase({box,title:run?'Серия ×'+run.total+' · '+box.name:'Открыть '+box.name+'?',copy:owned?'Будет использован один заработанный кейс. За повтор получишь фрагменты и лэйры.':box.daily?'Один бесплатный выбор на все кейсы до обновления дня. За повтор получишь фрагменты. Заработанные кейсы останутся у тебя.':box.free?(run?'Каждый кейс открывай кнопкой «Следующий». ':'')+'Лэйры и заработанные кейсы останутся у тебя. За повтор предмета фрагменты не начисляются.':`Стоимость: ${num(box.price)} лэйров. Баланс: ${num(me.balance??me.chips)}. Вероятности указаны на карточке.`,signature:'box:'+id+(owned?':inventory':''),path:'/api/boxes/open',body:{box_id:id,use_inventory:owned,promo_only:!!promo},button:owned?'Открыть заработанный кейс':box.free?'Открыть бесплатно':'Открыть за '+num(box.price)+' ◈',onSuccess:result=>revealReward(result,{run})});
  }
  async function revealReward(result,{run=null,replay=false,recovered=false,preview=false,demoBox=null}={}) {
    if(rewardBusy)return;
    rewardAnimation?.dispose();rewardAnimation=null;
    series=run;rewardBusy=true;shownReward=result;$('#rewardClose').disabled=true;$('#rewardEquip').hidden=true;$('#rewardSkip').hidden=false;
    if(!preview)try{sessionStorage.setItem('leura.reward.pending.'+me.id,result.id);}catch{}
    const reel=$('#rewardReel'),box=demoBox||catalog?.boxes.find(b=>b.id===result.box_id);
    const items=(box?.rewards||[]).map(r=>(demoBox?window.LeuraPucks.items:catalog.items).find(i=>i.id===r.item_id)).filter(i=>i&&i.type!=='surround');
    const pool=items.length?items:[result.item],target=18;
    const sequence=Array.from({length:24},(_,i)=>i===target?result.item:pool[i%pool.length]);
    reel.innerHTML='<span class="reward-pointer" aria-hidden="true"></span><div class="reward-track">'+sequence.map((item,i)=>`<div class="reward-tile ${i===target?'chosen':''}" style="--item-color:${safeColor(item.color)};--rarity-color:${rarityColor(item)}">${art(item)}<b>${escape(item.name.split(' / ')[0])}</b><small>${escape(item.rarity)}</small></div>`).join('')+'</div>';
    showCaseStage(box,false);
    reel.className='reward-reel rolling';
    $('#rewardTitle').textContent=preview?'Предпросмотр':'Открытие кейса';
    $('#rewardCopy').textContent=preview?'Пример без выдачи предмета.':'Награда сохранена в коллекции.';
    const prefs=window.LeuraPreferences?.get()||{};
    // Case roulette is an explicit player-requested effect. Do not let OS reduced-motion
    // or a stale legacy `instant` preference silently turn the requested reel off.
    const duration=prefs.caseAnimation==='quick'?2000:5000;
    // A second tap on the old confirm position must not skip the opening.
    skipUnlockAt=performance.now()+500;
    const track=reel.querySelector('.reward-track'),tile=track.children[target];
    await new Promise(resolve=>{
      function finish(){rewardFinish=null;
        $('#rewardModal').dataset.phase='revealed';
        if(result.item.suite&&result.item.tier===3){
          $('#rewardModal').dataset.relic='mythic';
          window.LeuraRegalia.gleam(reel,result.item.id);
        }
        $('#rewardProduct').innerHTML=art(result.item);
        $('#rewardProduct').hidden=true;
        $('#caseOpeningStage').hidden=true;$('#rewardProgress').style.width='100%';
        reel.className='reward-reel settled';$('#rewardTitle').textContent=result.item.name;$('#rewardRarity').textContent=types[result.item.type]+' / '+result.item.rarity;$('#rewardRarity').style.color=rarityColor(result.item);
        $('#rewardCopy').textContent=result.duplicate?(result.currency==='daily'?'Повтор из кейса дня · +'+num(result.fragments)+' фрагм.':result.currency==='promo'?'Этот предмет уже есть в коллекции. За бесплатный повтор фрагменты и лэйры не начисляются.':`Повтор! +${num(result.fragments||0)} фрагментов и +${num(result.refund||0)} лэйров.`):'Предмет добавлен в коллекцию. Его можно надеть сейчас.';
        if(recovered||result.duplicate_request)$('#rewardCopy').textContent+=' Награда восстановлена из истории, повторного списания нет.';
        $('#rewardReceipt').textContent=`${replay?'ИЗ ИСТОРИИ · ':''}${stamp(result.at)} · ${receiptCost(result)} · #${String(result.id).slice(0,8)}`;
        const equipped=me?.equipped?.[result.item.type]===result.item.id,owned=!preview&&(me?.owned||[]).includes(result.item.id);
        if(preview){$('#rewardCopy').textContent='Предпросмотр. Открой кейс в аккаунте, чтобы добавить выпавший предмет в коллекцию.';$('#rewardReceipt').textContent='ПРЕДПРОСМОТР · '+(box?.name||'LEURA');}
        if(run)$('#rewardReceipt').textContent=run.n+' / '+run.total+' · '+$('#rewardReceipt').textContent;
        $('#rewardAgain').textContent=run&&run.n<run.total?'Следующий · '+(run.n+1)+'/'+run.total:'Ещё один кейс';
        $('#rewardAgain').hidden=preview||!box?.free||!me||box.daily||box.earnedOnly;$('#rewardEquip').hidden=!owned;$('#rewardEquip').disabled=equipped;$('#rewardEquip').textContent=equipped?'НАДЕТО ✓':'НАДЕТЬ';$('#rewardSkip').hidden=true;$('#rewardClose').disabled=false;rewardBusy=false;
        resolve();$('#rewardClose').focus();if(!replay){try{window.DaksiArena?.onReward?.();}catch{}}}
      rewardAnimation=window.LeuraRewardAnimation.create({reel,track,tile,progress:$('#rewardProgress'),stage:$('#caseOpeningStage'),duration,onFinish:finish});
      rewardFinish=rewardBusy?()=>rewardAnimation?.finish():null;
    });
    if(!preview){
      if(result.duplicate_request)await refresh().catch(()=>{});
      renderShop();
      void loadCases();
    }
  }
  $('#rewardAgain').addEventListener('click',()=>{
    const id=shownReward?.box_id;if(!id||rewardBusy||purchaseBusy||rewardRequestPending)return;
    if(!catalog?.boxes.find(x=>x.id===id)?.free)return notify('Обнови список бесплатных кейсов.');
    const next=series&&series.n<series.total?{...series,n:series.n+1}:null;
    $('#rewardAgain').disabled=true;try{closeModal('rewardModal');openBox(id,false,next);if(pendingPurchase)void confirmPurchase();}finally{$('#rewardAgain').disabled=false;}
  });
  async function equipReward(){
    const result=shownReward,button=$('#rewardEquip');if(!result||rewardBusy||button.disabled)return;
    button.disabled=true;button.textContent='СОХРАНЯЕМ…';
    try{await mutate('equip:'+result.item.id,'/api/shop/equip',{item_id:result.item.id});if(shownReward===result){button.textContent='НАДЕТО ✓';$('#rewardCopy').textContent='Оформление надето и сохранено в аккаунте. Готово к следующему матчу.';}}
    catch(error){if(shownReward===result){button.disabled=false;button.textContent='ПОВТОРИТЬ';$('#rewardCopy').textContent=error.message;}}
  }
  function setSupply(name) {
    if(!['items','cases','market','wallet','gifts'].includes(name))return;
    activeSupply=name;$('#arenaOnline').dataset.supply=name;if($('#supplyTitle'))$('#supplyTitle').textContent=({items:'Магазин',cases:'Кейсы',market:'Рынок',wallet:'Лэйры',gifts:'Подарки'})[name];
    for(const part of ['items','cases','market','wallet','gifts'])$('#supply'+part[0].toUpperCase()+part.slice(1)).hidden=part!==name;
    $$('button[data-supply]').forEach(button=>{button.classList.toggle('active',button.dataset.supply===name);button.setAttribute('aria-pressed',String(button.dataset.supply===name));});
    if(name==='items'&&catalog)renderShop();
    if(name==='market'){window.Vault42?.panel('lots');marketData=null;renderMarket();loadMarket();}
    if(name==='cases'){if(catalog)renderCases();galleryScroll=0;chooseCaseView(false);window.LeuraClubhouse?.show('vault','browse');loadCases();}
    window.LeuraClubhouse?.markNav();
  }
  function serviceRow(title,ready,status,copy) {
    const labels={webhook_configured:'адрес подтверждён',webhook_mismatch:'неверный адрес',confirmed:'подтверждена',unconfirmed:'не подтверждена',ready:'готов',polling:'получает команды',last_probe_passed:'проверка пройдена',disabled:'выключено',not_configured:'не настроено',error:'нет связи',retrying:'восстанавливает связь',stale_runtime:'нет свежего сигнала',stale_probe:'проверка устарела',assets_error:'ошибка файлов',api_only:'проверен только API',websocket_error:'ошибка WebSocket',unchecked:'не проверено',stopped:'остановлен',conflict:'конфликт запуска'};
    const failed=['error','assets_error','websocket_error','conflict'].includes(status);
    return `<div class="service-row"><span class="service-dot ${ready?'ready':failed?'error':'pending'}"></span><div><strong>${title} · ${labels[status]||'не проверено'}</strong><small>${escape(copy)}</small></div></div>`;
  }
  function renderDiagnostics() {
    const list=$('#networkStatusList');if(!list)return;
    const sdk=window.LeuraTelegramLoader?.status(),sdkReady=!!window.Telegram?.WebApp;
    list.innerHTML=(sdk?.expected||sdkReady?serviceRow('Интерфейс Telegram',sdkReady,sdkReady?'ready':'error',sdkReady?'SDK загружен. Авторизацию и покупки подтверждает сервер.':'Не удалось загрузить SDK Telegram. Повтори подключение.'):'')+serviceRow('Игровой сервер',connected,connected?'ready':'error',connected?'Соединение с API установлено. Сетевая физика рассчитывается на сервере.':lastError||'Ожидаем ответ сервера.')+
      serviceRow('Токен бота · Bot API',health?.bot?.ready,health?.bot?.status||'not_configured',health?.bot?.hint||'Токен бота не подключён.')+
      serviceRow('Бот · приём команд',health?.bot_runtime?.ready,health?.bot_runtime?.status||'not_configured',health?.bot_runtime?.hint||'Процесс приёма команд не запущен.')+
      (health?.bot_menu?serviceRow('Кнопка входа в игру',health.bot_menu.ready,health.bot_menu.status,health.bot_menu.hint):'')+
      serviceRow('Публичный HTTPS',health?.public_https?.ready,health?.public_https?.status||'not_configured',health?.public_https?.hint||'Публичный адрес не настроен. Локальная страница не подтверждает доступ с телефона.')+
      serviceRow('Реальные платежи',false,health?.payments?.enabled?'unchecked':'disabled',health?.payments?.enabled?'Конфигурация включена. Подтверждение покупки выполняется Telegram и сервером.':'Списания и платные подписки выключены.');
    $('#networkHelp').textContent=health?.public_https?.url?'Публичный адрес: '+health.public_https.url:'Локальный запуск подходит для проверки на компьютере. Доступ с телефона и открытие в Telegram проверяются отдельно после настройки HTTPS.';
  }
  async function diagnostics() {
    if ($('#settingsModal')) $('#settingsModal').hidden = true;
    renderDiagnostics();openModal('networkModal');
    try{health=await request('/api/connection-status',{timeout:45000});}catch(error){lastError=error.message;}
    renderDiagnostics();renderAccount();
  }
  async function loadAdmin() {
    if(!(me?.is_admin||me?.isAdmin)) { $('#adminUsers').innerHTML='<div class="empty-state">Этот раздел доступен только администратору.</div>';return; }
    const epoch=++adminRequest;
    try{
      const q=$('#adminSearch').value.trim();
      const [data,audit]=await Promise.all([request('/api/admin/users?q='+encodeURIComponent(q)),request('/api/admin/audit')]);
      if(epoch!==adminRequest)return;
      const filter=$('#adminFilter').value;
      const users=(data.users||[]).filter(user=>filter==='all'||(filter==='banned')===!!user.banned);
      $('#adminUsers').innerHTML=users.length?'<table class="admin-table"><thead><tr><th>Игрок</th><th>Рейтинг</th><th>Баланс</th><th>Статус</th><th>Действие</th></tr></thead><tbody>'+users.map(user=>`<tr><td>${escape(user.name)}<small>${escape(user.id)}</small></td><td>${num(user.rating)} RP<small>${escape(user.rankLabel||user.league)}</small></td><td>${num(user.balance)}</td><td>${user.banned?'Заблокирован':user.dev?'Тестовый':'Активен'}</td><td><button class="outline-button" data-admin-user="${escape(user.id)}" data-banned="${user.banned?'1':'0'}" ${user.id===me.id?'disabled':''}>${user.banned?'Разблокировать':'Блокировать'}</button></td></tr>`).join('')+'</tbody></table>':'<div class="empty-state">Игроки не найдены.</div>';
      $('#adminAudit').innerHTML=(audit.events||[]).slice(0,50).map(event=>`<div class="audit-row"><b>${escape(event.action)}</b><code>${escape(event.target)}</code><small>${stamp(event.created_at)} · ${escape(event.actor)}</small></div>`).join('')||'<div class="empty-state">Журнал пока пуст.</div>';
    }catch(error){if(epoch===adminRequest)$('#adminUsers').innerHTML=`<div class="empty-state">${escape(error.message)}</div>`;}
  }
  function navigate(next) { window.DaksiArena?.navigate?.(next); }
  async function openSection(section){
    if(!['lobby','profile','rating','shop','cases','market','wallet'].includes(section))return;
    if(section==='cases'&&location.protocol==='file:'){
      const items=window.LeuraPucks.items;
      const demoBox={id:'pitlane',name:'Пит-лейн',model:'titan',rewards:['fox','frog','vinyl','turbine','ninja','panther','koi','dragon'].map(id=>({item_id:'puck-'+id}))};
      return revealReward({id:'demo-pitlane',at:Date.now(),item:items.find(i=>i.id==='puck-turbine'),currency:'preview',spent:0},{preview:true,demoBox});
    }
    await window.LeuraOnline.ready;
    navigate(['shop','cases','market','wallet'].includes(section)?'online':section);
    if(section==='rating')await loadRating();
    if(['shop','cases','market','wallet'].includes(section)){setSupply(section==='shop'?'items':section);await loadShop();}
  }
  window.LeuraOnline={
    get token(){return token;},
    request,refresh,renderShop,
    async dress(gear){
      const r=await request('/api/shop/dress',{method:'POST',headers:{'Idempotency-Key':crypto.randomUUID()},body:{gear}});
      setAccount(r.user);window.dispatchEvent(new Event('leura:equipped-account'));renderShop();
    },
    getProfile:()=>me,getStyle,notify,navigate,openSection,
    getCatalog:()=>catalog,caseBackAction,dailyInfo,vaultArt,inspect:id=>selectServerItem(id,null,true),
    setConnection(value){connected=!!value;renderAccount();},
    ready:null
  };
  $('#onlinePurchaseConfirm')?.addEventListener('click',confirmPurchase);
  $('#giftForm')?.addEventListener('submit',event=>{
    event.preventDefault();if(giftBusy||!me)return;
    const id=$('#giftItem').value,recipient=$('#giftRecipient').value.trim();
    if(!id||!recipient)return;
    const item=catalog?.items?.find(i=>i.id===id);
    showPurchase({title:'Передать подарок?',copy:`${item?.name || id} будет передан аккаунту ${recipient}. Если предмет надет, сервер вернёт базовое оформление.`,signature:'gift:'+id+':'+recipient,path:'/api/gifts',body:{item_id:id,recipient_id:recipient},button:'Передать предмет',onSuccess:result=>{$('#giftStatus').textContent='Подарок передан: '+result.recipient.name;$('#giftRecipient').value='';notify('Подарок передан.');}});
  });

  $('#marketListingForm')?.addEventListener('submit',event=>{
    event.preventDefault();if(!me||purchaseBusy)return;
    const id=$('#marketItem').value,price=Number($('#marketPrice').value),item=catalog?.items?.find(i=>i.id===id);
    if(!id||!item)return notify('Выбери предмет из своей коллекции.');
    if(!Number.isSafeInteger(price)||price<1||price>1000000)return notify('Цена должна быть от 1 до 1 000 000 лэйров.');
    showPurchase({product:item,title:'Выставить предмет на рынок?',copy:item.name+' будет временно снят с твоей коллекции и выставлен за '+num(price)+' лэйров. Ты получишь всю сумму без комиссии. До покупки лот можно отменить.',signature:'market-list:'+id+':'+price,path:'/api/market/list',body:{item_id:id,price},button:'Выставить за '+num(price)+' ◈',onSuccess:async()=>{await loadMarket();window.Vault42?.panel('mine');notify('Предмет выставлен на рынок.');}});
  });
  document.addEventListener('click',event=>{
    const button=event.target.closest('button,[data-view]');if(!button)return;
    const next=window.DaksiArena?.resolveView?.(button.dataset.view,button)||button.dataset.view;
    if(next){
      if(!$('#networkModal').hidden)closeModal('networkModal');
      if(next==='rating')loadRating();if(next==='online'){setSupply('items');loadShop();}if(next==='admin')loadAdmin();if(next==='profile'){renderAchievements();void loadProfileCup();}
    }
    if(button.dataset.openSection)void openSection(button.dataset.openSection);
    if(button.dataset.supply)setSupply(button.dataset.supply);
    if(button.dataset.inspectItem)selectServerItem(button.dataset.inspectItem,button,true);
    if(button.dataset.serverItem)selectServerItem(button.dataset.serverItem,button);
    if(button.id==='caseBack')chooseCaseView(false,true);
    if(button.dataset.pickCase && catalog?.boxes.some(b=>b.id===button.dataset.pickCase)){
      packSize=1;selectedBox=button.dataset.pickCase;renderCases();chooseCaseView(true,true);
    }
    if(button.dataset.burst){
      packSize=Number(button.dataset.burst);
      document.querySelectorAll('[data-burst]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.burst===packSize)));
    }
    if(button.dataset.offer55&&me){
      const box=catalog.boxes.find(b=>b.id===button.dataset.offer55),o=box?.offer;
      const item=catalog.items.find(i=>i.id===o?.item_id);
      if(!item)return;
      if(me.balance<o.price)return notify('Не хватает '+num(o.price-me.balance)+' лэйров');
      showPurchase({product:item,title:item.name,copy:'Витрина «'+box.name+'» · получишь именно эту вещь. Кейс дня и запас сохранятся. Останется '+num(me.balance-o.price)+' лэйров.',
        signature:['showcase',box.id,o.day,o.item_id,o.price].join(':'),path:'/api/boxes/showcase',body:{box_id:box.id,item_id:o.item_id,day:o.day,expected_price:o.price},
        button:'Купить за '+num(o.price)+' L',onSuccess:()=>{notify('В коллекции · '+item.name);void loadCases()}});
    }
    if(button.dataset.openBox)openBox(button.dataset.openBox,button.dataset.useTicket==='true',{n:1,total:packSize});
    if(button.dataset.openEarnedBox)openBox(button.dataset.openEarnedBox,true);
    if(button.dataset.previewBox&&!rewardBusy){const box=catalog?.boxes.find(b=>b.id===button.dataset.previewBox),item=catalog?.items.find(i=>i.id===box?.rewards[0]?.item_id);if(item)revealReward({id:'preview-'+box.id,at:Date.now(),box_id:box.id,item,currency:'preview',spent:0},{preview:true});}
    if(button.dataset.replayReward&&!rewardBusy){const result=caseReceipts.get(button.dataset.replayReward);if(result)revealReward(result,{replay:true});}
    if(button.dataset.marketBuy){const listing=marketData?.listings?.find(x=>x.id===button.dataset.marketBuy);if(listing){const offer=catalog.items.find(i=>i.id===listing.item_id);showPurchase({product:listing.item,title:'Купить предмет?',copy:(offer?.for_sale&&offer.price<listing.price?'В магазине дешевле на '+num(listing.price-offer.price)+' ◈. ':'')+listing.item.name+' · продавец '+(listing.seller?.name||'игрок')+'. За покупку спишется '+num(listing.price)+' ◈.',signature:'market-buy:'+listing.id,path:'/api/market/buy',body:{listing_id:listing.id},button:'Купить за '+num(listing.price)+' ◈',onSuccess:async()=>{await loadMarket();notify('Покупка завершена. Предмет добавлен в коллекцию.');}});}}
    if(button.dataset.marketCancel){const listing=marketData?.mine?.find(x=>x.id===button.dataset.marketCancel);if(listing){showPurchase({product:listing.item,title:'Снять объявление?',copy:'Предмет '+listing.item.name+' вернётся в твою коллекцию. Деньги не списываются.',signature:'market-cancel:'+listing.id,path:'/api/market/cancel',body:{listing_id:listing.id},button:'Снять с продажи',onSuccess:async()=>{await loadMarket();notify('Объявление снято, предмет возвращён.');}});}}
    if(button.dataset.buyPack)payPack(button.dataset.buyPack);
    if(button.dataset.buyBox)payPack(button.dataset.buyBox,'box');
    if(button.dataset.equipTitle){button.disabled=true;mutate('title:'+button.dataset.equipTitle,'/api/profile/title',{title_id:button.dataset.equipTitle}).then(()=>notify('Титул выбран. Его увидит соперник перед матчем.')).catch(error=>{notify(error.message);renderAchievements();});}
    if(button.dataset.adminUser){
      const banned=button.dataset.banned==='1';
      showPurchase({title:banned?'Разблокировать игрока?':'Заблокировать игрока?',copy:`Аккаунт: ${button.dataset.adminUser}. Укажи причину — она сохранится в журнале действий.`,signature:'ban:'+button.dataset.adminUser+':'+(!banned),path:'/api/admin/ban',body:{user_id:button.dataset.adminUser,banned:!banned},requireReason:true,button:banned?'Разблокировать':'Заблокировать',onSuccess:()=>loadAdmin()});
    }
    switch(button.dataset.network){
      case'diagnostics':diagnostics();break;
      case'close-dialog':closeModal('networkModal');break;
      case'retry':
        button.disabled=true;bootstrap(true).then(()=>{renderDiagnostics();if(!$('#arenaRating').hidden)loadRating();if(!$('#arenaOnline').hidden)loadShop();}).finally(()=>button.disabled=false);break;
      case'refresh-rating':loadRating();break;
      case'refresh-shop':loadShop();break;
      case'refresh-cases':loadCases();break;
      case'refresh-market':loadMarket();break;
      case'cancel-purchase':if(!purchaseBusy){closeModal('onlinePurchaseModal');pendingPurchase=null;}break;
      case'close-reward':if(!rewardBusy)closeModal('rewardModal');break;
      case'skip-reward':if(performance.now()>=skipUnlockAt)rewardFinish?.();break;
      case'equip-reward':equipReward();break;
      case'plan-info':notify(button.dataset.plan+': продажа выключена. Цена, срок и окончательный набор оформления будут опубликованы перед запуском.');break;
      case'admin-refresh':loadAdmin();break;
    }
  });
  let searchTimer;
  $('#adminSearch')?.addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(loadAdmin,300);});
  $('#adminFilter')?.addEventListener('change',loadAdmin);
  $('#marketType')?.addEventListener('change',loadMarket);
  $('#marketSort')?.addEventListener('change',loadMarket);
  $('#marketSearch')?.addEventListener('input',renderMarket);
  $('#marketRarity')?.addEventListener('change',renderMarket);
  for(const id of ['catalogType','catalogRarity','catalogSearch'])$('#'+id)?.addEventListener('input',renderShop);
  for(const id of ['networkModal','onlinePurchaseModal','rewardModal'])$('#'+id)?.addEventListener('click',event=>{if(event.target.id!==id)return;if(id==='onlinePurchaseModal'&&purchaseBusy||id==='rewardModal'&&rewardBusy)return;closeModal(id);});
  document.addEventListener('keydown',event=>{
    const modal=['networkModal','onlinePurchaseModal','rewardModal'].map(id=>$('#'+id)).find(node=>node&&!node.hidden);if(!modal)return;
    if(event.key==='Escape'){event.stopImmediatePropagation();if(modal.id==='rewardModal'&&(rewardBusy||rewardRequestPending)){if(!rewardRequestPending)rewardFinish?.();return;}if(modal.id==='onlinePurchaseModal'&&purchaseBusy)return;closeModal(modal.id);}
    if(event.key==='Tab'){
      const list=[...modal.querySelectorAll('button:not(:disabled),input,select,[tabindex="0"]')].filter(node=>!node.hidden);
      if(!list.length)return;const first=list[0],last=list.at(-1);
      if(event.shiftKey&&document.activeElement===first){last.focus();event.preventDefault();}else if(!event.shiftKey&&document.activeElement===last){first.focus();event.preventDefault();}
    }
  },true);
  window.addEventListener('offline',()=>{connected=false;lastError='Интернет-соединение потеряно.';renderAccount();});
  window.addEventListener('online',()=>{if(!collection.hidden)void loadCollection();else refresh().catch(()=>{});});
  document.addEventListener('leura:match-end',()=>{refresh().then(()=>{if(!$('#arenaRating').hidden)loadRating();}).catch(()=>{});renderAchievements();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(!collection.hidden)void loadCollection();else if(token)refresh().catch(()=>{});}});
  window.addEventListener('leura:telegram-ready',()=>{if(!token&&!booting)window.LeuraOnline.ready=bootstrap();});
  window.LeuraOnline.ready=bootstrap();
})();

