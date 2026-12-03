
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
  return {worldToView,viewToWorld,velocityToView,scoreForView};
});

