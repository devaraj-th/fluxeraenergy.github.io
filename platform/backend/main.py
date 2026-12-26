"""Fluxera's modular API. PostgreSQL in deployment; SQLite for isolated local QA."""
import hashlib, hmac, json, os, re, secrets, sqlite3, time, uuid, unicodedata
from html import escape
from urllib.parse import quote, urlparse
from contextlib import asynccontextmanager, contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, JSONResponse, HTMLResponse, RedirectResponse, PlainTextResponse
from pydantic import BaseModel, ConfigDict, Field

ROOT=Path(__file__).resolve().parents[1]
SOURCED_PRODUCTS=json.loads((ROOT/'data/reference-products.json').read_text())
DSN=os.getenv('DATABASE_URL','')
LOCAL=os.getenv('SQLITE_PATH',str(ROOT/'fluxera.db'))
DEMO=os.getenv('FLUXERA_DEMO','0')=='1'
SECURE=os.getenv('COOKIE_SECURE','0')=='1'
KINDS=('tenders','news','research','marketplace','recycling','companies')
ROLES=('buyer','supplier','company_admin','editor','admin')
EMAIL=re.compile(r'^[^\s@]+@[^\s@]+\.[^\s@]+$')
LIMITS={}

def now(): return datetime.now(timezone.utc).isoformat()
def uid(): return str(uuid.uuid4())
def digest(s): return hashlib.sha256(s.encode()).hexdigest()
def hashpass(password,salt=None):
    salt=salt or secrets.token_hex(16)
    return salt+':'+hashlib.pbkdf2_hmac('sha256',password.encode(),salt.encode(),200_000).hex()
def checkpass(password,stored):
    return hmac.compare_digest(hashpass(password,stored.split(':')[0]),stored)
def email(value):
    v=value.strip().lower()
    if len(v)>254 or not EMAIL.fullmatch(v): raise HTTPException(422,'Enter a valid email address.')
    return v

def db():
    if DSN:
        import psycopg
        from psycopg.rows import dict_row
        return psycopg.connect(DSN,row_factory=dict_row)
    cn=sqlite3.connect(LOCAL,timeout=10);cn.row_factory=sqlite3.Row;cn.execute('PRAGMA foreign_keys=ON');return cn

def run(c,sql,*args): return c.execute(sql.replace('?', '%s') if DSN else sql,args)
@contextmanager
def transaction():
    c=db()
    try:
        yield c;c.commit()
    except Exception:
        c.rollback();raise
    finally: c.close()
def one(c,sql,*args):
    row=run(c,sql,*args).fetchone();return dict(row) if row else None
def many(c,sql,*args): return [dict(r) for r in run(c,sql,*args).fetchall()]
def record(r):
    r=dict(r);r['meta']=json.loads(r['meta']);r['demo']=bool(r['demo']);r['verified']=bool(r['verified']);return r
def user_public(u): return {k:u[k] for k in ('id','name','email','role')}
def audit(c,actor,action,target=None):run(c,'INSERT INTO audit VALUES (?,?,?,?,?)',uid(),actor,action,target,now())
def require(c,request,roles=None):
    token=request.cookies.get('fluxera_session','');u=one(c,'SELECT u.* FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token=? AND s.expires>?',digest(token),int(time.time())) if token else None
    if not u:raise HTTPException(401,'Sign in to continue.')
    if roles and u['role'] not in roles:raise HTTPException(403,'You do not have permission for this action.')
    return u

def create_session(c,u,response):
    token=secrets.token_urlsafe(32);run(c,'DELETE FROM sessions WHERE expires<=?',int(time.time()));run(c,'INSERT INTO sessions VALUES (?,?,?)',digest(token),u['id'],int(time.time())+604800)
    response.set_cookie('fluxera_session',token,httponly=True,secure=SECURE,samesite='lax',max_age=604800,path='/');return {'user':user_public(u)}

def insert_record(c,r,owner,status='pending',demo=0,verified=0):
    ident=r.get('id') or uid();ts=now();run(c,'INSERT INTO records VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT (id) DO NOTHING',ident,r['kind'],r['title'],r['category'],r.get('location','India'),r.get('organisation',''),r['summary'],r.get('body',''),json.dumps(r.get('meta',{})),status,demo,owner,verified,ts,ts);return ident

def setup():
    with transaction() as c:
        for stmt in (ROOT/'backend/schema.sql').read_text().split(';'):
            if stmt.strip():run(c,stmt)
        if DSN:run(c,(ROOT/'backend/postgres_search.sql').read_text())
        if DEMO:
            for r in json.loads((ROOT/'data/demo.json').read_text()):insert_record(c,r,None,'published',1)
            if not one(c,'SELECT id FROM users WHERE email=?','admin@fluxera.test'):
                run(c,'INSERT INTO users VALUES (?,?,?,?,?,?)','demo-admin','Fluxera Test Admin','admin@fluxera.test',hashpass('FluxeraTest!2026'),'admin',now())
        admin_email=os.getenv('ADMIN_EMAIL');admin_password=os.getenv('ADMIN_PASSWORD')
        if admin_email and admin_password:
            if len(admin_password)<12:raise RuntimeError('ADMIN_PASSWORD must have at least 12 characters')
            if not one(c,'SELECT id FROM users WHERE email=?',admin_email.lower()):run(c,'INSERT INTO users VALUES (?,?,?,?,?,?)',uid(),'Platform administrator',email(admin_email),hashpass(admin_password),'admin',now())

@asynccontextmanager
async def lifespan(app):setup();yield
app=FastAPI(title='Fluxera Energy API',version='0.1.0',lifespan=lifespan)

@app.middleware('http')
async def protect(request,call_next):
    # Same-origin browser mutations only; clients without Origin may use API directly.
    if request.method not in ('GET','HEAD','OPTIONS') and request.headers.get('origin'):
        from urllib.parse import urlparse
        if urlparse(request.headers['origin']).netloc!=request.headers.get('host'):
            return JSONResponse({'detail':'Cross-origin request rejected.'},403)
    if request.url.path in ('/api/login','/api/register','/api/newsletter','/api/survey','/api/marketplace-intakes','/api/report-requests') and request.method=='POST':
        key=(request.client.host if request.client else 'unknown',request.url.path);t=time.time();recent=[x for x in LIMITS.get(key,[]) if t-x<60]
        if len(recent)>=(10 if request.url.path in ('/api/survey','/api/marketplace-intakes','/api/report-requests') else 20):return JSONResponse({'detail':'Too many requests; wait a minute.'},429)
        LIMITS[key]=recent+[t]
    response=await call_next(request);response.headers['X-Content-Type-Options']='nosniff';response.headers['Referrer-Policy']='strict-origin-when-cross-origin';response.headers['X-Frame-Options']='DENY'
    if request.url.path.startswith('/api'):response.headers['Cache-Control']='no-store'
    return response

class Account(BaseModel):
    model_config=ConfigDict(extra='forbid')
    name:str=Field(min_length=2,max_length=100);email:str=Field(max_length=254);password:str=Field(min_length=8,max_length=128);role:Literal['buyer','supplier']='buyer'
class Login(BaseModel):email:str=Field(max_length=254);password:str=Field(max_length=128)
class EmailInput(BaseModel):email:str=Field(max_length=254)
class SavedInput(BaseModel):record_id:str=Field(max_length=100)
class AlertInput(BaseModel):category:str=Field(min_length=1,max_length=100)
class EnquiryInput(BaseModel):record_id:str|None=None;subject:str=Field(min_length=3,max_length=150);message:str=Field(min_length=10,max_length=3000)
class RecordInput(BaseModel):
    kind:Literal['tenders','news','research','marketplace','recycling','companies'];title:str=Field(min_length=3,max_length=180);category:str=Field(min_length=1,max_length=100);location:str=Field(max_length=100);organisation:str=Field(max_length=180);summary:str=Field(min_length=10,max_length=500);body:str=Field(max_length=15000);meta:dict[str,str]=Field(default_factory=dict);status:Literal['pending','draft','published','rejected']='pending';demo:bool=False;verified:bool=False
