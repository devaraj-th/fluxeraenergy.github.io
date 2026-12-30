// Hosted Cloudflare D1 application. Demo mode is an explicit isolated test-only setting.
import demoRecords from '../data/demo.json' with {type:'json'};
import launchRecords from '../data/launch.json' with {type:'json'};
import membershipPlans from '../data/membership.json' with {type:'json'};
import legacyMembershipPlans from '../data/membership-legacy.json' with {type:'json'};
import {buildSupplierDirectory,referenceProductPath} from '../data/supplier-directory.mjs';
import sourceProductMedia from '../data/product-media.json' with {type:'json'};
import sourcedProducts from '../data/reference-products.json' with {type:'json'};
import {validateProjectDraft,projectQuoteScope} from '../data/project-schema.mjs';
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
// Public discovery does not disclose the internal account that owns a listing.
const publicRecord=r=>{const {owner_id,...visible}=record(r);return visible};
const cookie=req=>req.headers.get('cookie')?.match(/(?:^|;\s*)fluxera_session=([^;]+)/)?.[1]||'';
const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin',...headers}});
// Common response hardening. Static Next bootstrap requires inline script/style;
// limit network/objects/workers and allow same-origin Wasm for local OCR.
export function secureResponse(response,req){
 const h=new Headers(response.headers);
 h.set('X-Content-Type-Options','nosniff');
 h.set('Referrer-Policy','strict-origin-when-cross-origin');
 h.set('Permissions-Policy','camera=(), microphone=(), geolocation=(), payment=(), usb=()');
 h.set('X-Permitted-Cross-Domain-Policies','none');
 if(new URL(req.url).protocol==='https:')h.set('Strict-Transport-Security','max-age=15552000');
 const type=h.get('content-type')||'',path=new URL(req.url).pathname;
 const hashes=(h.get('X-Fluxera-Internal-Script-Hashes')||'').split(' ').filter(x=>/^'sha256-[A-Za-z0-9+/]{43}='$/.test(x)).join(' ');
 h.delete('X-Fluxera-Internal-Script-Hashes');
 if(path.startsWith('/api/')||path==='/mcp'||path==='/mcp/')h.set('X-Robots-Tag','noindex, nofollow');
 if(type.includes('text/html')){
  h.set('Content-Security-Policy',"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'"+(hashes?' '+hashes:'')+"; script-src-attr 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self' https://chatgpt.com https://*.chatgpt.com https://*.chatgpt.site; upgrade-insecure-requests");
 }
 return new Response(response.body,{status:response.status,statusText:response.statusText,headers:h});
}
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

 await run(db,"INSERT INTO premium_orders(id,sku,buyer_email,buyer_name,company,notes,created_at,updated_at) SELECT id,CASE WHEN challenge LIKE 'Purchase quotation: FE-TI-2026-001 — %' THEN 'FE-TI-2026-001' ELSE 'FE-TI-2026-002' END,LOWER(email),name,company,challenge,created_at,created_at FROM visitor_surveys WHERE consent=1 AND email<>'' AND interest='Tender report purchase enquiry' AND (challenge LIKE 'Purchase quotation: FE-TI-2026-001 — %' OR challenge LIKE 'Purchase quotation: FE-TI-2026-002 — %') ON CONFLICT(id) DO NOTHING");
 seededModes.add(mode);}
const validReferenceId=v=>typeof v==='string'&&(/^FE-MP-(00[1-9]|01[0-9]|02[0-9]|030)$/.test(v)||sourcedProducts.some(p=>p.id===v&&p.active));
function validated(o,admin=false,demo=false){const r={kind:str(o,'kind',1,30),title:str(o,'title',3,180),category:str(o,'category',1,100),location:str(o,'location',0,100),organisation:str(o,'organisation',0,180),summary:str(o,'summary',10,500),body:str(o,'body',0,15000),meta:o.meta||{},status:admin?str(o,'status',1,20):'pending',demo:demo&&(admin?!!o.demo:true),verified:admin&&!!o.verified&&!(demo&&o.demo)};if(!KINDS.includes(r.kind)||!statuses.includes(r.status)||typeof r.meta!=='object'||Array.isArray(r.meta)||Object.keys(r.meta).length>30||Object.entries(r.meta).some(([k,v])=>k.length>50||typeof v!=='string'||v.length>2000))fail(422,'Invalid listing details.');if(r.meta.reference_id&&(!admin||r.kind!=='marketplace'||!validReferenceId(r.meta.reference_id)))fail(422,'Only an administrator may map a real marketplace product to a valid reference example.');if(r.meta.image_url){if(!admin||r.kind!=='marketplace')fail(422,'Only an administrator may approve a product image.');let image;try{image=new URL(r.meta.image_url)}catch{fail(422,'Use a valid HTTPS image URL.')}if(image.protocol!=='https:'||image.username||image.password)fail(422,'Use a valid HTTPS image URL.');}if(r.status==='published'&&!r.demo&&['tenders','news'].includes(r.kind)&&!r.meta.source?.startsWith('https://'))fail(422,'A secure original source URL is required for publishing news and tenders.');return r;}
const searchAliases={bess:['bess','battery energy storage'],battery:['battery','batteries'],batteries:['battery','batteries'],lithium:['lithium','li-ion','li ion','liion'],tumkur:['tumkur','tumakuru'],tumakuru:['tumkur','tumakuru'],tender:['tender','tenders','procurement'],tenders:['tender','tenders','procurement'],recycling:['recycling','recycler','recycle'],recycler:['recycling','recycler','recycle']};
const searchStop=new Set(['a','an','the','and','for','of','in','to','with','near']);
function searchTokens(q){return [...new Set((String(q||'').slice(0,120).normalize('NFKC').toLowerCase().replace(/\bli[- ]?ion\b/g,'lithium').replace(/\bbattery energy storage(?: system[s]?)?\b/g,'bess').match(/[a-z0-9]+/g)||[]).filter(x=>!searchStop.has(x)))].slice(0,8).map(x=>x.slice(0,40));}
function searchPattern(expr,token,args){const variants=Object.hasOwn(searchAliases,token)?searchAliases[token]:[token];args.push(...variants.map(x=>'%'+x+'%'));return '('+variants.map(()=>expr+' LIKE ?').join(' OR ')+')';}
function where(kind,url,env){const clauses=["status='published'",...(demoMode(env)?[]:["demo=0"])],args=[];if(kind){clauses.push('kind=?');args.push(kind)}for(const token of searchTokens(url.searchParams.get('q')))clauses.push(searchPattern("LOWER(kind || ' ' || title || ' ' || summary || ' ' || category || ' ' || organisation || ' ' || location)",token,args));for(const k of ['category','location']){const v=url.searchParams.get(k);if(v){clauses.push(k+'=?');args.push(v)}}return [clauses.join(' AND '),args];}
function publicPageParams(url,defaultLimit){
 const rawLimit=url.searchParams.get('limit'),rawOffset=url.searchParams.get('offset');
 const parse=(value,fallback,min,max)=>{if(value===null)return fallback;if(!/^\d+$/.test(value)||value.length>8)fail(422,'Invalid pagination.');const n=Number(value);if(!Number.isSafeInteger(n)||n<min||n>max)fail(422,'Invalid pagination.');return n};
 for(const k of ['category','location'])if((url.searchParams.get(k)||'').length>100)fail(422,'Invalid '+k+' filter.');
 return {limit:parse(rawLimit,defaultLimit,1,defaultLimit),offset:parse(rawOffset,0,0,100000)};
}
function searchOrder(url){const sort=url.searchParams.get('sort'),tokens=searchTokens(url.searchParams.get('q')),args=[];if(sort==='title')return ['title ASC,id ASC',args];if(sort==='newest'||!tokens.length)return ['updated_at DESC,title ASC,id ASC',args];const ranks=tokens.map(t=>'CASE WHEN '+searchPattern('LOWER(title)',t,args)+' THEN 1 ELSE 0 END');return ['('+ranks.join(' + ')+') DESC,verified DESC,updated_at DESC,title ASC,id ASC',args];}
// Membership access always derives from the verified Site account and a paid,
// unexpired order. No browser-supplied tier, email or role grants membership.
const membershipEnabled=env=>env.FLUXERA_MEMBERSHIPS==='1';
const membershipPaymentsReady=env=>membershipEnabled(env)&&env.FLUXERA_MEMBERSHIP_PAYMENTS==='1'&&gatewayReady(env);
const restrictedKinds=new Set(['recycling','companies']);
const memberPlan=id=>membershipPlans.find(p=>p.id===id);
const legacyPlan=id=>legacyMembershipPlans.find(p=>p.id===id);
const memberSku=(plan,billing)=>'FE-MEM-'+plan.toUpperCase()+'-'+billing.toUpperCase();
const membershipSku=sku=>[...legacyMembershipPlans.flatMap(p=>['monthly','annual'].map(b=>({plan:p,billing:b,sku:memberSku(p.id,b)}))),...membershipPlans.map(p=>({plan:p,billing:'annual',sku:memberSku(p.id,'annual')}))].find(x=>x.sku===sku);
const annualOfferTerms=p=>p.name+' first-year membership, 365 days prepaid, base INR '+p.annual+' plus applicable GST. Non-binding request only; payment disabled until tax-inclusive quote is validated. No automatic renewal. '+p.listings+' listing slots; '+p.credits+' report credits per 30-day period. No guaranteed leads or sales.';
const memberPaymentBlocked=(o,env)=>!!membershipSku(o.sku)&&(!membershipPaymentsReady(env)||!!o.membership_annual_offer);
const membershipTerms=(plan,billing)=>plan.name+' membership, '+(billing==='annual'?'365 days':'30 days')+' prepaid access; no automatic renewal. '+plan.listings+' seller listing slots, '+plan.credits+' report credits per 30-day period (available published reports only). Payment and activation require verified merchant capture. No guarantee of leads, awards or commercial transactions.';
const entitlementEnd=(sku,paid)=>{const m=membershipSku(sku);return m||sku==='FE-TM-30D'?new Date(Date.parse(paid)+(m?.billing==='annual'?365:30)*86400000).toISOString():null};
async function activeMembership(db,u,env){
 if(!u)return null;
 if(u.role==='admin')return {id:'admin',rank:99,listings:100000,credits:100000,expires:null};
 if(!membershipEnabled(env))return {id:'legacy',rank:99,listings:100000,credits:100000,expires:null};
 const rows=await many(db,"SELECT m.plan,m.billing,m.order_id,o.paid_at,o.entitlement_until,a.plan AS annual_plan FROM membership_order_accounts m LEFT JOIN membership_annual_offers a ON a.order_id=m.order_id JOIN premium_orders o ON o.id=m.order_id WHERE m.user_id=? AND o.status='paid' AND o.entitlement_until>? AND o.paid_at IS NOT NULL ORDER BY o.entitlement_until DESC",u.id,now());
 const rowPlan=r=>r.annual_plan?memberPlan(r.annual_plan):legacyPlan(r.plan);
 const row=rows.filter(rowPlan).sort((a,b)=>rowPlan(b).rank-rowPlan(a).rank)[0];
 return row?{...rowPlan(row),order_id:row.order_id,billing:row.billing,paid_at:row.paid_at,expires:row.entitlement_until,period:Math.min(11,Math.max(0,Math.floor((Date.now()-Date.parse(row.paid_at))/2592000000)))}:null;
}
async function membershipForRequest(req,env){
 if(!membershipEnabled(env))return {id:'legacy',rank:99,listings:100000,credits:100000};
 let u;try{u=await current(env.DB,req,env)}catch(e){if(e.status===401)return null;throw e}
 return activeMembership(env.DB,u,env);
}
async function requireMember(db,u,env,min=1){const m=await activeMembership(db,u,env);if(!m||m.rank<min)fail(403,'An active '+'Gold, Platinum or Diamond'+' membership is required. Visit /membership/.');return m;}
async function requireKind(db,req,env,kind){if(membershipEnabled(env)&&restrictedKinds.has(kind)&&!(await membershipForRequest(req,env)))fail(403,'This directory is reserved for paid members. Visit /membership/.');}
async function requireRecordAccess(db,req,env,id){if(!membershipEnabled(env)||!id)return;const row=await one(db,'SELECT kind FROM records WHERE id=?',id);if(row)await requireKind(db,req,env,row.kind);}
const slotsSQL="(SELECT COUNT(*) FROM membership_seller_intakes WHERE user_id=?) + (SELECT COUNT(*) FROM records WHERE owner_id=? AND kind='marketplace' AND status IN ('pending','draft','published')) + (SELECT COUNT(*) FROM listing_claims WHERE user_id=? AND status IN ('pending','approved'))";
async function listingCapacity(db,u,m){if(m.id==='admin'||m.id==='legacy')return;const r=await one(db,'SELECT '+slotsSQL+' AS used',u.id,u.id,u.id);if(r.used>=m.listings)fail(409,'Your membership product listing limit has been reached.');}
async function logicalOrder(db,o,env){if(!o)return o;const m=await one(db,'SELECT m.plan,m.billing,a.plan AS annual_plan FROM membership_order_accounts m LEFT JOIN membership_annual_offers a ON a.order_id=m.order_id WHERE m.order_id=?',o.id);if(m)return {...o,sku:memberSku(m.annual_plan||m.plan,m.billing),membership_annual_offer:!!m.annual_plan};const project=await one(db,'SELECT project_id,project_revision FROM project_order_accounts WHERE order_id=?',o.id);return project?{...o,sku:'FE-PI-REVIEW',project_id:project.project_id,project_revision:project.project_revision}:o;}
const membershipOrderOwnerSQL="(NOT EXISTS(SELECT 1 FROM membership_order_accounts m WHERE m.order_id=p.id) OR EXISTS(SELECT 1 FROM membership_order_accounts m WHERE m.order_id=p.id AND m.user_id=?)) AND (NOT EXISTS(SELECT 1 FROM project_order_accounts a WHERE a.order_id=p.id) OR EXISTS(SELECT 1 FROM project_order_accounts a WHERE a.order_id=p.id AND a.user_id=?))";
// Solar Protection: private partner-assisted enrollment, immutable saved application,
// owner approval after independently verifying receipt and service coverage.
const SOLAR_BASE=299900, solarDate=()=>new Date(Date.now()+19800000).toISOString().slice(0,10);
function solarDetails(body){
 const d={customer_name:str(body,'customer_name',2,120),phone:str(body,'phone',7,24),email:str(body,'email',0,254),address:str(body,'address',5,350),city:str(body,'city',2,100),state:str(body,'state',2,100),pin:str(body,'pin',6,6),system_type:str(body,'system_type',1,30),capacity_kw:body.capacity_kw,panel_brand:str(body,'panel_brand',0,150),panel_model:str(body,'panel_model',0,150),inverter:str(body,'inverter',0,150),battery:str(body,'battery',0,150),installation_date:str(body,'installation_date',0,10),partner:str(body,'partner',2,150),notes:str(body,'notes',0,500),consent:true};
 if(!/^\+?[0-9 ()-]{7,24}$/.test(d.phone)||!/^\d{6}$/.test(d.pin)||!['solar','solar-battery'].includes(d.system_type)||typeof d.capacity_kw!=='number'||!Number.isFinite(d.capacity_kw)||d.capacity_kw<=0||d.capacity_kw>5||d.installation_date&&(!dateValid(d.installation_date)||d.installation_date>solarDate())||body.consent!==true)fail(422,'Enter a valid phone, PIN, residential solar capacity up to 5 kW, installation date and customer consent.');
 if(d.email)d.email=email(d.email);
 return d;
}
const solarView=r=>{const {owner_id,approved_by,receipt_ref,details,...fields}=r;return {...fields,details:JSON.parse(details),status:r.status==='active'&&r.expires_on<=solarDate()?'expired':r.status,certificate_id:r.activated_at?'FE-SP-'+r.id.toUpperCase():null}};
async function solarProtectionApi(p,method,body,req,env){
 const db=env.DB,u=await current(db,req,env),admin=u.role==='admin';
 const m=await activeMembership(db,u,env),canEnroll=admin||!!m?.order_id;
 if(p==='/solar-protection'&&method==='GET'){
  const rows=await many(db,'SELECT * FROM solar_protection_enrollments '+(admin?'':'WHERE owner_id=? ')+'ORDER BY created_at DESC LIMIT 200',...(admin?[]:[u.id]));
  return json({can_enroll:canEnroll,admin,base_paise:SOLAR_BASE,enrollments:rows.map(solarView)});
 }
 if(p==='/solar-protection'&&method==='POST'){
  if(!canEnroll)fail(403,'Active paid partner membership or Fluxera administration is required.');
  const id=str(body,'id',36,36);if(!validOrderId(id))fail(422,'Invalid enrollment reference.');
  const details=JSON.stringify(solarDetails(body)),ts=now();
  const existing=await one(db,'SELECT * FROM solar_protection_enrollments WHERE id=?',id);
  if(existing){if(existing.owner_id!==u.id||existing.details!==details)fail(409,'Enrollment reference already in use.');return json(solarView(existing));}
  await db.batch([db.prepare("INSERT INTO solar_protection_enrollments(id,owner_id,details,status,base_paise,created_at,updated_at) VALUES (?,?,?,'pending',?,?,?) ON CONFLICT(id) DO NOTHING").bind(id,u.id,details,SOLAR_BASE,ts,ts),db.prepare("INSERT INTO audit SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM solar_protection_enrollments WHERE id=? AND owner_id=? AND details=?) ON CONFLICT DO NOTHING").bind('solar-enroll-'+id,u.id,'solar:enrolled',id,ts,id,u.id,details)]);
  const saved=await one(db,'SELECT * FROM solar_protection_enrollments WHERE id=? AND owner_id=?',id,u.id);
  if(!saved||saved.details!==details)fail(409,'Enrollment reference already in use.');return json(solarView(saved),201);
 }
 const match=p.match(/^\/solar-protection\/([a-f0-9-]{36})(?:\/(activate|cancel))?$/i);
 if(!match||!validOrderId(match[1]))fail(404,'Enrollment not found.');
 const row=await one(db,'SELECT * FROM solar_protection_enrollments WHERE id=?'+(admin?'':' AND owner_id=?'),match[1],...(admin?[]:[u.id]));
 if(!row)fail(404,'Enrollment not found.');
 if(!match[2]&&method==='GET')return json(solarView(row));
 if(method!=='POST'||!admin)fail(403,'Only Fluxera administration can change enrollment status.');
 if(row.status!=='pending')fail(409,'Only pending enrollments can be activated or cancelled.');
 if(match[2]==='cancel'){
  if(body.confirm!==true)fail(422,'Confirm cancellation of the pending application.');
  const result=await run(db,"UPDATE solar_protection_enrollments SET status='cancelled',updated_at=? WHERE id=? AND status='pending'",now(),row.id);
  if((result.meta?.changes??result.changes??0)!==1)fail(409,'Enrollment changed. Refresh.');
  await audit(db,u.id,'solar:cancelled',row.id);
 }else if(match[2]==='activate'){
  if(body.confirm!==true||!Number.isSafeInteger(body.tax_paise)||body.tax_paise<0||body.tax_paise>SOLAR_BASE||body.total_paise!==SOLAR_BASE+body.tax_paise)fail(422,'Confirm payment and service readiness; enter the exact base plus independently verified GST.');
  const receipt=str(body,'receipt_ref',5,150),provider=str(body,'service_provider',2,150),contact=str(body,'service_contact',5,150);
  if(await one(db,'SELECT id FROM solar_protection_enrollments WHERE receipt_ref=?',receipt))fail(409,'Receipt reference already assigned.');
  const ts=now(),expires=new Date(Date.parse(solarDate()+'T00:00:00Z')+365*86400000).toISOString().slice(0,10);
  try{const result=await run(db,"UPDATE solar_protection_enrollments SET status='active',updated_at=?,activated_at=?,expires_on=?,approved_by=?,receipt_ref=?,tax_paise=?,service_provider=?,service_contact=? WHERE id=? AND status='pending'",ts,ts,expires,u.id,receipt,body.tax_paise,provider,contact,row.id);if((result.meta?.changes??result.changes??0)!==1)fail(409,'Enrollment changed. Refresh.');}catch(e){if(e instanceof HttpError)throw e;fail(409,'Receipt reference already used or enrollment changed.');}
  await audit(db,u.id,'solar:activated',row.id);
 }else fail(404,'Enrollment not found.');
 return json(solarView(await one(db,'SELECT * FROM solar_protection_enrollments WHERE id=?',row.id)));
}

