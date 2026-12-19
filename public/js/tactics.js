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

  function controller(physics, slot, ai, seed, state) {
    const C = physics.constants, blue = slot.startsWith('blue');
    const team = blue ? 'blue' : 'red', other = blue ? 'red' : 'blue';
    let target, next = 0, goalSequence = -1, strokeSpeed=ai.speed;
    if (state) {
      const [x,y,tick,turn,speed]=state;
      target={x,y};next=tick;goalSequence=turn;strokeSpeed=speed;
    }
    // A bot can be mid-swing when a frame leaves the server. Pass its current
    // decision, not a series of future positions or a second score simulation.
    move.checkpoint=()=>target?[target.x,target.y,next,goalSequence,strokeSpeed]:null;
    return move;
    function move(m) {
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
  function teamController(physics,profiles,states) {
    const moves=Object.entries(profiles).map(([slot,profile])=>
      controller(physics,slot,profile.ai,profile.seed,states?.[slot]));
    const slots=Object.keys(profiles);
    const step=m=>{for(const move of moves)move(m)};
    step.profiles=profiles;
    step.checkpoint=()=>Object.fromEntries(moves.map((move,i)=>[slots[i],move.checkpoint()]));
    return step;
  }

  // Singles practice. Only observed positions and puck velocity are used.
  // Submit ordinary input targets. The shared physics kernel limits every stroke.
  function professional(physics,seed) {
    const C=physics.constants,R=C.malletRadius,r=C.puckRadius,touch=R+r;
    let next=0,target=null,speed,goal=-1,phase='',lastContact=-Infinity;
    // Test a small fan of reachable swing angles against the observed puck.
    // Rank the projected finish at the goal line, including a possible bank.
    function strike(m,blocker,cx,cy) {
      const c=m.board,b=m.red,p=m.puck;
      const base=Math.atan2(cy-b.y,cx-b.x);
      const lo=c.left+r,hi=c.right-r,dt=C.fixedDt,v=2530,mid=c.width/2;
      const samples=[];
      let {x,y,vx,vy}=p;
      for(let j=1;j<=23;j++){
        x+=vx*dt;y+=vy*dt;
        if(x<lo||x>hi){x=2*(x<lo?lo:hi)-x;vx*=-C.wallRestitution;vy*=C.wallRestitution;}
        const speed=Math.hypot(vx,vy);
        if(speed>C.puckCruiseSpeed){
          const k=(C.puckCruiseSpeed+(speed-C.puckCruiseSpeed)*Math.exp(-C.shotDecayRate*dt))/speed;
          vx*=k;vy*=k;
        }
        samples.push({x,y,vx,vy});
      }
      let best;
      for(let a=-16;a<=16;a++){
        const angle=base+a*.022,dx=v*Math.cos(angle),dy=v*Math.sin(angle);
        let x=b.x,y=b.y;
        for(let j=0;j<samples.length;j++){
          const q=samples[j];
          x=clamp(x+dx*dt,c.left+R,c.right-R);y=clamp(y+dy*dt,c.top+R,c.height/2-R);
          const sx=q.x-x,sy=q.y-y,d2=sx*sx+sy*sy;
          if(d2>touch*touch)continue;
          const relative=(q.vx-dx)*sx+(q.vy-dy)*sy;
          if(relative>=0)break;
          const lag=(touch*touch-d2)/(-2*relative);
          const nx=(sx-(q.vx-dx)*lag)/touch,ny=(sy-(q.vy-dy)*lag)/touch;
          const blend=Math.exp(-(dt*(j+1)-lag)/.04);
          const stroke=Math.max(0,((1-blend)*dx+b.strokeX*blend)*nx+((1-blend)*dy+b.strokeY*blend)*ny);
          const impulse=physics.launchSpeed(stroke)-
            (1+C.malletRestitution)*(q.vx*nx+q.vy*ny);
          const outY=q.vy+impulse*ny;
          if(outY<400)break;
          const slope=(q.vx+impulse*nx)/outY;
          const line=q.x+slope*(c.bottom-q.y);
          if(line<lo-(hi-lo)||line>hi+(hi-lo))break;
          const edge=Math.abs(reflect(line,lo,hi)-mid);
          const space=Math.abs(reflect(q.x+slope*(blocker.y-q.y),lo,hi)-blocker.x)/Math.hypot(1,slope);
          const score=Math.min(190,space)*.65-Math.max(0,edge-93)*4+
            Math.min(C.puckMaxSpeed,outY)*.04-Math.abs(a)*.5-edge*.09;
          if(!best||score>best.score)best={score,x:b.x+dx*dt*(j+3),y:b.y+dy*dt*(j+3),ticks:j+3};
          break;
        }
      }
      return best;
    }
    function plan(m) {
      const c=m.board,b=m.red,p=m.puck,mid=c.width/2,limit=c.height/2-R;
      const lo=c.left+r,hi=c.right-r,back=c.top+R,guard=back+54;
      const choose=(x,y,v)=>{
        speed=v;
        target={x:clamp(x,c.left+R,c.right-R),y:clamp(y,back,limit)};
      };
      const recover=()=>choose(mid+clamp((p.x-mid)*.27,-88,88),guard+Math.max(0,mid-Math.abs(mid-p.x))*.09,1830);
      next=m.tick+9;
      if(m.phase!=='playing'||m.serveNeeded||p.y>limit+touch&&p.vy>=0)return recover();
      // Forecast rail bounces, accounting for the board's retention and glide.
      let {x,y,vx,vy}=p;
      const dt=2*C.fixedDt,retention=c.wallRestitution??C.wallRestitution;
      const decay=Math.exp(-C.shotDecayRate*dt);
      const foe=m.blue;
      const blocker={x:clamp(foe.x+clamp(foe.strokeX*.07,-110,110),c.left+R,c.right-R),y:foe.y,r:R};
      const ready=distance(b,p);
      for(let i=0;i<=48;i++) {
        const t=i*dt;
        if(y<c.top+r)break;
        if(y<=limit+touch && y>=back+touch*.72 && distance(b,{x,y})<=touch+t*2250+10) {
          const {aim}=shot({x,y},c,[blocker],r,1);
          // To redirect a moving puck the contact normal must compensate
          // for the tangential component of its incoming velocity.
          const ax=aim.x-x+7*Math.sin(seed+m.goalSequence*1.95),ay=aim.y-y;
          const scale=2400/Math.hypot(ax,ay);
          const dx=ax*scale-vx,dy=ay*scale-vy,len=Math.hypot(dx,dy)||1;
          const nx=dx/len,ny=dy/len;
          const cx=x-touch*nx,cy=y-touch*ny;
          if(cy>limit+6||cy<back-12||cx<c.left+R-30||cx>c.right-R+30)continue;
          const approach=(x-b.x)*nx+(y-b.y)*ny;
          if(approach<touch*.70)continue;
          const run=distance(b,{x:cx,y:cy});
          if(run>t*2250+16)continue;
          const offset=(b.x-cx)*ny-(b.y-cy)*nx;
          if(Math.abs(offset)>28 && t>.08) {
            // Line up behind the intercept before accelerating through it.
            return choose(cx-95*nx,cy-95*ny,2050);
          }
          if(t>.17)return choose(cx-125*nx,cy-125*ny,1800);
          if(t>.08&&run<215)return choose(cx-100*nx,cy-100*ny,1600);
          if(m.tick-lastContact<9&&vy>0)return recover();
          lastContact=m.tick;
          const swing=strike(m,blocker,cx,cy);
          if(swing){
            next=m.tick+Math.max(9,swing.ticks);
            return choose(swing.x,swing.y,2530);
          }
          next=m.tick+clamp(Math.round(t*C.tickRate)+3,9,21);
          return choose(cx+nx*70,cy+ny*70,2530);
        }
        x+=vx*dt;y+=vy*dt;
        if(x<lo||x>hi){x=2*(x<lo?lo:hi)-x;vx*=-retention;vy*=retention;}
        const v=Math.hypot(vx,vy);
        if(v>C.puckCruiseSpeed){
          const k=(C.puckCruiseSpeed+(v-C.puckCruiseSpeed)*decay)/v;
          vx*=k;vy*=k;
        }
      }
      // Cover the shooting lane when there isn't time for a counterattack.
      if(p.vy<0&&p.y>guard+20) {
        const cross=reflect(p.x+(guard-p.y)*p.vx/p.vy,lo,hi);
        const line=reflect(p.x+(c.top-p.y)*p.vx/p.vy,lo,hi);
        if(line>c.goalLeft-r&&line<c.goalRight+r)
          return choose(cross,guard,2250);
      }
      if(p.y>limit+touch || p.vy>350&&p.y>limit-100)return recover();
      // Circle around loose pucks rather than dragging them into our net.
      const side=p.x<mid?1:-1;
      if(p.y<back+touch && b.y>back+14 && Math.abs(b.x-p.x)<touch+10 && b.y>=p.y){
        const lane=p.x<c.left+2*R?1:p.x>c.right-2*R?-1:Math.sign(b.x-p.x)||side;
        return choose(p.x+lane*(touch+38),b.y,2100);
      }
      if(p.y<back+touch && Math.abs(b.x-p.x)>65 && b.y<=back+14)return choose(p.x,back,2060);
      if(b.y>p.y-36&&ready<touch*2.7){
        const lane=p.x<c.left+2*R?1:p.x>c.right-2*R?-1:Math.sign(b.x-p.x)||side;
        return choose(p.x+lane*(touch+44),p.y-touch-15,1820);
      }
      if(p.x<c.left+R+45||p.x>c.right-R-45||b.y<=p.y-touch+1&&Math.abs(b.x-p.x)<25)return choose(p.x,p.y+45,2180);
      return choose(p.x,p.y-touch-54,1920);
    }
    return function move(m) {
      if(goal!==m.goalSequence||phase!==m.phase){
        goal=m.goalSequence;phase=m.phase;next=0;lastContact=-Infinity;
      }
      if(m.tick>=next||!target)plan(m);
      const b=m.red,k=Math.min(1,speed*C.fixedDt/(distance(target,b)||1));
      physics.input(m,'red',{seq:b.seq+1,x:b.x+(target.x-b.x)*k,y:b.y+(target.y-b.y)*k});
    };
  }
  return {teamController,professional,club:Object.freeze({reactionTicks:15,speed:1080,error:33,skill:.78}),shot, controller};
});
