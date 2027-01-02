'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const Season=require('../server/season-control');
const {CATALOG,BOXES,createStore}=require('../server/store');
const fresh=Season.fresh();
const retired=id=>String(id||'').startsWith('surround-');
test('previously owned environment cosmetics remain in legacy catalogue but cannot be offered',()=>{
 const old=CATALOG.filter(x=>x.type==='surround');
 assert(old.length>=1);
 for(const item of old)assert.equal(Season.itemOffer(item,fresh).for_sale,false);
 for(const item of CATALOG.filter(x=>x.type!=='surround'&&!x.seasonExclusive))assert.equal(Season.itemOffer(item,fresh).for_sale,true);
 for(const item of CATALOG.filter(x=>x.seasonExclusive))assert.equal(Season.itemOffer(item,fresh).for_sale,false);
});
test('every active case keeps only four allowed cosmetic types, with valid odds',()=>{
 for(const box of BOXES){
  const out=Season.findBox(box.id,BOXES,fresh);
  assert(out,'Case missing: '+box.id);
  assert(out.rewards.length>0,'No rewards in '+box.id);
  assert(out.rewards.every(r=>!retired(r.item_id)),'Retired item leaked from '+box.id);
  assert(Math.abs(out.rewards.reduce((n,r)=>n+r.probability,0)-1)<1e-10,'Invalid odds in '+box.id);
 }
 const legacy=Season.fresh();
 legacy.weights={winter:[{item_id:'surround-pines',weight:70},{item_id:'trail-snow',weight:30}]};
 const out=Season.findBox('winter',BOXES,legacy);
 assert.deepEqual(out.rewards,[{item_id:'trail-snow',probability:1}]);
 const archivedOnly=Season.fresh();
 archivedOnly.weights={winter:[{item_id:'surround-gala',weight:100}]};
 const preserved=Season.findBox('winter',BOXES,archivedOnly);
 assert(preserved && preserved.rewards.length>0);
 assert(preserved.rewards.every(r=>!retired(r.item_id)));
 assert(Math.abs(preserved.rewards.reduce((n,r)=>n+r.probability,0)-1)<1e-10);
});
test('archived environmental purchases cannot be equipped but remain in account history',()=>{
 const s=createStore(':memory:');
 try{
  const id='legacy-surround-user';s.createUser({id,dev:true});
  const user=s.user(id);
  s.db.prepare('UPDATE users SET owned=? WHERE id=?').run(JSON.stringify([...user.owned,'surround-pines']),id);
  assert(s.user(id).owned.includes('surround-pines'));
  assert.throws(()=>s.equip(id,'surround-pines','retired-equip-2026'),/доступной косметике/);
  assert(s.user(id).owned.includes('surround-pines'));
  assert.equal(s.user(id).equipped.puck,user.equipped.puck);
 }finally{s.close();}
});
test('visible LEURA interface has no environment category and groups navigation into four primary sections',()=>{
 const html=fs.readFileSync(path.join(__dirname,'../public/index.html'),'utf8');
 assert(!html.includes('data-shop-filter="surround"'));
 assert(!html.includes('data-gear-filter="surround"'));
 assert(!html.includes('data-cosmetic-filter="surround"'));
 assert(!html.includes('<option value="surround"'));
 assert(!/Окружение/.test(html));
 const nav=html.match(/<nav class="arena-nav"[\s\S]*?<\/nav>/)[0];
 assert.equal((nav.match(/<button/g)||[]).length,4);
 let pos=-1;for(const label of ['Арена','Вещи','Магазин','Путь']){const at=nav.indexOf(label);assert(at>pos);pos=at;}
 assert(html.includes('data-view="profile"'));
 assert(html.includes('data-supply="market"'));
 assert(html.includes('data-supply="cases"'));
 assert(html.includes('style-cosmetics-031.css'));
});

