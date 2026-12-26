import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {apiHandler,secureResponse} from '../worker/index.mjs';
import {restoreCheckpoint} from '../scripts/restore-checkpoint.mjs';
const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');
for(const f of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync('drizzle/'+f,'utf8'));
function stmt(q,args=[]){return {bind:(...a)=>stmt(q,a),first:async()=>sql.prepare(q).get(...args)||null,all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>/^SELECT/i.test(q)?{results:sql.prepare(q).all(...args)}:sql.prepare(q).run(...args)}}
const db={prepare:stmt,batch:async statements=>{sql.exec('BEGIN');try{const results=[];for(const s of statements)results.push(await s.run());sql.exec('COMMIT');return results}catch(e){sql.exec('ROLLBACK');throw e}}};
const privateObjects=new Map();
const env={DB:db,OWNER_EMAIL:'owner@example.test',FLUXERA_DEMO:'0',FLUXERA_RECOVERY_KEY:randomBytes(32).toString('hex'),REPORTS:{put:async(k,v)=>{if(!privateObjects.has(k))privateObjects.set(k,Buffer.from(v));},get:async k=>{const b=privateObjects.get(k);return b?{size:b.length,arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}:null}}};
const owner={id:'owner',email:'owner@example.test'},buyer={id:'buyer',email:'buyer@example.test'};
async function call(p,m='GET',body,identity,headers={}){if(identity){headers['oai-authenticated-user-id']=identity.id;headers['oai-authenticated-user-email']=identity.email;}let r=await apiHandler(new Request('https://fluxeraenergy.com/api'+p,{method:m,headers:{'Content-Type':'application/json',...headers},body:body===undefined?undefined:JSON.stringify(body)}),env);return r}
const op='/admin/operations';assert.equal((await call('/health')).status,200);
assert.equal((await call(op)).status,401);assert.equal((await call(op,'GET',undefined,buyer)).status,403);
assert.equal((await call(op+'/checkpoints','POST',{key:'local-qa',confirm:true},owner,{'sec-fetch-site':'cross-site'})).status,403);
assert.equal((await call(op+'/checkpoints','POST',{key:'local-qa'},owner)).status,422);
const create=await call(op+'/checkpoints','POST',{key:'local-qa',confirm:true},owner);assert.equal(create.status,201,await create.clone().text());const checkpoint=await create.json();assert.equal(checkpoint.integrity,'verified');assert.equal(checkpoint.restore,'not_performed');assert(checkpoint.counts.users>=2);
const retry=await (await call(op+'/checkpoints','POST',{key:'local-qa',confirm:true},owner)).json();assert.equal(retry.id,checkpoint.id);assert.equal(retry.already_exists,true);assert.equal(privateObjects.size,1);
const verify=op+'/checkpoints/'+checkpoint.id+'/verify',download=op+'/checkpoints/'+checkpoint.id+'/download';
assert.equal((await call(verify,'POST',{},buyer)).status,403);assert.equal((await call(download,'GET',undefined,buyer)).status,403);
const exported=await call(download,'GET',undefined,owner);assert.equal(exported.status,200);const encoded=Buffer.from(await exported.arrayBuffer());assert(!encoded.includes('owner@example.test'));assert.equal(exported.headers.get('cache-control'),'private, no-store');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fluxera-restore-'));try{const dest=path.join(dir,'fresh.db');const restored=restoreCheckpoint(encoded,checkpoint.id,env.FLUXERA_RECOVERY_KEY,checkpoint.checksum,dest);assert.deepEqual(restored.counts,checkpoint.counts);assert.throws(()=>restoreCheckpoint(encoded,checkpoint.id,env.FLUXERA_RECOVERY_KEY,checkpoint.checksum,dest),/Destination exists/);const copy=new DatabaseSync(dest);assert.equal(copy.prepare('SELECT count(*) AS n FROM sessions').get().n,0);assert.equal(copy.prepare("SELECT password FROM users WHERE email='owner@example.test'").get().password,'sso-only');copy.close();}finally{fs.rmSync(dir,{recursive:true,force:true})}
const [objectKey]=privateObjects.keys();const corrupted=Buffer.from(encoded);corrupted[20]^=1;privateObjects.set(objectKey,corrupted);assert.equal((await call(verify,'POST',{},owner)).status,409);privateObjects.set(objectKey,encoded);assert.equal((await call(verify,'POST',{},owner)).status,200);
const testLink={link_id:'plink_testabc',expected_paise:100};assert.equal((await call(op+'/sandbox-link','POST',testLink,owner)).status,503);
env.RAZORPAY_TEST_KEY_ID='rzp_test_abc';env.RAZORPAY_TEST_KEY_SECRET='fake-test-secret';
const originalFetch=globalThis.fetch;try{globalThis.fetch=async(url,opts)=>{assert.equal(url,'https://api.razorpay.com/v1/payment_links/plink_testabc');assert.equal(opts.headers.Authorization,'Basic '+btoa('rzp_test_abc:fake-test-secret'));return Response.json({id:testLink.link_id,currency:'INR',amount:100,accept_partial:false,amount_paid:100,status:'paid'})};const r=await call(op+'/sandbox-link','POST',testLink,owner);assert.equal(r.status,200);assert.equal((await r.json()).production_order_changed,false);assert.equal((await call(op+'/sandbox-link','POST',{...testLink,expected_paise:101},owner)).status,422);assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM premium_orders').get().n,0);}finally{globalThis.fetch=originalFetch}
const hardened=secureResponse(new Response('ok',{headers:{'Content-Type':'text/html'}}),new Request('https://fluxeraenergy.com'));assert.match(hardened.headers.get('content-security-policy'),/object-src 'none'/);assert.equal(hardened.headers.get('x-content-type-options'),'nosniff');assert(hardened.headers.get('strict-transport-security'));
console.log('Owner-only backup, cross-site rejection, encryption, idempotency, tamper rejection, fresh isolated restore, mock sandbox and response security passed.');
// Controlled local-only load, bounded concurrency: no network, no real customer data.
const routes=['/health','/catalog/research','/catalog/marketplace','/session','/catalog/tenders'];const latency=[];let bad=0;const start=performance.now();
for(let i=0;i<500;i+=20)await Promise.all(Array.from({length:20},(_,j)=>(async()=>{const t=performance.now(),r=await call(routes[(i+j)%routes.length]);if(r.status!==200)bad++;await r.arrayBuffer();latency.push(performance.now()-t)})()));
latency.sort((a,b)=>a-b);assert.equal(bad,0);
console.log(JSON.stringify({scope:'in-process SQLite fixture, NOT production',requests:latency.length,concurrency:20,failures:bad,duration_ms:Math.round(performance.now()-start),p50_ms:+latency[249].toFixed(2),p95_ms:+latency[474].toFixed(2),max_ms:+latency.at(-1).toFixed(2)}));
