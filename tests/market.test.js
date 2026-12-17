'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createApp}=require('../server/index');

async function launch(t){
 const app=createApp({host:'127.0.0.1',port:0,dbPath:':memory:',env:{},logger:false});
 await app.listen();t.after(()=>app.close());
 const base='http://127.0.0.1:'+app.address().port;
 async function api(route,token,body,key){
  const headers={...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'}),...(key?{'Idempotency-Key':key}:{})};
  const response=await fetch(base+route,{method:body===undefined?'GET':'POST',headers,...(body===undefined?{}:{body:JSON.stringify(body)})});
  return {status:response.status,data:await response.json()};
 }
 async function dev(name){const result=await api('/api/dev/session',null,{name});assert.equal(result.status,200);return result.data;}
 return {app,api,dev};
}

test('player market lists, escrow, buys, cancels and settles lэйры exactly once',async t=>{
 const {app,api,dev}=await launch(t);
 const season=require('../server/season-control');
 await season.save(app.store,'fixture',{...season.fresh(),freeCosmetics:false},require('../server/store').CATALOG,require('../server/store').BOXES);
 const seller=await dev('Market seller'),buyer=await dev('Market buyer');
 assert.equal((await api('/api/market',seller.token)).status,200);
 let response=await api('/api/shop/purchase',seller.token,{item_id:'paddle-volt'},'market_purchase_item');
 assert.equal(response.status,200);assert.equal(response.data.user.balance,200);
 response=await api('/api/shop/equip',seller.token,{item_id:'paddle-volt'},'market_equip_item');
 assert.equal(response.status,200);assert.equal(response.data.user.equipped.paddle,'paddle-volt');
 response=await api('/api/market/list',seller.token,{item_id:'paddle-volt',price:275},'market_create_lot');
 assert.equal(response.status,200);const listing=response.data.listing;
 assert.equal(response.data.user.owned.includes('paddle-volt'),false);
 assert.equal(response.data.user.equipped.paddle,'paddle-ion');
 assert.equal((await api('/api/market',seller.token)).data.mine[0].status,'active');
 let visible=await api('/api/market?sort=price_low',buyer.token);
 assert.equal(visible.status,200);assert.equal(visible.data.listings.length,1);
 assert.equal(visible.data.listings[0].price,275);
 assert.equal((await api('/api/market/buy',seller.token,{listing_id:listing.id},'self_market_buy')).status,409);
 const key='market_buy_once';
 const bought=await api('/api/market/buy',buyer.token,{listing_id:listing.id},key);
 assert.equal(bought.status,200);assert.equal(bought.data.user.balance,325);
 assert.equal(bought.data.user.owned.includes('paddle-volt'),true);
 const replay=await api('/api/market/buy',buyer.token,{listing_id:listing.id},key);
 assert.equal(replay.status,200);assert.equal(replay.data.duplicate_request,true);
 assert.equal((await api('/api/me',seller.token)).data.balance,475);
 assert.equal((await api('/api/market',buyer.token)).data.listings.length,0);
 assert.equal((await api('/api/market',seller.token)).data.mine[0].status,'sold');
 const second=await api('/api/shop/purchase',seller.token,{item_id:'trail-photon'},'market_purchase_second');
 assert.equal(second.status,200);
 const lot=await api('/api/market/list',seller.token,{item_id:'trail-photon',price:100},'market_create_cancel');
 assert.equal(lot.status,200);
 const cancelled=await api('/api/market/cancel',seller.token,{listing_id:lot.data.listing.id},'market_cancel_once');
 assert.equal(cancelled.status,200);assert.equal(cancelled.data.user.owned.includes('trail-photon'),true);
 assert.equal(cancelled.data.listing.status,'cancelled');
 assert.equal((await api('/api/market/list',seller.token,{item_id:'paddle-ion',price:0},'market_invalid_price')).status,400);
});

test('market API separates test and real economies and requires authenticated accounts',async t=>{
 const {api}=await launch(t);
 assert.equal((await api('/api/market')).status,401);
 const {createStore,CATALOG,BOXES}=require('../server/store');
 const season=require('../server/season-control');
 const store=createStore(':memory:');
 try{
  store.createUser({id:'market_test_seller',name:'Test seller',dev:true});
  store.createUser({id:'market_real_buyer',name:'Real buyer',dev:false});
  await season.save(store,'fixture',{...season.fresh(),freeCosmetics:false},CATALOG,BOXES);
  store.purchase('market_test_seller','paddle-volt','cross_env_purchase');
  const lot=store.marketCreate('market_test_seller','paddle-volt',150,'cross_env_list');
  assert.equal(store.marketBrowse(false).length,0);
  assert.equal(store.marketBrowse(true).length,1);
  assert.throws(()=>store.marketBuy('market_real_buyer',lot.listing.id,'cross_env_buy'),error=>error.status===403);
  assert.equal(store.user('market_real_buyer').balance,600);
  assert.equal(store.user('market_test_seller').balance,200);
 }finally{store.close();}
});
