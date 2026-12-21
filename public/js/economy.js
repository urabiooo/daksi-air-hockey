
/* Local practice cosmetics. These credits have no cash/Stars value and are not
 * authoritative multiplayer currency. Every API returns independent objects.
 * create(storage[, {now: () => milliseconds}]); storage is Storage-compatible.
 * purchase(id), equip(id), recordMatch({id,won,scoreFor,scoreAgainst}) return
 * {ok:true,...} or {ok:false,code,error}; no user-controlled item prices.
 */
(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./pucks') : root.LeuraPucks);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.DaksiArenaEconomy = api;
})(typeof window !== 'undefined' ? window : globalThis, function (Pucks) {
  'use strict';
  const VERSION = 1, STORAGE_KEY = 'daksi.leura.practice.v1';
  const DAILY_LIMIT = 20, MAX_RECEIPTS = 10000;
  const DEFAULTS = { paddle: 'paddle-ion', trail: 'trail-clean', arena: 'arena-graphite', puck:Pucks.starter };
  const CATALOG = [
    {id:'paddle-ion',type:'paddle',name:'ION / Original',description:'Твой первый удар. Чистый электрический синий.',price:0,color:'#58c9ff',rarity:'Базовая'},
    {id:'paddle-volt',type:'paddle',name:'VOLT / Acid',description:'Кислотный лайм. Заметен с любого края арены.',price:400,color:'#d4ff44',rarity:'Редкая'},
    {id:'paddle-cryo',type:'paddle',name:'CRYO / Ice',description:'Холодный белый корпус с ледяным свечением.',price:650,color:'#defaff',rarity:'Эпическая'},
    {id:'paddle-solar',type:'paddle',name:'SOLAR / Ember',description:'Раскалённый оранжевый. Стиль для смелой игры.',price:900,color:'#ff8759',rarity:'Легендарная'},
    {id:'trail-clean',type:'trail',name:'CLEAR / Clean',description:'Минимальный след. Ничего лишнего на поле.',price:0,color:'#90a1b5',rarity:'Базовая'},
    {id:'trail-photon',type:'trail',name:'PHOTON / Blue',description:'Световой шлейф за движением шайбы.',price:200,color:'#63d9ff',rarity:'Редкая'},
    {id:'trail-plasma',type:'trail',name:'PLASMA / Violet',description:'Фиолетовая дуга каждого ускорения.',price:450,color:'#bd90ff',rarity:'Эпическая'},
    {id:'trail-flare',type:'trail',name:'FLARE / Neon',description:'Яркий лаймовый след. Удары с характером.',price:700,color:'#d4ff44',rarity:'Легендарная'},
    {id:'arena-graphite',type:'arena',name:'GRAPHITE / Home',description:'Оригинальная тёмная арена DAKSI.',price:0,color:'#182b3b',rarity:'Базовая'},
    {id:'arena-dusk',type:'arena',name:'DUSK / Violet',description:'Глубокая фиолетовая площадка вечерней серии.',price:350,color:'#302447',rarity:'Редкая'},
    {id:'arena-frost',type:'arena',name:'FROST / Blue',description:'Холодная синяя поверхность и ледяное настроение.',price:600,color:'#143a50',rarity:'Эпическая'},
    {id:'arena-circuit',type:'arena',name:'CIRCUIT / Green',description:'Тёмный зелёный корт для собственной коллекции.',price:850,color:'#183b31',rarity:'Легендарная'}
  ];
  CATALOG.push(...[{"id": "paddle-nova", "type": "paddle", "name": "NOVA / Core", "description": "Розовый титан. Контрастный обод и матовый корпус.", "price": 550, "color": "#fa8fae", "rarity": "Редкая", "collection": "NOVA"}, {"id": "trail-nova", "type": "trail", "name": "NOVA / Flow", "description": "Розовый титан. Короткий аккуратный след без вспышек.", "price": 380, "color": "#fa91cf", "rarity": "Редкая", "collection": "NOVA"}, {"id": "arena-nova", "type": "arena", "name": "NOVA / Court", "description": "Розовый титан. Спокойное покрытие с читаемой разметкой.", "price": 460, "color": "#38253b", "rarity": "Редкая", "collection": "NOVA"}, {"id": "paddle-cobalt", "type": "paddle", "name": "COBALT / Core", "description": "Кобальт. Контрастный обод и матовый корпус.", "price": 700, "color": "#7b9fff", "rarity": "Эпическая", "collection": "COBALT"}, {"id": "trail-cobalt", "type": "trail", "name": "COBALT / Flow", "description": "Кобальт. Короткий аккуратный след без вспышек.", "price": 480, "color": "#6aa6ff", "rarity": "Эпическая", "collection": "COBALT"}, {"id": "arena-cobalt", "type": "arena", "name": "COBALT / Court", "description": "Кобальт. Спокойное покрытие с читаемой разметкой.", "price": 590, "color": "#1b2945", "rarity": "Эпическая", "collection": "COBALT"}, {"id": "paddle-jade", "type": "paddle", "name": "JADE / Core", "description": "Нефрит. Контрастный обод и матовый корпус.", "price": 800, "color": "#75dcb0", "rarity": "Эпическая", "collection": "JADE"}, {"id": "trail-jade", "type": "trail", "name": "JADE / Flow", "description": "Нефрит. Короткий аккуратный след без вспышек.", "price": 560, "color": "#79e2ba", "rarity": "Эпическая", "collection": "JADE"}, {"id": "arena-jade", "type": "arena", "name": "JADE / Court", "description": "Нефрит. Спокойное покрытие с читаемой разметкой.", "price": 680, "color": "#18392f", "rarity": "Эпическая", "collection": "JADE"}, {"id": "paddle-copper", "type": "paddle", "name": "COPPER / Core", "description": "Медная серия. Контрастный обод и матовый корпус.", "price": 600, "color": "#dbac78", "rarity": "Редкая", "collection": "COPPER"}, {"id": "trail-copper", "type": "trail", "name": "COPPER / Flow", "description": "Медная серия. Короткий аккуратный след без вспышек.", "price": 420, "color": "#f6be75", "rarity": "Редкая", "collection": "COPPER"}, {"id": "arena-copper", "type": "arena", "name": "COPPER / Court", "description": "Медная серия. Спокойное покрытие с читаемой разметкой.", "price": 510, "color": "#392c22", "rarity": "Редкая", "collection": "COPPER"}, {"id": "paddle-eclipse", "type": "paddle", "name": "ECLIPSE / Core", "description": "Затмение. Контрастный обод и матовый корпус.", "price": 1100, "color": "#ae98eb", "rarity": "Легендарная", "collection": "ECLIPSE"}, {"id": "trail-eclipse", "type": "trail", "name": "ECLIPSE / Flow", "description": "Затмение. Короткий аккуратный след без вспышек.", "price": 770, "color": "#baa1fc", "rarity": "Легендарная", "collection": "ECLIPSE"}, {"id": "arena-eclipse", "type": "arena", "name": "ECLIPSE / Court", "description": "Затмение. Спокойное покрытие с читаемой разметкой.", "price": 930, "color": "#25213b", "rarity": "Легендарная", "collection": "ECLIPSE"}, {"id": "paddle-tide", "type": "paddle", "name": "TIDE / Core", "description": "Прилив. Контрастный обод и матовый корпус.", "price": 650, "color": "#79e1ed", "rarity": "Редкая", "collection": "TIDE"}, {"id": "trail-tide", "type": "trail", "name": "TIDE / Flow", "description": "Прилив. Короткий аккуратный след без вспышек.", "price": 450, "color": "#8aeaf0", "rarity": "Редкая", "collection": "TIDE"}, {"id": "arena-tide", "type": "arena", "name": "TIDE / Court", "description": "Прилив. Спокойное покрытие с читаемой разметкой.", "price": 550, "color": "#153a3d", "rarity": "Редкая", "collection": "TIDE"}, {"id": "paddle-royal", "type": "paddle", "name": "ROYAL / Core", "description": "Королевская серия. Контрастный обод и матовый корпус.", "price": 1500, "color": "#e4c678", "rarity": "Легендарная", "collection": "ROYAL"}, {"id": "trail-royal", "type": "trail", "name": "ROYAL / Flow", "description": "Королевская серия. Короткий аккуратный след без вспышек.", "price": 1050, "color": "#f5da8f", "rarity": "Легендарная", "collection": "ROYAL"}, {"id": "arena-royal", "type": "arena", "name": "ROYAL / Court", "description": "Королевская серия. Спокойное покрытие с читаемой разметкой.", "price": 1270, "color": "#343025", "rarity": "Легендарная", "collection": "ROYAL"}, {"id": "paddle-aurora", "type": "paddle", "name": "AURORA / Core", "description": "Северное сияние. Контрастный обод и матовый корпус.", "price": 1800, "color": "#b4f7de", "rarity": "Мифическая", "collection": "AURORA"}, {"id": "trail-aurora", "type": "trail", "name": "AURORA / Flow", "description": "Северное сияние. Короткий аккуратный след без вспышек.", "price": 1260, "color": "#b7fae7", "rarity": "Мифическая", "collection": "AURORA"}, {"id": "arena-aurora", "type": "arena", "name": "AURORA / Court", "description": "Северное сияние. Спокойное покрытие с читаемой разметкой.", "price": 1530, "color": "#193236", "rarity": "Мифическая", "collection": "AURORA"}]);
  CATALOG.push(...[
  {
    "id": "surround-club",
    "type": "surround",
    "name": "Клубный зал",
    "description": "Домашняя арена клуба. Зимой её украшают еловые ветви, ленты и латунные накладки.",
    "price": 0,
    "color": "#67727c",
    "rarity": "Базовая",
    "collection": "Полярная ночь"
  },
  {
    "id": "surround-pines",
    "type": "surround",
    "name": "Еловый двор",
    "description": "Лакированное дерево, еловые ветви и золотой колокольчик. В центре корта выгравирована ель.",
    "price": 800,
    "color": "#67b799",
    "rarity": "Эпическая",
    "collection": "Полярная ночь"
  },
  {
    "id": "surround-auroralake",
    "type": "surround",
    "name": "Полярное сияние",
    "description": "Кристаллы в бортах, горный знак в центре и лёд вокруг стола.",
    "price": 1600,
    "color": "#9b8dff",
    "rarity": "Легендарная",
    "collection": "Полярная ночь"
  },
  {
    "id": "surround-gala",
    "type": "surround",
    "name": "Бальный павильон",
    "description": "Золочёные веера, бордовая отделка и паркет бального зала.",
    "price": 2600,
    "color": "#e9bd71",
    "rarity": "Мифическая",
    "collection": "Полярная ночь"
  },
  {
    "id": "paddle-ribbon",
    "type": "paddle",
    "name": "Рубиновая лента",
    "description": "Рождественский лак и тонкая золотая окантовка.",
    "price": 450,
    "color": "#cf4056",
    "rarity": "Редкая",
    "collection": "Полярная ночь"
  },
  {
    "id": "trail-snow",
    "type": "trail",
    "name": "Снежная пыль",
    "description": "Короткий серебристый шлейф на льду.",
    "price": 500,
    "color": "#b9e9fb",
    "rarity": "Редкая",
    "collection": "Полярная ночь"
  },
  {
    "id": "arena-solstice",
    "type": "arena",
    "name": "После полуночи",
    "description": "Глубокий еловый цвет зимнего корта.",
    "price": 900,
    "color": "#276052",
    "rarity": "Эпическая",
    "collection": "Полярная ночь"
  }
]);
  const glass = typeof module === 'object' && module.exports ? require('./glass_catalog') : window.LeuraGlass;
  CATALOG.push(...Pucks.items,...Pucks.trophies,...glass.items);

  // LEURA polar path: award-only items, never available for purchase or crafting.
  CATALOG.push(
   {id:'paddle-season-glacier',type:'paddle',name:'GLACIER / Полюс',description:'Ледяная бита первого сезона с серебряным ободом.',rarity:'Эпическая',price:0,color:'#b7efff',collection:'Ледовый путь',seasonExclusive:'polar-path-2026-01'},
   {id:'trail-season-comet',type:'trail',name:'COMET / Метеор',description:'Светящийся лазурный след, доступный только за уровни сезона.',rarity:'Легендарная',price:0,color:'#6cd8fd',collection:'Ледовый путь',seasonExclusive:'polar-path-2026-01'},
   {id:'paddle-season-crown',type:'paddle',name:'CROWN / Айсберг',description:'Королевский мороз: глубокий ультрамарин и золотая отделка.',rarity:'Легендарная',price:0,color:'#a9a5fd',collection:'Ледовый путь',seasonExclusive:'polar-path-2026-01'},
   {id:'trail-season-aurora',type:'trail',name:'AURORA / Полярное сияние',description:'Финальный мифический след ледового пути.',rarity:'Мифическая',price:0,color:'#b3ffe2',collection:'Ледовый путь',seasonExclusive:'polar-path-2026-01'}
  );

  CATALOG.push(...(typeof module==='object'&&module.exports?require('./regalia'):window.LeuraRegalia).items);
  const byID = new Map(CATALOG.map(item => [item.id, item]));
  const clone = value => JSON.parse(JSON.stringify(value));
  const integer = (n, max=1000000000) => Number.isSafeInteger(n) && n >= 0 && n <= max;
  const fail = (code,error) => ({ok:false,code,error});
  const getCatalog = () => clone(CATALOG);
  function initial() {
    return {version:VERSION,balance:600,inventory:Object.values(DEFAULTS),equipped:{...DEFAULTS},stats:{matches:0,wins:0,goalsFor:0,goalsAgainst:0,xp:0,level:1},history:[],receipts:[],day:'',rewardedToday:0};
  }
  function validate(raw) {
    if (!raw || raw.version !== VERSION || !integer(raw.balance) || !raw.stats || !Array.isArray(raw.inventory) || !raw.equipped) return null;
    if (!Array.isArray(raw.receipts) || raw.receipts.length>MAX_RECEIPTS || raw.receipts.some(id => typeof id!=='string' || !id.length || id.length>128)) return null;
    if (new Set(raw.receipts).size!==raw.receipts.length) return null;
    if (!Array.isArray(raw.history) || raw.history.length>20 || typeof raw.day!=='string' || !integer(raw.rewardedToday,DAILY_LIMIT)) return null;
    if (!['matches','wins','goalsFor','goalsAgainst','xp'].every(key=>integer(raw.stats[key])) || raw.stats.wins>raw.stats.matches || raw.stats.matches!==raw.receipts.length) return null;
    const inventory=[...new Set([...Object.values(DEFAULTS),...raw.inventory.filter(id=>byID.has(id))])];
    const equipped={...DEFAULTS};
    for (const kind of [...Object.keys(DEFAULTS),'surround']) if (inventory.includes(raw.equipped[kind]) && byID.get(raw.equipped[kind])?.type===kind) equipped[kind]=raw.equipped[kind];
    const history=raw.history.filter(m=>m && typeof m.id==='string' && raw.receipts.includes(m.id) && typeof m.won==='boolean' && integer(m.scoreFor,5) && integer(m.scoreAgainst,5) && integer(m.reward,80) && Number.isFinite(m.at));
    return {version:VERSION,balance:raw.balance,inventory,equipped,stats:{...raw.stats,level:Math.floor(raw.stats.xp/300)+1},history,receipts:raw.receipts.slice(),day:raw.day,rewardedToday:raw.rewardedToday};
  }
  function create(storage, options={}) {
    const offer=item=>options.freeCosmetics?{...item,price:0}:item;
    const now=options.now || Date.now;
    let state=initial(), persistence=true, recovery=false;
    function load() {
      // Retain the in-memory session if a storage write failed.
      if (!persistence) return;
      try {
        const text=storage?.getItem(STORAGE_KEY);
        if (text) {
          if (text.length>2500000) {recovery=true;persistence=false;return;}
          let parsed;try{parsed=validate(JSON.parse(text));}catch{}
          if(parsed)state=parsed;else{recovery=true;persistence=false;}
        }
      } catch (_) { persistence=false; }
    }
    function save() {
      // Keep incompatible/corrupted source bytes intact until the user explicitly imports valid data.
      if(recovery){persistence=false;return;}
      try {
        if (!storage?.setItem) throw new Error('No storage');
        storage.setItem(STORAGE_KEY,JSON.stringify(state));persistence=true;
      } catch (_) { persistence=false; }
    }
    load();save();
    function getState() {
      return clone({...state,persistence,recovery,localOnly:true,currency:'Тренировочные фишки',dailyLimit:DAILY_LIMIT});
    }
    function purchase(id) {
      const base=byID.get(id),item=base&&offer(base);
      if (!item) return fail('UNKNOWN_ITEM','Предмет не найден.');
      if(item.seasonExclusive)return fail('SEASON_REWARD','Этот предмет можно получить только за уровни Ледового пути.');
      load();
      if (state.inventory.includes(id)) return fail('ALREADY_OWNED','Этот предмет уже в твоей коллекции.');
      if (state.balance<item.price) return fail('INSUFFICIENT_FUNDS','Не хватает фишек. Заверши тренировочные матчи.');
      state.balance-=item.price;state.inventory.push(id);save();
      return {ok:true,item:clone(item),spent:item.price,balance:state.balance,persistence};
    }
    function equip(id) {
      const base=byID.get(id),item=base&&offer(base);
      if (!item) return fail('UNKNOWN_ITEM','Предмет не найден.');
      load();
      if (!state.inventory.includes(id)) return fail('NOT_OWNED','Сначала добавь предмет в свою коллекцию.');
      state.equipped[item.type]=id;save();
      return {ok:true,item:clone(item),equipped:{...state.equipped},persistence};
    }
    function recordMatch(match) {
      if (!match || typeof match.id!=='string' || !match.id.length || match.id.length>128 || typeof match.won!=='boolean' || !integer(match.scoreFor,5) || !integer(match.scoreAgainst,5) || Math.max(match.scoreFor,match.scoreAgainst)!==5 || match.scoreFor===match.scoreAgainst || match.won!==(match.scoreFor>match.scoreAgainst)) return fail('INVALID_MATCH','Награда доступна только за завершённый матч до пяти голов.');
      load();
      if (state.receipts.includes(match.id)) return {ok:true,duplicate:true,reward:0,balance:state.balance};
      if (state.receipts.length>=MAX_RECEIPTS) return fail('HISTORY_LIMIT','Достигнут предел локального профиля. Экономика тренировок приостановлена.');
      const at=now();
      if (!Number.isFinite(at) || at<0 || at>8640000000000000) return fail('INVALID_CLOCK','Не удалось определить время матча.');
      const day=new Date(at).toISOString().slice(0,10);
      if (state.day!==day) {state.day=day;state.rewardedToday=0;}
      const reward=state.rewardedToday<DAILY_LIMIT ? (match.won?80:30) : 0;
      if (reward) state.rewardedToday++;
      state.balance=Math.min(1000000000,state.balance+reward);
      state.stats.matches++;state.stats.wins+=Number(match.won);
      state.stats.goalsFor+=match.scoreFor;state.stats.goalsAgainst+=match.scoreAgainst;
      state.stats.xp+=reward;state.stats.level=Math.floor(state.stats.xp/300)+1;
      const receipt={id:match.id,won:match.won,scoreFor:match.scoreFor,scoreAgainst:match.scoreAgainst,reward,at};
      state.receipts.push(match.id);state.history.unshift(receipt);state.history=state.history.slice(0,20);save();
      return {ok:true,duplicate:false,reward,balance:state.balance,level:state.stats.level,dailyCapped:reward===0,persistence};
    }
    function importProgress(raw) {
      const parsed=validate(raw?.kind==='leura-practice'?raw.data:raw);
      if(!parsed)return fail('INVALID_SAVE','Файл не является совместимым тренировочным профилем LEURA.');
      try{const old=storage?.getItem(STORAGE_KEY);if(old)storage.setItem(STORAGE_KEY+'.backup',old);}catch{return fail('BACKUP_FAILED','Не удалось сохранить резервную копию старого профиля.');}
      state=parsed;recovery=false;persistence=true;save();return {ok:true,persistence};
    }
    function exportProgress(){return {kind:'leura-practice',exportedAt:now(),data:clone(state)};}
    return {getState,purchase,equip,recordMatch,getCatalog:()=>getCatalog().filter(item=>!item.seasonExclusive).map(offer),importProgress,exportProgress};
  }
  return {VERSION,STORAGE_KEY,DAILY_LIMIT,create,getCatalog};
});