async function membershipApi(p,method,body,req,env){
 const db=env.DB;
 if(p==='/membership'&&method==='GET'){
  let u=null;try{u=await current(db,req,env)}catch(e){if(e.status!==401)throw e}
  const plan=u?await activeMembership(db,u,env):null;
  const orders=u&&membershipEnabled(env)?await many(db,"SELECT o.id,('FE-MEM-'||UPPER(COALESCE(a.plan,m.plan))||'-'||UPPER(m.billing)) AS sku,o.status,o.amount_paise,o.entitlement_until,o.created_at,COALESCE(a.plan,m.plan) AS plan,m.billing,a.plan AS annual_plan FROM membership_order_accounts m LEFT JOIN membership_annual_offers a ON a.order_id=m.order_id JOIN premium_orders o ON o.id=m.order_id WHERE m.user_id=? ORDER BY o.created_at DESC LIMIT 20",u.id):[];
  let used=0,creditsUsed=0;if(u&&plan&&plan.order_id){used=(await one(db,'SELECT '+slotsSQL+' AS used',u.id,u.id,u.id)).used;creditsUsed=(await one(db,'SELECT COUNT(*) AS n FROM membership_report_claims WHERE order_id=? AND period=?',plan.order_id,plan.period)).n;}
  return json({enabled:membershipEnabled(env),signed_in:!!u,plan,orders,used,credits_used:creditsUsed,payments_ready:membershipPaymentsReady(env),plans:membershipPlans});
 }
 if(!membershipEnabled(env))fail(503,'Membership is not yet enabled.');
 if(p==='/membership/request'&&method==='POST'){
  const u=await current(db,req,env),plan=memberPlan(body.plan),billing=body.billing,id=str(body,'id',36,36);
  if(!plan||billing!=='annual'||!validOrderId(id)||body.confirm!==true)fail(422,'Select a plan and confirm a non-binding membership request.');
  const existing=await one(db,"SELECT o.id,('FE-MEM-'||UPPER(COALESCE(a.plan,m.plan))||'-'||UPPER(m.billing)) AS sku,o.status FROM premium_orders o JOIN membership_order_accounts m ON m.order_id=o.id LEFT JOIN membership_annual_offers a ON a.order_id=m.order_id WHERE o.id=? AND m.user_id=?",id,u.id);
  const sku=memberSku(plan.id,billing);if(existing){if(existing.sku!==sku)fail(409,'This request ID is already used.');return json(existing);}
  if(await one(db,"SELECT id FROM premium_orders WHERE id=?",id))fail(409,'Request ID is already in use.');
  if((await activeMembership(db,u,env))?.order_id)fail(409,'An active plan already exists. Contact Fluxera for a plan change or renew after expiry.');
  const ongoing=await one(db,"SELECT o.id,('FE-MEM-'||UPPER(COALESCE(a.plan,m.plan))||'-'||UPPER(m.billing)) AS sku,o.status FROM premium_orders o JOIN membership_order_accounts m ON m.order_id=o.id LEFT JOIN membership_annual_offers a ON a.order_id=m.order_id WHERE m.user_id=? AND o.status IN ('requested','quoted','accepted') ORDER BY o.created_at DESC LIMIT 1",u.id);
  if(ongoing){if(ongoing.sku===sku)return json(ongoing);fail(409,'An open membership request already exists. Contact Fluxera to change it.');}
  const ts=now(),amount=plan.annual*100,valid=new Date(Date.now()+30*86400000).toISOString().slice(0,10);
  // Non-binding, server-priced request. No provider link or payment initiated.
  await db.batch([db.prepare("INSERT INTO premium_orders(id,sku,buyer_email,buyer_name,company,notes,status,amount_paise,terms,valid_until,created_at,updated_at) SELECT ?,?,?,?,?,?,'quoted',?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM membership_order_accounts m JOIN premium_orders o ON o.id=m.order_id WHERE m.user_id=? AND o.status IN ('requested','quoted','accepted')) ON CONFLICT(id) DO NOTHING").bind(id,'FE-TM-30D',u.email.toLowerCase(),u.name,'','Membership request',amount,annualOfferTerms(plan),valid,ts,ts,u.id),db.prepare("INSERT INTO membership_order_accounts SELECT id,?,?,?,? FROM premium_orders WHERE id=? AND buyer_email=? AND sku=? AND created_at=? ON CONFLICT(order_id) DO NOTHING").bind(u.id,plan.id==='platinum'?'gold':plan.id,billing,ts,id,u.email.toLowerCase(),'FE-TM-30D',ts),db.prepare('INSERT INTO membership_annual_offers SELECT order_id,?,?,? FROM membership_order_accounts WHERE order_id=? AND user_id=? AND created_at=? ON CONFLICT DO NOTHING').bind(plan.id,amount,ts,id,u.id,ts),db.prepare("INSERT INTO audit SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM membership_order_accounts WHERE order_id=? AND user_id=?) ON CONFLICT(id) DO NOTHING").bind('member-request-'+id,u.id,'membership:requested',id,ts,id,u.id)]);
  const saved=await one(db,'SELECT order_id FROM membership_order_accounts WHERE order_id=? AND user_id=?',id,u.id);if(!saved)fail(409,'Membership request could not be linked.');return json({id,sku,status:'quoted',amount_paise:amount,payment_ready:false,price_excludes_gst:true},201);
 }
 const report=p.match(/^\/membership\/reports\/(FE-TI-2026-00[12])$/);
 if(report&&method==='POST'){
  const u=await current(db,req,env),m=await requireMember(db,u,env),sku=report[1];
  if(!m.order_id)fail(403,'A verified paid membership is required for report credits.');
  if(!await assetAvailable(env,sku))fail(503,'Report is not available.');
  const existing=await one(db,'SELECT sku FROM membership_report_claims WHERE order_id=? AND sku=?',m.order_id,sku);
  if(!existing){await run(db,"INSERT INTO membership_report_claims SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM membership_report_claims WHERE order_id=? AND period=?)<? AND EXISTS(SELECT 1 FROM premium_orders WHERE id=? AND status='paid' AND entitlement_until>?) ON CONFLICT(order_id,sku) DO NOTHING",m.order_id,sku,m.period,now(),m.order_id,m.period,m.credits,m.order_id,now());if(!await one(db,'SELECT sku FROM membership_report_claims WHERE order_id=? AND sku=?',m.order_id,sku))fail(409,'Your current report credits are exhausted.');await audit(db,u.id,'membership:report-redeemed',sku);}
  return json({download:'/api/membership/reports/'+sku});
 }
 if(report&&method==='GET'){
  const u=await current(db,req,env),m=await requireMember(db,u,env),sku=report[1];
  if(!m.order_id||!await one(db,'SELECT sku FROM membership_report_claims WHERE order_id=? AND sku=?',m.order_id,sku))fail(403,'Redeem a report credit first.');
  const pdf=env.REPORTS?await env.REPORTS.get(assetKey(sku)):null;const bytes=pdf?await pdf.arrayBuffer():bundledReportAssets[sku]?Uint8Array.from(atob(bundledReportAssets[sku]),c=>c.charCodeAt(0)):null;
  if(!bytes)fail(503,'Report is unavailable.');await audit(db,u.id,'membership:report-download',sku);
  return new Response(bytes,{headers:{'Content-Type':'application/pdf','Cache-Control':'private, no-store','Content-Disposition':'attachment; filename="'+premiumCatalog[sku].filename+'"','X-Robots-Tag':'noindex, nofollow'}});
 }
 fail(404,'Membership endpoint not found.');
}

// Authenticated commercial marketplace. A claim never grants access until an admin
// verifies the business, and a new manager never inherits private historical RFQs.
const supplierRoles=['supplier','company_admin'];
const businessKinds=['marketplace','recycling','companies'];
async function availableBusiness(db,id,env){return one(db,"SELECT id,title,organisation,owner_id,kind,status FROM records WHERE id=? AND kind IN ('marketplace','recycling','companies') AND status='published' AND (demo=0 OR ?=1)",id,+demoMode(env));}
async function managerFor(db,rid){return one(db,"SELECT u.id FROM users u JOIN records r ON r.id=? LEFT JOIN listing_managers lm ON lm.record_id=r.id WHERE u.role IN ('supplier','company_admin') AND (u.id=lm.user_id OR (lm.user_id IS NULL AND u.id=r.owner_id))",rid);}
async function manages(db,u,rid){return supplierRoles.includes(u.role)&&(await managerFor(db,rid))?.id===u.id;}
const rfqSelect="SELECT f.id,f.record_id,f.buyer_id,f.supplier_id,f.subject,f.requirements,f.status,f.created_at,f.updated_at,r.title,r.organisation,r.status AS listing_status,q.total_inr,q.taxes,q.delivery_days,q.valid_until,q.warranty,q.terms,q.created_at AS quoted_at, CASE WHEN f.supplier_id IS NOT NULL AND EXISTS(SELECT 1 FROM users mu LEFT JOIN listing_managers ml ON ml.record_id=r.id WHERE mu.id=f.supplier_id AND mu.role IN ('supplier','company_admin') AND (ml.user_id=mu.id OR (ml.user_id IS NULL AND r.owner_id=mu.id))) THEN 1 ELSE 0 END AS manager_current FROM commercial_rfqs f JOIN records r ON r.id=f.record_id LEFT JOIN commercial_quotes q ON q.rfq_id=f.id";
const claimSelect="SELECT c.*,r.title,r.organisation,u.name AS account_name,u.email AS account_email FROM listing_claims c JOIN records r ON r.id=c.record_id JOIN users u ON u.id=c.user_id";
const updateSelect="SELECT x.*,r.title,r.organisation,r.summary AS current_summary,r.body AS current_body FROM listing_update_requests x JOIN records r ON r.id=x.record_id";
function dateValid(s){return /^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;}
async function commercialApi(p,method,body,req,env){
 const db=env.DB;
 const serviceKinds=['tender_intelligence','research_report','prebid_bid_evaluation','supplier_membership','recycling_connection'];
 if(p==='/commercial/services'&&method==='POST'){
  const u=await current(db,req,env),service=str(body,'service',1,40),scope=str(body,'scope',10,3000),key=str(body,'id',36,36);
  if(service==='recycling_connection'&&membershipEnabled(env))await requireMember(db,u,env);
  if(!serviceKinds.includes(service)||body.confirm!==true||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key))fail(422,'Choose a service, describe the scope and confirm the request.');
  const id='service-'+(await digest(u.id+':'+key)).slice(0,36),ts=now();
  await db.batch([db.prepare("INSERT INTO commercial_service_requests VALUES (?,?,?,?,'open',NULL,'',?,?) ON CONFLICT(id) DO NOTHING").bind(id,u.id,service,scope,ts,ts),db.prepare("INSERT INTO audit VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING").bind('audit-'+id,u.id,'service:requested',id,ts)]);
  return json({id},201);
 }
 const serviceResponse=p.match(/^\/commercial\/services\/([^/]+)\/response$/);
 if(serviceResponse&&method==='PATCH'){
  const u=await current(db,req,env),id=serviceResponse[1],status=str(body,'status',1,20),r=await one(db,'SELECT status FROM commercial_service_requests WHERE id=? AND user_id=?',id,u.id);
  if(!r)fail(404,'Your service request was not found.');
  if(body.confirm!==true||!['interested','declined','cancelled'].includes(status))fail(422,'Confirm a valid non-binding response.');
  if(r.status===status)return json({ok:true});
  const expected=status==='cancelled'?'open':'quoted';if(r.status!==expected)fail(409,'This response is not available.');
  const ts=now();await db.batch([db.prepare('UPDATE commercial_service_requests SET status=?,updated_at=? WHERE id=? AND user_id=? AND status=?').bind(status,ts,id,u.id,expected),db.prepare("INSERT INTO audit SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM commercial_service_requests WHERE id=? AND status=?) ON CONFLICT(id) DO NOTHING").bind('audit-service-response-'+id,u.id,'service:'+status,id,ts,id,status)]);
  if((await one(db,'SELECT status FROM commercial_service_requests WHERE id=?',id))?.status!==status)fail(409,'The request changed; refresh.');
  return json({ok:true});
 }
 const serviceAdmin=p.match(/^\/admin\/commercial\/services\/([^/]+)$/);
 if(serviceAdmin&&method==='PATCH'){
  const u=await current(db,req,env,['admin']),id=serviceAdmin[1],status=str(body,'status',1,20),r=await one(db,'SELECT status FROM commercial_service_requests WHERE id=?',id);
  if(!r)fail(404,'Service request not found.');
  if(body.confirm!==true)fail(422,'Confirm the offer or completed delivery.');
  const ts=now(),statements=[];
  if(status==='quoted'){
   const total=body.total_inr,terms=str(body,'offer_terms',10,2000);
   if(r.status!=='open'||!Number.isSafeInteger(total)||total<1||total>10000000000)fail(422,'Enter a valid INR offer for an open request.');
   statements.push(db.prepare("UPDATE commercial_service_requests SET status='quoted',total_inr=?,offer_terms=?,updated_at=? WHERE id=? AND status='open'").bind(total,terms,ts,id));
  }else if(status==='fulfilled'&&r.status==='interested')statements.push(db.prepare("UPDATE commercial_service_requests SET status='fulfilled',updated_at=? WHERE id=? AND status='interested'").bind(ts,id));
  else fail(409,'This service status cannot be changed.');
  statements.push(db.prepare("INSERT INTO audit SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM commercial_service_requests WHERE id=? AND status=?) ON CONFLICT(id) DO NOTHING").bind('audit-service-admin-'+id+'-'+status,u.id,'service:'+status,id,ts,id,status));
  await db.batch(statements);if((await one(db,'SELECT status FROM commercial_service_requests WHERE id=?',id))?.status!==status)fail(409,'The request changed; refresh.');
  return json({ok:true});
 }
 if(p==='/commercial/workspace'&&method==='GET'){
  const u=await current(db,req,env),id=u.id;
  const buying=await many(db,rfqSelect+' WHERE f.buyer_id=? ORDER BY f.created_at DESC LIMIT 200',id);
  const sellerActive=!membershipEnabled(env)||!!await activeMembership(db,u,env);
  const selling=supplierRoles.includes(u.role)&&sellerActive?await many(db,rfqSelect+" WHERE f.supplier_id=? AND EXISTS(SELECT 1 FROM records rr LEFT JOIN listing_managers lm ON lm.record_id=rr.id WHERE rr.id=f.record_id AND (lm.user_id=? OR (lm.user_id IS NULL AND rr.owner_id=?))) ORDER BY f.created_at DESC LIMIT 200",id,id,id):[];
  const claims=await many(db,claimSelect+' WHERE c.user_id=? ORDER BY c.created_at DESC LIMIT 100',id);
  const listings=supplierRoles.includes(u.role)?await many(db,"SELECT r.id,r.title,r.organisation,r.category,r.summary,r.body,r.status,r.verified FROM records r LEFT JOIN listing_managers lm ON lm.record_id=r.id WHERE r.kind IN ('marketplace','recycling','companies') AND (lm.user_id=? OR (lm.user_id IS NULL AND r.owner_id=?)) AND (r.demo=0 OR ?=1) ORDER BY r.title LIMIT 200",id,id,+demoMode(env)):[];
  const updates=await many(db,updateSelect+' WHERE x.user_id=? ORDER BY x.created_at DESC LIMIT 100',id);
  // No account email, buyer profile, guest contact, or admin notes are included in RFQs.
  const services=await many(db,'SELECT id,service,scope,status,total_inr,offer_terms,created_at,updated_at FROM commercial_service_requests WHERE user_id=? ORDER BY created_at DESC LIMIT 200',id);
  return json({services,buying:buying.map(({buyer_id,supplier_id,...r})=>({...r,assigned:!!supplier_id})),selling:selling.map(({buyer_id,supplier_id,...r})=>({...r,assigned:!!supplier_id})),claims:claims.map(({account_email,account_name,review_note,...r})=>r),listings,updates});
 }
 if(p==='/commercial/claims'&&method==='POST'){
  const u=await current(db,req,env,supplierRoles),rid=str(body,'record_id',1,100),reason=str(body,'reason',10,1000);
  if(membershipEnabled(env)){const m=await requireMember(db,u,env);await listingCapacity(db,u,m)}
  if(body.confirm!==true)fail(422,'Confirm authority to represent this business.');
  if(!await one(db,"SELECT p.record_id FROM marketplace_publications p JOIN records r ON r.id=p.record_id WHERE p.record_id=? AND r.status='published' AND r.kind='marketplace' AND (r.demo=0 OR ?=1)",rid,+demoMode(env)))fail(422,'Only Fluxera-assisted published listings can be claimed.');
  if(await managerFor(db,rid))fail(409,'This listing already has a supplier manager.');
  const existing=await one(db,'SELECT id,status FROM listing_claims WHERE record_id=? AND user_id=?',rid,u.id);if(existing)return json(existing);
  const id='claim-'+(await digest(rid+':'+u.id)).slice(0,36),ts=now();
  const m=membershipEnabled(env)?await requireMember(db,u,env):null;const insertClaim=m?db.prepare("INSERT INTO listing_claims SELECT ?,?,?,?,'pending','',?,? WHERE "+slotsSQL+"<? ON CONFLICT(record_id,user_id) DO NOTHING").bind(id,rid,u.id,reason,ts,ts,u.id,u.id,u.id,m.listings):db.prepare("INSERT INTO listing_claims VALUES (?,?,?,?,'pending','',?,?) ON CONFLICT(record_id,user_id) DO NOTHING").bind(id,rid,u.id,reason,ts,ts);
  await db.batch([insertClaim,db.prepare("INSERT INTO audit VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING").bind('audit-'+id,u.id,'listing-claim:pending',id,ts)]);
  if(m&&!await one(db,'SELECT id FROM listing_claims WHERE id=?',id))fail(409,'Product listing limit reached.');return json({id,status:'pending'},201);
 }
 if(p==='/commercial/rfqs'&&method==='POST'){
  const u=await current(db,req,env),rid=str(body,'record_id',1,100),subject=str(body,'subject',3,150),requirements=str(body,'requirements',10,3000);
  if(body.share_consent!==true)fail(422,'Confirm consent to share the technical requirement with the assigned supplier.');
  await requireRecordAccess(db,req,env,rid);const r=await availableBusiness(db,rid,env);if(!r)fail(404,'Published business listing not found.');
  const manager=await managerFor(db,rid);const supplier=manager&&(!membershipEnabled(env)||await activeMembership(db,await one(db,'SELECT * FROM users WHERE id=?',manager.id),env))?manager:null;if(manager?.id===u.id)fail(422,'You cannot request a quotation from your own listing.');
  const key=str(body,'id',36,36);if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key))fail(422,'Invalid request reference.');
  const id='rfq-'+(await digest(u.id+':'+key)).slice(0,36),ts=now();
  await db.batch([db.prepare("INSERT INTO commercial_rfqs VALUES (?,?,?,?,?,?,'open',?,?) ON CONFLICT(id) DO NOTHING").bind(id,rid,u.id,supplier?.id||null,subject,requirements,ts,ts),db.prepare("INSERT INTO audit VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING").bind('audit-'+id,u.id,'commercial-rfq:created',id,ts)]);
  const saved=await one(db,'SELECT id,record_id,supplier_id,subject,requirements FROM commercial_rfqs WHERE id=? AND buyer_id=?',id,u.id);if(!saved||saved.record_id!==rid||saved.subject!==subject||saved.requirements!==requirements)fail(409,'This request reference is already in use.');
  return json({id:saved.id,assigned:!!saved.supplier_id},201);
 }
 const quotePath=p.match(/^\/commercial\/rfqs\/([^/]+)\/quote$/);
 if(quotePath&&method==='POST'){
  const u=await current(db,req,env,supplierRoles),id=quotePath[1],r=await one(db,'SELECT * FROM commercial_rfqs WHERE id=? AND supplier_id=?',id,u.id);
  if(membershipEnabled(env))await requireMember(db,u,env);
  if(!r||!await manages(db,u,r.record_id))fail(404,'Assigned request not found.');
  if(r.status!=='open'||!await availableBusiness(db,r.record_id,env))fail(409,'This request or listing is no longer open.');
  const total=body.total_inr,delivery=body.delivery_days,taxes=str(body,'taxes',1,20),valid=str(body,'valid_until',10,10),warranty=str(body,'warranty',0,300),terms=str(body,'terms',10,2000);
  if(!Number.isSafeInteger(total)||total<1||total>10000000000||!Number.isSafeInteger(delivery)||delivery<0||delivery>3650||!['included','excluded','not_applicable'].includes(taxes)||!dateValid(valid)||valid<istDay()||body.confirm!==true)fail(422,'Enter a valid INR amount, delivery days, validity date, tax treatment and confirm indicative quotation.');
  const existing=await one(db,'SELECT rfq_id FROM commercial_quotes WHERE rfq_id=?',id);if(existing)fail(409,'A quotation is already submitted for this request.');
  const ts=now();
  await db.batch([db.prepare("INSERT INTO commercial_quotes SELECT id,?,?,?,?,?,?,?,? FROM commercial_rfqs f WHERE f.id=? AND f.supplier_id=? AND f.status='open' AND EXISTS(SELECT 1 FROM records rr JOIN users su ON su.id=f.supplier_id LEFT JOIN listing_managers lm ON lm.record_id=rr.id WHERE rr.id=f.record_id AND rr.status='published' AND su.role IN ('supplier','company_admin') AND (lm.user_id=su.id OR (lm.user_id IS NULL AND rr.owner_id=su.id))) ON CONFLICT(rfq_id) DO NOTHING").bind(u.id,total,taxes,delivery,valid,warranty,terms,ts,id,u.id),db.prepare("INSERT INTO audit SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM commercial_quotes WHERE rfq_id=?) ON CONFLICT(id) DO NOTHING").bind('audit-quote-'+id,u.id,'commercial-rfq:quoted',id,ts,id)]);
  if(!await one(db,'SELECT rfq_id FROM commercial_quotes WHERE rfq_id=? AND supplier_id=?',id,u.id))fail(409,'The request changed; refresh and try again.');
  return json({ok:true},201);
 }
 const responsePath=p.match(/^\/commercial\/rfqs\/([^/]+)\/response$/);
 if(responsePath&&method==='PATCH'){
  const u=await current(db,req,env),id=responsePath[1],status=str(body,'status',1,20),r=await one(db,"SELECT f.*,q.valid_until FROM commercial_rfqs f LEFT JOIN commercial_quotes q ON q.rfq_id=f.id WHERE f.id=? AND f.buyer_id=?",id,u.id);
  if(!r)fail(404,'Your request was not found.');
  if(!['interested','declined','cancelled'].includes(status)||body.confirm!==true)fail(422,'Confirm your response.');
  if(r.status===status)return json({ok:true});
  if(r.status!=='open'||(status==='cancelled'&&r.valid_until)||(status==='interested'&&(!r.valid_until||r.valid_until<istDay()))||(status==='declined'&&!r.valid_until))fail(409,'This response is not available for the current quotation.');
  const ts=now(),cond=status==='cancelled'?'NOT EXISTS(SELECT 1 FROM commercial_quotes WHERE rfq_id=?)':'EXISTS(SELECT 1 FROM commercial_quotes WHERE rfq_id=?)';
  await db.batch([db.prepare("UPDATE commercial_rfqs SET status=?,updated_at=? WHERE id=? AND buyer_id=? AND status='open' AND "+cond).bind(status,ts,id,u.id,id),db.prepare("INSERT INTO audit SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM commercial_rfqs WHERE id=? AND status=?) ON CONFLICT(id) DO NOTHING").bind('audit-response-'+id,u.id,'commercial-rfq:'+status,id,ts,id,status)]);
  if((await one(db,'SELECT status FROM commercial_rfqs WHERE id=?',id))?.status!==status)fail(409,'The request changed; refresh and try again.');
  return json({ok:true});
 }
 if(p==='/commercial/listing-updates'&&method==='POST'){
  const u=await current(db,req,env,supplierRoles),rid=str(body,'record_id',1,100),summary=str(body,'summary',10,500),description=str(body,'body',0,3000);
  if(membershipEnabled(env))await requireMember(db,u,env);
  if(!await manages(db,u,rid))fail(404,'Managed listing not found.');
  if(body.confirm!==true)fail(422,'Confirm public content review.');
  if(await one(db,"SELECT id FROM listing_update_requests WHERE record_id=? AND status='pending'",rid))fail(409,'A listing revision is awaiting review.');
  const id=uid(),ts=now();
  await db.batch([db.prepare("INSERT INTO listing_update_requests VALUES (?,?,?,?,?,'pending','',?,?)").bind(id,rid,u.id,summary,description,ts,ts),db.prepare('INSERT INTO audit VALUES (?,?,?,?,?)').bind(uid(),u.id,'listing-update:pending',id,ts)]);
  return json({id},201);
 }
 if(p==='/admin/commercial'&&method==='GET'){
  await current(db,req,env,['admin']);
  const [claims,rfqs,updates]=await Promise.all([many(db,claimSelect+" ORDER BY CASE WHEN c.status='pending' THEN 0 ELSE 1 END,c.created_at DESC LIMIT 200"),many(db,rfqSelect+" ORDER BY f.created_at DESC LIMIT 200"),many(db,updateSelect+" ORDER BY CASE WHEN x.status='pending' THEN 0 ELSE 1 END,x.created_at DESC LIMIT 200")]);
  const services=await many(db,'SELECT s.*,u.name AS account_name,u.email AS account_email FROM commercial_service_requests s JOIN users u ON u.id=s.user_id ORDER BY s.created_at DESC LIMIT 200');
  return json({services,claims,rfqs:rfqs.map(({buyer_id,supplier_id,...r})=>({...r,assigned:!!supplier_id})),updates});
 }
 const claimPath=p.match(/^\/admin\/commercial\/claims\/([^/]+)$/);
 if(claimPath&&method==='PATCH'){
  const u=await current(db,req,env,['admin']),id=claimPath[1],decision=str(body,'decision',1,20),note=str(body,'note',10,1000),c=await one(db,'SELECT * FROM listing_claims WHERE id=?',id);
  if(!c)fail(404,'Claim not found.');
  if(!['approved','rejected','revoked'].includes(decision)||!['pending','approved'].includes(c.status)||((c.status==='approved')!==(decision==='revoked')))fail(409,'This claim cannot be changed to that status.');
  if(decision==='approved'&&(body.verified!==true||!await availableBusiness(db,c.record_id,env)||!await one(db,"SELECT id FROM users WHERE id=? AND role IN ('supplier','company_admin')",c.user_id)))fail(422,'Confirm independent business authority and active supplier account.');
  if(decision==='approved'&&membershipEnabled(env)){const claimant=await one(db,'SELECT * FROM users WHERE id=?',c.user_id);await requireMember(db,claimant,env);}
  const ts=now(),statements=[];
  if(decision==='approved'){
   if(await managerFor(db,c.record_id))fail(409,'This listing is already managed.');
   statements.push(db.prepare("INSERT INTO listing_managers SELECT record_id,user_id,id,? FROM listing_claims WHERE id=? AND status='pending' ON CONFLICT(record_id) DO NOTHING").bind(ts,id),db.prepare("UPDATE listing_claims SET status='approved',review_note=?,updated_at=? WHERE id=? AND status='pending' AND EXISTS(SELECT 1 FROM listing_managers WHERE claim_id=?)").bind(note,ts,id,id));
  }else{
   if(decision==='revoked')statements.push(db.prepare('DELETE FROM listing_managers WHERE claim_id=?').bind(id));
   statements.push(db.prepare("UPDATE listing_claims SET status=?,review_note=?,updated_at=? WHERE id=? AND status=?").bind(decision,note,ts,id,c.status));
  }
  statements.push(db.prepare("INSERT INTO audit SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM listing_claims WHERE id=? AND status=?) ON CONFLICT(id) DO NOTHING").bind('audit-claim-'+id+'-'+decision,u.id,'listing-claim:'+decision,id,ts,id,decision));
  await db.batch(statements);
  if((await one(db,'SELECT status FROM listing_claims WHERE id=?',id))?.status!==decision)fail(409,'The claim changed; refresh.');
  return json({ok:true});
 }
 const assignPath=p.match(/^\/admin\/commercial\/rfqs\/([^/]+)\/assign$/);
 if(assignPath&&method==='POST'){
  const u=await current(db,req,env,['admin']),id=assignPath[1],f=await one(db,'SELECT * FROM commercial_rfqs WHERE id=?',id);
  if(!f)fail(404,'Request not found.');
  if(f.supplier_id||f.status!=='open'||body.confirm!==true)fail(409,'Only unassigned open requests can be routed with confirmation.');
  const supplier=await managerFor(db,f.record_id);if(!supplier||supplier.id===f.buyer_id||!await availableBusiness(db,f.record_id,env)||(membershipEnabled(env)&&!await activeMembership(db,await one(db,'SELECT * FROM users WHERE id=?',supplier.id),env)))fail(422,'There is no active eligible listing manager.');
  const ts=now();await db.batch([db.prepare("UPDATE commercial_rfqs SET supplier_id=?,updated_at=? WHERE id=? AND supplier_id IS NULL AND status='open' AND EXISTS(SELECT 1 FROM records rr JOIN users su ON su.id=? LEFT JOIN listing_managers lm ON lm.record_id=rr.id WHERE rr.id=commercial_rfqs.record_id AND rr.status='published' AND su.role IN ('supplier','company_admin') AND (lm.user_id=su.id OR (lm.user_id IS NULL AND rr.owner_id=su.id)))").bind(supplier.id,ts,id,supplier.id),db.prepare('INSERT INTO audit SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM commercial_rfqs WHERE id=? AND supplier_id=?) ON CONFLICT(id) DO NOTHING').bind('audit-assign-'+id,u.id,'commercial-rfq:assigned',id,ts,id,supplier.id)]);if((await one(db,'SELECT supplier_id FROM commercial_rfqs WHERE id=?',id))?.supplier_id!==supplier.id)fail(409,'The assignment changed; refresh.');return json({ok:true});
 }
 const updatePath=p.match(/^\/admin\/commercial\/listing-updates\/([^/]+)$/);
 if(updatePath&&method==='PATCH'){
  const u=await current(db,req,env,['admin']),id=updatePath[1],decision=str(body,'decision',1,20),note=str(body,'note',10,1000),x=await one(db,'SELECT * FROM listing_update_requests WHERE id=?',id);
  if(!x||x.status!=='pending')fail(409,'This revision is no longer pending.');
  if(!['applied','rejected'].includes(decision))fail(422,'Invalid review decision.');
  if(decision==='applied'&&(body.reviewed!==true||(await managerFor(db,x.record_id))?.id!==x.user_id))fail(422,'Confirm public content and current ownership.');
  const ts=now(),statements=[];
  if(decision==='applied')statements.push(db.prepare("UPDATE records SET summary=?,body=?,verified=0,updated_at=? WHERE id=? AND EXISTS(SELECT 1 FROM listing_update_requests WHERE id=? AND status='pending')").bind(x.summary,x.body,ts,x.record_id,id));
  statements.push(db.prepare("UPDATE listing_update_requests SET status=?,review_note=?,updated_at=? WHERE id=? AND status='pending'").bind(decision,note,ts,id),db.prepare('INSERT INTO audit VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING').bind('audit-listing-update-'+id,u.id,'listing-update:'+decision,id,ts));
  await db.batch(statements);return json({ok:true});
 }
 fail(404,'Commercial API endpoint not found.');
}

