/* Local-only arena photo. The renderer uses the same cover/crop math as the preview. */
(function(root,factory){
 const api=factory(root);
 if(typeof module==='object'&&module.exports)module.exports=api;else root.LeuraCustomBackground=api;
})(typeof window!=='undefined'?window:globalThis,function(root){
 'use strict';
 const STORAGE='leura.custom-background.v1', defaults=()=>({src:'',enabled:true,zoom:100,x:50,y:50,dim:35});
 const clamp=(n,min,max,fallback)=>Number.isFinite(Number(n))?Math.max(min,Math.min(max,Number(n))):fallback;
 function normalize(v){v=v&&typeof v==='object'?v:{};return {src:typeof v.src==='string'&&v.src.length<1800000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v.src)?v.src:'',enabled:v.enabled!==false,zoom:clamp(v.zoom,100,200,100),x:clamp(v.x,0,100,50),y:clamp(v.y,0,100,50),dim:clamp(v.dim,0,75,35)};}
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
 async function load(){const start=revision;try{const saved=normalize(JSON.parse(root.localStorage.getItem(STORAGE)||'{}'));const loaded=saved.src?await decode(saved.src):null;if(revision!==start)return;active=saved;image=loaded;changed();}catch{}}
 function preview(){const cv=el('customBackgroundPreview'),c=cv?.getContext('2d');if(!c||!draft)return;
  const w=cv.width,h=cv.height,f={left:10,top:10,right:w-10,bottom:h-10};
  const bg=c.createLinearGradient(0,0,w,h);bg.addColorStop(0,'#1a3457');bg.addColorStop(1,'#0c182d');c.fillStyle=bg;c.fillRect(0,0,w,h);
  draw(c,f,draft,draftImage);
  c.strokeStyle='#c2def2bb';c.lineWidth=1.5;c.strokeRect(10,10,w-20,h-20);c.beginPath();c.moveTo(10,h/2);c.lineTo(w-10,h/2);c.stroke();
  c.beginPath();c.arc(w/2,h/2,44,0,Math.PI*2);c.stroke();
  for(const [y,color] of [[12,'#ff7382'],[h-12,'#59d9ff']]){c.strokeStyle=color;c.lineWidth=5;c.beginPath();c.moveTo(w*.32,y);c.lineTo(w*.68,y);c.stroke();}
  for(const [x,y,r,a,b] of [[w*.65,h*.25,25,'#ffc1b7','#c1394c'],[w*.33,h*.78,25,'#c7f7ff','#1375bc'],[w*.52,h*.55,9,'#ffffff','#777f92']]){const g=c.createRadialGradient(x-r*.25,y-r*.35,0,x,y,r);g.addColorStop(0,a);g.addColorStop(1,b);c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=g;c.fill();c.strokeStyle=a;c.lineWidth=1.8;c.stroke();}
  el('customZoomValue').value=draft.zoom+'%';el('customDimValue').value=draft.dim+'%';
 }
 const fields={customZoom:'zoom',customX:'x',customY:'y',customDim:'dim',customEnabled:'enabled'};
 function status(t){el('customBackgroundStatus').textContent=t;}
 function sync(){for(const [id,k] of Object.entries(fields)){const input=el(id);if(k==='enabled')input.checked=draft[k];else input.value=draft[k];}preview();}
 function open(button){if(!doc||!el('customBackgroundDialog').hidden)return;epoch++;busy=false;opener=button;draft={...active};draftImage=image;el('customBackgroundFile').value='';el('customBackgroundApply').disabled=false;status(image?'Фото сохранено на этом устройстве.':'');sync();el('customBackgroundDialog').hidden=false;el('customBackgroundTitle').focus();root.DaksiArena?.setBack(close);}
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
 function apply(){if(!draft||busy)return;try{if(draft.src)root.localStorage.setItem(STORAGE,JSON.stringify(draft));else root.localStorage.removeItem(STORAGE);}catch{status('Не удалось сохранить: проверь свободное место и доступ к хранилищу.');return;}active={...draft};image=draftImage;changed();close();}
 function init(){if(!el('customBackgroundDialog'))return;doc.addEventListener('click',e=>{const b=e.target.closest('[data-custom-background-open]');if(b)open(b);});el('customBackgroundClose').addEventListener('click',close);el('customBackgroundFile').addEventListener('change',e=>choose(e.target.files[0]));el('customBackgroundApply').addEventListener('click',apply);el('customBackgroundReset').addEventListener('click',()=>{epoch++;busy=false;draft=defaults();draftImage=null;el('customBackgroundApply').disabled=false;el('customBackgroundFile').value='';sync();status('Стандартное поле. Нажми «Применить», чтобы сохранить.');});for(const [id,k] of Object.entries(fields))el(id).addEventListener('input',e=>{if(!draft)return;draft[k]=k==='enabled'?e.target.checked:Number(e.target.value);preview();});el('customBackgroundDialog').addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();close();}if(e.key==='Tab'){const nodes=[...el('customBackgroundDialog').querySelectorAll('button:not([disabled]),input:not([disabled])')];const first=nodes[0],last=nodes[nodes.length-1];if(e.shiftKey&&doc.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&doc.activeElement===last){e.preventDefault();first.focus();}}});load();}
 if(doc){if(doc.readyState==='loading')doc.addEventListener('DOMContentLoaded',init,{once:true});else init();}
 return {paint,key,normalize,cover,hasPhoto:()=>!!(active.enabled&&image)};
});
