'use strict';
const {spawn}=require('node:child_process');
const [major,minor]=process.versions.node.split('.').map(Number);
if(major<22||(major===22&&minor<13)){console.error('Нужен Node.js 22.13+; рекомендуется Node.js 24 LTS: https://nodejs.org');process.exit(1);}
try{require.resolve('ws');}catch{console.error('Не найдена зависимость ws. Выполни npm ci в папке проекта.');process.exit(1);}
const child=spawn(process.execPath,['--env-file-if-exists=.env','server/index.js'],{cwd:__dirname,stdio:['inherit','pipe','inherit']});
let opened=false;
child.stdout.on('data',chunk=>{process.stdout.write(chunk);const match=chunk.toString().match(/http:\/\/(?:127\.0\.0\.1|localhost):\d+/);if(!opened&&match){opened=true;const url=match[0];let command,args;if(process.platform==='win32'){command='cmd';args=['/c','start','',url];}else if(process.platform==='darwin'){command='open';args=[url];}else{command='xdg-open';args=[url];}const browser=spawn(command,args,{stdio:'ignore',detached:true});browser.on('error',()=>console.log('Открой в браузере: '+url));browser.unref();}});
child.on('error',e=>{console.error(e.message);process.exitCode=1;});
child.on('exit',code=>{process.exitCode=code||0;});
process.on('SIGINT',()=>child.kill('SIGINT'));
process.on('SIGTERM',()=>child.kill('SIGTERM'));
