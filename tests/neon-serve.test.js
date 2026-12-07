'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const physics=require('../public/js/physics');
for(const scorer of ['blue','red']){
  test('Restart on the conceding half after '+scorer+' scores',()=>{
    const match=physics.createMatch({countdown:0,seed:15});
    const dir=scorer==='blue'?-1:1, board=match.board;
    match.serveNeeded=false;
    match.puck={x:board.width/2,y:dir<0?board.top-42:board.bottom+42,vx:0,vy:dir*1200};
    const events=physics.step(match);
    assert.equal(events.filter(event=>event.type==='goal').length,1);
    for(let i=0;i<physics.constants.tickRate+8;i++)physics.step(match);
    assert.equal(match.phase,'playing');
    assert.equal(match.score[scorer],1);
    assert.equal(match.puck.x,board.width/2);
    assert(Math.abs((match.puck.y-board.height/2)/(board.bottom-board.top)-dir*.11)<1e-7);
    assert.equal(Math.hypot(match.puck.vx,match.puck.vy),0);
  });
}
