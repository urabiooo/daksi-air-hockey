/* Original LEURA rank emblems and player cards. Rendering never grants progress. */
(()=>{
'use strict';
const R=window.LeuraRanks,$=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const n=v=>new Intl.NumberFormat('ru-RU').format(v||0);
const color=v=>/^#[\da-f]{6}$/i.test(v||'')?v:'#a8b7cc';
function emblem(rank){
 const tier=R.TIERS.find(t=>t.id===rank.rankId)||R.TIERS[0];
 return '<span aria-hidden="true" class="rank-emblem rank-medal" style="--mx:'+(tier.index%4)*100/3+'%;--my:'+Math.floor(tier.index/4)*50+'%"></span>';
}
let renderedAccount;
function render(me){
 if(renderedAccount===me)return;
 renderedAccount=me;
 const current=R.rank(me?.rating||0),hero=$('.rating-hero');
 if(hero){hero.style.setProperty('--rank-color',current.color);$('.rank-mark').innerHTML=emblem(current);}
 const lobby=$('.division-icon');if(lobby)lobby.innerHTML=emblem(current);
 const profile=$('.profile-emblem');if(profile)profile.innerHTML=emblem(current);
 if($('#lobbyStage'))$('#lobbyStage').textContent=me?`СТАДИЯ ${current.stageOrdinal} / ${R.TOTAL_STAGES}`:'ТВОЙ ПУТЬ НАЧИНАЕТСЯ С 0 RP';
 if($('#lobbyStageProgress'))$('#lobbyStageProgress').style.width=current.progress*100+'%';
 if($('#profileTitle')){$('#profileTitle').textContent=me?.title||'На старте';$('#profileTitle').style.color=color(me?.title_color);}
 const stats=me?.stats||{};
 const rate=stats.matches?Math.round((stats.wins||0)/stats.matches*100)+'%':'—';
 $('#profileCompetitiveStats').innerHTML=[['Матчи',n(stats.matches)],['Победы',n(stats.wins)],['Побед, %',rate],['Голы',n(stats.goalsFor)]]
   .map(([label,value])=>'<div class="online-stat"><span>'+label+'</span><strong>'+value+'</strong></div>').join('');
 $('#peak45').textContent=me?'Рекорд · '+n(Math.max(stats.peakRating||0,me.rating||0))+' RP':'';
 const title=(me?.titles||[]).filter(t=>t.need&&!t.unlocked).sort((a,b)=>b.current/b.need-a.current/a.need)[0];
 const nextTitle=$('#nextTitle45');
 nextTitle.hidden=!title;
 if(title){
   nextTitle.style.setProperty('--tone',color(title.color));
   nextTitle.style.setProperty('--earned',100*title.current/title.need+'%');
   nextTitle.innerHTML='<span>Следующий титул</span><strong>'+esc(title.name)+'</strong><b>'+n(title.current)+' / '+n(title.need)+' ›</b><i></i>';
   nextTitle.title=title.description;
 }
 if($('#findMyStage'))$('#findMyStage').hidden=!me;
 if($('#passportLeague'))$('#passportLeague').textContent=me?current.rankLabel:'Без рейтинга';
 if($('#passportRating'))$('#passportRating').textContent=me?n(me.rating)+' RP':'Тренировка';
 const avatar=$('#passportAvatar');if(avatar && !avatar.querySelector('img'))avatar.textContent=Array.from(me?.name||'Л')[0].toLocaleUpperCase();
 renderRoad(current,me?.rating||0,!!me);
 const titles=$('#achievementGrid');if(titles){
  titles.innerHTML=me?(me.titles||[]).map(t=>`<article class="title-card ${t.unlocked?'unlocked':'locked'} ${me.title_id===t.id?'selected':''}" style="--title-color:${color(t.color)}"><span class="title-sign" aria-hidden="true">${t.unlocked?'✦':'◇'}</span><span class="eyebrow">${me.title_id===t.id?'ТВОЙ ТИТУЛ':t.unlocked?'ЗАСЛУЖЕН':'ЕЩЁ ВПЕРЕДИ'}</span><h3>${esc(t.name)}</h3><p>${esc(t.description)}</p><small>${t.need?n(t.current)+' / '+n(t.need):'Доступен каждому'}</small><button class="outline-button" data-equip-title="${esc(t.id)}" ${!t.unlocked||me.title_id===t.id?'disabled':''}>${me.title_id===t.id?'Выбран ✓':t.unlocked?'Выбрать титул':'Закрыт'}</button></article>`).join(''):'<div class="empty-state">Титулы открываются за сетевые победы, голы и ранги. Подключи аккаунт, чтобы начать путь.</div>';
 }
}
function renderRoad(current,rating,connected){
 const road=$('#rankRoad'),tier=R.TIERS[current.tierIndex],next=R.TIERS[current.tierIndex+1];
 const nextLabel=current.maxRank?'Высшая стадия':R.rank(current.nextRating).rankLabel;
 const remaining=current.maxRank?'Высшая стадия':n(current.nextRating-rating)+' RP до '+nextLabel;
 const nextTier=next?'До «'+next.name+'» · '+n(next.base-rating)+' RP':remaining;
 const strip=$('#toRoad45');
 strip.querySelector('span').textContent=connected?remaining:R.TIERS.length+' лиг';
 strip.style.setProperty('--done',current.progress*100+'%');
 $('#nextLeague45 span').textContent='Дорога лиг';
 $('#nextLeague45 b').textContent=(connected?nextTier:R.TOTAL_STAGES+' стадий')+'  ›';
 $('#stepNews45').textContent=connected?remaining:'Рейтинг · '+R.TIERS.length+' лиг';
 $('#medalNews45').innerHTML=emblem({rankId:next?.id||tier.id});
 const total=next?tier.end:tier.end-tier.step;
 const percent=Math.min(100,(rating-tier.base)/(total-tier.base)*100);
 $('#goal45').innerHTML='<div><b>'+esc(connected?nextTier:'Начни с первого матча')+'</b><small>Стадия '+current.stageOrdinal+' из '+R.TOTAL_STAGES+'</small></div>'+
   '<i style="--pct:'+percent+'%"></i><div><span>'+n(tier.base)+' RP</span><span>'+n(total)+' RP</span></div>';
 const route=$('#route45');
 if(!route.children.length)route.innerHTML=R.TIERS.map(t=>'<button type="button" aria-label="'+esc(t.name)+'" data-rank45="'+t.id+'">'+emblem({rankId:t.id})+'</button>').join('');
 for(const b of route.children){
   const t=R.TIERS.find(x=>x.id===b.dataset.rank45);
   b.setAttribute('aria-current',t.id===current.rankId?'step':'false');
   b.classList.toggle('achieved',t.index<=tier.index);
 }
 // Keep the user's expanded tier across account refreshes. Initial render
 // expands the active tier even if the Telegram session arrived after boot.
 const opened=new Set([...road.querySelectorAll('details[open]')].map(e=>e.dataset.tier));
 if(road.dataset.current!==tier.id||road.dataset.connected!==String(connected))opened.add(tier.id);
 road.dataset.current=tier.id;road.dataset.connected=String(connected);
 const plural=k=>k%10===1&&k%100!==11?'стадия':k%10>=2&&k%10<=4&&!(k%100>=12&&k%100<=14)?'стадии':'стадий';
 road.innerHTML=R.TIERS.map(t=>{
   const active=current.rankId===t.id,passed=current.tierIndex>t.index;
   const tag=active?'ТВОЯ ЛИГА':passed?'ПРОЙДЕНО':next===t?'СЛЕДУЮЩАЯ ЛИГА':'ЛИГА '+String(t.index+1).padStart(2,'0');
   const label=active?current.division+' / '+t.stages:passed?'✓':'＋';
   const stages=Array.from({length:t.stages},(_,i)=>{
     const threshold=t.base+i*t.step,reached=rating>=threshold,here=active&&i+1===current.division;
     return '<div class="stage-step '+(reached?'reached ':'')+(here?'at-stage':'')+'"'+(here?' aria-current="step"':'')+'><b>'+(here?'◆ ':'')+(i+1)+'</b><small>'+n(threshold)+' RP</small></div>';
   }).join('');
   const prize=R.TITLES.find(title=>title.id==='rank_'+t.id);
   return '<details class="rank-stop '+(active?'current':passed?'passed':'locked')+'" data-tier="'+t.id+'" style="--rank-color:'+t.color+'" '+(opened.has(t.id)?'open':'')+'>'+
     '<summary>'+emblem({rankId:t.id})+'<div class="rank-stop-copy"><span>'+tag+'</span><h3>'+esc(t.name)+'</h3><small>'+t.stages+' '+plural(t.stages)+' · от '+n(t.base)+' RP</small></div><b class="tier-state">'+label+'</b></summary>'+
     '<div class="stage-grid">'+stages+'</div>'+(prize?'<p class="prize45">Титул «'+esc(prize.name)+'» за '+n(t.base)+' RP</p>':'')+'</details>';
 }).join('');
}
function card(player,local){
 const rank=R.rank(player.rating||0),scene=window.LeuraSeason?.scene(player.surround);
 return `<article class="versus-player ${local?'own':'rival'}" style="--player-color:${color(player.color||rank.color)}"><span class="versus-side">${local?'ТВОЯ СТОРОНА':'СОПЕРНИК'}</span>${window.LeuraAvatars?.html(player)||''}${emblem(rank)}<h2>${esc(player.name)}</h2><p class="versus-title" style="color:${color(player.titleColor)}">${esc(player.title||'На старте')}</p><strong>${esc(player.rankLabel||rank.rankLabel)}</strong><small>${n(player.rating)} RP</small>${scene?'<span class="intro-gear">'+esc(scene.name)+'</span>':''}</article>`;
}
function intro(players,side,practice,friendly=false,slot=side){
 const panel=$('#matchIntro');if(!panel)return;
 const me=window.LeuraOnline?.getProfile();
 const own=practice?{name:me?.name||'Игрок',title:'Тренировка',rankLabel:'Без рейтинга',rating:0}:players?.[side];
 const rival=practice?{name:window.DaksiBrowser?.practiceLevel==='pro'?'DAKSI PRO':'DAKSI AI',title:'Тренировочный соперник',rankLabel:'Без рейтинга',rating:0}:players?.[side==='blue'?'red':'blue'];
 if(!own||!rival){panel.hidden=true;return;}
 const duo=!!players?.blue2;$('#matchIntroCards').classList.toggle('duo-intro',duo);
 if(duo){const group=team=>'<div class="versus-team">'+Object.entries(players).filter(([k])=>k.startsWith(team)).map(([k,p])=>card({...p,name:p.name+(k===slot?' · ТЫ':'')},team===side)).join('')+'</div>';$('#matchIntroCards').innerHTML=group(side)+'<span class="versus-divider">VS</span>'+group(side==='blue'?'red':'blue');}
 else $('#matchIntroCards').innerHTML=card(own,true)+'<span class="versus-divider" aria-hidden="true">VS</span>'+card(rival,false);
 $('#introMode').textContent=practice?'ТРЕНИРОВКА · ДО 5 ГОЛОВ':friendly?'С ДРУГОМ · ДО 5 ГОЛОВ · БЕЗ RP':'РЕЙТИНГОВЫЙ МАТЧ · ДО 5 ГОЛОВ';
 if(duo)$('#introMode').textContent='2 × 2 · ДО 5 ГОЛОВ · '+(friendly?'БЕЗ RP':'РЕЙТИНГ');

 panel.hidden=false;
}
function hideIntro(){if($('#matchIntro'))$('#matchIntro').hidden=true;}
window.LeuraCompetitive={render,emblem,intro,hideIntro};
window.addEventListener('leura:account',e=>render(e.detail));
render(null);
})();
