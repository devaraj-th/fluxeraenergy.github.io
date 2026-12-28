import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {apiHandler} from '../worker/index.mjs';
import {mergeCatalogue,publishedGroup} from '../data/marketplace-catalogue.mjs';
const reference=JSON.parse(fs.readFileSync(new URL('../data/reference-products.json',import.meta.url)));
assert.equal(reference.length,60);assert.equal(new Set(reference.map(p=>p.id)).size,60);assert.equal(new Set(reference.map(p=>p.title)).size,60);
assert.equal(new Set(reference.map(p=>p.group)).size,13);
for(const [group,count] of Object.entries({'Sodium-ion batteries':6,'Industrial PCS':5,'Industrial BMS':3,'EMS & site control':3,'BESS cooling':3,'BESS detection & safety':3,'Transformers & switchgear':4,'BESS electrical accessories':3}))assert.equal(reference.filter(p=>p.group===group).length,count);
assert.equal(reference.filter(p=>p.priceMin===null&&p.priceMax===null).length,30);
assert.equal(reference.filter(p=>Number.isFinite(p.priceMin)&&p.priceMin>0).length,30);
for(const p of reference){
 assert(p.active&&p.specs.length>=3&&p.summary&&p.category&&p.brand&&p.model);
 assert.match(p.id,/^FE-SKU-[0-9]{3}$/);
 assert((p.priceMin===null&&p.priceMax===null&&p.priceBasis==='Supplier quotation required')||(Number.isFinite(p.priceMin)&&p.priceMin>0&&p.priceMax>=p.priceMin));
 assert(p.priceUnit&&p.priceBasis&&p.priceNote&&p.priceCheckedOn==='2026-12-26');
 assert.equal(new URL(p.sourceUrl).protocol,'https:');assert.equal(new URL(p.priceUrl).protocol,'https:');
 assert(!p.image,'Do not use fabricated product photos');if(p.imageUrl){assert.equal(new URL(p.imageUrl).protocol,'https:');assert(p.imageLabel?.includes('Manufacturer'));}
}
const sql=new DatabaseSync(':memory:');
for(const file of ['0000_initial.sql','0001_site_identity.sql','0002_visitor_survey.sql','0003_marketplace_intakes.sql','0004_marketplace_publications.sql','0005_marketplace_matches.sql','0006_commercial_workspace.sql','0007_revenue_sprint.sql','0008_gateway_link_reconciliation.sql'])sql.exec(fs.readFileSync(new URL('../drizzle/'+file,import.meta.url),'utf8').replaceAll('--> statement-breakpoint',''));
const db={prepare(q){return{bind(...args){return{first:async()=>sql.prepare(q).get(...args)||null,all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>sql.prepare(q).run(...args)}}}},batch:async stmts=>{for(const s of stmts)await s.run()}};
const env={DB:db,OWNER_EMAIL:'founder@example.test',FLUXERA_DEMO:'0'};
const owner={id:'founder',email:'founder@example.test'},other={id:'buyer',email:'buyer@example.test'};
async function call(path,method='GET',body,identity){const headers={'Content-Type':'application/json'};if(identity){headers['oai-authenticated-user-id']=identity.id;headers['oai-authenticated-user-email']=identity.email;}const r=await apiHandler(new Request('https://fluxeraenergy.com/api'+path,{method,headers,body:body?JSON.stringify(body):undefined}),env);return [r.status,await r.json()]}
assert.deepEqual((await call('/marketplace-reference-visibility'))[1].replaced,[]);
assert.equal((await call('/catalog/marketplace'))[1].items.length,0);
const actual={kind:'marketplace',title:'Fictional QA actual supplier product',category:'Battery cells',location:'Test City',organisation:'Local QA only',summary:'Test fixture for reference replacement; not a live offer.',body:'Testing only.',meta:{reference_id:reference[0].id,image_url:'https://example.test/product.jpg'},status:'draft',demo:false,verified:false};
assert.equal((await call('/admin/records','POST',actual,other))[0],403);
assert.equal((await call('/admin/records','POST',{...actual,meta:{reference_id:'FE-MP-099'}},owner))[0],422);
assert.equal((await call('/admin/records','POST',{...actual,meta:{image_url:'http://example.test/product.jpg'}},owner))[0],422);
const [status,created]=await call('/admin/records','POST',actual,owner);assert.equal(status,201);
assert.deepEqual((await call('/marketplace-reference-visibility'))[1].replaced,[]);
assert.equal((await call('/admin/records/'+created.id,'PATCH',{status:'published',verified:false},owner))[0],200);
assert.deepEqual((await call('/marketplace-reference-visibility'))[1].replaced,[reference[0].id]);
const live=(await call('/catalog/marketplace'))[1].items;
assert.equal(live.length,1);
const visible=mergeCatalogue(reference.filter(p=>p.id!==reference[0].id),live,reference);
assert.equal(visible.length,60);
assert.equal(visible[0].kind,'published');
assert.equal(visible[0].id,created.id);
assert.equal(visible.filter(x=>x.group==='Battery cells').length,6);
const independent={...live[0],id:'independent-listing',title:'Li-ion Battery',category:'Lithium-ion batteries',meta:{},status:'published'};
const all=mergeCatalogue(reference,[independent],reference);
assert.equal(all.length,61);assert.equal(all[0].id,independent.id);
assert.equal(publishedGroup(independent,reference),'Lithium UPS & battery packs');
assert.equal(mergeCatalogue(reference,[independent],reference,'Lithium UPS & battery packs').length,7);
assert.equal(mergeCatalogue(reference,[{...independent,status:'draft'}],reference).length,60);
assert.equal(mergeCatalogue(reference,[independent],reference,'','title').map(x=>x.title).join('|'),[...all].sort((a,b)=>a.title.localeCompare(b.title)).map(x=>x.title).join('|'));

