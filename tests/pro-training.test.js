'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const P=require('../public/js/physics');
const T=require('../public/js/tactics');
const {createPracticeEngine}=require('../public/js/practice_socket');

test('Pro practice selection survives normalization and never leaks into another game',()=>{
  const {normalize}=require('../public/js/comfort');
  const g=createPracticeEngine(P);
  assert.equal(g.startFrame(2,normalize({aiLevel:'pro'}).aiLevel).snapshot.opponent,'DAKSI PRO');
  assert.equal(g.startFrame(3,'club').snapshot.opponent,'DAKSI AI');
});
test('Pro clears slow pucks at the rails and counters through a covered lane',()=>{
  for(const [x,y,vy] of [[150,700,0],[850,500,0],[500,170,0],[500,720,-450],[500,890,-1800]]){
    const m=P.createMatch({seed:1,countdown:0}),act=T.professional(P,1);
    m.serveNeeded=false;Object.assign(m.puck,{x,y,vy});
    for(let i=0;i<480&&!m.goalSequence;i++){
      const before={x:m.red.x,y:m.red.y};
      P.step(m,P.constants.fixedDt,act);
      if(!m.goalSequence)assert(Math.hypot(m.red.x-before.x,m.red.y-before.y)<=P.constants.malletMaxSpeed*P.constants.fixedDt+1e-6);
      if(!vy&&m.puck.y>980)break;
    }
    assert.equal(m.score.blue,0);
    if(vy)assert.equal(m.score.red,1);
    else assert(m.puck.y>980);
  }
});
test('Pro wins a seeded series against the previous hardest practice controller',()=>{
  let wins=0,scored=0,conceded=0;
  for(let seed=1;seed<=10;seed++){
    const m=P.createMatch({seed,countdown:2,duration:180});
    const red=T.professional(P,seed),blue=T.controller(P,'blue',{speed:1370,reactionTicks:7,skill:1,error:12},seed+20);
    const act=s=>{red(s);blue(s)};
    for(let i=0;i<4500&&m.phase!=='ended';i++)P.step(m,.05,act);
    assert.equal(m.phase,'ended');
    if(m.winner==='red')wins++;
    scored+=m.score.red;conceded+=m.score.blue;
  }
  assert(wins>=7&&scored>conceded*2,{wins,scored,conceded}.toString());
});
