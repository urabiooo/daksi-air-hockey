/* The same catalogue swatch is used on the shelf, in the reel and on the receipt. */
(function (root) {
  'use strict';
  const models = new Set(['club', 'titan', 'neon', 'elite', 'arena', 'aurora', 'winter']);
  function model(id) { return models.has(id) ? id : 'club'; }

  const items = new Map(), renderer=root.DaksiArenaRenderer;
  const catalog=id=>items.get(id)||root.LeuraOnline?.getCatalog()?.items?.find(i=>i.id===id)||
    root.LeuraRegalia.byId.get(id)||root.DaksiArena?.getPracticeCatalog()?.find(i=>i.id===id);
  function look(item,scope='base'){
    const profile=scope==='practice'?null:root.LeuraOnline?.getProfile();
    const kit=profile?.equipped||root.DaksiArena?.getPracticeEquipment()||{};
    const custom=scope!=='base';
    const gear={puck:root.LeuraPucks.starter,paddle:'paddle-ion',arena:'arena-graphite',trail:'trail-clean'};
    if(custom)Object.assign(gear,kit);
    if(item)gear[item.type]=item.id;
    if(custom){
      if(!profile)Object.assign(gear,root.LeuraPersonal?.practice({}));
      gear.stickers=profile?profile.stats?.puckArt?.[gear.puck]:root.LeuraPuckArt?.local(gear.puck);
      gear.finish=profile?profile.stats?.finishes?.[gear.puck]:root.LeuraPuckArt?.localFinish(gear.puck);
    }
    gear.color=catalog(gear.paddle)?.color||'#58c9ff';
    gear.arenaColor=catalog(gear.arena)?.color||'#182b3b';
    gear.trailColor=catalog(gear.trail)?.color||'#90a1b5';
    if(custom&&gear.finish?.[2])gear.trailColor=root.LeuraShow?.tails[gear.finish[2]]||gear.trailColor;
    return gear;
  }
  // Paginated grids can contain a hundred items. Rasterize only visible cells,
  // and stop tracking them as soon as the image has been painted.
  function paint(node){
    const item=catalog(node.dataset.art);
    if(!item||!node.isConnected)return;
    const cv=document.createElement('canvas'),type=item.type;
    const scope=node.dataset.look;
    cv.width=type==='arena'?200:256;cv.height=type==='arena'?388:256;
    if(type==='puck')cv.className='puck-face';
    const gear=look(item,scope);
    if(type==='arena'&&scope==='worn'){
      gear.backdrop=root.LeuraCustomBackground.paint;
      gear.highContrast=root.LeuraPreferences?.get()?.highContrast;
    }
    const done=renderer.preview(cv,type,gear);
    if(!done){
      renderer.onFaceReady(()=>{if(node.isConnected)paint(node)});
      return;
    }
    node.replaceChildren(cv);
  }
  const visible=root.IntersectionObserver&&new IntersectionObserver(entries=>{
    for(const entry of entries)if(entry.isIntersecting){
      visible.unobserve(entry.target);paint(entry.target);
    }
  },{rootMargin:'160px'});
  if(root.customElements)root.customElements.define('leura-art',class extends HTMLElement{
    connectedCallback(){if(visible)visible.observe(this);else paint(this)}
    disconnectedCallback(){visible?.unobserve(this)}
  });
  function itemArt(item,scope='base'){
    if(!item||!/^[a-z0-9_-]+$/i.test(item.id))return '';
    if(item.type==='surround')return '<div class="item-art scene-preview" data-scene="'+item.id+'" aria-hidden="true"></div>';
    items.set(item.id,item);
    const kind=item.type==='puck'?' puck-preview':'';
    const swatch=safeColor(item.color);
    return '<leura-art class="item-art true45'+kind+'" data-art="'+item.id+'" data-look="'+
      (['worn','practice','account'].includes(scope)?scope:'base')+'" aria-hidden="true" style="--metal:'+swatch+'"></leura-art>';
  }
  // Cosmetic showcase is presentation only; it never issues purchases or alters inventory.
  const htmlEscape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const safeColor=value=>/^#[0-9a-f]{6}$/i.test(value||'')?value:'#72bce8';
  const typeNames={puck:'Шайба',paddle:'Бита',crest:'Накладка',trail:'След',arena:'Арена'};
  const rarityRank={'Базовая':0,'Редкая':1,'Эпическая':2,'Легендарная':3,'Мифическая':4};
  const showcases=new WeakMap();
  function renderShowcase(host,items,options={}){
    if(!host)return;
    const sorted=Array.from(items||[]).filter(x=>x&&x.id&&x.type!=='surround').sort((a,b)=>(rarityRank[b.rarity]??0)-(rarityRank[a.rarity]??0));
    const previous=showcases.get(host);
    const selected=sorted.find(x=>x.id===previous?.id)||sorted[0];
    host.hidden=!selected;
    if(!selected){host.replaceChildren();showcases.delete(host);return;}
    showcases.set(host,{id:selected.id,items:sorted,options});
    const e=htmlEscape,owned=Array.isArray(options.owned)&&options.owned.includes(selected.id);
    const equipped=options.equipped?.[selected.type]===selected.id;
    const price=owned?'В коллекции':selected.price===0?'Бесплатно':'◈ '+new Intl.NumberFormat('ru-RU').format(Number(selected.price)||0);
    const action=options.online?'data-inspect-item':'data-item';
    const label=options.online?'Рассмотреть':equipped?'Надето ✓':owned?'Надеть':'Выбрать';
    host.dataset.rarity=selected.rarity;
    host.dataset.featuredId=selected.id;
    host.style.setProperty('--item-color',safeColor(selected.color));
    host.innerHTML='<div class="cosmetic-hero-art">'+itemArt(selected)+'<div class="cosmetic-hero-stamp" aria-hidden="true">LEURA <span>STUDIO</span></div></div>'+
      '<div class="cosmetic-hero-info"><div class="cosmetic-kicker">КОЛЛЕКЦИЯ LEURA <span> / </span> '+e(typeNames[selected.type]||'Предмет')+'</div><h2>'+e(selected.name)+'</h2>'+
      '<div class="cosmetic-rarity-tag"><i aria-hidden="true"></i>'+e(selected.rarity||'Базовая')+'</div><p>'+e(selected.description)+'</p>'+
      (selected.collection?'<div class="cosmetic-series"><span>Серия</span><b>'+e(selected.collection)+'</b></div>':'')+
      '</div><div class="cosmetic-hero-footer"><div class="cosmetic-hero-actions"><span class="cosmetic-price">'+e(price)+'</span><button type="button" class="cosmetic-action" '+action+'="'+e(selected.id)+'" '+(!options.online&&equipped?'disabled':'')+'>'+label+'</button></div>'+
      '<div class="cosmetic-carousel"><button type="button" data-cosmetic-step="-1" aria-label="Предыдущий предмет" '+(sorted.length<2?'disabled':'')+'>‹</button><span aria-live="polite">'+(sorted.indexOf(selected)+1)+' / '+sorted.length+'</span><button type="button" data-cosmetic-step="1" aria-label="Следующий предмет" '+(sorted.length<2?'disabled':'')+'>›</button></div></div>';
  }
  function syncCategory(value){
    root.document.querySelectorAll('[data-cosmetic-filter]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.cosmeticFilter===value)));
  }
  root.document?.addEventListener('click',event=>{
    const chip=event.target.closest('[data-cosmetic-filter]');
    if(chip){const select=root.document.getElementById('catalogType');if(select){select.value=chip.dataset.cosmeticFilter;select.dispatchEvent(new Event('input',{bubbles:true}));syncCategory(select.value);}return;}
    const step=event.target.closest('[data-cosmetic-step]');if(!step)return;
    const host=step.closest('.cosmetic-showcase'),state=host&&showcases.get(host);
    if(!state||state.items.length<2)return;
    const i=state.items.findIndex(x=>x.id===state.id),direction=Number(step.dataset.cosmeticStep)===-1?-1:1;
    state.id=state.items[(i+direction+state.items.length)%state.items.length].id;
    renderShowcase(host,state.items,state.options);
    host.querySelector('[data-cosmetic-step="'+direction+'"]')?.focus({preventScroll:true});
  });
  root.LeuraStudio = {model, itemArt, look, renderShowcase, syncCategory};
})(window);