assert.equal((await call('/admin/records/'+created.id,'PATCH',{status:'draft',verified:false},owner))[0],200);
assert.deepEqual((await call('/marketplace-reference-visibility'))[1].replaced,[]);
const request={id:crypto.randomUUID(),intent:'buy',name:'Fictional QA buyer',company:'',city:'Test City',product:reference[0].title,details:'Delivery preference: PIN 572101\nPlease confirm financing / EMI eligibility, tenure, annual interest, down payment and all fees.',catalogue_id:reference[0].id,quantity:'5 cells',email:'buyer@example.test',phone:'',consent:true};
assert.equal((await call('/marketplace-intakes','POST',{...request,catalogue_id:'FE-MP-001'}))[0],422);
assert.equal((await call('/marketplace-intakes','POST',{...request,quantity:''}))[0],422);
assert.equal((await call('/marketplace-intakes','POST',{...request,product:'Wrong product from browser'}))[0],201);

const quoteModel=reference.find(p=>p.priceMin===null);const quoteRequest={...request,id:crypto.randomUUID(),catalogue_id:quoteModel.id,quantity:'2 units',product:'Forged title'};
assert.equal((await call('/marketplace-intakes','POST',quoteRequest))[0],201);
assert.equal(publishedGroup({...independent,category:'Sodium-ion cells'},reference),'Sodium-ion batteries');
assert.equal(publishedGroup({...independent,category:'BESS fire detection'},reference),'BESS detection & safety');
assert.equal(publishedGroup({...independent,category:'Industrial PCS'},reference),'Industrial PCS');
const queue=(await call('/admin/marketplace-intakes','GET',null,owner))[1].items;
assert(queue.some(r=>r.product===quoteModel.title&&r.details.includes(quoteModel.id)&&r.details.includes('Price on request')&&r.details.includes(quoteModel.sourceUrl)&&!r.details.includes('INR null')&&r.details.includes('2 units')));
assert(queue.some(r=>r.product===reference[0].title&&r.details.includes(reference[0].id)&&r.details.includes('5 cells')&&r.details.includes('PIN 572101')&&r.details.includes('financing / EMI eligibility')&&r.details.includes(reference[0].priceUrl)&&r.details.includes('Not a confirmed quote or stock')&&!r.requested_listing_id));
assert.equal((await call('/catalog/marketplace'))[1].items.length,0);
console.log('Reference catalogue validated: 60 unique source-linked products: 30 with INR evidence, 30 quotation-only, 13 groups, server-bound model and quantity, real-listing replacement and restoration, owner authorization, guest buying enquiry, no fake production records.');
