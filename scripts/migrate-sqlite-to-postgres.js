'use strict';
const {DatabaseSync}=require('node:sqlite');
const {createPostgresDatabase}=require('../server/postgres-db');
const TABLES=['users','sessions','receipts','matches','history','audit','boxes','market_listings','invoices','rating_migrations'];
async function migrate(filename,options={}){
 if(!filename)throw Error('Укажи путь к существующему leura.sqlite. Исходный файл не изменяется.');
 const source=new DatabaseSync(filename,{readOnly:true});let target;
 try{target=await createPostgresDatabase({...options,initialize:false,recoverMatches:false});const counts={},sourceTables=new Set(source.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(x=>x.name));await target.transaction(async()=>{
 for(const table of TABLES){if((await target.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()).n!==0)throw Error('Целевая база не пуста: '+table+'. Перенос отменён.');}
 for(const table of TABLES){const rows=sourceTables.has(table)?source.prepare(`SELECT * FROM ${table}`).all():[];counts[table]=rows.length;for(const row of rows){const columns=Object.keys(row);if(columns.some(c=>!/^[a-z_]+$/.test(c)))throw Error('Неизвестная схема.');await target.prepare(`INSERT INTO ${table}(${columns.join(',')}) VALUES(${columns.map(()=>'?').join(',')})`).run(...columns.map(c=>row[c]));}}
 await target.prepare("UPDATE matches SET status='interrupted',result=? WHERE status='active'").run(JSON.stringify({reason:'migration',void:true}));
 await target.prepare("SELECT setval('audit_id_seq',GREATEST(COALESCE((SELECT MAX(id) FROM audit),0),1),EXISTS(SELECT 1 FROM audit))").get();
 });return counts;
 }finally{source.close();await target?.close();}
}
if(require.main===module)migrate(process.argv[2]).then(counts=>console.log(JSON.stringify({ok:true,rows:counts},null,2))).catch(e=>{console.error('Перенос не выполнен:',e.message);process.exitCode=1;});
module.exports={migrate};
