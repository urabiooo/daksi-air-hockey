'use strict';
const { Client } = require('ssh2');
const {generateEphemeralKey}=require('./ssh-ephemeral-key');
const net = require('node:net');
const { createHash } = require('node:crypto');
const { PROVIDERS, tunnelAddress } = require('./ssh-tunnel');
const fault = (code, message) => Object.assign(new Error(message), { code });
function startNodeTunnel(_unused, target, options = {}) {
  const u = new URL(target), provider = PROVIDERS[options.provider || 'serveo'];
  if (u.protocol !== 'http:' || u.hostname !== '127.0.0.1' || !u.port || u.username || u.password || u.pathname !== '/' || u.search || u.hash) throw fault('SSH_TARGET', 'Недопустимый локальный адрес.');
  const client = new Client(), sockets = new Set();
  let keyRejected = false;
  let phase = 'TCP/SSH handshake', ended = false, published, resolveURL, rejectURL, resolveExit;
  const url = new Promise((r,j) => { resolveURL=r; rejectURL=j; });
  const exited = new Promise(r => { resolveExit=r; });
  const log = text => options.log?.('[SSH Node / ' + phase + '] ' + text);
  const finish = error => {
    if (ended) return; ended=true; clearTimeout(timer);
    for (const socket of sockets) socket.destroy(); sockets.clear();
    client.destroy(); if (!published) rejectURL(error); resolveExit(error);
  };
  const timer = setTimeout(() => finish(fault('SSH_TIMEOUT', 'Ожидание подключения: ' + phase)), options.timeoutMs || 45000);
  function consume(stream) {
    let buffer='';
    const line = text => {
      const address=tunnelAddress(text,provider.id);
      if (address && !ended) {
        if (published && published !== address) return finish(fault('SSH_DOMAIN_CHANGED','Адрес игры изменился. Переподключаемся.'));
        published=address; clearTimeout(timer); phase='connected'; resolveURL(address);
      }
      log(text.slice(0,1000));
    };
    stream.on('data', chunk => { buffer+=chunk.toString(); const lines=buffer.split(/\r?\n/);buffer=lines.pop().slice(-16384);lines.forEach(line); });
    stream.on('end',()=>{if(buffer)line(buffer)});
  }
  let offered = [];
  function authenticate(methods) {
    if (methods === null) return 'none';
    const firstRejection = offered.length === 0;
    offered = methods;
    if (firstRejection && provider.id === 'serveo' && methods.includes('publickey')) {
      log('Анонимный вход отклонён. Предлагаем временный ключ LEURA.');
      return { type: 'publickey', username: provider.user, key: generateEphemeralKey().private };
    }
    return false;
  }
  client.on('error', error => {
    if (error.level === 'client-authentication') {
      const methods = offered.filter(value => /^[a-z-]{1,40}$/.test(value)).join(', ') || 'не указаны';
      return finish(fault('SSH_AUTH', provider.host + ' отклонил вход. Методы сервера: ' + methods + '.'));
    }
    const code = keyRejected || error.level === 'host-verification' ? 'SSH_HOST_KEY' : 'SSH_CONNECTION';
    finish(fault(code, phase + ': ' + error.message));
  });
  client.on('close',()=>finish(fault('SSH_CLOSED','Соединение с игрой закрыто на этапе: '+phase)));
  client.on('handshake',()=>{phase='authentication';log('Ключ сервера проверен.');});
  client.on('tcp connection',(info,accept,reject)=>{
    if(ended || !published || info.destPort!==80)return reject();
    const stream=accept(), socket=net.connect({host:'127.0.0.1',port:Number(u.port)});
    sockets.add(socket);sockets.add(stream);
    socket.on('error',()=>stream.destroy());stream.on('error',()=>socket.destroy());
    socket.on('close',()=>{sockets.delete(socket);stream.destroy()});stream.on('close',()=>{sockets.delete(stream);socket.destroy()});
    stream.pipe(socket).pipe(stream);
  });
  client.on('ready',()=>{
    phase='remote forwarding';log('SSH подключён.');
    client.forwardIn('localhost',80,error=>{
      if(error)return finish(fault('SSH_FORWARD',error.message));
      phase='public URL';
      client.exec(provider.id === 'serveo' ? '--https-only' : '-- --output json',(error,stream)=>{
        if(error)return finish(fault('SSH_SESSION',error.message));
        consume(stream);consume(stream.stderr);
        stream.on('error',e=>finish(fault('SSH_SESSION',e.message)));
        stream.on('close',()=>finish(fault('SSH_SESSION','Сервис завершил сеанс туннеля.')));
      });
    });
  });
  try {
    client.connect({host:options.host || provider.host,port:options.port || provider.port,
      username:provider.user, authHandler:authenticate, algorithms:{serverHostKey:['ssh-ed25519']},
      readyTimeout:30000,keepaliveInterval:15000,keepaliveCountMax:3,
      hostVerifier:key=>{
        const actual='SHA256:'+createHash('sha256').update(key).digest('base64').replace(/=+$/,'');
        const valid=actual===(options.hostFingerprint || provider.fingerprint);
        keyRejected = !valid;
        if(!valid)queueMicrotask(()=>finish(fault('SSH_HOST_KEY','Ключ сервера не совпадает с закреплённым отпечатком.')));
        return valid;
      }
    });
  } catch(error){finish(fault('SSH_CONNECTION',error.message));}
  return {url,exited,provider,browserReviewRequired:provider.browserReviewRequired,stop:async()=>finish(fault('SSH_STOPPED','Подключение остановлено.'))};
}
module.exports={startNodeTunnel};
