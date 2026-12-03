/* Local controls never change server physics or account balances. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.LeuraComfort=api;})(typeof window!=='undefined'?window:globalThis,()=>{
 const defaults={quality:'auto',control:'relative',sensitivity:1,showAvatars:true,showMetrics:false};
 function normalize(v={}){return {quality:['auto','performance','quality'].includes(v.quality)?v.quality:'auto',control:['relative','direct'].includes(v.control)?v.control:'relative',sensitivity:Number.isFinite(Number(v.sensitivity))?Math.max(.5,Math.min(2,Number(v.sensitivity))):1,showAvatars:v.showAvatars!==false,showMetrics:v.showMetrics===true};}
 function move(start,origin,current,rect,sensitivity){return {x:start.x+(current.x-origin.x)*1000/rect.width*sensitivity,y:start.y+(current.y-origin.y)*1600/rect.height*sensitivity};}
 function predict(position,target,dt,max=2800){const dx=target.x-position.x,dy=target.y-position.y,d=Math.hypot(dx,dy),k=d?Math.min(1,max*Math.min(.05,Math.max(0,dt))/d):0;return {x:position.x+dx*k,y:position.y+dy*k};}
 return {defaults,normalize,move,predict};
});
if(typeof window!=='undefined')(()=>{
 const $=s=>document.querySelector(s);let prefs=window.LeuraComfort.normalize();try{prefs=window.LeuraComfort.normalize(JSON.parse(localStorage.getItem('leura.comfort')||'{}'));}catch{}
 const fields={quality:'qualityMode',control:'controlMode',sensitivity:'sensitivity',showAvatars:'avatarsToggle',showMetrics:'metricsToggle'};
 function apply(){document.documentElement.classList.toggle('performance-mode',prefs.quality==='performance');document.documentElement.classList.toggle('hide-avatars',!prefs.showAvatars);document.documentElement.classList.toggle('show-metrics',prefs.showMetrics);for(const [k,id] of Object.entries(fields)){const el=$('#'+id);if(el){if(el.type==='checkbox')el.checked=prefs[k];else el.value=prefs[k];}}$('#sensitivityValue').textContent=prefs.sensitivity.toFixed(2)+'×';window.dispatchEvent(new Event('leura:settings'));}
 window.LeuraPreferences={get:()=>({...prefs})};
 for(const [k,id] of Object.entries(fields))$('#'+id)?.addEventListener('input',e=>{prefs=window.LeuraComfort.normalize({...prefs,[k]:e.target.type==='checkbox'?e.target.checked:e.target.value});try{localStorage.setItem('leura.comfort',JSON.stringify(prefs));}catch{}apply();});
 $('#resetControls')?.addEventListener('click',()=>{prefs=window.LeuraComfort.normalize();try{localStorage.setItem('leura.comfort',JSON.stringify(prefs));}catch{}apply();});
 $('#hideOwnPhoto')?.addEventListener('change',async e=>{const el=e.target,desired=el.checked;el.disabled=true;try{await window.LeuraOnline.request('/api/profile/privacy',{method:'POST',body:{hide_photo:desired}});await window.LeuraOnline.refresh();}catch(err){el.checked=!desired;window.LeuraOnline.notify(err.message);}finally{el.disabled=false;}});
 function photo(url){try{const u=new URL(url);return u.protocol==='https:'&&u.hostname==='t.me'&&u.pathname.startsWith('/i/userpic/')?u.href:'';}catch{return '';}}
 window.LeuraAvatars={html(user){const url=photo(user?.avatar_url);return url?'<img class="player-photo" src="'+url.replaceAll('&','&amp;').replaceAll('"','&quot;')+'" alt="" loading="lazy" referrerpolicy="no-referrer">':'';}};
 document.addEventListener('error',e=>{if(e.target?.classList?.contains('player-photo'))e.target.hidden=true;},true);
 window.addEventListener('leura:account',e=>{const me=e.detail,el=$('#hideOwnPhoto');if(el){el.checked=!!me?.hide_photo;el.disabled=!me;}for(const id of ['profileAvatar','lobbyAvatar']){const box=$('#'+id);if(box){box.querySelector('.player-photo')?.remove();const html=window.LeuraAvatars.html(me);if(html)box.insertAdjacentHTML('beforeend',html);}}});
 apply();
})();
