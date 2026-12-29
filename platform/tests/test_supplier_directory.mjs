import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {publicPageHandler} from '../worker/index.mjs';
import {buildSupplierDirectory,referenceProductPath} from '../data/supplier-directory.mjs';
const products=JSON.parse(fs.readFileSync('data/reference-products.json'));
const brands=buildSupplierDirectory(products);
assert.equal(brands.length,28);assert.equal(brands.flatMap(b=>b.products).length,60);assert.equal(new Set(brands.flatMap(b=>b.groups)).size,13);
assert(brands.every(b=>b.relationship==='reference-only'&&b.products.every(p=>p.sourceUrl.startsWith('https://'))));
assert.equal(buildSupplierDirectory(products,[products[0].id]).flatMap(b=>b.products).length,59);
const sql=new DatabaseSync(':memory:');for(const f of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sql.exec(fs.readFileSync('drizzle/'+f,'utf8'));
function stmt(q,args=[]){return {bind:(...a)=>stmt(q,a),first:async()=>sql.prepare(q).get(...args)||null,all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>sql.prepare(q).run(...args)};}
const env={DB:{prepare:stmt,batch:async ss=>Promise.all(ss.map(s=>s.run()))},FLUXERA_MEMBERSHIPS:'1'};
const page=async(p,method='GET',origin='https://fluxeraenergy.com')=>publicPageHandler(new Request(origin+p,{method}),env);
for(const p of products){const res=await page(referenceProductPath(p.id));assert.equal(res.status,200,p.id);assert.equal(res.headers.get('x-robots-tag'),'index, follow');const html=await res.text();assert(html.includes(p.id));assert(html.includes('Request quotation'));assert(html.includes('Source-linked product reference'));assert(html.includes('not independently verified'));assert(html.includes('rel="canonical"'));assert(!html.includes('"@type":"Offer"'));}
const sitemap=await (await page('/sitemap.xml')).text();for(const p of products)assert(sitemap.includes(referenceProductPath(p.id)));
assert.equal((await page('/marketplace/product/FE-SKU-999/')).status,404);
assert.equal((await page(referenceProductPath(products[0].id).slice(0,-1))).status,301);
assert.equal((await page(referenceProductPath(products[0].id),'HEAD')).status,200);
assert.equal((await page(referenceProductPath(products[0].id),'GET','https://preview.example.test')).headers.get('x-robots-tag'),'noindex, follow');
console.log('Supplier directory and 60 indexable reference pages verified, without simulated availability or offer markup.');
