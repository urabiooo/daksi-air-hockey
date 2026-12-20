/* Local-only arena photo. The renderer uses the same cover/crop math as the preview. */
(function(root,factory){
 const api=factory(root);
 if(typeof module==='object'&&module.exports)module.exports=api;else root.LeuraCustomBackground=api;
})(typeof window!=='undefined'?window:globalThis,function(root){
 'use strict';
 const places=['sky','lake','gold'];
 const STORAGE='leura.custom-background.v1', defaults=()=>({src:'',place:'',enabled:true,zoom:100,x:50,y:50,dim:35});
 const clamp=(n,min,max,fallback)=>Number.isFinite(Number(n))?Math.max(min,Math.min(max,Number(n))):fallback;
 function normalize(v){v=v&&typeof v==='object'?v:{};return {place:places.includes(v.place)?v.place:'',src:typeof v.src==='string'&&v.src.length<1800000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v.src)?v.src:'',enabled:v.enabled!==false,zoom:clamp(v.zoom,100,200,100),x:clamp(v.x,0,100,50),y:clamp(v.y,0,100,50),dim:clamp(v.dim,0,75,35)};}
 function cover(iw,ih,w,h,opts){if(![iw,ih,w,h].every(n=>Number.isFinite(n)&&n>0))return null;const ratio=Math.max(w/iw,h/ih)*opts.zoom/100;const sw=w/ratio,sh=h/ratio;return {sx:(iw-sw)*opts.x/100,sy:(ih-sh)*opts.y/100,sw,sh};}
 let active=defaults(),image=null,revision=0,draft=null,draftImage=null,opener=null,epoch=0,busy=false;
 const doc=root.document;
 const el=id=>doc?.getElementById(id);
 function decode(src){return new Promise((resolve,reject)=>{const img=new root.Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('Не удалось прочитать изображение.'));img.src=src;});}
 function usable(s){return !!s?.field&&!s.highContrast;}
 function draw(c,f,opts,img){if(!opts.enabled||!img)return false;const x=f.left,y=f.top,w=f.right-x,h=f.bottom-y;const crop=cover(img.naturalWidth,img.naturalHeight,w,h,opts);if(!crop)return false;c.save();c.beginPath();c.rect(x,y,w,h);c.clip();c.drawImage(img,crop.sx,crop.sy,crop.sw,crop.sh,x,y,w,h);c.fillStyle='rgba(0,8,22,'+opts.dim/100+')';c.fillRect(x,y,w,h);c.restore();return true;}
 function paint(c,s){return usable(s)&&draw(c,s.field,active,image);}
 function key(s){return usable(s)&&active.enabled&&image?'custom:'+revision:'';}
 function changed(){revision++; for(const b of doc.querySelectorAll('[data-custom-background-open]')){b.dataset.photo=active.enabled&&image?'on':'off';}root.dispatchEvent?.(new Event('leura:custom-background'));}
 function source(opts){
  return opts.place?el('places45').querySelector('[data-place="'+opts.place+'"] img').src:opts.src;
 }
 async function load(){const start=revision;try{const saved=normalize(JSON.parse(root.localStorage.getItem(STORAGE)||'{}'));const url=source(saved),loaded=url?await decode(url):null;if(revision!==start)return;active=saved;image=loaded;changed();
   if(draft&&!busy&&!draftImage&&!draft.src&&!draft.place){draft={...active};draftImage=image;sync()}}catch{}}
 let frame=0;
 function preview(){
  if(!draft)return;
  el('customZoomValue').value=draft.zoom+'%';el('customDimValue').value=draft.dim+'%';
  el('contrast45').hidden=!root.LeuraPreferences?.get().highContrast;
  el('customBackgroundReset').disabled=!draft.src;
  const place=draft.enabled&&draftImage?(draft.place||'photo'):'off';
  for(const b of el('places45').children){
    b.hidden=b.dataset.place==='photo'&&!draft.src;
    b.setAttribute('aria-pressed',String(b.dataset.place===place));
  }
  if(frame)return;
  frame=root.requestAnimationFrame(()=>{
    frame=0;if(!draft)return;
    const cv=el('customBackgroundPreview'),g=root.LeuraStudio.look(null,'worn');
    const prefs=root.LeuraPreferences?.get();
    g.hideTrail=root.DaksiArena?.reducedMotion()||prefs?.quality==='performance';
    g.backdrop=(c,s)=>draw(c,s.field,draft,draftImage);
    if(!root.DaksiArenaRenderer.preview(cv,'court',g))root.DaksiArenaRenderer.onFaceReady(preview);
  });
 }
 async function place(id){
  const ticket=++epoch;
  if(!draft)return;
  if(id==='off'){
    busy=false;el('customBackgroundApply').disabled=false;
    draft.enabled=false;sync();status('Будет видно поле из твоей экипировки.');return;
  }
  const next={...defaults(),src:draft.src,place:places.includes(id)?id:''};
  busy=true;el('customBackgroundApply').disabled=true;
  try{
    const img=await decode(source(next));
    if(ticket!==epoch||!draft)return;
    draft=next;draftImage=img;sync();status('Нажми «Применить», чтобы сохранить.');
  }catch{if(ticket===epoch&&draft)status('Не получилось открыть фон. Повтори попытку.')}
  finally{if(ticket===epoch&&draft){busy=false;el('customBackgroundApply').disabled=false}}
 }
 const fields={customZoom:'zoom',customX:'x',customY:'y',customDim:'dim',customEnabled:'enabled'};
 function status(t){el('customBackgroundStatus').textContent=t;}
 function sync(){for(const [id,k] of Object.entries(fields)){const input=el(id);if(k==='enabled'){input.checked=!!draftImage&&draft[k];input.disabled=!draftImage;}else input.value=draft[k];}preview();}
 function open(button){if(!doc||!el('customBackgroundDialog').hidden)return;epoch++;busy=false;opener=button;draft={...active};draftImage=image;el('customBackgroundFile').value='';el('customBackgroundApply').disabled=false;status('');el('customBackgroundDialog').querySelector('.settings-card').scrollTop=0;sync();el('customBackgroundDialog').hidden=false;el('customBackgroundTitle').focus();root.DaksiArena?.setBack(close);}
 function close(){if(!doc||el('customBackgroundDialog').hidden)return;epoch++;busy=false;el('customBackgroundDialog').hidden=true;draft=null;draftImage=null;el('customBackgroundFile').value='';opener?.focus();opener=null;root.DaksiArena?.restoreBack();}
 async function choose(file){if(!draft||!file)return;const ticket=++epoch;
 if(!(/^(image\/(jpeg|png|webp|jpg))$/i.test(file.type)||(!file.type&&/\.(png|jpe?g|webp)$/i.test(file.name)))||file.size>15*1024*1024){busy=false;el('customBackgroundApply').disabled=false;status('Выбери JPG, PNG или WebP размером до 15 МБ.');return;}
 busy=true;el('customBackgroundApply').disabled=true;status('Подготавливаем фото…');// The production CSP permits data images but deliberately excludes blob URLs.
 try{
 const url=await new Promise((ok,fail)=>{
   const reader=new root.FileReader();
   reader.onload=()=>ok(reader.result);
   reader.onerror=reader.onabort=()=>fail(Error('Нет доступа к фото. Попробуй выбрать его ещё раз.'));
   reader.readAsDataURL(file);
 });
 if(ticket!==epoch||!draft)return;
 const source=await decode(url);if(source.naturalWidth*source.naturalHeight>50000000)throw Error('Фото слишком большое. Выбери изображение поменьше.');
 const scale=Math.min(1,1200/source.naturalWidth,1600/source.naturalHeight);const cv=doc.createElement('canvas');cv.width=Math.max(1,Math.round(source.naturalWidth*scale));cv.height=Math.max(1,Math.round(source.naturalHeight*scale));const c=cv.getContext('2d');c.fillStyle='#18273c';c.fillRect(0,0,cv.width,cv.height);c.drawImage(source,0,0,cv.width,cv.height);let src;for(const q of [.86,.74,.60,.46]){src=cv.toDataURL('image/jpeg',q);if(src.length<1800000)break;}const loaded=await decode(src);
 if(ticket!==epoch||!draft)return;
 const next=normalize({...defaults(),src});if(!next.src)throw Error('Не удалось сжать фото. Выбери другой файл.');draft=next;draftImage=loaded;sync();status('Фото готово. Настрой и нажми «Применить».');
 }catch(e){if(ticket===epoch&&draft)status(e.message||'Ошибка загрузки фото.');}finally{if(ticket===epoch&&draft){busy=false;el('customBackgroundApply').disabled=false;}}
 }
 function apply(){if(!draft||busy)return;try{if(draft.src||draft.place)root.localStorage.setItem(STORAGE,JSON.stringify(draft));else root.localStorage.removeItem(STORAGE);}catch{status('Не удалось сохранить: проверь свободное место и доступ к хранилищу.');return;}active={...draft};image=draftImage;changed();close();}
 function init(){
 if(!el('customBackgroundDialog'))return;
 el('places45').onclick=e=>{const b=e.target.closest('button');if(b)place(b.dataset.place)};
 const cv=el('customBackgroundPreview');
 let pan;
 cv.onpointerdown=e=>{
   if(!e.isPrimary||!draftImage||!draft?.enabled)return;
   const box=cv.getBoundingClientRect(),iw=draftImage.naturalWidth,ih=draftImage.naturalHeight;
   const w=box.width*.888,h=box.height*1784/1940,crop=cover(iw,ih,w,h,draft);
   if(!crop)return;
   cv.setPointerCapture(e.pointerId);
   pan={x:draft.x,y:draft.y,left:e.clientX,top:e.clientY,
     dx:iw-crop.sw>.01?100*crop.sw/w/(iw-crop.sw):0,
     dy:ih-crop.sh>.01?100*crop.sh/h/(ih-crop.sh):0};
 };
 cv.onpointermove=e=>{
   if(!pan||!draft||!cv.hasPointerCapture(e.pointerId))return;
   draft.x=clamp(Math.round(pan.x-(e.clientX-pan.left)*pan.dx),0,100,50);
   draft.y=clamp(Math.round(pan.y-(e.clientY-pan.top)*pan.dy),0,100,50);
   sync();
 };
 cv.onlostpointercapture=()=>{pan=null};
 doc.addEventListener('click',e=>{const b=e.target.closest('[data-custom-background-open]');if(b)open(b);});el('customBackgroundClose').addEventListener('click',close);el('customBackgroundFile').addEventListener('change',e=>choose(e.target.files[0]));el('customBackgroundApply').addEventListener('click',apply);el('customBackgroundReset').addEventListener('click',()=>{epoch++;busy=false;if(draft.place)draft.src='';else{draft=defaults();draftImage=null}el('customBackgroundApply').disabled=false;el('customBackgroundFile').value='';sync();status('Фото удалится после нажатия «Применить».');});for(const [id,k] of Object.entries(fields))el(id).addEventListener('input',e=>{if(!draft)return;draft[k]=k==='enabled'?e.target.checked:Number(e.target.value);if(!draftImage&&k==='enabled'&&draft.enabled)status('Сначала выбери фон или загрузи фото.');preview();});el('customBackgroundDialog').addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();close();}if(e.key==='Tab'){const nodes=[...el('customBackgroundDialog').querySelectorAll('button:not([disabled]),input:not([disabled])')];const first=nodes[0],last=nodes[nodes.length-1];if(e.shiftKey&&doc.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&doc.activeElement===last){e.preventDefault();first.focus();}}});load();}
 if(doc){if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',init,{once:true});else init();}
 return {paint,key,normalize,cover,hasPhoto:()=>!!(active.enabled&&image)};
});
