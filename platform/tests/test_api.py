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