// Premium report contents are private server assets, never part of static site files.
const bundledReportAssets={};
const premiumCatalog={
 'FE-TI-2026-001':{title:'SECI BESS supplier empanelment',filename:'Fluxera_SECI_BESS_Supplier_Empanelment_Intelligence_2026-12-26_v2.1.pdf'},
 'FE-TI-2026-002':{title:'NGEL BESS EPC Tranche I',filename:'Fluxera_NGEL_BESS_Tranche_I_Public_Source_Intelligence_2026-12-29_v2.2.pdf'},
 'FE-TM-30D':{title:'Tender intelligence · 30-day monitoring access'},
 'FE-PI-REVIEW':{title:'Fluxera professional project review'},
 ...Object.fromEntries(legacyMembershipPlans.flatMap(p=>['monthly','annual'].map(b=>[memberSku(p.id,b),{title:p.name+' membership · '+b}]))),...Object.fromEntries(membershipPlans.map(p=>[memberSku(p.id,'annual'),{title:p.name+' membership · annual'}]))
};
const validOrderId=id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
const orderInsert=(db,id,sku,name,company,contact,notes)=>db.prepare("INSERT INTO premium_orders(id,sku,buyer_email,buyer_name,company,notes,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING").bind(id,sku,contact,name,company,notes,now(),now());
const today=()=>now().slice(0,10);
const safePayLink=s=>{if(!s)return '';try{const u=new URL(s);if(u.protocol==='https:'&&!u.username&&!u.password&&['rzp.io','razorpay.com','pay.razorpay.com','www.razorpay.com'].includes(u.hostname)&&!u.port)return u.href}catch{}fail(422,'Use a valid hosted Razorpay payment link or leave blank for an offline arrangement.');};
const orderForBuyer=async(db,req,env,id)=>{const u=await current(db,req,env);const o=await one(db,'SELECT p.* FROM premium_orders p WHERE p.id=? AND p.buyer_email=? AND '+membershipOrderOwnerSQL,id,u.email.toLowerCase(),u.id,u.id);if(!o)fail(404,'Order not found.');return [await logicalOrder(db,o,env),u]};
const assetKey=sku=>'premium/'+sku+'/'+(sku==='FE-TI-2026-002'?'2026-12-29-v2.2.pdf':'2026-12-26-v2.1.pdf');
async function assetAvailable(env,sku){
 if(env.REPORTS){if(await env.REPORTS.head(assetKey(sku)))return true;if(bundledReportAssets[sku]){await env.REPORTS.put(assetKey(sku),Uint8Array.from(atob(bundledReportAssets[sku]),c=>c.charCodeAt(0)),{httpMetadata:{contentType:'application/pdf'}});return true}}
 return !!bundledReportAssets[sku];
}
async function leadRows(db){
 const orders=await many(db,"SELECT 'order:'||p.id AS lead_key, 'Premium order' AS source,p.buyer_name AS name,p.company,p.buyer_email AS email,'' AS phone,CASE WHEN a.order_id IS NOT NULL THEN 'FE-PI-REVIEW' ELSE p.sku END AS subject,p.notes AS details,p.status AS source_status,p.created_at FROM premium_orders p LEFT JOIN project_order_accounts a ON a.order_id=p.id ORDER BY p.created_at DESC LIMIT 1000");
 const intakes=await many(db,"SELECT 'intake:'||id AS lead_key, CASE intent WHEN 'sell' THEN 'Supplier' ELSE 'Buyer' END AS source,name,company,email,phone,product AS subject,details,status AS source_status,created_at FROM marketplace_intakes ORDER BY created_at DESC LIMIT 1000");
 const survey=await many(db,"SELECT 'survey:'||s.id AS lead_key,'Website survey' AS source,s.name,s.company,s.email,'' AS phone,s.interest AS subject,s.challenge AS details,'received' AS source_status,s.created_at FROM visitor_surveys s WHERE s.consent=1 AND s.email<>'' AND NOT EXISTS (SELECT 1 FROM premium_orders p WHERE p.id=s.id) ORDER BY s.created_at DESC LIMIT 1000");
 const services=await many(db,"SELECT 'service:'||s.id AS lead_key,'Professional service' AS source,u.name,'' AS company,u.email,'' AS phone,s.service AS subject,s.scope AS details,s.status AS source_status,s.created_at FROM commercial_service_requests s JOIN users u ON u.id=s.user_id ORDER BY s.created_at DESC LIMIT 1000");
 const rfqs=await many(db,"SELECT 'rfq:'||f.id AS lead_key,'Account RFQ' AS source,u.name,'' AS company,u.email,'' AS phone,f.subject,f.requirements AS details,f.status AS source_status,f.created_at FROM commercial_rfqs f JOIN users u ON u.id=f.buyer_id ORDER BY f.created_at DESC LIMIT 1000");
 const states=Object.fromEntries((await many(db,'SELECT * FROM crm_lead_state')).map(s=>[s.lead_key,s]));
 const verified=Object.fromEntries((await many(db,'SELECT * FROM supplier_verification')).map(s=>[s.intake_id,s]));
 return [...orders,...intakes,...survey,...services,...rfqs].map(l=>({...l,stage:states[l.lead_key]?.stage||'new',note:states[l.lead_key]?.note||'',follow_up_on:states[l.lead_key]?.follow_up_on||'',verification:l.source==='Supplier'?verified[l.lead_key.slice(7)]||null:null})).sort((a,b)=>b.created_at.localeCompare(a.created_at));
}
// Optional merchant integration. Never activates without the owner's live server-side credentials.
// The buyer never supplies the payment ID or the settlement verdict.
const gatewayReady=env=>!demoMode(env)&&/^rzp_live_[A-Za-z0-9]+$/.test(env.RAZORPAY_KEY_ID||'')&&!!env.RAZORPAY_KEY_SECRET&&!!env.RAZORPAY_WEBHOOK_SECRET&&/^acc_[A-Za-z0-9]+$/.test(env.RAZORPAY_ACCOUNT_ID||'');
async function providerLink(env,linkId){
 if(!gatewayReady(env))fail(503,'Merchant verification is not configured.');
 if(!/^plink_[A-Za-z0-9]{5,80}$/.test(linkId))fail(422,'Enter the merchant Payment Link ID.');
 let response;try{response=await fetch('https://api.razorpay.com/v1/payment_links/'+encodeURIComponent(linkId),{headers:{Authorization:'Basic '+btoa(env.RAZORPAY_KEY_ID+':'+env.RAZORPAY_KEY_SECRET)},signal:AbortSignal.timeout(15000)})}catch{fail(503,'Merchant verification service temporarily unavailable.')}
 if(!response.ok)fail(422,'Merchant could not verify this payment link. Check the ID and account.');
 return response.json();
}
async function boundedBody(req,max){
 const length=req.headers.get('content-length');if(length&&Number(length)>max)fail(413,'Request too large.');
 const reader=req.body?.getReader();if(!reader)return new Uint8Array();
 const parts=[];let n=0;try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>max){try{await reader.cancel()}catch{}fail(413,'Request too large.')}parts.push(value)}}finally{reader.releaseLock()}
 const all=new Uint8Array(n);let offset=0;for(const part of parts){all.set(part,offset);offset+=part.byteLength}return all;
}
async function gatewayWebhook(req,env){
 if(!gatewayReady(env))fail(503,'Merchant verification is not configured.');
 if(req.method!=='POST')fail(405,'Method not allowed.');
 const sig=req.headers.get('x-razorpay-signature')||'';
 if(!/^[0-9a-f]{64}$/i.test(sig))fail(401,'Invalid webhook signature.');
 const raw=await boundedBody(req,100000);
 const key=await crypto.subtle.importKey('raw',textEncoder.encode(env.RAZORPAY_WEBHOOK_SECRET),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 const signature=Uint8Array.from(sig.match(/../g),h=>parseInt(h,16));
 if(!await crypto.subtle.verify('HMAC',key,signature,raw))fail(401,'Invalid webhook signature.');
 let event;try{event=JSON.parse(new TextDecoder().decode(raw));}catch{fail(422,'Invalid webhook payload.')}
 if(!event||typeof event!=='object'||Array.isArray(event))fail(422,'Invalid webhook payload.');
 if(event.account_id!==env.RAZORPAY_ACCOUNT_ID)fail(403,'Merchant account does not match.');
 if(event.event!=='payment_link.paid')return json({ok:true,ignored:true});
 const link=event.payload?.payment_link?.entity,payment=event.payload?.payment?.entity,providerOrder=event.payload?.order?.entity;
 if(!link||!payment||!providerOrder||!/^plink_[A-Za-z0-9]{5,80}$/.test(link.id||'')||!/^pay_[A-Za-z0-9]{5,80}$/.test(payment.id||''))fail(422,'Invalid paid event.');
 const db=env.DB,bound=await one(db,'SELECT * FROM gateway_payment_links WHERE provider_link_id=?',link.id);
 if(!bound)return json({ok:true,ignored:true}); // unrelated link; never unlock anything
 const o=await logicalOrder(db,await one(db,'SELECT * FROM premium_orders WHERE id=?',bound.order_id),env);if(!o)fail(409,'Order not found.');
 const a=bound.amount_paise;
 if(link.reference_id!==bound.reference_id||link.reference_id!==o.id||link.currency!=='INR'||link.status!=='paid'||link.amount!==a||link.amount_paid!==a||link.accept_partial===true||payment.currency!=='INR'||payment.amount!==a||payment.status!=='captured'||payment.captured!==true||payment.amount_refunded!==0||providerOrder.currency!=='INR'||providerOrder.amount!==a||providerOrder.amount_paid!==a||providerOrder.status!=='paid'||payment.order_id!==providerOrder.id||a!==o.amount_paise)fail(422,'Paid event does not match the exact accepted order and captured amount.');
 if(memberPaymentBlocked(o,env))fail(503,'Membership payments are not approved for production.');
 if(o.status==='paid'&&o.payment_ref===payment.id)return json({ok:true,duplicate:true});
 if(o.status!=='accepted'){await audit(db,null,'premium:merchant-payment-needs-review',o.id);return json({ok:true,review:true});}
 if(premiumCatalog[o.sku].filename&&!await assetAvailable(env,o.sku))fail(503,'Private report is not ready; retry event.');
 if(await one(db,'SELECT id FROM premium_orders WHERE payment_ref=?',payment.id))fail(409,'Payment reference has already been used.');
 const paid=now(),until=entitlementEnd(o.sku,paid);
 // Conditional update and unique payment reference make retries idempotent. No raw event or customer financial data is stored.
 const result=await run(db,"UPDATE premium_orders SET status='paid',payment_ref=?,paid_at=?,entitlement_until=?,verified_by=?,updated_at=? WHERE id=? AND status='accepted' AND amount_paise=?",payment.id,paid,until,'razorpay-webhook',paid,o.id,a);
 if((result.meta?.changes??result.changes??1)===0){const latest=await one(db,'SELECT status,payment_ref FROM premium_orders WHERE id=?',o.id);if(latest?.status==='paid'&&latest.payment_ref===payment.id)return json({ok:true,duplicate:true});await audit(db,null,'premium:merchant-payment-needs-review',o.id);return json({ok:true,review:true});}
 await audit(db,null,'premium:merchant-paid',o.id);
 return json({ok:true});
}
async function revenueApi(p,method,body,req,env){
 const db=env.DB;
 if(p==='/premium/requests'&&method==='POST'){
  const id=str(body,'id',36,36),sku=str(body,'sku',1,40);
  if(!validOrderId(id)||sku!=='FE-TM-30D'||body.consent!==true)fail(422,'Select the monitoring plan and confirm contact consent.');
  await orderInsert(db,id,sku,str(body,'name',2,100),str(body,'company',0,180),email(body.email),str(body,'notes',0,700)).run();
  return json({id,status:'received'},201);
 }
 if(p==='/premium/orders'&&method==='GET'){
  const u=await current(db,req,env);
  const orders=await many(db,'SELECT p.id,p.sku,p.status,p.amount_paise,p.terms,p.valid_until,p.payment_link,p.paid_at,p.entitlement_until,p.created_at FROM premium_orders p WHERE p.buyer_email=?'+' AND '+membershipOrderOwnerSQL+' ORDER BY p.created_at DESC LIMIT 200',u.email.toLowerCase(),u.id,u.id);
  const logical=await Promise.all(orders.map(o=>logicalOrder(db,o,env)));return json({orders:logical.map(o=>({...o,title:premiumCatalog[o.sku].title})),membership_payments_ready:membershipPaymentsReady(env)});
 }
 const match=p.match(/^\/premium\/orders\/([^/]+)\/(accept|download)$/);
 if(match){
  const [,id,action]=match;const [o,u]=await orderForBuyer(db,req,env,id);
  if(action==='accept'&&method==='POST'){
   if(memberPaymentBlocked(o,env))fail(503,'Membership payment collection is not yet enabled. Your non-binding request is saved.');
   if(o.status!=='quoted'||!o.valid_until||o.valid_until<today())fail(409,'Quotation expires or is unavailable. Request an updated quotation.');
   if(body.confirm!==true||body.amount_paise!==o.amount_paise||body.terms!==o.terms)fail(422,'Accept the exact current quotation and terms.');
   const result=await run(db,"UPDATE premium_orders SET status='accepted',updated_at=? WHERE id=? AND status='quoted' AND amount_paise=? AND terms=? AND valid_until>=? AND updated_at=?",now(),id,o.amount_paise,o.terms,today(),o.updated_at);if((result.meta?.changes??result.changes??1)===0)fail(409,'Quotation changed; reload and review the current offer.');
   await audit(db,u.id,'premium:accept',id);return json({ok:true});
  }
  if(action==='download'&&method==='GET'){
   if(o.status!=='paid'||!premiumCatalog[o.sku].filename)fail(403,'Confirmed payment for this report is required.');
   let pdf=env.REPORTS?await env.REPORTS.get(assetKey(o.sku)):null;
   const bytes=pdf?await pdf.arrayBuffer():bundledReportAssets[o.sku]?Uint8Array.from(atob(bundledReportAssets[o.sku]),c=>c.charCodeAt(0)):null;
   if(!bytes)fail(503,'Report is not yet available. Contact Fluxera for fulfilment.');
   await audit(db,u.id,'premium:download',id);
   return new Response(bytes,{headers:{'Content-Type':'application/pdf','Cache-Control':'private, no-store','Content-Disposition':'attachment; filename="'+premiumCatalog[o.sku].filename+'"','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'}});
  }
 }
 if(p==='/premium/monitor'&&method==='GET'){
  const u=await current(db,req,env);
  const active=await one(db,"SELECT entitlement_until FROM premium_orders WHERE buyer_email=? AND sku='FE-TM-30D' AND status='paid' AND entitlement_until>?"+' AND NOT EXISTS(SELECT 1 FROM membership_order_accounts m WHERE m.order_id=premium_orders.id) AND NOT EXISTS(SELECT 1 FROM project_order_accounts a WHERE a.order_id=premium_orders.id)'+' ORDER BY entitlement_until DESC LIMIT 1',u.email.toLowerCase(),now());
  const member=membershipEnabled(env)?await activeMembership(db,u,env):null;
  if(!active&&!member)fail(403,'An active paid monitoring subscription is required.');
  const day=new Date(Date.now()+330*60000).toISOString().slice(0,10);
  const rows=(await many(db,"SELECT * FROM records WHERE kind='tenders' AND status='published' AND demo=0 AND verified=1 ORDER BY updated_at DESC LIMIT 500")).map(record).map(r=>{
   const deadline=r.meta.deadline||'',checked=r.meta.verified_on||'',days=dateValid(deadline)?Math.round((Date.parse(deadline)-Date.parse(day))/86400000):null,age=dateValid(checked)?Math.round((Date.parse(day)-Date.parse(checked))/86400000):null;
   return {id:r.id,title:r.title,organisation:r.organisation,deadline,capacity:r.meta.capacity||'',source:safeExternal(r.meta.source),updated_at:r.updated_at,checked_on:checked,days_remaining:days,deadline_status:days===null?'unknown':days<0?'elapsed':days===0?'today':days<=7?'closing_soon':'upcoming',source_status:age===null||age<0||age>7?'recheck':'recent',review_note:r.meta.review_note||'',review_source:safeExternal(r.meta.review_source),submission_time:r.meta.submission_time||''};
  });
  return json({expires:active?.entitlement_until||member?.expires,as_of:day,items:rows.sort((a,b)=>(a.deadline||'9999').localeCompare(b.deadline||'9999'))});
 }
 if(p==='/admin/revenue'&&method==='GET'){
  await current(db,req,env,['admin']);
  const orders=await many(db,'SELECT p.*,g.provider_link_id FROM premium_orders p LEFT JOIN gateway_payment_links g ON g.order_id=p.id ORDER BY p.created_at DESC LIMIT 1000');
  const metrics=await one(db,"SELECT COUNT(*) AS orders, COALESCE(SUM(CASE WHEN status='paid' THEN amount_paise ELSE 0 END),0) AS paid_paise, SUM(CASE WHEN status='paid' THEN 1 ELSE 0 END) AS paid_count FROM premium_orders");
  const logical=await Promise.all(orders.map(o=>logicalOrder(db,o,env)));return json({orders:logical,metrics,gateway_ready:gatewayReady(env),membership_payments_ready:membershipPaymentsReady(env),leads:await leadRows(db),assets:await Promise.all(Object.keys(premiumCatalog).filter(k=>premiumCatalog[k].filename).map(async sku=>({sku,available:await assetAvailable(env,sku)})))});
 }
 const adminOrder=p.match(/^\/admin\/revenue\/orders\/([^/]+)$/);
 if(adminOrder&&method==='POST'){
  const u=await current(db,req,env,['admin']),id=adminOrder[1],o=await logicalOrder(db,await one(db,'SELECT * FROM premium_orders WHERE id=?',id),env);if(!o)fail(404,'Order not found.');
  const action=str(body,'action',1,20);
  if(action==='quote'){
   if(membershipSku(o.sku)){if(body.amount_paise!==o.amount_paise||body.terms!==o.terms||body.payment_link)fail(422,'Membership price and terms are fixed; payment links must be verified.');}
   if(!['requested','quoted'].includes(o.status))fail(409,'Only an open quotation can be updated.');
   const amount=body.amount_paise,valid=str(body,'valid_until',10,10),terms=str(body,'terms',10,2000),link=safePayLink(str(body,'payment_link',0,500));
   if(!Number.isSafeInteger(amount)||amount<1||amount>10000000000||!dateValid(valid)||valid<today())fail(422,'Enter a positive total in INR and a nonexpired validity date.');
   await run(db,"UPDATE premium_orders SET status='quoted',amount_paise=?,valid_until=?,terms=?,payment_link=?,updated_at=? WHERE id=? AND status IN ('requested','quoted')",amount,valid,terms,link,now(),id);
  } else if(action==='bind_gateway'){
   if(memberPaymentBlocked(o,env))fail(503,'Membership payments are not yet enabled.');
   if(o.status!=='accepted')fail(409,'Buyer must accept the quotation first.');
   if(body.confirm!==true)fail(422,'Confirm that this merchant link was created for the exact accepted order.');
   const linkId=str(body,'link_id',8,90),link=await providerLink(env,linkId);
   if(link.id!==linkId||link.reference_id!==o.id||link.currency!=='INR'||link.amount!==o.amount_paise||link.amount_paid!==0||link.accept_partial!==false||link.status!=='created')fail(422,'Merchant link must be unpaid, exact INR amount, no partial payments, with the Fluxera order UUID as its reference.');
   const url=safePayLink(link.short_url);if(!url)fail(422,'No verified hosted payment URL.');
   if(await one(db,'SELECT order_id FROM gateway_payment_links WHERE order_id=? OR provider_link_id=?',o.id,linkId))fail(409,'A merchant link is already bound. Review before making changes.');
   if(premiumCatalog[o.sku].filename&&!await assetAvailable(env,o.sku))fail(409,'Report is unavailable; do not collect payment.');
   await db.batch([db.prepare('INSERT INTO gateway_payment_links VALUES (?,?,?,?,?,?)').bind(o.id,linkId,o.id,o.amount_paise,u.id,now()),db.prepare("UPDATE premium_orders SET payment_link=?,updated_at=? WHERE id=? AND status='accepted'").bind(url,now(),o.id)]);
  } else if(action==='confirm'){
   if(membershipSku(o.sku))fail(403,'Membership activation requires verified merchant capture; manual payment confirmation is disabled.');
   if(o.status!=='accepted')fail(409,'Buyer must accept the quotation first.');
   if(o.amount_paise!==body.amount_paise||body.confirm!==true)fail(422,'Independently verify the exact payment amount and confirm receipt.');
   const ref=str(body,'payment_ref',5,180);if(await one(db,'SELECT id FROM premium_orders WHERE payment_ref=?',ref))fail(409,'Payment reference already used.');
   if(premiumCatalog[o.sku].filename&&!await assetAvailable(env,o.sku))fail(409,'Upload the report before confirming payment.');
   const paid=now(),until=entitlementEnd(o.sku,paid);
   try{await run(db,"UPDATE premium_orders SET status='paid',payment_ref=?,paid_at=?,entitlement_until=?,verified_by=?,updated_at=? WHERE id=? AND status='accepted'",ref,paid,until,u.id,paid,id)}catch{fail(409,'Payment reference already used or order changed.')}
  } else if(action==='cancel'){
   if(!['requested','quoted','accepted'].includes(o.status))fail(409,'Only unpaid orders can be cancelled.');
   const bound=await one(db,'SELECT provider_link_id FROM gateway_payment_links WHERE order_id=?',o.id);if(bound){const link=await providerLink(env,bound.provider_link_id);if(!['cancelled','expired'].includes(link.status)||link.amount_paid!==0)fail(409,'Cancel the unpaid merchant link in the merchant dashboard, then verify cancellation before cancelling the order.');}
   await run(db,"UPDATE premium_orders SET status='cancelled',updated_at=? WHERE id=? AND status IN ('requested','quoted','accepted')",now(),id);
  } else if(action==='refund'){
   if(o.status!=='paid'||body.confirm!==true)fail(422,'Confirm the external refund before revoking access.');
   await run(db,"UPDATE premium_orders SET status='refunded',updated_at=? WHERE id=? AND status='paid'",now(),id);
  } else fail(422,'Invalid order action.');
  await audit(db,u.id,'premium:'+action,id);return json({ok:true});
 }
 const lead=p.match(/^\/admin\/revenue\/leads\/([^/]+)$/);
 if(lead&&method==='POST'){
  const u=await current(db,req,env,['admin']),key=decodeURIComponent(lead[1]),row=(await leadRows(db)).find(l=>l.lead_key===key);if(!row)fail(404,'Lead not found.');
  const stage=str(body,'stage',1,20),note=str(body,'note',0,2000),follow=str(body,'follow_up_on',0,10);
  if(!['new','qualified','contacted','proposal','won','lost'].includes(stage)||(follow&&!dateValid(follow)))fail(422,'Invalid lead stage or follow-up date.');
  await run(db,'INSERT INTO crm_lead_state VALUES (?,?,?,?,?,?) ON CONFLICT(lead_key) DO UPDATE SET stage=excluded.stage,note=excluded.note,follow_up_on=excluded.follow_up_on,updated_by=excluded.updated_by,updated_at=excluded.updated_at',key,stage,note,follow||null,u.id,now());
  await audit(db,u.id,'crm:stage',key);return json({ok:true});
 }
 const verification=p.match(/^\/admin\/revenue\/suppliers\/([^/]+)$/);
 if(verification&&method==='POST'){
  const u=await current(db,req,env,['admin']),id=verification[1];if(!await one(db,"SELECT id FROM marketplace_intakes WHERE id=? AND intent='sell'",id))fail(404,'Supplier not found.');
  const status=str(body,'status',1,20),note=str(body,'evidence_note',10,2000);if(!['in_review','verified','rejected'].includes(status)||status==='verified'&&body.confirm!==true)fail(422,'Document the review and confirm independently checked evidence.');
  await run(db,'INSERT INTO supplier_verification VALUES (?,?,?,?,?) ON CONFLICT(intake_id) DO UPDATE SET status=excluded.status,evidence_note=excluded.evidence_note,checked_by=excluded.checked_by,updated_at=excluded.updated_at',id,status,note,u.id,now());await audit(db,u.id,'supplier:verification',id);return json({ok:true});
 }
 fail(404,'Endpoint not found.');
}

// The logical checkpoint lives only in a private R2 binding and is encrypted
// with a separate server-only AES-GCM key. No public or MCP response contains rows.
export const RECOVERY_TABLES_V10=['users','site_identities','records','saved','alerts','enquiries','newsletter','audit','visitor_surveys','marketplace_intakes','marketplace_publications','marketplace_request_targets','marketplace_matches','listing_claims','listing_managers','commercial_rfqs','commercial_quotes','commercial_service_requests','listing_update_requests','premium_orders','crm_lead_state','supplier_verification','gateway_payment_links','tender_source_reviews','release_state'];
export const RECOVERY_TABLES_V11=[...RECOVERY_TABLES_V10,'membership_order_accounts','membership_seller_intakes','membership_report_claims'];
export const RECOVERY_TABLES_V13=[...RECOVERY_TABLES_V11,'project_workspaces','project_order_accounts'];
export const RECOVERY_TABLES=[...RECOVERY_TABLES_V13,'membership_annual_offers','solar_protection_enrollments'];
export const recoveryTablesForVersion=v=>v==='0010'?RECOVERY_TABLES_V10:v==='0011'?RECOVERY_TABLES_V11:v==='0013'?RECOVERY_TABLES_V13:v==='0014'?RECOVERY_TABLES:null;
const RECOVERY_SCHEMA='0014',MAX_RECOVERY_ROWS=4000,MAX_RECOVERY_BYTES=6*1024*1024;
const recoveryReady=env=>!demoMode(env)&&!!env.REPORTS&&/^[a-f0-9]{64}$/i.test(env.FLUXERA_RECOVERY_KEY||'');
async function recoveryKey(env){
 if(!recoveryReady(env))fail(503,'Private recovery storage or encryption is not configured.');
 const bytes=Uint8Array.from(env.FLUXERA_RECOVERY_KEY.match(/../g),x=>parseInt(x,16));
 return crypto.subtle.importKey('raw',bytes,{name:'AES-GCM'},false,['encrypt','decrypt']);
}
const recoveryObject=id=>'private-recovery/v1/'+id+'.enc';
const recoveryDigest=async bytes=>hex(await crypto.subtle.digest('SHA-256',bytes));
async function readRecoveryObject(env,id){
 const key=await recoveryKey(env),object=await env.REPORTS.get(recoveryObject(id));
 if(!object)fail(404,'Recovery checkpoint object not found.');
 if(object.size>MAX_RECOVERY_BYTES+1024)fail(409,'Checkpoint size exceeds the current validator.');
 const encoded=new Uint8Array(await object.arrayBuffer());
 if(encoded.length<29||encoded.length>MAX_RECOVERY_BYTES+1024)fail(409,'Invalid checkpoint length.');
 let snapshot;try{
  const decoded=await crypto.subtle.decrypt({name:'AES-GCM',iv:encoded.subarray(0,12),additionalData:textEncoder.encode(id)},key,encoded.subarray(12));
  snapshot=JSON.parse(new TextDecoder().decode(decoded));
 }catch{fail(409,'Checkpoint authentication or decryption failed. Preserve the original object and verify key access.');}
 const tables=recoveryTablesForVersion(snapshot.version);if(!tables||snapshot.id!==id||!snapshot.tables||Object.keys(snapshot.tables).length!==tables.length||tables.some(t=>!Array.isArray(snapshot.tables[t])))fail(409,'Checkpoint schema or tables do not match.');
 const counts=Object.fromEntries(tables.map(t=>[t,snapshot.tables[t].length]));
 if(Object.values(counts).reduce((a,b)=>a+b,0)>MAX_RECOVERY_ROWS)fail(409,'Checkpoint row bound exceeded.');
 return {encoded,snapshot,counts,checksum:await recoveryDigest(encoded)};
}
function recoveryPublic(r){return {id:r.id,created_at:r.created_at,verified_at:r.verified_at,bytes:r.bytes,checksum:r.checksum,schema_version:r.schema_version,counts:JSON.parse(r.counts)}}
async function verifyRecoveryCheckpoint(env,id){
 if(!/^rec-[a-f0-9]{64}$/.test(id))fail(422,'Invalid recovery checkpoint ID.');
 const r=await one(env.DB,'SELECT * FROM recovery_checkpoints WHERE id=?',id);
 if(!r)fail(404,'Recovery checkpoint not found.');
 const v=await readRecoveryObject(env,id);
 if(r.schema_version!==v.snapshot.version||r.checksum!==v.checksum||r.bytes!==v.encoded.length||r.counts!==JSON.stringify(v.counts))fail(409,'Checkpoint differs from its stored manifest.');
 const checked=now();await run(env.DB,'UPDATE recovery_checkpoints SET verified_at=? WHERE id=?',checked,id);
 return {...recoveryPublic({...r,verified_at:checked}),integrity:'verified',restore:'not_performed'};
}
async function createRecoveryCheckpoint(env,owner,key){
 if(!recoveryReady(env))fail(503,'Private recovery storage or encryption is not configured.');
 const db=env.DB,id='rec-'+await digest('fluxera-recovery-v1:'+key.toLowerCase()),objectKey=recoveryObject(id);
 const existing=await one(db,'SELECT id FROM recovery_checkpoints WHERE id=?',id);
 if(existing)return {...await verifyRecoveryCheckpoint(env,id),already_exists:true};
 const count=await one(db,"SELECT count(*) AS n FROM recovery_checkpoints WHERE created_at>=?",new Date(Date.now()-86400000).toISOString());
 if(count.n>=8)fail(429,'Recovery checkpoint limit reached; use an existing checkpoint or provider export.');
 // Batch is read-only and uses one consistent transaction on the D1 binding.
 const pre=await db.batch(RECOVERY_TABLES.map(t=>db.prepare('SELECT COUNT(*) AS n FROM '+t)));
 if(pre.reduce((n,r)=>n+Number(r.results?.[0]?.n??MAX_RECOVERY_ROWS+1),0)>MAX_RECOVERY_ROWS)fail(409,'Database exceeds bounded checkpoint size. Use a managed database export.');
 const body=await one(db,"SELECT COALESCE(SUM(LENGTH(body)+LENGTH(meta)),0) AS n FROM records");
 if(body.n>MAX_RECOVERY_BYTES/2)fail(409,'Catalogue exceeds bounded checkpoint size. Use a managed database export.');
 const tables=Object.fromEntries((await db.batch(RECOVERY_TABLES.map(t=>db.prepare(t==='users'?"SELECT id,name,email,'sso-only' AS password,role,created_at FROM users LIMIT 4001":'SELECT * FROM '+t+' LIMIT 4001')))).map((r,i)=>[RECOVERY_TABLES[i],r.results||[]]));
 if(Object.values(tables).reduce((n,r)=>n+r.length,0)>MAX_RECOVERY_ROWS)fail(409,'Database grew during backup. Use a managed export.');
 const snapshot={id,version:RECOVERY_SCHEMA,createdAt:now(),tables,excluded:['sessions','rate_limits','recovery_checkpoints'],scope:'Business data; passwords disabled; schema migrations required for restore.'};
 const plain=textEncoder.encode(JSON.stringify(snapshot));if(plain.length>MAX_RECOVERY_BYTES)fail(409,'Checkpoint size exceeds bounded limit. Use managed database export.');
 const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:textEncoder.encode(id)},await recoveryKey(env),plain));
 const encoded=new Uint8Array(iv.length+cipher.length);encoded.set(iv);encoded.set(cipher,iv.length);
 // Conditional creation avoids overwriting a checkpoint on a retry.
 await env.REPORTS.put(objectKey,encoded,{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:'application/octet-stream'}});
 const v=await readRecoveryObject(env,id),ts=now();
 await db.batch([db.prepare("INSERT INTO recovery_checkpoints VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING").bind(id,objectKey,v.checksum,v.encoded.length,JSON.stringify(v.counts),RECOVERY_SCHEMA,v.snapshot.createdAt,ts,owner.id),db.prepare("INSERT INTO audit VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING").bind('audit-'+id,owner.id,'recovery-checkpoint:created',id,ts)]);
 return {...await verifyRecoveryCheckpoint(env,id),already_exists:false};
}
async function operationsOwner(req,env){
 if(demoMode(env))fail(403,'Hosted owner access only.');
 const u=await current(env.DB,req,env,['admin']);
 if(!env.OWNER_EMAIL||u.email.toLowerCase()!==env.OWNER_EMAIL.trim().toLowerCase())fail(403,'Verified Site owner access required.');
 return u;
}
const sandboxReady=env=>!demoMode(env)&&/^rzp_test_[A-Za-z0-9]+$/.test(env.RAZORPAY_TEST_KEY_ID||'')&&!!env.RAZORPAY_TEST_KEY_SECRET;
async function sandboxLinkCheck(env,linkId,expected){
 if(!sandboxReady(env))fail(503,'Merchant test credentials are not configured.');
 if(!/^plink_[A-Za-z0-9]{5,80}$/.test(linkId)||!Number.isSafeInteger(expected)||expected<100||expected>1000000000)fail(422,'Enter a test Payment Link ID and expected INR paise.');
 let response;try{response=await fetch('https://api.razorpay.com/v1/payment_links/'+encodeURIComponent(linkId),{headers:{Authorization:'Basic '+btoa(env.RAZORPAY_TEST_KEY_ID+':'+env.RAZORPAY_TEST_KEY_SECRET)},signal:AbortSignal.timeout(15000)})}catch{fail(503,'Merchant test API unavailable.');}
 if(!response.ok)fail(422,'Test link was not found in the configured test account.');
 const v=await response.json();if(v.id!==linkId||v.currency!=='INR'||v.amount!==expected||v.accept_partial!==false)fail(422,'Test link amount, identity, currency or partial-payment mode does not match.');
 return {mode:'test',link_id:linkId,amount_paise:expected,amount_paid_paise:Number.isSafeInteger(v.amount_paid)?v.amount_paid:0,status:String(v.status||'unknown'),checkout_paid:v.status==='paid'&&v.amount_paid===expected,production_order_changed:false};
}
async function operationsApi(p,method,body,req,env){
 const owner=await operationsOwner(req,env);
 if(p==='/admin/operations'&&method==='GET'){
  const checkpoints=await many(env.DB,'SELECT * FROM recovery_checkpoints ORDER BY created_at DESC LIMIT 30');
  return json({recovery_ready:recoveryReady(env),sandbox_ready:sandboxReady(env),live_gateway_ready:gatewayReady(env),checkpoints:checkpoints.map(recoveryPublic)});
 }
 if(p==='/admin/operations/checkpoints'&&method==='POST'){
  if(body.confirm!==true)fail(422,'Confirm creation of a private encrypted recovery checkpoint.');
  return json(await createRecoveryCheckpoint(env,owner,str(body,'key',3,180)),201);
 }
 const match=p.match(/^\/admin\/operations\/checkpoints\/(rec-[a-f0-9]{64})\/(verify|download)$/);
 if(match){
  if(match[2]==='verify'&&method==='POST')return json(await verifyRecoveryCheckpoint(env,match[1]));
  if(match[2]==='download'&&method==='GET'){
   const r=await one(env.DB,'SELECT * FROM recovery_checkpoints WHERE id=?',match[1]);
   if(!r)fail(404,'Recovery checkpoint not found.');
   const v=await readRecoveryObject(env,match[1]);if(v.checksum!==r.checksum)fail(409,'Checkpoint differs from its manifest.');
   await audit(env.DB,owner.id,'recovery-checkpoint:encrypted-export',r.id);
   return new Response(v.encoded,{headers:{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="'+r.id+'.enc"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  }
 }
 if(p==='/admin/operations/sandbox-link'&&method==='POST')return json(await sandboxLinkCheck(env,str(body,'link_id',8,85),body.expected_paise));
 fail(404,'Operations endpoint not found.');
}
// Private project workflow; ownership and optimistic revision checks are server-side.
// Only an explicitly reviewed scope is submitted for a professional service quotation.
function projectData(raw){try{return validateProjectDraft(raw)}catch(e){fail(422,e.message)}}
function projectRevision(body){if(!Number.isSafeInteger(body.revision)||body.revision<1)fail(422,'A valid saved project revision is required.');return body.revision}
async function ownedProject(db,u,id){if(!validOrderId(id))fail(404,'Project not found.');const r=await one(db,'SELECT * FROM project_workspaces WHERE id=? AND user_id=?',id,u.id);if(!r)fail(404,'Project not found.');return r}
function projectPublic(r){return {id:r.id,revision:r.revision,status:r.status,data:JSON.parse(r.data_json),decision:r.decision,decision_note:r.decision_note,decided_at:r.decided_at,created_at:r.created_at,updated_at:r.updated_at}}
async function pinProjectTender(db,d,previous){
 const id=d.tender.recordId;if(!id)return d;
 const r=await one(db,"SELECT id,title,meta FROM records WHERE id=? AND kind='tenders' AND status='published' AND verified=1 AND demo=0",id);
 if(!r){if(previous?.tender.recordId===id){d.tender.reference=previous.tender.reference;d.tender.source=previous.tender.source;return d}fail(422,'Choose a currently published, verified Fluxera tender or clear the selection.')}
 const meta=JSON.parse(r.meta||'{}');d.tender.reference=String(meta.reference||r.title).slice(0,180);const source=String(meta.source||'');try{const u=new URL(source);d.tender.source=u.protocol==='https:'&&!u.username&&!u.password?source.slice(0,500):''}catch{d.tender.source=''};return d;
}
async function projectView(db,u,r){
 const orders=await many(db,"SELECT a.order_id,a.project_revision,a.created_at,a.delivered_at,o.status,o.amount_paise,o.paid_at,o.notes AS shared_scope,CASE WHEN o.status='paid' THEN a.delivered_text ELSE '' END AS delivered_text,CASE WHEN o.status='paid' THEN a.reviewer ELSE '' END AS reviewer,CASE WHEN o.status='paid' THEN a.evidence_ref ELSE '' END AS evidence_ref FROM project_order_accounts a JOIN premium_orders o ON o.id=a.order_id WHERE a.project_id=? AND a.user_id=? ORDER BY a.created_at DESC LIMIT 100",r.id,u.id);
 const history=await many(db,"SELECT action,created_at FROM audit WHERE target_id=? AND actor_id=? AND action LIKE 'project:%' ORDER BY created_at DESC,id DESC LIMIT 50",r.id,u.id);
 return {...projectPublic(r),orders,history};
}
async function projectsApi(p,method,body,req,env){
 const db=env.DB;
 if(p==='/admin/project-orders'&&method==='GET'){
  await current(db,req,env,['admin']);
  const rows=await many(db,"SELECT a.order_id,a.project_id,a.project_revision,a.created_at,a.delivered_at,a.reviewer,a.evidence_ref,o.status,o.buyer_name,o.buyer_email,o.amount_paise,o.notes AS shared_scope FROM project_order_accounts a JOIN premium_orders o ON o.id=a.order_id ORDER BY a.created_at DESC LIMIT 200");
  return json({orders:rows});
 }
 const delivery=p.match(/^\/admin\/project-orders\/([^/]+)\/deliver$/);
 if(delivery&&method==='POST'){
  const owner=await current(db,req,env,['admin']),id=delivery[1];if(!validOrderId(id))fail(404,'Review order not found.');
  const r=await one(db,"SELECT a.order_id,a.delivered_at,o.status FROM project_order_accounts a JOIN premium_orders o ON o.id=a.order_id WHERE a.order_id=?",id);
  if(!r)fail(404,'Review order not found.');if(r.status!=='paid'||r.delivered_at)fail(409,'A verified paid order with no prior delivery is required.');
  if(body.confirm!==true)fail(422,'Confirm that the written findings are complete and ready to deliver.');
  const findings=str(body,'findings',30,12000),reviewer=str(body,'reviewer',2,180),evidence=str(body,'evidence_ref',5,1000),ts=now();
  const result=await run(db,"UPDATE project_order_accounts SET delivered_text=?,reviewer=?,evidence_ref=?,delivered_at=? WHERE order_id=? AND delivered_at IS NULL AND EXISTS(SELECT 1 FROM premium_orders WHERE id=? AND status='paid')",findings,reviewer,evidence,ts,id,id);
  if((result.meta?.changes??result.changes??0)!==1)fail(409,'Order status changed. Refresh before delivery.');
  await audit(db,owner.id,'project-review:delivered',id);return json({ok:true,delivered_at:ts});
 }
 if(!p.startsWith('/projects')||p.startsWith('/projects-other'))fail(404,'Not found.');
 const u=await current(db,req,env);
 if(p==='/projects'&&method==='GET'){
  const rows=await many(db,'SELECT * FROM project_workspaces WHERE user_id=? ORDER BY updated_at DESC LIMIT 50',u.id);
  return json({projects:rows.map(r=>({id:r.id,title:JSON.parse(r.data_json).title,application:JSON.parse(r.data_json).application,revision:r.revision,status:r.status,decision:r.decision,updated_at:r.updated_at})),gateway_ready:gatewayReady(env)});
 }
 if(p==='/projects'&&method==='POST'){
  const id=str(body,'id',36,36);if(!validOrderId(id))fail(422,'Invalid project request ID.');
  const existing=await one(db,'SELECT * FROM project_workspaces WHERE id=? AND user_id=?',id,u.id);if(existing)return json(projectPublic(existing));
  const d=await pinProjectTender(db,projectData(body.data),null),ts=now();
  const result=await run(db,"INSERT INTO project_workspaces(id,user_id,data_json,created_at,updated_at) SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM project_workspaces WHERE user_id=?)<50 ON CONFLICT(id) DO NOTHING",id,u.id,JSON.stringify(d),ts,ts,u.id);
  const saved=await one(db,'SELECT * FROM project_workspaces WHERE id=? AND user_id=?',id,u.id);if(!saved)fail(409,'Project could not be created or the 50-project account limit is reached.');
  if((result.meta?.changes??result.changes??0)===1)await audit(db,u.id,'project:created',id);
  return json(projectPublic(saved),201);
 }
 const match=p.match(/^\/projects\/([^/]+)(?:\/(decision|archive|order))?$/);if(!match)fail(404,'Project not found.');
 const [,id,action]=match,r=await ownedProject(db,u,id);
 if(!action&&method==='GET'){const out=await projectView(db,u,r);return json({...out,gateway_ready:gatewayReady(env)})}
 if(!action&&method==='PATCH'){
  const revision=projectRevision(body);if(r.status!=='active'||r.revision!==revision)fail(409,'Project or revision changed. Reopen the latest saved version.');
  const d=await pinProjectTender(db,projectData(body.data),JSON.parse(r.data_json)),encoded=JSON.stringify(d);if(encoded===r.data_json)return json(projectPublic(r));
  const ts=now(),result=await run(db,"UPDATE project_workspaces SET data_json=?,revision=revision+1,decision='undecided',decision_note='',decided_at=NULL,updated_at=? WHERE id=? AND user_id=? AND status='active' AND revision=?",encoded,ts,id,u.id,revision);
  if((result.meta?.changes??result.changes??0)!==1)fail(409,'Project changed. Reopen the latest version.');
  await audit(db,u.id,'project:saved-v'+(revision+1),id);return json(projectPublic(await ownedProject(db,u,id)));
 }
 if(action==='archive'&&method==='POST'){
  const revision=projectRevision(body),status=body.archived===true?'archived':'active';if(typeof body.archived!=='boolean'||body.confirm!==true)fail(422,'Confirm the archive or restore action.');
  if(r.revision!==revision)fail(409,'Project changed. Refresh.');if(r.status===status)return json(projectPublic(r));
  const result=await run(db,"UPDATE project_workspaces SET status=?,revision=revision+1,updated_at=? WHERE id=? AND user_id=? AND revision=?",status,now(),id,u.id,revision);
  if((result.meta?.changes??result.changes??0)!==1)fail(409,'Project changed. Refresh.');
  await audit(db,u.id,'project:'+status,id);return json(projectPublic(await ownedProject(db,u,id)));
 }
 if(action==='decision'&&method==='POST'){
  const revision=projectRevision(body),decision=body.decision,note=str(body,'note',10,1000);
  if(r.status!=='active'||r.revision!==revision)fail(409,'Save and reopen the current project before recording a decision.');
  if(body.confirm!==true||!['hold','request_review','no_go'].includes(decision))fail(422,'Confirm an allowed customer screening decision. This is not procurement or engineering approval.');
  const ts=now(),result=await run(db,"UPDATE project_workspaces SET decision=?,decision_note=?,decided_at=?,revision=revision+1,updated_at=? WHERE id=? AND user_id=? AND revision=? AND status='active'",decision,note,ts,ts,id,u.id,revision);
  if((result.meta?.changes??result.changes??0)!==1)fail(409,'Project changed. Refresh.');
  await audit(db,u.id,'project:decision-'+decision,id);return json(projectPublic(await ownedProject(db,u,id)));
 }
 if(action==='order'&&method==='POST'){
  const revision=projectRevision(body);if(body.confirm!==true)fail(422,'Confirm the displayed limited project scope for a non-binding quotation.');
  const existing=await one(db,"SELECT a.order_id,o.status,o.notes AS shared_scope FROM project_order_accounts a JOIN premium_orders o ON o.id=a.order_id WHERE a.project_id=? AND a.user_id=? AND a.project_revision=?",id,u.id,revision);
  if(existing){if(body.shared_scope!==existing.shared_scope)fail(409,'A quotation already exists for this revision with a different scope.');return json(existing);}
  if(r.status!=='active'||r.revision!==revision)fail(409,'Save and reopen the current project before requesting a quotation.');
  let scope;try{scope=projectQuoteScope(JSON.parse(r.data_json),body.requested)}catch(e){fail(422,e.message)}
  if(body.shared_scope!==scope)fail(422,'Review and confirm the exact current scope before submission.');
  const oid=uid(),ts=now();
  // The legacy physical SKU is a schema-compatible carrier, identical to the existing membership technique.
  // A mandatory account-owned mapping determines the logical service SKU; it never grants report or monitoring entitlement.
  const statements=[
   db.prepare("INSERT INTO premium_orders(id,sku,buyer_email,buyer_name,company,notes,created_at,updated_at) SELECT ?,'FE-TM-30D',?,?,'',?,?,? WHERE EXISTS(SELECT 1 FROM project_workspaces WHERE id=? AND user_id=? AND revision=? AND status='active') AND NOT EXISTS(SELECT 1 FROM project_order_accounts WHERE project_id=? AND project_revision=?)").bind(oid,u.email.toLowerCase(),u.name,scope,ts,ts,id,u.id,revision,id,revision),
   db.prepare("INSERT INTO project_order_accounts(order_id,project_id,user_id,project_revision,created_at) SELECT id,?,?,?,? FROM premium_orders WHERE id=? AND buyer_email=? AND created_at=?").bind(id,u.id,revision,ts,oid,u.email.toLowerCase(),ts),
   db.prepare("INSERT INTO audit SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM project_order_accounts WHERE order_id=?)").bind('audit-project-order-'+oid,u.id,'project:review-quote-requested',id,ts,oid)
  ];
  await db.batch(statements);
  const order=await one(db,"SELECT a.order_id,o.status,o.notes AS shared_scope FROM project_order_accounts a JOIN premium_orders o ON o.id=a.order_id WHERE a.project_id=? AND a.user_id=? AND a.project_revision=?",id,u.id,revision);
  if(!order)fail(409,'Project changed; reopen it before requesting a quotation.');if(order.shared_scope!==scope)fail(409,'A quotation already exists for this revision with a different scope.');return json(order,201);
 }
 fail(404,'Project operation not found.');
}

async function handle(req,env){const db=env.DB,url=new URL(req.url),p=url.pathname.replace(/^\/api/,'').replace(/\/$/,'')||'/',method=req.method;if(p==='/health'&&method==='GET'){try{await seed(db,env);const probe=await one(db,'SELECT 1 AS ready');if(probe?.ready!==1)fail(503,'Database unavailable.');}catch{fail(503,'Database unavailable.');}return json({ok:true,demo:demoMode(env),database:'D1'});}await seed(db,env);
 if(!['GET','HEAD','OPTIONS'].includes(method)){const origin=req.headers.get('origin'),site=req.headers.get('sec-fetch-site');if((origin&&origin!==url.origin)||site==='cross-site')fail(403,'Cross-origin request rejected.');}
 if(!demoMode(env)&&!['GET','HEAD','OPTIONS'].includes(method)){const window=Math.floor(Date.now()/60000),bucket=await digest((req.headers.get('cf-connecting-ip')||'shared')+':'+(['/newsletter','/survey','/marketplace-intakes','/report-requests','/premium/requests'].includes(p)?p:'mutation')+':'+window);await run(db,'INSERT INTO rate_limits VALUES (?,?,1) ON CONFLICT(bucket) DO UPDATE SET count=count+1',bucket,window);const count=await one(db,'SELECT count FROM rate_limits WHERE bucket=?',bucket);if(count.count>(['/newsletter','/survey','/marketplace-intakes','/report-requests','/premium/requests'].includes(p)?10:60))fail(429,'Too many requests; wait a minute.');await run(db,'DELETE FROM rate_limits WHERE window<?',window-60);}
 if(p==='/webhooks/razorpay')return gatewayWebhook(req,env);
 let body={};const jsonRequest=/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||'');if(['POST','PUT','PATCH'].includes(method)&&req.body&&!jsonRequest)fail(415,'Use application/json for request bodies.');if(['POST','PUT','PATCH'].includes(method)&&jsonRequest){try{const raw=new TextDecoder().decode(await boundedBody(req,80000));body=JSON.parse(raw);if(!body||typeof body!=='object'||Array.isArray(body))fail(422,'Invalid request.');}catch(e){if(e instanceof HttpError)throw e;fail(422,'Invalid request JSON.');}}
 if(method==='POST'&&['/login','/register','/newsletter','/survey','/marketplace-intakes','/report-requests','/premium/requests'].includes(p)){const k=(req.headers.get('cf-connecting-ip')||'local')+p,t=Date.now();let q=(throttles.get(k)||[]).filter(x=>t-x<60000);if(q.length>=20)fail(429,'Too many requests; wait one minute.');throttles.set(k,[...q,t]);if(throttles.size>5000)throttles.clear();}
 if(p==='/solar-protection'||p.startsWith('/solar-protection/'))return solarProtectionApi(p,method,body,req,env);
 if(p==='/membership'||p.startsWith('/membership/'))return membershipApi(p,method,body,req,env);
 if(p.startsWith('/admin/operations'))return operationsApi(p,method,body,req,env);
 if(p.startsWith('/premium/')||p.startsWith('/admin/revenue'))return revenueApi(p,method,body,req,env);
 if(p==='/projects'||p.startsWith('/projects/')||p==='/admin/project-orders'||p.startsWith('/admin/project-orders/'))return projectsApi(p,method,body,req,env);
 if(p.startsWith('/commercial/')||p==='/admin/commercial'||p.startsWith('/admin/commercial/'))return commercialApi(p,method,body,req,env);
 if(p==='/supplier-directory'&&method==='GET'){const user=await current(db,req,env);await requireMember(db,user,env);return json({brands:buildSupplierDirectory(sourcedProducts,await replacedReferenceIds(db)),scope:'Catalogue references only; no supplier approval or legal entity verification implied.'});}
 if(p==='/marketplace-reference-visibility'&&method==='GET'){return json({replaced:await replacedReferenceIds(db)});}
 
 if(p==='/session'&&method==='GET'){try{return json({user:pub(await current(db,req,env)),demo:demoMode(env),authMode:demoMode(env)?'password':'chatgpt'})}catch(e){if(e.status===401)return json({user:null,demo:demoMode(env),authMode:demoMode(env)?'password':'chatgpt'});throw e}}
 if(p==='/register'&&method==='POST'){if(!demoMode(env))fail(403,'Use Sign in with ChatGPT to create an account.');let e=email(body.email),name=str(body,'name',2,100),password=str(body,'password',8,128),role=body.role||'buyer';if(!['supplier','buyer'].includes(role))fail(422,'Invalid role.');if(await one(db,'SELECT id FROM users WHERE email=?',e))fail(409,'An account with that email already exists.');let u={id:uid(),name,email:e,role};await run(db,'INSERT INTO users VALUES (?,?,?,?,?,?)',u.id,name,e,await passwordHash(password),role,now());await audit(db,u.id,'register',u.id);return loginSession(db,u,201);}
 if(p==='/login'&&method==='POST'){if(!demoMode(env))fail(403,'Use Sign in with ChatGPT.');const password=str(body,'password',1,128),u=await one(db,'SELECT * FROM users WHERE email=?',email(body.email));if(!u||!equal(await passwordHash(password,u.password.split(':')[0]),u.password))fail(401,'Incorrect email or password.');return loginSession(db,u);}
 if(p==='/profile'&&method==='POST'){const u=await current(db,req,env);if(!['buyer','supplier'].includes(u.role)||!['buyer','supplier'].includes(body.role))fail(403,'Role change not permitted.');if(body.role==='supplier'&&membershipEnabled(env))await requireMember(db,u,env);await run(db,'UPDATE users SET role=? WHERE id=?',body.role,u.id);await audit(db,u.id,'profile:'+body.role,u.id);return json({user:pub({...u,role:body.role})});}
 if(p==='/logout'&&method==='POST'){await run(db,'DELETE FROM sessions WHERE token=?',await digest(cookie(req)));return json({ok:true},200,{'Set-Cookie':'fluxera_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0'});}
 if(p==='/search'&&method==='GET'){const kind=url.searchParams.get('kind')||null;if(kind&&!KINDS.includes(kind))fail(422,'Invalid module.');const {limit,offset}=publicPageParams(url,200);if(kind)await requireKind(db,req,env,kind);const [rawW,args]=where(kind,url,env),w=membershipEnabled(env)&&!kind&&!await membershipForRequest(req,env)?rawW+" AND kind NOT IN ('recycling','companies')":rawW,[order,rankArgs]=searchOrder(url);const rows=await many(db,`SELECT * FROM records WHERE ${w} ORDER BY ${order} LIMIT ? OFFSET ?`,...args,...rankArgs,limit+1,offset);return json({items:rows.slice(0,limit).map(publicRecord),next_offset:rows.length>limit?offset+limit:null});}
 const match=p.match(/^\/catalog\/([^/]+)(?:\/([^/]+))?$/);if(match&&method==='GET'){const [,kind,id]=match;if(!KINDS.includes(kind))fail(404,'Module not found.');await requireKind(db,req,env,kind);if(id){const r=await one(db,"SELECT * FROM records WHERE kind=? AND id=? AND status='published' AND (demo=0 OR ?=1)",kind,id,+demoMode(env));if(!r)fail(404,'Listing not found.');return json(publicRecord(r));}const {limit,offset}=publicPageParams(url,250);const [w,args]=where(kind,url,env),[order,rankArgs]=searchOrder(url),rows=await many(db,`SELECT * FROM records WHERE ${w} ORDER BY ${order} LIMIT ? OFFSET ?`,...args,...rankArgs,limit+1,offset),f=await many(db,"SELECT DISTINCT category,location FROM records WHERE kind=? AND status='published' AND (demo=0 OR ?=1)",kind,+demoMode(env));return json({items:rows.slice(0,limit).map(publicRecord),next_offset:rows.length>limit?offset+limit:null,categories:[...new Set(f.map(r=>r.category))].sort(),locations:[...new Set(f.map(r=>r.location))].sort()});}
 if(p==='/workspace'&&method==='GET'){const {id}=await current(db,req,env);const [saved,alerts,enquiries,submissions]=await Promise.all([many(db,"SELECT r.* FROM records r JOIN saved s ON s.record_id=r.id WHERE s.user_id=? AND r.status='published' AND (r.demo=0 OR ?=1)",id,+demoMode(env)),many(db,'SELECT * FROM alerts WHERE user_id=? ORDER BY created_at DESC',id),many(db,'SELECT e.*,r.title AS listing FROM enquiries e LEFT JOIN records r ON r.id=e.record_id WHERE e.user_id=? OR r.owner_id=? ORDER BY e.created_at DESC',id,id),many(db,"SELECT * FROM records WHERE owner_id=? AND (demo=0 OR ?=1) ORDER BY updated_at DESC",id,+demoMode(env))]);const member=membershipEnabled(env)?await membershipForRequest(req,env):true;return json({saved:saved.filter(r=>member||!restrictedKinds.has(r.kind)).map(record),alerts,enquiries,submissions:submissions.map(record)});}
 if(p==='/saved'&&method==='POST'){const {id}=await current(db,req,env),rid=str(body,'record_id',1,100);await requireRecordAccess(db,req,env,rid);if(!await one(db,"SELECT id FROM records WHERE id=? AND status='published' AND (demo=0 OR ?=1)",rid,+demoMode(env)))fail(404,'Listing not found.');const exists=await one(db,'SELECT record_id FROM saved WHERE user_id=? AND record_id=?',id,rid);if(exists)await run(db,'DELETE FROM saved WHERE user_id=? AND record_id=?',id,rid);else await run(db,'INSERT INTO saved VALUES (?,?) ON CONFLICT DO NOTHING',id,rid);return json({saved:!exists});}
 if(p==='/alerts'&&method==='POST'){const u=await current(db,req,env);if(membershipEnabled(env))await requireMember(db,u,env);const {id}=u;await run(db,'INSERT INTO alerts VALUES (?,?,?,?) ON CONFLICT DO NOTHING',uid(),id,str(body,'category',1,100),now());return json({ok:true});}
 if(p.startsWith('/alerts/')&&method==='DELETE'){const {id}=await current(db,req,env);await run(db,'DELETE FROM alerts WHERE id=? AND user_id=?',p.split('/').pop(),id);return json({ok:true});}
 if(p==='/enquiries'&&method==='POST'){const {id}=await current(db,req,env),rid=body.record_id||null;await requireRecordAccess(db,req,env,rid);if(rid&&!await one(db,"SELECT id FROM records WHERE id=? AND status='published' AND (demo=0 OR ?=1)",rid,+demoMode(env)))fail(404,'Listing not found.');const n=uid();await run(db,'INSERT INTO enquiries VALUES (?,?,?,?,?,?,?)',n,id,rid,str(body,'subject',3,150),str(body,'message',10,3000),'new',now());await audit(db,id,'enquiry',n);return json({id:n},201);}
 if(p==='/report-requests'&&method==='POST'){
  const id=str(body,'id',36,36),report=str(body,'report_id',1,40);
  const titles={'FE-TI-2026-001':'SECI BESS supplier empanelment','FE-TI-2026-002':'NGEL BESS EPC Tranche I'};
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)||!Object.hasOwn(titles,report)||body.consent!==true)fail(422,'Select a valid report and provide contact consent.');
  const name=str(body,'name',2,100),company=str(body,'company',0,180),contact=email(str(body,'email',1,254)),notes=str(body,'notes',0,700);
  const challenge='Purchase quotation: '+report+' — '+titles[report]+' | Edition 25 Dec 2026'+(notes?' | '+notes:'');
  await db.batch([db.prepare("INSERT INTO visitor_surveys VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING").bind(id,'Not specified','Battery energy storage','Tender report purchase enquiry',challenge,'tenders',1,name,company,contact,now()),orderInsert(db,id,report,name,company,contact,notes)]);
  return json({id,status:'received'},201);
 }
 if(p==='/survey'&&method==='POST'){
  const role=str(body,'role',1,80),sector=str(body,'sector',1,80),interest=str(body,'interest',1,100),challenge=str(body,'challenge',0,1000),source=str(body,'source',1,80);
  const choices={role:['Developer / IPP','EPC / system integrator','Supplier / manufacturer','Utility / grid operator','Investor / consultant','Researcher / student','Homeowner / individual','EV owner','Other'],sector:['Battery energy storage','Solar / wind / renewables','Power & utilities','Battery manufacturing / recycling','Energy services','Residential energy','Electric mobility','Other'],interest:['Tender opportunities','Market news & research','Find suppliers / procurement','Battery recycling','List my company / products','Pre-bid & bid evaluation','Home batteries / backup','Residential solar','EV battery replacement','Other']};
  if(!choices.role.includes(role)||!choices.sector.includes(sector)||!choices.interest.includes(interest)||!['home','business','home-energy','intelligence','tenders','news','research','marketplace','recycling','companies','search','workspace','about','privacy','admin','decision-center','tools','resources','solutions','membership','orders','tender-monitor','bess-calculator','bess-financial-calculator','battery-life-cycle','tender-eligibility','prebid-review','bid-evaluation','battery-pack-calculator','recycling-value-calculator'].includes(source)||typeof body.consent!=='boolean')fail(422,'Please select valid survey answers.');
  const name=str(body,'name',0,100),company=str(body,'company',0,180),mail=str(body,'email',0,254);
  if(!body.consent&&(name||company||mail))fail(422,'Contact details require your consent.');
  const contact=body.consent?email(mail):'';await run(db,'INSERT INTO visitor_surveys VALUES (?,?,?,?,?,?,?,?,?,?,?)',uid(),role,sector,interest,challenge,source,+body.consent,name,company,contact,now());return json({ok:true},201);
 }
 // Anonymous assisted marketplace onboarding: contact consent but no account or automatic listing.
 if(p==='/marketplace-intakes'&&method==='POST'){
  const id=str(body,'id',36,36),intent=str(body,'intent',3,4),name=str(body,'name',2,100),company=str(body,'company',0,180),city=str(body,'city',2,100),mail=str(body,'email',0,254),phone=str(body,'phone',0,30);
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)||!['buy','sell'].includes(intent)||body.consent!==true)fail(422,'Please confirm your request and contact consent.');
  let seller=null,member=null;if(intent==='sell'&&membershipEnabled(env)){seller=await current(db,req,env);member=await requireMember(db,seller,env);}
  if(intent==='sell'&&!company)fail(422,'Enter your business name.');
  if(!mail&&!phone)fail(422,'Enter a phone number or email address.');
  const contactEmail=mail?email(mail):'',digits=phone.replace(/[^0-9]/g,'');
  if(phone&&(!/^\+?[0-9][0-9 ()-]*$/.test(phone)||digits.length<7||digits.length>15))fail(422,'Enter a valid phone number.');
  const ident=id.toLowerCase(),target=body.listing_id===undefined?'':str(body,'listing_id',0,100);
  let product=str(body,'product',3,200),details=str(body,'details',0,1500);
  const catalogueId=body.catalogue_id===undefined?'':str(body,'catalogue_id',0,40);
  if(catalogueId){
   if(intent!=='buy'||target)fail(422,'Choose one buying product.');
   const model=sourcedProducts.find(p=>p.id===catalogueId&&p.active);
   if(!model)fail(422,'This sourced model is no longer available. Start a general buying request.');
   const quantity=str(body,'quantity',1,80);
   product=model.title;
   const pricing=model.priceMin===null||model.priceMax===null?'Price on request (no verified INR price; supplier quotation required)':'INR '+model.priceMin+(model.priceMax!==model.priceMin?'–'+model.priceMax:'')+'/'+model.priceUnit+' ('+model.priceBasis+', '+model.priceCheckedOn+')';
   details='SOURCING RFQ '+model.id+' | '+model.brand+' '+model.model+' | Qty: '+quantity+' | '+pricing+' | Source: '+model.priceUrl+' | Not a confirmed quote or stock.\n'+details;
   if(details.length>2000)fail(422,'Please shorten requirement details.');
  }
  if(target&&intent!=='buy')fail(422,'Only buying requests can target a product listing.');
  if(await one(db,'SELECT id FROM marketplace_intakes WHERE id=?',ident)){if(seller&&!await one(db,'SELECT intake_id FROM membership_seller_intakes WHERE intake_id=? AND user_id=?',ident,seller.id))fail(409,'Request reference in use.');return json({id:ident,status:'received'},201);}
  if(seller)await listingCapacity(db,seller,member);
  if(target&&!await one(db,"SELECT id FROM records WHERE id=? AND kind='marketplace' AND status='published' AND (demo=0 OR ?=1)",target,+demoMode(env)))fail(422,'This listing is no longer available. Start a general buying request.');
  const ts=now(),statements=[db.prepare("INSERT INTO marketplace_intakes(id,intent,name,company,city,product,details,email,phone,consent,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,1,'new',?,?) ON CONFLICT(id) DO NOTHING").bind(ident,intent,name,company,city,product,details,contactEmail,phone,ts,ts)];
  if(seller){statements[0]=db.prepare("INSERT INTO marketplace_intakes(id,intent,name,company,city,product,details,email,phone,consent,status,created_at,updated_at) SELECT ?,?,?,?,?,?,?,?,?,1,'new',?,? WHERE "+slotsSQL+"<? ON CONFLICT(id) DO NOTHING").bind(ident,intent,name,company,city,product,details,contactEmail,phone,ts,ts,seller.id,seller.id,seller.id,member.listings);statements.push(db.prepare("INSERT INTO membership_seller_intakes SELECT id,?,? FROM marketplace_intakes WHERE id=? AND intent='sell' AND created_at=? ON CONFLICT(intake_id) DO NOTHING").bind(seller.id,ts,ident,ts));}
  if(target)statements.push(db.prepare("INSERT INTO marketplace_request_targets(intake_id,record_id,created_at) SELECT id,?,? FROM marketplace_intakes WHERE id=? AND intent='buy' AND created_at=? ON CONFLICT(intake_id) DO NOTHING").bind(target,ts,ident,ts));
  await db.batch(statements);
  if(seller&&!await one(db,'SELECT intake_id FROM membership_seller_intakes WHERE intake_id=? AND user_id=?',ident,seller.id))fail(409,'Product listing limit reached or request changed.');
  return json({id:id.toLowerCase(),status:'received'},201);
 }
 if(p==='/admin/marketplace-intakes'&&method==='GET'){
  await current(db,req,env,['admin']);const status=url.searchParams.get('status')||'',intent=url.searchParams.get('intent')||'',pageRaw=url.searchParams.get('offset')||'0',offset=Number(pageRaw);
  if((status&&!['new','in_review','contacted','closed'].includes(status))||(intent&&!['buy','sell'].includes(intent))||!Number.isSafeInteger(offset)||offset<0||offset>100000)fail(422,'Invalid queue filter.');
  const args=[],filters=[];if(status){filters.push('i.status=?');args.push(status)}if(intent){filters.push('i.intent=?');args.push(intent)}const w=filters.length?' WHERE '+filters.join(' AND '):'';
  const items=await many(db,'SELECT i.*,p.record_id AS listing_id,r.title AS listing_title,r.status AS listing_status,t.record_id AS requested_listing_id,tr.title AS requested_listing_title,(SELECT COUNT(*) FROM marketplace_matches m WHERE m.intake_id=i.id) AS match_count FROM marketplace_intakes i LEFT JOIN marketplace_publications p ON p.intake_id=i.id LEFT JOIN records r ON r.id=p.record_id LEFT JOIN marketplace_request_targets t ON t.intake_id=i.id LEFT JOIN records tr ON tr.id=t.record_id'+w+' ORDER BY i.created_at DESC,i.id DESC LIMIT 51 OFFSET ?',...args,offset);return json({items:items.slice(0,50),next_offset:items.length>50?offset+50:null});
 }
 // Private assisted RFQ pipeline. Suggestions are keyword matches, not verified inventory or automatic introductions.
 const buyerMatch=p.match(/^\/admin\/marketplace-intakes\/([^/]+)\/matches$/);
 if(buyerMatch&&['GET','POST'].includes(method)){
  const admin=await current(db,req,env,['admin']),bid=buyerMatch[1];
  const intake=await one(db,"SELECT i.*,t.record_id AS requested_listing_id FROM marketplace_intakes i LEFT JOIN marketplace_request_targets t ON t.intake_id=i.id WHERE i.id=?",bid);
  if(!intake)fail(404,'Request not found.');if(intake.intent!=='buy')fail(422,'Only buyers have supplier matches.');
  if(method==='GET'){
   const q=(url.searchParams.get('q')||'').trim().slice(0,120),target=intake.requested_listing_id||'',source=q||intake.product;
   const words=[...new Set(source.toLowerCase().match(/[a-z0-9]{2,}/g)||[])].filter(w=>!['the','and','for','with','need','buy','want','from'].includes(w)).slice(0,8);
   const hay="LOWER(r.title || ' ' || r.category || ' ' || r.summary || ' ' || r.organisation || ' ' || r.location)",conditions=words.map(()=>hay+' LIKE ?');
   const where=q?conditions.length?'('+conditions.join(' OR ')+')':'1=0':'(r.id=?'+(conditions.length?' OR '+conditions.join(' OR '):'')+')';
   const args=q?words.map(w=>'%'+w+'%'):[target,...words.map(w=>'%'+w+'%')];
   const candidates=await many(db,"SELECT r.id,r.title,r.organisation,r.location,r.category,r.verified,r.demo FROM records r WHERE r.kind='marketplace' AND r.status='published' AND (r.demo=0 OR ?=1) AND "+where+" ORDER BY CASE WHEN r.id=? THEN 0 ELSE 1 END,r.title,r.id LIMIT 50",+demoMode(env),...args,target);
   const matches=await many(db,"SELECT m.*,r.title,r.organisation,r.location,r.status AS listing_status,r.verified,r.demo,p.intake_id AS seller_intake_id,si.email AS seller_email,si.phone AS seller_phone FROM marketplace_matches m JOIN records r ON r.id=m.record_id LEFT JOIN marketplace_publications p ON p.record_id=r.id LEFT JOIN marketplace_intakes si ON si.id=p.intake_id WHERE m.intake_id=? ORDER BY m.created_at,m.id",bid);
   return json({candidates,matches,requested_listing_id:target||null});
  }
  const rid=str(body,'record_id',1,100);
  const existing=await one(db,'SELECT id,status FROM marketplace_matches WHERE intake_id=? AND record_id=?',bid,rid);
  if(existing)return json({...existing,already_exists:true});
  if(intake.status==='closed')fail(409,'Reopen the buyer request before adding a supplier.');
  if(!await one(db,"SELECT id FROM records WHERE id=? AND kind='marketplace' AND status='published' AND (demo=0 OR ?=1)",rid,+demoMode(env)))fail(422,'Select an available published marketplace listing.');
  const key=await digest('marketplace-match:'+bid+':'+rid),mid='match-'+key.slice(0,36),ts=now();
  await db.batch([db.prepare("INSERT INTO marketplace_matches(id,intake_id,record_id,status,notes,created_at,updated_at) VALUES (?,?,?,'shortlisted','',?,?) ON CONFLICT(intake_id,record_id) DO NOTHING").bind(mid,bid,rid,ts,ts),db.prepare("INSERT INTO audit VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING").bind('marketplace-match-'+key,admin.id,'marketplace-match:shortlisted',mid,ts)]);
  return json({id:mid,status:'shortlisted',already_exists:false},201);
 }
 const matchStatus=p.match(/^\/admin\/marketplace-matches\/([^/]+)$/);
 if(matchStatus&&method==='PATCH'){
  const admin=await current(db,req,env,['admin']),mid=matchStatus[1],status=str(body,'status',1,30),notes=str(body,'notes',0,2000);
  if(!['shortlisted','contacted','quote_received','converted','declined'].includes(status))fail(422,'Invalid match status.');
  if(!await one(db,'SELECT id FROM marketplace_matches WHERE id=?',mid))fail(404,'Supplier match not found.');
  const ts=now();await db.batch([db.prepare('UPDATE marketplace_matches SET status=?,notes=?,updated_at=? WHERE id=?').bind(status,notes,ts,mid),db.prepare('INSERT INTO audit VALUES (?,?,?,?,?)').bind(uid(),admin.id,'marketplace-match:'+status,mid,ts)]);
  return json({ok:true});
 }
 const publicationMatch=p.match(/^\/admin\/marketplace-intakes\/([^/]+)\/publish$/);
 if(publicationMatch&&method==='POST'){
  const admin=await current(db,req,env,['admin']),id=publicationMatch[1],intake=await one(db,'SELECT * FROM marketplace_intakes WHERE id=?',id);
  if(!intake)fail(404,'Request not found.');
  if(intake.intent!=='sell')fail(422,'Only seller registrations can become public product listings.');
  if(body.publish_consent!==true||body.review_confirmed!==true)fail(422,'Confirm supplier publication permission and review of all public fields.');
  const existing=await one(db,'SELECT p.record_id AS id,r.title,r.status FROM marketplace_publications p JOIN records r ON r.id=p.record_id WHERE p.intake_id=?',id);if(existing)return json({...existing,already_exists:true});
  // Whitelist public fields only. Contact details and private notes never populate catalogue data.
  const title=str(body,'title',3,180),organisation=str(body,'organisation',2,180),location=str(body,'location',2,100),category=str(body,'category',1,100),summary=str(body,'summary',10,500),description=str(body,'body',0,3000),chemistry=str(body,'chemistry',0,100),capacity=str(body,'capacity',0,100),power=str(body,'power',0,100),warranty=str(body,'warranty',0,200),specs=str(body,'specs',0,500);
  const meta={pricing:'Request a quotation',enquiry_handling:'Enquiries reviewed by Fluxera'};for(const [k,v] of Object.entries({chemistry,capacity,power,warranty,specs}))if(v)meta[k]=v;
  const imageUrl=body.image_url===undefined?'':str(body,'image_url',0,300);if(imageUrl){if(body.image_permission!==true)fail(422,'Confirm permission and exact product match before publishing an image.');let u;try{u=new URL(imageUrl)}catch{fail(422,'Enter a valid HTTPS product image URL.');}if(u.protocol!=='https:'||u.username||u.password||u.hostname==='localhost'||u.hostname.endsWith('.local'))fail(422,'Use a public HTTPS image URL without credentials.');meta.image_url=imageUrl;}
  const publicText=[title,organisation,location,category,summary,description,...Object.values(meta)].join(' ').toLowerCase();
  if((intake.email&&publicText.includes(intake.email.toLowerCase()))||(intake.phone&&publicText.includes(intake.phone.toLowerCase())))fail(422,'Remove the private contact details from public listing fields.');
  // Stable, opaque record ID and audit ID make concurrent retries idempotent.
  const key=await digest('marketplace-publication:'+id),rid='mp-'+key.slice(0,36),ts=now(),demo=demoMode(env);
  const r=validated({kind:'marketplace',title,organisation,location,category,summary,body:description,meta,status:'published',demo,verified:false},true,demo);
  r.id=rid;
  await db.batch([
    insertStatement(db,r,admin.id,'published',demo,false),
    db.prepare('INSERT INTO marketplace_publications(intake_id,record_id,approved_by,publish_consent,created_at) VALUES (?,?,?,1,?) ON CONFLICT(intake_id) DO NOTHING').bind(id,rid,admin.id,ts),
    db.prepare("UPDATE marketplace_intakes SET status='closed',updated_at=? WHERE id=?").bind(ts,id),
    db.prepare('INSERT INTO audit VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING').bind('marketplace-publish-'+key,admin.id,'marketplace-intake:publish',rid,ts)
  ]);
  const saved=await one(db,'SELECT p.record_id AS id,r.title,r.status FROM marketplace_publications p JOIN records r ON r.id=p.record_id WHERE p.intake_id=?',id);
  if(!saved)fail(500,'Publication could not be confirmed. Please check the queue.');
  return json({...saved,already_exists:false},201);
 }
 const intakeMatch=p.match(/^\/admin\/marketplace-intakes\/([^/]+)$/);
 if(intakeMatch&&method==='PATCH'){
  const u=await current(db,req,env,['admin']),id=intakeMatch[1],status=body.status;
  if(!['new','in_review','contacted','closed'].includes(status))fail(422,'Invalid request status.');
  if(!await one(db,'SELECT id FROM marketplace_intakes WHERE id=?',id))fail(404,'Request not found.');
  if(status!=='closed'&&await one(db,'SELECT intake_id FROM marketplace_publications WHERE intake_id=?',id))fail(409,'A listing is already linked; manage its publication under Content & listings.');
  await db.batch([db.prepare('UPDATE marketplace_intakes SET status=?,updated_at=? WHERE id=?').bind(status,now(),id),db.prepare('INSERT INTO audit VALUES (?,?,?,?,?)').bind(uid(),u.id,'marketplace-intake:'+status,id,now())]);return json({ok:true});
 }
 if(p==='/newsletter'&&method==='POST'){await run(db,'INSERT INTO newsletter VALUES (?,?) ON CONFLICT DO NOTHING',email(body.email),now());return json({ok:true});}
 if(p==='/submissions'&&method==='POST'){const u=await current(db,req,env,['supplier','company_admin','editor','admin']),r=validated(body,false,demoMode(env));if(['supplier','company_admin'].includes(u.role)&&!['marketplace','recycling','companies'].includes(r.kind))fail(403,'Suppliers can submit products, recycling services and companies.');if(u.role==='editor'&&!['news','research'].includes(r.kind))fail(403,'Editors can submit news and research.');r.id=uid();if(membershipEnabled(env)&&supplierRoles.includes(u.role)){const m=await requireMember(db,u,env);if(r.kind==='marketplace'){await listingCapacity(db,u,m);const ts=now();await run(db,"INSERT INTO records SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE "+slotsSQL+"<? ON CONFLICT(id) DO NOTHING",r.id,r.kind,r.title,r.category,r.location,r.organisation,r.summary,r.body,JSON.stringify(r.meta),'pending',+demoMode(env),u.id,0,ts,ts,u.id,u.id,u.id,m.listings);if(!await one(db,'SELECT id FROM records WHERE id=?',r.id))fail(409,'Product listing limit reached.');}else await insertStatement(db,r,u.id,'pending',demoMode(env),false).run();}else await insertStatement(db,r,u.id,'pending',demoMode(env),false).run();await audit(db,u.id,'submit',r.id);return json({id:r.id},201);}
 if(p==='/admin/organic-growth'&&method==='GET'){await current(db,req,env,['admin']);return json(await organicMetrics(db));}
 if(p==='/admin'&&method==='GET'){await current(db,req,env,['admin']);const [records,users,enquiries,newsletter,auditlog,surveys]=await Promise.all([many(db,"SELECT * FROM records WHERE demo=0 OR ?=1 ORDER BY updated_at DESC",+demoMode(env)),many(db,"SELECT id,name,email,role,created_at FROM users WHERE id<>'demo-admin' OR ?=1 ORDER BY created_at DESC",+demoMode(env)),many(db,'SELECT e.*,u.email,r.title AS listing FROM enquiries e JOIN users u ON u.id=e.user_id LEFT JOIN records r ON r.id=e.record_id ORDER BY e.created_at DESC'),many(db,'SELECT * FROM newsletter ORDER BY created_at DESC'),many(db,'SELECT * FROM audit ORDER BY created_at DESC LIMIT 50'),many(db,'SELECT * FROM visitor_surveys ORDER BY created_at DESC')]);return json({records:records.map(record),users,enquiries,newsletter,audit:auditlog,surveys});}
 if(p==='/admin/records'&&method==='POST'){const u=await current(db,req,env,['admin']),r=validated(body,true,demoMode(env));r.id=uid();await insertStatement(db,r,u.id,r.status,r.demo,r.verified).run();await audit(db,u.id,'create',r.id);return json({id:r.id},201);}
 const ar=p.match(/^\/admin\/records\/([^/]+)$/);if(ar&&['PATCH','PUT'].includes(method)){const u=await current(db,req,env,['admin']),id=ar[1],old=await one(db,'SELECT * FROM records WHERE id=?',id);if(!old||(!demoMode(env)&&old.demo))fail(404,'Listing not found.');const r=validated(method==='PUT'?body:{...record(old),status:body.status,verified:body.verified},true,demoMode(env));await run(db,'UPDATE records SET kind=?,title=?,category=?,location=?,organisation=?,summary=?,body=?,meta=?,status=?,demo=?,verified=?,updated_at=? WHERE id=?',r.kind,r.title,r.category,r.location,r.organisation,r.summary,r.body,JSON.stringify(r.meta),r.status,+r.demo,+r.verified,now(),id);await audit(db,u.id,method==='PUT'?'edit':'moderate:'+r.status,id);return json({ok:true});}
 const ur=p.match(/^\/admin\/users\/([^/]+)$/);if(ur&&method==='PATCH'){const u=await current(db,req,env,['admin']);if(u.id===ur[1]||(!demoMode(env)&&ur[1]==='demo-admin'))fail(400,'Cannot change this role.');if(!roles.includes(body.role))fail(422,'Invalid role.');if(!await one(db,'SELECT id FROM users WHERE id=?',ur[1]))fail(404,'User not found.');await run(db,'UPDATE users SET role=? WHERE id=?',body.role,ur[1]);await audit(db,u.id,'role:'+body.role,ur[1]);return json({ok:true});}
 const er=p.match(/^\/admin\/enquiries\/([^/]+)$/);if(er&&method==='PATCH'){const u=await current(db,req,env,['admin']);if(!['new','in_review','closed'].includes(body.status))fail(422,'Invalid status.');await run(db,'UPDATE enquiries SET status=? WHERE id=?',body.status,er[1]);await audit(db,u.id,'enquiry:'+body.status,er[1]);return json({ok:true});}
 fail(404,'API endpoint not found.');
}
export async function apiHandler(req,env){try{return await handle(req,env)}catch(e){if(!(e instanceof HttpError))console.error('Fluxera API error',e?.message);return json({detail:e instanceof HttpError?e.message:'The service encountered an error.'},e instanceof HttpError?e.status:500)}}

