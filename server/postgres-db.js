'use strict';
const {AsyncLocalStorage}=require('node:async_hooks');
const {Pool}=require('pg');
const SCHEMA=`
CREATE SCHEMA IF NOT EXISTS leura;
SET search_path TO leura, pg_catalog;
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,telegram_id TEXT UNIQUE,name TEXT NOT NULL,dev INTEGER NOT NULL DEFAULT 0,rating INTEGER NOT NULL DEFAULT 0,balance INTEGER NOT NULL DEFAULT 600 CHECK(balance>=0),owned TEXT NOT NULL,equipped TEXT NOT NULL,stats TEXT NOT NULL,banned INTEGER NOT NULL DEFAULT 0,created_at BIGINT NOT NULL,title_id TEXT NOT NULL DEFAULT 'rookie',telegram_username TEXT NOT NULL DEFAULT '',telegram_name TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),expires_at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS receipts(user_id TEXT NOT NULL,key TEXT NOT NULL,request_hash TEXT NOT NULL,response TEXT NOT NULL,created_at BIGINT NOT NULL,PRIMARY KEY(user_id,key));
CREATE TABLE IF NOT EXISTS matches(id TEXT PRIMARY KEY,blue_id TEXT NOT NULL,red_id TEXT NOT NULL,status TEXT NOT NULL,result TEXT,created_at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS history(match_id TEXT NOT NULL,user_id TEXT NOT NULL,data TEXT NOT NULL,created_at BIGINT NOT NULL,PRIMARY KEY(match_id,user_id));
CREATE TABLE IF NOT EXISTS audit(id BIGSERIAL PRIMARY KEY,actor TEXT NOT NULL,action TEXT NOT NULL,target TEXT NOT NULL,data TEXT NOT NULL,created_at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS boxes(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,data TEXT NOT NULL,created_at BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS market_listings(id TEXT PRIMARY KEY,seller_id TEXT NOT NULL REFERENCES users(id),item_id TEXT NOT NULL,price INTEGER NOT NULL CHECK(price>0),status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','sold','cancelled')),buyer_id TEXT REFERENCES users(id),created_at BIGINT NOT NULL,updated_at BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS market_active_created ON market_listings(status,created_at DESC);
CREATE INDEX IF NOT EXISTS market_seller_created ON market_listings(seller_id,created_at DESC);
CREATE TABLE IF NOT EXISTS invoices(id TEXT PRIMARY KEY,user_id TEXT NOT NULL,payload TEXT UNIQUE NOT NULL,telegram_id TEXT NOT NULL,stars INTEGER NOT NULL,chips INTEGER NOT NULL,url TEXT,status TEXT NOT NULL,charge_id TEXT UNIQUE,created_at BIGINT NOT NULL,product TEXT,fulfillment TEXT);
CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rating_migrations(user_id TEXT PRIMARY KEY,before INTEGER NOT NULL,after INTEGER NOT NULL,at BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS history_user_date ON history(user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS boxes_user_date ON boxes(user_id,created_at DESC);
CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS audit_action_target ON audit(action,target);
INSERT INTO meta(key,value) VALUES('rating_system','2') ON CONFLICT DO NOTHING;
`;
// These are fixed internal SQLite queries, never user-supplied SQL.
function translate(sql){
 sql=sql.replaceAll("json_extract(data,'$.opponent_id')","(data::jsonb->>'opponent_id')")
  .replaceAll("json_extract(data,'$.ratingRule')","(data::jsonb->>'ratingRule')")
  .replaceAll("COALESCE(json_extract(data,'$.void'),0)=0","COALESCE((data::jsonb->>'void')::boolean,false)=false");
 let n=0,quoted=false,out='';
 for(let i=0;i<sql.length;i++){const ch=sql[i];if(ch==="'"){out+=ch;if(quoted&&sql[i+1]==="'"){out+=sql[++i];continue;}quoted=!quoted;}else out+=ch==='?'&&!quoted?'$'+(++n):ch;}
 return out;
}
async function createPostgresDatabase({connectionString=process.env.DATABASE_URL,pool:injectedPool,ssl,exclusive=true,initialize=true,recoverMatches=true,onLeaseLost=()=>{}}={}){
 if(!injectedPool&&!connectionString)throw Error('DATABASE_URL обязателен для облачного сервера.');
 const pool=injectedPool||new Pool({connectionString,max:5,connectionTimeoutMillis:10000,idleTimeoutMillis:30000,statement_timeout:15000,...(ssl?{ssl}:{})});
 const context=new AsyncLocalStorage();let lease,closed=false,leaseLost=false;
 const lost=()=>{leaseLost=true;onLeaseLost();};
 pool.on?.('error',lost);
 // Session pooling/direct connection required. Transaction-pool mode cannot hold this lock.
 try{
  if(exclusive){lease=await pool.connect();const lock=await lease.query('SELECT pg_try_advisory_lock(17762,1) AS acquired');lease.on?.('error',lost);if(!lock.rows[0].acquired){const e=Error('Другой сервер LEURA уже использует эту базу. Ожидаем завершения предыдущего процесса.');e.code='LEURA_LEASE_BUSY';throw e;}}
  const c=await pool.connect();try{await c.query('BEGIN');if(initialize){await c.query(SCHEMA);for(const table of ['users','sessions','receipts','matches','history','audit','boxes','market_listings','invoices','meta','rating_migrations'])await c.query(`ALTER TABLE leura.${table} ENABLE ROW LEVEL SECURITY`);}
 if(recoverMatches)await c.query("UPDATE leura.matches SET status='interrupted',result=$1 WHERE status='active'",[JSON.stringify({reason:'server_restart',void:true})]);await c.query('COMMIT');}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 }catch(e){lease?.release(true);await pool.end();throw e;}
 async function withClient(fn){if(leaseLost)throw Error('Потеряно соединение, удерживающее игровой сервер. Требуется перезапуск.');const current=context.getStore();if(current)return fn(current);const c=await pool.connect();try{await c.query('SET search_path TO leura, pg_catalog');return await fn(c);}finally{c.release();}}
 async function query(sql,args=[]){return withClient(c=>c.query(translate(sql),args));}
 function normalize(row){if(!row)return row;for(const k of ['created_at','expires_at','at','n'])if(typeof row[k]==='string'&&/^\d+$/.test(row[k]))row[k]=Number(row[k]);return row;}
 const db={
  kind:'postgres',
  prepare(sql){return {get:async(...args)=>normalize((await query(sql,args)).rows[0]),all:async(...args)=>(await query(sql,args)).rows.map(normalize),run:async(...args)=>{const r=await query(sql,args);return {changes:r.rowCount};}};},
  async transaction(fn){if(context.getStore())return fn();return withClient(async c=>{await c.query('BEGIN');try{
   // All wallet/results transactions share this lock; one connection per transaction.
   await c.query('SELECT pg_advisory_xact_lock(17762,2)');
   const result=await context.run(c,fn);await c.query('COMMIT');return result;
  }catch(e){await c.query('ROLLBACK');throw e;}});},
  async close(){if(closed)return;closed=true;if(lease){try{if(!leaseLost)await lease.query('SELECT pg_advisory_unlock(17762,1)');}finally{lease.release();}}await pool.end();}
 };
 return db;
}
module.exports={createPostgresDatabase,translate,SCHEMA};
