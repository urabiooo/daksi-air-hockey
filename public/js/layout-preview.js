const frame=document.querySelector('#preview');for(const b of document.querySelectorAll('[data-size]'))b.onclick=()=>{const[w,h]=b.dataset.size.split(',');frame.width=w;frame.height=h;};
