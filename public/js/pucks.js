/* Shared cosmetic catalogue. The atlas index identifies artwork only. */
(function (root, build) {
  const api = build();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.LeuraPucks = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const rows = [
    ['panther','Ониксовая пантера','Золотая маска пантеры поверх чёрного обсидиана.','Легендарная',1150,'#e7b45b'],
    ['apex','Апекс','Шахматная эмаль и красная спица гоночного колеса.','Базовая',0,'#d55747'],
    ['fox','Медный лис','Острые уши и рыжая морда в медной оправе.','Редкая',260,'#e98b4a'],
    ['turbine','Турбина','Закрученные лопатки из дымчатого титана.','Эпическая',540,'#9aaec3'],
    ['lucky','Манэки','Фарфоровый кот с бирюзовыми глазами и красным ошейником.','Редкая',300,'#e9c2a7'],
    ['pop','Поп-звезда','Подмигивание, вишнёвая чёлка и заколка-звезда.','Эпическая',600,'#f084ab'],
    ['axolotl','Акси','Улыбка и сиреневые жабры в жемчужной эмали.','Редкая',280,'#af8fd7'],
    ['ninja','Белая тень','Ледяная маска и белый капюшон.','Эпическая',670,'#81bed8'],
    ['dragon','Магма','Дракон с раскалённой гривой на вулканическом стекле.','Мифическая',1650,'#e3753e'],
    ['corgi','Корж','Тёплая карамель, белые щёки и два больших уха.','Редкая',240,'#dfad73'],
    ['moon','Лунная орбита','Перламутровый месяц на синей звёздной эмали.','Эпическая',610,'#8dcfd5'],
    ['koi','Кои','Алая рыба и кобальтовые волны на белом фарфоре.','Легендарная',1050,'#df7c77'],
    ['frog','Болотный пилот','Лягушка-пилот в крупных графитовых очках.','Редкая',320,'#91b768'],
    ['mask','Кицунэ','Фестивальная маска с алым лаком и тонкой позолотой.','Легендарная',1100,'#c97776'],
    ['vinyl','Сторона Б','Чёрный винил, яркий центр и серебряная игла.','Эпическая',560,'#f19b54'],
    ['globe','Снежный шар','Северное сияние над елями под куполом зимнего шара.','Мифическая',1750,'#6ed0c9']
  ];
  const items = rows.map(([key,name,description,rarity,price,color],face) =>
    Object.freeze({id:'puck-'+key,type:'puck',name,description,rarity,price,color,face,collection:'Лица льда'}));
  const series=[
    ['Полярная звезда','Бронзовый луч','#ff965c','Редкая'],
    ['Мистраль','Мятная волна','#36e3ce','Редкая'],
    ['Синий лёд','Ионный поток','#4dafff','Эпическая'],
    ['Венец тумана','Аметистовая пыль','#c784ff','Эпическая'],
    ['Жар-птица','Огненные перья','#ff6248','Эпическая'],
    ['Затмение','Пепельная роза','#fa8dad','Легендарная'],
    ['Сердце реактора','Бирюзовый разряд','#59f3ff','Легендарная'],
    ['Страж рассвета','Полёт кометы','#8987ff','Легендарная'],
    ['Солнечный лев','Золотой шторм','#ffbd33','Мифическая'],
    ['Валькирия','Звёздный шлейф','#f0f8ff','Мифическая'],
    ['Абсолют',null,'#ff71ff','Мифическая']
  ];
  const trophy=(type,i,name,color,rarity)=>Object.freeze({
    id:type+'-league-'+(i+1),type,name,color,rarity,series:i+1,
    description:'Личный трофей за лучший рейтинг. Остаётся в твоей коллекции.',
    collection:'Трофеи лиг',price:0,leagueOnly:true,seasonExclusive:true
  });
  const prizes=series.map(([name,,color,rare],i)=>trophy('puck',i,name,color,rare));
  const trails=series.slice(0,10).map(([,name,color,rare],i)=>trophy('trail',i,name,color,rare));
  const all=[...items,...prizes],trophies=[...prizes,...trails];
  const byId = new Map(all.map(item => [item.id,item]));
  const starter = 'puck-apex';
  const find = id => byId.get(id);
  function matchFaces(cards) {
    const faces = Object.values(cards).filter(p=>!p.is_bot && find(p.puck) && (p.puck!==starter||p.stickers?.length||p.finish?.some(Boolean))).map(p=>p.puck);
    return faces.length ? [...new Set(faces)] : [starter];
  }
  const stickers = Object.freeze(['bolt','star','crown','cat','flame','heart','ice','ghost','planet','cherry','diamond','claw']);
  const trim={surface:['Эмаль','Карбон','Хром','Призма'],rim:['Сталь','Лазурь','Пурпур','Золото','Роза'],tail:['Экипировка','Лёд','Плазма','Сакура','Солнце'],goal:['Сверхновая','Чёрная дыра','Молния','Сакура','Иней','Дракон','Глитч','Пиксели']};
  function validFinish(f){
    return Array.isArray(f)&&f.length===4&&Object.values(trim).every((a,i)=>Number.isInteger(f[i])&&f[i]>=0&&f[i]<a.length);
  }
  return {items,all,trophies,trails,starter,find,matchFaces,stickers,trim,validFinish};
});
