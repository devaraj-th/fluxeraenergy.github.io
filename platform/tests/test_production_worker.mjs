import assert from 'node:assert/strict';import fs from 'node:fs';import {DatabaseSync} from 'node:sqlite';import {apiHandler,mcpHandler} from '../worker/index.mjs';
const sql=new DatabaseSync(':memory:');sql.exec(fs.readFileSync(new URL('../backend/schema.sql',import.meta.url),'utf8'));sql.exec(fs.readFileSync(new URL('../drizzle/0001_site_identity.sql',import.meta.url),'utf8').replaceAll('--> statement-breakpoint',''));const db={prepare(q){return{bind(...args){return{first:async()=>sql.prepare(q).get(...args)||null,all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>sql.prepare(q).run(...args)}}}},batch:async stmts=>{for(const s of stmts)await s.run()}};
const env={DB:db,OWNER_EMAIL:'founder@example.test',FLUXERA_DEMO:'0'};
async function call(path,method='GET',data,identity){let headers={'Content-Type':'application/json'};if(identity){headers['oai-authenticated-user-id']=identity.id;headers['oai-authenticated-user-email']=identity.email;}const r=await apiHandler(new Request('https://fluxeraenergy.com/api'+path,{method,headers,body:data?JSON.stringify(data):undefined}),env);return [r.status,await r.json()];}
await apiHandler(new Request('https://preview.test/api/health'),{DB:db,FLUXERA_DEMO:'1'});assert(sql.prepare("SELECT id FROM users WHERE id='demo-admin'").get());assert(sql.prepare('SELECT count(*) as n FROM records WHERE demo=1').get().n>0);assert.equal((await call('/health'))[1].demo,false);assert.equal(sql.prepare("SELECT count(*) as n FROM records WHERE demo=1 AND status='published'").get().n,0);assert.equal((await call('/catalog/tenders'))[1].items.length,0);assert((await call('/catalog/research'))[1].items.every(r=>!r.demo));assert((await call('/catalog/research'))[1].items.length>=2);assert.equal((await call('/session'))[1].authMode,'chatgpt');assert.equal((await call('/login','POST',{email:'admin@fluxera.test',password:'FluxeraTest!2026'}))[0],403);assert.equal((await call('/register','POST',{name:'X',email:'x@example.com',password:'x',role:'admin'}))[0],403);assert.equal((await call('/admin'))[0],401);
let buyer={id:'stable-buyer',email:'buyer@example.test'},owner={id:'stable-owner',email:'founder@example.test'};assert.equal((await call('/session','GET',null,buyer))[1].user.role,'buyer');assert.equal((await call('/admin','GET',null,buyer))[0],403);assert.equal((await call('/profile','POST',{role:'supplier'},buyer))[1].user.role,'supplier');assert.equal((await call('/session','GET',null,buyer))[1].user.role,'supplier');const row={kind:'marketplace',title:'Test only listing',category:'PCS',location:'India',organisation:'Test',summary:'Production authorization test',body:'Test only',meta:{}};const [status,submission]=await call('/submissions','POST',row,buyer);assert.equal(status,201);assert.equal((await call('/catalog/marketplace'))[1].items.length,0);assert.equal((await call('/session','GET',null,owner))[1].user.role,'admin');assert.equal((await call('/admin','GET',null,owner))[0],200);assert.equal((await call('/admin/records/'+submission.id,'PATCH',{status:'published',verified:true},owner))[0],200);assert.equal((await call('/catalog/marketplace'))[1].items[0].demo,false);assert.equal((await call('/catalog/marketplace'))[1].items[0].verified,true);assert.equal(sql.prepare("SELECT role FROM users WHERE id='demo-admin'").get().role,'buyer');assert(!(await call('/admin','GET',null,owner))[1].users.some(u=>u.id==='demo-admin'));assert(!(await call('/admin','GET',null,owner))[1].records.some(r=>r.demo));console.log('Production Worker: no demo listings or admin, verified identity auth, owner permissions, supplier onboarding, publication and access checks passed.');

const survey={role:'Developer / IPP',sector:'Battery energy storage',interest:'Pre-bid & bid evaluation',challenge:'Example QA response',source:'home',consent:false,name:'',company:'',email:''};
assert.equal((await call('/survey','POST',survey))[0],201);
assert.equal((await call('/survey','POST',{...survey,email:'qa@example.test'}))[0],422);
assert.equal((await call('/survey','POST',{...survey,role:'invalid'}))[0],422);
assert.equal((await call('/survey','POST',{...survey,consent:true,email:'invalid'}))[0],422);
assert.equal((await call('/survey','POST',{...survey,consent:true,name:'QA contact',company:'QA Company',email:'qa@example.test'}))[0],201);
assert.equal((await call('/survey'))[0],404);
assert.equal((await call('/admin'))[0],401);
assert.equal((await call('/admin','GET',null,buyer))[0],403);
const surveys=(await call('/admin','GET',null,owner))[1].surveys;
assert.equal(surveys.length,2);assert(surveys.some(x=>x.consent===0&&x.email===''));assert(surveys.some(x=>x.consent===1&&x.email==='qa@example.test'));
console.log('Anonymous survey, consent validation, private contact details and administrator access passed.');
async function mcp(method,params,identity){
 const headers={'Content-Type':'application/json'};if(identity){headers['oai-authenticated-user-id']=identity.id;headers['oai-authenticated-user-email']=identity.email;}
 const response=await mcpHandler(new Request('https://fluxeraenergy.com/mcp',{method:'POST',headers,body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})}),env);
 return (await response.json()).result;
}
assert.deepEqual((await mcp('server/discover',{})).supportedVersions,['2026-07-28']);
assert.equal((await mcp('tools/list',{})).tools.length,2);
const list={name:'list_editorial_content',arguments:{kind:'research'}};
assert.equal((await mcp('tools/call',list)).isError,true);
assert.equal((await mcp('tools/call',list,buyer)).isError,true);
assert(JSON.parse((await mcp('tools/call',list,owner)).content[0].text).items.length>=2);
const article={name:'publish_editorial_record',arguments:{kind:'research',idempotency_key:'local-test-article',title:'Editorial test',category:'Procurement',location:'India',organisation:'Fluxera',summary:'Local only editorial authorization test.',body:'This is a test article used exclusively in the local in-memory test database and will never be published.',source:'https://example.test/guidance'}};
assert.equal((await mcp('tools/call',article,buyer)).isError,true);
assert.equal((await mcp('tools/call',article)).isError,true);
const editorialSaved=JSON.parse((await mcp('tools/call',article,owner)).content[0].text);assert.equal(editorialSaved.status,'published');assert.equal(editorialSaved.already_exists,false);
assert.equal(JSON.parse((await mcp('tools/call',article,owner)).content[0].text).already_exists,true);
assert((await call('/catalog/research'))[1].items.some(r=>r.id===editorialSaved.id));
assert.equal((await mcp('tools/call',{...article,arguments:{...article.arguments,kind:'marketplace'}},owner)).isError,true);
assert.equal((await mcp('tools/call',{...article,arguments:{...article.arguments,source:'http://example.test'}},owner)).isError,true);
assert.equal((await mcp('tools/call',{...article,arguments:{...article.arguments,kind:'tenders'}},owner)).isError,true);
assert.equal((await mcp('tools/call',{...article,arguments:{...article.arguments,kind:'tenders',metadata:{reference:'LOCAL-TEST',deadline:'2000-01-01'}}},owner)).isError,true);
console.log('Editorial MCP: authentication, scope, source validation, persisted publication and retry deduplication passed.');
