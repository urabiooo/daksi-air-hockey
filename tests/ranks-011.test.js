'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const R=require('../public/js/ranks'),P=require('../public/js/physics'),{createStore}=require('../server/store');
test('all 138 stage thresholds are contiguous; names and counts match the requested ladder',()=>{
 assert.deepEqual(R.TIERS.map(t=>[t.name,t.stages]),[['Нов',3],['Вэнти',4],['Лироу',5],['Венус',6],['Астрон',7],['Нерой',8],['Нано',10],['Гипер Нано',15],['Чемпион',30],['Гипер Чемпион',50]]);
 let ordinal=0;for(const t of R.TIERS){for(let i=0;i<t.stages;i++){const value=t.base+i*t.step,r=R.rank(value);assert.equal(r.stageOrdinal,++ordinal);assert.equal(r.division,i+1);assert.equal(r.league,t.name);if(value)assert.equal(R.rank(value-1).stageOrdinal,ordinal-1);if(!r.maxRank){assert.equal(r.progress,0);assert.equal(r.nextRating,value+t.step);assert(R.rank(value+t.step-1).progress<1);}}}
 assert.equal(ordinal,138);assert.equal(R.rank(0).rankLabel,'Нов 1');assert.equal(R.rank(9999999).rankLabel,'Гипер Чемпион 50');assert.equal(R.rank(9999999).nextRating,null);
});
test('rating has a zero floor, +8 cap, normal loss cap, opponent and rank adjustment, draws',()=>{
 for(const a of [0,20,90,250,450,900,2300,16000])for(const b of [0,20,90,250,450,900,2300,16000]){
  const win=R.change({rating:a,opponentRating:b,won:true}),loss=R.change({rating:a,opponentRating:b});
  assert(win.delta>0&&win.delta<=8);assert(loss.delta<=0&&loss.delta>=-5&&a+loss.delta>=0);
  assert.equal(R.change({rating:a,opponentRating:b,draw:true}).delta,0);
 }
 assert.equal(R.change({rating:3000,opponentRating:3000,won:true}).delta,8);
 assert.equal(R.change({rating:3000,opponentRating:2840,won:true}).delta,6);
 assert.equal(R.change({rating:20,opponentRating:20}).delta,-2);
});
test('early surrender penalties use active server time and high rank only; network failure keeps normal loss',()=>{
 const rating=R.TIERS[6].base;
 for(const elapsed of [0,9.999,10])assert.equal(R.change({rating,opponentRating:rating,reason:'forfeit',elapsed}).delta,-9);
 for(const elapsed of [10.001,59.9,60])assert.equal(R.change({rating,opponentRating:rating,reason:'forfeit',elapsed}).delta,-6);
 assert.equal(R.change({rating,opponentRating:rating,reason:'forfeit',elapsed:60.01}).delta,-5);
 assert.equal(R.change({rating,opponentRating:rating,reason:'disconnect',elapsed:2}).delta,-5);
 assert.equal(R.change({rating:100,opponentRating:100,reason:'forfeit',elapsed:0}).delta,-3);
 assert.equal(R.change({rating,opponentRating:rating,reason:'forfeit',elapsed:5,won:true}).delta,2);
});
test('legacy database migrates once, preserves purchases, equipment, history and sessions',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'leura-migration-')),file=path.join(dir,'legacy.sqlite');
 try{
  const db=new DatabaseSync(file);db.exec("CREATE TABLE users(id TEXT PRIMARY KEY, telegram_id TEXT UNIQUE, name TEXT NOT NULL, dev INTEGER NOT NULL DEFAULT 0, rating INTEGER NOT NULL DEFAULT 1000, balance INTEGER NOT NULL DEFAULT 600, owned TEXT NOT NULL, equipped TEXT NOT NULL, stats TEXT NOT NULL, banned INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)");
  const stats={matches:5,wins:4,losses:1,draws:0,goalsFor:19,goalsAgainst:10,xp:99,level:1,customProgress:42};
  db.prepare('INSERT INTO users VALUES(?,?,?,?,?,?,?,?,?,?,?)').run('legacy',null,'Veteran',1,1264,313,'["paddle-ion","paddle-volt"]','{"paddle":"paddle-volt"}',JSON.stringify(stats),0,1);db.close();
  let s=createStore(file);let u=s.user('legacy');assert.equal(u.rating,264);assert.equal(u.balance,313);assert.equal(u.stats.customProgress,42);assert.equal(u.equipped.paddle,'paddle-volt');assert.equal(u.titles.find(t=>t.id==='first_strike').unlocked,true);
  const token=s.session('legacy');s.createUser({id:'new',dev:true});assert.equal(s.user('new').rating,0);s.close();
  s=createStore(file);assert.equal(s.user('legacy').rating,264);assert.equal(s.authenticate(token).id,'legacy');assert.equal(s.db.prepare('SELECT COUNT(*) AS n FROM rating_migrations').get().n,1);s.close();
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('settlement and equipped earned titles persist; duplicate result and repeated-pair farming cannot grant twice',()=>{
 const s=createStore(':memory:');try{
  s.createUser({id:'a'});s.createUser({id:'b'});
  assert.throws(()=>s.equipTitle('a','rank_hyper_champion','locked-title'),/не заслужен/);
  for(let i=0;i<4;i++){s.beginMatch('m'+i,'a','b');s.finishMatch('m'+i,{winner:'blue',score:{blue:7,red:6},elapsed:180,reason:'timeout'});}
  assert.equal(s.user('a').rating,24);assert.equal(s.user('b').rating,0);assert.equal(s.history('a').find(h=>h.id==='m3').ratingRule,'repeated_pair');assert.equal(s.user('a').balance,840);
  const previous=s.user('a');assert(s.finishMatch('m0',{winner:'red'}).duplicate);assert.deepEqual(s.user('a'),previous);
  s.equipTitle('a','first_strike','earned-title');assert.equal(s.user('a').title,'Первый удар');assert(s.equipTitle('a','first_strike','earned-title').duplicate_request);
 }finally{s.close();}
});
test('ranked clock finishes at 180 match seconds at 30/60/144Hz; fifth goal does not finish it',()=>{
 for(const fps of [30,60,144]){
  const m=P.createMatch({id:'clock',seed:42,countdown:0,duration:180,noGoalLimit:true,clockDuringReset:true});
  m.score.blue=4;m.puck={x:500,y:P.constants.top-P.constants.puckRadius+1,vx:0,vy:-1800};m.serveNeeded=false;
  P.step(m,1/30);assert.equal(m.score.blue,5);assert.notEqual(m.phase,'ended');
  let guard=0;while(m.phase!=='ended'&&guard++<fps*220)P.step(m,1/fps);
  assert.equal(m.phase,'ended');assert.equal(m.reason,'timeout');assert.equal(m.elapsed,180);
 }
});
test('a goal on the last tick does not add another countdown or an extra playing tick',()=>{
 const m=P.createMatch({id:'last',seed:42,countdown:0,duration:180,noGoalLimit:true,clockDuringReset:true});m.playingTicks=180*120-1;m.clockTicks=m.playingTicks;m.elapsed=m.playingTicks/120;m.serveNeeded=false;
 m.puck={x:500,y:P.constants.top-P.constants.puckRadius+1,vx:0,vy:-1800};P.step(m,1/120);
 assert.equal(m.phase,'ended');assert.equal(m.elapsed,180);assert.equal(m.score.blue,1);assert.equal(m.winner,'blue');
});
test('matchmaking widens gradually and never pairs distant ranks automatically',()=>{assert.equal(R.range(0),40);assert.equal(R.range(10000),60);assert.equal(R.range(600000),160);});

test('ranked goal reset counts toward 3 minutes while opening presentation and offline time do not',()=>{
 const m=P.createMatch({seed:42,countdown:3.5,duration:180,noGoalLimit:true,clockDuringReset:true});
 for(let i=0;i<420;i++)P.step(m,1/120);assert.equal(m.elapsed,0);assert.equal(m.phase,'playing');
 m.puck={x:500,y:P.constants.top-P.constants.puckRadius+1,vx:0,vy:-1800};m.serveNeeded=false;P.step(m,1/120);assert.equal(m.phase,'countdown');const before=m.elapsed;
 for(let i=0;i<60;i++)P.step(m,1/120);assert.equal(m.phase,'countdown');assert.equal(m.elapsed,before+.5);
 const stable=P.snapshot(m);assert.deepEqual(P.snapshot(m),stable); // No wall-clock reads in the kernel.
});
