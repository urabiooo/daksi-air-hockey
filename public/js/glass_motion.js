/* Kinetic court prints. All coordinates below are in the artwork's local space. */
(function(root){
  'use strict';
  const tau=Math.PI*2;
  const palettes=[
    ['#10122e','#8377ff','#ffaf74'],['#231b39','#ff81ad','#78e5cc'],
    ['#200e24','#ff455c','#ca9aff'],['#0b2331','#51cbbb','#ffa456'],
    ['#151329','#cf7bf9','#8ff2e4'],['#121b2c','#ff683f','#94cfff'],
    ['#102237','#6fd0e1','#d7b5ff'],['#101c23','#aeef60','#6295ff'],
    ['#0f2035','#69d8e8','#e2af78'],['#201a36','#e991c3','#a4efe0'],
    ['#101a32','#66a1f9','#e5b17b']
  ];
  const legacy={'arena-graphite':17,'arena-dusk':3,'arena-frost':32,'arena-circuit':28,
    'arena-nova':0,'arena-cobalt':41,'arena-jade':24,'arena-copper':20,'arena-eclipse':8,
    'arena-tide':34,'arena-royal':10,'arena-aurora':35,'arena-solstice':33};
  const posters=new Map();
  let active=null,layer=null,layerKey='';
  function scene(id){
    const item=root.LeuraGlass.find(id);
    const n=item?Number(item.glass)-1:legacy[id]??(Array.from(id||'').reduce((v,c)=>v+c.charCodeAt(0),0)%32);
    const family=([2,5,3,10][n-38]??Math.floor(n/4)),variation=n%4;
    const [base,ink,foil]=palettes[family];
    const colors=varyColors(variation,base,ink,foil);
    return {id,key:id,index:n,family,variation,colors,time:0,goalTime:-10};
  }
  function varyColors(variation,base,ink,foil){
    if(variation===1)return [base,foil,ink];
    if(variation===2)return [base,ink,'#ece2bd'];
    if(variation===3)return [base,foil,'#a4caed'];
    return [base,ink,foil];
  }
  function select(id='arena-graphite'){
    if(!active||active.id!==id)active=scene(id);
    return active;
  }
  function path(c,points,fill,stroke,width=2){
    c.beginPath();c.moveTo(...points[0]);
    for(const p of points.slice(1))c.lineTo(...p);
    if(fill){c.closePath();c.fillStyle=fill;c.fill();}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}
  }
  function ellipse(c,x,y,rx,ry,angle,fill,stroke,width=1){
    c.beginPath();c.ellipse(x,y,rx,ry,angle,0,tau);
    if(fill){c.fillStyle=fill;c.fill();}if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke();}
  }
  function motif(c,s,t){
    const [,a,b]=s.colors,v=s.variation,wave=Math.sin(t*.85+v);
    c.save();c.lineCap='round';c.lineJoin='round';
    switch(s.family){
      case 0:{ // An orrery: the satellite passes behind and in front of its planet.
        c.rotate(-.32+v*.14);
        for(let i=0;i<4;i++)ellipse(c,0,0,37+i*13,19+i*8,.25*i,null,i===v?b:a,i===v?2:1);
        const phase=t*.65+v;ellipse(c,Math.cos(phase)*70,Math.sin(phase)*39,6,6,0,b);
        const g=c.createLinearGradient(-26,-24,22,23);g.addColorStop(0,b);g.addColorStop(.48,a);g.addColorStop(1,'#302346');
        ellipse(c,0,0,29,29,0,g);c.beginPath();c.ellipse(0,0,47,10,-.25,0,Math.PI);c.strokeStyle=b;c.lineWidth=4;c.stroke();break;
      }
      case 1:case 6:case 9:{ // Articulated ears, cheeks and blinking eyes.
        c.translate(0,wave*5);const spirit=s.family===6,shift=Math.sin(t*1.2+v)*4;
        for(const side of [-1,1]){
          c.save();c.scale(side,1);c.rotate(shift*.012);
          if(spirit&&v!==2)for(let j=0;j<3;j++)ellipse(c,41+j*8,-6+j*10,24,5,.22*j-.6,a);
          path(c,[[11,-20],[34,-56-shift],[43,-24],[35,-11]],a);path(c,[[24,-25],[34,-44],[38,-23]],b);c.restore();
        }
        const g=c.createLinearGradient(-28,-34,18,36);g.addColorStop(0,b);g.addColorStop(.6,a);g.addColorStop(1,'#494573');
        ellipse(c,0,0,44,34,0,g);
        const blink=t%4>3.75?1.5:7;
        for(const x of [-18,18]){ellipse(c,x,-3,5,blink,0,'#15182e');ellipse(c,x-4,12,6,2,-.15,b);}
        c.beginPath();c.moveTo(-6,8);c.quadraticCurveTo(0,14,6,8);c.strokeStyle='#202138';c.lineWidth=2;c.stroke();
        if(spirit&&v===2){path(c,[[-32,-9],[-6,-4],[-15,2]],b);path(c,[[32,-9],[6,-4],[15,2]],b);}
        if(s.family===9&&v===1){c.fillStyle='#201d32';c.fillRect(-35,-10,31,12);c.fillRect(4,-10,31,12);c.fillRect(-6,-8,12,4);}
        if(s.family===9||v===2){ellipse(c,0,-47,23,6,wave*.13,null,b,3);}
        break;
      }
      case 2:case 10:{ // Folding metal feathers, independently hinged on each side.
        for(const side of [-1,1]){c.save();c.scale(side,1);
          for(let i=0;i<5;i++){const angle=-.28+i*.16+wave*.09;c.save();c.rotate(angle);
            path(c,[[0,14],[20,-4],[85-i*5,-52+i*7],[54-i*3,-9+i*3],[17,22]],i%2?a:b,'#20172e',1.5);c.restore();}
          c.restore();}
        path(c,[[0,-24],[16,0],[0,28],[-16,0]],a,b,2);break;
      }
      case 3:{ // Curved skate deck and four independent rolling wheels.
        c.rotate(-.34+wave*.15);c.translate(wave*6,0);
        c.beginPath();c.roundRect(-55,-16,110,32,16);c.fillStyle=a;c.fill();c.strokeStyle=b;c.lineWidth=3;c.stroke();
        for(const x of [-34,34])for(const y of [-20,20])ellipse(c,x,y,8,5,0,b);
        for(let i=0;i<4;i++)path(c,[[-28+i*15,10],[-16+i*15,-10]],null,'#173a4a',5);break;
      }
      case 4:{ // A split audio spectrum with real phase differences across the bars.
        for(let i=-9;i<=9;i++){const h=8+Math.abs(Math.sin(t*1.7+i*.32+v)*Math.cos(i*.19-t*.4))*44;
          c.fillStyle=i%4===v?b:a;c.fillRect(i*7,-h,4,h*2); }break;
      }
      case 5:{ // Side profile of a low coupe following a banked line.
        c.rotate(-.20+wave*.06);c.translate(wave*7,0);
        path(c,[[-66,8],[-58,-5],[-31,-10],[-13,-27],[24,-26],[43,-11],[61,-6],[68,7],[57,14],[-53,14]],a,b,2);
        path(c,[[-24,-10],[-10,-23],[20,-22],[35,-10]],'#18253c');
        for(const x of [-39,40]){ellipse(c,x,13,11,11,0,'#101522',b,2);c.save();c.translate(x,13);c.rotate(t*2);
          for(let j=0;j<3;j++){c.rotate(tau/3);path(c,[[0,0],[7,0]],null,b,2);}c.restore();}break;
      }
      case 7:{ // Nested irises rotating at different speeds.
        for(let i=0;i<5;i++){c.save();c.rotate(t*(i%2?.10:-.14)+v+i*.28);
          const points=Array.from({length:7},(_,j)=>[Math.cos(tau*j/6)*(57-i*8),Math.sin(tau*j/6)*(57-i*8)]);
          path(c,points,null,i%2?a:b,i===0?4:1.5);c.restore();}break;
      }
      case 8:{ // Aurora ribbons flow over ridges of cut ice.
        for(let i=0;i<8;i++){c.beginPath();c.moveTo(-72,12+i*3);
          c.bezierCurveTo(-38,-66+i*5+wave*10,18,37-i*4,72,-34+i*3+Math.sin(t+i*.17)*8);c.strokeStyle=i%3?a:b;c.lineWidth=2;c.stroke();}
        path(c,[[-74,40],[-39,4],[-22,24],[-1,-2],[29,28],[46,11],[77,40]],'#193045',b,2);break;
      }
    }
    c.restore();
  }
  function art(c,s,t,w,h,card=false,pulse=0){
    const [base,a,b]=s.colors,v=s.variation;
    c.save();c.scale(w/320,h/(card?240:640));
    const height=card?240:640;
    const wash=c.createLinearGradient(0,0,320,height);wash.addColorStop(0,a);wash.addColorStop(.38,base);wash.addColorStop(.67,base);wash.addColorStop(1,b);
    c.fillStyle=base;c.fillRect(0,0,320,height);c.globalAlpha=.27;c.fillStyle=wash;c.fillRect(0,0,320,height);c.globalAlpha=1;
    // Fine guilloche curves frame the lane; the puck's path stays dark.
    for(let bank=0;bank<2;bank++){c.save();if(bank){c.translate(320,height);c.rotate(Math.PI);}
      for(let i=0;i<13;i++){const d=i*5;c.beginPath();c.moveTo(-30,28+d);c.bezierCurveTo(68+d,5+d,118-d,60+d+Math.sin(t*.45+i*.09)*8,35-d,height*.74);
        c.strokeStyle=i%5===v?b:a;c.globalAlpha=card?.38:.21;c.lineWidth=i%5===v?1.5:.7;c.stroke();}c.restore();}
    c.save();c.translate(card?160:(v%2?215:105),card?119:114+v*8);c.scale(card?1.55:1,card?1.55:1);
    c.globalAlpha=card?1:.80;motif(c,s,t);c.restore();
    if(!card){
      c.save();c.translate(v%2?72:243,528);c.rotate(-.3);c.scale(.57,.57);c.globalAlpha=.40;motif(c,s,t*.72+1);c.restore();
      c.strokeStyle=a;c.globalAlpha=.26+pulse*.28;c.lineWidth=1.2;c.beginPath();c.moveTo(0,320);c.lineTo(320,320);c.stroke();
      ellipse(c,160,320,45,45,0,null,a,1.2);c.globalAlpha=1;
    }
    c.restore();
  }
  function animate(c,s){
    if(!active)return;
    const a=active;
    if(a.match!==s.matchID||a.last===undefined){a.match=s.matchID;a.time=0;a.goalTime=-10;a.goals=s.goals;a.last=s.now;}
    const still=s.stillScene??s.reduced;
    if(!s.paused&&!still)a.time+=Math.min(.10,Math.max(0,(s.now-a.last)/1000));
    a.last=s.now;if(s.goals>a.goals)a.goalTime=a.time;a.goals=s.goals;
    const fps=s.reduced?12:24,frame=still?0:Math.floor(a.time*fps),t=frame/fps;
    const key=[a.id,fps,frame,a.goalTime,s.highContrast].join('|');
    if(!layer){layer=document.createElement('canvas');layer.width=360;layer.height=720;}
    if(key!==layerKey){const g=layer.getContext('2d');art(g,a,t,360,720,false,Math.max(0,1-(t-a.goalTime)));layerKey=key;}
    const f=s.field;c.save();c.globalAlpha=s.highContrast?.34:(s.tableLight==='day'?.78:.94);
    c.drawImage(layer,f.left+4,f.top+4,f.right-f.left-8,f.bottom-f.top-8);c.restore();
  }
  function poster(id){
    if(posters.has(id))return posters.get(id);
    const canvas=document.createElement('canvas');canvas.width=192;canvas.height=144;
    const s=scene(id);art(canvas.getContext('2d'),s,1.7,192,144,true);
    const url=canvas.toDataURL();posters.set(id,url);return url;
  }
  root.LeuraGlassMotion={select,animate,poster};
})(window);
