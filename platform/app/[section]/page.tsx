import Platform from '../../components/Platform';
import type {Metadata} from 'next';
const sections=['tenders','news','research','marketplace','recycling','companies','workspace','admin','search','about','privacy'];
export function generateStaticParams(){return sections.map(section=>({section}));}
export async function generateMetadata({params}:{params:Promise<{section:string}>}):Promise<Metadata>{const {section}=await params;return {title:section.charAt(0).toUpperCase()+section.slice(1)}}
export default async function Section({params}:{params:Promise<{section:string}>}){const {section}=await params;return <Platform section={section}/>}
