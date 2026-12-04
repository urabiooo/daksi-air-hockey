'use strict';

const monthName = new Intl.DateTimeFormat('ru-RU', {month:'long', year:'numeric', timeZone:'UTC'});
const medals = ['Золото', 'Серебро', 'Бронза'];
function season(at = Date.now()) {
  const date = new Date(at);
  return {
    id: date.toISOString().slice(0, 7),
    title: 'Кубок месяца',
    month: monthName.format(date).replace(/ г\.$/, ''),
    endsAt: Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1),
    rewards: medals.map(title => ({title})),
    note: 'Победа в рейтинговом матче с людьми даёт 3 очка кубка, ничья — 1. В зачёт идут матчи до пятого гола или до конца времени. Три призёра получают медали в профиль.'
  };
}
function prefix(month, dev) { return 'cup:' + month + ':' + (dev ? 'dev:' : 'live:'); }

// Written alongside rating and history inside the existing once-only match transaction.
function entry(user, planned, hasBots) {
  const m = planned.record;
  if (hasBots || m.void || !['ranked','duo'].includes(m.mode) ||
      !['goals','timeout'].includes(m.reason) || ['repeated_pair','friendly'].includes(m.ratingRule)) return null;
  const month = season(m.at).id;
  const points = m.won ? 3 : m.draw ? 1 : 0;
  const old = user.stats.cup?.[month] || {points:0, wins:0, played:0};
  const next = {points:old.points + points, wins:old.wins + Number(m.won), played:old.played + 1,
    reached:points || !old.reached ? m.at : old.reached};
  planned.stats.cup = {...user.stats.cup, [month]:next};
  m.cupPoints = points;
  return [prefix(month, user.dev) + user.id, JSON.stringify({...next, id:user.id, name:user.name})];
}
const saveSQL = 'INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value';
async function standings(db, month, dev) {
  const start = prefix(month, dev);
  const rows = await db.prepare('SELECT value FROM meta WHERE key>=? AND key<?').all(start, start+'\uffff');
  return rows.map(r => JSON.parse(r.value)).filter(r => r.points > 0).sort((a,b) =>
    b.points - a.points || b.wins - a.wins || a.reached - b.reached || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  ).map((p,i) => ({...p, place:i+1}));
}
async function forUser(db, user, now = Date.now()) {
  const current = season(now), rows = await standings(db, current.id, user.dev);
  const awards = [];
  for (const month of Object.keys(user.stats.cup || {}).filter(m => m < current.id).sort().reverse()) {
    const winners = (await standings(db, month, user.dev)).slice(0, 3);
    const winner = winners.find(p => p.id === user.id);
    if (winner) awards.push({month, place:winner.place, title:medals[winner.place-1], points:winner.points});
  }
  const publicEntry = p => ({name:p.name, points:p.points, place:p.place});
  const mine = rows.find(p => p.id === user.id);
  return {...current, podium:rows.slice(0,3).map(publicEntry), own:mine ? publicEntry(mine) : null, awards};
}
module.exports = {season, entry, saveSQL, forUser};
