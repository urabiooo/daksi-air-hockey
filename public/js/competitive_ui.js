/* Original LEURA rank emblems and player cards. Rendering never grants progress. */
(()=>{
'use strict';
const R=window.LeuraRanks,$=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const n=v=>new Intl.NumberFormat('ru-RU').format(v||0);
const color=v=>/^#[\da-f]{6}$/i.test(v||'')?v:'#a8b7cc';
function emblem(rank){
 const tier=R.TIERS.find(t=>t.id===rank.rankId)||R.TIERS[0];
 const wings=tier.index>=4?'<path class="rank-wing" d="M22 30 5 20 9 55 25 65M78 30 95 20 91 55 75 65"/>':'';
 const crown=tier.index>=8?'<path class="rank-crown" d="m33 21-4-13 13 6 8-11 8 11 13-6-4 13Z"/>':'';
 return `<svg class="rank-emblem" viewBox="0 0 100 112" aria-hidden="true" style="--rank-color:${tier.color}">${wings}${crown}<path class="rank-plate" d="M50 14 84 32 79 79 50 102 21 79 16 32Z"/><path class="rank-inset" d="M50 23 75 37 71 74 50 92 29 74 25 37Z"/><path class="rank-facet" d="M50 23v69L29 74l-4-37Z"/><path class="rank-sigil" d="m36 43 14-9 14 9-14 8Zm0 10 14 8 14-8v10l-14 9-14-9Z"/><text x="50" y="87" text-anchor="middle">${Number(rank.division)||1}</text></svg>`;
}
function render(me){
 const current=R.rank(me?.rating||0),hero=$('.rating-hero');
 if(hero){hero.style.setProperty('--rank-color',current.color);$('.rank-mark').innerHTML=emblem(current);}
 const lobby=$('.division-icon');if(lobby)lobby.innerHTML=emblem(current);
 const profile=$('.profile-emblem');if(profile)profile.innerHTML=emblem(current);
 if($('#lobbyStage'))$('#lobbyStage').textContent=me?`СТАДИЯ ${current.stageOrdinal} / ${R.TOTAL_STAGES}`:'ТВОЙ ПУТЬ НАЧИНАЕТСЯ С 0 RP';
 if($('#lobbyStageProgress'))$('#lobbyStageProgress').style.width=current.progress*100+'%';
 if($('#profileTitle')){$('#profileTitle').textContent=me?.title||'На старте';$('#profileTitle').style.color=color(me?.title_color);}
 if($('#profileCompetitiveStats'))$('#profileCompetitiveStats').innerHTML=[['Победы',me?.stats?.wins||0],['Матчи',me?.stats?.matches||0],['Лучший рейтинг',me?.stats?.peakRating||0],['Титулы',(me?.titles||[]).filter(t=>t.unlocked).length]].map(([label,value])=>`<div class="online-stat"><span>${label}</span><strong>${n(value)}</strong></div>`).join('');
 const road=$('#rankRoad');
 if(road){
  // Keep the user's expanded tier while account refreshes in the background.
  const opened=new Set([...road.querySelectorAll('details[open]')].map(e=>e.dataset.tier));
  road.innerHTML=R.TIERS.map(t=>{
   const active=current.rankId===t.id,passed=current.tierIndex>t.index;
   return `<details class="rank-stop ${active?'current':passed?'passed':'locked'}" data-tier="${t.id}" style="--rank-color:${t.color}" ${opened.has(t.id)?'open':''}><summary>${emblem({rankId:t.id,division:active?current.division:1})}<div class="rank-stop-copy"><span>${active?'ТВОЙ РАНГ':passed?'ПРОЙДЕН':'РАНГ '+String(t.index+1).padStart(2,'0')}</span><h3>${t.name}</h3><small>${t.stages} стадий · от ${n(t.base)} RP</small></div><b class="tier-state">${active?current.division+' / '+t.stages:passed?'✓':'+'}</b></summary><div class="stage-grid">${Array.from({length:t.stages},(_,i)=>{const threshold=t.base+i*t.step,reached=(me?.rating||0)>=threshold;return `<div class="stage-step ${reached?'reached':''} ${active&&i+1===current.division?'at-stage':''}"><b>${i+1}</b><small>${n(threshold)} RP</small></div>`;}).join('')}</div></details>`;
  }).join('');
 }
 const titles=$('#achievementGrid');if(titles){
  titles.innerHTML=me?(me.titles||[]).map(t=>`<article class="title-card ${t.unlocked?'unlocked':'locked'} ${me.title_id===t.id?'selected':''}" style="--title-color:${color(t.color)}"><span class="title-sign" aria-hidden="true">${t.unlocked?'✦':'◇'}</span><span class="eyebrow">${me.title_id===t.id?'ТВОЙ ТИТУЛ':t.unlocked?'ЗАСЛУЖЕН':'ЕЩЁ ВПЕРЕДИ'}</span><h3>${esc(t.name)}</h3><p>${esc(t.description)}</p><small>${t.need?n(t.current)+' / '+n(t.need):'Доступен каждому'}</small><button class="outline-button" data-equip-title="${esc(t.id)}" ${!t.unlocked||me.title_id===t.id?'disabled':''}>${me.title_id===t.id?'Выбран ✓':t.unlocked?'Выбрать титул':'Закрыт'}</button></article>`).join(''):'<div class="empty-state">Титулы открываются за сетевые победы, голы и ранги. Подключи аккаунт, чтобы начать путь.</div>';
 }
}
function card(player,local){
 const rank=R.rank(player.rating||0);
 return `<article class="versus-player ${local?'own':'rival'}" style="--player-color:${color(player.color||rank.color)}"><span class="versus-side">${local?'ТВОЯ СТОРОНА':'СОПЕРНИК'}${player.is_bot?' · БОТ':''}</span>${window.LeuraAvatars?.html(player)||''}${emblem(rank)}<h2>${esc(player.name)}</h2><p class="versus-title" style="color:${color(player.titleColor)}">${esc(player.title||'На старте')}</p><strong>${esc(player.rankLabel||rank.rankLabel)}</strong><small>${n(player.rating)} RP</small></article>`;
}
function intro(players,side,practice,friendly=false,slot=side){
 const panel=$('#matchIntro');if(!panel)return;
 const me=window.LeuraOnline?.getProfile();
 const own=practice?{name:me?.name||'Игрок',title:'Тренировка',rankLabel:'Без рейтинга',rating:0}:players?.[side];
 const rival=practice?{name:'DAKSI AI',title:'Тренировочный соперник',rankLabel:'Без рейтинга',rating:0}:players?.[side==='blue'?'red':'blue'];
 if(!own||!rival){panel.hidden=true;return;}
 const duo=!!players?.blue2;$('#matchIntroCards').classList.toggle('duo-intro',duo);
 if(duo){const group=team=>'<div class="versus-team">'+Object.entries(players).filter(([k])=>k.startsWith(team)).map(([k,p])=>card({...p,name:p.name+(k===slot?' · ТЫ':'')},team===side)).join('')+'</div>';$('#matchIntroCards').innerHTML=group(side)+'<span class="versus-divider">VS</span>'+group(side==='blue'?'red':'blue');}
 else $('#matchIntroCards').innerHTML=card(own,true)+'<span class="versus-divider" aria-hidden="true">VS</span>'+card(rival,false);
 $('#introMode').textContent=practice?'ТРЕНИРОВКА · ДО 5 ГОЛОВ':friendly?'С ДРУГОМ · ДО 5 ГОЛОВ · БЕЗ RP':'РЕЙТИНГОВЫЙ МАТЧ · ДО 5 ГОЛОВ';
 if(duo)$('#introMode').textContent='2 × 2 · ДО 5 ГОЛОВ · '+(friendly?'БЕЗ RP':'РЕЙТИНГ');
 if(!practice&&Object.values(players||{}).some(p=>p.is_bot))$('#introMode').textContent+=' · С БОТАМИ';
 panel.hidden=false;
}
function hideIntro(){if($('#matchIntro'))$('#matchIntro').hidden=true;}
window.LeuraCompetitive={render,emblem,intro,hideIntro};
window.addEventListener('leura:account',e=>render(e.detail));
render(null);
})();
