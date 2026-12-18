'use strict';
// Assemble only adjacent, local, parser-blocking resources named in our own
// index. Preserve separate event-loop checkpoints for startup and auth.
const fs=require('node:fs');
const path=require('node:path');
const {gzipSync}=require('node:zlib');
const {createHash}=require('node:crypto');

let cache;
function uiAssets(){
  if(cache)return cache;
  const dir=path.join(__dirname,'..','public');
  const read=file=>fs.readFileSync(path.join(dir,file),'utf8');
  const files=new Map();
  function store(file,text){
    const raw=Buffer.from(text);
    files.set('/'+file,{raw,gz:gzipSync(raw,{level:6})});
  }
  function bundle(tags,type){
    const names=Array.from(tags.matchAll(/(?:src|href)="([^"]+)"/g),m=>m[1]);
    if(names.length<2)return tags;
    const source=names.map(read).join(type==='js'?'\n;\n':'\n');
    const hash=createHash('sha256').update(source).digest('hex').slice(0,20);
    const file='leura-'+hash+'.'+type;
    store(file,source);
    return type==='css'?'<link rel="stylesheet" href="'+file+'">\n':'<script src="'+file+'"></script>\n';
  }
  const html=read('index.html')
    .replace(/(?:<link rel="stylesheet" href="[\w-]+\.css">\s*){2,}/g,tags=>bundle(tags,'css'))
    .replace(/(?:<script src="js\/(?!(?:runtime-config|telegram_loader|bootstrap|online_ui|game|arena_ui)\.js")[\w-]+\.js"><\/script>\s*){2,}/g,tags=>bundle(tags,'js'));
  store('index.html',html);
  cache=files;
  return files;
}
module.exports={uiAssets};
