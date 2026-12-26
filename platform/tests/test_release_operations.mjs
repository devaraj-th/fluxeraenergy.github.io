import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {DatabaseSync,backup} from 'node:sqlite';
import {apiHandler} from '../worker/index.mjs';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'fluxera-recovery-fixture-'));
let sql,restored;
try {
 sql=new DatabaseSync(path.join(root,'source.sqlite'));
 sql.exec('PRAGMA foreign_keys=ON');
 for(const file of fs.readdirSync(new URL('../drizzle/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort()){
  sql.exec(fs.readFileSync(new URL('../drizzle/'+file,import.meta.url),'utf8').replaceAll('--> statement-breakpoint',''));
 }
 assert.equal(sql.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
 let available=true;
 const db={prepare(q){return{bind(...args){return{first:async()=>{if(!available)throw Error('Simulated unavailable D1');return sql.prepare(q).get(...args)||null},all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>sql.prepare(q).run(...args)}}}},batch:async statements=>{sql.exec('BEGIN');try{for(const s of statements)await s.run();sql.exec('COMMIT')}catch(e){sql.exec('ROLLBACK');throw e}}};
 const env={DB:db,FLUXERA_DEMO:'0',OWNER_EMAIL:'release-owner@example.test'};
 const call=(p,options)=>apiHandler(new Request('https://fluxeraenergy.com/api'+p,options),env);
 assert.equal((await call('/health')).status,200);
 available=false;
 assert.equal((await call('/health')).status,503);
 available=true;
 assert.equal((await call('/health')).status,200);
 const id=crypto.randomUUID();
 const payload={id,intent:'sell',name:'Local fixture only',company:'Test Supplier',city:'Test City',product:'Test battery',details:'Isolated recovery fixture only',email:'supplier@example.test',phone:'',consent:true};
 assert.equal((await call('/marketplace-intakes',{method:'POST',headers:{'content-type':'application/json',origin:'https://untrusted.example.test'},body:JSON.stringify(payload)})).status,403);
 assert.equal((await call('/marketplace-intakes',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)})).status,201);
 assert.equal((await call('/marketplace-intakes',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)})).status,201);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM marketplace_intakes WHERE id=?').get(id).n,1);
 assert.equal((await call('/admin/marketplace-intakes')).status,401);
 const snapshot=path.join(root,'backup.sqlite');
 await backup(sql,snapshot);
 restored=new DatabaseSync(snapshot,{readOnly:true});
 assert.equal(restored.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
 assert.equal(restored.prepare('PRAGMA foreign_key_check').all().length,0);
 assert.equal(restored.prepare('SELECT product FROM marketplace_intakes WHERE id=?').get(id).product,'Test battery');
 for(const table of ['users','records','marketplace_intakes','premium_orders','gateway_payment_links','tender_source_reviews','audit']){
  assert.equal(restored.prepare('SELECT count(*) AS n FROM '+table).get().n,sql.prepare('SELECT count(*) AS n FROM '+table).get().n);
 }
 console.log('Operations fixture passed: fresh migrations, fail-closed database health, recovery, origin rejection, idempotent onboarding, private admin, local backup/restore and integrity. Not a production D1 restore.');
}finally{restored?.close();sql?.close();fs.rmSync(root,{recursive:true,force:true})}
