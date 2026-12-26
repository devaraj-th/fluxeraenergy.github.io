import assert from 'node:assert/strict';import fs from 'node:fs';import {DatabaseSync} from 'node:sqlite';import {apiHandler} from '../worker/index.mjs';
const sql=new DatabaseSync(':memory:');for(const f of fs.readdirSync(new URL('../drizzle/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync(new URL('../drizzle/'+f,import.meta.url),'utf8'));
const db={prepare(q){return {bind(...args){return{first:async()=>sql.prepare(q).get(...args)||null,all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>sql.prepare(q).run(...args)}}}},batch:async st=>{sql.exec('BEGIN');try{for(const s of st)await s.run();sql.exec('COMMIT')}catch(e){sql.exec('ROLLBACK');throw e}}};
const env={DB:db,OWNER_EMAIL:'owner@example.test',RAZORPAY_KEY_ID:'rzp_live_fixture',RAZORPAY_KEY_SECRET:'test-fixture-secret',RAZORPAY_WEBHOOK_SECRET:'fixture-signature-secret',RAZORPAY_ACCOUNT_ID:'acc_fixture'};
const buyer={id:'buyer',email:'buyer@example.test'},owner={id:'owner',email:'owner@example.test'};
async function call(path,method='GET',body,identity){const h={'Content-Type':'application/json','cf-connecting-ip':String(Math.random())};if(identity){h['oai-authenticated-user-id']=identity.id;h['oai-authenticated-user-email']=identity.email}const r=await apiHandler(new Request('https://fluxeraenergy.com/api'+path,{method,headers:h,body:body?JSON.stringify(body):undefined}),env);return [r.status,await r.json()]}
const id=crypto.randomUUID(),price=149900,terms='QA-only subscription terms; inclusive total.';
assert.equal((await call('/premium/requests','POST',{id,sku:'FE-TM-30D',name:'Test Buyer',company:'',email:buyer.email,notes:'QA',consent:true}))[0],201);
assert.equal((await call('/admin/revenue/orders/'+id,'POST',{action:'quote',amount_paise:price,terms,valid_until:'2099-12-31',payment_link:''},owner))[0],200);
assert.equal((await call('/premium/orders/'+id+'/accept','POST',{confirm:true,amount_paise:price,terms},buyer))[0],200);
const linkId='plink_fixture123',payId='pay_fixture123',orderId='order_fixture123';
const provider={id:linkId,reference_id:id,amount:price,amount_paid:0,currency:'INR',accept_partial:false,status:'created',short_url:'https://rzp.io/rzp/fixture'};
const originalFetch=globalThis.fetch;globalThis.fetch=async url=>{assert.equal(url,'https://api.razorpay.com/v1/payment_links/'+linkId);return new Response(JSON.stringify(provider),{status:200})};
try{assert.equal((await call('/admin/revenue/orders/'+id,'POST',{action:'bind_gateway',link_id:linkId,confirm:true},buyer))[0],403);
provider.amount=price-1;assert.equal((await call('/admin/revenue/orders/'+id,'POST',{action:'bind_gateway',link_id:linkId,confirm:true},owner))[0],422);provider.amount=price;
assert.equal((await call('/admin/revenue/orders/'+id,'POST',{action:'bind_gateway',link_id:linkId,confirm:true},owner))[0],200);
assert.equal((await call('/admin/revenue/orders/'+id,'POST',{action:'cancel'},owner))[0],409);
}finally{globalThis.fetch=originalFetch}
const event={account_id:env.RAZORPAY_ACCOUNT_ID,event:'payment_link.paid',payload:{payment_link:{entity:{...provider,amount_paid:price,status:'paid'}},payment:{entity:{id:payId,amount:price,amount_refunded:0,currency:'INR',status:'captured',captured:true,order_id:orderId}},order:{entity:{id:orderId,currency:'INR',amount:price,amount_paid:price,status:'paid'}}}};
async function webhook(e,valid=true,environment=env){const body=JSON.stringify(e);const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.RAZORPAY_WEBHOOK_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);const signature=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(body))),b=>b.toString(16).padStart(2,'0')).join('');const res=await apiHandler(new Request('https://fluxeraenergy.com/api/webhooks/razorpay',{method:'POST',headers:{'Content-Type':'application/json','x-razorpay-signature':valid?signature:'00'.repeat(32),'cf-connecting-ip':String(Math.random())},body}),environment);return [res.status,await res.json()]}
assert.equal((await webhook(event,false))[0],401);assert.equal((await webhook({...event,account_id:'acc_other'}))[0],403);assert.equal((await webhook(event,true,{...env,RAZORPAY_WEBHOOK_SECRET:''}))[0],503);
assert.equal((await webhook({...event,event:'payment_link.partially_paid'}))[1].ignored,true);
const invalid=structuredClone(event);invalid.payload.payment.entity.amount=price-1;assert.equal((await webhook(invalid))[0],422);
assert.equal((await call('/premium/monitor','GET',null,buyer))[0],403);
assert.equal((await webhook(event))[0],200);assert.equal((await webhook(event))[1].duplicate,true);
assert.equal((await call('/premium/monitor','GET',null,buyer))[0],200);assert.equal(sql.prepare('SELECT payment_ref FROM premium_orders WHERE id=?').get(id).payment_ref,payId);
assert.equal((await call('/admin/revenue/orders/'+id,'POST',{action:'refund',confirm:true},owner))[0],200);
assert.equal((await webhook(event))[1].review,true);assert.equal((await call('/premium/monitor','GET',null,buyer))[0],403);
console.log('Optional merchant integration passed: owner-only verified binding, wrong amount rejected, active link cancellation blocked, signature, account, partial-payment and replay protection, paid unlock, refund revocation.');
