/* The same catalogue swatch is used on the shelf, in the reel and on the receipt. */
(function (root) {
  'use strict';
  const models = new Set(['club', 'titan', 'neon', 'elite', 'arena', 'aurora', 'winter']);
  function model(id) { return models.has(id) ? id : 'club'; }

  function itemArt(item) {
    const glass=root.LeuraGlass?.find(item.id);
    if(glass){
      const index=Number(glass.glass)-1;
      return '<div aria-hidden="true" class="item-art glass-card" style="--gx:'+(index%7*100/6)+'%;--gy:'+(Math.floor(index/7)*20)+'%">'+(glass.motion?'<span>◆ В движении</span>':'')+'</div>';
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
  root.LeuraStudio = {model, itemArt};
})(window);
