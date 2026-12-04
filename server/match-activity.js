'use strict';
const Modes=require('../public/js/modes');
const LIMIT_MS=10000;
function create(physics,players,limitMs=LIMIT_MS){return {limitMs,players:Object.fromEntries(players.map(slot=>[slot,{lastTick:physics.playingTicks,x:physics[slot].targetX,y:physics[slot].targetY}]))};}
function moved(activity,physics,slot){
  const state=activity.players[slot],p=physics[slot];if(!state||!p)return;
  // Only a new validated target moving at least two logical pixels counts.
  // Pings, repeated coordinates and collision-driven paddle motion do not.
  if(Math.hypot(p.targetX-state.x,p.targetY-state.y)>=2){state.lastTick=physics.playingTicks;state.x=p.targetX;state.y=p.targetY;}
}
function status(activity,physics){return Object.entries(activity.players).map(([slot,s])=>({slot,side:Modes.team(slot),remaining_ms:Math.max(0,activity.limitMs-(physics.playingTicks-s.lastTick)*1000/120)}));}
function expired(activity,physics){return status(activity,physics).filter(p=>p.remaining_ms<=.001);}
module.exports={LIMIT_MS,create,moved,status,expired};
