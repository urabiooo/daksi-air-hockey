'use strict';
const Pucks = require('../public/js/pucks');
const { fail } = require('./store');

function validate(puck, stickers) {
  if (!Pucks.find(puck) || !Array.isArray(stickers) || stickers.length > 3) {
    fail(400, 'Выбери шайбу и до трёх наклеек.');
  }
  return stickers.map(entry => {
    const { shape, x, y, angle, size } = entry || {};
    if (!Pucks.stickers.includes(shape) || ![x,y,angle,size].every(Number.isFinite)
        || Math.abs(angle) > 180 || size < 12 || size > 46 || Math.hypot(x,y) + size / 2 > 48.01) {
      fail(400, 'Проверь размер и положение наклейки.');
    }
    return {shape,x,y,angle,size};
  });
}

function update(user, puck, stickers, finish) {
  if (!user.owned.includes(puck)) fail(403, 'Сначала получи эту шайбу.');
  const designs = {...user.stats.puckArt};
  if (stickers.length) designs[puck] = stickers;
  else delete designs[puck];
  const stats={...user.stats,puckArt:designs};
  if(finish!==undefined){
    if(!Pucks.validFinish(finish))fail(400,'Недоступное оформление.');
    stats.finishes={...stats.finishes,[puck]:finish};
  }
  return JSON.stringify(stats);
}
module.exports = {validate,update};
