'use strict';
function displayName(u){return String(u.telegram_name||u.name||'Игрок').replace(/^@/,'').slice(0,48);}
function safePhoto(value){try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='t.me'&&u.pathname.startsWith('/i/userpic/')&&!u.username&&!u.password?u.href:'';}catch{return '';}}
function parseProfile(value){try{const p=JSON.parse(value||'{}');return {photo:safePhoto(p.photo),hide_photo:p.hide_photo===true};}catch{return {photo:'',hide_photo:false};}}
module.exports={displayName,safePhoto,parseProfile};
