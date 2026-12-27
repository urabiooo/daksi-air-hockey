(function (root, factory) {
  const modes=typeof module==='object'&&module.exports?require('./modes.js'):root.LeuraModes;
  const api = factory(modes);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.LeuraPhysics = api;
})(typeof window !== 'undefined' ? window : globalThis, function (Modes) {
'use strict';

/**
 * LEURA shared practice/network physics. This module is deliberately independent of rendering,
 * wall-clock time, account state and cosmetics. Legacy WASM remains archived.
 * Units are the logical board of the selected arena, seconds and units/second.
 */
const C = Object.freeze({
  ...Modes.geometry(),
  puckRadius: 43, malletRadius: 83, postRadius: 18,
  tickRate: 120, substeps: 4, puckCruiseSpeed: 950, shotDecayRate: 1.48, puckMaxSpeed: 2800, malletMaxSpeed: 2800,
  serveSpeedY: 465, serveSpeedX: 170, serveSpreadX: 90,
  wallRestitution: 0.84, malletRestitution: 0.44, fixedDt: 1 / 120
});
// A short history of real simulated travel distinguishes a slow drag delivered
// in batches from a continuous hard swing. The same coefficient is used by PvP and practice.
const fastGlideDecay = Math.exp(-C.shotDecayRate * C.fixedDt);
const strokeBlend = 1 - Math.exp(-C.fixedDt / C.substeps / .040);
const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
const board=m=>m.board||Modes.geometry();
const singles=Object.freeze(Modes.slots(2)),doubles=Object.freeze(Modes.slots(4));
const keys=m=>m.size===4?doubles:singles;
const posts=m=>{const c=board(m);return [[c.goalLeft,c.top],[c.goalRight,c.top],[c.goalLeft,c.bottom],[c.goalRight,c.bottom]];};
function resetMallets(m){const c=board(m);for(const [i,key] of keys(m).entries()){const x=m.size===4?c.width*(i<2?.32:.68):c.width/2,y=Modes.team(key)==='blue'?c.height-330:330;m[key]={...mallet(x,y),seq:m[key]?.seq||0};}}

function createMatch(options = {}) {
  const id = String(options.id || 'match');
  const seed = Number.isFinite(options.seed) ? options.seed >>> 0 : 1;
  const initialCountdown = Number.isFinite(options.countdown) ? clamp(options.countdown, 0, 10) : 2;
  const rule=Modes.get(options.mode),c=Modes.geometry(options.map||rule.map);
  const match = {
    mode:rule.id,map:c.id,board:c,size:rule.size,
    id, seed: seed || 1, phase: initialCountdown ? 'countdown' : 'playing',
    tick: 0, score: { blue: 0, red: 0 }, winner: '', reason: '',
    elapsed: 0, playingTicks: 0, clockTicks: 0, clockDuringReset: options.clockDuringReset === true, accumulator: 0,
    duration: options.unlimited === true ? Infinity : Number.isFinite(options.duration) ? clamp(options.duration, 1, 1800) : 180,
    goalLimit: options.noGoalLimit === true ? Infinity : Number.isSafeInteger(options.goalLimit) ? clamp(options.goalLimit, 1, 99) : 5,
    countdownTicks: Math.round(initialCountdown * C.tickRate),
    blue: mallet(500, 1270), red: mallet(500, 330),
    puck: { x: c.width/2, y: c.height/2, vx: 0, vy: 0 },
    serveSide: seed % 2 ? 'red' : 'blue', serveNeeded: true,
    impactSeq: 0, impactX: 0, impactY: 0, impactIntensity: 0,
    slowTicks: 0, horizontalTicks: 0, goalSequence: 0, constraintRecoveries: 0
  };
  resetMallets(match);return match;
}

function mallet(x, y) { return { x, y, vx: 0, vy: 0, targetX: x, targetY: y, seq: 0, strokeX: 0, strokeY: 0 }; }

function input(m, side, message) {
  if (!m || m.phase === 'ended' || !keys(m).includes(side) || !message ||
    !Number.isSafeInteger(message.seq) || message.seq <= 0 ||
    !Number.isFinite(message.x) || !Number.isFinite(message.y)) return false;
  const p = m[side],c=board(m);
  if (message.seq <= p.seq) return false;
  p.seq = message.seq;
  p.targetX = clamp(message.x, c.left + C.malletRadius, c.right - C.malletRadius);
  p.targetY = Modes.team(side) === 'blue'
    ? clamp(message.y, c.height / 2 + C.malletRadius, c.bottom - C.malletRadius)
    : clamp(message.y, c.top + C.malletRadius, c.height / 2 - C.malletRadius);
  return true;
}

function random(m) {
  // xorshift32: no Math.random, stable seed and inputs produce the same match.
  let x = m.seed;
  x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
  m.seed = x >>> 0;
  return m.seed / 4294967296;
}

function serve(m) {
  const x = (random(m) < 0.5 ? -1 : 1) * (C.serveSpeedX + random(m) * C.serveSpreadX);
  m.puck = { x: board(m).width/2, y: board(m).height/2, vx: x, vy: m.serveSide === 'blue' ? C.serveSpeedY : -C.serveSpeedY };
  // Countdown inputs can put a mallet at the centre line before the serve.
  resolvePin(m, m.puck);
  m.serveNeeded = false; m.slowTicks = 0; m.horizontalTicks = 0;
}

function limitSpeed(p) {
  const speed = Math.hypot(p.vx, p.vy);
  if (speed > C.puckMaxSpeed) {
    const k = C.puckMaxSpeed / speed; p.vx *= k; p.vy *= k;
  }
}

function impact(m, x, y, speed, kind='wall', slot=null) {
  m.contactKind=kind;
  m.contactSlot=slot;
  m.impactSeq++; m.impactX = x; m.impactY = y;
  m.impactIntensity = clamp(Math.abs(speed) / C.puckMaxSpeed, 0, 1);
}

function moveMallet(p, dt) {
  const dx = p.targetX - p.x, dy = p.targetY - p.y, distance = Math.hypot(dx, dy);
  const k = distance > 0 ? Math.min(1, C.malletMaxSpeed * dt / distance) : 0;
  p.vx = dx * k / dt; p.vy = dy * k / dt;
  p.strokeX += (p.vx - p.strokeX) * strokeBlend;
  p.strokeY += (p.vy - p.strokeY) * strokeBlend;
  if (Math.abs(p.strokeX)<.01) p.strokeX=0;
  if (Math.abs(p.strokeY)<.01) p.strokeY=0;
  p.x += dx * k; p.y += dy * k;
}

function movePlayers(m,dt){
  if(m.size!==4){moveMallet(m.blue,dt);moveMallet(m.red,dt);return;}
  const before={};for(const key of keys(m)){before[key]={x:m[key].x,y:m[key].y};moveMallet(m[key],dt);}
  const c=board(m),r=C.malletRadius;
  for(const side of ['blue','red']){const a=m[side],b=m[side+'2'];
    for(let pass=0;pass<3;pass++){
      const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);if(d>=r*2)break;
      const nx=d>1e-8?dx/d:1,ny=d>1e-8?dy/d:0,push=(r*2-d)/2+.001;
      for(const [p,sign] of [[a,-1],[b,1]]){p.x=clamp(p.x+nx*push*sign,c.left+r,c.right-r);p.y=clamp(p.y+ny*push*sign,side==='blue'?c.height/2+r:c.top+r,side==='blue'?c.bottom-r:c.height/2-r);}
    }
  }
  for(const key of keys(m)){const p=m[key];p.vx=(p.x-before[key].x)/dt;p.vy=(p.y-before[key].y)/dt;}
}

// Only sustained hard swings get the extra impulse. No change to a tap,
// a stationary block or the speed limit. Shared with the pro shot planner.
function launchSpeed(stroke) {
  const hard = Math.max(0, stroke - 1150);
  return 1.35 * stroke / (1 + stroke / 1500) + 2.20 * hard * hard / (hard + 360);
}
function collideCircle(m, x, y, r, vx = 0, vy = 0, restitution = C.wallRestitution, mallet = null, slot = null) {
  const puck = m.puck, dx = puck.x - x, dy = puck.y - y;
  const minimum=C.puckRadius+r, squared=dx*dx+dy*dy;
  // Rewind the relative segment to first contact, even for a graze
  // whose start and end positions are both outside the contact circle.
  const dt=C.fixedDt/C.substeps,span=minimum+2*C.puckMaxSpeed*dt;
  if(squared>span*span)return;
  const beforeX=puck.vx,beforeY=puck.vy;
  const relativeX=beforeX-vx,relativeY=beforeY-vy;
  const v2=relativeX*relativeX+relativeY*relativeY;
  const radial=dx*relativeX+dy*relativeY;
  const gap=squared-minimum*minimum;
  let left=0;
  if(v2>1e-10 && gap+dt*(v2*dt-2*radial)>=-1e-7){
    const disc=radial*radial-v2*gap;
    if(disc>=0){
      const rewind=(radial+Math.sqrt(disc))/v2;
      if(rewind>=0&&rewind<=dt+1e-10)left=Math.min(dt,rewind);
    }
  }
  if(!left&&gap>0)return;
  const cx=dx-relativeX*left,cy=dy-relativeY*left;
  const distance=Math.hypot(cx,cy);
  const nx=distance>1e-9?cx/distance:v2>1e-10?-relativeX/Math.sqrt(v2):0;
  const ny=distance>1e-9?cy/distance:v2>1e-10?-relativeY/Math.sqrt(v2):-1;
  puck.x=x-vx*left+nx*(minimum+.001);
  puck.y=y-vy*left+ny*(minimum+.001);
  const normalVelocity = relativeX * nx + relativeY * ny;
  if (normalVelocity < 0) {
    const faceSpeed = vx*nx + vy*ny;
    const approach = Math.max(0,faceSpeed);
    const signedStroke = mallet ? mallet.strokeX*nx + mallet.strokeY*ny : 0;
    const stroke = clamp(signedStroke, 0, approach);
    // Only sustained motion into the puck adds power. The extra impulse
    // starts with zero slope so passes and glancing hits remain controllable.
    const launch = launchSpeed(stroke);
    const incoming = puck.vx*nx + puck.vy*ny;
    // Touch packets arrive less often than physics substeps. Honour a recent
    // retreat even on a substep where the mallet has already reached its target.
    const retreat = mallet && faceSpeed<=0 && incoming<0
      ? Math.max(incoming*restitution/(1+restitution), Math.min(faceSpeed,signedStroke)) : Math.min(0,faceSpeed);
    const impulse = Math.min(0,(1+restitution)*(incoming-retreat)-launch);
    puck.vx -= impulse * nx; puck.vy -= impulse * ny;
    limitSpeed(puck); impact(m, puck.x - nx * C.puckRadius, puck.y - ny * C.puckRadius, normalVelocity,
      mallet?'paddle':r===C.postRadius?'post':'bumper', slot);
    if(mallet)m.observer?.contact(mallet,beforeX,beforeY);
  }
  if(left){
    // Complete the unused time without letting a soft shot sink into a moving face.
    const carry=Math.max(0,(vx-puck.vx)*nx+(vy-puck.vy)*ny);
    puck.x+=(puck.vx+carry*nx)*left;puck.y+=(puck.vy+carry*ny)*left;
  }
}

function walls(m, previous, clean) {
  const c=board(m),p = m.puck, r = C.puckRadius;
  const retention = c.wallRestitution ?? C.wallRestitution;
  // Scale both components together so a straight rail mirrors the angle of incidence.
  if (p.x <= c.left+r || p.x >= c.right-r) {
    const left = p.x <= c.left+r;
    const line=left?c.left+r:c.right-r;
    const time=clean&&p.vx&&(left?previous.x>=line:previous.x<=line)?clamp((p.x-line)/p.vx,0,C.fixedDt/C.substeps):0;
    p.x=line;
    if (left ? p.vx < 0 : p.vx > 0) {
      p.y-=p.vy*time;
      impact(m,left ? c.left : c.right,p.y,p.vx);
      m.observer?.rail();p.vx *= -retention; p.vy *= retention;
      p.x+=p.vx*time;p.y+=p.vy*time;clean=false;
    }
  }
  if ((p.x <= c.goalLeft || p.x >= c.goalRight) && (p.y <= c.top+r || p.y >= c.bottom-r)) {
    const top = p.y <= c.top+r;
    const line=top?c.top+r:c.bottom-r;
    const time=clean&&p.vy&&(top?previous.y>=line:previous.y<=line)?clamp((p.y-line)/p.vy,0,C.fixedDt/C.substeps):0;
    p.y=line;
    if (top ? p.vy < 0 : p.vy > 0) {
      p.x-=p.vx*time;
      impact(m,p.x,top ? c.top : c.bottom,p.vy);
      p.vy *= -retention; p.vx *= retention;
      p.x+=p.vx*time;p.y+=p.vy*time;
    }
  }
  if(p.y<c.top+r+C.postRadius||p.y>c.bottom-r-C.postRadius){for(const [x,y] of posts(m))collideCircle(m,x,y,C.postRadius);}
  for(const o of c.obstacles)collideCircle(m,o.x,o.y,o.r);
  // The next substep always begins in bounds, even if a mallet squeezed the
  // puck against a side rail. Resolving a wall must never add kinetic energy.
  p.x = clamp(p.x, c.left + r, c.right - r);
}

function resolvePin(m, previous) {
  // Sequential circle separation followed by a rail clamp can put the puck
  // right back inside a paddle forever (notably in all four corners). Find the
  // closest point satisfying ALL contact constraints, rather than fighting the
  // rail with the same correction each substep. This path runs only on overlap.
  const c=board(m),p = m.puck, hitRadius = C.malletRadius + C.puckRadius;
  let pinned=false;const threshold=(hitRadius-1e-6)**2;
  for(const key of keys(m)){const dx=p.x-m[key].x,dy=p.y-m[key].y;if(dx*dx+dy*dy<threshold){pinned=true;break;}}
  if(!pinned)return;
  const circles = [
    ...keys(m).map(key=>({x:m[key].x,y:m[key].y,r:hitRadius+.02})),
    ...posts(m).map(([x,y])=>({x,y,r:C.postRadius+C.puckRadius+.02})),
    ...c.obstacles.map(o=>({x:o.x,y:o.y,r:o.r+C.puckRadius+.02}))
  ];
  const x0 = c.left + C.puckRadius, x1 = c.right - C.puckRadius;
  const y0 = c.top + C.puckRadius, y1 = c.bottom - C.puckRadius;
  const candidates = [{ x: previous.x, y: previous.y }];
  const valid = q => q.x >= x0 - 1e-7 && q.x <= x1 + 1e-7 &&
    ((q.x > c.goalLeft && q.x < c.goalRight) || (q.y >= y0 - 1e-7 && q.y <= y1 + 1e-7)) &&
    circles.every(c => Math.hypot(q.x - c.x, q.y - c.y) >= c.r - 1e-5);
  for (const c of circles) {
    const angle = Math.atan2(p.y - c.y, p.x - c.x);
    candidates.push({ x: c.x + Math.cos(angle) * c.r, y: c.y + Math.sin(angle) * c.r });
    // Axis points cover an exact centre coincidence and the unconstrained
    // nearest escape when a second paddle blocks the radial correction.
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      candidates.push({ x: c.x + dx * c.r, y: c.y + dy * c.r });
    }
    for (const x of [x0, x1]) {
      const d = c.r * c.r - (x - c.x) ** 2;
      if (d >= 0) { const h = Math.sqrt(d); candidates.push({ x, y: c.y - h }, { x, y: c.y + h }); }
    }
    for (const y of [y0, y1]) {
      const d = c.r * c.r - (y - c.y) ** 2;
      if (d >= 0) { const h = Math.sqrt(d); candidates.push({ x: c.x - h, y }, { x: c.x + h, y }); }
    }
  }
  for (let i = 0; i < circles.length; i++) for (let j = i + 1; j < circles.length; j++) {
    const a = circles[i], b = circles[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (d < 1e-9 || d > a.r + b.r || d < Math.abs(a.r - b.r)) continue;
    const along = (a.r * a.r - b.r * b.r + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, a.r * a.r - along * along));
    const x = a.x + along * dx / d, y = a.y + along * dy / d;
    candidates.push({ x: x - h * dy / d, y: y + h * dx / d }, { x: x + h * dy / d, y: y - h * dx / d });
  }
  let best = null, distance = Infinity;
  for (const q of candidates) {
    if (!valid(q)) continue;
    const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
    if (d < distance) { best = q; distance = d; }
  }
  if (!best) return; // Geometry guarantees room; retained only as a defensive guard.
  const dx = best.x - p.x, dy = best.y - p.y, length = Math.hypot(dx, dy);
  p.x = best.x; p.y = best.y; m.constraintRecoveries++;
  if (length > 1e-9) {
    const nx = dx / length, ny = dy / length, normalSpeed = p.vx * nx + p.vy * ny;
    // Recover out of an impossible pin with a small, bounded outward impulse.
    // Regular contacts keep their physical impulse and do not enter this path.
    if (normalSpeed < 180) { p.vx += (180 - normalSpeed) * nx; p.vy += (180 - normalSpeed) * ny; }
    limitSpeed(p);
  }
}

