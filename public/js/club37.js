(()=>{
'use strict';
const $=id=>document.getElementById(id);
const theme=$('theme37');
try{theme.value=localStorage.getItem('leura.theme37')||'cyber';}catch{}
function apply(){
 const key=theme.value||'cyber';
 document.documentElement.dataset.ice=key;
 try{localStorage.setItem('leura.theme37',key);}catch{}
}
theme.onchange=apply;apply();
function favorites(user,equipped){
 const root=$('favoriteDisks');
 const owns=user?.owned||window.DaksiArena?.getPracticeState()?.inventory||[];
 const all=window.LeuraPucks.all.filter(p=>owns.includes(p.id)||p.id===equipped);
 const key='leura.display37.'+(user?user.id:'practice');
 let ids;
 try{ids=JSON.parse(localStorage.getItem(key));}catch{}
 if(!Array.isArray(ids))ids=[equipped,...all.map(p=>p.id).filter(id=>id!==equipped)];
 ids=Array.from({length:3},(_,i)=>all.some(p=>p.id===ids[i])?ids[i]:'');
 const save=()=>{try{localStorage.setItem(key,JSON.stringify(ids));}catch{$('favoriteNote').textContent='Хранилище недоступно';}};
 function draw(){
  root.replaceChildren();
  ids.forEach((id,i)=>{
   const item=all.find(p=>p.id===id);
   const area=document.createElement('div'),select=document.createElement('select'),open=document.createElement('button');
   open.type='button';open.ariaLabel=item?'Осмотреть · '+item.name:'Добавить шайбу';
   select.ariaLabel='Шайба '+(i+1);select.add(new Option('Выбрать',''));
   for(const p of all)select.add(new Option(p.name,p.id));
   select.value=id;
   select.onchange=()=>{
     const k=ids.indexOf(select.value);
     if(select.value&&k!==-1)ids[k]=id;
     ids[i]=select.value;save();draw();
   };
   const label=document.createElement('small');label.textContent=item?.rarity||'Свободно';
   area.append(open,select,label);root.append(area);
   if(!item){open.textContent='＋';open.onclick=()=>{if(select.showPicker)select.showPicker();else select.focus();};return;}
   const c=document.createElement('canvas');c.width=c.height=250;open.append(c);
   const stickers=user?user.stats?.puckArt?.[id]||[]:window.LeuraPuckArt.local(id);
   const finish=user?user.stats?.finishes?.[id]:window.LeuraPuckArt.localFinish(id);
   window.LeuraPuckArt.face(c,id,stickers,finish);
   open.onclick=()=>window.LeuraPuckArt.inspect({name:$('arenaProfileName').textContent,goals:user?.stats?.puckGoals?.[id],puck:id,stickers,finish});
  });
 }
 draw();
 $('makePassport').onclick=()=>{
  const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=720;
  const c=canvas.getContext('2d'),g=c.createLinearGradient(0,0,1080,620);
  g.addColorStop(0,'#143950');g.addColorStop(.51,'#071024');g.addColorStop(1,'#371849');
  c.fillStyle=g;c.fillRect(0,0,1080,720);
  function put(msg,x,y,sz,width,color='#fff',align='left'){
   c.fillStyle=color;c.font='italic 900 '+sz+'px sans-serif';c.textAlign=align;c.fillText(msg,x,y,width);
  }
  put('LEURA   /   HOCKEY CLUB',55,72,29,640,'#78e9ff');
  put($('arenaProfileName').textContent,55,160,63,640);
  put($('profileTitle').textContent,55,214,32,640,'#c7d7fa');
  put($('passportLeague').textContent,1025,124,39,300,'#e4bcff','right');
  put($('passportRating').textContent,1025,176,32,300,'#fff','right');
  c.fillStyle='#bad7ff40';c.fillRect(55,255,970,2);
  const items=Array.from(root.children).filter(el=>el.querySelector('canvas'));
  items.forEach((el,i)=>{
   const x=540+(i-(items.length-1)/2)*332;
   c.save();c.shadowColor=i%2?'#b976ff':'#54dafa';c.shadowBlur=26;c.drawImage(el.querySelector('canvas'),x-118,305,236,236);c.restore();
   put(el.querySelector('option:checked').textContent,x,600,34,308,'white','center');
   put(el.querySelector('small').textContent,x,646,24,306,'#90daff','center');
  });
  const a=document.createElement('a');a.href=canvas.toDataURL();a.download='LEURA-club.png';a.click();
 };
}
let iceKey;
function refresh(){
 const account=window.LeuraOnline?.getProfile(),practice=window.DaksiArena?.getPracticeEquipment();
 const id=(account?.equipped||practice)?.puck||window.LeuraPucks.starter;
 const item=window.LeuraPucks.find(id)||window.LeuraPucks.find(window.LeuraPucks.starter);
 const art=account?account.stats?.puckArt?.[id]||[]:window.LeuraPuckArt.local(id);
 const finish=account?account.stats?.finishes?.[id]:window.LeuraPuckArt.localFinish(id);
 favorites(account,id);
 $('soloName').textContent=item.name;
 $('soloGrade').textContent=item.rarity+' · Голы: '+(account?.stats?.puckGoals?.[id]||0);
 window.LeuraPuckArt.face($('soloDisk'),id,art,finish);
 const key=JSON.stringify([id,art,finish,window.LeuraPreferences?.get()?.tableLight,document.documentElement.dataset.theme]);
 if(key!==iceKey){
  $('iceName').textContent=item.name;
  $('icePuck').setAttribute('aria-label','Украсить шайбу «'+item.name+'»');
  window.LeuraPuckArt.face($('iceFace'),id,art,finish);
  iceKey=key;
 }
}
window.refreshKit=refresh;
window.addEventListener('leura:account',refresh);
document.addEventListener('DOMContentLoaded',refresh);
refresh();
})();
