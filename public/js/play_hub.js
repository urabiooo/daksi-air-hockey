/* One page of gear at a time. Preserve position on equip or account refresh. */
(()=>{
 const pages=new WeakMap();
 function paginate(grid,filters){
  const cards=[...grid.querySelectorAll(':scope > .shop-card')],key=JSON.stringify(filters);
  let page=pages.get(grid);
  if(!page){
   const bar=document.createElement('div');
   bar.className='gear-pages';
   bar.innerHTML='<button aria-label="Предыдущая страница">←</button><span aria-live="polite"></span><button aria-label="Следующая страница">→</button>';
   grid.before(bar);
   page={bar,index:0};pages.set(grid,page);
  }
  if(page.key!==key){page.index=0;page.key=key}
  const size=12,count=Math.ceil(cards.length/size),[prev,label,next]=page.bar.children;
  function show(n){
   page.index=Math.max(0,Math.min(count-1,n));
   const start=page.index*size;
   cards.forEach((card,i)=>card.hidden=i<start||i>=start+size);
   page.bar.hidden=!cards.length;
   label.textContent=(start+1)+'–'+Math.min(start+size,cards.length)+' из '+cards.length;
   prev.disabled=!page.index;next.disabled=page.index>=count-1;
  }
  prev.onclick=()=>show(page.index-1);next.onclick=()=>show(page.index+1);
  show(page.index);
 }
 window.LeuraHub={paginate};
 const picker=document.getElementById('clubModePicker'),button=document.getElementById('changeFormat');
 const dialog=document.createElement('dialog');
 dialog.id='chooseArena';dialog.setAttribute('aria-labelledby','chooseTitle');
 dialog.innerHTML='<header><h2 id="chooseTitle">Выбери режим</h2><button aria-label="Закрыть">×</button></header>';
 document.body.append(dialog);
 const placeholder=document.createComment('arena picker');
 picker.before(placeholder);
 const close=()=>{picker.open=false;if(dialog.open)dialog.close()};
 dialog.querySelector('button').onclick=close;
 dialog.addEventListener('click',e=>{if(e.target.closest('[data-arena-mode]'))close()});
 dialog.onclose=()=>{
  picker.open=false;placeholder.after(picker);button.focus({preventScroll:true});
  window.DaksiArena?.restoreBack();
 };
 picker.addEventListener('toggle',()=>{
  if(!picker.open)return close();
  if(dialog.open)return;
  dialog.append(picker);dialog.showModal();
  window.DaksiArena?.setBack(close);
  picker.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
 });
})();