function finish(m, reason, events) {
  if (m.phase === 'ended') return;
  m.phase = 'ended'; m.reason = reason;
  m.winner = m.score.blue === m.score.red ? 'draw' : m.score.blue > m.score.red ? 'blue' : 'red';
  m.puck.vx = 0; m.puck.vy = 0;
  events.push({ type: 'result', match_id: m.id, side: m.winner, winner: m.winner,
    score: { ...m.score }, reason });
}

function goal(m, side, events) {
  if(m.presentation){m.phase='awaiting_goal';m.puck.vx=0;m.puck.vy=0;return;}
  if (m.phase !== 'playing') return;
  m.observer?.goal(side);m.score[side]++; m.goalSequence++;
  events.push({ type: 'goal', match_id: m.id, side, sequence: m.goalSequence, score: { ...m.score } });
  if (m.elapsed + 1e-9 >= m.duration) return finish(m, 'timeout', events);
  if (m.score[side] >= m.goalLimit) return finish(m, 'goals', events);
  m.phase = 'countdown'; m.countdownTicks = C.tickRate;
  m.serveSide = side === 'blue' ? 'red' : 'blue';
  // Restart in the conceding half. The first mallet contact puts the puck in play.
  const field=board(m);
  m.serveNeeded=false;
  m.puck={x:field.width/2,y:field.height/2+(side==='blue'?-1:1)*(field.bottom-field.top)*.11,vx:0,vy:0};
  m.slowTicks=0;m.horizontalTicks=0;
  resetMallets(m);
}

