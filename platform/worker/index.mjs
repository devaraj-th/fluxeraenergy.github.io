// Hosted Cloudflare D1 application. Demo mode is an explicit isolated test-only setting.
import demoRecords from '../data/demo.json' with {type:'json'};
import launchRecords from '../data/launch.json' with {type:'json'};
const KINDS=['tenders','news','research','marketplace','recycling','companies'];
const roles=['buyer','supplier','company_admin','editor','admin'];
const statuses=['pending','draft','published','rejected'];
const textEncoder=new TextEncoder();
const seededModes=new Set();
const throttles=new Map();
const uid=()=>crypto.randomUUID(),now=()=>new Date().toISOString();
const hex=a=>Array.from(new Uint8Array(a),v=>v.toString(16).padStart(2,'0')).join('');
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const digest=async s=>hex(await crypto.subtle.digest('SHA-256',textEncoder.encode(s)));
async function passwordHash(password,salt=random().slice(0,32)){const key=await crypto.subtle.importKey('raw',textEncoder.encode(password),'PBKDF2',false,['deriveBits']);return salt+':'+hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:textEncoder.encode(salt),iterations:100000,hash:'SHA-256'},key,256));}
function equal(a,b){if(a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;}
class HttpError extends Error{constructor(status,message){super(message);this.status=status}}
const fail=(s,m)=>{throw new HttpError(s,m)};
const str=(o,k,min=0,max=3000)=>{const v=o[k];if(typeof v!=='string'||v.trim().length<min||v.length>max)fail(422,'Invalid '+k+'.');return v.trim()};
const email=v=>{if(typeof v!=='string'||v.length>254||!/^\S+@\S+\.\S+$/.test(v.trim()))fail(422,'Enter a valid email address.');return v.trim().toLowerCase()};
const one=(db,sql,...args)=>db.prepare(sql).bind(...args).first();
const many=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results;
const run=(db,sql,...args)=>db.prepare(sql).bind(...args).run();
const pub=u=>({id:u.id,name:u.name,email:u.email,role:u.role,...(u.auth?{auth:u.auth}:{})});
const demoMode=env=>env.FLUXERA_DEMO==='1';
const record=r=>({...r,meta:JSON.parse(r.meta),demo:!!r.demo,verified:!!r.verified});
const cookie=req=>req.headers.get('cookie')?.match(/(?:^|;\s*)fluxera_session=([^;]+)/)?.[1]||'';
const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin',...headers}});
async function audit(db,actor,action,target=null){await run(db,'INSERT INTO audit VALUES (?,?,?,?,?)',uid(),actor,action,target,now());}
// Sites dispatch verifies identity and supplies these headers; never accept browser-provided identity as a local auth mechanism.
async function siteUser(db,req,env){
 const sid=req.headers.get('oai-authenticated-user-id'), mail=req.headers.get('oai-authenticated-user-email');
 if(!sid||!mail)return null;
 const e=email(mail);if(e==='admin@fluxera.test')fail(403,'Test administrator is disabled.');const owner=!!env.OWNER_EMAIL&&e===env.OWNER_EMAIL.trim().toLowerCase();
 const subject=await digest(sid),id='siwc-'+subject;
 let u=await one(db,'SELECT u.* FROM users u JOIN site_identities i ON i.user_id=u.id WHERE i.subject=?',subject);
 if(!u){
  const conflict=await one(db,'SELECT id FROM users WHERE email=?',e);
  if(conflict){
   if(await one(db,'SELECT subject FROM site_identities WHERE user_id=?',conflict.id))fail(409,'This email is already linked to another account. Contact Fluxera.');
   await db.batch([db.prepare('DELETE FROM sessions WHERE user_id=?').bind(conflict.id),db.prepare('UPDATE users SET password=?,role=? WHERE id=?').bind('sso-only',owner?'admin':'buyer',conflict.id),db.prepare('INSERT INTO site_identities VALUES (?,?) ON CONFLICT DO NOTHING').bind(subject,conflict.id)]);
  }else{
   let name=req.headers.get('oai-authenticated-user-full-name')||e.split('@')[0];if(req.headers.get('oai-authenticated-user-full-name-encoding')==='percent-encoded-utf-8'){try{name=decodeURIComponent(name)}catch{}}
   await db.batch([db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING').bind(id,name.slice(0,100),e,'sso-only',owner?'admin':'buyer',now()),db.prepare('INSERT INTO site_identities VALUES (?,?) ON CONFLICT DO NOTHING').bind(subject,id)]);
  }
  u=await one(db,'SELECT u.* FROM users u JOIN site_identities i ON i.user_id=u.id WHERE i.subject=?',subject);
 }
 if(!u)fail(409,'Account could not be provisioned. Contact Fluxera.');
 if(owner&&u.role!=='admin'){await run(db,"UPDATE users SET role='admin' WHERE id=?",u.id);u.role='admin';}
 return {...u,auth:'chatgpt'};
}
async function current(db,req,env,allowed){let u;if(!demoMode(env)){u=await siteUser(db,req,env);}else{const token=cookie(req);u=token&&await one(db,'SELECT u.* FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token=? AND s.expires>?',await digest(token),Math.floor(Date.now()/1000));}if(!u)fail(401,'Sign in to continue.');if(allowed&&!allowed.includes(u.role))fail(403,'You do not have permission for this action.');return u;}
async function loginSession(db,u,status=200){const token=random();await run(db,'DELETE FROM sessions WHERE expires<=?',Math.floor(Date.now()/1000));await run(db,'INSERT INTO sessions VALUES (?,?,?)',await digest(token),u.id,Math.floor(Date.now()/1000)+604800);return json({user:pub(u)},status,{'Set-Cookie':`fluxera_session=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800`});}
function insertStatement(db,r,owner,status,demo,verified){const t=now();return db.prepare('INSERT INTO records VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING').bind(r.id||uid(),r.kind,r.title,r.category,r.location,r.organisation,r.summary,r.body,JSON.stringify(r.meta||{}),status,+demo,owner,+verified,t,t);}
async function seed(db,env){const mode=demoMode(env)?'demo':'production';if(seededModes.has(mode))return;
 if(mode==='demo'){const already=await one(db,'SELECT id FROM users WHERE id=?','demo-admin');if(!already){const hash=await passwordHash('FluxeraTest!2026');await db.batch([...demoRecords.map(r=>insertStatement(db,r,null,'published',true,false)),db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING').bind('demo-admin','Fluxera Test Admin','admin@fluxera.test',hash,'admin',now())]);}}
 else{
  // Narrow, reversible production cutover: archive specifically flagged demo records and disable only the known fixture administrator.
  // No real user records, ordinary administrators, or unclassified data are deleted or changed.
  if(!await one(db,'SELECT value FROM release_state WHERE key=?','production-cutover-v1')){
   await db.batch([db.prepare("UPDATE records SET status='rejected' WHERE demo=1 AND status='published'").bind(),db.prepare("UPDATE users SET role='buyer', password='disabled-demo' WHERE id=? AND email=?").bind('demo-admin','admin@fluxera.test'),db.prepare("UPDATE sessions SET expires=0 WHERE user_id=?").bind('demo-admin'),...launchRecords.map(r=>insertStatement(db,r,null,'published',false,true)),db.prepare('INSERT INTO release_state VALUES (?,?) ON CONFLICT DO NOTHING').bind('production-cutover-v1',now())]);
  }
 }

 seededModes.add(mode);}
function validated(o,admin=false,demo=false){const r={kind:str(o,'kind',1,30),title:str(o,'title',3,180),category:str(o,'category',1,100),location:str(o,'location',0,100),organisation:str(o,'organisation',0,180),summary:str(o,'summary',10,500),body:str(o,'body',0,15000),meta:o.meta||{},status:admin?str(o,'status',1,20):'pending',demo:demo&&(admin?!!o.demo:true),verified:admin&&!!o.verified&&!(demo&&o.demo)};if(!KINDS.includes(r.kind)||!statuses.includes(r.status)||typeof r.meta!=='object'||Array.isArray(r.meta)||Object.keys(r.meta).length>30||Object.entries(r.meta).some(([k,v])=>k.length>50||typeof v!=='string'||v.length>2000))fail(422,'Invalid listing details.');if(r.status==='published'&&!r.demo&&['tenders','news'].includes(r.kind)&&!r.meta.source?.startsWith('https://'))fail(422,'A secure original source URL is required for publishing news and tenders.');return r;}
function where(kind,url,env){const clauses=["status='published'",...(demoMode(env)?[]:["demo=0"])],args=[];if(kind){clauses.push('kind=?');args.push(kind)}let q=url.searchParams.get('q');if(q){clauses.push("LOWER(title || ' ' || summary || ' ' || category || ' ' || organisation || ' ' || location) LIKE ?");args.push('%'+q.toLowerCase().slice(0,120)+'%')}for(const k of ['category','location']){const v=url.searchParams.get(k);if(v){clauses.push(k+'=?');args.push(v)}}return [clauses.join(' AND '),args];}
async function handle(req,env){const db=env.DB,url=new URL(req.url),p=url.pathname.replace(/^\/api/,'').replace(/\/$/,'')||'/',method=req.method;await seed(db,env);
 if(!['GET','HEAD','OPTIONS'].includes(method)){const origin=req.headers.get('origin');if(origin&&origin!==url.origin)fail(403,'Cross-origin request rejected.');}
 if(!demoMode(env)&&!['GET','HEAD','OPTIONS'].includes(method)){const window=Math.floor(Date.now()/60000),bucket=await digest((req.headers.get('cf-connecting-ip')||'shared')+':'+(['/newsletter','/survey'].includes(p)?p:'mutation')+':'+window);await run(db,'INSERT INTO rate_limits VALUES (?,?,1) ON CONFLICT(bucket) DO UPDATE SET count=count+1',bucket,window);const count=await one(db,'SELECT count FROM rate_limits WHERE bucket=?',bucket);if(count.count>(['/newsletter','/survey'].includes(p)?10:60))fail(429,'Too many requests; wait a minute.');await run(db,'DELETE FROM rate_limits WHERE window<?',window-60);}
 let body={};if(['POST','PUT','PATCH'].includes(method)&&req.headers.get('content-type')?.includes('application/json')){try{const raw=await req.text();if(raw.length>80000)fail(413,'Request too large.');body=JSON.parse(raw);if(!body||typeof body!=='object'||Array.isArray(body))fail(422,'Invalid request.');}catch(e){if(e instanceof HttpError)throw e;fail(422,'Invalid request JSON.');}}
 if(method==='POST'&&['/login','/register','/newsletter','/survey'].includes(p)){const k=(req.headers.get('cf-connecting-ip')||'local')+p,t=Date.now();let q=(throttles.get(k)||[]).filter(x=>t-x<60000);if(q.length>=20)fail(429,'Too many requests; wait one minute.');throttles.set(k,[...q,t]);if(throttles.size>5000)throttles.clear();}
 if(p==='/health'&&method==='GET')return json({ok:true,demo:demoMode(env),database:'D1'});
 if(p==='/session'&&method==='GET'){try{return json({user:pub(await current(db,req,env)),demo:demoMode(env),authMode:demoMode(env)?'password':'chatgpt'})}catch(e){if(e.status===401)return json({user:null,demo:demoMode(env),authMode:demoMode(env)?'password':'chatgpt'});throw e}}
 if(p==='/register'&&method==='POST'){if(!demoMode(env))fail(403,'Use Sign in with ChatGPT to create an account.');let e=email(body.email),name=str(body,'name',2,100),password=str(body,'password',8,128),role=body.role||'buyer';if(!['supplier','buyer'].includes(role))fail(422,'Invalid role.');if(await one(db,'SELECT id FROM users WHERE email=?',e))fail(409,'An account with that email already exists.');let u={id:uid(),name,email:e,role};await run(db,'INSERT INTO users VALUES (?,?,?,?,?,?)',u.id,name,e,await passwordHash(password),role,now());await audit(db,u.id,'register',u.id);return loginSession(db,u,201);}
 if(p==='/login'&&method==='POST'){if(!demoMode(env))fail(403,'Use Sign in with ChatGPT.');const password=str(body,'password',1,128),u=await one(db,'SELECT * FROM users WHERE email=?',email(body.email));if(!u||!equal(await passwordHash(password,u.password.split(':')[0]),u.password))fail(401,'Incorrect email or password.');return loginSession(db,u);}
 if(p==='/profile'&&method==='POST'&&!demoMode(env)){const u=await current(db,req,env);if(!['buyer','supplier'].includes(u.role)||!['buyer','supplier'].includes(body.role))fail(403,'Role change not permitted.');await run(db,'UPDATE users SET role=? WHERE id=?',body.role,u.id);await audit(db,u.id,'profile:'+body.role,u.id);return json({user:pub({...u,role:body.role})});}
 if(p==='/logout'&&method==='POST'){await run(db,'DELETE FROM sessions WHERE token=?',await digest(cookie(req)));return json({ok:true},200,{'Set-Cookie':'fluxera_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0'});}
 if(p==='/search'&&method==='GET'){const [w,args]=where(null,url,env);return json({items:(await many(db,`SELECT * FROM records WHERE ${w} ORDER BY kind,title LIMIT 200`,...args)).map(record)});}
 const match=p.match(/^\/catalog\/([^/]+)(?:\/([^/]+))?$/);if(match&&method==='GET'){const [,kind,id]=match;if(!KINDS.includes(kind))fail(404,'Module not found.');if(id){const r=await one(db,"SELECT * FROM records WHERE kind=? AND id=? AND status='published' AND (demo=0 OR ?=1)",kind,id,+demoMode(env));if(!r)fail(404,'Listing not found.');return json(record(r));}const [w,args]=where(kind,url,env),order=url.searchParams.get('sort')==='title'?'title ASC':'updated_at DESC,title ASC',items=(await many(db,`SELECT * FROM records WHERE ${w} ORDER BY ${order} LIMIT 250`,...args)).map(record),f=await many(db,"SELECT DISTINCT category,location FROM records WHERE kind=? AND status='published' AND (demo=0 OR ?=1)",kind,+demoMode(env));return json({items,categories:[...new Set(f.map(r=>r.category))].sort(),locations:[...new Set(f.map(r=>r.location))].sort()});}
 if(p==='/workspace'&&method==='GET'){const {id}=await current(db,req,env);const [saved,alerts,enquiries,submissions]=await Promise.all([many(db,"SELECT r.* FROM records r JOIN saved s ON s.record_id=r.id WHERE s.user_id=? AND r.status='published' AND (r.demo=0 OR ?=1)",id,+demoMode(env)),many(db,'SELECT * FROM alerts WHERE user_id=? ORDER BY created_at DESC',id),many(db,'SELECT e.*,r.title AS listing FROM enquiries e LEFT JOIN records r ON r.id=e.record_id WHERE e.user_id=? OR r.owner_id=? ORDER BY e.created_at DESC',id,id),many(db,"SELECT * FROM records WHERE owner_id=? AND (demo=0 OR ?=1) ORDER BY updated_at DESC",id,+demoMode(env))]);return json({saved:saved.map(record),alerts,enquiries,submissions:submissions.map(record)});}
 if(p==='/saved'&&method==='POST'){const {id}=await current(db,req,env),rid=str(body,'record_id',1,100);if(!await one(db,"SELECT id FROM records WHERE id=? AND status='published' AND (demo=0 OR ?=1)",rid,+demoMode(env)))fail(404,'Listing not found.');const exists=await one(db,'SELECT record_id FROM saved WHERE user_id=? AND record_id=?',id,rid);if(exists)await run(db,'DELETE FROM saved WHERE user_id=? AND record_id=?',id,rid);else await run(db,'INSERT INTO saved VALUES (?,?) ON CONFLICT DO NOTHING',id,rid);return json({saved:!exists});}
 if(p==='/alerts'&&method==='POST'){const {id}=await current(db,req,env);await run(db,'INSERT INTO alerts VALUES (?,?,?,?) ON CONFLICT DO NOTHING',uid(),id,str(body,'category',1,100),now());return json({ok:true});}
 if(p.startsWith('/alerts/')&&method==='DELETE'){const {id}=await current(db,req,env);await run(db,'DELETE FROM alerts WHERE id=? AND user_id=?',p.split('/').pop(),id);return json({ok:true});}
 if(p==='/enquiries'&&method==='POST'){const {id}=await current(db,req,env),rid=body.record_id||null;if(rid&&!await one(db,"SELECT id FROM records WHERE id=? AND status='published' AND (demo=0 OR ?=1)",rid,+demoMode(env)))fail(404,'Listing not found.');const n=uid();await run(db,'INSERT INTO enquiries VALUES (?,?,?,?,?,?,?)',n,id,rid,str(body,'subject',3,150),str(body,'message',10,3000),'new',now());await audit(db,id,'enquiry',n);return json({id:n},201);}
 if(p==='/survey'&&method==='POST'){
  const role=str(body,'role',1,80),sector=str(body,'sector',1,80),interest=str(body,'interest',1,100),challenge=str(body,'challenge',0,1000),source=str(body,'source',1,80);
  const choices={role:['Developer / IPP','EPC / system integrator','Supplier / manufacturer','Utility / grid operator','Investor / consultant','Researcher / student','Other'],sector:['Battery energy storage','Solar / wind / renewables','Power & utilities','Battery manufacturing / recycling','Energy services','Other'],interest:['Tender opportunities','Market news & research','Find suppliers / procurement','Battery recycling','List my company / products','Pre-bid & bid evaluation','Other']};
  if(!choices.role.includes(role)||!choices.sector.includes(sector)||!choices.interest.includes(interest)||!['home','tenders','news','research','marketplace','recycling','companies','search','workspace','about','privacy','admin'].includes(source)||typeof body.consent!=='boolean')fail(422,'Please select valid survey answers.');
  const name=str(body,'name',0,100),company=str(body,'company',0,180),mail=str(body,'email',0,254);
  if(!body.consent&&(name||company||mail))fail(422,'Contact details require your consent.');
  const contact=body.consent?email(mail):'';await run(db,'INSERT INTO visitor_surveys VALUES (?,?,?,?,?,?,?,?,?,?,?)',uid(),role,sector,interest,challenge,source,+body.consent,name,company,contact,now());return json({ok:true},201);
 }
 if(p==='/newsletter'&&method==='POST'){await run(db,'INSERT INTO newsletter VALUES (?,?) ON CONFLICT DO NOTHING',email(body.email),now());return json({ok:true});}
 if(p==='/submissions'&&method==='POST'){const u=await current(db,req,env,['supplier','company_admin','editor','admin']),r=validated(body,false,demoMode(env));if(['supplier','company_admin'].includes(u.role)&&!['marketplace','recycling','companies'].includes(r.kind))fail(403,'Suppliers can submit products, recycling services and companies.');if(u.role==='editor'&&!['news','research'].includes(r.kind))fail(403,'Editors can submit news and research.');r.id=uid();await insertStatement(db,r,u.id,'pending',demoMode(env),false).run();await audit(db,u.id,'submit',r.id);return json({id:r.id},201);}
 if(p==='/admin'&&method==='GET'){await current(db,req,env,['admin']);const [records,users,enquiries,newsletter,auditlog,surveys]=await Promise.all([many(db,"SELECT * FROM records WHERE demo=0 OR ?=1 ORDER BY updated_at DESC",+demoMode(env)),many(db,"SELECT id,name,email,role,created_at FROM users WHERE id<>'demo-admin' OR ?=1 ORDER BY created_at DESC",+demoMode(env)),many(db,'SELECT e.*,u.email,r.title AS listing FROM enquiries e JOIN users u ON u.id=e.user_id LEFT JOIN records r ON r.id=e.record_id ORDER BY e.created_at DESC'),many(db,'SELECT * FROM newsletter ORDER BY created_at DESC'),many(db,'SELECT * FROM audit ORDER BY created_at DESC LIMIT 50'),many(db,'SELECT * FROM visitor_surveys ORDER BY created_at DESC')]);return json({records:records.map(record),users,enquiries,newsletter,audit:auditlog,surveys});}
 if(p==='/admin/records'&&method==='POST'){const u=await current(db,req,env,['admin']),r=validated(body,true,demoMode(env));r.id=uid();await insertStatement(db,r,u.id,r.status,r.demo,r.verified).run();await audit(db,u.id,'create',r.id);return json({id:r.id},201);}
 const ar=p.match(/^\/admin\/records\/([^/]+)$/);if(ar&&['PATCH','PUT'].includes(method)){const u=await current(db,req,env,['admin']),id=ar[1],old=await one(db,'SELECT * FROM records WHERE id=?',id);if(!old||(!demoMode(env)&&old.demo))fail(404,'Listing not found.');const r=validated(method==='PUT'?body:{...record(old),status:body.status,verified:body.verified},true,demoMode(env));await run(db,'UPDATE records SET kind=?,title=?,category=?,location=?,organisation=?,summary=?,body=?,meta=?,status=?,demo=?,verified=?,updated_at=? WHERE id=?',r.kind,r.title,r.category,r.location,r.organisation,r.summary,r.body,JSON.stringify(r.meta),r.status,+r.demo,+r.verified,now(),id);await audit(db,u.id,method==='PUT'?'edit':'moderate:'+r.status,id);return json({ok:true});}
 const ur=p.match(/^\/admin\/users\/([^/]+)$/);if(ur&&method==='PATCH'){const u=await current(db,req,env,['admin']);if(u.id===ur[1]||(!demoMode(env)&&ur[1]==='demo-admin'))fail(400,'Cannot change this role.');if(!roles.includes(body.role))fail(422,'Invalid role.');if(!await one(db,'SELECT id FROM users WHERE id=?',ur[1]))fail(404,'User not found.');await run(db,'UPDATE users SET role=? WHERE id=?',body.role,ur[1]);await audit(db,u.id,'role:'+body.role,ur[1]);return json({ok:true});}
 const er=p.match(/^\/admin\/enquiries\/([^/]+)$/);if(er&&method==='PATCH'){const u=await current(db,req,env,['admin']);if(!['new','in_review','closed'].includes(body.status))fail(422,'Invalid status.');await run(db,'UPDATE enquiries SET status=? WHERE id=?',body.status,er[1]);await audit(db,u.id,'enquiry:'+body.status,er[1]);return json({ok:true});}
 fail(404,'API endpoint not found.');
}
export async function apiHandler(req,env){try{return await handle(req,env)}catch(e){if(!(e instanceof HttpError))console.error('Fluxera API error',e?.message);return json({detail:e instanceof HttpError?e.message:'The service encountered an error.'},e instanceof HttpError?e.status:500)}}

// Owner-authorized editorial automation. Hosted MCP verifies the caller before
// forwarding their identity. These tools never read private submissions or survey data.
const EDITORIAL_KINDS=['tenders','news','research'];
const editorialTools=[
 {name:'list_editorial_content',description:'List public Fluxera research, news and tenders for duplicate checks. Requires the verified Site owner.',inputSchema:{type:'object',properties:{kind:{type:'string',enum:EDITORIAL_KINDS},limit:{type:'integer',minimum:1,maximum:200}},additionalProperties:false}},
 {name:'publish_editorial_record',description:'Publish one source-verified original Fluxera article, news item, or active BESS tender with its analysis. Only the verified owner can publish. Reusing the same idempotency key returns the existing record rather than creating duplicates. Do not publish unverified information.',inputSchema:{type:'object',properties:{kind:{type:'string',enum:EDITORIAL_KINDS},idempotency_key:{type:'string',minLength:3,maxLength:200,description:'Stable unique key; for tenders use issuing entity and official tender reference.'},title:{type:'string',minLength:3,maxLength:180},category:{type:'string',minLength:1,maxLength:100},location:{type:'string',maxLength:100},organisation:{type:'string',maxLength:180},summary:{type:'string',minLength:10,maxLength:500},body:{type:'string',minLength:80,maxLength:15000,description:'Original plain-text analysis or article including exact source URLs and caveats.'},source:{type:'string',format:'uri',description:'Primary official HTTPS source URL.'},metadata:{type:'object',additionalProperties:{type:'string'},description:'Optional contextual fields. For tenders: reference and deadline (YYYY-MM-DD) are required.'}},required:['kind','idempotency_key','title','category','location','organisation','summary','body','source'],additionalProperties:false}}
];
function editorialSource(value){
 if(typeof value!=='string'||value.length>2000)fail(422,'An official HTTPS source URL is required.');
 let url;try{url=new URL(value)}catch{fail(422,'An official HTTPS source URL is required.')}
 if(url.protocol!=='https:'||!url.hostname.includes('.')||url.username||url.password)fail(422,'An official HTTPS source URL is required.');
 return url.href;
}
async function editorialOwner(req,env){
 const mail=req.headers.get('oai-authenticated-user-email');
 if(demoMode(env)||!env.OWNER_EMAIL||!mail||!req.headers.get('oai-authenticated-user-id')||mail.trim().toLowerCase()!==env.OWNER_EMAIL.trim().toLowerCase())fail(403,'Verified Site owner access required.');
 return current(env.DB,req,env,['admin']);
}
async function editorialCall(req,env,name,args){
 const owner=await editorialOwner(req,env),db=env.DB;
 await seed(db,env);
 if(!args||typeof args!=='object'||Array.isArray(args))fail(422,'Invalid arguments.');
 if(name==='list_editorial_content'){
  if(args.kind!==undefined&&!EDITORIAL_KINDS.includes(args.kind))fail(422,'Invalid editorial kind.');
  const limit=args.limit??100;if(!Number.isInteger(limit)||limit<1||limit>200)fail(422,'Invalid limit.');
  const rows=await many(db,"SELECT id,kind,title,category,organisation,location,summary,meta,created_at,updated_at FROM records WHERE status='published' AND demo=0 AND kind IN ('tenders','news','research') AND (? IS NULL OR kind=?) ORDER BY updated_at DESC LIMIT ?",args.kind??null,args.kind??null,limit);
  return {items:rows.map(row=>({...row,meta:JSON.parse(row.meta)})),limit};
 }
 if(name!=='publish_editorial_record')fail(404,'Unknown editorial tool.');
 const kind=str(args,'kind',1,30);if(!EDITORIAL_KINDS.includes(kind))fail(422,'Only editorial records are supported.');
 const key=str(args,'idempotency_key',3,200).toLowerCase();
 const source=editorialSource(args.source);
 const meta=args.metadata??{};if(typeof meta!=='object'||Array.isArray(meta)||meta===null)fail(422,'Invalid metadata.');
 if(kind==='tenders'){
  const ref=str(meta,'reference',1,180),deadline=str(meta,'deadline',10,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(deadline)||!Number.isFinite(Date.parse(deadline))||new Date(deadline).toISOString().slice(0,10)!==deadline)fail(422,'Use the official tender deadline in YYYY-MM-DD format.');
  if(deadline<new Date().toISOString().slice(0,10))fail(422,'Do not publish a closed tender.');
 }
 const r=validated({...args,body:str(args,'body',80,15000),kind,meta:{...meta,source},status:'published',verified:true},true,false);
 r.id='editorial-'+await digest(kind+':'+key);
 let old=await one(db,'SELECT id,kind,title,status,demo FROM records WHERE id=?',r.id);
 if(!old&&kind==='tenders'){
  old=await one(db,"SELECT id,kind,title,status,demo FROM records WHERE kind='tenders' AND lower(organisation)=lower(?) AND lower(json_extract(meta,'$.reference'))=lower(?) LIMIT 1",r.organisation,meta.reference);
 }
 if(old){return {id:old.id,kind:old.kind,title:old.title,status:old.status,already_exists:true,url:'https://fluxeraenergy.com/'+old.kind+'/'};}
 await insertStatement(db,r,owner.id,'published',false,true).run();
 await audit(db,owner.id,'editorial-publish',r.id);
 const saved=await one(db,"SELECT id,kind,title,status,verified FROM records WHERE id=? AND demo=0",r.id);
 if(!saved||saved.status!=='published')fail(500,'Publication could not be confirmed.');
 return {...saved,already_exists:false,url:'https://fluxeraenergy.com/'+kind+'/'};
}
export async function mcpHandler(req,env){
 if(req.method!=='POST')return json({error:'Method not allowed'},405);
 let rpc;try{const body=await req.text();if(body.length>40000)return json({error:'Request too large'},413);rpc=JSON.parse(body);}catch{return json({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}});}
 const id=rpc?.id??null;
 const reply=result=>json({jsonrpc:'2.0',id,result});
 const error=(code,message)=>json({jsonrpc:'2.0',id,error:{code,message}});
 if(rpc?.jsonrpc!=='2.0'||typeof rpc.method!=='string')return error(-32600,'Invalid request');
 if(rpc.method==='server/discover')return reply({supportedVersions:['2026-07-28'],capabilities:{tools:{}}});
 if(rpc.method==='tools/list')return reply({tools:editorialTools});
 if(rpc.method!=='tools/call')return error(-32601,'Method not found');
 try{
  const result=await editorialCall(req,env,rpc.params?.name,rpc.params?.arguments??{});
  return reply({content:[{type:'text',text:JSON.stringify(result)}]});
 }catch(e){if(!(e instanceof HttpError))console.error('Editorial tool error',e?.message);return reply({isError:true,content:[{type:'text',text:e instanceof HttpError?e.message:'Editorial operation failed.'}]});}
}