// Public, server-rendered record pages are identical for humans and crawlers.
// Only published records are eligible; unverified business listings and all demo
// data are explicitly noindex and excluded from the sitemap.
const SITE_ORIGIN='https://fluxeraenergy.com';
const sectionTitles={tenders:'Energy tenders',news:'Energy news',research:'BESS research & insights',marketplace:'Battery & BESS marketplace',recycling:'Battery recycling',companies:'Energy business directory'};
const indexableSections=['/opportunity-tracker/','/','/business/','/home-energy/','/intelligence/','/membership/','/solar-protection/','/tenders/','/news/','/research/','/marketplace/','/recycling/','/companies/','/about/','/privacy/','/browse/','/solutions/','/bess-calculator/','/tender-monitor/','/tools/','/resources/','/decision-center/','/bess-financial-calculator/','/battery-life-cycle/','/tender-eligibility/','/prebid-review/','/bid-evaluation/','/battery-pack-calculator/','/recycling-value-calculator/',...KINDS.map(k=>'/browse/'+k+'/')];
const escapeHTML=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const publicRecordPath=(kind,id)=>'/'+kind+'/entry/'+encodeURIComponent(id)+'/';
const safeExternal=v=>{try{const u=new URL(v);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:''}catch{return ''}};
const recordFields={reference:'Tender reference',deadline:'Submission deadline',verified_on:'Source checked on',latest_amendment:'Latest amendment reviewed',review_note:'Latest source review',submission_time:'Submission time',published:'Publication date',capacity:'Capacity',power:'Power',chemistry:'Chemistry',warranty:'Warranty',specs:'Specifications',author:'Author',access:'Access',materials:'Materials',service:'Service',licence:'Authorisation',services:'Services',pricing:'Pricing',enquiry_handling:'Enquiry handling'};
const noIndexPath=p=>/^\/(admin|workspace|search|orders|project-intelligence)(\/|$)/.test(p);
// Editorial publication time is the creation timestamp for source-verified records
// created at publication. Never substitute the date of the underlying tender or
// manufacture a new publication time just because an article has been updated.
const editorialTimestamp=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T/.test(v)&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():'';
const editorialAuthor=meta=>typeof meta.author==='string'&&meta.author.trim()?meta.author.trim():'Fluxera Energy editorial';
const safeRecordId=id=>/^[A-Za-z0-9_-]{1,100}$/.test(id);
// Aggregate only opted-in public sharing tags; no identifiers, full referrers,
// IPs, raw query strings or form values are written. Counts are requests, not people.
const organicSources=new Set(['copy','whatsapp','linkedin','email','partner','rss','x','community']);
const organicPages=new Set(['/','/opportunity-tracker/','/resources/','/decision-center/','/tools/','/bess-calculator/','/bess-financial-calculator/','/battery-life-cycle/','/tender-eligibility/','/battery-pack-calculator/','/marketplace/','/tenders/','/news/','/research/','/browse/']);
const istDay=(time=Date.now())=>new Date(time+330*60000).toISOString().slice(0,10);
function organicShareURL(path,source){const u=new URL(path,SITE_ORIGIN);u.searchParams.set('utm_source',source);u.searchParams.set('utm_medium','organic_share');u.searchParams.set('utm_campaign','fluxera_resources');return u.href;}
function organicShareHTML(path,title){const e=escapeHTML,link=organicShareURL(path,'copy');return '<section class="organic-record-share"><h2>Share this publication</h2><p>Send the public link to colleagues or cite it in your own writing.</p><div><a class="secondary" target="_blank" rel="noopener noreferrer" href="'+e('https://wa.me/?text='+encodeURIComponent(title+' — '+organicShareURL(path,'whatsapp')))+'">WhatsApp</a> <a class="secondary" target="_blank" rel="noopener noreferrer" href="'+e('https://www.linkedin.com/sharing/share-offsite/?url='+encodeURIComponent(organicShareURL(path,'linkedin')))+'">LinkedIn</a> <a class="secondary" href="'+e('mailto:?subject='+encodeURIComponent(title)+'&body='+encodeURIComponent(organicShareURL(path,'email')))+'">Email</a></div><label>Shareable link<input readonly value="'+e(link)+'" aria-label="Shareable publication URL"></label><p><a href="/resources/">Free battery and BESS tools</a> · <a href="/feed.xml">Follow via RSS</a></p></section>';}
export async function recordOrganicLanding(req,env,response){
 try{
  const url=new URL(req.url),headers=req.headers;
  if(req.method!=='GET'||demoMode(env)||url.hostname!=='fluxeraenergy.com'||response.status!==200||!response.headers.get('content-type')?.includes('text/html'))return;
  if(headers.get('sec-fetch-dest')&&headers.get('sec-fetch-dest')!=='document')return;
  if(headers.get('purpose')==='prefetch'||headers.get('sec-purpose')?.includes('prefetch')||headers.has('next-router-prefetch')||/bot|crawler|spider|preview|slurp|facebookexternalhit|whatsapp/i.test(headers.get('user-agent')||'')||!headers.get('accept')?.includes('text/html'))return;
  const source=url.searchParams.get('utm_source'),medium=url.searchParams.get('utm_medium'),campaign=url.searchParams.get('utm_campaign');
  if(!organicSources.has(source)||medium!=='organic_share'||campaign!=='fluxera_resources')return;
  const path=url.pathname.endsWith('/')?url.pathname:url.pathname+'/',recordMatch=path.match(/^\/(tenders|news|research|marketplace)\/entry\/[A-Za-z0-9_-]{1,100}\/$/),browseMatch=path.match(/^\/browse\/(tenders|news|research|marketplace)\/$/),productMatch=path.match(/^\/marketplace\/product\/FE-SKU-[0-9]{3}\/$/);
  const page=organicPages.has(path)?path:recordMatch?'/'+recordMatch[1]+'/entry/':browseMatch?'/browse/'+browseMatch[1]+'/':productMatch?'/marketplace/product/':'';
  if(!page||response.headers.get('x-robots-tag')?.includes('noindex'))return;
  await run(env.DB,'INSERT INTO organic_landing_counts(day,source,page,requests) VALUES(?,?,?,1) ON CONFLICT(day,source,page) DO UPDATE SET requests=requests+1',istDay(),source,page);
 }catch(error){console.warn('Organic landing counter unavailable');}
}
async function organicMetrics(db){const rows=await many(db,'SELECT day,source,page,requests FROM organic_landing_counts WHERE day>=? AND day<=? ORDER BY day DESC,requests DESC,source,page',istDay(Date.now()-29*86400000),istDay());return {rows,days:30,timezone:'Asia/Kolkata',scope:'Tagged successful public HTML requests only; not unique human visits, conversions or sales.'};}