function simulateTick(m, events) {
  m.tick++;
  const c=board(m),subDt = C.fixedDt / C.substeps;
  if (m.phase === 'countdown') {
    if (m.clockDuringReset && m.goalSequence > 0) {
      m.elapsed = ++m.clockTicks / C.tickRate;
      if (m.elapsed + 1e-9 >= m.duration) { finish(m, 'timeout', events); return; }
    }
    for (let j = 0; j < C.substeps; j++) { movePlayers(m,subDt); }
    if (--m.countdownTicks <= 0) {
      m.phase = 'playing';
      if (m.serveNeeded) serve(m);
      else resolvePin(m,m.puck);
    }
    return;
  }
  if (m.phase !== 'playing') return;
  if (m.serveNeeded) serve(m);
  m.playingTicks++; m.clockTicks++; m.elapsed = (m.clockDuringReset ? m.clockTicks : m.playingTicks) / C.tickRate;
  limitSpeed(m.puck);
  for (let j = 0; j < C.substeps; j++) {
    movePlayers(m,subDt);
    const p = m.puck;
    const previous = { x: p.x, y: p.y },startImpact=m.impactSeq;
    p.x += p.vx * subDt; p.y += p.vy * subDt;
    for(const key of keys(m)){const p=m[key];collideCircle(m,p.x,p.y,C.malletRadius,p.vx,p.vy,C.malletRestitution,p,key);}
    walls(m,previous,m.impactSeq===startImpact);
    resolvePin(m, previous);
    // A whole puck crossing the line is a goal. The phase transition above
    // prevents a second goal in later substeps or repeated network packets.
    if (p.x > c.goalLeft && p.x < c.goalRight) {
      if (p.y < c.top - C.puckRadius) { goal(m, 'blue', events); break; }
      if (p.y > c.bottom + C.puckRadius) { goal(m, 'red', events); break; }
    }
  }
  if (m.phase !== 'playing') return;
  const p = m.puck, speed = Math.hypot(p.vx, p.vy);
  // Bleed only the extra speed of a power shot, once per simulation tick.
  if(speed>C.puckCruiseSpeed){
    const glide=(C.puckCruiseSpeed+(speed-C.puckCruiseSpeed)*fastGlideDecay)/speed;
    p.vx*=glide;p.vy*=glide;
  }
  // A slow puck stays with the receiver. Return abandoned dead pucks into play
  // only when every paddle has been outside receiving range for the whole wait.
  const nearSide = p.x < c.left+C.puckRadius+24 || p.x > c.right-C.puckRadius-24;
  const nearEnd = p.y < c.top+C.puckRadius+24 || p.y > c.bottom-C.puckRadius-24;
  const middle = Math.abs(p.y-c.height/2) < C.puckRadius;
  const dead = speed < 48;
  const reach = C.malletRadius+C.puckRadius+90;
  m.slowTicks = dead && !keys(m).some(key=>Math.hypot(m[key].x-p.x,m[key].y-p.y)<reach) ? m.slowTicks+1 : 0;
  const unattendedLane = speed < 340 && Math.abs(p.vy)<10 &&
    !keys(m).some(key=>Math.hypot(m[key].x-p.x,m[key].y-p.y)<reach);
  m.horizontalTicks=unattendedLane ? m.horizontalTicks+1 : 0;
  if(m.horizontalTicks >= 6*C.tickRate){
    p.vy=p.y<c.height/2 ? 170 : -170;
    m.horizontalTicks=0;
  }
  if(m.slowTicks >= (middle || (nearSide && nearEnd) ? 2 : 4)*C.tickRate){
    p.vx = middle ? 0 : Math.sign(c.width/2-p.x)*115;
    p.vy = middle ? (m.serveSide==='blue' ? 150 : -150) : (p.y<c.height/2 ? 190 : -190);
    m.slowTicks=0;
  }
  if (m.elapsed + 1e-9 >= m.duration) finish(m, 'timeout', events);
}

