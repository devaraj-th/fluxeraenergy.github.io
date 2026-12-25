import Platform from '../../components/Platform';
import type {Metadata} from 'next';
const sections=['tenders','news','research','marketplace','recycling','companies','workspace','admin','search','about','privacy'];
const descriptions:Record<string,[string,string]>={
 tenders:['BESS and Energy Tenders','Discover source-linked energy procurement opportunities, tender deadlines and BESS technical and commercial analysis.'],
 news:['Energy Industry News','Original source-linked energy, battery storage, policy and technology developments.'],
 research:['BESS Research & Insights','Practical battery energy storage research, bid-readiness reports, engineering guides, technology comparisons and procurement intelligence.'],
 marketplace:['Battery & BESS Marketplace','Explore reviewed battery, storage and energy equipment listings, product comparisons and procurement enquiries.'],
 recycling:['Battery Recycling & Recovery','Explore reviewed recycling and recovery services and register battery circular-economy business requirements.'],
 companies:['Energy Business Directory','Discover reviewed developers, EPCs, integrators, manufacturers and energy service providers.'],
 about:['About Fluxera Energy','Learn about Fluxera Energy’s source-first energy intelligence and B2B business network.'],
 privacy:['Privacy & Data Use','Learn how Fluxera handles account and consent-based contact information.']
};
export function generateStaticParams(){return sections.map(section=>({section}));}
export async function generateMetadata({params}:{params:Promise<{section:string}>}):Promise<Metadata>{
 const {section}=await params;
 const content=descriptions[section];
 if(!content)return {title:section.charAt(0).toUpperCase()+section.slice(1),robots:{index:false,follow:false}};
 return {title:content[0],description:content[1],alternates:{canonical:'https://fluxeraenergy.com/'+section+'/'},openGraph:{title:content[0]+' | Fluxera Energy',description:content[1],url:'https://fluxeraenergy.com/'+section+'/'}};
}
export default async function Section({params}:{params:Promise<{section:string}>}){const {section}=await params;return <Platform section={section}/>}
