'use strict';
const Physics = require('./physics');
const Tactics = require('../public/js/tactics');
const Ranks = require('../public/js/ranks');

// Virtual players live only in match metadata: no login, wallet or leaderboard row.
function profile(matchId, slot, rating, competitive=true) {
  rating = Math.max(0, Math.round(rating));
  const rank = Ranks.rank(rating);
  const skill = Math.min(1, (rank.tierIndex + (rank.division - 1) / rank.stages) / 9);
  const level = Math.min(10, rank.tierIndex + 1);
  const names=['Иней','Сапсан','Гранат','Вега','Сириус','Комета','Атлас','Шторм','Янтарь','Маяк','Оникс','Риф'];
  const hash=Array.from(matchId).reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,0);
  const name=names[(hash+['blue','red','blue2','red2'].indexOf(slot)*3)%names.length];
  return {id:`bot_${matchId}_${slot}`,is_bot:true,name,
    rating,...rank,bot_level:level,title:level>6?'Мастер борта':level>3?'В игре':'Первый лёд',titleColor:'#89b9e5',avatar_url:'',
    ai:!competitive?Tactics.club:{
      skill:Tactics.club.skill+(1-Tactics.club.skill)*skill,
      reactionTicks:Math.round(Tactics.club.reactionTicks-8*skill),
      speed:Tactics.club.speed+290*skill,error:Tactics.club.error-21*skill
    }};
}
function controller(bots) {
  const players = Object.entries(bots).map(([slot, bot]) =>
    Tactics.controller(Physics, slot, bot.ai, bot.bot_level + (slot.endsWith('2') ? 2 : 0)));
  return match => { for (const move of players) move(match); };
}
module.exports={profile,controller};
