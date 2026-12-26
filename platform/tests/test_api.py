import os, tempfile, unittest
from pathlib import Path
os.environ['FLUXERA_DEMO']='1'
os.environ['SQLITE_PATH']=str(Path(tempfile.mkdtemp())/'test.db')
from fastapi.testclient import TestClient
from backend.main import app

class PlatformTests(unittest.TestCase):
 @classmethod
 def setUpClass(cls):
  cls.client=TestClient(app);cls.client.__enter__()
 @classmethod
 def tearDownClass(cls):cls.client.__exit__(None,None,None)
 def test_full_workflow(self):
  c=self.client
  self.assertTrue(c.get('/api/health').json()['ok'])
  for kind in ['tenders','news','research','marketplace','recycling','companies']:
   r=c.get('/api/catalog/'+kind);self.assertEqual(r.status_code,200);self.assertTrue(r.json()['items']);self.assertTrue(all(x['demo'] for x in r.json()['items']))
  self.assertEqual(len(c.get('/api/catalog/tenders?category=BESS').json()['items']),1)
  self.assertEqual(len(c.get('/api/catalog/tenders?q=notfoundxyz').json()['items']),0)
  self.assertTrue(c.get('/api/search?q=battery').json()['items'])
  self.assertEqual(c.get('/api/catalog/tenders/tender-demo-bess').status_code,200)
  self.assertEqual(c.get('/api/workspace').status_code,401)
  self.assertEqual(c.post('/api/register',json={'name':'Invalid','email':'a@b.test','password':'testpass123','role':'admin'}).status_code,422)
  buyer=c.post('/api/register',json={'name':'Test Buyer','email':'buyer@fluxera.test','password':'Testbuyer123!','role':'buyer'});self.assertEqual(buyer.status_code,201,buyer.text);buyer_id=buyer.json()['user']['id']
  self.assertEqual(c.get('/api/session').json()['user']['id'],buyer_id)
  self.assertEqual(c.get('/api/admin').status_code,403)
  self.assertTrue(c.post('/api/saved',json={'record_id':'tender-demo-bess'}).json()['saved'])
  self.assertEqual(len(c.get('/api/workspace').json()['saved']),1)
  self.assertFalse(c.post('/api/saved',json={'record_id':'tender-demo-bess'}).json()['saved'])
  self.assertEqual(c.post('/api/alerts',json={'category':'BESS'}).status_code,200)
  alerts=c.get('/api/workspace').json()['alerts'];self.assertEqual(len(alerts),1);self.assertEqual(c.delete('/api/alerts/'+alerts[0]['id']).status_code,200)
  r=c.post('/api/enquiries',json={'record_id':'product-demo-1','subject':'Test RFQ','message':'Request a sample technical proposal.'});self.assertEqual(r.status_code,201,r.text);enquiry=r.json()['id']
  self.assertEqual(c.post('/api/newsletter',json={'email':'subscriber@fluxera.test'}).status_code,200)
  self.assertEqual(c.post('/api/logout').status_code,200)
  self.assertEqual(c.get('/api/workspace').status_code,401)
  self.assertEqual(c.post('/api/login',json={'email':'buyer@fluxera.test','password':'bad'}).status_code,401)
  supplier=c.post('/api/register',json={'name':'Test Supplier','email':'supplier@fluxera.test','password':'Testsupplier123!','role':'supplier'});self.assertEqual(supplier.status_code,201,supplier.text)
  row={'kind':'marketplace','title':'Test supplier system','category':'PCS','location':'India','organisation':'Fictional supplier','summary':'Fictional supplier testing listing','body':'Test only','meta':{'power':'Illustrative'},'status':'published','verified':True}
  submit=c.post('/api/submissions',json=row);self.assertEqual(submit.status_code,201,submit.text);rid=submit.json()['id']
  self.assertEqual(c.get('/api/catalog/marketplace/'+rid).status_code,404)
  self.assertEqual(c.get('/api/workspace').json()['submissions'][0]['status'],'pending')
  c.post('/api/logout');admin=c.post('/api/login',json={'email':'admin@fluxera.test','password':'FluxeraTest!2026'});self.assertEqual(admin.status_code,200,admin.text)
  self.assertEqual(c.get('/api/admin').status_code,200)
  self.assertEqual(c.patch('/api/admin/records/'+rid,json={'status':'published','verified':True}).status_code,200)
  published=c.get('/api/catalog/marketplace/'+rid).json();self.assertTrue(published['demo']);self.assertFalse(published['verified'])
  self.assertEqual(c.patch('/api/admin/enquiries/'+enquiry,json={'status':'closed'}).status_code,200)
  self.assertEqual(c.patch('/api/admin/users/'+buyer_id,json={'role':'editor'}).status_code,200)
  invalid={**row,'kind':'tenders','status':'published','demo':False};self.assertEqual(c.post('/api/admin/records',json=invalid).status_code,422)
  create=c.post('/api/admin/records',json={**row,'status':'draft','demo':True});self.assertEqual(create.status_code,201,create.text)
  self.assertEqual(c.put('/api/admin/records/'+create.json()['id'],json={**row,'title':'Updated example','status':'published','demo':True}).status_code,200)
  self.assertTrue(c.get('/api/admin').json()['audit'])
  c.post('/api/logout')
  self.assertEqual(c.post('/api/login',json={'email':'buyer@fluxera.test','password':'Testbuyer123!'}).json()['user']['role'],'editor')
  self.assertEqual(c.get('/api/workspace').json()['enquiries'][0]['status'],'closed')
 def test_security_and_validation(self):
  c=TestClient(app)
  self.assertEqual(c.post('/api/newsletter',json={'email':'invalid'}).status_code,422)
  self.assertEqual(c.post('/api/newsletter',json={'email':'x@y.test'},headers={'Origin':'https://evil.test'}).status_code,403)
  self.assertEqual(c.get('/api/catalog/not-valid').status_code,404)
  self.assertEqual(c.get('/api/catalog/tenders/nonexistent').status_code,404)
  self.assertEqual(c.get('/api/catalog/tenders?q=%27%20OR%201%3D1').status_code,200)
 def test_visitor_survey(self):
  with TestClient(app) as c:
   survey={'role':'Developer / IPP','sector':'Battery energy storage','interest':'Tender opportunities','challenge':'QA only','source':'home','consent':False}
   self.assertEqual(c.post('/api/survey',json=survey).status_code,201)
   self.assertEqual(c.post('/api/survey',json={**survey,'email':'qa@example.test'}).status_code,422)
   self.assertEqual(c.post('/api/survey',json={**survey,'consent':True,'email':'invalid'}).status_code,422)
   self.assertEqual(c.post('/api/survey',json={**survey,'consent':True,'email':'qa@example.test'}).status_code,201)
   self.assertEqual(c.get('/api/admin').status_code,401)
   self.assertEqual(c.post('/api/login',json={'email':'admin@fluxera.test','password':'FluxeraTest!2026'}).status_code,200)
   rows=c.get('/api/admin').json()['surveys']
   self.assertEqual(len(rows),2)
   self.assertTrue(any(r['consent']==1 and r['email']=='qa@example.test' for r in rows))
   self.assertTrue(any(r['consent']==0 and r['email']=='' for r in rows))

 def test_marketplace_guest_onboarding(self):
  import uuid
  with TestClient(app) as c:
   seller={'id':str(uuid.uuid4()),'intent':'sell','name':'QA Supplier','company':'Fictional QA Company','city':'Test City','product':'Lithium UPS','details':'Local testing only','email':'','phone':'+91 99999 00000','consent':True}
   self.assertEqual(c.post('/api/marketplace-intakes',json=seller).status_code,201)
   self.assertEqual(c.post('/api/marketplace-intakes',json=seller).json()['id'],seller['id'])
   buyer={**seller,'id':str(uuid.uuid4()),'intent':'buy','company':'','product':'Lithium batteries','phone':'','email':'buyer@example.test'}
   self.assertEqual(c.post('/api/marketplace-intakes',json=buyer).status_code,201)
   self.assertEqual(c.post('/api/marketplace-intakes',json={**buyer,'consent':False}).status_code,422)
   self.assertEqual(c.post('/api/marketplace-intakes',json={**buyer,'email':''}).status_code,422)
   self.assertEqual(c.get('/api/admin/marketplace-intakes').status_code,401)
   self.assertEqual(c.post('/api/login',json={'email':'admin@fluxera.test','password':'FluxeraTest!2026'}).status_code,200)
   self.assertEqual(len(c.get('/api/admin/marketplace-intakes').json()['items']),2)
   self.assertEqual(c.patch('/api/admin/marketplace-intakes/'+seller['id'],json={'status':'contacted'}).status_code,200)
   self.assertEqual(c.get('/api/admin/marketplace-intakes?status=contacted').json()['items'][0]['id'],seller['id'])
   self.assertFalse(any(x['title']=='Lithium UPS' and x['organisation']=='Fictional QA Company' for x in c.get('/api/catalog/marketplace').json()['items']))
   listing={'title':'QA Lithium UPS','organisation':seller['company'],'location':seller['city'],'category':'UPS systems','summary':'Fictional QA publication only. Request current details.','publish_consent':True,'review_confirmed':True}
   path='/api/admin/marketplace-intakes/'+seller['id']+'/publish'
   self.assertEqual(c.post(path,json={**listing,'publish_consent':False}).status_code,422)
   self.assertEqual(c.post('/api/admin/marketplace-intakes/'+buyer['id']+'/publish',json=listing).status_code,422)
   self.assertEqual(c.post(path,json={**listing,'summary':'Phone '+seller['phone']+' is private'}).status_code,422)
   published=c.post(path,json=listing);self.assertEqual(published.status_code,201,published.text)
   rid=published.json()['id']
   self.assertEqual(c.get('/api/catalog/marketplace/'+rid).status_code,200)
   public=c.get('/api/catalog/marketplace/'+rid).json()
   self.assertEqual(public['title'],listing['title']);self.assertFalse(public['verified']);self.assertTrue(public['demo'])
   self.assertNotIn(seller['phone'],str(public))
   self.assertEqual(c.post(path,json=listing).json()['id'],rid)
   self.assertEqual(c.get('/api/admin/marketplace-intakes?status=closed').json()['items'][0]['listing_id'],rid)
   self.assertEqual(c.patch('/api/admin/marketplace-intakes/'+seller['id'],json={'status':'new'}).status_code,409)
   target={**buyer,'id':str(uuid.uuid4()),'listing_id':rid}
   self.assertEqual(c.post('/api/marketplace-intakes',json=target).status_code,201)
   self.assertEqual(c.post('/api/marketplace-intakes',json={**target,'listing_id':'bad'}).status_code,201) # same UUID doesn't change target
   self.assertEqual(c.post('/api/marketplace-intakes',json={**target,'id':str(uuid.uuid4()),'listing_id':'bad'}).status_code,422)
   req=next(r for r in c.get('/api/admin/marketplace-intakes?intent=buy').json()['items'] if r['id']==target['id'])
   self.assertEqual(req['requested_listing_id'],rid)
   mpath='/api/admin/marketplace-intakes/'+target['id']+'/matches'
   found=c.get(mpath).json();self.assertEqual(found['candidates'][0]['id'],rid)
   self.assertEqual(c.post(mpath,json={'record_id':'invalid'}).status_code,422)
   made=c.post(mpath,json={'record_id':rid});self.assertEqual(made.status_code,201,made.text)
   mid=made.json()['id'];self.assertEqual(c.post(mpath,json={'record_id':rid}).json()['id'],mid)
   self.assertEqual(c.patch('/api/admin/marketplace-matches/'+mid,json={'status':'quote_received','notes':'QA quote'}).status_code,200)
   got=c.get(mpath).json()['matches'];self.assertEqual(len(got),1);self.assertEqual(got[0]['status'],'quote_received');self.assertEqual(got[0]['notes'],'QA quote')
   self.assertNotIn('QA quote',str(c.get('/api/catalog/marketplace/'+rid).json()))
   c.post('/api/logout')
   self.assertEqual(c.get(mpath).status_code,401)
