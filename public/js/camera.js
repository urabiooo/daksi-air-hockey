
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports) module.exports=api;
  if(root) root.DaksiCameraTransform=api;
})(typeof window!=='undefined'?window:globalThis,function(){
  function worldToView(point, side, worldWidth=1000, worldHeight=1600){
    return side==='red'
      ? {x:worldWidth-point.x,y:worldHeight-point.y}
      : {x:point.x,y:point.y};
  }
  function viewToWorld(point, side, worldWidth=1000, worldHeight=1600){
    return worldToView(point,side,worldWidth,worldHeight);
  }
  function velocityToView(v, side){
    return side==='red'?{vx:-v.vx,vy:-v.vy}:{vx:v.vx,vy:v.vy};
  }
  function scoreForView(score, side){
    return side==='red'
      ? {local:score.red,remote:score.blue}
      : {local:score.blue,remote:score.red};
  }
  const turn=value=>[0,90,180,270].includes(Number(value))?Number(value):0;
  function rotatedSize(w,h,angle=0){return turn(angle)%180?{width:h,height:w}:{width:w,height:h};}
  function rotate(point,w,h,angle=0){
    switch(turn(angle)){case 90:return{x:h-point.y,y:point.x};case 180:return{x:w-point.x,y:h-point.y};case 270:return{x:point.y,y:w-point.x};default:return{...point};}
  }
  function unrotate(point,w,h,angle=0){
    switch(turn(angle)){case 90:return{x:point.y,y:h-point.x};case 180:return{x:w-point.x,y:h-point.y};case 270:return{x:w-point.y,y:point.x};default:return{...point};}
  }
  function screenPoint(point,rect,w,h,angle=0,lift=0){const size=rotatedSize(w,h,angle);return unrotate({x:(point.x-rect.left)/rect.width*size.width,y:(point.y-rect.top-lift)/rect.height*size.height},w,h,angle);}
  function matrix(pixelWidth,pixelHeight,w,h,angle=0){
    switch(turn(angle)){case 90:return[0,pixelHeight/w,-pixelWidth/h,0,pixelWidth,0];case 180:return[-pixelWidth/w,0,0,-pixelHeight/h,pixelWidth,pixelHeight];case 270:return[0,-pixelHeight/w,pixelWidth/h,0,0,pixelHeight];default:return[pixelWidth/w,0,0,pixelHeight/h,0,0];}
  }
  return {worldToView,viewToWorld,velocityToView,scoreForView,turn,rotatedSize,rotate,unrotate,screenPoint,matrix};
});

