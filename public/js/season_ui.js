(()=>{
 'use strict';
 const $=id=>document.getElementById(id),mk=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;return e;};
 const routes={cases:'Кейсы',shop:'Магазин',collection:'Коллекция',rating:'Рейтинг',friend:'Комната с друзьями',training:'Тренировка',settings:'Настройки'};
 const backgrounds={winter:'Зимний корт',aurora:'Полярное сияние',gala:'Золотой павильон',club:'Клубная классика'};
 const online=()=>window.LeuraOnline,scene=id=>id&&id!=='surround-club'?online()?.getCatalog()?.items.find(i=>i.id===id&&i.type==='surround'):null;
 let current={},catalogue=null,draft=null,saving=false,editing=false;
 const shown=(e,yes)=>{e.hidden=!yes;};
 function go(route){if(route==='friend')$('friendOpen').click();else if(route==='training')$('botMatchBtn').click();else if(route==='settings')document.querySelector('[data-action=settings]').click();else if(route==='collection')window.DaksiArena?.navigate('collection');else online().openSection(route);}
 function apply(c){
  if(!c)return;current=c;window.LeuraShowcase?.configure(c);document.documentElement.dataset.season=c.background;$('seasonName').textContent=c.title;$('seasonShopName').textContent=c.title;
  const linkBox=$('seasonLinks');linkBox.replaceChildren();
  for(const b of c.buttons){if((b.route==='friend'&&!c.friends)||(b.route==='shop'&&!c.shop)||(b.route==='cases'&&!c.cases))continue;const e=mk('button',b.label,'season-link');e.onclick=()=>go(b.route);linkBox.append(e);}
  shown(linkBox,!!linkBox.children.length);shown($('friendOpen'),c.friends);for(const e of document.querySelectorAll('button[data-open-section=cases],button[data-supply=cases]'))shown(e,c.cases);$('arenaOnline').dataset.shopOpen=String(c.shop);
  const account=online()?.getProfile();shown($('ownerProfile'),!!(account?.is_admin||account?.isAdmin));
  const puck=window.LeuraPucks?.find(account?.equipped?.puck),shelf=$('profilePuck');shelf.replaceChildren();shown(shelf,!!puck);
  if(puck){const icon=mk('i',undefined,'puck-face');icon.setAttribute('aria-hidden','true');icon.style.setProperty('--fx',(puck.face%4)*100/3+'%');icon.style.setProperty('--fy',Math.floor(puck.face/4)*100/3+'%');const copy=mk('div');copy.append(mk('small',puck.rarity+' · Моя шайба'),mk('b',puck.name));const change=mk('button','Коллекция','outline-button');change.onclick=()=>go('collection');shelf.append(icon,copy,change);}
  const feature=account&&scene(account.equipped?.surround),display=$('displayGear');display.replaceChildren();shown(display,!!feature);
  if(feature){display.dataset.scene=feature.id;const copy=mk('div');copy.append(mk('small',feature.rarity+' · Окружение'),mk('b',feature.name));display.append(copy);}
 }
 function equipScene(practice){
  const id=practice?window.DaksiArena?.getPracticeStyle?.()?.surroundId:online()?.getStyle?.()?.surroundId;
  $('game').dataset.scene=['surround-pines','surround-auroralake','surround-gala'].includes(id)?id:'surround-club';
  const style=window.LeuraPreferences?.get().rinkStyle;
  const classic=style==='classic-leura';
  $('game').dataset.layout=classic?'classic':'arcade';
  if(window.LeuraCourts){
    const court=style==='arcade-neon'&&(!id||id==='surround-club')?'neon':window.LeuraCourts.finishFor(id,classic?current.background:'club');
    window.LeuraCourts.select(court);
  }
 }
 function select(options,value,handler){const e=mk('select');for(const [v,t] of options){const o=mk('option',t);o.value=v;e.append(o);}e.value=value;e.onchange=()=>handler(e.value);return e;}
 function input(value,handler,type='text',max){const i=mk('input');i.type=type;i.value=value;if(max!=null)i[type==='number'?'max':'maxLength']=max;i.oninput=()=>handler(type==='number'?i.valueAsNumber:i.value);return i;}
 function field(title,control){const l=mk('label');l.append(mk('span',title),control);return l;}
 function toggle(label,checked,fn){const i=mk('input');i.type='checkbox';i.checked=checked;i.onchange=()=>fn(i.checked);return field(label,i);}
 function button(label,fn){const b=mk('button',label,'outline-button');b.type='button';b.onclick=fn;return b;}
 function group(title){const details=mk('details',undefined,'editor-group');details.append(mk('summary',title));return details;}
 function mark(list,id,on){return on?list.filter(x=>x!==id):[...new Set([...list,id])];}
 function renderEditor(){
  const area=$('seasonFields');area.replaceChildren();shown(area,true);const top=mk('div',undefined,'editor-main');
  top.append(field('Название сезона',input(draft.title,v=>draft.title=v,'text',36)),field('Фон лобби',select(Object.entries(backgrounds),draft.background,v=>draft.background=v)));
  const gates=group('Доступ к разделам');for(const [k,l] of [['freeCosmetics','Тестовый режим · бесплатные предметы и безлимитные кейсы'],['shop','Покупки за лэйры'],['cases','Открытие кейсов'],['friends','Создание комнат']])gates.append(toggle(l,draft[k],v=>draft[k]=v));
  const shop=group('Витрина и цены'),activeCosmetics=catalogue.items.filter(i=>i.type!=='surround'&&!i.leagueOnly),items=activeCosmetics.map(i=>[i.id,i.name]);const search=input('',v=>{for(const row of shop.querySelectorAll('[data-search]'))row.hidden=!row.dataset.search.includes(v.toLocaleLowerCase('ru'));},'search');shop.append(field('Найти косметику',search));
  for(const i of activeCosmetics){const row=mk('div',undefined,'editor-item');row.dataset.search=i.name.toLocaleLowerCase('ru');row.append(toggle(i.name,!draft.hiddenItems.includes(i.id),v=>draft.hiddenItems=mark(draft.hiddenItems,i.id,v)),field('Лэйры',input(draft.prices[i.id]??i.regular_price??i.price,v=>draft.prices[i.id]=v,'number',100000)));shop.append(row);}
  const cases=group('Кейсы, состав и шансы'),section=mk('div');let bid=catalogue.boxes.find(b=>b.id==='winter')?.id||catalogue.boxes[0].id;
  const allBoxes=()=>[...catalogue.boxes,...draft.customBoxes.map(b=>({...catalogue.boxes.find(x=>x.id===b.model),...b}))];
  const picker=select(allBoxes().map(b=>[b.id,b.name]),bid,v=>{bid=v;choices();});
  function choices(){section.replaceChildren();const box=allBoxes().find(b=>b.id===bid);const arr=(draft.weights[bid]||box.rewards.map(r=>({item_id:r.item_id,weight:Math.round(r.probability*10000)}))).filter(r=>activeCosmetics.some(i=>i.id===r.item_id));
   const total=()=>arr.reduce((s,x)=>s+(Number.isFinite(x.weight)?x.weight:0),0),labels=[];
   const commit=()=>{draft.weights[bid]=arr;labels.forEach((el,j)=>el.textContent=new Intl.NumberFormat('ru',{maximumFractionDigits:2}).format(arr[j].weight*100/(total()||1))+'%');};
   const custom=draft.customBoxes.find(b=>b.id===bid);
   if(custom){section.append(field('Название кейса',input(custom.name,v=>{custom.name=v;picker.selectedOptions[0].textContent=v;},'text',30)),field('Оформление',select(catalogue.boxes.map(b=>[b.id,b.name]),custom.model,v=>{custom.model=v;choices();})));}
   section.append(toggle('Кейс доступен',!draft.hiddenBoxes.includes(bid),v=>draft.hiddenBoxes=mark(draft.hiddenBoxes,bid,v)));
   arr.forEach((r,j)=>{const row=mk('div',undefined,'weight-row'),label=mk('output',new Intl.NumberFormat('ru',{maximumFractionDigits:2}).format(r.weight*100/total())+'%');labels.push(label);
    const weight=input(r.weight,v=>{r.weight=v;commit();},'number',10000);weight.min=1;
    row.append(field('Предмет',select(items,r.item_id,v=>{r.item_id=v;commit();})),field('Вес',weight),label,button('Убрать',()=>{arr.splice(j,1);draft.weights[bid]=arr;choices();}));section.append(row);});
   section.append(button('Добавить предмет',()=>{const next=activeCosmetics.find(i=>!arr.some(r=>r.item_id===i.id));if(next){arr.push({item_id:next.id,weight:100});draft.weights[bid]=arr;choices();}}));
  }
  const addCase=button('Создать авторский кейс',()=>{if(draft.customBoxes.length>=8)return;const id='custom-'+crypto.randomUUID().replaceAll('-','').slice(0,12);const item={id,name:'Новый кейс',model:'winter'};draft.customBoxes.push(item);const opt=mk('option',item.name);opt.value=id;picker.append(opt);bid=id;picker.value=id;choices();addCase.disabled=draft.customBoxes.length>=8;});addCase.disabled=draft.customBoxes.length>=8;
  cases.append(field('Выбери кейс',picker),addCase,section);choices();
  const links=group('Кнопки в лобби'),list=mk('div');
  function linkRows(){list.replaceChildren();draft.buttons.forEach((b,j)=>{const row=mk('div',undefined,'link-row');row.append(field('Надпись',input(b.label,v=>b.label=v,'text',26)),field('Открывает',select(Object.entries(routes),b.route,v=>b.route=v)),button('Убрать',()=>{draft.buttons.splice(j,1);linkRows();}));list.append(row);});if(draft.buttons.length<6)list.append(button('Добавить кнопку',()=>{draft.buttons.push({label:'Зимние кейсы',route:'cases'});linkRows();}));}linkRows();links.append(list);
  const save=button('Сохранить для всех игроков',async()=>{if(saving)return;saving=true;save.disabled=true;try{const ans=await online().request('/api/admin/season',{method:'POST',body:draft});draft=structuredClone(ans.config);if(online().getCatalog())online().getCatalog().club=ans.config;apply(ans.config);$('seasonAdminStatus').textContent='Опубликовано · версия '+draft.revision;}catch(e){$('seasonAdminStatus').textContent=e.message;}finally{saving=false;save.disabled=false;}});
  save.className='solid-button';area.append(top,gates,shop,cases,links,save,button('Загрузить сохранённое',loadEditor));
 }
 async function loadEditor(){if(editing)return;editing=true;try{catalogue=await online().request('/api/admin/season');draft=structuredClone(catalogue.config);renderEditor();$('seasonAdminStatus').textContent='';$('editSeason').textContent='Свернуть редактор';}catch(e){$('seasonAdminStatus').textContent=e.message;}finally{editing=false;}}
 $('editSeason').onclick=()=>{if($('seasonFields').hidden)void loadEditor();else{shown($('seasonFields'),false);$('editSeason').textContent='Открыть редактор';}};
 window.LeuraSeason={apply,equipScene,scene,getConfig:()=>current.title?current:null};window.addEventListener('leura:account',()=>{if(current.title)apply(current);});
})();