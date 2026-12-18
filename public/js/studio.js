/* The same catalogue swatch is used on the shelf, in the reel and on the receipt. */
(function (root) {
  'use strict';
  const models = new Set(['club', 'titan', 'neon', 'elite', 'arena', 'aurora', 'winter']);
  function model(id) { return models.has(id) ? id : 'club'; }

  function itemArt(item) {
    if(item?.suite&&root.LeuraRegalia)return root.LeuraRegalia.art(item);
    const glass=root.LeuraGlass?.find(item.id);
    if(glass||item.type==='arena'){
      const src=root.LeuraGlassMotion.poster(item.id);
      return '<div aria-hidden="true" class="item-art glass-card"><img src="'+src+'" alt=""></div>';
    }
    if(item.type==='puck') {
      const face=window.LeuraPucks.find(item.id)?.face ?? 1;
      return '<div class="item-art puck-preview" aria-hidden="true"><i class="puck-face" style="--fx:'+((face%4)*100/3)+'%;--fy:'+(Math.floor(face/4)*100/3)+'%"></i></div>';
    }
    if(item.type==='surround'){const key=['surround-pines','surround-auroralake','surround-gala'].includes(item.id)?item.id:'surround-club';return '<div class="item-art scene-preview" data-scene="'+key+'" aria-hidden="true"></div>';}
    const type = ['paddle', 'trail', 'arena'].includes(item.type) ? item.type : 'paddle';
    const color = /^#[0-9a-f]{6}$/i.test(item.color) ? item.color : '#81b6ed';
    const rgb = [1,3,5].map(i => parseInt(color.slice(i, i + 2), 16) / 255);
    const hi = Math.max(...rgb), lo = Math.min(...rgb), range = hi - lo;
    let hue = 0;
    if (range > 0) {
      const [r,g,b] = rgb;
      hue = 60 * (hi === r ? (g-b)/range : hi === g ? 2+(b-r)/range : 4+(r-g)/range);
    }
    const saturation = Math.min(1.45, range * 2.2);
    const light = (hi + lo) / 2;
    const finish = 'hue-rotate(' + Math.round(hue - 216) + 'deg) saturate(' +
      saturation.toFixed(2) + ') brightness(' + (.70 + 1.45 * light).toFixed(2) + ')';
    return '<div aria-hidden="true" class="item-art studio-art ' + type +
      '-preview" style="--item-color:' + color + ';--finish:' + finish +
      '"><div class="model-' + type + '"><i></i><b></b></div></div>';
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
  root.LeuraStudio = {model, itemArt, renderShowcase, syncCategory};
})(window);
