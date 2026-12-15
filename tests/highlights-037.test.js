'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const P=require('../public/js/physics'),H=require('../public/js/highlights'),Art=require('../server/puck-art');
const {settlePlayer}=require('../server/match-rewards'),Modes=require('../public/js/modes');
function match(){
 const m=P.createMatch({seed:71,countdown:0});m.serveNeeded=false;
 H.attach(m,P.board(m),P.keys(m));return m;
}
test('An exact rail contact cannot teleport the puck across the rink',()=>{
 for(const edge of ['left','top']){
  const m=match(),p=m.puck;
  Object.assign(p,{x:225,y:880,vx:0,vy:0});p[edge==='left'?'x':'y']=m.board[edge]+P.constants.puckRadius;
  const before={...p};P.step(m);assert.deepEqual(p,before);
 }
});
test('Capture is independent of render frequency and has no effect on trajectories',()=>{
 function run(hz,tracked){
  const m=P.createMatch({seed:8,countdown:0});
  if(tracked)H.attach(m,m.board,P.keys(m));
  for(let i=0;i<8*hz;i++)P.step(m,1/hz);
  return [m.puck,m.blue,m.red,m.score,m.observer?.report(),m.observer?.replay()];
 }
 assert.deepEqual(run(30,true).slice(0,4),run(60,false).slice(0,4));
 assert.deepEqual(run(30,true),run(120,true));
});
test('A direct shot blocked near goal counts once. A bank goal keeps its own replay',()=>{
 const m=match(),o=m.observer;
 for(let i=1;i<=2000;i++){m.tick=i;o.sample();}
 Object.assign(m.puck,{x:500,y:1600,vx:0,vy:-1700});o.contact(m.blue,0,50);
 m.tick+=60;Object.assign(m.puck,{x:500,y:180,vx:100,vy:1230});o.contact(m.red,0,-1700);
 assert.equal(o.report().teams.red.saves,1);assert.equal(o.report().teams.blue.onTarget,1);
 o.rail();m.tick+=80;o.goal('red');
 assert.equal(o.report().goals.red,1);assert.equal(o.report().teams.red.onTarget,1);
 assert.deepEqual(Object.keys(o.replay().clips).sort(),['bank','goal','power','save']);
 assert.ok(o.replay().clips.bank.length<=66);
});
test('Puck goals follow last touch only and never grant ranked rewards in friendly games',()=>{
 const result={score:{blue:2,red:0},elapsed:80,reason:'goals',winner:'blue',pucks:{blue:'puck-apex'},metrics:{goals:{blue:1}}};
 const args={id:'fixture',at:10,result,mode:Modes.get('ranked'),slot:'blue',user:{rating:0,id:'a',stats:{matches:0,wins:0,draws:0,losses:0,xp:0,goalsFor:0,goalsAgainst:0}},opponents:[{id:'b',name:'B',rating:0}],previous:[],roll:{chance:.9,tier:.5}};
 assert.equal(settlePlayer(args).stats.puckGoals['puck-apex'],1);
 assert.equal(settlePlayer({...args,mode:Modes.get('friend')}).stats.puckGoals,undefined);
});
test('Finish validation rejects non-numeric and out of bounds selections',()=>{
 const user={owned:['puck-apex'],stats:{wins:14}};
 for(const arr of [[0,0,0,8],[1,2],['0',0,0,0],[4,2,3,7],null])assert.throws(()=>Art.update(user,'puck-apex',[],arr));
 const saved=JSON.parse(Art.update(user,'puck-apex',[],[3,4,4,7]));
 assert.equal(saved.wins,14);assert.deepEqual(saved.finishes['puck-apex'],[3,4,4,7]);
});
