'use strict';
function poolFor(pg){let tail=Promise.resolve();return {async connect(){let release;const old=tail;tail=new Promise(r=>release=r);await old;return {async query(sql,args){if(!args&&sql.includes(';')){const results=await pg.exec(sql);return results.at(-1)||{rows:[]};}return pg.query(sql,args);},release};},async end(){await tail;await pg.close();}};}
module.exports={poolFor};
