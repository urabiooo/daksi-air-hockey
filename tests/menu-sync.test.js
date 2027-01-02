'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {menuButton}=require('../server/bot-launch');
const {createBotStatus}=require('../server/bot-status');
const url='https://leura-daksi.onrender.com';
const old={type:'web_app',text:'LEURA 0.54 · ИГРАТЬ',web_app:{url:url+'/?launch=telegram&v=0.54.0'}};
async function probe(menu,bot='test_daksi_bot',publicUrl=url){
 const writes=[];
 const s=createBotStatus({token:'synthetic',publicUrl,call:async(method,body)=>{
   if(method==='getMe')return {is_bot:true,username:bot};
   if(method==='getWebhookInfo')return {url:'https://other.example/receive'};
   if(method==='getChatMenuButton')return menu;
   writes.push({method,body});
   if(method==='setChatMenuButton')menu=body.menu_button;
   return true;
 }});
 await s.refresh();await s.refresh();
 const health=s.apply({bot:{},bot_runtime:{}});
 assert.equal(health.bot_runtime.status,'webhook_mismatch');
 return {writes,health};
}
test('An old LEURA button can be refreshed without moving command delivery',async()=>{
 const {writes,health}=await probe(old);
 assert.deepEqual(writes,[{method:'setChatMenuButton',body:{menu_button:menuButton(url)}}]);
 assert.equal(health.bot_menu.status,'confirmed');
 assert.equal(health.bot_runtime.ready,false);
});
test('Shared bot leaves unrelated launches and newer menus untouched',async()=>{
 const withUrl=url=>({...old,web_app:{url}});
 for(const button of [{type:'default'},{type:'commands'},menuButton(url),
   {...old,text:'Custom'},withUrl('https://other.example/?launch=telegram&v=0.54.0'),
   withUrl(url+'/else/?launch=telegram&v=0.54.0'),withUrl(old.web_app.url+'&room=15'),
   withUrl(old.web_app.url+'&v=0.54.0'),withUrl('invalid'),
   {...withUrl(url+'/?launch=telegram&v=99.0.0'),text:'LEURA 99.0 · ИГРАТЬ'}]){
   assert.deepEqual((await probe(button)).writes,[]);
 }
 assert.deepEqual((await probe(old,'different_bot')).writes,[]);
 assert.deepEqual((await probe(old,'test_daksi_bot','https://other.example')).writes,[]);
});
test('Classic roadmap release can replace the exact 0.57.0 launch only, preserving a shared webhook',async()=>{
 const btn=v=>({type:'web_app',text:'LEURA 0.57 · ИГРАТЬ',web_app:{url:url+'/?launch=telegram&v='+v}});
 const expected=menuButton(url);
 if(!expected.web_app.url.endsWith('v=0.54.1'))return;
 const {writes,health}=await probe(btn('0.57.0'));
 assert.deepEqual(writes,[{method:'setChatMenuButton',body:{menu_button:expected}}]);
 assert.equal(health.bot_menu.status,'confirmed');
 for(const other of [btn('0.57.1'),{...btn('0.57.0'),text:'Custom'},btn('0.57.0&room=1')])
  assert.deepEqual((await probe(other)).writes,[]);
});
