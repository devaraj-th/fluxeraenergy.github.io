// A strict, conjunctive release gate, not a subjective quality rating.
// A passing fixture is evidence only for the named fixture. External evidence
// never becomes "pass" because a related automated test is green.
/** @typedef {{id:string,label:string,suites:string[],mandatory:boolean}} Check */
/** @param {string} id @param {string} label @param {string[]} suites @param {boolean} mandatory */
const check=(id,label,suites=[],mandatory=true)=>({id,label,suites,mandatory});
/** @param {string} id @param {string} label @param {boolean} mandatory */
const ext=(id,label,mandatory=true)=>check(id,label,[],mandatory);
const common=[
 check('types','TypeScript compilation passes',['check']),
 check('auth','Production-mode authorization and isolation regression passes',['test_production_worker.mjs','test_operations_safety.mjs','test_membership.mjs']),
 check('recovery-fixture','Fresh migrations and local restore integrity regression passes',['test_release_operations.mjs','test_operations_safety.mjs']),
 ext('production-operations','Hosted uptime, load, backup/restore and incident-response drill'),
 ext('security-review','Independent security, privacy and vulnerability review'),
 ext('uat','Representative customer acceptance, including mobile and accessibility'),
];
/** @type {Array<[string,string,Check[]]>} */
const blocks=[
 ['site','Website and user experience',[check('catalog','Published-only catalog and navigation fixtures',['test_worker.mjs','test_seo_search.mjs']),check('search','Search ranking and crawl exclusion fixtures',['test_seo_search.mjs']),ext('browser','Full live device/browser and keyboard acceptance'),ext('conversion','Measured conversion and error-rate baseline',false)]],
 ['tenders','Tender intelligence',[check('issuer','Source publication, reviewed amendment, archive and authorization fixtures',['test_production_worker.mjs','test_tender_review.mjs']),check('dates','Deadline and eligibility regression',['test_engineering_tools.mjs']),ext('feed','Scheduled issuer discovery and amendment/deadline verification'),ext('issuer-audit','Sample of real tender records independently reconciled')]],
 ['news','News',[check('editorial','Owner-only original-source editorial publication fixtures',['test_production_worker.mjs','test_operations_safety.mjs']),check('seo','Indexing and visibility regressions',['test_seo_search.mjs']),ext('editorial-audit','Publication sample independently source-checked'),ext('cadence','Verified recurring editorial publication and corrections process',false)]],
 ['research','Research',[check('editorial','Owner-only source-linked editorial publication fixtures',['test_production_worker.mjs','test_operations_safety.mjs']),check('seo','Indexing and visibility regressions',['test_seo_search.mjs']),ext('technical-review','Independent subject-matter and methodology review'),ext('demand','Real customer research usefulness evidence',false)]],
 ['marketplace','Battery & BESS marketplace',[check('onboarding','Guest buyer/seller onboarding and consent fixtures',['test_marketplace_intakes.mjs']),check('catalog','Reference catalogue and private RFQ regressions',['test_reference_marketplace.mjs','test_commercial_workspace.mjs']),ext('inventory','Real verified supplier, catalogue and availability evidence'),ext('sale','Real buyer/supplier end-to-end RFQ and handoff')]],
 ['recycling','Battery recycling',[check('workflow','Private request and business listing workflow fixtures',['test_commercial_workspace.mjs']),check('valuation','Recovery-yield and mass-balance model regression',['test_engineering_tools.mjs']),ext('partner','Verified authorized recycler and permitted service scope'),ext('transaction','Real compliant recycling inquiry and handoff')]],
 ['companies','Company directory',[check('claim','Ownership claim, review and listing management fixtures',['test_commercial_workspace.mjs']),check('visibility','Published-only record and SEO fixtures',['test_seo_search.mjs']),ext('verification','Real organization identity and claims independently verified'),ext('coverage','Customer-tested directory coverage',false)]],
 ['bess-sizing','BESS sizing and CAPEX',[check('model','Sizing formula workflow regression',['test_revenue_sprint.mjs']),check('engineering','General engineering edge-case regression',['test_engineering_tools.mjs']),ext('validation','Independent project sizing, constraints and assumptions validated'),ext('estimate','Representative supplier quotations matched to estimates')]],
 ['finance','BESS financial calculator',[check('model','Hand-calculated NPV, IRR, LCOS, payback and sensitivity regressions',['test_engineering_tools.mjs']),check('boundary','Engineering invalid-input and scenario sweep regressions',['test_engineering_tools.mjs']),ext('validation','Independent financial model reconciliation on representative projects'),ext('usage','Customer-approved scope, financing and tax limitations')]],
 ['life','Battery life cycle assessment',[check('model','EFC, calendar/cycle loss and threshold tests',['test_engineering_tools.mjs']),check('boundary','Invalid input and model limit tests',['test_engineering_tools.mjs']),ext('validation','Independent chemistry-specific and manufacturer data comparison'),ext('usage','Representative duty-cycle and warranty validation')]],
 ['eligibility','Tender eligibility checker',[check('model','Threshold matrix, unknown evidence and expired deadline tests',['test_engineering_tools.mjs']),check('catalog','Original-source content and publication permission tests',['test_production_worker.mjs','test_operations_safety.mjs']),ext('validation','Live amendment and issuer criteria reconciled independently'),ext('cases','Qualification screens checked against real submissions')]],
 ['prebid','Pre-bid intelligence',[check('model','Requirement status and incomplete-evidence regression',['test_engineering_tools.mjs']),check('service','Service request and private quote workflow regression',['test_commercial_workspace.mjs']),check('documents','Bounded source-traceable PDF/text candidate extraction and review regression',['test_document_review.mjs']),ext('validation','Independent review of representative live RFP and output')]],
 ['bid','Bid evaluation intelligence',[check('model','Mandatory gates and normalized lifecycle-cost regression',['test_engineering_tools.mjs']),check('service','Service request and private quote workflow regression',['test_commercial_workspace.mjs']),check('documents','Document evidence comparison, units, ambiguity and human review regression',['test_document_review.mjs']),ext('validation','Independent comparison of real multi-EPC bids')]],
 ['pack','Battery pack calculator',[check('model','Nominal series/parallel count and energy arithmetic tests',['test_engineering_tools.mjs']),check('boundary','Engineering scenario-input validation regression',['test_engineering_tools.mjs']),ext('validation','Independent cell datasheet and pack design review'),ext('usage','Representative approved pack configurations checked')]],
 ['recycling-value','Recycling value calculator',[check('model','Recovery yields, net value and mass balance fixtures',['test_engineering_tools.mjs']),check('boundary','Composition-limit and invalid-input regression',['test_engineering_tools.mjs']),ext('validation','Independent recovery yield and facility assumptions review'),ext('pricing','Actual material price and recycler quote validation')]],
 ['reports','Premium report sales and delivery',[check('order','Private order request, quote, access and delivery fixtures',['test_report_requests.mjs','test_revenue_sprint.mjs']),check('payment','Mock merchant signature/amount/replay/refund tests',['test_gateway_reconciliation.mjs']),ext('merchant','Verified merchant sandbox and live settlement/refund acceptance'),ext('fulfilment','Actual paid report delivery with buyer acceptance')]],
 ['monitor','Tender monitor subscriptions',[check('entitlement','Entitlement, expiry and in-workspace deadline/freshness regression',['test_revenue_sprint.mjs','test_tender_review.mjs']),check('payment','Mock merchant event authorization and refund tests',['test_gateway_reconciliation.mjs']),ext('merchant','Verified live merchant and subscription renewal workflow'),ext('alert','Delivered and customer-accepted timely tender alert')]],
 ['crm','Sales CRM',[check('leads','Lead aggregation and stage workflow fixtures',['test_revenue_sprint.mjs']),check('private','Private supplier/buyer workflow and authorization fixtures',['test_commercial_workspace.mjs']),ext('pipeline','Real lead qualification, proposal and order reconciliation'),ext('followup','Operational follow-up and customer response SLA')]],
 ['seo','SEO and marketing',[check('crawl','Sitemap, canonical, visibility and search fixtures',['test_seo_search.mjs']),check('capture','Consent and lead-capture regression',['test_production_worker.mjs','test_marketplace_intakes.mjs']),ext('indexing','Search Console coverage and canonical/indexing receipt verified'),ext('analytics','Consent-aware conversion attribution and performance baseline')]],
 ['software','Software quality and operations',[check('full','All automated Node and Python regression suites passed',['all']),check('health','Database failure detection and recovery fixture passes',['test_release_operations.mjs','test_operations_safety.mjs']),ext('production-slo','Production monitoring and reliability targets met under expected load'),ext('release-drill','Hosted recovery/rollback exercise and operator acceptance')]],
];
export const modules=blocks.map(([id,title,checks])=>({id,title,checks:[...common,...checks]}));
function reviewed(record,asOf){
 // External evidence is a reviewed, non-sensitive repository ledger entry.
 // Reject self-approval, expired evidence, future dates, missing scope/references.
 if(!record||record.decision!=='pass')return false;
 const validDay=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
 return [record.reviewer,record.approver,record.reference,record.scope].every(x=>typeof x==='string'&&x.trim().length>=5)
   &&record.reviewer.trim().toLowerCase()!==record.approver.trim().toLowerCase()
   &&validDay(record.reviewedOn)&&validDay(record.expiresOn)&&record.reviewedOn<=asOf&&record.expiresOn>=asOf;
}
/** @param {{suiteResults:Record<string,string>}} evidence @param {Record<string,any>} external @param {string} asOf */
export function evaluateRelease(evidence={suiteResults:{}},external={},asOf=new Date().toISOString().slice(0,10)){
 const suiteResults=evidence.suiteResults||{};
 const assessments=modules.map(m=>{
  const checks=m.checks.map(c=>({...c,state:c.suites.length?(c.suites.every(s=>suiteResults[s]==='pass')?'fixture-pass':c.suites.some(s=>suiteResults[s]==='fail')?'failed':'unverified'):reviewed(external[m.id+':'+c.id],asOf)?'reviewed-pass':'external-unverified'}));
  const passed=checks.filter(c=>['fixture-pass','reviewed-pass'].includes(c.state)).length;
  const mandatoryOpen=checks.filter(c=>c.mandatory&&!['fixture-pass','reviewed-pass'].includes(c.state)).length;
  return {id:m.id,title:m.title,checks,passed,total:checks.length,mandatoryOpen,ready:passed>=9&&mandatoryOpen===0};
 });
 return {target:9,ready:assessments.every(m=>m.ready),lowestEvidenceCount:Math.min(...assessments.map(m=>m.passed)),assessments};
}
