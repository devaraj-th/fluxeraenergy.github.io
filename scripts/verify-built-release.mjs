import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {scriptHashes,previousArchiveChunks} from './asset-compat.mjs';
import worker from '../dist/server/index.js';
const env={FLUXERA_DEMO:'0',FLUXERA_MEMBERSHIPS:'1'};
const request=(p,method='GET')=>worker.fetch(new Request('https://fluxeraenergy.com'+p,{method}),env,{waitUntil:()=>{}});
const pages=fs.readdirSync('out',{recursive:true}).filter(x=>x.endsWith('index.html'));
const deps=new Set();let inline=0;
for(const file of pages){
 const route='/'+file.replace(/index\.html$/,'');
 const r=await request(route);assert.equal(r.status,200,route);
 const html=await r.text();const csp=r.headers.get('content-security-policy');assert(csp,route);
 const scripts=csp.split(';').find(x=>x.trim().startsWith('script-src '));assert(scripts&&!scripts.includes('unsafe-inline'),route);
 const hashes=scriptHashes(html).split(' ').filter(Boolean);for(const hash of hashes){assert(scripts.includes(hash),route);inline++}
 assert.equal(r.headers.get('X-Fluxera-Internal-Script-Hashes'),null,route);
 assert.equal((await request(route,'HEAD')).status,200,route);
 assert.equal(r.headers.get('x-content-type-options'),'nosniff');
 if(/^\/(admin|workspace|orders|search|project-intelligence)\//.test(route))assert.match(r.headers.get('x-robots-tag'),/noindex/,route);
 for(const m of html.matchAll(/(?:src|href)="(\/_next\/static\/[^"#?]+\.(?:js|css))(?:\?[^"]*)?"/g))deps.add(m[1]);
}
assert(pages.length>=20);
for(const dep of deps){const r=await request(dep);assert.equal(r.status,200,dep);assert.match(r.headers.get('cache-control'),/immutable/);assert((await r.arrayBuffer()).byteLength>0,dep)}
let compat=0;for(const archive of JSON.parse(process.env.FLUXERA_PREVIOUS_RELEASES||'[]'))for(const [url,value] of Object.entries(previousArchiveChunks(archive))){const r=await request(url);assert.equal(r.status,200,url);assert.deepEqual(Buffer.from(await r.arrayBuffer()),Buffer.from(value[1],'base64'),url);compat++}
assert.equal((await request('/not-a-real-fluxera-page/')).status,404);
assert.equal((await request('/private/FE-TI-2026-001.pdf')).status,404);
assert.equal((await request('/private/FE-TI-2026-002.pdf')).status,404);
console.log(JSON.stringify({scope:'actual bundled worker; no production requests',staticRoutes:pages.length,staticDependencyAssets:deps.size,inlineScriptHashes:inline,previousChunkChecks:compat,failures:0}));

// Public experience regression checks on actual generated HTML, not mock components.
const home=await (await request('/')).text();
const nav=home.match(/<nav[^>]*id="primary-navigation"[^>]*>([\s\S]*?)<\/nav>/)?.[1]||'';
assert.equal((nav.match(/<a\s/g)||[]).length,6,'exactly six primary links');
for(const route of ['/','/marketplace/','/intelligence/','/tools/','/recycling/','/companies/'])assert(nav.includes('href="'+route+'"'),route);
assert(home.includes('Your gateway to the energy ecosystem.'));
assert(home.includes('href="/business/"')&&home.includes('href="/home-energy/"'));
assert(!home.includes('id="newsletter-email"'),'newsletter subscription not advertised on home');
for(const route of ['/business/','/home-energy/','/intelligence/']){
 const r=await request(route);assert.equal(r.status,200,route);
 const html=await r.text();assert(html.includes('rel="canonical" href="https://fluxeraenergy.com'+route+'"'),route+' canonical');
 assert.equal((html.match(/<h1(?:\s|>)/g)||[]).length,1,route+' H1');
}
for(const route of ['/tenders/','/news/','/research/','/marketplace/','/recycling/','/companies/','/about/','/privacy/','/search/','/workspace/','/solutions/','/tender-monitor/','/bess-calculator/','/tools/','/bess-financial-calculator/','/battery-life-cycle/','/tender-eligibility/','/prebid-review/','/bid-evaluation/','/battery-pack-calculator/','/recycling-value-calculator/','/orders/','/admin/','/membership/','/solar-protection/','/resources/','/decision-center/','/project-intelligence/'])assert.equal((await request(route)).status,200,route);
console.log('Discovery redesign: six primary routes, both audience journeys, no homepage email delivery claim, 26 previous routes and new canonical metadata passed.');
const media=JSON.parse(fs.readFileSync('data/product-media.json','utf8'));
const localPhotos=[...new Set(Object.values(media).filter(x=>x.asset.startsWith('/catalogue-media/')).map(x=>x.asset))];
for(const p of localPhotos){const r=await request(p);assert.equal(r.status,200,p);assert.match(r.headers.get('content-type'),/^image\//,p);assert.deepEqual(Buffer.from(await r.arrayBuffer()),fs.readFileSync('public'+p),p);}
console.log('Marketplace media: '+localPhotos.length+' distinct local model/family assets served and byte-verified.');

// Execute the actual bundled Worker against an isolated database, not live customers.
const {DatabaseSync}=await import('node:sqlite');
const trackerDB=new DatabaseSync(':memory:');for(const f of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())trackerDB.exec(fs.readFileSync('drizzle/'+f,'utf8'));
function fixtureStmt(q,args=[]){return {bind:(...a)=>fixtureStmt(q,a),first:async()=>trackerDB.prepare(q).get(...args)||null,all:async()=>({results:trackerDB.prepare(q).all(...args)}),run:async()=>trackerDB.prepare(q).run(...args)};}
const trackerEnv={...env,DB:{prepare:fixtureStmt,batch:async ss=>{for(const s of ss)await s.run()}}};
const trackerReq=(p,method='GET')=>worker.fetch(new Request('https://fluxeraenergy.com'+p,{method}),trackerEnv,{waitUntil:()=>{}});
const tracker=await trackerReq('/opportunity-tracker/');
assert.equal(tracker.status,200);assert.equal(tracker.headers.get('x-robots-tag'),'index, follow');
const trackerHTML=await tracker.text();assert(trackerHTML.includes('India Battery &amp; BESS Opportunity Tracker'));assert(trackerHTML.includes('/marketplace/product/FE-SKU-'));assert(trackerHTML.includes('Download tender watch CSV'));
const archiveCSV=await trackerReq('/opportunity-tracker/tenders.csv');assert.equal(archiveCSV.status,200);assert(archiveCSV.headers.get('content-type').includes('text/csv'));
assert((await (await trackerReq('/sitemap.xml')).text()).includes('https://fluxeraenergy.com/opportunity-tracker/'));
assert(home.includes('href="/opportunity-tracker/"'));
console.log('Bundled opportunity tracker: canonical public page, CSV, catalogue, homepage link and sitemap verified.');

const solar=await (await request('/solar-protection/')).text();
assert(solar.includes('Fluxera Solar Protection')&&solar.includes('2,999'));
const member=await (await request('/membership/')).text();
for(const value of ['29,999','59,999','79,999','Platinum'])assert(member.includes(value),value);
assert(!member.includes('>Silver<')&&!member.includes('Annual · 2 months free'));
console.log('Solar Protection public entry and three annual membership price checks passed.');
