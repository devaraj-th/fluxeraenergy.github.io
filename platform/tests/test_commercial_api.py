import os, tempfile, unittest, uuid
from pathlib import Path
from unittest.mock import patch
from fastapi.testclient import TestClient
from backend import main

class CommercialAPITests(unittest.TestCase):
 def test_private_commercial_workflow(self):
  with tempfile.TemporaryDirectory() as tmp, patch.object(main,'LOCAL',str(Path(tmp)/'commercial.db')), patch.object(main,'DEMO',True), patch.object(main,'LIMITS',{}):
   with TestClient(main.app) as c:
    def login(email,password): self.assertEqual(c.post('/api/login',json={'email':email,'password':password}).status_code,200)
    def logout():c.post('/api/logout')
    def register(email,role):
     r=c.post('/api/register',json={'name':'Local QA '+role,'email':email,'password':'QAtestpassword123!','role':role})
     self.assertEqual(r.status_code,201,r.text)
    def req(path,verb,payload,expected):
     r=getattr(c,verb)('/api'+path,json=payload) if payload is not None else getattr(c,verb)('/api'+path)
     self.assertEqual(r.status_code,expected,r.text);return r.json()
    seller='commercial-supplier@example.test';buyer='commercial-buyer@example.test';other='commercial-other@example.test'
    intake={'id':str(uuid.uuid4()),'intent':'sell','name':'Fictional QA seller','company':'Commercial QA','city':'Test City','product':'QA battery','details':'Local test only','email':'private@example.test','phone':'','consent':True}
    req('/marketplace-intakes','post',intake,201)
    login('admin@fluxera.test','FluxeraTest!2026')
    listing={'title':'QA managed battery','organisation':'Commercial QA','location':'Test City','category':'Battery packs','summary':'Local QA product description only.','publish_consent':True,'review_confirmed':True}
    rid=req('/admin/marketplace-intakes/'+intake['id']+'/publish','post',listing,201)['id'];logout()
    register(seller,'supplier')
    claim=req('/commercial/claims','post',{'record_id':rid,'reason':'Local fictional verified supplier relationship','confirm':True},201)
    self.assertEqual(req('/commercial/workspace','get',None,200)['listings'],[])
    logout();register(buyer,'buyer')
    rfq_payload={'id':str(uuid.uuid4()),'record_id':rid,'subject':'Local QA quotation','requirements':'Technical test requirement only.','share_consent':True}
    rfq=req('/commercial/rfqs','post',rfq_payload,201);self.assertFalse(rfq['assigned']);logout()
    login('admin@fluxera.test','FluxeraTest!2026')
    req('/admin/commercial/claims/'+claim['id'],'patch',{'decision':'approved','note':'Isolated test verification evidence','verified':True},200)
    req('/admin/commercial/rfqs/'+rfq['id']+'/assign','post',{'confirm':True},200);logout()
    login(seller,'QAtestpassword123!')
    data=req('/commercial/workspace','get',None,200);self.assertEqual(data['selling'][0]['id'],rfq['id']);self.assertEqual(data['listings'][0]['id'],rid)
    quote={'total_inr':12345,'taxes':'included','delivery_days':7,'valid_until':'2099-12-31','warranty':'QA only','terms':'Fictional quote, local test only.','confirm':True}
    req('/commercial/rfqs/'+rfq['id']+'/quote','post',quote,201)
    req('/commercial/rfqs/'+rfq['id']+'/quote','post',quote,409)
    change=req('/commercial/listing-updates','post',{'record_id':rid,'summary':'Updated QA-only description.','body':'QA text only.','confirm':True},201)
    self.assertEqual(req('/catalog/marketplace/'+rid,'get',None,200)['summary'],listing['summary']);logout()
    register(other,'supplier')
    self.assertEqual(req('/commercial/workspace','get',None,200)['selling'],[])
    req('/commercial/rfqs/'+rfq['id']+'/quote','post',quote,404);logout()
    login(buyer,'QAtestpassword123!')
    r=req('/commercial/workspace','get',None,200)['buying'][0];self.assertEqual(r['total_inr'],12345);self.assertNotIn('supplier_id',r)
    req('/commercial/rfqs/'+rfq['id']+'/response','patch',{'status':'interested','confirm':True},200);logout()
    login('admin@fluxera.test','FluxeraTest!2026')
    req('/admin/commercial/listing-updates/'+change['id'],'patch',{'decision':'applied','note':'Isolated QA update approved','reviewed':True},200)
    self.assertEqual(req('/catalog/marketplace/'+rid,'get',None,200)['summary'],'Updated QA-only description.')
    req('/admin/commercial/claims/'+claim['id'],'patch',{'decision':'revoked','note':'Revoke fictional account claim','verified':False},200);logout()
    login(seller,'QAtestpassword123!')
    self.assertEqual(req('/commercial/workspace','get',None,200)['selling'],[])
    logout();login(buyer,'QAtestpassword123!')
    service=req('/commercial/services','post',{'id':str(uuid.uuid4()),'service':'research_report','scope':'Fictional QA custom research scope','confirm':True},201)
    sid=service['id'];logout();login('admin@fluxera.test','FluxeraTest!2026')
    req('/admin/commercial/services/'+sid,'patch',{'status':'quoted','total_inr':4321,'offer_terms':'Fictional QA deliverables only.','confirm':True},200)
    logout();login(buyer,'QAtestpassword123!')
    self.assertEqual(req('/commercial/workspace','get',None,200)['services'][0]['total_inr'],4321)
    req('/commercial/services/'+sid+'/response','patch',{'status':'interested','confirm':True},200)
    logout();login('admin@fluxera.test','FluxeraTest!2026')
    req('/admin/commercial/services/'+sid,'patch',{'status':'fulfilled','confirm':True},200)