class Moderation(BaseModel):status:Literal['pending','draft','published','rejected'];verified:bool=False
class RoleUpdate(BaseModel):role:Literal['buyer','supplier','company_admin','editor','admin']
class EnquiryStatus(BaseModel):status:Literal['new','in_review','closed']

SEARCH_ALIASES={'bess':['bess','battery energy storage'],'battery':['battery','batteries'],'batteries':['battery','batteries'],'lithium':['lithium','li-ion','li ion','liion'],'tumkur':['tumkur','tumakuru'],'tumakuru':['tumkur','tumakuru'],'tender':['tender','tenders','procurement'],'tenders':['tender','tenders','procurement'],'recycling':['recycling','recycler','recycle'],'recycler':['recycling','recycler','recycle']}
def search_tokens(q):
    q=unicodedata.normalize('NFKC',q[:120]).lower()
    q=re.sub(r'\bli[- ]?ion\b','lithium',q)
    q=re.sub(r'\bbattery energy storage(?: system[s]?)?\b','bess',q)
    return [t[:40] for t in list(dict.fromkeys(t for t in re.findall('[a-z0-9]+',q) if t not in {'a','an','the','and','for','of','in','to','with','near'}))[:8]]
def pattern(expr,token,args):
    variants=SEARCH_ALIASES.get(token,[token]);args.extend('%'+v+'%' for v in variants)
    return '('+' OR '.join(expr+' LIKE ?' for v in variants)+')'
def criteria(kind,q='',category='',location=''):
    clauses=["status='published'"];args=[]
    if not DEMO:clauses.append('demo=0')
    if kind:clauses.append('kind=?');args.append(kind)
    for token in search_tokens(q):
        clauses.append(pattern("LOWER(kind || ' ' || title || ' ' || summary || ' ' || category || ' ' || organisation || ' ' || location)",token,args))
    if category:clauses.append('category=?');args.append(category)
    if location:clauses.append('location=?');args.append(location)
    return ' AND '.join(clauses),args
def search_order(q,sort):
    args=[];tokens=search_tokens(q)
    if sort=='title':return 'title ASC,id ASC',args
    if sort=='newest' or not tokens:return 'updated_at DESC,title ASC,id ASC',args
    ranks=['CASE WHEN '+pattern('LOWER(title)',t,args)+' THEN 1 ELSE 0 END' for t in tokens]
    return '('+' + '.join(ranks)+') DESC,verified DESC,updated_at DESC,title ASC,id ASC',args
@app.get('/api/health')
def health():
    with transaction() as c:one(c,'SELECT 1 AS ok')
    return {'ok':True,'demo':DEMO,'database':'postgresql' if DSN else 'sqlite'}
@app.get('/api/session')
def session(request:Request):
    with transaction() as c:
        try:return {'user':user_public(require(c,request)),'demo':DEMO}
        except HTTPException:return {'user':None,'demo':DEMO}
@app.post('/api/register',status_code=201)
def register(a:Account,response:Response):
    e=email(a.email)
    with transaction() as c:
        if one(c,'SELECT id FROM users WHERE email=?',e):raise HTTPException(409,'An account with that email already exists.')
        u={'id':uid(),'name':a.name.strip(),'email':e,'role':a.role};run(c,'INSERT INTO users VALUES (?,?,?,?,?,?)',u['id'],u['name'],e,hashpass(a.password),a.role,now());audit(c,u['id'],'register',u['id']);return create_session(c,u,response)
@app.post('/api/login')
def login(a:Login,response:Response):
    with transaction() as c:
        u=one(c,'SELECT * FROM users WHERE email=?',email(a.email))
        if not u or not checkpass(a.password,u['password']):raise HTTPException(401,'Incorrect email or password.')
        return create_session(c,u,response)
@app.post('/api/logout')
def logout(request:Request,response:Response):
    with transaction() as c:run(c,'DELETE FROM sessions WHERE token=?',digest(request.cookies.get('fluxera_session','')))
    response.delete_cookie('fluxera_session',path='/');return {'ok':True}
def valid_reference_id(v):
    return isinstance(v,str) and (bool(re.fullmatch(r'FE-MP-(00[1-9]|01[0-9]|02[0-9]|030)',v)) or any(p['id']==v and p['active'] for p in SOURCED_PRODUCTS))

@app.get('/api/marketplace-reference-visibility')
def reference_visibility():
    with transaction() as c:
        rows=many(c,"SELECT meta FROM records WHERE kind='marketplace' AND status='published' AND demo=0 AND meta LIKE ?",'%reference_id%')
    values=set()
    for row in rows:
        try:
            value=json.loads(row['meta']).get('reference_id')
            if valid_reference_id(value):values.add(value)
        except (ValueError,TypeError,AttributeError):pass
    return {'replaced':sorted(values)}

@app.get('/api/catalog/{kind}')
def catalog(kind:str,q:str='',category:str='',location:str='',sort:str='relevance'):
    if kind not in KINDS:raise HTTPException(404,'Module not found.')
    with transaction() as c:
        where,args=criteria(kind,q,category,location);order,rank_args=search_order(q,sort); rows=many(c,f'SELECT * FROM records WHERE {where} ORDER BY {order} LIMIT 250',*args,*rank_args)
        facets=many(c,"SELECT DISTINCT category,location FROM records WHERE kind=? AND status='published'",kind)
        return {'items':[record(r) for r in rows],'categories':sorted({r['category'] for r in facets}),'locations':sorted({r['location'] for r in facets})}
@app.get('/api/search')
def search(q:str='',kind:str='',sort:str='relevance'):
    if kind and kind not in KINDS:raise HTTPException(422,'Invalid module.')
    with transaction() as c:
        where,args=criteria(kind,q);order,rank_args=search_order(q,sort)
        return {'items':[record(r) for r in many(c,f'SELECT * FROM records WHERE {where} ORDER BY {order} LIMIT 200',*args,*rank_args)]}
@app.get('/api/catalog/{kind}/{id}')
def detail(kind:str,id:str):
    with transaction() as c:
        r=one(c,"SELECT * FROM records WHERE kind=? AND id=? AND status='published'",kind,id)
        if not r:raise HTTPException(404,'Listing not found.')
        return record(r)
@app.get('/api/workspace')
def workspace(request:Request):
    with transaction() as c:
        u=require(c,request);i=u['id'];return {'saved':[record(r) for r in many(c,"SELECT r.* FROM records r JOIN saved s ON s.record_id=r.id WHERE s.user_id=? AND r.status='published'",i)],'alerts':many(c,'SELECT * FROM alerts WHERE user_id=? ORDER BY created_at DESC',i),'enquiries':many(c,'SELECT e.*,r.title AS listing FROM enquiries e LEFT JOIN records r ON r.id=e.record_id WHERE e.user_id=? OR r.owner_id=? ORDER BY e.created_at DESC',i,i),'submissions':[record(r) for r in many(c,'SELECT * FROM records WHERE owner_id=? ORDER BY updated_at DESC',i)]}
@app.post('/api/saved')
def save(a:SavedInput,request:Request):
    with transaction() as c:
        u=require(c,request);i=u['id'];rid=a.record_id
        if not one(c,"SELECT id FROM records WHERE id=? AND status='published'",rid):raise HTTPException(404,'Listing not found.')
        exists=one(c,'SELECT record_id FROM saved WHERE user_id=? AND record_id=?',i,rid)
        if exists:run(c,'DELETE FROM saved WHERE user_id=? AND record_id=?',i,rid)
        else:run(c,'INSERT INTO saved VALUES (?,?) ON CONFLICT DO NOTHING',i,rid)
        return {'saved':not bool(exists)}
@app.post('/api/alerts')
def alert(a:AlertInput,request:Request):
    with transaction() as c:
        u=require(c,request);run(c,'INSERT INTO alerts VALUES (?,?,?,?) ON CONFLICT DO NOTHING',uid(),u['id'],a.category.strip(),now());return {'ok':True}