const newsWindowMs=48*60*60*1000;
function xmlResponse(body,method,production,contentType='application/xml'){
 return new Response(method==='HEAD'?null:'<?xml version="1.0" encoding="UTF-8"?>\n'+body,{headers:{'Content-Type':contentType+'; charset=utf-8','Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff',...(!production?{'X-Robots-Tag':'noindex, nofollow'}:{})}});
}

function publicHTML({title,description,path,content,indexed=true,kind='website',schema=null,section='browse',published='',modified=''}){
 const canonical=SITE_ORIGIN+path,robots=indexed?'index, follow':'noindex, follow',e=escapeHTML;
 const navigation=[['Home','/'],['Marketplace','/marketplace/'],['Intelligence','/intelligence/'],['Engineering','/tools/'],['Recycling','/recycling/'],['Companies','/companies/']].map(([label,href])=>'<a href="'+href+'">'+label+'</a>').join('');
 const feeds=indexed?'<link rel="alternate" type="application/rss+xml" title="Fluxera Energy news and research" href="'+SITE_ORIGIN+'/feed.xml">':'';
 const articleMeta=kind==='article'?(published?'<meta property="article:published_time" content="'+e(published)+'">':'')+(modified?'<meta property="article:modified_time" content="'+e(modified)+'">':''):'';
 const ld=schema?'<script type="application/ld+json">'+JSON.stringify(schema).replace(/</g,'\\u003c')+'</script>':'';
 return '<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+e(title)+'</title><meta name="description" content="'+e(description)+'"><meta name="robots" content="'+robots+'"><link rel="canonical" href="'+e(canonical)+'"><meta property="og:type" content="'+kind+'"><meta property="og:site_name" content="Fluxera Energy"><meta property="og:title" content="'+e(title)+'"><meta property="og:description" content="'+e(description)+'"><meta property="og:url" content="'+e(canonical)+'"><meta property="og:image" content="'+SITE_ORIGIN+'/fluxera.jpeg"><meta name="twitter:card" content="summary"><meta name="twitter:title" content="'+e(title)+'"><meta name="twitter:description" content="'+e(description)+'"><meta name="twitter:image" content="'+SITE_ORIGIN+'/fluxera.jpeg"><link rel="icon" href="/fluxera.jpeg"><link rel="stylesheet" href="/public-record.css">'+feeds+articleMeta+ld+'</head><body data-reach-section="'+e(section)+'"><a class="skip-link" href="#main">Skip to content</a><header class="site-header"><div class="header-inner"><a class="brand" href="/"><img src="/fluxera.jpeg" alt="Fluxera Energy" width="44" height="44"><span>fluxera<span class="brand-accent">energy</span></span></a><nav aria-label="Primary navigation">'+navigation+'</nav><div class="record-header-actions"><a href="/search/">Search</a><a href="/workspace/">Account</a><a class="record-start" href="/business/">Get started</a></div></div></header><main id="main" class="public-main">'+content+'</main><footer><div><a href="/">Fluxera Energy</a><a href="/browse/">Browse publications</a><a href="/resources/">Free resources</a><a href="/feed.xml">RSS updates</a><a href="/about/">About us</a><a href="/privacy/">Privacy &amp; data use</a><a href="/workspace/">Workspace</a></div><p>Energy opportunities, technology and business connections · Tumakuru, Karnataka, India</p></footer></body></html>';
}
function recordPage(r,indexed,related=[]){
 const e=escapeHTML,path=publicRecordPath(r.kind,r.id),canonical=SITE_ORIGIN+path,meta=JSON.parse(r.meta||'{}'),editorial=['news','research'].includes(r.kind);
 const published=editorial?editorialTimestamp(r.created_at):'',modified=editorial?editorialTimestamp(r.updated_at):'',author=editorial?editorialAuthor(meta):'';
 const byline=editorial?'<p class="article-byline">By '+e(author)+(published?' · Published <time datetime="'+e(published)+'">'+e(published.slice(0,10))+'</time>':'')+(modified&&modified.slice(0,10)!==published.slice(0,10)?' · Updated <time datetime="'+e(modified)+'">'+e(modified.slice(0,10))+'</time>':'')+'</p>':'';
 const relatedHTML=related.length?'<section class="related-articles"><h2>Related energy intelligence</h2><ul>'+related.map(x=>'<li><a href="'+e(publicRecordPath(x.kind,x.id))+'">'+e(x.title)+'</a><small>'+e(sectionTitles[x.kind])+'</small></li>').join('')+'</ul></section>':'';
 const props=Object.entries(meta).filter(([k,v])=>recordFields[k]&&typeof v==='string'&&v.trim()).map(([k,v])=>'<div><dt>'+e(recordFields[k])+'</dt><dd>'+e(v)+'</dd></div>').join('');
 const sources=['source','document','website'].map(k=>{const href=safeExternal(meta[k]);return href?'<a href="'+e(href)+'" target="_blank" rel="noopener noreferrer">'+({source:'Original source',document:'Official document',website:'Organisation website'}[k])+'</a>':''}).filter(Boolean).join('');
 const body=String(r.body||'').split(/\n{2,}/).filter(x=>x.trim()).map(x=>'<p>'+e(x).replace(/\n/g,'<br>')+'</p>').join('');
 const qualifier=r.demo?'Testing example — not a real offer or tender':r.verified?'Reviewed record':'Unverified — confirm details directly';
 const tenderDeadline=r.kind==='tenders'?(dateValid(meta.deadline||'')?(meta.deadline<new Date(Date.now()+330*60000).toISOString().slice(0,10)?'Published deadline elapsed; check issuer for extension.':'Published deadline '+meta.deadline+'; confirm latest schedule and time with issuer.'):'Published deadline unclear; confirm with issuer.'):'';
 const trail='<nav aria-label="Breadcrumb" class="breadcrumb"><a href="/">Home</a> / <a href="/'+r.kind+'/">'+e(sectionTitles[r.kind])+'</a></nav>';
 const breadcrumbs={'@type':'BreadcrumbList',itemListElement:[{'@type':'ListItem',position:1,name:'Home',item:SITE_ORIGIN+'/'},{'@type':'ListItem',position:2,name:sectionTitles[r.kind],item:SITE_ORIGIN+'/'+r.kind+'/'},{'@type':'ListItem',position:3,name:r.title,item:canonical}]};
 let schema=null;
 if(indexed){
  const graph=[breadcrumbs];
  if(editorial)graph.unshift({'@type':r.kind==='news'?'NewsArticle':'Article',headline:r.title,description:r.summary,url:canonical,mainEntityOfPage:{'@type':'WebPage','@id':canonical},inLanguage:'en-IN',articleSection:r.category,publisher:{'@type':'Organization','@id':SITE_ORIGIN+'/#organization',name:'Fluxera Energy',url:SITE_ORIGIN,logo:{'@type':'ImageObject',url:SITE_ORIGIN+'/fluxera.jpeg'}},author:{'@type':author.toLowerCase().includes('fluxera')?'Organization':'Person',name:author,...(author.toLowerCase().includes('fluxera')?{url:SITE_ORIGIN+'/about/'}:{})},...(modified?{dateModified:modified}:{}),...(published?{datePublished:published}:{})});
  schema={'@context':'https://schema.org','@graph':graph};
 }
 const services={tenders:'tender_intelligence',research:'research_report',marketplace:'supplier_membership',companies:'supplier_membership',recycling:'recycling_connection'};
 const business=['marketplace','companies','recycling'].includes(r.kind);
 const cta=business?'<a class="primary" data-reach-event="quote_cta" href="'+(r.kind==='marketplace'?'/marketplace/?intent=buy&amp;product='+encodeURIComponent(r.title)+'&amp;listing='+encodeURIComponent(r.id)+'#marketplace-onboarding':'/workspace/?rfq='+encodeURIComponent(r.id)+'&amp;kind='+r.kind)+'">Request a quotation</a>':services[r.kind]?'<a class="primary" data-reach-event="service_cta" href="/workspace/?service='+services[r.kind]+'">Request professional service</a>':'<a class="primary" href="/research/">Explore research</a>';
 const content=trail+'<article class="article"><div class="article-head"><p class="eyebrow">'+e(r.category)+'</p><h1>'+e(r.title)+'</h1><p class="lead">'+e(r.summary)+'</p>'+byline+'<div class="record-meta"><span>'+e(r.organisation)+'</span><span>'+e(r.location)+'</span><span class="status">'+e(qualifier)+'</span></div>'+(r.updated_at?'<p class="updated">Platform record updated: '+e(r.updated_at.slice(0,10))+'</p>':'')+'</div>'+(tenderDeadline?'<p class="updated">'+e(tenderDeadline)+'</p>':'')+(body?'<div class="article-body">'+body+'</div>':'')+(props?'<h2>Record details</h2><dl class="details">'+props+'</dl>':'')+(sources?'<div class="sources"><h2>Source information</h2>'+sources+'<p>Confirm current information and commercial terms with the original source.</p></div>':'')+'<section class="record-actions"><h2>'+(business?'Interested in this listing?':'Need support with your energy business?')+'</h2>' +cta+(r.kind==='tenders'?'<a class="secondary" href="/tender-eligibility/">Check selected tender eligibility</a>':r.kind==='research'?'<a class="secondary" href="/tools/">Engineering tools</a>':'')+'<a class="secondary" href="/'+r.kind+'/">Back to '+e(sectionTitles[r.kind])+'</a></section>'+((indexed&&!['recycling','companies'].includes(r.kind))?organicShareHTML(path,r.title):'')+relatedHTML+'</article><p class="browse-more"><a href="/browse/'+r.kind+'/">Browse other '+e(sectionTitles[r.kind].toLowerCase())+' records</a> · <a href="/browse/">All public publications</a></p>';
 return publicHTML({title:r.title+' | Fluxera Energy',description:r.summary.slice(0,180),path,content,indexed,kind:editorial?'article':'website',schema,section:'record',published,modified});
}
function htmlResponse(html,indexed,status=200,method='GET'){
 return new Response(method==='HEAD'?null:html,{status,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':indexed?'public, max-age=60':'no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':indexed?'index, follow':'noindex, follow','Referrer-Policy':'strict-origin-when-cross-origin'}});
}
function membershipPreview(kind,path,method){return htmlResponse(publicHTML({title:'Member access | Fluxera Energy',description:'Explore this service with a paid membership.',path,content:'<div class="article"><h1>'+escapeHTML(sectionTitles[kind]||'Member access')+'</h1><p>This service is available to Silver, Gold and Diamond members.</p><a class="primary" href="/membership/">View membership plans</a></div>',indexed:false}),false,403,method);}
function referenceProductPage(p,indexed){
 const e=escapeHTML,path=referenceProductPath(p.id),m=sourceProductMedia[p.id],quote='/marketplace/?'+new URLSearchParams({intent:'buy',reference:p.id,product:p.title})+'#marketplace-onboarding';
 const price=p.priceMin===null||p.priceMax===null?'Price on request':new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(p.priceMin)+(p.priceMin!==p.priceMax?' – '+new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(p.priceMax):'')+' / '+p.priceUnit;
 const summary=p.summary+' Review technical specifications, source evidence and request a supplier quotation.';
 const voltage=p.specs.find(s=>s.label==='Nominal voltage')?.value.match(/^(\d+(?:\.\d+)?) V$/),capacity=p.specs.find(s=>s.label==='Rated capacity')?.value.match(/^(\d+(?:\.\d+)?) Ah(?: \(typical\))?$/);
 const nominal=p.group==='Battery cells'&&voltage&&capacity?Number(voltage[1])*Number(capacity[1])/1000:null;
 const calculation=nominal&&p.priceMin!==null&&p.priceMin===p.priceMax&&p.priceUnit==='cell'?'<section class="product-calculation"><h2>Nominal cell energy and reference cost</h2><p>'+e(voltage[1])+' V × '+e(capacity[1])+' Ah / 1,000 = <strong>'+nominal.toFixed(4)+' kWh</strong>. Reference cell price ÷ nominal energy = <strong>'+e(new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(p.priceMin/nominal))+'/kWh</strong>.</p><p>Nominal DC cell-level arithmetic only. Not usable system energy, installed BESS cost or a supplier quotation. Excludes integration, losses and any costs not included in source price.</p></section>':'';
 const picture=m&&/^\/catalogue-media\/[a-zA-Z0-9.-]+$/.test(m.asset)?'<figure class="product-detail-image"><img src="'+e(m.asset)+'" alt="'+e(p.title+' — '+m.label)+'"><figcaption>'+e(m.label)+' · <a href="'+e(m.sourcePage)+'" target="_blank" rel="noopener noreferrer">Image source</a></figcaption></figure>':'<div class="product-detail-image product-image-missing">Exact product photo pending</div>';
 const content='<article class="article product-public"><nav class="breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/marketplace/">Marketplace</a> / '+e(p.brand)+'</nav><p class="eyebrow">'+e(p.group)+' · Source-linked product reference</p><h1>'+e(p.title)+'</h1><div class="product-public-grid">'+picture+'<div><p>'+e(p.summary)+'</p><p><strong class="product-public-price">'+e(price)+'</strong></p><p>'+e(p.priceBasis)+'. '+e(p.priceNote)+'</p><p>Source reviewed '+e(p.priceCheckedOn)+' · No confirmed stock, delivery, installation or EMI terms.</p><a class="primary" href="'+e(quote)+'">Request quotation</a> <a class="secondary" href="'+e('/marketplace/?q='+encodeURIComponent(p.brand)+'#reference-catalogue')+'">Compare marketplace products</a></div></div><h2>Technical specifications</h2><dl class="details">'+p.specs.map(s=>'<div><dt>'+e(s.label)+'</dt><dd>'+e(s.value)+'</dd></div>').join('')+'</dl>'+calculation+'<div class="sources"><h2>Product and price evidence</h2><p>Source: '+e(p.sourceName)+'</p><a href="'+e(p.sourceUrl)+'" target="_blank" rel="noopener noreferrer">Original product reference</a>'+(p.priceUrl&&p.priceUrl!==p.sourceUrl?'<a href="'+e(p.priceUrl)+'" target="_blank" rel="noopener noreferrer">Price reference</a>':'')+'<p>Specifications and third-party asking prices are not independently verified. Confirm model, batch, warranty, applicable standards, stock, taxes and commercial terms with a supplier.</p></div></article>';
 return publicHTML({title:p.title+' | Fluxera Energy',description:summary.slice(0,180),path,content,indexed,section:'marketplace'});
}
async function replacedReferenceIds(db){const rows=await many(db,"SELECT meta FROM records WHERE kind='marketplace' AND status='published' AND demo=0 AND meta LIKE ?",'%reference_id%');return Array.from(new Set(rows.map(r=>{try{return JSON.parse(r.meta).reference_id}catch{return null}}).filter(validReferenceId)));}
// Public, source-linked discovery only; no account records, entitlements, or RFQ data.
async function opportunitySnapshot(db,today=istDay()){
 const rows=await many(db,"SELECT id,title,category,organisation,location,summary,meta FROM records WHERE kind='tenders' AND status='published' AND demo=0 AND verified=1 AND CASE WHEN json_valid(meta) THEN json_extract(meta,'$.deadline')>=? ELSE 0 END ORDER BY CASE WHEN json_valid(meta) THEN json_extract(meta,'$.deadline') ELSE '' END,id LIMIT 500",today);
 const tenders=rows.flatMap(r=>{
  let m;try{m=JSON.parse(r.meta||'{}')}catch{return []}
  if(!safeRecordId(r.id)||!dateValid(m.deadline)||m.deadline<today||['closed','cancelled'].includes(String(m.tender_status||'').toLowerCase())||!m.reference||!safeExternal(m.source)||!m.source.startsWith('https://'))return [];
  const days=Math.round((Date.parse(m.deadline)-Date.parse(today))/86400000);
  const recent=dateValid(m.verified_on)&&m.verified_on<=today&&Date.parse(today)-Date.parse(m.verified_on)<=7*86400000;
  return [{id:r.id,title:r.title,organisation:r.organisation,location:r.location,category:r.category,deadline:m.deadline,reference:m.reference,capacity:m.capacity||'',source:m.source,submission:m.submission_time||'',reviewed:m.verified_on||'',recent,days,latestAmendment:m.latest_amendment||''}];
 });
 const editorial=await many(db,"SELECT id,kind,title,summary,created_at,meta FROM records WHERE kind IN ('news','research') AND status='published' AND demo=0 AND verified=1 ORDER BY created_at DESC,id LIMIT 20");
 const articles=editorial.filter(r=>safeRecordId(r.id)&&editorialTimestamp(r.created_at)&&(()=>{try{const m=JSON.parse(r.meta||'{}');return typeof m.source==='string'&&m.source.startsWith('https://')&&safeExternal(m.source)}catch{return false}})());
 const replaced=await replacedReferenceIds(db);const references=sourcedProducts.filter(p=>p.active&&!replaced.includes(p.id));
 return {today,tenders,articles,references};
}
function opportunityTrackerPage(snapshot,indexed){
 const {today,tenders,articles,references}=snapshot,e=escapeHTML,path='/opportunity-tracker/';
 const date=v=>dateValid(v)?new Date(v+'T00:00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}):'Not recorded';
 const money=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(n);
 const priced=references.filter(p=>Number.isFinite(p.priceMin)&&Number.isFinite(p.priceMax));
 const hasLocal=p=>/^\/catalogue-media\/[a-zA-Z0-9.-]+$/.test(sourceProductMedia[p.id]?.asset||'');
 const ordered=[...priced].sort((a,b)=>Number(hasLocal(b))-Number(hasLocal(a))||b.priceCheckedOn.localeCompare(a.priceCheckedOn)||a.id.localeCompare(b.id));
 const selected=[],groups=new Set();for(const p of ordered){if(!groups.has(p.group)){selected.push(p);groups.add(p.group)}if(selected.length===6)break;}for(const p of ordered){if(selected.length===6)break;if(!selected.some(x=>x.id===p.id))selected.push(p)}
 const recentTenders=tenders.filter(t=>t.recent),closing=recentTenders.filter(t=>t.days<=7);
 const tenderRows=tenders.slice(0,24).map(t=>'<article class="opp-tender"><div class="opp-deadline"><span>'+e(t.days===0?'Closing date today':t.days===1?'Listed closing tomorrow':t.days+' days to listed date')+'</span><strong>'+e(date(t.deadline))+'</strong></div><div class="opp-tender-info"><p class="opp-label">'+e(t.organisation)+' · '+e(t.location)+'</p><h3><a href="'+e(publicRecordPath('tenders',t.id))+'">'+e(t.title)+'</a></h3><p>'+e(t.capacity||t.category)+' · '+e(t.reference)+'</p>'+(t.submission?'<p class="opp-secondary">'+e(t.submission)+'</p>':'')+'<p class="opp-review '+(t.recent?'':'opp-stale')+'">'+(t.recent?'Source reviewed '+e(date(t.reviewed)):'Source review overdue or missing — recheck issuer')+(t.latestAmendment?' · '+e(t.latestAmendment):'')+'</p><div class="opp-links"><a href="'+e(publicRecordPath('tenders',t.id))+'">Read opportunity</a><a href="'+e(t.source)+'" target="_blank" rel="noopener noreferrer">Official notice</a></div></div></article>').join('');
 const products=selected.map(p=>{const m=sourceProductMedia[p.id];const photo=m&&/^\/catalogue-media\/[a-zA-Z0-9.-]+$/.test(m.asset)?'<img src="'+e(m.asset)+'" width="200" height="144" loading="lazy" decoding="async" alt="'+e(p.title+' — '+m.label)+'">':'<div class="opp-photo-missing">Model photo pending</div>';return '<article class="opp-product">'+photo+'<div><p class="opp-label">'+e(p.group)+'</p><h3><a href="'+e(referenceProductPath(p.id))+'">'+e(p.title)+'</a></h3><strong class="opp-price">'+e(money(p.priceMin)+(p.priceMax!==p.priceMin?' – '+money(p.priceMax):'')+' / '+p.priceUnit)+'</strong><small>'+e(p.priceBasis)+' · '+e(date(p.priceCheckedOn))+'</small><a href="'+e(referenceProductPath(p.id))+'">View specifications and evidence</a></div></article>'}).join('');
 const news=articles.slice(0,4).map(r=>'<article class="opp-article"><p class="opp-label">'+e(r.kind==='research'?'Research':'News')+' · '+e(date(r.created_at.slice(0,10)))+'</p><h3><a href="'+e(publicRecordPath(r.kind,r.id))+'">'+e(r.title)+'</a></h3><p>'+e(r.summary)+'</p></article>').join('');
 const tools=[['BESS sizing','Estimate capacity and indicative system requirements.','/bess-calculator/'],['Project economics','Test cash flow, lifecycle cost and assumptions.','/bess-financial-calculator/'],['Tender eligibility','Screen evidence gaps before committing resources.','/tender-eligibility/']].map(([name,description,href])=>'<article class="opp-tool"><h3>'+e(name)+'</h3><p>'+e(description)+'</p><a class="secondary" href="'+href+'">Open tool</a></article>').join('');
 const shareUrl=organicShareURL(path,'linkedin');
 const content='<nav class="breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/intelligence/">Intelligence</a> / Opportunity tracker</nav><section class="opp-hero"><div><p class="eyebrow">FLUXERA ENERGY · PUBLIC INTELLIGENCE</p><h1>India Battery &amp; BESS Opportunity Tracker</h1><p class="lead">Find source-linked energy opportunities, equipment references and practical tools to make your next business decision.</p><div class="opp-links"><a class="primary" href="#tender-watch">Explore tender opportunities</a><a class="secondary" href="/marketplace/?intent=buy#marketplace-onboarding">Submit a free buying requirement</a></div><p class="opp-hero-note">No sign-in required. View and share this public tracker at no cost.</p></div><div class="opp-snapshot"><p>Published records as of '+e(date(today))+' (IST)</p><div><strong>'+recentTenders.length+'</strong><span>upcoming tender records reviewed within 7 days</span></div><div><strong>'+closing.length+'</strong><span>with a listed deadline within 7 days</span></div><div><strong>'+references.length+'</strong><span>active catalogue references</span></div></div></section><nav class="opp-jump" aria-label="Opportunity tracker sections"><a href="#tender-watch">Tender watch</a><a href="#equipment">Equipment references</a><a href="#insights">Research &amp; news</a><a href="#engineering">Engineering tools</a></nav><section id="tender-watch" class="opp-section"><div class="opp-section-head"><div><h2>Tender watch</h2><p>Upcoming published closing dates, ordered by urgency.</p></div><a class="secondary" href="/opportunity-tracker/tenders.csv" download>Download tender watch CSV</a></div><p class="opp-notice">Published dates are a screening aid, not confirmation that an issuer is accepting bids. Closing-day times, amendments, qualification and document access must be confirmed directly. Records with missing or older source review are explicitly flagged.</p>'+ (tenderRows||'<div class="opp-empty"><h3>No upcoming reviewed-source tender records available.</h3><p>Check back after the next editorial update or browse official notices in our tender library.</p></div>')+'<p><a href="/tenders/">Browse all tenders and archived analysis</a></p></section><section id="equipment" class="opp-section"><div class="opp-section-head"><div><h2>Equipment &amp; reference prices</h2><p>Selected public catalogue references with price evidence.</p></div><a class="secondary" href="/marketplace/">Browse the marketplace</a></div><div class="opp-grid">'+(products||'<p>No public price references are currently available.</p>')+'</div><p class="opp-notice">These are previously reviewed third-party prices, not current confirmed stock or Fluxera offers. Contact us to request quotations, delivery and warranty terms.</p></section><section id="insights" class="opp-section"><div class="opp-section-head"><div><h2>Research &amp; market news</h2><p>Original source-linked publications.</p></div><a class="secondary" href="/feed.xml">Follow news via RSS</a></div><div class="opp-editorial">'+(news||'<p>No published source-linked articles yet.</p>')+'</div><p><a href="/browse/">Browse all publications</a></p></section><section id="engineering" class="opp-section"><div class="opp-section-head"><div><h2>Make an engineering decision</h2><p>Free tools to screen opportunities, before detailed project review.</p></div><a class="secondary" href="/tools/">All engineering tools</a></div><div class="opp-grid">'+tools+'</div></section><section class="opp-convert"><div><h2>Have a project or equipment requirement?</h2><p>Submit a free, non-binding buyer enquiry. We will need to confirm supplier availability and commercial terms.</p></div><a class="primary" href="/marketplace/?intent=buy#marketplace-onboarding">Request a quotation</a></section><section class="opp-share"><div><h2>Share the opportunity tracker</h2><p>Send the public resource to colleagues. Return for reviewed updates.</p></div><div class="opp-links"><a class="secondary" target="_blank" rel="noopener noreferrer" href="'+e('https://www.linkedin.com/sharing/share-offsite/?url='+encodeURIComponent(shareUrl))+'">Share on LinkedIn</a><a class="secondary" target="_blank" rel="noopener noreferrer" href="'+e('https://wa.me/?text='+encodeURIComponent('India Battery & BESS Opportunity Tracker — '+organicShareURL(path,'whatsapp')))+'">Share on WhatsApp</a><a class="secondary" href="'+e('mailto:?subject='+encodeURIComponent('Fluxera Energy Opportunity Tracker')+'&body='+encodeURIComponent(organicShareURL(path,'email')))+'">Email link</a></div><label>Shareable URL<input aria-label="Shareable tracker URL" readonly value="'+e(organicShareURL(path,'copy'))+'"></label></section>';
 return publicHTML({title:'India Battery & BESS Opportunity Tracker | Fluxera Energy',description:'Free source-linked BESS tenders, equipment price references, energy research and engineering tools for Indian energy buyers and suppliers.',path,content,indexed,section:'opportunity-tracker'});
}
function opportunityCsv(snapshot,method){
 const cell=x=>{let value=String(x??'');if(/^[\s\u0000-\u001f]*[=+@-]/.test(value)||/^[\t\r\n]/.test(value))value="'"+value;return '"'+value.replace(/"/g,'""')+'"'};
 const fields=['Title','Issuer','Location','Reference','Published deadline (IST date)','Published submission details','Source reviewed date','Source review status','Capacity or category','Official source','Fluxera record'];
 const data=[fields,...snapshot.tenders.map(t=>[t.title,t.organisation,t.location,t.reference,t.deadline,t.submission,t.reviewed,t.recent?'Reviewed within 7 days — reconfirm with issuer':'Review overdue — recheck issuer',t.capacity||t.category,t.source,SITE_ORIGIN+publicRecordPath('tenders',t.id)])].map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';
 return new Response(method==='HEAD'?null:data,{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="fluxera-tender-watch-'+snapshot.today+'.csv"','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'}});
}
export async function publicPageHandler(req,env){
 const u=new URL(req.url),p=u.pathname,method=req.method,production=u.hostname==='fluxeraenergy.com'&&!demoMode(env);
 if(!['GET','HEAD'].includes(method))return null;
 const db=env.DB, e=escapeHTML;
 if(p==='/robots.txt')return new Response(method==='HEAD'?null:production?'User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: '+SITE_ORIGIN+'/sitemap.xml\nSitemap: '+SITE_ORIGIN+'/news-sitemap.xml\n':'User-agent: *\nDisallow: /\n',{headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'public, max-age=300'}});
 if(['/index.html','/opportunities.html'].includes(p)){return Response.redirect(new URL(p==='/index.html'?'/':'/tenders/',u.origin),301);}
 const match=p.match(/^\/(tenders|news|research|marketplace|recycling|companies)\/entry\/([^/]+)\/?$/);
 const tracker=p==='/opportunity-tracker/'||p==='/opportunity-tracker'||p==='/opportunity-tracker/tenders.csv';
 const productMatch=p.match(/^\/marketplace\/product\/(FE-SKU-[0-9]{3})\/?$/);
 const browse=p.match(/^\/browse(?:\/(tenders|news|research|marketplace|recycling|companies))?\/?$/);
 if(!['/sitemap.xml','/news-sitemap.xml','/feed.xml'].includes(p)&&!match&&!browse&&!productMatch&&!tracker)return null;
 try{
  await seed(db,env);
  if(tracker){if(p==='/opportunity-tracker')return Response.redirect(new URL('/opportunity-tracker/'+u.search,u.origin),301);const data=await opportunitySnapshot(db);return p.endsWith('.csv')?opportunityCsv(data,method):htmlResponse(opportunityTrackerPage(data,production),production,200,method);}
  if(productMatch){const product=sourcedProducts.find(x=>x.active&&x.id===productMatch[1]);const replaced=await replacedReferenceIds(db);if(!product||replaced.includes(product.id))return htmlResponse(publicHTML({title:'Product reference unavailable | Fluxera Energy',description:'Browse current products.',path:'/marketplace/',content:'<article class="article"><h1>Product reference unavailable</h1><p>This reference may have been replaced by a supplier listing.</p><a class="primary" href="/marketplace/">Browse current products</a></article>',indexed:false}),false,404,method);if(!p.endsWith('/'))return Response.redirect(new URL(referenceProductPath(product.id),u.origin),301);return htmlResponse(referenceProductPage(product,production),production,200,method);}
  if(p==='/news-sitemap.xml'){
   const now=Date.now(),cutoff=new Date(now-newsWindowMs).toISOString();
   const rows=production?await many(db,"SELECT id,title,created_at FROM records WHERE kind='news' AND status='published' AND demo=0 AND verified=1 AND created_at>=? AND created_at<=? ORDER BY created_at DESC,id LIMIT 1000",cutoff,new Date(now).toISOString()):[];
   const urls=rows.filter(r=>safeRecordId(r.id)&&editorialTimestamp(r.created_at)&&Date.parse(r.created_at)>=now-newsWindowMs&&Date.parse(r.created_at)<=now).map(r=>'<url><loc>'+e(SITE_ORIGIN+publicRecordPath('news',r.id))+'</loc><news:news><news:publication><news:name>Fluxera Energy</news:name><news:language>en</news:language></news:publication><news:publication_date>'+e(editorialTimestamp(r.created_at))+'</news:publication_date><news:title>'+e(r.title)+'</news:title></news:news></url>');
   return xmlResponse('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">'+urls.join('')+'</urlset>',method,production);
  }
  if(p==='/feed.xml'){
   const rows=production?await many(db,"SELECT id,kind,title,summary,created_at FROM records WHERE kind IN ('news','research') AND status='published' AND verified=1 AND demo=0 ORDER BY created_at DESC,id LIMIT 50"):[];
   const items=rows.filter(r=>safeRecordId(r.id)&&editorialTimestamp(r.created_at)&&Date.parse(r.created_at)<=Date.now()).map(r=>{const url=e(SITE_ORIGIN+publicRecordPath(r.kind,r.id));return '<item><title>'+e(r.title)+'</title><link>'+url+'</link><guid isPermaLink="true">'+url+'</guid><description>'+e(r.summary)+'</description><pubDate>'+new Date(r.created_at).toUTCString()+'</pubDate><category>'+e(sectionTitles[r.kind])+'</category></item>'});
   return xmlResponse('<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>Fluxera Energy — News &amp; Research</title><link>'+SITE_ORIGIN+'/browse/</link><description>Source-linked energy news and original BESS research from Fluxera Energy.</description><language>en-IN</language><atom:link href="'+SITE_ORIGIN+'/feed.xml" rel="self" type="application/rss+xml"/>'+items.join('')+'</channel></rss>',method,production,'application/rss+xml');
  }
  if(p==='/sitemap.xml'){
   const rows=production?await many(db,"SELECT id,kind,updated_at FROM records WHERE status='published' AND demo=0 AND verified=1 ORDER BY kind,id LIMIT 40000"):[];
   const valid=rows.filter(r=>(!membershipEnabled(env)||!restrictedKinds.has(r.kind))&&KINDS.includes(r.kind)&&/^[A-Za-z0-9_-]{1,100}$/.test(r.id));
   const urls=production?indexableSections.filter(path=>!membershipEnabled(env)||!/^\/browse\/(recycling|companies)\//.test(path)).map(path=>'<url><loc>'+SITE_ORIGIN+e(path)+'</loc></url>').concat(valid.map(r=>'<url><loc>'+SITE_ORIGIN+e(publicRecordPath(r.kind,r.id))+'</loc>'+(/^\d{4}-\d{2}-\d{2}/.test(r.updated_at)?'<lastmod>'+e(r.updated_at.slice(0,10))+'</lastmod>':'')+'</url>')):[];
   if(production){const replaced=await replacedReferenceIds(db);urls.push(...sourcedProducts.filter(x=>x.active&&!replaced.includes(x.id)).map(x=>'<url><loc>'+SITE_ORIGIN+e(referenceProductPath(x.id))+'</loc></url>'));}
   return new Response(method==='HEAD'?null:'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+urls.join('')+'</urlset>',{headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff',...(production?{}:{'X-Robots-Tag':'noindex, nofollow'})}});
  }
  if(match){
   const [,kind,raw]=match;const restricted=membershipEnabled(env)&&restrictedKinds.has(kind);if(restricted&&!await membershipForRequest(req,env))return membershipPreview(kind,p,method);let id;try{id=decodeURIComponent(raw)}catch{id=''}
   const r=/^[A-Za-z0-9_-]{1,100}$/.test(id)?await one(db,"SELECT id,kind,title,category,organisation,location,summary,body,meta,status,demo,verified,created_at,updated_at FROM records WHERE id=? AND kind=? AND status='published' AND (demo=0 OR ?=1)",id,kind,+demoMode(env)):null;
   if(!r)return htmlResponse(publicHTML({title:'Record unavailable | Fluxera Energy',description:'This publication is no longer available.',path:'/'+kind+'/',content:'<div class="article"><h1>Record unavailable</h1><p>This record may have been withdrawn or is not public.</p><a class="primary" href="/'+kind+'/">Browse current records</a></div>',indexed:false}),false,404,method);
   if(!p.endsWith('/'))return Response.redirect(new URL(publicRecordPath(kind,r.id),u.origin),301);
   const indexed=production&&!restricted&&!r.demo&&!!r.verified;
   const related=indexed&&['news','research','tenders'].includes(r.kind)?(await many(db,"SELECT id,kind,title FROM records WHERE id!=? AND kind IN ('news','research','tenders') AND status='published' AND verified=1 AND demo=0 ORDER BY CASE WHEN category=? THEN 0 WHEN kind=? THEN 1 ELSE 2 END, updated_at DESC,id LIMIT 5",r.id,r.category,r.kind)).filter(x=>safeRecordId(x.id)):[];
   return htmlResponse(recordPage(r,indexed,related),indexed,200,method);
  }
  const kind=browse[1]||'',restricted=membershipEnabled(env)&&restrictedKinds.has(kind);if(restricted&&!await membershipForRequest(req,env))return membershipPreview(kind,p,method);const pageRaw=u.searchParams.get('page')||'1',page=Number(pageRaw);
  if(!Number.isSafeInteger(page)||page<1||page>1334)return htmlResponse(publicHTML({title:'Page unavailable | Fluxera Energy',description:'Browse published records.',path:'/browse/',content:'<div class="article"><h1>Page unavailable</h1><a href="/browse/">Browse publications</a></div>',indexed:false}),false,404,method);
  const path='/browse/'+(kind?kind+'/':'')+(page>1?'?page='+page:''),heading=kind?sectionTitles[kind]:'Public energy intelligence library';
  const rows=await many(db,"SELECT id,kind,title,category,organisation,location,summary,updated_at,demo,verified FROM records WHERE status='published' AND (demo=0 OR ?=1) AND (verified=1 OR ?=1)"+(kind?' AND kind=?':membershipEnabled(env)?" AND kind NOT IN ('recycling','companies')":'')+" ORDER BY updated_at DESC,id LIMIT 31 OFFSET ?",+demoMode(env),+demoMode(env),...(kind?[kind]:[]),(page-1)*30);
  if(page>1&&!rows.length)return htmlResponse(publicHTML({title:'Page unavailable | Fluxera Energy',description:'Browse published records.',path:'/browse/',content:'<div class="article"><h1>No further publications</h1><a href="/browse/">Browse publications</a></div>',indexed:false}),false,404,method);
  const cards=rows.slice(0,30).map(r=>'<article class="browse-card"><p class="eyebrow">'+e(sectionTitles[r.kind])+' · '+e(r.category)+'</p><h2><a href="'+e(publicRecordPath(r.kind,r.id))+'">'+e(r.title)+'</a></h2><p>'+e(r.summary)+'</p><small>'+e(r.organisation)+' · '+e(r.location)+(r.demo?' · Test example':'')+'</small></article>').join('');
  const nav='<nav class="browse-nav" aria-label="Filter by section"><a href="/browse/"'+(!kind?' aria-current="page"':'')+'>All publications</a>'+KINDS.map(k=>'<a href="/browse/'+k+'/"'+(kind===k?' aria-current="page"':'')+'>'+e(sectionTitles[k])+'</a>').join('')+'</nav>';
  const paging='<nav class="paging" aria-label="Pagination">'+(page>1?'<a href="/browse/'+(kind?kind+'/':'')+(page>2?'?page='+(page-1):'')+'">Previous page</a>':'')+(rows.length>30?'<a href="/browse/'+(kind?kind+'/':'')+'?page='+(page+1)+'">Next page</a>':'')+'</nav>';
  const content='<nav class="breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/browse/">Browse publications</a></nav><h1>'+e(heading)+(page>1?' — page '+page:'')+'</h1><p class="lead">Explore published energy intelligence, industry research and reviewed business information from Fluxera Energy.</p>'+(!kind||kind==='news'||kind==='research'?'<p><a href="/feed.xml">Subscribe to news &amp; research via RSS</a></p>':'')+nav+'<div class="browse-grid">'+(cards||'<p>No reviewed records in this section yet. <a href="/'+(kind?kind+'/':'')+'">Visit the main website</a>.</p>')+'</div>'+paging;
  return htmlResponse(publicHTML({title:heading+' | Fluxera Energy',description:'Browse published energy tenders, original BESS research and reviewed industry information on Fluxera Energy.',path,content,indexed:production&&!restricted,section:'browse'}),production&&!restricted,200,method);
 }catch(error){console.error('Public page unavailable',error?.message);return htmlResponse(publicHTML({title:'Temporarily unavailable | Fluxera Energy',description:'Please try again shortly.',path:'/',content:'<div class="article"><h1>Temporarily unavailable</h1><a href="/">Go to home</a></div>',indexed:false}),false,503,method);}
}

// Owner-authorized editorial automation. Hosted MCP verifies the caller before
// forwarding their identity. These tools never read private submissions or survey data.
const EDITORIAL_KINDS=['tenders','news','research'];
const editorialTools=[
 {name:'read_organic_growth',description:'Owner-only read-only aggregate of tagged organic public landing requests over the last 30 days (IST). These are requests, not unique human visits, leads or sales.',inputSchema:{type:'object',properties:{},additionalProperties:false}},
 {name:'create_recovery_checkpoint',description:'Create a private encrypted same-provider logical checkpoint of current production business tables. Owner only. Returns counts, checksum and readback integrity, never row data. No restore is performed. Use a stable idempotency key and explicit confirmation.',inputSchema:{type:'object',properties:{idempotency_key:{type:'string',minLength:3,maxLength:180},confirm:{type:'boolean'}},required:['idempotency_key','confirm'],additionalProperties:false}},
 {name:'verify_recovery_checkpoint',description:'Owner-only recheck of a saved encrypted logical checkpoint, decrypt/authenticate and compare checksum and counts. Never returns row data or restores production.',inputSchema:{type:'object',properties:{id:{type:'string'}},required:['id'],additionalProperties:false}},
 {name:'check_merchant_test_link',description:'Owner-only read-only Razorpay TEST account payment-link check. No charges, no live orders, no entitlement changes. Requires separately configured test credentials.',inputSchema:{type:'object',properties:{link_id:{type:'string'},expected_paise:{type:'integer'}},required:['link_id','expected_paise'],additionalProperties:false}},

 {name:'review_tender_source',description:'Record a source-verified daily check of an existing tender, update a confirmed deadline or archive a confirmed closed/cancelled notice. Requires the verified site owner and exact current record revision. Never use when the official issuer source is inaccessible or uncertain. Source host must match the original issuer. Primary summary/body must be updated when the deadline changes.',inputSchema:{type:'object',properties:{id:{type:'string'},expected_updated_at:{type:'string'},idempotency_key:{type:'string',minLength:3,maxLength:180},reference:{type:'string'},reviewed_on:{type:'string',description:'Current YYYY-MM-DD date in India'},decision:{type:'string',enum:['active','closed','cancelled']},official_source:{type:'string',format:'uri'},deadline:{type:'string',description:'Confirmed online/controlling closing date YYYY-MM-DD'},submission_time:{type:'string'},latest_amendment:{type:'string'},note:{type:'string',minLength:20,maxLength:500},summary:{type:'string',minLength:10,maxLength:500},body:{type:'string',minLength:80,maxLength:15000}},required:['id','expected_updated_at','idempotency_key','reference','reviewed_on','decision','official_source','deadline','note'],additionalProperties:false}},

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
 if(name==='read_organic_growth')return organicMetrics(db);
 if(name==='create_recovery_checkpoint'){if(args.confirm!==true)fail(422,'Confirm creation of a private encrypted checkpoint.');return createRecoveryCheckpoint(env,owner,str(args,'idempotency_key',3,180));}
 if(name==='verify_recovery_checkpoint')return verifyRecoveryCheckpoint(env,str(args,'id',68,68));
 if(name==='check_merchant_test_link')return sandboxLinkCheck(env,str(args,'link_id',8,85),args.expected_paise);
 if(name==='list_editorial_content'){
  if(args.kind!==undefined&&!EDITORIAL_KINDS.includes(args.kind))fail(422,'Invalid editorial kind.');
  const limit=args.limit??100;if(!Number.isInteger(limit)||limit<1||limit>200)fail(422,'Invalid limit.');
  const rows=await many(db,"SELECT id,kind,title,category,organisation,location,summary,meta,created_at,updated_at FROM records WHERE status='published' AND demo=0 AND kind IN ('tenders','news','research') AND (? IS NULL OR kind=?) ORDER BY updated_at DESC LIMIT ?",args.kind??null,args.kind??null,limit);
  return {items:rows.map(row=>({...row,meta:JSON.parse(row.meta)})),limit};
 }
 if(name==='review_tender_source'){
  const id=str(args,'id',1,100),key=str(args,'idempotency_key',3,180).toLowerCase(),revision=str(args,'expected_updated_at',20,40),ref=str(args,'reference',1,180),day=str(args,'reviewed_on',10,10),decision=str(args,'decision',6,10),source=editorialSource(args.official_source),deadline=str(args,'deadline',10,10),note=str(args,'note',20,500);
  const istDay=new Date(Date.now()+330*60000).toISOString().slice(0,10);
  if(day!==istDay||!dateValid(deadline)||!['active','closed','cancelled'].includes(decision)||(decision==='active'&&deadline<istDay))fail(422,'Use the current India review date and a valid issuer-confirmed deadline/status.');
  const o=await one(db,"SELECT * FROM records WHERE id=? AND kind='tenders' AND demo=0 AND verified=1",id);
  if(!o)fail(404,'Verified tender not found.');
  const oldMeta=JSON.parse(o.meta);
  if(ref!==oldMeta.reference||new URL(editorialSource(oldMeta.source)).hostname!==new URL(source).hostname)fail(422,'Tender reference and official issuer hostname must match.');
  const submission=args.submission_time===undefined?oldMeta.submission_time||'':str(args,'submission_time',0,180);
  const amendment=args.latest_amendment===undefined?oldMeta.latest_amendment||'':str(args,'latest_amendment',0,180);
  const summary=args.summary===undefined?o.summary:str(args,'summary',10,500),body=args.body===undefined?o.body:str(args,'body',80,15000);
  const requestHash=await digest(JSON.stringify({id,key,revision,ref,day,decision,source,deadline,note,submission,amendment,summary,body}));
  const reviewId='tender-review-'+await digest(id+':'+key);
  const prior=await one(db,'SELECT * FROM tender_source_reviews WHERE id=?',reviewId);
  if(prior){if(prior.request_hash!==requestHash)fail(409,'Review key reused with different content.');return {id,review_id:reviewId,status:prior.current_status,deadline:JSON.parse(prior.current_meta).deadline,already_exists:true};}
  if(o.status!=='published'||o.updated_at!==revision)fail(409,'Tender changed or is archived. Read current revision before reviewing.');
  if(decision==='active'&&deadline!==oldMeta.deadline&&(!args.summary||!args.body||summary===o.summary||body===o.body))fail(422,'Deadline changes require revised summary and body to avoid stale dates.');
  const meta={...oldMeta,deadline,verified_on:day,review_source:source,review_note:note,tender_status:decision,...(submission?{submission_time:submission}:{}),...(amendment?{latest_amendment:amendment}:{})};
  const ts=new Date(Math.max(Date.now(),Date.parse(o.updated_at)+1)).toISOString(),status=decision==='active'?'published':'rejected';
  // All three statements share the optimistic revision and run atomically.
  await db.batch([
   db.prepare("INSERT INTO tender_source_reviews(id,record_id,review_key,request_hash,reviewed_on,decision,official_source,previous_meta,current_meta,previous_status,current_status,note,actor_id,created_at) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? FROM records WHERE id=? AND updated_at=? AND status='published' ON CONFLICT(id) DO NOTHING").bind(reviewId,id,key,requestHash,day,decision,source,o.meta,JSON.stringify(meta),o.status,status,note,owner.id,ts,id,revision),
   db.prepare("UPDATE records SET meta=?,summary=?,body=?,status=?,updated_at=? WHERE id=? AND updated_at=? AND status='published' AND EXISTS(SELECT 1 FROM tender_source_reviews WHERE id=? AND request_hash=?)").bind(JSON.stringify(meta),summary,body,status,ts,id,revision,reviewId,requestHash),
   db.prepare("INSERT INTO audit SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM tender_source_reviews WHERE id=? AND request_hash=?) ON CONFLICT(id) DO NOTHING").bind('audit-'+reviewId,owner.id,'tender-source:'+decision,id,ts,reviewId,requestHash)
  ]);
  const saved=await one(db,'SELECT * FROM tender_source_reviews WHERE id=?',reviewId);
  if(!saved||saved.request_hash!==requestHash)fail(409,'Tender changed during review. Refresh and verify again.');
  return {id,review_id:reviewId,status:saved.current_status,deadline:JSON.parse(saved.current_meta).deadline,reviewed_on:saved.reviewed_on,already_exists:false};
 }
 if(name!=='publish_editorial_record')fail(404,'Unknown editorial tool.');
 const kind=str(args,'kind',1,30);if(!EDITORIAL_KINDS.includes(kind))fail(422,'Only editorial records are supported.');
 const key=str(args,'idempotency_key',3,200).toLowerCase();
 const source=editorialSource(args.source);
 const meta=args.metadata??{};if(typeof meta!=='object'||Array.isArray(meta)||meta===null)fail(422,'Invalid metadata.');
 if(kind==='tenders'){
  const ref=str(meta,'reference',1,180),deadline=str(meta,'deadline',10,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(deadline)||!Number.isFinite(Date.parse(deadline))||new Date(deadline).toISOString().slice(0,10)!==deadline)fail(422,'Use the official tender deadline in YYYY-MM-DD format.');
  if(deadline<new Date(Date.now()+330*60000).toISOString().slice(0,10))fail(422,'Do not publish a closed tender.');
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
 let rpc;try{const body=new TextDecoder().decode(await boundedBody(req,40000));rpc=JSON.parse(body);}catch(e){if(e instanceof HttpError&&e.status===413)return json({error:'Request too large'},413);return json({jsonrpc:'2.0',id:null,error:{code:-32700,message:'Parse error'}});}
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
