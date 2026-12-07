(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.LeuraTactics = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function clearance(a, b, blocker, puckRadius) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = clamp(((blocker.x-a.x)*dx + (blocker.y-a.y)*dy)/(dx*dx+dy*dy || 1), 0, 1);
    return Math.hypot(a.x+t*dx-blocker.x, a.y+t*dy-blocker.y) - blocker.r - puckRadius;
  }

  function shot(p, board, blockers, radius, skill) {
    const middle = board.width/2, edge = board.goalWidth/2-board.post-radius-6;
    const goals = [middle, middle-edge, middle+edge];
    let best;
    for (const goalX of goals) {
      const goal = {x:goalX, y:board.bottom};
      const rails = skill >= .55 ? [null, board.left+radius, board.right-radius] : [null];
      for (const rail of rails) {
        let aim = goal;
        if (rail !== null) {
          const fraction = (rail-p.x)/(2*rail-goalX-p.x);
          if (fraction < .08 || fraction > .88) continue;
          aim = {x:rail, y:p.y+(goal.y-p.y)*fraction};
        }
        let space = 85;
        for (const b of blockers) {
          space = Math.min(space, clearance(p, aim, b, radius));
          if (aim !== goal) space = Math.min(space, clearance(aim, goal, b, radius));
        }
        const length = distance(p,aim)+distance(aim,goal);
        const score = space - .025*length - (rail === null ? 0 : 21) - .015*Math.abs(goalX-middle);
        if (!best || score > best.score) best = {aim, goalX, score, bank:rail!==null};
      }
    }
    return best;
  }

  function reflect(x, lo, hi) {
    const span = hi-lo, f = ((x-lo)%(2*span)+2*span)%(2*span);
    return lo + Math.min(f,2*span-f);
  }

  function controller(physics, slot, ai, seed) {
    const C = physics.constants, blue = slot.startsWith('blue');
    const team = blue ? 'blue' : 'red', other = blue ? 'red' : 'blue';
    let target, next = 0, goalSequence = -1, strokeSpeed=ai.speed;
    return function move(m) {
      const b = m[slot], c = m.board;
      const flipX = x => blue ? c.width-x : x, flipY = y => blue ? c.height-y : y;
      if (!target || m.tick >= next || goalSequence !== m.goalSequence) {
        goalSequence = m.goalSequence;
        strokeSpeed=ai.speed;
        next = m.tick + ai.reactionTicks;
        const view = a => ({x:flipX(a.x), y:flipY(a.y)});
        const own = view(b), p = view(m.puck), mate = m[slot===team ? team+'2' : team];
        const vx = blue ? -m.puck.vx : m.puck.vx, vy = blue ? -m.puck.vy : m.puck.vy;
        const r = C.puckRadius, R = C.malletRadius, half = c.height/2;
        const delta = mate ? distance(own,p)-distance(view(mate),p) : -Infinity;
        const attacker = delta < -20 || (delta <= 20 && slot===team);
        const guardY = c.top+R+87, guardTime = (guardY-p.y)/vy;
        const crossing = reflect(p.x+vx*clamp(Number.isFinite(guardTime)?guardTime:0,0,1.2),c.left+r,c.right-r);
        const danger = vy < -250 && guardTime >= 0 && guardTime <= .35+.65*ai.skill &&
          crossing > c.goalLeft-R && crossing < c.goalRight+R;
        let x = clamp(c.width/2+(p.x-c.width/2)*.4,c.goalLeft+25,c.goalRight-25), y = guardY;
        // Singles players step up behind their own attack. A countershot can
        // catch the mallet out of position while it recovers at its real speed.
        if (!mate && p.y >= half && !danger) {
          const pressure = clamp((p.y-half)/240,0,1);
          x = c.width/2+(p.x-c.width/2)*(.4+.38*pressure);
          y = guardY+(half-R-guardY)*pressure*(1.06-.40*ai.skill);
        }
        if (mate && attacker && p.y >= half-40) {
          x = c.width/2 + (p.x >= c.width/2 ? 1 : -1)*c.goalWidth*.44;
          y = guardY + R*2.1;
        }
        let striking=false;
        if (danger && (!mate || !attacker)) {
          x = crossing; y = guardY;
        } else if (attacker && p.y >= c.top && p.y < half+r-2) {
          striking=true;
          const lead = clamp(distance(own,p)/ai.speed*.32,0,.12);
          const contact = {x:reflect(p.x+vx*lead,c.left+r,c.right-r), y:clamp(p.y+vy*lead,c.top+r,half-25)};
          const blockers = [m[other],m[other+'2'],mate].filter(Boolean).map(v=>({...view(v),r:R}));
          for (const obstacle of c.obstacles) blockers.push({...view(obstacle),r:obstacle.r});
          const {aim} = shot(contact,c,blockers,r,ai.skill);
          // Aim errors belong at the goal. Moving the mallet sideways during the
          // approach used to knock a stationary puck away before the intended shot.
          const aimX=aim.x+Math.sin(seed*.71+m.goalSequence*2.4)*ai.error;
          const len=Math.hypot(aimX-contact.x,aim.y-contact.y);
          const ux=(aimX-contact.x)/len,uy=(aim.y-contact.y)/len;
          const dx=own.x-contact.x, dy=own.y-contact.y;
          const behind=-(dx*ux+dy*uy), lateral=dx*uy-dy*ux;
          if (behind > (R+r)*.55 && Math.abs(lateral) < (R+r)*.48) {
            x=contact.x+ux*(R+r); y=contact.y+uy*(R+r);
            // A clean backswing leads to a committed strike. The bot must
            // finish the swing before picking a new target, just like a player.
            if(behind>R+r && Math.abs(lateral)<(R+r)*.36){
              strokeSpeed=Math.min(C.malletMaxSpeed,ai.speed*(1.20+.70*ai.skill));
              next=m.tick+Math.min(44,Math.max(ai.reactionTicks,Math.ceil((behind+R)*C.tickRate/strokeSpeed)));
            }
          } else {
            x=contact.x-ux*(R+r+22); y=contact.y-uy*(R+r+22);
            if (behind < 15 && distance(own,contact)<2.6*(R+r)) {
              const side = contact.x<c.left+2*R ? 1 : contact.x>c.right-2*R ? -1 : lateral>=0 ? 1 : -1;
              x+=side*uy*(R+r); y-=side*ux*(R+r);
            }
            // At the end rail there is no room for a backswing. Sweep out sideways.
            if (p.y<c.top+R+r && Math.abs(own.x-p.x)>R*.7) {x=p.x;y=p.y+25;}
          }
        }
        x+=(striking ? .60 : 1)*Math.sin(m.tick*.047+seed*.71)*ai.error;
        target={x:flipX(clamp(x,c.left+R,c.right-R)),y:flipY(clamp(y,c.top+R,half-R))};
      }
      const dx=target.x-b.x,dy=target.y-b.y,d=Math.hypot(dx,dy);
      const k=d?Math.min(1,strokeSpeed/C.tickRate/d):0;
      physics.input(m,slot,{seq:b.seq+1,x:b.x+dx*k,y:b.y+dy*k});
    };
  }
  return {club:Object.freeze({reactionTicks:15,speed:1080,error:33,skill:.78}),shot, controller};
});