function step(m, elapsedSeconds = C.fixedDt, beforeTick) {
  const events = [];
  if (!m || m.phase === 'ended' || !Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0) return events;
  // At most 100ms of catch-up. A long host suspend must not teleport the puck.
  // The server separately handles disconnect/availability deadlines by time.
  m.accumulator += Math.min(elapsedSeconds, 0.1);
  while (m.accumulator + 1e-12 >= C.fixedDt && m.phase !== 'ended') {
    m.accumulator = Math.max(0, m.accumulator - C.fixedDt);
    if (beforeTick) beforeTick(m);
    simulateTick(m, events);
    if(m.observer&&m.phase==='playing')m.observer.sample();
  }
  return events;
}

function snapshot(m, side = 'blue') {
  return {
    type: 'snapshot', match_id: m.id, tick: m.tick, side: Modes.team(side), slot:keys(m).includes(side)?side:'blue',
    mode:m.mode,map:m.map,board:board(m),size:m.size,
    paddles:Object.fromEntries(keys(m).map(key=>[key,{...m[key],team:Modes.team(key)}])),
    kind: 'human', phase: m.phase, winner: m.winner, reason: m.reason,
    puck: { ...m.puck }, blue: { x: m.blue.x, y: m.blue.y, vx: m.blue.vx, vy: m.blue.vy },
    red: { x: m.red.x, y: m.red.y, vx: m.red.vx, vy: m.red.vy }, score: { ...m.score },
    elapsed: m.elapsed, remaining: Math.max(0, m.duration - m.elapsed),
    countdown: m.phase === 'countdown' ? Math.max(0, m.countdownTicks / C.tickRate) : 0,
    countdown_remaining: m.phase === 'countdown' ? Math.max(0, m.countdownTicks / C.tickRate) : 0,
    constraint_recoveries: m.constraintRecoveries,
    input_ack: m[keys(m).includes(side)?side:'blue'].seq,
    impact_seq: m.impactSeq, impact_x: m.impactX, impact_y: m.impactY,
    impact_intensity: m.impactIntensity,
    ...(m.lastGoal&&m.phase!=='playing'?{last_goal:m.lastGoal}:{}),
    contact:m.lastSave===m.impactSeq?'save':m.contactKind||null,
    impact_slot:m.contactSlot||null,
    ...(m.observer?{scorer:m.phase==='playing'?null:m.scorer||null}:{})
  };
}

return { createMatch, step, input, snapshot, constants: C, board, keys, launchSpeed };
});