@app.delete('/api/alerts/{id}')
def remove_alert(id:str,request:Request):
    with transaction() as c:u=require(c,request);run(c,'DELETE FROM alerts WHERE id=? AND user_id=?',id,u['id']);return {'ok':True}
@app.post('/api/enquiries',status_code=201)
def enquiry(a:EnquiryInput,request:Request):
    with transaction() as c:
        u=require(c,request)
        if a.record_id and not one(c,"SELECT id FROM records WHERE id=? AND status='published'",a.record_id):raise HTTPException(404,'Listing not found.')
        i=uid();run(c,'INSERT INTO enquiries VALUES (?,?,?,?,?,?,?)',i,u['id'],a.record_id,a.subject,a.message,'new',now());audit(c,u['id'],'enquiry',i);return {'id':i}
class SurveyInput(BaseModel):
    model_config=ConfigDict(extra='forbid')
    role:Literal['Developer / IPP','EPC / system integrator','Supplier / manufacturer','Utility / grid operator','Investor / consultant','Researcher / student','Homeowner / individual','EV owner','Other']
    sector:Literal['Battery energy storage','Solar / wind / renewables','Power & utilities','Battery manufacturing / recycling','Energy services','Residential energy','Electric mobility','Other']
    interest:Literal['Tender opportunities','Market news & research','Find suppliers / procurement','Battery recycling','List my company / products','Pre-bid & bid evaluation','Home batteries / backup','Residential solar','EV battery replacement','Other']
    challenge:str=Field(default='',max_length=1000)
    source:Literal['home','business','home-energy','intelligence','tenders','news','research','marketplace','recycling','companies','search','workspace','about','privacy','admin']
    consent:bool=Field(strict=True)
    name:str=Field(default='',max_length=100)
    company:str=Field(default='',max_length=180)
    email:str=Field(default='',max_length=254)

@app.post('/api/survey',status_code=201)
def visitor_survey(a:SurveyInput):
    name,company,mail=a.name.strip(),a.company.strip(),a.email.strip()
    if not a.consent and (name or company or mail):raise HTTPException(422,'Contact details require your consent.')
    if a.consent:mail=email(mail)
    with transaction() as c:
        run(c,'INSERT INTO visitor_surveys VALUES (?,?,?,?,?,?,?,?,?,?,?)',uid(),a.role,a.sector,a.interest,a.challenge.strip(),a.source,int(a.consent),name,company,mail,now())
    return {'ok':True}

