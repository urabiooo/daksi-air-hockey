const test=require('node:test'),assert=require('node:assert/strict');
const {Server,utils}=require('ssh2'),http=require('node:http'),{createHash}=require('node:crypto');
const {startNodeTunnel}=require('../scripts/node-ssh-tunnel');
const {generateEphemeralKey}=require('../scripts/ssh-ephemeral-key');
async function fixture(t,wrong=false,mode="anonymous"){
 const keys=generateEphemeralKey();
 const fingerprint='SHA256:'+createHash('sha256').update(Buffer.from(keys.public.split(' ')[1],'base64')).digest('base64').replace(/=+$/,'');
 let connection,authenticated=0;
 const server=new Server({hostKeys:[keys.private]},c=>{connection=c;c.on('error',()=>{});c.on('authentication',ctx=>{authenticated++;
 if(mode === 'key') {
   if(ctx.method !== 'publickey') return ctx.reject(['publickey']);
   if(ctx.signature) {
     const publicKey = utils.parseKey(ctx.key.data);
     if (publicKey.verify(ctx.blob, ctx.signature) !== true) return ctx.reject();
   }
 } else {
   assert.equal(ctx.method,'none');
   if(mode === 'localhost') assert.equal(ctx.username,'nokey');
 }
 ctx.accept()});c.on('request',(accept,reject,name,info)=>{assert.equal(name,'tcpip-forward');assert.equal(info.bindPort,80);accept()});c.on('session',accept=>{const s=accept();s.on('exec',(accept,reject,info)=>{if(mode === 'localhost') {
   assert.equal(info.command,'-- --output json');
   return accept().write('{"address":"fixture.lhr.life"}\n');
 }
 assert.equal(info.command,'--https-only');accept().write('Forwarding HTTP traffic from https://test.serveousercontent.com\n')})});});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const local=http.createServer((q,s)=>s.end('LEURA real SSH HTTP'));
 await new Promise(r=>local.listen(0,'127.0.0.1',r));
 const {WebSocketServer}=require('ws'); const wsServer=new WebSocketServer({server:local});wsServer.on('connection',ws=>ws.on('message',data=>ws.send(data)));
 const tunnel=startNodeTunnel(null,'http://127.0.0.1:'+local.address().port,{provider:mode === 'localhost' ? 'localhost' : 'serveo',host:'127.0.0.1',port:server.address().port,hostFingerprint:wrong?'SHA256:wrong':fingerprint,timeoutMs:4000});
 t.after(async()=>{await tunnel.stop();connection?.end();await Promise.all([new Promise(r=>server.close(r)),new Promise(r=>local.close(r))])});
 return {tunnel,get connection(){return connection},get authenticated(){return authenticated}};
}
test('real SSH verifies host, authenticates anonymously and forwards HTTP bytes',async t=>{
 const f=await fixture(t);assert.equal(await f.tunnel.url,'https://test.serveousercontent.com');
 const body=await new Promise((resolve,reject)=>f.connection.forwardOut('localhost',80,'127.0.0.1',12345,(e,s)=>{if(e)return reject(e);let data='';s.on('data',b=>data+=b);s.on('end',()=>resolve(data));s.on('error',reject);s.write('GET / HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n')}));
 assert.match(body,/200 OK/);assert.match(body,/LEURA real SSH HTTP/);
 const channel=await new Promise((resolve,reject)=>f.connection.forwardOut('localhost',80,'127.0.0.1',12346,(e,s)=>e?reject(e):resolve(s)));
 const WebSocket=require('ws');const ws=new WebSocket('ws://localhost/game',{createConnection:()=>channel});
 const echo=await new Promise((resolve,reject)=>{ws.on('error',reject);ws.on('open',()=>ws.send('puck-state'));ws.on('message',data=>resolve(data.toString()))});assert.equal(echo,'puck-state');ws.terminate();
 f.connection.end();assert.match((await f.tunnel.exited).code,/SSH_(CLOSED|SESSION)/);
});
test('real SSH rejects wrong host before authentication or forwarding',async t=>{const f=await fixture(t,true);await assert.rejects(f.tunnel.url,{code:'SSH_HOST_KEY'});assert.equal(f.authenticated,0)});
for(const cancel of [false,true]) test('real stalled SSH socket '+(cancel?'can be stopped':'times out'),async t=>{
 const net=require('node:net'),sockets=new Set();const server=net.createServer(s=>{sockets.add(s);s.on('close',()=>sockets.delete(s))});await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const tunnel=startNodeTunnel(null,'http://127.0.0.1:8787',{host:'127.0.0.1',port:server.address().port,timeoutMs:70});
 const rejected=assert.rejects(tunnel.url,{code:cancel?'SSH_STOPPED':'SSH_TIMEOUT'});
 if(cancel)await tunnel.stop();await rejected;
 await tunnel.stop();for(const s of sockets)s.destroy();await new Promise(r=>server.close(r));
});

test('Serveo accepts a signature after anonymous authentication is rejected', async t => {
 const f = await fixture(t, false, 'key');
 assert.equal(await f.tunnel.url, 'https://test.serveousercontent.com');
 assert.ok(f.authenticated >= 3);
});
test('localhost.run uses the keyless account and reads its JSON address', async t => {
 const f = await fixture(t, false, 'localhost');
 assert.equal(await f.tunnel.url, 'https://fixture.lhr.life');
 assert.equal(f.tunnel.browserReviewRequired, false);
});

test('Ephemeral key rejects malformed library output and fails closed after bounded attempts',()=>{
 const valid=generateEphemeralKey();let attempts=0;
 const result=generateEphemeralKey({generateKeyPairSync(){return ++attempts<3?{private:'invalid'}:valid;},parseKey:utils.parseKey});assert.equal(attempts,3);assert.equal(result,valid);
 attempts=0;assert.throws(()=>generateEphemeralKey({generateKeyPairSync(){attempts++;return {private:'invalid'};},parseKey:utils.parseKey}),{code:'SSH_KEYGEN'});assert.equal(attempts,8);
 // Verify real signatures rather than accepting an object with the right shape.
 for(let i=0;i<64;i++){const key=utils.parseKey(generateEphemeralKey().private),data=Buffer.from('LEURA ephemeral fixture');assert.equal(key.verify(data,key.sign(data)),true);}
});
