'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const physics = require('../server/physics');
const tactics = require('../public/js/tactics');
const expert = {speed:1370, reactionTicks:7, skill:1, error:12};

function position(body, x, y) {
  Object.assign(body,{x,y,targetX:x,targetY:y});
}
function attack(puckX, defenderX, defenderY) {
  const m = physics.createMatch({countdown:0, seed:1});
  m.serveNeeded=false;
  Object.assign(m.puck,{x:puckX,y:720,vx:0,vy:0});
  position(m.red,puckX,460);
  position(m.blue,defenderX,defenderY);
  const move=tactics.controller(physics,'red',expert,1);
  let banks=0;
  for (let i=0;i<360 && !m.score.red && !m.score.blue;i++) {
    const {vx}=m.puck;
    physics.step(m,1/120,move);
    if (vx*m.puck.vx<0 && (m.puck.x<110 || m.puck.x>890)) banks++;
  }
  return {score:m.score,banks};
}
test('An open goal produces a direct goal and a defender on the central lane produces a bank goal',()=>{
  assert.deepEqual(attack(500,810,1450),{score:{red:1,blue:0},banks:0});
  assert.deepEqual(attack(500,500,1350),{score:{red:1,blue:0},banks:1});
});
test('A defender on the left leaves a direct finish at the right post',()=>{
  assert.deepEqual(attack(620,380,1500),{score:{red:1,blue:0},banks:0});
  const m=physics.createMatch();
  assert(tactics.shot({x:620,y:720},m.board,[{x:380,y:1500,r:83}],43,1).goalX>500);
});
test('A keeper reads the rebound and saves a shot that otherwise scores',()=>{
  for (const active of [false,true]) {
    const m=physics.createMatch({countdown:0});
    m.serveNeeded=false;
    Object.assign(m.puck,{x:780,y:740,vx:850,vy:-1100});
    position(m.red,320,248);
    const move=active?tactics.controller(physics,'red',expert,1):undefined;
    for (let i=0;i<120;i++) physics.step(m,1/120,move);
    assert.equal(m.score.blue,active?0:1);
    if(active) assert(m.puck.vy>0 && m.puck.y>500);
  }
});
test('Two defenders cover different depths while the puck is in the other half',()=>{
  const m=physics.createMatch({mode:'duo',countdown:0});
  m.serveNeeded=false;
  Object.assign(m.puck,{x:960,y:1340,vx:0,vy:0});
  const first=tactics.controller(physics,'red',expert,1);
  const second=tactics.controller(physics,'red2',expert,3);
  for(let i=0;i<90;i++) physics.step(m,1/120,s=>{first(s);second(s);});
  assert(m.red2.y>m.red.y+physics.constants.malletRadius);
  assert(m.red.x>=m.board.goalLeft && m.red.x<=m.board.goalRight);
});
