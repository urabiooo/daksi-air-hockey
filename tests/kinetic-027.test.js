'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const Season=require('../server/season-control'),{createStore,CATALOG}=require('../server/store');
const Economy=require('../public/js/economy');
test('test season offers every cosmetic for zero, preserving regular prices, saves and balances',async()=>{
  const store=createStore(':memory:'),id='kinetic-test';
  await require('./helpers/free-event.cjs')(store);
  try{
    store.createUser({id});store.db.prepare('UPDATE users SET balance=0,rating=1234 WHERE id=?').run(id);
    const local=Economy.create(null,{freeCosmetics:true});
    for(const item of CATALOG.filter(item=>item.type!=='surround'&&!item.seasonExclusive)){
      const offer=Season.itemOffer(item,{...Season.fresh(),freeCosmetics:true,prices:{[item.id]:12000}});
      assert.equal(offer.price,0);assert.equal(offer.regular_price,12000);
      store.purchase(id,item.id,randomUUID());store.equip(id,item.id,randomUUID());
      if(!local.getState().inventory.includes(item.id))assert.equal(local.purchase(item.id).spent,0);
      assert(local.equip(item.id).ok);
    }
    assert.equal(store.user(id).owned.length,CATALOG.filter(item=>item.type!=='surround'&&!item.seasonExclusive).length+1);assert.equal(store.user(id).balance,0);assert.equal(store.user(id).rating,1234);
    assert.equal(local.getState().balance,600);
  }finally{store.close();}
});
