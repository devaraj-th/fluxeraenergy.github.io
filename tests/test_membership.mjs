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
const intake=(intent,id=crypto.randomUUID())=>({id,intent,name:'Fixture Buyer',company:'QA only',city:'Tumakuru',product:'Lithium UPS',details:'Fixture only',email:'fixture@example.test',phone:'',consent:true});
await expect(200,'/health');await expect(401,'/supplier-directory');await expect(403,'/supplier-directory','GET',undefined,buyer);const directory=await expect(200,'/supplier-directory','GET',undefined,owner);assert.equal(directory.brands.length,28);assert.equal(directory.brands.flatMap(x=>x.products).length,60);assert(directory.brands.every(x=>x.relationship==='reference-only'));await expect(201,'/marketplace-intakes','POST',intake('buy'));await expect(401,'/marketplace-intakes','POST',intake('sell'));await expect(403,'/marketplace-intakes','POST',intake('sell'),buyer);
await expect(403,'/profile','POST',{role:'supplier'},seller);await expect(403,'/catalog/recycling');await expect(403,'/catalog/companies','GET',undefined,buyer);
const base={title:'Private gated business',category:'Recycling',location:'India',organisation:'Fixture',summary:'Private record for membership quality check.',body:'Private body marker K9',meta:{},verified:true,status:'published'};
const rec=await expect(201,'/admin/records','POST',{...base,kind:'recycling'},owner);
const comp=await expect(201,'/admin/records','POST',{...base,kind:'companies'},owner);
await expect(403,'/catalog/recycling/'+rec.id);await expect(403,'/saved','POST',{record_id:rec.id},buyer);await expect(403,'/enquiries','POST',{record_id:comp.id,subject:'QA request',message:'Test private record'},buyer);
const search=await expect(200,'/search');assert(!search.items.some(x=>['recycling','companies'].includes(x.kind)));
const page=await publicPageHandler(new Request('https://fluxeraenergy.com/recycling/entry/'+rec.id+'/'),env);assert.equal(page.status,403);assert(!(await page.text()).includes('Private body marker K9'));
const browse=await publicPageHandler(new Request('https://fluxeraenergy.com/browse/'),env);assert(!(await browse.text()).includes('Private gated business'));
const sitemap=await publicPageHandler(new Request('https://fluxeraenergy.com/sitemap.xml'),env);assert(!(await sitemap.text()).includes(rec.id));
// Historical Silver request simulated from pre-migration persisted records.
await expect(200,'/membership','GET',undefined,seller);
const id=crypto.randomUUID(),sellerId=sql.prepare('SELECT id FROM users WHERE email=?').get(seller.email).id,ts=new Date().toISOString(),valid=new Date(Date.now()+86400000*30).toISOString().slice(0,10);
sql.prepare("INSERT INTO premium_orders(id,sku,buyer_email,buyer_name,company,notes,status,amount_paise,terms,valid_until,created_at,updated_at) VALUES (?,?,?,?,?,?,'quoted',?,?,?,?,?)").run(id,'FE-TM-30D',seller.email,'Fixture Seller','','Legacy Silver',99900,'Historical Silver membership terms',valid,ts,ts);
sql.prepare('INSERT INTO membership_order_accounts VALUES (?,?,?,?,?)').run(id,sellerId,'silver','monthly',ts);
await expect(422,'/membership/request','POST',{id:crypto.randomUUID(),plan:'silver',billing:'monthly',confirm:true},seller);
await expect(409,'/membership/request','POST',{id:crypto.randomUUID(),plan:'gold',billing:'annual',confirm:true},seller);
await expect(401,'/membership/request','POST',{id:crypto.randomUUID(),plan:'gold',billing:'annual',confirm:true});
const own=await expect(200,'/premium/orders','GET',undefined,seller);assert.equal(own.orders[0].sku,'FE-MEM-SILVER-MONTHLY');
assert.equal((await expect(200,'/premium/orders','GET',undefined,buyer)).orders.length,0);
const terms=own.orders[0].terms;
await expect(503,'/premium/orders/'+id+'/accept','POST',{confirm:true,amount_paise:99900,terms},seller);
assert.equal((await expect(200,'/membership','GET',undefined,seller)).plan,null);
env.FLUXERA_MEMBERSHIP_PAYMENTS='1';await expect(200,'/premium/orders/'+id+'/accept','POST',{confirm:true,amount_paise:99900,terms},seller);
await expect(403,'/admin/revenue/orders/'+id,'POST',{action:'confirm',amount_paise:99900,confirm:true,payment_ref:'fake-payment'},owner);
const linkId='plink_fixtureMembership',payId='pay_fixtureMembership',providerOrder='order_fixtureMembership';
const provider={id:linkId,reference_id:id,amount:99900,amount_paid:0,currency:'INR',accept_partial:false,status:'created',short_url:'https://rzp.io/rzp/fixture'};
const oldFetch=globalThis.fetch;try{globalThis.fetch=async()=>Response.json(provider);await expect(200,'/admin/revenue/orders/'+id,'POST',{action:'bind_gateway',link_id:linkId,confirm:true},owner)}finally{globalThis.fetch=oldFetch}
const event={account_id:env.RAZORPAY_ACCOUNT_ID,event:'payment_link.paid',payload:{payment_link:{entity:{...provider,amount_paid:99900,status:'paid'}},payment:{entity:{id:payId,currency:'INR',amount:99900,amount_refunded:0,status:'captured',captured:true,order_id:providerOrder}},order:{entity:{id:providerOrder,currency:'INR',amount:99900,amount_paid:99900,status:'paid'}}}};
const raw=JSON.stringify(event),key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.RAZORPAY_WEBHOOK_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']),sig=Buffer.from(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(raw))).toString('hex');
async function webhook(signature){return apiHandler(new Request('https://fluxeraenergy.com/api/webhooks/razorpay',{method:'POST',headers:{'Content-Type':'application/json','x-razorpay-signature':signature},body:raw}),env)}
assert.equal((await webhook('00'.repeat(32))).status,401);env.FLUXERA_MEMBERSHIP_PAYMENTS='0';assert.equal((await webhook(sig)).status,503);env.FLUXERA_MEMBERSHIP_PAYMENTS='1';assert.equal((await webhook(sig)).status,200);assert.equal((await (await webhook(sig)).json()).duplicate,true);
// Explicit paid entitlement: exact account and message only.
const m=await expect(200,'/membership','GET',undefined,seller);assert.equal(m.plan.id,'silver');assert.equal(m.plan.listings,5);assert.equal(m.plan.credits,1);
await expect(200,'/catalog/recycling','GET',undefined,seller);await expect(200,'/supplier-directory','GET',undefined,seller);await expect(200,'/catalog/companies','GET',undefined,seller);await expect(403,'/catalog/companies','GET',undefined,buyer);
await expect(200,'/profile','POST',{role:'supplier'},seller);
const first=intake('sell');await expect(201,'/marketplace-intakes','POST',first,seller);await expect(201,'/marketplace-intakes','POST',first,seller);
for(let i=0;i<3;i++)await expect(201,'/marketplace-intakes','POST',intake('sell'),seller);
// Combined direct and assisted product quota.
await expect(201,'/submissions','POST',{...base,kind:'marketplace'},seller);await expect(409,'/marketplace-intakes','POST',intake('sell'),seller);await expect(409,'/submissions','POST',{...base,kind:'marketplace'},seller);
await expect(403,'/membership/reports/FE-TI-2026-001','POST',{},buyer);
await expect(200,'/membership/reports/FE-TI-2026-001','POST',{},seller);await expect(200,'/membership/reports/FE-TI-2026-001','POST',{},seller);await expect(409,'/membership/reports/FE-TI-2026-002','POST',{},seller);assert.equal((await request('/membership/reports/FE-TI-2026-001','GET',undefined,seller)).status,200);
await expect(200,'/premium/monitor','GET',undefined,seller);
await expect(200,'/admin/revenue/orders/'+id,'POST',{action:'refund',confirm:true},owner);
await expect(403,'/catalog/companies','GET',undefined,seller);await expect(403,'/marketplace-intakes','POST',intake('sell'),seller);await expect(403,'/membership/reports/FE-TI-2026-001','POST',{},seller);
console.log('Membership: public buyer, paid seller/directory/recycling, private search/entry/sitemap, exact price, idempotency, identity isolation, disabled collection, signed merchant fixture, listing quotas, report credits, refund revocation passed.');

