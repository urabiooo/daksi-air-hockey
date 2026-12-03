'use strict';
// Local setup only: this server never serves the game, publishes a URL or starts the bot.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {randomBytes,createHash}=require('node:crypto');
const {parseEnv}=require('node:util');
const {spawn}=require('node:child_process');
const {validateConfig}=require('./setup-telegram');
const {diagnose}=require('./diagnose');

const digest=text=>createHash('sha256').update(text).digest('hex');
function readConfig(root){
  const file=path.join(root,'.env');
  const text=fs.existsSync(file)?fs.readFileSync(file,'utf8'):'';
  return {file,text,env:parseEnv(text),revision:digest(text)};
}
function publicConfig(config){
  const checked=validateConfig(config.env);
  return {revision:config.revision,botConfigured:checked.bot.configured,botFormatValid:checked.bot.formatValid,
    publicUrl:checked.publicUrl.formatValid?config.env.PUBLIC_URL:'',urlConfigured:checked.publicUrl.formatValid,
    hasUnrecognizedUrl:Boolean(config.env.PUBLIC_URL)&&!checked.publicUrl.formatValid,
    paymentsRequested:checked.payments.requested,needsRestart:true};
}
function fault(status,message){return Object.assign(new Error(message),{status});}
function updateText(text,changes){
  const pending=new Map(Object.entries(changes));
  if(!pending.size)return text;
  const newline=text.includes('\r\n')?'\r\n':'\n';
  // Keep complete assignments together: apparent KEY= lines inside a quoted
  // multiline value belong to that value, not to the setup form.
  const lines=text.match(/[^\n]*(?:\n|$)/g)||[],output=[];
  if(lines.at(-1)==='')lines.pop();
  for(let i=0;i<lines.length;i++){
    let block=lines[i];
    const line=block.replace(/\r?\n$/,'');
    const match=line.trimStart().startsWith('#')?null:/^[ \t]*(?:export[ \t]+)?([^#=\r\n][^=\r\n]*?)[ \t]*=[ \t]*(.*)$/.exec(line);
    const key=match?.[1].trim(),value=match?.[2]||'',quote=value[0];
    if(match&&['"',"'",'`'].includes(quote)&&value.indexOf(quote,1)===-1){
      let closed=false;
      while(++i<lines.length){block+=lines[i];if(lines[i].includes(quote)){closed=true;break;}}
      if(!closed)throw fault(400,'В .env есть незакрытая кавычка. Исправь её в файле перед сохранением настройки.');
    }
    if(key&&Object.hasOwn(changes,key)){
      if(pending.has(key)){
        output.push(key+'='+pending.get(key)+(block.match(/\r?\n$/)?.[0]||''));
        pending.delete(key);
      }
    }else output.push(block);
  }
  let result=output.join('');
  for(const [key,value]of pending){
    if(result&&!result.endsWith('\n'))result+=newline;
    result+=key+'='+value+newline;
  }
  return result;
}
function saveConfig(root,body){
  if(!body||typeof body!=='object'||Array.isArray(body))throw fault(400,'Неверный формат настройки.');
  if(Object.keys(body).some(key=>!['revision','botToken','publicUrl'].includes(key)))throw fault(400,'Неизвестное поле настройки.');
  if(typeof body.revision!=='string')throw fault(400,'Обнови страницу настройки.');
  const current=readConfig(root);
  if(body.revision!==current.revision)throw fault(409,'Файл настроек изменился. Обнови страницу, чтобы сохранить актуальную версию.');
  const changes={};
  for(const key of ['botToken','publicUrl'])if(body[key]!==undefined&&typeof body[key]!=='string')throw fault(400,'Вставь текст в поле настройки.');
  const token=(body.botToken||'').trim(),url=(body.publicUrl||'').trim();
  if(token){
    if(token.length>256||!/^\d+:[a-z0-9_-]+$/i.test(token))throw fault(400,'Токен должен выглядеть как число:секретная_строка. Скопируй его целиком из BotFather.');
    changes.BOT_TOKEN=token;
  }
  if(url){
    if(url.length>2048||/[\r\n]/.test(url)||!validateConfig({PUBLIC_URL:url}).publicUrl.formatValid)
      throw fault(400,'Нужен публичный адрес https://… . localhost, 127.0.0.1 и ссылка t.me не являются адресом игры.');
    const parsed=new URL(url);
    if(['t.me','telegram.me','telegram.org'].includes(parsed.hostname.toLowerCase()))throw fault(400,'Это ссылка Telegram. Нужен HTTPS-адрес размещённой игры, а не ссылка на бота.');
    changes.PUBLIC_URL=url;
  }
  let text=current.text;
  if(!text){
    const example=path.join(root,'.env.example');
    text=fs.existsSync(example)?fs.readFileSync(example,'utf8'):'HOST=127.0.0.1\nPORT=8787\nALLOW_DEV_AUTH=true\nBOT_TOKEN=\nPUBLIC_URL=\nENABLE_REAL_PAYMENTS=false\nPAYMENTS_OWNER_APPROVED=false\n';
  }
  const next=updateText(text,changes);
  if(next!==current.text){
    const suffix=Date.now()+'-'+randomBytes(6).toString('hex');
    if(current.text){
      const backupDir=path.join(root,'data','config-backups');fs.mkdirSync(backupDir,{recursive:true,mode:0o700});
      fs.writeFileSync(path.join(backupDir,'env-'+suffix+'.bak'),current.text,{mode:0o600,flag:'wx'});
    }
    const temp=path.join(root,'.env.setup-'+suffix+'.tmp');
    try{fs.writeFileSync(temp,next,{mode:0o600,flag:'wx'});fs.renameSync(temp,current.file);}
    finally{try{fs.unlinkSync(temp);}catch{}}
  }
  return publicConfig(readConfig(root));
}
function createSetupApp(options={}){
  const root=options.rootDir||path.resolve(__dirname,'..');
  const secret=randomBytes(24).toString('hex'),prefix='/'+secret+'/';
  const runDiagnose=options.diagnoseFn||diagnose;
  let origin='',checking=false;const receipts=new Map();
  function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}
  function body(req){return new Promise((resolve,reject)=>{
    let bytes=0,parts=[],done=false;
    req.on('data',chunk=>{if(done)return;bytes+=chunk.length;if(bytes>8192){done=true;reject(fault(413,'Слишком длинный запрос.'));req.resume();}else parts.push(chunk);});
    req.on('end',()=>{if(done)return;try{resolve(JSON.parse(Buffer.concat(parts).toString('utf8')));}catch{reject(fault(400,'Не удалось прочитать настройку.'));}});
    req.on('error',reject);
  });}
  const server=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    try{
      if(req.headers.host!==new URL(origin).host)throw fault(403,'Открой настройку по адресу из её окна запуска.');
      if(req.headers['x-forwarded-for']||req.headers['x-forwarded-host'])throw fault(403,'Настройка доступна только на этом компьютере.');
      if(!req.url.startsWith(prefix))throw fault(404,'Страница не найдена.');
      const route=req.url.slice(prefix.length).split('?')[0];
      if(req.method==='GET'&&['','app.js','style.css'].includes(route)){
        const name=route||'index.html',file=path.join(__dirname,'../setup',name);
        res.setHeader('Content-Type',name.endsWith('.html')?'text/html; charset=utf-8':name.endsWith('.js')?'text/javascript; charset=utf-8':'text/css; charset=utf-8');return res.end(fs.readFileSync(file));
      }
      if(req.method==='GET'&&route==='api/config')return json(res,200,publicConfig(readConfig(root)));
      if(req.method!=='POST'||!['api/config','api/diagnose'].includes(route))throw fault(404,'Страница не найдена.');
      if(req.headers.origin!==origin||req.headers['x-leura-setup']!==secret)throw fault(403,'Повторно открой страницу настройки из SETUP_TELEGRAM.bat.');
      if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw fault(415,'Нужен JSON-запрос.');
      const input=await body(req);
      if(!input||typeof input!=='object'||Array.isArray(input))throw fault(400,'Неверный формат настройки.');
      if(route==='api/config'){
        const key=req.headers['idempotency-key'];
        if(typeof key!=='string'||!/^[\w-]{8,80}$/.test(key))throw fault(400,'Обнови страницу настройки.');
        const signature=digest(JSON.stringify(input)),prior=receipts.get(key);
        if(prior){if(prior.signature!==signature)throw fault(409,'Запрос уже использован с другими настройками.');return json(res,200,prior.result);}
        const result=saveConfig(root,input);receipts.set(key,{signature,result});if(receipts.size>50)receipts.delete(receipts.keys().next().value);
        return json(res,200,result);
      }
      if(checking)throw fault(409,'Проверка уже идёт. Дождись результата.');
      checking=true;
      try{
        const cfg=readConfig(root),result=await runDiagnose(cfg.env);
        const clean=JSON.stringify(result).replaceAll(cfg.env.BOT_TOKEN||'__NO_TOKEN__','[скрыто]');
        return json(res,200,JSON.parse(clean));
      }finally{checking=false;}
    }catch(error){json(res,error.status||500,{error:error.status?error.message:'Не удалось сохранить или прочитать настройку. Проверь доступ к папке и повтори.'});}
  });
  return {
    listen:()=>new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>{origin='http://127.0.0.1:'+server.address().port;resolve(origin+prefix);});}),
    close:()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections?.();}),
    address:()=>server.address(),get url(){return origin+prefix;}
  };
}
async function main(){
  const app=createSetupApp(),url=await app.listen();
  console.log('LEURA · настройка Telegram');
  console.log('Открой страницу на этом компьютере: '+url);
  console.log('После сохранения закрой это окно. Бот и публикация запускаются отдельно.');
  const command=process.platform==='win32'?'cmd':process.platform==='darwin'?'open':'xdg-open';
  const args=process.platform==='win32'?['/c','start','',url]:[url];
  const browser=spawn(command,args,{stdio:'ignore',detached:true});browser.on('error',()=>{});browser.unref();
  process.on('SIGINT',()=>app.close().then(()=>process.exit(0)));
  process.on('SIGTERM',()=>app.close().then(()=>process.exit(0)));
}
if(require.main===module)main().catch(()=>{console.error('Не удалось открыть настройку. Проверь Node.js 22.13+ и доступ к папке проекта.');process.exitCode=1;});
module.exports={createSetupApp,readConfig,saveConfig,publicConfig,updateText};
