import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {apiHandler,publicPageHandler} from '../worker/index.mjs';
const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');
for(const f of fs.readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort())sql.exec(fs.readFileSync('drizzle/'+f,'utf8'));
function stmt(q,args=[]){return {bind:(...a)=>stmt(q,a),first:async()=>sql.prepare(q).get(...args)||null,all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>/^SELECT/i.test(q)?{results:sql.prepare(q).all(...args)}:sql.prepare(q).run(...args)}}
const db={prepare:stmt,batch:async st=>{sql.exec('BEGIN');try{const result=[];for(const s of st)result.push(await s.run());sql.exec('COMMIT');return result}catch(e){sql.exec('ROLLBACK');throw e}}};
const env={DB:db,OWNER_EMAIL:'owner@example.test',FLUXERA_MEMBERSHIPS:'1',RAZORPAY_KEY_ID:'rzp_live_fixture',RAZORPAY_KEY_SECRET:'fixture',RAZORPAY_WEBHOOK_SECRET:'fixture-signature',RAZORPAY_ACCOUNT_ID:'acc_fixture',REPORTS:{head:async()=>({}),get:async()=>({arrayBuffer:async()=>new TextEncoder().encode('%PDF-1.4 fixture').buffer})}};
const owner={id:'owner',email:'owner@example.test'},buyer={id:'buyer',email:'buyer@example.test'},seller={id:'seller',email:'seller@example.test'};
async function request(p,method='GET',body,identity){const headers={'Content-Type':'application/json','cf-connecting-ip':crypto.randomUUID()};if(identity){headers['oai-authenticated-user-id']=identity.id;headers['oai-authenticated-user-email']=identity.email}return apiHandler(new Request('https://fluxeraenergy.com/api'+p,{method,headers,body:body===undefined?undefined:JSON.stringify(body)}),env)}
async function call(...args){const r=await request(...args);return [r.status,await r.json()]}
async function expect(code,...args){const r=await call(...args);assert.equal(r[0],code,JSON.stringify(r));return r[1]}

const intakeId=crypto.randomUUID();
const payload={id:intakeId,customer_name:'QA Customer',phone:'9999999999',email:'qa@example.test',address:'Fixture address',city:'Tumakuru',state:'Karnataka',pin:'572101',system_type:'solar-battery',capacity_kw:3,panel_brand:'Fixture brand',panel_model:'Fixture model',inverter:'Fixture inverter',battery:'Fixture battery',installation_date:'2025-01-01',partner:'QA Trader',notes:'Fixture only',consent:true};
await expect(401,'/solar-protection');await expect(403,'/solar-protection','POST',payload,buyer);
await expect(422,'/solar-protection','POST',{...payload,consent:false},owner);await expect(422,'/solar-protection','POST',{...payload,capacity_kw:6},owner);
const g=await expect(201,'/membership/request','POST',{id:crypto.randomUUID(),plan:'gold',billing:'annual',confirm:true},seller);
const paidAt=new Date().toISOString(),end=new Date(Date.now()+86400000*365).toISOString();
sql.prepare("UPDATE premium_orders SET status='paid',paid_at=?,entitlement_until=? WHERE id=?").run(paidAt,end,g.id);
const saved=await expect(201,'/solar-protection','POST',payload,seller);assert.equal(saved.status,'pending');assert.equal(saved.certificate_id,null);assert.equal(saved.details.customer_name,payload.customer_name);
assert.equal((await expect(200,'/solar-protection','POST',payload,seller)).id,intakeId);await expect(409,'/solar-protection','POST',{...payload,customer_name:'Changed'},seller);
await expect(404,'/solar-protection/'+intakeId,'GET',undefined,buyer);
assert.equal((await expect(200,'/solar-protection','GET',undefined,buyer)).enrollments.length,0);
const activation={confirm:true,tax_paise:54000,total_paise:353900,receipt_ref:'QA-RECEIPT-01',service_provider:'Fixture provider',service_contact:'QA office'};
await expect(403,'/solar-protection/'+intakeId+'/activate','POST',activation,seller);
await expect(422,'/solar-protection/'+intakeId+'/activate','POST',{...activation,total_paise:123},owner);
const active=await expect(200,'/solar-protection/'+intakeId+'/activate','POST',activation,owner);assert.equal(active.status,'active');assert(active.certificate_id.startsWith('FE-SP-'));assert.equal(active.tax_paise,54000);assert(!Object.hasOwn(active,'receipt_ref'));
assert.equal((await expect(200,'/solar-protection/'+intakeId,'GET',undefined,seller)).certificate_id,active.certificate_id);
await expect(409,'/solar-protection/'+intakeId+'/activate','POST',activation,owner);
const second=await expect(201,'/solar-protection','POST',{...payload,id:crypto.randomUUID()},owner);
await expect(409,'/solar-protection/'+second.id+'/activate','POST',activation,owner);
await expect(200,'/solar-protection/'+second.id+'/cancel','POST',{confirm:true},owner);
assert.equal((await expect(200,'/solar-protection/'+second.id,'GET',undefined,owner)).status,'cancelled');
sql.prepare('UPDATE solar_protection_enrollments SET expires_on=? WHERE id=?').run('2000-01-01',intakeId);
assert.equal((await expect(200,'/solar-protection/'+intakeId,'GET',undefined,seller)).status,'expired');
console.log('Solar protection: consent, validation, paid partner access, durable data, tenant isolation, idempotency, independent approval, tax/receipt, certificate, cancellation, expiry passed.');
