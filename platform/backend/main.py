"""Fluxera's modular API. PostgreSQL in deployment; SQLite for isolated local QA."""
import hashlib, hmac, json, os, re, secrets, sqlite3, time, uuid
from contextlib import asynccontextmanager, contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, ConfigDict, Field

ROOT=Path(__file__).resolve().parents[1]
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
    if request.url.path in ('/api/login','/api/register','/api/newsletter','/api/survey') and request.method=='POST':
        key=(request.client.host if request.client else 'unknown',request.url.path);t=time.time();recent=[x for x in LIMITS.get(key,[]) if t-x<60]
        if len(recent)>=(10 if request.url.path=='/api/survey' else 20):return JSONResponse({'detail':'Too many requests; wait a minute.'},429)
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

def criteria(kind,q='',category='',location=''):
    clauses=["status='published'"];args=[]
    if kind:clauses.append('kind=?');args.append(kind)
    if q:
        if DSN:
            clauses.append("to_tsvector('simple',title || ' ' || summary || ' ' || category || ' ' || organisation || ' ' || location) @@ websearch_to_tsquery('simple',?)");args.append(q[:120])
        else:
            clauses.append("LOWER(title || ' ' || summary || ' ' || category || ' ' || organisation || ' ' || location) LIKE ?");args.append('%'+q.lower()[:120]+'%')
    if category:clauses.append('category=?');args.append(category)
    if location:clauses.append('location=?');args.append(location)
    return ' AND '.join(clauses),args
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
@app.get('/api/catalog/{kind}')
def catalog(kind:str,q:str='',category:str='',location:str='',sort:str='newest'):
    if kind not in KINDS:raise HTTPException(404,'Module not found.')
    with transaction() as c:
        where,args=criteria(kind,q,category,location);order='title ASC' if sort=='title' else 'updated_at DESC,title ASC'; rows=many(c,f'SELECT * FROM records WHERE {where} ORDER BY {order} LIMIT 250',*args)
        facets=many(c,"SELECT DISTINCT category,location FROM records WHERE kind=? AND status='published'",kind)
        return {'items':[record(r) for r in rows],'categories':sorted({r['category'] for r in facets}),'locations':sorted({r['location'] for r in facets})}
@app.get('/api/search')
def search(q:str=''):
    with transaction() as c:
        where,args=criteria(None,q);return {'items':[record(r) for r in many(c,f'SELECT * FROM records WHERE {where} ORDER BY kind,title LIMIT 200',*args)]}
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
    role:Literal['Developer / IPP','EPC / system integrator','Supplier / manufacturer','Utility / grid operator','Investor / consultant','Researcher / student','Other']
    sector:Literal['Battery energy storage','Solar / wind / renewables','Power & utilities','Battery manufacturing / recycling','Energy services','Other']
    interest:Literal['Tender opportunities','Market news & research','Find suppliers / procurement','Battery recycling','List my company / products','Pre-bid & bid evaluation','Other']
    challenge:str=Field(default='',max_length=1000)
    source:Literal['home','tenders','news','research','marketplace','recycling','companies','search','workspace','about','privacy','admin']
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

@app.post('/api/newsletter')
def newsletter(a:EmailInput):
    with transaction() as c:run(c,'INSERT INTO newsletter VALUES (?,?) ON CONFLICT DO NOTHING',email(a.email),now());return {'ok':True}
def validate_record(a):
    if len(a.meta)>30 or any(len(k)>50 or len(v)>2000 for k,v in a.meta.items()):raise HTTPException(422,'Specifications exceed allowed length.')
    if a.status=='published' and not a.demo and a.kind in ('tenders','news') and not a.meta.get('source','').startswith('https://'):raise HTTPException(422,'A secure original source URL is required for publishing news and tenders.')
@app.post('/api/submissions',status_code=201)
def submit(a:RecordInput,request:Request):
    with transaction() as c:
        u=require(c,request,('supplier','company_admin','editor','admin'))
        if u['role'] not in ('admin','editor') and a.kind not in ('marketplace','recycling','companies'):raise HTTPException(403,'Suppliers can submit products, recycling services and company profiles.')
        if u['role']=='editor' and a.kind not in ('news','research'):raise HTTPException(403,'Editors can submit news and research.')
        a.status='pending';a.verified=False;a.demo=DEMO;validate_record(a);i=insert_record(c,a.model_dump(),u['id'],'pending',int(a.demo));audit(c,u['id'],'submit',i);return {'id':i}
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

@app.get('/{path:path}',include_in_schema=False)
def static(path:str):
    root=(ROOT/'out').resolve();target=(root/path).resolve()
    if not target.is_relative_to(root):raise HTTPException(404)
    if target.is_dir():target=target/'index.html'
    if not target.is_file():raise HTTPException(404,'Page not found.')
    return FileResponse(target)
