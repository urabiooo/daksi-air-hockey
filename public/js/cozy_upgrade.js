/* LEURA 0.29.x: personal practice wardrobe and earned practice milestones.
   This layer is cosmetic-only. It never writes online items, ratings or paid balances. */
(function () {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  })[c]);
  const category = {puck:'Шайба',paddle:'Бита',trail:'След',arena:'Поле'};
  const kinds = Object.keys(category);
  const storeKey = 'leura.practice.outfits.v1';
  let preview = {scope:'practice',id:null};
  let saved = readSaved();
  let observersReady = false;

  function practice() { return window.DaksiArena?.getPracticeState?.(); }
  function practiceItems() { return (window.DaksiArena?.getPracticeCatalog?.() || []).filter(item=>item.type!=='surround'); }
  function account() { return window.LeuraOnline?.getProfile?.(); }
  function accountItems() { return (window.LeuraOnline?.getCatalog?.()?.items || []).filter(item=>item.type!=='surround'); }
  function ownedFor(scope) {
    if (scope === 'account') return account()?.owned || account()?.inventory || [];
    return practice()?.inventory || [];
  }
  function itemsFor(scope) { return scope === 'account' ? accountItems() : practiceItems(); }
  function validPreset(slot) {
    if (!slot || typeof slot !== 'object' || !slot.gear || typeof slot.gear !== 'object') return null;
    const gear = {};
    for (const kind of kinds) {
      if (typeof slot.gear[kind] !== 'string' || slot.gear[kind].length > 100) return null;
      gear[kind] = slot.gear[kind];
    }
    return {gear, at: Number.isFinite(slot.at) ? slot.at : 0};
  }
  function readSaved() {
    try {
      const raw = JSON.parse(localStorage.getItem(storeKey) || 'null');
      if (Array.isArray(raw)) return Array.from({length:3}, (_,i) => validPreset(raw[i]));
    } catch {}
    return [null,null,null];
  }
  function persist() {
    try { localStorage.setItem(storeKey, JSON.stringify(saved)); return true; }
    catch { notify('Не удалось сохранить набор: хранилище недоступно.'); return false; }
  }
  function notify(message) {
    const t = $('#toast');
    if (!t) return;
    t.textContent = message;
    t.classList.add('show');
    clearTimeout(notify.timeout);
    notify.timeout = setTimeout(() => t.classList.remove('show'), 2800);
  }
  function ensureUi() {
    const page = $('#arenaCollection');
    if (page && !$('#cozyWardrobe')) {
      const section = document.createElement('section');
      section.id = 'cozyWardrobe';
      section.className = 'cozy-wardrobe';
      section.setAttribute('aria-label','Примерка экипировки');
      section.innerHTML =
        '<div class="cozy-heading"><div><span class="cozy-eyebrow">LEURA / МОЙ СТИЛЬ</span><h2>Примерочная</h2><p>Посмотри предмет до того, как надеть его.</p></div></div>' +
        '<div class="cozy-preview" id="cozyPreview" aria-live="polite"></div>' +
        '<div class="cozy-heading"><div><h3>Комплекты для тренировок</h3><p>До трёх любимых образов для тренировок. Хранятся только на этом устройстве.</p></div></div>' +
        '<div class="cozy-slots" id="cozySlots"></div>';
      page.insertBefore(section, page.querySelector('.gear-groups'));
    }
    const panel = $('[data-club-panel="profile/practice"]');
    if (panel && !$('#cozyMilestones')) {
      const section = document.createElement('section');
      section.className = 'cozy-milestones';
      section.id = 'cozyMilestones';
      section.setAttribute('aria-label','Достижения в тренировках');
      section.innerHTML = '<div class="cozy-heading"><div><span class="cozy-eyebrow">МОЙ ПУТЬ</span><h3>Достижения в тренировках</h3><p>Цели открываются за реальные завершённые тренировочные матчи.</p></div></div><div class="cozy-goals" id="cozyGoals"></div>';
      const history = panel.querySelector('#matchHistory');
      const historyHeading = history?.previousElementSibling;
      if (historyHeading?.classList.contains('section-heading')) historyHeading.before(section);
      else if (history) history.before(section);
      else panel.append(section);
    }
    if (!observersReady) {
      for (const scope of ['practice','account']) {
        const grid = $(scope === 'practice' ? '#collectionGrid' : '#onlineCollectionGrid');
        if (grid) new MutationObserver(() => addPreviewButtons(scope)).observe(grid,{childList:true});
      }
      observersReady = true;
    }
  }
  function addPreviewButtons(scope) {
    const grid = $(scope === 'practice' ? '#collectionGrid' : '#onlineCollectionGrid');
    if (!grid) return;
    for (const card of grid.querySelectorAll('.shop-card')) {
      if (card.querySelector('[data-cozy-preview]')) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'cozy-inspect';
      const original = scope === 'practice' ? card.querySelector('[data-item]') : card.querySelector('[data-server-item]');
      if (!original) continue;
      button.dataset.cozyPreview = original.dataset.item || original.dataset.serverItem;
      button.dataset.cozyScope = scope;
      button.textContent = 'Примерить';
      card.append(button);
    }
  }
  function currentItem() {
    const scope = preview.scope;
    const owned = new Set(ownedFor(scope));
    const items = itemsFor(scope);
    let selected = items.find(item => item.id === preview.id && owned.has(item.id));
    if (!selected) {
      const equipped = scope === 'account' ? account()?.equipped : practice()?.equipped;
      selected = items.find(item => item.id === equipped?.puck && owned.has(item.id)) ||
        items.find(item => owned.has(item.id) && kinds.includes(item.type));
    }
    if (selected) preview.id = selected.id;
    return selected;
  }
  function renderPreview() {
    const host = $('#cozyPreview');
    if (!host) return;
    const item = currentItem();
    if (!item) {
      host.innerHTML = '<p class="cozy-empty">Открой тренировочную коллекцию или войди в аккаунт, чтобы примерить экипировку.</p>';
      return;
    }
    const equipped = preview.scope === 'account' ? account()?.equipped : practice()?.equipped;
    const isEquipped = equipped?.[item.type] === item.id;
    const online = preview.scope === 'account';
    const action = online ? 'data-server-item="' + esc(item.id) + '"' : 'data-cozy-equip-practice="' + esc(item.id) + '"';
    const artwork = window.LeuraStudio?.itemArt?.(item) || '';
    host.innerHTML =
      '<div class="cozy-preview-art" style="--cozy-color:' + (/^#[\da-f]{6}$/i.test(item.color) ? item.color : '#79d4fa') + '">' + artwork + '</div>' +
      '<div class="cozy-preview-copy"><span class="cozy-eyebrow">' + (online?'СЕТЕВОЙ КОМПЛЕКТ':'ДЛЯ ТРЕНИРОВОК') + ' / ' +
      esc(category[item.type] || item.type) + '</span><h3>' + esc(item.name) + '</h3>' +
      '<p>' + esc(item.description || 'Оформление для твоего стиля.') + '</p>' +
      '<span class="cozy-rarity">' + esc(item.rarity || 'Базовая') + '</span>' +
      '<div class="cozy-preview-actions"><button type="button" class="cozy-primary" ' + action +
      (isEquipped ? ' disabled' : '') + '>' + (isEquipped?'Надето ✓':online?'Надеть в матчах':'Надеть для тренировок') + '</button></div></div>';
  }
  function renderSlots() {
    const host = $('#cozySlots');
    if (!host) return;
    const items = practiceItems();
    host.innerHTML = saved.map((slot,i) => {
      const index=i+1;
      const names=slot ? kinds.map(kind => items.find(x => x.id===slot.gear[kind])?.name).filter(Boolean) : [];
      return '<div class="cozy-slot"><span class="cozy-eyebrow">КОМПЛЕКТ ' + index + '</span>' +
        '<strong>' + (slot?'Образ №'+index:'Свободное место') + '</strong>' +
        '<p>' + (slot?esc(names.join(' · ') || 'Сохранённый комплект'):'Сохрани здесь любимое сочетание.') + '</p>' +
        '<div class="cozy-slot-actions"><button type="button" data-cozy-save="' + i + '">Сохранить</button>' +
        (slot?'<button type="button" data-cozy-apply="' + i + '">Надеть</button><button type="button" data-cozy-clear="' + i + '" aria-label="Очистить комплект ' + index + '">×</button>':'') +
        '</div></div>';
    }).join('');
  }
  function milestone(label,value,steps,unit) {
    const next=steps.find(n=>value<n);
    const previous=steps.filter(n=>n<=value).at(-1)||0;
    const target=next||steps.at(-1);
    const current=Math.min(value,target);
    const percent=next ? Math.max(0,Math.min(100,(value-previous)/(next-previous)*100)) : 100;
    return '<div class="cozy-goal '+(!next?'is-done':'')+'"><div class="cozy-goal-head"><strong>' + esc(label) +
      '</strong><span>' + (next?'До '+target+' '+esc(unit):'Достигнуто ✓') +
      '</span></div><div class="cozy-goal-track"><span style="width:' + percent.toFixed(1) + '%"></span></div>' +
      '<small>' + current + ' / ' + target + ' · открыто этапов: ' + steps.filter(n=>value>=n).length + '/' + steps.length + '</small></div>';
  }
  function renderProgress() {
    const host = $('#cozyGoals'),s=practice();
    if (!host || !s) return;
    const stats=s.stats||{},xp=Number(stats.xp)||0;
    const level=Math.floor(xp/300)+1,until=300-(xp%300);
    host.innerHTML =
      '<div class="cozy-next-level"><div><strong>Уровень '+level+'</strong><span>До следующего уровня '+until+' XP</span></div><div class="cozy-goal-track"><span style="width:'+((xp%300)/300*100).toFixed(1)+'%"></span></div></div>' +
      milestone('Сыгранные матчи',Number(stats.matches)||0,[1,10,50],'матчей') +
      milestone('Победы над ИИ',Number(stats.wins)||0,[1,5,20],'побед') +
      milestone('Забитые голы',Number(stats.goalsFor)||0,[5,25,100],'голов');
  }
  function refresh() {
    ensureUi();
    addPreviewButtons('practice');addPreviewButtons('account');
    if ($('#arenaCollection') && !$('#arenaCollection').hidden) {
      renderPreview(); renderSlots();
    }
    renderProgress();
  }
  function saveSlot(i) {
    const s=practice();
    if (!s) return;
    const owned=new Set(s.inventory||[]);
    if (!kinds.every(kind=>owned.has(s.equipped?.[kind]))) {
      notify('Не удалось сохранить: часть предметов отсутствует.');return;
    }
    const gear=Object.fromEntries(kinds.map(kind=>[kind,s.equipped[kind]]));
    const old=saved[i];
    saved[i]={gear,at:Date.now()};
    if (!persist()) {saved[i]=old;return;}
    notify('Комплект '+(i+1)+' сохранён для тренировок.');refresh();
  }
  function applySlot(i) {
    const slot=saved[i],s=practice();
    if (!slot||!s)return;
    const owned=new Set(s.inventory||[]),items=practiceItems();
    if (!kinds.every(kind=>owned.has(slot.gear[kind]) && items.some(item=>item.id===slot.gear[kind]&&item.type===kind))) {
      notify('Некоторые предметы отсутствуют в тренировочной коллекции.');return;
    }
    const result=window.DaksiArena?.equipPracticeSet?.(slot.gear);
    if (!result?.ok){notify(result?.error||'Не удалось надеть комплект.');return;}
    preview={scope:'practice',id:slot.gear.puck};
    notify('Комплект '+(i+1)+' надет для тренировок.');refresh();
  }
  document.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button)return;
    if(button.dataset.cozyPreview){
      const scope=button.dataset.cozyScope;
      if(scope!=='practice'&&scope!=='account')return;
      preview={scope,id:button.dataset.cozyPreview};document.getElementById('cozyPreview').dataset.active='true';
      refresh();$('#cozyWardrobe')?.scrollIntoView({block:'start',behavior:'smooth'});
    } else if (button.dataset.cozyEquipPractice) {
      const selected=itemsFor('practice').find(x=>x.id===button.dataset.cozyEquipPractice);
      if (!selected || !kinds.includes(selected.type)) {notify('Этот предмет недоступен.');return;}
      const result=window.DaksiArena?.equipPracticeSet?.({[selected.type]:selected.id});
      notify(result?.ok?'Экипировка выбрана для тренировок.':result?.error||'Не удалось надеть предмет.');
      refresh();
    } else if (button.hasAttribute('data-cozy-save')) saveSlot(Number(button.dataset.cozySave));
    else if (button.hasAttribute('data-cozy-apply')) applySlot(Number(button.dataset.cozyApply));
    else if (button.hasAttribute('data-cozy-clear')) {
      saved[Number(button.dataset.cozyClear)]=null;
      persist();refresh();
    }
  });
  document.addEventListener('leura:practice-update',refresh);
  document.addEventListener('leura:match-end',refresh);
  window.addEventListener('leura:account',refresh);
  window.addEventListener('leura:catalog',refresh);
  window.LeuraCozy={refresh};
  refresh();
})();