class ReportRequestInput(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    id:str=Field(pattern=r'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$')
    report_id:Literal['FE-TI-2026-001','FE-TI-2026-002']
    name:str=Field(min_length=2,max_length=100)
    company:str=Field(default='',max_length=180)
    email:str=Field(min_length=1,max_length=254)
    notes:str=Field(default='',max_length=700)
    consent:bool=Field(strict=True)

@app.post('/api/report-requests',status_code=201)
def report_request(a:ReportRequestInput):
    if not a.consent:raise HTTPException(422,'Contact consent is required.')
    titles={'FE-TI-2026-001':'SECI BESS supplier empanelment','FE-TI-2026-002':'NGEL BESS EPC Tranche I'}
    challenge=f'Purchase quotation: {a.report_id} — {titles[a.report_id]} | Edition 25 Dec 2026'+(' | '+a.notes if a.notes else '')
    with transaction() as c:
        run(c,'INSERT INTO visitor_surveys VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',a.id,'Not specified','Battery energy storage','Tender report purchase enquiry',challenge,'tenders',1,a.name,a.company,email(a.email),now())
        run(c,'INSERT INTO premium_orders(id,sku,buyer_email,buyer_name,company,notes,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',a.id,a.report_id,email(a.email),a.name,a.company,a.notes,now(),now())
    return {'id':a.id,'status':'received'}

class MarketplaceIntakeInput(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    id:str=Field(pattern=r'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$')
    intent:Literal['buy','sell']
    name:str=Field(min_length=2,max_length=100)
    company:str=Field(default='',max_length=180)
    city:str=Field(min_length=2,max_length=100)
    product:str=Field(min_length=3,max_length=200)
    details:str=Field(default='',max_length=1500)
    email:str=Field(default='',max_length=254)
    phone:str=Field(default='',max_length=30)
    consent:bool=Field(strict=True)
    listing_id:str=Field(default='',max_length=100)
    catalogue_id:str=Field(default='',max_length=40)
    quantity:str=Field(default='',max_length=80)
class IntakeStatusInput(BaseModel):
    status:Literal['new','in_review','contacted','closed']

@app.post('/api/marketplace-intakes',status_code=201)
def marketplace_intake(a:MarketplaceIntakeInput):
    if not a.consent:raise HTTPException(422,'Please confirm contact consent.')
    if a.intent=='sell' and not a.company:raise HTTPException(422,'Enter your business name.')
    if not a.email and not a.phone:raise HTTPException(422,'Enter a phone number or email address.')
    mail=email(a.email) if a.email else ''
    if a.phone and (not re.fullmatch(r'\+?[0-9][0-9 ()-]*',a.phone) or not 7<=len(re.sub(r'[^0-9]','',a.phone))<=15):
        raise HTTPException(422,'Enter a valid phone number.')
    if a.catalogue_id:
        if a.intent!='buy' or a.listing_id:raise HTTPException(422,'Choose one buying product.')
        model=next((p for p in SOURCED_PRODUCTS if p['id']==a.catalogue_id and p['active']),None)
        if not model or not a.quantity:raise HTTPException(422,'Choose a valid sourced model and quantity.')
        a.product=model['title']
        a.details=f"SOURCING RFQ {model['id']} | {model['brand']} {model['model']} | Qty: {a.quantity} | INR {model['priceMin']}/{model['priceUnit']} ({model['priceBasis']}, {model['priceCheckedOn']}) | Source: {model['priceUrl']} | Not a confirmed quote or stock.\n"+a.details
        if len(a.details)>2000:raise HTTPException(422,'Please shorten requirement details.')
    with transaction() as c:
        if a.listing_id and a.intent!='buy':raise HTTPException(422,'Only buying requests can target a product listing.')
        if one(c,'SELECT id FROM marketplace_intakes WHERE id=?',a.id.lower()):return {'id':a.id.lower(),'status':'received'}
        if a.listing_id and not one(c,"SELECT id FROM records WHERE id=? AND kind='marketplace' AND status='published' AND (demo=0 OR ?=1)",a.listing_id,int(DEMO)):raise HTTPException(422,'This listing is no longer available. Start a general buying request.')
        ts=now();inserted=run(c,"INSERT INTO marketplace_intakes(id,intent,name,company,city,product,details,email,phone,consent,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,1,'new',?,?) ON CONFLICT(id) DO NOTHING",a.id.lower(),a.intent,a.name,a.company,a.city,a.product,a.details,mail,a.phone,ts,ts)
        if a.listing_id and inserted.rowcount==1:run(c,'INSERT INTO marketplace_request_targets VALUES (?,?,?) ON CONFLICT(intake_id) DO NOTHING',a.id.lower(),a.listing_id,ts)
    return {'id':a.id.lower(),'status':'received'}

@app.get('/api/admin/marketplace-intakes')
def marketplace_intakes(request:Request,status:str='',intent:str='',offset:int=0):
    with transaction() as c:
        require(c,request,('admin',))
        if status not in ('','new','in_review','contacted','closed') or intent not in ('','buy','sell') or not 0<=offset<=100000:raise HTTPException(422,'Invalid queue filter.')
        filters=[];args=[]
        if status:filters.append('i.status=?');args.append(status)
        if intent:filters.append('i.intent=?');args.append(intent)
        where=' WHERE '+' AND '.join(filters) if filters else ''
        rows=many(c,'SELECT i.*,p.record_id AS listing_id,r.title AS listing_title,r.status AS listing_status,t.record_id AS requested_listing_id,tr.title AS requested_listing_title,(SELECT COUNT(*) FROM marketplace_matches m WHERE m.intake_id=i.id) AS match_count FROM marketplace_intakes i LEFT JOIN marketplace_publications p ON p.intake_id=i.id LEFT JOIN records r ON r.id=p.record_id LEFT JOIN marketplace_request_targets t ON t.intake_id=i.id LEFT JOIN records tr ON tr.id=t.record_id'+where+' ORDER BY i.created_at DESC,i.id DESC LIMIT 51 OFFSET ?',*args,offset)
        return {'items':rows[:50],'next_offset':offset+50 if len(rows)>50 else None}

class MarketplaceMatchInput(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    record_id:str=Field(min_length=1,max_length=100)
class MarketplaceMatchUpdate(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    status:Literal['shortlisted','contacted','quote_received','converted','declined']
    notes:str=Field(max_length=2000)

def buyer_request(c,id):
    intake=one(c,"SELECT i.*,t.record_id AS requested_listing_id FROM marketplace_intakes i LEFT JOIN marketplace_request_targets t ON t.intake_id=i.id WHERE i.id=?",id)
    if not intake:raise HTTPException(404,'Request not found.')
    if intake['intent']!='buy':raise HTTPException(422,'Only buyers have supplier matches.')
    return intake

@app.get('/api/admin/marketplace-intakes/{id}/matches')
def marketplace_matches(id:str,request:Request,q:str=''):
    with transaction() as c:
        require(c,request,('admin',));intake=buyer_request(c,id)
        q=q.strip()[:120];target=intake['requested_listing_id'] or ''
        words=list(dict.fromkeys(w for w in re.findall(r'[a-z0-9]{2,}',(q or intake['product']).lower()) if w not in ('the','and','for','with','need','buy','want','from')))[:8]
        hay="LOWER(r.title || ' ' || r.category || ' ' || r.summary || ' ' || r.organisation || ' ' || r.location)"
        conditions=[hay+' LIKE ?' for w in words]
        if q:
            where='('+' OR '.join(conditions)+')' if conditions else '1=0';args=['%'+w+'%' for w in words]
        else:
            where='(r.id=?'+(' OR '+' OR '.join(conditions) if conditions else '')+')';args=[target]+['%'+w+'%' for w in words]
        candidates=many(c,"SELECT r.id,r.title,r.organisation,r.location,r.category,r.verified,r.demo FROM records r WHERE r.kind='marketplace' AND r.status='published' AND (r.demo=0 OR ?=1) AND "+where+" ORDER BY CASE WHEN r.id=? THEN 0 ELSE 1 END,r.title,r.id LIMIT 50",int(DEMO),*args,target)
        matches=many(c,"SELECT m.*,r.title,r.organisation,r.location,r.status AS listing_status,r.verified,r.demo,p.intake_id AS seller_intake_id,si.email AS seller_email,si.phone AS seller_phone FROM marketplace_matches m JOIN records r ON r.id=m.record_id LEFT JOIN marketplace_publications p ON p.record_id=r.id LEFT JOIN marketplace_intakes si ON si.id=p.intake_id WHERE m.intake_id=? ORDER BY m.created_at,m.id",id)
        return {'candidates':candidates,'matches':matches,'requested_listing_id':target or None}

@app.post('/api/admin/marketplace-intakes/{id}/matches',status_code=201)
def marketplace_match_create(id:str,a:MarketplaceMatchInput,request:Request):
    with transaction() as c:
        admin=require(c,request,('admin',));intake=buyer_request(c,id);rid=a.record_id
        existing=one(c,'SELECT id,status FROM marketplace_matches WHERE intake_id=? AND record_id=?',id,rid)
        if existing:return {**existing,'already_exists':True}
        if intake['status']=='closed':raise HTTPException(409,'Reopen the buyer request before adding a supplier.')
        if not one(c,"SELECT id FROM records WHERE id=? AND kind='marketplace' AND status='published' AND (demo=0 OR ?=1)",rid,int(DEMO)):raise HTTPException(422,'Select an available published marketplace listing.')
        key=digest('marketplace-match:'+id+':'+rid);mid='match-'+key[:36];ts=now()
        run(c,"INSERT INTO marketplace_matches(id,intake_id,record_id,status,notes,created_at,updated_at) VALUES (?,?,?,'shortlisted','',?,?) ON CONFLICT(intake_id,record_id) DO NOTHING",mid,id,rid,ts,ts)
        run(c,'INSERT INTO audit VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING','marketplace-match-'+key,admin['id'],'marketplace-match:shortlisted',mid,ts)
        return {'id':mid,'status':'shortlisted','already_exists':False}

@app.patch('/api/admin/marketplace-matches/{id}')
def marketplace_match_update(id:str,a:MarketplaceMatchUpdate,request:Request):
    with transaction() as c:
        admin=require(c,request,('admin',))
        if not one(c,'SELECT id FROM marketplace_matches WHERE id=?',id):raise HTTPException(404,'Supplier match not found.')
        run(c,'UPDATE marketplace_matches SET status=?,notes=?,updated_at=? WHERE id=?',a.status,a.notes,now(),id)
        audit(c,admin['id'],'marketplace-match:'+a.status,id)
    return {'ok':True}

class MarketplacePublicationInput(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
    title:str=Field(min_length=3,max_length=180)
    organisation:str=Field(min_length=2,max_length=180)
    location:str=Field(min_length=2,max_length=100)
    category:str=Field(min_length=1,max_length=100)
    summary:str=Field(min_length=10,max_length=500)
    body:str=Field(default='',max_length=3000)
    chemistry:str=Field(default='',max_length=100)
    capacity:str=Field(default='',max_length=100)
    power:str=Field(default='',max_length=100)
    warranty:str=Field(default='',max_length=200)
    specs:str=Field(default='',max_length=500)
    publish_consent:bool=Field(strict=True)
    review_confirmed:bool=Field(strict=True)

@app.post('/api/admin/marketplace-intakes/{id}/publish',status_code=201)
def marketplace_publish(id:str,a:MarketplacePublicationInput,request:Request):
    with transaction() as c:
        admin=require(c,request,('admin',))
        intake=one(c,'SELECT * FROM marketplace_intakes WHERE id=?',id)
        if not intake:raise HTTPException(404,'Request not found.')
        if intake['intent']!='sell':raise HTTPException(422,'Only seller registrations can become public product listings.')
        if not a.publish_consent or not a.review_confirmed:raise HTTPException(422,'Confirm supplier publication permission and review of all public fields.')
        query='SELECT p.record_id AS id,r.title,r.status FROM marketplace_publications p JOIN records r ON r.id=p.record_id WHERE p.intake_id=?'
        existing=one(c,query,id)
        if existing:return {**existing,'already_exists':True}
        data=a.model_dump()
        meta={'pricing':'Request a quotation','enquiry_handling':'Enquiries reviewed by Fluxera'}
        for k in ('chemistry','capacity','power','warranty','specs'):
            if data[k]:meta[k]=data[k]
        public=' '.join([data[k] for k in ('title','organisation','location','category','summary','body')]+list(meta.values())).lower()
        if any(intake[k] and intake[k].lower() in public for k in ('email','phone')):raise HTTPException(422,'Remove the private contact details from public listing fields.')
        key=digest('marketplace-publication:'+id);rid='mp-'+key[:36];ts=now()
        row={k:data[k] for k in ('title','organisation','location','category','summary','body')}
        row.update(kind='marketplace',id=rid,meta=meta)
        insert_record(c,row,admin['id'],'published',int(DEMO),0)
        run(c,'INSERT INTO marketplace_publications(intake_id,record_id,approved_by,publish_consent,created_at) VALUES (?,?,?,1,?) ON CONFLICT(intake_id) DO NOTHING',id,rid,admin['id'],ts)
        run(c,"UPDATE marketplace_intakes SET status='closed',updated_at=? WHERE id=?",ts,id)
        run(c,'INSERT INTO audit VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING','marketplace-publish-'+key,admin['id'],'marketplace-intake:publish',rid,ts)
        saved=one(c,query,id)
        if not saved:raise HTTPException(500,'Publication could not be confirmed.')
        return {**saved,'already_exists':False}

@app.patch('/api/admin/marketplace-intakes/{id}')
def marketplace_intake_status(id:str,a:IntakeStatusInput,request:Request):
    with transaction() as c:
        u=require(c,request,('admin',))
        if not one(c,'SELECT id FROM marketplace_intakes WHERE id=?',id):raise HTTPException(404,'Request not found.')
        if a.status!='closed' and one(c,'SELECT intake_id FROM marketplace_publications WHERE intake_id=?',id):raise HTTPException(409,'A listing is already linked; manage its publication under Content & listings.')
        run(c,'UPDATE marketplace_intakes SET status=?,updated_at=? WHERE id=?',a.status,now(),id);audit(c,u['id'],'marketplace-intake:'+a.status,id)
    return {'ok':True}

# Account-based commercial workspace: separate from guest intakes.
SUPPLIER_ROLES=('supplier','company_admin')
RFQ_SELECT="SELECT f.id,f.record_id,f.buyer_id,f.supplier_id,f.subject,f.requirements,f.status,f.created_at,f.updated_at,r.title,r.organisation,r.status AS listing_status,q.total_inr,q.taxes,q.delivery_days,q.valid_until,q.warranty,q.terms,q.created_at AS quoted_at FROM commercial_rfqs f JOIN records r ON r.id=f.record_id LEFT JOIN commercial_quotes q ON q.rfq_id=f.id"
CLAIM_SELECT="SELECT c.*,r.title,r.organisation,u.name AS account_name,u.email AS account_email FROM listing_claims c JOIN records r ON r.id=c.record_id JOIN users u ON u.id=c.user_id"
UPDATE_SELECT="SELECT x.*,r.title,r.organisation,r.summary AS current_summary,r.body AS current_body FROM listing_update_requests x JOIN records r ON r.id=x.record_id"
def available_business(c,rid):
    return one(c,"SELECT id,title,organisation,owner_id,kind,status FROM records WHERE id=? AND kind IN ('marketplace','recycling','companies') AND status='published' AND (demo=0 OR ?=1)",rid,int(DEMO))
def manager_for(c,rid):
    return one(c,"SELECT u.id FROM users u JOIN records r ON r.id=? LEFT JOIN listing_managers lm ON lm.record_id=r.id WHERE u.role IN ('supplier','company_admin') AND (u.id=lm.user_id OR (lm.user_id IS NULL AND u.id=r.owner_id))",rid)
def manages(c,u,rid):
    return u['role'] in SUPPLIER_ROLES and (manager_for(c,rid) or {}).get('id')==u['id']
def private_rfq(r):
    return {**{k:v for k,v in r.items() if k not in ('buyer_id','supplier_id')},'assigned':bool(r['supplier_id'])}
class ProfileInput(BaseModel):
    role:Literal['buyer','supplier']
@app.post('/api/profile')
def profile(a:ProfileInput,request:Request):
    with transaction() as c:
        u=require(c,request,('buyer','supplier'));run(c,'UPDATE users SET role=? WHERE id=?',a.role,u['id']);audit(c,u['id'],'profile:'+a.role,u['id'])
        return {'user':user_public({**u,'role':a.role})}
class CommercialInput(BaseModel):
    model_config=ConfigDict(extra='forbid',str_strip_whitespace=True)
class ClaimInput(CommercialInput):
    record_id:str=Field(min_length=1,max_length=100)
    reason:str=Field(min_length=10,max_length=1000)
    confirm:bool=Field(strict=True)
class CommercialRFQInput(CommercialInput):
    id:str=Field(pattern=r'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$')
    record_id:str=Field(min_length=1,max_length=100)
    subject:str=Field(min_length=3,max_length=150)
    requirements:str=Field(min_length=10,max_length=3000)
    share_consent:bool=Field(strict=True)
class CommercialQuoteInput(CommercialInput):
    total_inr:int=Field(strict=True,ge=1,le=10000000000)
    taxes:Literal['included','excluded','not_applicable']
    delivery_days:int=Field(strict=True,ge=0,le=3650)
    valid_until:str=Field(pattern=r'^\d{4}-\d{2}-\d{2}$')
    warranty:str=Field(max_length=300)
    terms:str=Field(min_length=10,max_length=2000)
    confirm:bool=Field(strict=True)
class CommercialResponse(CommercialInput):
    status:Literal['interested','declined','cancelled']
    confirm:bool=Field(strict=True)
class ListingUpdateInput(CommercialInput):
    record_id:str=Field(min_length=1,max_length=100)
    summary:str=Field(min_length=10,max_length=500)
    body:str=Field(max_length=3000)
    confirm:bool=Field(strict=True)
class ClaimDecision(CommercialInput):
    decision:Literal['approved','rejected','revoked']
    note:str=Field(min_length=10,max_length=1000)
    verified:bool=Field(default=False,strict=True)
class AssignmentInput(CommercialInput):
    confirm:bool=Field(strict=True)
class ListingDecision(CommercialInput):
    decision:Literal['applied','rejected']
    note:str=Field(min_length=10,max_length=1000)
    reviewed:bool=Field(default=False,strict=True)

class CommercialServiceInput(CommercialInput):
    id:str=Field(pattern=r'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$')
    service:Literal['tender_intelligence','research_report','prebid_bid_evaluation','supplier_membership','recycling_connection']
    scope:str=Field(min_length=10,max_length=3000)
    confirm:bool=Field(strict=True)
class ServiceOffer(CommercialInput):
    status:Literal['quoted','fulfilled']
    total_inr:int|None=Field(default=None,strict=True,ge=1,le=10000000000)
    offer_terms:str=Field(default='',max_length=2000)
    confirm:bool=Field(strict=True)
@app.post('/api/commercial/services',status_code=201)
def commercial_service(a:CommercialServiceInput,request:Request):
    with transaction() as c:
        u=require(c,request)
        if not a.confirm:raise HTTPException(422,'Confirm the service request.')
        i='service-'+digest(u['id']+':'+a.id)[:36];ts=now()
        run(c,"INSERT INTO commercial_service_requests VALUES (?,?,?,?,'open',NULL,'',?,?) ON CONFLICT(id) DO NOTHING",i,u['id'],a.service,a.scope,ts,ts)
        run(c,'INSERT INTO audit VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING','audit-'+i,u['id'],'service:requested',i,ts)
        return {'id':i}
@app.patch('/api/commercial/services/{id}/response')
def service_response(id:str,a:CommercialResponse,request:Request):
    with transaction() as c:
        u=require(c,request);r=one(c,'SELECT status FROM commercial_service_requests WHERE id=? AND user_id=?',id,u['id'])
        if not r:raise HTTPException(404,'Your service request was not found.')
        if not a.confirm:raise HTTPException(422,'Confirm your non-binding response.')
        if r['status']==a.status:return {'ok':True}
        expected='open' if a.status=='cancelled' else 'quoted'
        if r['status']!=expected or run(c,'UPDATE commercial_service_requests SET status=?,updated_at=? WHERE id=? AND user_id=? AND status=?',a.status,now(),id,u['id'],expected).rowcount!=1:raise HTTPException(409,'This response is not available.')
        audit(c,u['id'],'service:'+a.status,id);return {'ok':True}
@app.patch('/api/admin/commercial/services/{id}')
def service_offer(id:str,a:ServiceOffer,request:Request):
    with transaction() as c:
        u=require(c,request,('admin',));r=one(c,'SELECT status FROM commercial_service_requests WHERE id=?',id)
        if not r:raise HTTPException(404,'Service request not found.')
        if not a.confirm:raise HTTPException(422,'Confirm offer or completed delivery.')
        if a.status=='quoted' and r['status']=='open' and a.total_inr is not None and len(a.offer_terms)>=10:
            result=run(c,"UPDATE commercial_service_requests SET status='quoted',total_inr=?,offer_terms=?,updated_at=? WHERE id=? AND status='open'",a.total_inr,a.offer_terms,now(),id)
        elif a.status=='fulfilled' and r['status']=='interested':
            result=run(c,"UPDATE commercial_service_requests SET status='fulfilled',updated_at=? WHERE id=? AND status='interested'",now(),id)
        else:raise HTTPException(409,'This service status cannot be changed or the offer is invalid.')
        if result.rowcount!=1:raise HTTPException(409,'The request changed; refresh.')
        audit(c,u['id'],'service:'+a.status,id);return {'ok':True}

@app.get('/api/commercial/workspace')
def commercial_workspace(request:Request):
    with transaction() as c:
        u=require(c,request);i=u['id']
        buying=many(c,RFQ_SELECT+' WHERE f.buyer_id=? ORDER BY f.created_at DESC LIMIT 200',i)
        selling=many(c,RFQ_SELECT+" WHERE f.supplier_id=? AND EXISTS(SELECT 1 FROM records rr LEFT JOIN listing_managers lm ON lm.record_id=rr.id WHERE rr.id=f.record_id AND (lm.user_id=? OR (lm.user_id IS NULL AND rr.owner_id=?))) ORDER BY f.created_at DESC LIMIT 200",i,i,i) if u['role'] in SUPPLIER_ROLES else []
        claims=many(c,CLAIM_SELECT+' WHERE c.user_id=? ORDER BY c.created_at DESC LIMIT 100',i)
        listings=many(c,"SELECT r.id,r.title,r.organisation,r.category,r.summary,r.body,r.status,r.verified FROM records r LEFT JOIN listing_managers lm ON lm.record_id=r.id WHERE r.kind IN ('marketplace','recycling','companies') AND (lm.user_id=? OR (lm.user_id IS NULL AND r.owner_id=?)) AND (r.demo=0 OR ?=1) ORDER BY r.title LIMIT 200",i,i,int(DEMO)) if u['role'] in SUPPLIER_ROLES else []
        updates=many(c,UPDATE_SELECT+' WHERE x.user_id=? ORDER BY x.created_at DESC LIMIT 100',i)
        return {'services':many(c,'SELECT id,service,scope,status,total_inr,offer_terms,created_at,updated_at FROM commercial_service_requests WHERE user_id=? ORDER BY created_at DESC LIMIT 200',i),'buying':[private_rfq(r) for r in buying],'selling':[private_rfq(r) for r in selling],'claims':[{k:v for k,v in r.items() if k not in ('account_email','account_name','review_note')} for r in claims],'listings':listings,'updates':updates}

@app.post('/api/commercial/claims',status_code=201)
def commercial_claim(a:ClaimInput,request:Request):
    with transaction() as c:
        u=require(c,request,SUPPLIER_ROLES);rid=a.record_id
        if not a.confirm:raise HTTPException(422,'Confirm authority to represent this business.')
        if not one(c,"SELECT p.record_id FROM marketplace_publications p JOIN records r ON r.id=p.record_id WHERE p.record_id=? AND r.status='published' AND r.kind='marketplace' AND (r.demo=0 OR ?=1)",rid,int(DEMO)):raise HTTPException(422,'Only Fluxera-assisted published listings can be claimed.')
        if manager_for(c,rid):raise HTTPException(409,'This listing already has a supplier manager.')
        old=one(c,'SELECT id,status FROM listing_claims WHERE record_id=? AND user_id=?',rid,u['id'])
        if old:return old
        i='claim-'+digest(rid+':'+u['id'])[:36];ts=now()
        run(c,"INSERT INTO listing_claims VALUES (?,?,?,?,'pending','',?,?) ON CONFLICT(record_id,user_id) DO NOTHING",i,rid,u['id'],a.reason,ts,ts)
        run(c,'INSERT INTO audit VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING','audit-'+i,u['id'],'listing-claim:pending',i,ts)
        return {'id':i,'status':'pending'}

@app.post('/api/commercial/rfqs',status_code=201)
def commercial_rfq(a:CommercialRFQInput,request:Request):
    with transaction() as c:
        u=require(c,request);rid=a.record_id
        if not a.share_consent:raise HTTPException(422,'Confirm consent to share the technical requirement with the assigned supplier.')
        if not available_business(c,rid):raise HTTPException(404,'Published business listing not found.')
        supplier=manager_for(c,rid)
        if supplier and supplier['id']==u['id']:raise HTTPException(422,'You cannot request a quotation from your own listing.')
        i='rfq-'+digest(u['id']+':'+a.id)[:36];ts=now()
        run(c,"INSERT INTO commercial_rfqs VALUES (?,?,?,?,?,?,'open',?,?) ON CONFLICT(id) DO NOTHING",i,rid,u['id'],supplier['id'] if supplier else None,a.subject,a.requirements,ts,ts)
        run(c,'INSERT INTO audit VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING','audit-'+i,u['id'],'commercial-rfq:created',i,ts)
        saved=one(c,'SELECT id,record_id,supplier_id FROM commercial_rfqs WHERE id=? AND buyer_id=?',i,u['id'])
        if not saved or saved['record_id']!=rid:raise HTTPException(409,'This request reference is already in use.')
        return {'id':i,'assigned':bool(saved['supplier_id'])}

@app.post('/api/commercial/rfqs/{id}/quote',status_code=201)
def commercial_quote(id:str,a:CommercialQuoteInput,request:Request):
    with transaction() as c:
        u=require(c,request,SUPPLIER_ROLES);r=one(c,'SELECT * FROM commercial_rfqs WHERE id=? AND supplier_id=?',id,u['id'])
        if not r or not manages(c,u,r['record_id']):raise HTTPException(404,'Assigned request not found.')
        if r['status']!='open' or not available_business(c,r['record_id']):raise HTTPException(409,'This request or listing is no longer open.')
        try: valid=datetime.strptime(a.valid_until,'%Y-%m-%d').strftime('%Y-%m-%d')==a.valid_until
        except ValueError:valid=False
        if not valid or a.valid_until<now()[:10] or not a.confirm:raise HTTPException(422,'Confirm indicative quotation and validity.')
        if one(c,'SELECT rfq_id FROM commercial_quotes WHERE rfq_id=?',id):raise HTTPException(409,'A quotation is already submitted for this request.')
        ts=now()
        result=run(c,"INSERT INTO commercial_quotes SELECT id,?,?,?,?,?,?,?,? FROM commercial_rfqs WHERE id=? AND supplier_id=? AND status='open' ON CONFLICT(rfq_id) DO NOTHING",u['id'],a.total_inr,a.taxes,a.delivery_days,a.valid_until,a.warranty,a.terms,ts,id,u['id'])
        if result.rowcount!=1:raise HTTPException(409,'The request changed; refresh.')
        audit(c,u['id'],'commercial-rfq:quoted',id)
        return {'ok':True}

@app.patch('/api/commercial/rfqs/{id}/response')
def commercial_response(id:str,a:CommercialResponse,request:Request):
    with transaction() as c:
        u=require(c,request);r=one(c,'SELECT f.*,q.valid_until FROM commercial_rfqs f LEFT JOIN commercial_quotes q ON q.rfq_id=f.id WHERE f.id=? AND f.buyer_id=?',id,u['id'])
        if not r:raise HTTPException(404,'Your request was not found.')
        if not a.confirm:raise HTTPException(422,'Confirm your response.')
        if r['status']==a.status:return {'ok':True}
        if r['status']!='open' or (a.status=='cancelled' and r['valid_until']) or (a.status=='interested' and (not r['valid_until'] or r['valid_until']<now()[:10])) or (a.status=='declined' and not r['valid_until']):raise HTTPException(409,'This response is not available for the current quotation.')
        condition='NOT EXISTS(SELECT 1 FROM commercial_quotes WHERE rfq_id=?)' if a.status=='cancelled' else 'EXISTS(SELECT 1 FROM commercial_quotes WHERE rfq_id=?)'
        if run(c,"UPDATE commercial_rfqs SET status=?,updated_at=? WHERE id=? AND buyer_id=? AND status='open' AND "+condition,a.status,now(),id,u['id'],id).rowcount!=1:raise HTTPException(409,'The request changed; refresh.')
        audit(c,u['id'],'commercial-rfq:'+a.status,id);return {'ok':True}

@app.post('/api/commercial/listing-updates',status_code=201)
def commercial_listing_update(a:ListingUpdateInput,request:Request):
    with transaction() as c:
        u=require(c,request,SUPPLIER_ROLES)
        if not manages(c,u,a.record_id):raise HTTPException(404,'Managed listing not found.')
        if not a.confirm:raise HTTPException(422,'Confirm public content review.')
        if one(c,"SELECT id FROM listing_update_requests WHERE record_id=? AND status='pending'",a.record_id):raise HTTPException(409,'A listing revision is awaiting review.')
        i=uid();ts=now();run(c,"INSERT INTO listing_update_requests VALUES (?,?,?,?,?,'pending','',?,?)",i,a.record_id,u['id'],a.summary,a.body,ts,ts);audit(c,u['id'],'listing-update:pending',i)
        return {'id':i}

@app.get('/api/admin/commercial')
def commercial_admin(request:Request):
    with transaction() as c:
        require(c,request,('admin',))
        return {'services':many(c,'SELECT s.*,u.name AS account_name,u.email AS account_email FROM commercial_service_requests s JOIN users u ON u.id=s.user_id ORDER BY s.created_at DESC LIMIT 200'),'claims':many(c,CLAIM_SELECT+" ORDER BY CASE WHEN c.status='pending' THEN 0 ELSE 1 END,c.created_at DESC LIMIT 200"),'rfqs':[private_rfq(r) for r in many(c,RFQ_SELECT+' ORDER BY f.created_at DESC LIMIT 200')],'updates':many(c,UPDATE_SELECT+" ORDER BY CASE WHEN x.status='pending' THEN 0 ELSE 1 END,x.created_at DESC LIMIT 200")}

@app.patch('/api/admin/commercial/claims/{id}')
def commercial_claim_decision(id:str,a:ClaimDecision,request:Request):
    with transaction() as c:
        u=require(c,request,('admin',));x=one(c,'SELECT * FROM listing_claims WHERE id=?',id)
        if not x:raise HTTPException(404,'Claim not found.')
        if x['status'] not in ('pending','approved') or ((x['status']=='approved')!=(a.decision=='revoked')):raise HTTPException(409,'This claim cannot be changed to that status.')
        ts=now()
        if a.decision=='approved':
            if not a.verified or not available_business(c,x['record_id']) or not one(c,"SELECT id FROM users WHERE id=? AND role IN ('supplier','company_admin')",x['user_id']):raise HTTPException(422,'Confirm independent business authority and active supplier account.')
            if manager_for(c,x['record_id']):raise HTTPException(409,'This listing is already managed.')
            result=run(c,'INSERT INTO listing_managers VALUES (?,?,?,?) ON CONFLICT(record_id) DO NOTHING',x['record_id'],x['user_id'],id,ts)
            if result.rowcount!=1:raise HTTPException(409,'The listing was claimed by another account.')
        elif a.decision=='revoked':run(c,'DELETE FROM listing_managers WHERE claim_id=?',id)
        run(c,'UPDATE listing_claims SET status=?,review_note=?,updated_at=? WHERE id=?',a.decision,a.note,ts,id);audit(c,u['id'],'listing-claim:'+a.decision,id);return {'ok':True}

@app.post('/api/admin/commercial/rfqs/{id}/assign')
def commercial_assign(id:str,a:AssignmentInput,request:Request):
    with transaction() as c:
        u=require(c,request,('admin',));f=one(c,'SELECT * FROM commercial_rfqs WHERE id=?',id)
        if not f:raise HTTPException(404,'Request not found.')
        if f['supplier_id'] or f['status']!='open' or not a.confirm:raise HTTPException(409,'Only unassigned open requests can be routed with confirmation.')
        supplier=manager_for(c,f['record_id'])
        if not supplier or supplier['id']==f['buyer_id'] or not available_business(c,f['record_id']):raise HTTPException(422,'There is no active eligible listing manager.')
        if run(c,"UPDATE commercial_rfqs SET supplier_id=?,updated_at=? WHERE id=? AND supplier_id IS NULL AND status='open'",supplier['id'],now(),id).rowcount!=1:raise HTTPException(409,'The request changed; refresh.')
        audit(c,u['id'],'commercial-rfq:assigned',id);return {'ok':True}

@app.patch('/api/admin/commercial/listing-updates/{id}')
def commercial_listing_decision(id:str,a:ListingDecision,request:Request):
    with transaction() as c:
        u=require(c,request,('admin',));x=one(c,'SELECT * FROM listing_update_requests WHERE id=?',id)
        if not x or x['status']!='pending':raise HTTPException(409,'This revision is no longer pending.')
        if a.decision=='applied':
            if not a.reviewed or (manager_for(c,x['record_id']) or {}).get('id')!=x['user_id']:raise HTTPException(422,'Confirm public content and current ownership.')
            run(c,'UPDATE records SET summary=?,body=?,verified=0,updated_at=? WHERE id=?',x['summary'],x['body'],now(),x['record_id'])
        run(c,'UPDATE listing_update_requests SET status=?,review_note=?,updated_at=? WHERE id=?',a.decision,a.note,now(),id);audit(c,u['id'],'listing-update:'+a.decision,id)
        return {'ok':True}


@app.post('/api/newsletter')
def newsletter(a:EmailInput):
    with transaction() as c:run(c,'INSERT INTO newsletter VALUES (?,?) ON CONFLICT DO NOTHING',email(a.email),now());return {'ok':True}
def validate_record(a,admin=True):
    if len(a.meta)>30 or any(len(k)>50 or len(v)>2000 for k,v in a.meta.items()):raise HTTPException(422,'Specifications exceed allowed length.')
    if a.meta.get('reference_id') and (not admin or a.kind!='marketplace' or not valid_reference_id(a.meta['reference_id'])):raise HTTPException(422,'Only an administrator may map a real marketplace product to a valid reference example.')
    if a.meta.get('image_url'):
        from urllib.parse import urlsplit
        try:
            image=urlsplit(a.meta['image_url'])
            if not admin or a.kind!='marketplace' or image.scheme!='https' or not image.hostname or image.username or image.password:raise ValueError()
        except ValueError:raise HTTPException(422,'Only an administrator may approve a valid HTTPS product image URL.')
    if a.status=='published' and not a.demo and a.kind in ('tenders','news') and not a.meta.get('source','').startswith('https://'):raise HTTPException(422,'A secure original source URL is required for publishing news and tenders.')
@app.post('/api/submissions',status_code=201)
def submit(a:RecordInput,request:Request):
    with transaction() as c:
        u=require(c,request,('supplier','company_admin','editor','admin'))
        if u['role'] not in ('admin','editor') and a.kind not in ('marketplace','recycling','companies'):raise HTTPException(403,'Suppliers can submit products, recycling services and company profiles.')
        if u['role']=='editor' and a.kind not in ('news','research'):raise HTTPException(403,'Editors can submit news and research.')
        a.status='pending';a.verified=False;a.demo=DEMO;validate_record(a,admin=False);i=insert_record(c,a.model_dump(),u['id'],'pending',int(a.demo));audit(c,u['id'],'submit',i);return {'id':i}
@app.get('/api/admin')
def admin(request:Request):
    with transaction() as c:
        require(c,request,('admin',));return {'records':[record(r) for r in many(c,'SELECT * FROM records ORDER BY updated_at DESC')],'users':many(c,'SELECT id,name,email,role,created_at FROM users ORDER BY created_at DESC'),'enquiries':many(c,'SELECT e.*,u.email,r.title AS listing FROM enquiries e JOIN users u ON u.id=e.user_id LEFT JOIN records r ON r.id=e.record_id ORDER BY e.created_at DESC'),'newsletter':many(c,'SELECT * FROM newsletter ORDER BY created_at DESC'),'audit':many(c,'SELECT * FROM audit ORDER BY created_at DESC LIMIT 50'),'surveys':many(c,'SELECT * FROM visitor_surveys ORDER BY created_at DESC')}
@app.post('/api/admin/records',status_code=201)
def admin_create(a:RecordInput,request:Request):
    with transaction() as c:
        u=require(c,request,('admin',));validate_record(a);i=insert_record(c,a.model_dump(),u['id'],a.status,int(a.demo),int(a.verified and not a.demo));audit(c,u['id'],'create',i);return {'id':i}
@app.put('/api/admin/records/{id}')
def admin_edit(id:str,a:RecordInput,request:Request):
    with transaction() as c:
        u=require(c,request,('admin',));validate_record(a)
        if not one(c,'SELECT id FROM records WHERE id=?',id):raise HTTPException(404,'Listing not found.')
        run(c,'UPDATE records SET kind=?,title=?,category=?,location=?,organisation=?,summary=?,body=?,meta=?,status=?,demo=?,verified=?,updated_at=? WHERE id=?',a.kind,a.title,a.category,a.location,a.organisation,a.summary,a.body,json.dumps(a.meta),a.status,int(a.demo),int(a.verified and not a.demo),now(),id);audit(c,u['id'],'edit',id);return {'ok':True}
@app.patch('/api/admin/records/{id}')
def moderate(id:str,a:Moderation,request:Request):
    with transaction() as c:
        u=require(c,request,('admin',));r=one(c,'SELECT * FROM records WHERE id=?',id)
        if not r:raise HTTPException(404,'Listing not found.')
        data=record(r);data.update(status=a.status,verified=a.verified);validate_record(RecordInput(**data));run(c,'UPDATE records SET status=?,verified=?,updated_at=? WHERE id=?',a.status,int(a.verified and not r['demo']),now(),id);audit(c,u['id'],'moderate:'+a.status,id);return {'ok':True}
@app.patch('/api/admin/users/{id}')
def role(id:str,a:RoleUpdate,request:Request):
    with transaction() as c:
        u=require(c,request,('admin',))
        if id==u['id']:raise HTTPException(400,'Cannot change your own admin role.')
        if not one(c,'SELECT id FROM users WHERE id=?',id):raise HTTPException(404,'User not found.')
        run(c,'UPDATE users SET role=? WHERE id=?',a.role,id);audit(c,u['id'],'role:'+a.role,id);return {'ok':True}
@app.patch('/api/admin/enquiries/{id}')
def enquiry_status(id:str,a:EnquiryStatus,request:Request):
    with transaction() as c:
        u=require(c,request,('admin',));run(c,'UPDATE enquiries SET status=? WHERE id=?',a.status,id);audit(c,u['id'],'enquiry:'+a.status,id);return {'ok':True}

PUBLIC_TITLES={'tenders':'Energy tenders','news':'Energy news','research':'BESS research & insights','marketplace':'Battery & BESS marketplace','recycling':'Battery recycling','companies':'Energy business directory'}
def public_preview(title,description,content,status=200):
    nav=''.join(f'<a href="/{k}/">{escape(v)}</a>' for k,v in PUBLIC_TITLES.items())
    return HTMLResponse(f'<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>{escape(title)} | Fluxera Energy</title><meta name="description" content="{escape(description)}"><link rel="stylesheet" href="/public-record.css"></head><body><header class="site-header"><div class="header-inner"><a class="brand" href="/"><img src="/fluxera.jpeg" alt="Fluxera Energy" width="44" height="44">Fluxera Energy</a><nav>{nav}</nav></div></header><main class="public-main">{content}</main><footer><a href="/browse/">Browse publications</a> · <a href="/privacy/">Privacy & data use</a></footer></body></html>',status_code=status,headers={'X-Robots-Tag':'noindex, nofollow'})
@app.get('/{kind}/entry/{id}/',include_in_schema=False)
def public_record(kind:str,id:str):
    if kind not in KINDS:return public_preview('Record unavailable','','<h1>Record unavailable</h1>',404)
    with transaction() as c:r=one(c,"SELECT * FROM records WHERE kind=? AND id=? AND status='published' AND (demo=0 OR ?=1)",kind,id,int(DEMO))
    if not r:return public_preview('Record unavailable','','<h1>Record unavailable</h1>',404)
    r=record(r); content=f'<nav class="breadcrumb"><a href="/">Home</a> / <a href="/{kind}/">{escape(PUBLIC_TITLES[kind])}</a></nav><article class="article"><h1>{escape(r["title"])}</h1><p class="lead">{escape(r["summary"])}</p><div class="record-meta">{escape(r["organisation"])} · {escape(r["location"])} · {"Testing example" if r["demo"] else "Reviewed record" if r["verified"] else "Unverified"}</div><div class="article-body">'
    content+=''.join('<p>'+escape(p).replace('\n','<br>')+'</p>' for p in r['body'].split('\n\n'))+'</div>'
    for k in ['source','document','website']:
        value=r['meta'].get(k,'')
        if value and urlparse(value).scheme in ('https','http'):content+=f'<p><a href="{escape(value)}" rel="noopener noreferrer" target="_blank">Original information</a></p>'
    content+=f'<section class="record-actions"><a class="primary" href="/{kind}/">Explore {escape(PUBLIC_TITLES[kind])}</a><a class="secondary" href="/browse/{kind}/">Browse other publications</a></section></article>'
    return public_preview(r['title'],r['summary'],content)
@app.get('/browse/',include_in_schema=False)
@app.get('/browse/{kind}/',include_in_schema=False)
def public_browse(kind:str='',page:int=1):
    if kind and kind not in KINDS or page<1 or page>1334:return public_preview('Page unavailable','','<h1>Page unavailable</h1>',404)
    with transaction() as c:
        w,args=criteria(kind);rows=many(c,f'SELECT * FROM records WHERE {w} AND (verified=1 OR ?=1) ORDER BY updated_at DESC,id LIMIT 31 OFFSET ?',*args,int(DEMO),(page-1)*30)
    heading=PUBLIC_TITLES.get(kind,'Public energy intelligence library')
    cards=''.join(f'<article class="browse-card"><h2><a href="/{r["kind"]}/entry/{quote(r["id"],safe="")}/">{escape(r["title"])}</a></h2><p>{escape(r["summary"])}</p></article>' for r in rows[:30])
    links='<nav class="browse-nav"><a href="/browse/">All publications</a>'+''.join(f'<a href="/browse/{k}/">{escape(v)}</a>' for k,v in PUBLIC_TITLES.items())+'</nav>'
    base='/browse/'+(kind+'/' if kind else '')
    paging=(f'<a href="{base}?page={page-1}">Previous page</a>' if page>1 else '')+(f'<a href="{base}?page={page+1}">Next page</a>' if len(rows)>30 else '')
    return public_preview(heading,'Browse public energy intelligence.',f'<h1>{escape(heading)}</h1>{links}<div class="browse-grid">{cards or "<p>No reviewed records yet.</p>"}</div><nav class="paging">{paging}</nav>')
@app.get('/robots.txt',include_in_schema=False)
def preview_robots():return PlainTextResponse('User-agent: *\nDisallow: /\n')
@app.get('/sitemap.xml',include_in_schema=False)
def preview_sitemap():return Response('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>',media_type='application/xml',headers={'X-Robots-Tag':'noindex'})
@app.get('/opportunities.html',include_in_schema=False)
def legacy_opportunities():return RedirectResponse('/tenders/',status_code=301)
@app.get('/index.html',include_in_schema=False)
def legacy_home():return RedirectResponse('/',status_code=301)

@app.get('/{path:path}',include_in_schema=False)
def static(path:str):
    root=(ROOT/'out').resolve();target=(root/path).resolve()
    if not target.is_relative_to(root):raise HTTPException(404)
    if target.is_dir():target=target/'index.html'
    if not target.is_file():raise HTTPException(404,'Page not found.')
    return FileResponse(target)
