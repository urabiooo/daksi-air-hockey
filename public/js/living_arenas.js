/* LEURA — independent decorative layer; never reads or mutates physics. */
(function(root){'use strict';
 const names=['Ледяной дракон','Новогодняя полночь','Снежный барс','Зимний лис','Изумрудная оранжерея','Лунная героиня','Звёздный пушистик','Алый самурай','Стальной дракон','Ночной дрифт'];
 const colors=['#8af4ff','#ffd381','#b6ddff','#fb8aff','#ffe3a2','#f8b8ff','#a2ffeb','#ff5366','#69ceff','#f980ff'];
 const kinds=['snow','fireworks','snow','steam','snow','petals','bubbles','leaves','steam','smoke'];
 // Normalized artwork regions; small motion is confined to the upper illustration.
 const subjects=[ [.17,.035,.80,.36],null,[.06,.025,.86,.40],[.15,.025,.75,.41],null,[.04,.02,.88,.44],[.12,.025,.76,.35],[.12,.02,.83,.43],[.18,.02,.78,.42],[.15,.12,.83,.27] ];
 const eyes=[[[.51,.25,.032,.009]],[],[[.40,.223,.032,.014],[.62,.185,.032,.014]],[[.66,.19,.037,.011]],[],[[.50,.095,.023,.009]],[[.40,.158,.044,.020],[.60,.154,.044,.020]],[[.65,.105,.032,.008]],[[.48,.152,.025,.009]],[]];
 const scenes=names.map((name,i)=>Object.freeze({id:`arena-living-${String(i+1).padStart(2,'0')}`,name,number:i+1,color:colors[i],kind:kinds[i],subject:subjects[i],eyes:eyes[i]}));
 const aliases={'arena-graphite':0,'arena-frost':2,'arena-dusk':7,'arena-circuit':8,'arena-royal':4,'arena-aurora':0,'arena-solstice':1,'arena-tide':6,'arena-cobalt':8,'arena-eclipse':7,'arena-nova':3,'arena-jade':4,'arena-copper':1};
 const glassMap=[5,5,8,5,6,6,6,6,7,7,7,9,3,3,3,9,8,8,8,8,9,9,9,9,3,7,2,0,8,8,8,8,0,2,4,1,6,5,7,9,3,8];
 function select(id){const m=/^arena-living-(\d{2})$/.exec(id||'');if(m)return scenes[+m[1]-1]||scenes[0]; const g=/^arena-glass-(\d{2})$/.exec(id||'');if(g)return scenes[glassMap[+g[1]-1]??0];return scenes[aliases[id]??0];}
 const images=new Map(), state=new WeakMap();
 function getImage(scene){if(!root.Image)return null;if(!images.has(scene.id)){const img=new root.Image();img.decoding='async';const tag=root.document?.getElementById('courtArt')?.content?.querySelector(`[data-living-scene="${scene.number}"]`);img.src=tag?.getAttribute('src')||`assets/living/${String(scene.number).padStart(2,'0')}.webp`;images.set(scene.id,img);}const im=images.get(scene.id);return im.complete&&im.naturalWidth?im:null;}
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 const rnd=(n)=>{const a=Math.sin(n*127.1+311.7)*43758.5453;return a-Math.floor(a);};
 function motionState(c,s,now,scene){let a=state.get(c);const goals=Number(s.goals)||0;if(!a||a.match!==s.matchID||a.scene!==scene.id||now<a.last||now-a.last>1500){a={match:s.matchID,scene:scene.id,goals,start:now,goal:-1e8,last:now};state.set(c,a);}if(goals>a.goals)a.goal=now;a.goals=goals;a.last=now;return {t:(now-a.start)/1000,burst:clamp(1-(now-a.goal)/1800,0,1)};}
 function line(c,x,y,x2,y2){c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);c.stroke();}
 function circle(c,x,y,r){c.beginPath();c.arc(x,y,r,0,Math.PI*2);}
 function glow(c,x,y,r,color,alpha){const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,color);g.addColorStop(1,color+'00');c.globalAlpha=alpha;c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2);}
 // Local strip warp: amplitude fades to zero at all edges of the character's region.
 // No scrolling or zooming of the entire playfield.
 function animateSubject(c,im,scene,w,h,t,burst){if(!scene.subject)return;const [x,y,a,b]=scene.subject, iw=im.naturalWidth,ih=im.naturalHeight;const strips=20;
   const travel=scene.number===10?Math.sin(t*.65)*.011:Math.sin(t*.88)*.004+burst*.004;
   c.save();c.beginPath();c.rect(x*w,y*h,a*w,b*h);c.clip();
   for(let j=0;j<strips;j++){const v=j/strips,hh=b/strips;const envelope=Math.sin(Math.PI*(j+.5)/strips)**2;
      const shift=travel*envelope;const sy=y+v*b;const stretch=1+Math.sin(t*1.35)*.007*envelope;
      c.drawImage(im,x*iw,sy*ih,a*iw,(hh+.0015)*ih,(x+shift)*w,sy*h,a*w*stretch,(hh+.0015)*h);}
   c.restore();
   // Blinks are short local eye-band compressions, not a fully rigged face.
   const phase=(t+scene.number*.47)%5.8;const blink=phase<.26?Math.sin(Math.PI*phase/.26):0;
   if(blink>.12){for(const [ex,ey,ew,eh] of scene.eyes){const xx=ex-ew,yy=ey-eh,ww=ew*2,hh=eh*2,sy=clamp(yy-hh*.7,0,1-hh);c.save();c.beginPath();c.ellipse(ex*w,ey*h,ew*w,eh*h,0,0,Math.PI*2);c.clip();c.globalAlpha=blink*.83;c.drawImage(im,xx*iw,sy*ih,ww*iw,hh*ih,xx*w,yy*h,ww*w,hh*h);c.globalAlpha=blink;c.drawImage(im,xx*iw,yy*ih,ww*iw,hh*ih,xx*w,(ey-eh*(1-blink*.9))*h,ww*w,Math.max(1,hh*(1-blink*.9)*h));c.restore();}}
 }
 function fireworks(c,w,h,t,burst){for(let k=0;k<3;k++){const v=(t*.35+k*.39)%1, x=w*(.22+.56*rnd(k+9)),y=h*(.08+.15*rnd(k+19)),r=w*(.035+.15*v);c.globalAlpha=(1-v)*(.5+burst*.4);c.strokeStyle=k%2?'#fff1c0':'#ffb644';c.lineWidth=Math.max(.6,w*.002);for(let j=0;j<22;j++){const a=j*Math.PI/11;line(c,x+Math.cos(a)*r*.72,y+Math.sin(a)*r*.72,x+Math.cos(a)*r,y+Math.sin(a)*r);}}}
 function particles(c,scene,w,h,t,burst){const unit=w/310;const type=scene.kind;if(type==='fireworks')fireworks(c,w,h,t,burst);
   for(let i=0;i<20;i++){const f=rnd(i+77+scene.number*71),u=rnd(i+11+scene.number*91),v=rnd(i+55);const side=i%2;const x=w*(side?.87+u*.11:.02+u*.11)+Math.sin(t*.8+i)*w*.015;const y=h*((f+t*(.016+v*.035))%1);const a=(.18+v*.36)*(1+burst*.24);c.globalAlpha=clamp(a,0,.8);c.fillStyle=scene.color;c.strokeStyle=scene.color;c.lineWidth=unit*.75;
    if(type==='snow'||type==='fireworks'){circle(c,x,y,unit*(.7+v*1.6));c.fill();}
    else if(type==='bubbles'){circle(c,x,h-y,unit*(2+v*4));c.stroke();}
    else if(type==='petals'||type==='leaves'){c.save();c.translate(x,y);c.rotate(t*.7+i);c.beginPath();c.ellipse(0,0,unit*(1.3+v*2),unit*1.1,0,0,Math.PI*2);c.fill();c.restore();}
    else if(type==='steam'||type==='smoke'){const yy=h*(.26-((t*.075+f)%1)*.19);glow(c,w*(.60+(u-.5)*.24),yy,unit*(8+v*18),scene.color,.045+burst*.035);}
   }
   // Reflections / ambient light stay close to the rails.
   for(let j=0;j<3;j++){const yy=h*(.14+j*.13),a=.028+.035*(.5+.5*Math.sin(t*1.2+j));glow(c,w*.06,yy,w*.14,scene.color,a);glow(c,w*.94,yy,w*.14,scene.color,a);}
   if(burst>0){for(let i=0;i<12;i++){const a=i*Math.PI/6, r=w*(.06+(1-burst)*.22),x=w*.5+Math.cos(a)*r,y=h*.13+Math.sin(a)*r*.52;glow(c,x,y,w*.035,scene.color,burst*.35);}}
 }
 function paint(c,s,now,options={}){if(!c||s.court==='neon'||s.highContrast)return false;const scene=select(options.id||s.style?.arenaId),im=getImage(scene);if(!im)return false;const f=s.field,x=f.left,y=f.top,w=f.right-x,h=f.bottom-y;if(!(w>0&&h>0))return false;
   const quiet=!!(s.reduced||s.stillScene||s.paused||root.matchMedia?.('(prefers-reduced-motion: reduce)').matches);const {t,burst}=motionState(c,s,now,scene);
   c.save();c.beginPath();c.rect(x+3,y+3,w-6,h-6);c.clip();c.translate(x,y);c.globalAlpha=1;c.drawImage(im,0,0,w,h);if(!quiet)animateSubject(c,im,scene,w,h,t,burst);c.globalAlpha=1;
   // Central lane stays dark and contrast is stable, independent of animation.
   const shade=c.createLinearGradient(0,0,0,h);shade.addColorStop(0,'#06101a08');shade.addColorStop(.30,'#06101a22');shade.addColorStop(.48,'#06101a78');shade.addColorStop(.82,'#06101a50');shade.addColorStop(1,'#06101a25');c.fillStyle=shade;c.fillRect(0,0,w,h);
   if(!quiet)particles(c,scene,w,h,t,burst);c.restore();return true;
 }
 function poster(id){const scene=select(id),tag=root.document?.getElementById('courtArt')?.content?.querySelector(`[data-living-scene="${scene.number}"]`);return tag?.getAttribute('src')||`assets/living/${String(scene.number).padStart(2,'0')}.webp`;}
 const api={scenes:Object.freeze(scenes),select,paint,poster};if(typeof module==='object'&&module.exports)module.exports=api;else root.LeuraLivingArenas=api;
})(typeof window!=='undefined'?window:globalThis);
