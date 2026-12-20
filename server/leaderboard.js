'use strict';
const {displayName,parseProfile}=require('./identity');
const Ranks=require('../public/js/ranks');

// Both stores use one consistent snapshot, including the avatar privacy flag.
// The projection excludes private inventory, purchase and mission information.
const query=`SELECT u.id,u.name,u.telegram_name,u.rating,u.stats,u.title_id,m.value AS profile
 FROM users u LEFT JOIN meta m ON m.key=('profile:' || u.id)
 WHERE u.dev=? AND u.banned=0
 ORDER BY u.rating DESC,u.created_at ASC,u.id ASC LIMIT 100`;

function player(row,index){
 const profile=parseProfile(row.profile),name=displayName(row);
 const raw=JSON.parse(row.stats);
 const stats={};
 for(const field of ['matches','wins','losses','goalsFor','goalsAgainst','peakRating'])
   stats[field]=Number.isSafeInteger(raw[field])?raw[field]:0;
 stats.peakRating=Math.max(stats.peakRating,row.rating);
 const titles=Ranks.titles(stats);
 const title=titles.find(t=>t.id===row.title_id&&t.unlocked)||titles[0];
 const {league,division,rankLabel,color,stageOrdinal}=Ranks.rank(row.rating);
 return {
   id:row.id,rank:index+1,name,display_name:name,avatar_url:profile.hide_photo?'':profile.photo,
   rating:row.rating,dr:row.rating,league,division,rankLabel,color,stageOrdinal,
   stats,matches:stats.matches,wins:stats.wins,title:title.name
 };
}
module.exports={query,player};
