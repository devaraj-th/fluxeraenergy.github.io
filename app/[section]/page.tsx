import Platform from '../../components/Platform';
import type {Metadata} from 'next';
const info:Record<string,[string,string]>={
 business:['Business Energy Solutions | Battery Procurement & BESS','Find suppliers, source battery and BESS equipment, review tenders and manage procurement workflows.'],
 'home-energy':['Home Energy Solutions | Batteries, Solar & Recycling','Discover home batteries, residential solar equipment, EV battery options and energy savings screening.'],
 intelligence:['Energy Intelligence | Tenders, Research & News','Explore relevant energy tenders, published project notices, original research and energy technology news.'],
 'decision-center':['Energy Command Center — BESS Sizing, Economics & Supplier Quote Comparison','Calculate a preliminary BESS project requirement, model your own commercial assumptions, compare actual INR supplier quotations and prepare a free buyer enquiry.'],
 resources:['Free Battery & BESS Calculators, Procurement Checklist and Energy Resources','Use no-sign-in battery and BESS calculators, source-linked procurement intelligence, an editable buyer checklist, RSS and shareable resource links.'],
 'solar-protection':['Fluxera Solar Protection Program','Enroll residential solar maintenance customers and manage annual service certificates.'],
 membership:['Fluxera Energy Membership Plans','Compare Gold, Platinum and Diamond energy intelligence memberships. Free buyer enquiries and paid seller, recycling and company directory access.'],
 tenders:['BESS, Solar & Energy Tenders in India','Discover energy procurement opportunities, BESS RFPs and renewable energy tenders. Check source links, tender deadlines and request analysis.'],
 news:['Battery Storage & Renewable Energy News','Read source-linked news on battery energy storage, lithium-ion technology, clean energy and the Indian power sector.'],
 research:['BESS Research, Market Intelligence & Procurement Analysis','Explore original battery storage research, technical insights and procurement intelligence. Request BESS pre-bid and bid-evaluation support.'],
 marketplace:['Lithium-ion Battery, UPS & BESS Marketplace India','Compare real lithium UPS, EV battery, LFP cell, BESS and energy management component models with source-linked indicative Indian prices. Request a free sourcing quotation.'],
 recycling:['Battery Recycling & Circular Economy India','Discover battery recycling services, material recovery and business connections. Submit recycling requirements and request introductions.'],
 companies:['Battery Manufacturers, BESS Suppliers & Energy Companies India','Explore energy companies, battery and BESS suppliers, EPC providers and recycling businesses. Register your business or request supplier connections.'],
 about:['About Fluxera Energy','Fluxera Energy connects India’s battery storage, renewable energy and circular economy businesses through intelligence and B2B tools.'],
 privacy:['Privacy & Data Use','Learn how Fluxera Energy handles account, marketplace and enquiry information.'],
 search:['Search Energy Intelligence','Search tenders, articles, battery products, recycling and companies across Fluxera Energy.'],
 'project-intelligence':['Fluxera Project Intelligence Workspace','Private project requirements, engineering, procurement evidence, project reports and professional review orders.'],
 workspace:['Customer Workspace','Manage energy opportunities, requests for quotations and business submissions.'],
 solutions:['Energy Intelligence & Commercial Solutions','Explore BESS tender reports, tender monitoring, battery marketplace and preliminary energy storage sizing.'],
 'tender-monitor':['BESS Tender Monitoring Subscription India','Request a 30-day subscription to monitor source-linked BESS tender opportunities and deadlines.'],
 'bess-calculator':['BESS Sizing and Capital Cost Calculator India','Estimate nominal DC battery capacity, delivered AC energy, PCS and illustrative capital cost using your project assumptions.'],
 tools:['BESS Engineering, Financial & Procurement Calculators','Use free BESS sizing, project finance, battery lifecycle, tender eligibility, bid comparison and recycling tools from Fluxera.'],
 'bess-financial-calculator':['BESS Project Financial Calculator — NPV, IRR & LCOS','Model annual BESS project cash flows, IRR, NPV, lifecycle storage cost and tariff sensitivity with editable assumptions.'],
 'battery-life-cycle':['Battery Life Cycle & Degradation Assessment','Estimate equivalent full cycles and battery capacity retention with explicit calendar and cycling assumptions.'],
 'tender-eligibility':['BESS Tender Eligibility Checker India','Screen public procurement qualification thresholds and document gaps for selected SECI and NGEL tender snapshots.'],
 'prebid-review':['BESS Pre-bid Requirements Review','Review specifications, evidence, commercial scope and readiness before an EPC bid.'],
 'bid-evaluation':['BESS EPC Bid Evaluation & Comparison','Compare normalized cost and mandatory evidence gaps for manually entered EPC bids.'],
 'battery-pack-calculator':['Battery Pack Series & Parallel Calculator','Calculate nominal battery pack cell counts, voltage and energy from editable cell specifications.'],
 'recycling-value-calculator':['Battery Recycling Value Calculator','Estimate recoverable material mass and illustrative value from entered composition, yield and costs.'],
 orders:['My Premium Orders','Secure customer order and premium report access.'],
 admin:['Administration','Fluxera Energy platform administration.']
};
export function generateStaticParams(){return Object.keys(info).map(section=>({section}));}
export async function generateMetadata({params}:{params:Promise<{section:string}>}):Promise<Metadata>{const {section}=await params;const [title,description]=info[section]||['Fluxera Energy','Energy intelligence and business connections.'];const canonical='/'+section+'/';const privatePage=['search','admin','workspace','orders','project-intelligence'].includes(section);return {title,description,alternates:{canonical},robots:{index:!privatePage,follow:!privatePage},openGraph:{type:'website',title:title+' | Fluxera Energy',description,url:canonical,siteName:'Fluxera Energy',images:['/fluxera.jpeg']},twitter:{card:'summary',title,description,images:['/fluxera.jpeg']}}}
export default async function Section({params}:{params:Promise<{section:string}>}){const {section}=await params;return <Platform section={section}/>}
