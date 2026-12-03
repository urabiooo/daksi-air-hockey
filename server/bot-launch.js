'use strict';
const {version}=require('../package.json');
const label='LEURA '+version.split('.').slice(0,2).join('.')+' · ИГРАТЬ';

function launchURL(base,screen){
  const url=new URL(base);
  if(url.protocol!=='https:'||url.username||url.password)throw Error('Для входа в Telegram нужен HTTPS-адрес игры.');
  url.searchParams.set('launch','telegram');
  url.searchParams.set('v',version);
  if(screen)url.searchParams.set('leura',screen);
  return url;
}
function menuButton(base){return {type:'web_app',text:label,web_app:{url:launchURL(base).href}};}

// Repair only the chat whose owner just requested a launch. Never enumerate
// player records or send unsolicited messages. Inherit the current bot-wide
// menu so an old per-chat URL cannot survive future deployments.
async function restoreOwnMenu(call,message){
  const chat=message?.chat;
  if(chat?.type!=='private'||!Number.isSafeInteger(chat.id)||chat.id<=0||message?.from?.id!==chat.id)return false;
  try {return await call('setChatMenuButton',{chat_id:chat.id,menu_button:{type:'default'}},{timeout:3000})===true;}
  catch {return false;} // The fresh launch reply still works if this optional repair fails.
}
module.exports={launchURL,menuButton,restoreOwnMenu,label};