// Annual amounts and explicit expiry, separate actual hosted payment remains disabled.
const gold={id:'gold-buyer',email:'gold@example.test'},diamond={id:'diamond-buyer',email:'diamond@example.test'};
const g=await expect(201,'/membership/request','POST',{id:crypto.randomUUID(),plan:'gold',billing:'annual',confirm:true},gold);assert.equal(g.amount_paise,2999900);
const d=await expect(201,'/membership/request','POST',{id:crypto.randomUUID(),plan:'diamond',billing:'annual',confirm:true},diamond);assert.equal(d.amount_paise,7999900);
sql.prepare("UPDATE premium_orders SET status='paid',paid_at=?,entitlement_until=? WHERE id=?").run('2000-01-01T00:00:00.000Z','2001-01-01T00:00:00.000Z',g.id);
assert.equal((await expect(200,'/membership','GET',undefined,gold)).plan,null);await expect(403,'/catalog/companies','GET',undefined,gold);
console.log('Gold annual and Diamond annual price verification; expired membership denies access.');

const platinum={id:'platinum-buyer',email:'platinum@example.test'};
const pt=await expect(201,'/membership/request','POST',{id:crypto.randomUUID(),plan:'platinum',billing:'annual',confirm:true},platinum);assert.equal(pt.amount_paise,5999900);assert.equal(pt.payment_ready,false);assert.equal(pt.price_excludes_gst,true);
assert.equal((await expect(200,'/membership/request','POST',{id:pt.id,plan:'platinum',billing:'annual',confirm:true},platinum)).id,pt.id);
const ptOrder=(await expect(200,'/premium/orders','GET',undefined,platinum)).orders[0];assert.equal(ptOrder.sku,'FE-MEM-PLATINUM-ANNUAL');assert(ptOrder.membership_annual_offer);
await expect(503,'/premium/orders/'+pt.id+'/accept','POST',{confirm:true,amount_paise:pt.amount_paise,terms:ptOrder.terms},platinum);
await expect(422,'/membership/request','POST',{id:crypto.randomUUID(),plan:'gold',billing:'monthly',confirm:true},buyer);
assert.deepEqual((await expect(200,'/membership')).plans.map(p=>p.id),['gold','platinum','diamond']);
